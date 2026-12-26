#!/usr/bin/env node
/**
 * 提交前敏感内容防误传校验脚本（供 .git/hooks/pre-commit 调用，也可手动运行）
 * 用法：node scripts/check-sensitive-staged.js
 *
 * 检查 Git 暂存区（index）内容，而非工作区内容：
 * - 允许本机工作区在 skip-worktree 保护下保留私有配置与本地歌词；
 * - 一旦 skip-worktree 失效或误执行 git add 将敏感内容放入暂存区，立即拦截提交。
 */

const { execFileSync } = require('child_process');
const vm = require('vm');

const FORBIDDEN_PATH_PATTERNS = [
  { re: /(^|\/)\.env(\..+)?$/i, exclude: /(^|\/)\.env\.example$/i, reason: '本地环境变量文件' },
  { re: /(^|\/)project\.private\.config\.json$/i, reason: '微信开发者工具私有配置' },
  { re: /(^|\/)AGENTS\.md$/i, reason: '本地开发约定文件（已在 .gitignore）' },
  { re: /\.mp3$/i, reason: '音频媒体文件' }
];

function evalCommonJsModule(code, filename) {
  const sandbox = { module: { exports: {} }, exports: {} };
  sandbox.exports = sandbox.module.exports;
  const script = new vm.Script(
    `(function(exports,module){${code}\n})(exports,module)`,
    { filename }
  );
  script.runInNewContext(sandbox, { timeout: 500 });
  return sandbox.module.exports;
}

function findForbiddenStagedPaths(paths) {
  const hits = [];
  for (const rawPath of paths || []) {
    const p = String(rawPath || '').replace(/\\/g, '/').trim();
    if (!p) continue;
    for (const rule of FORBIDDEN_PATH_PATTERNS) {
      if (rule.re.test(p) && !(rule.exclude && rule.exclude.test(p))) {
        hits.push({ path: p, reason: rule.reason });
        break;
      }
    }
  }
  return hits;
}

function validateEnvTemplateCode(code) {
  const errors = [];
  const raw = String(code || '');
  if (/cloud1-[a-z0-9_-]+/i.test(raw) || /cloud:\/\/[^\s'"`]+/i.test(raw)) {
    errors.push('暂存区 miniprogram/env.js 包含真实云环境 ID 或 cloud:// 路径');
  }
  try {
    const exported = evalCommonJsModule(raw, 'miniprogram/env.js');
    if (exported && typeof exported === 'object') {
      for (const [k, v] of Object.entries(exported)) {
        if (String(v || '').trim() !== '') {
          errors.push(`暂存区 miniprogram/env.js 字段 ${k} 非空（公共仓库必须为空字符串）`);
        }
      }
    }
  } catch (err) {
    errors.push(`暂存区 miniprogram/env.js 解析失败: ${err.message}`);
  }
  return errors;
}

function validateLyricsTemplateCode(code) {
  const errors = [];
  const raw = String(code || '');
  try {
    const exported = evalCommonJsModule(raw, 'miniprogram/utils/sssLyrics.js');
    const table = exported && exported.SSS_TIMED_LYRICS;
    if (!table || typeof table !== 'object') {
      errors.push('暂存区 miniprogram/utils/sssLyrics.js 缺少 SSS_TIMED_LYRICS 导出');
    } else {
      const count = Object.keys(table).length;
      if (count > 0) {
        errors.push(`暂存区 miniprogram/utils/sssLyrics.js 包含 ${count} 首非空歌词（公共仓库必须留空）`);
      }
    }
  } catch (err) {
    errors.push(`暂存区 miniprogram/utils/sssLyrics.js 解析失败: ${err.message}`);
  }
  return errors;
}

function gitText(args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function readIndexFile(relPath) {
  try {
    return gitText(['show', `:${relPath}`]);
  } catch (e) {
    return null;
  }
}

function runStagedCheck() {
  const errors = [];

  let stagedFiles = [];
  try {
    const out = gitText(['diff', '--cached', '--name-only', '--diff-filter=ACMR']);
    stagedFiles = out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  } catch (err) {
    errors.push(`无法读取 Git 暂存区: ${err.message}`);
    return errors;
  }

  for (const hit of findForbiddenStagedPaths(stagedFiles)) {
    errors.push(`禁止提交 ${hit.path}（${hit.reason}）`);
  }

  const envCode = readIndexFile('miniprogram/env.js');
  if (envCode !== null) {
    errors.push(...validateEnvTemplateCode(envCode));
  }

  const lyricsCode = readIndexFile('miniprogram/utils/sssLyrics.js');
  if (lyricsCode !== null) {
    errors.push(...validateLyricsTemplateCode(lyricsCode));
  }

  return errors;
}

if (require.main === module) {
  const errors = runStagedCheck();
  if (errors.length > 0) {
    console.error('\n[PRE-COMMIT BLOCKED] 检测到敏感文件或私有内容即将进入 Git 提交：');
    for (const msg of errors) {
      console.error(`  - ${msg}`);
    }
    console.error('\n安全恢复提示：');
    console.error('  1) 若误暂存了 env.js / sssLyrics.js，请先恢复暂存区模板再重新锁定 skip-worktree，切勿覆盖本地文件：');
    console.error('     git reset HEAD -- miniprogram/env.js miniprogram/utils/sssLyrics.js');
    console.error('     git update-index --skip-worktree miniprogram/env.js miniprogram/utils/sssLyrics.js');
    console.error('  2) 若误暂存了禁止文件，请执行 git reset HEAD -- <文件路径> 取消暂存。\n');
    process.exit(1);
  }
  console.log('[PRE-COMMIT OK] 暂存区敏感文件与空白模板校验通过');
}

module.exports = {
  findForbiddenStagedPaths,
  validateEnvTemplateCode,
  validateLyricsTemplateCode,
  runStagedCheck
};
