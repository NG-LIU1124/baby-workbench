#!/usr/bin/env node
/**
 * 将根目录 `.env.local` 中的个人私有配置自动同步到微信小程序本地运行文件：
 *   1. WX_APPID & 微信开发者工具自动钩子 scripts -> project.private.config.json（已在 .gitignore）
 *   2. 其余全部参数（默认内置键 + 任意自定义键，排除 WX_APPID 与 SERVER_*）-> miniprogram/env.js
 *      业务代码中可直接通过 `config.ENV.参数名` 或 `config.getEnv('参数名')` 读取。
 *
 * 用法：
 *   node scripts/sync-env.js          # 从 .env.local 同步配置（无 .env.local 时静默跳过）
 *   node scripts/sync-env.js --reset  # 将 miniprogram/env.js 重置为空白默认值
 */
const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const ENV_LOCAL_PATH = path.join(ROOT_DIR, '.env.local');
const MINIPROGRAM_ENV_PATH = path.join(ROOT_DIR, 'miniprogram', 'env.js');
const PRIVATE_CONFIG_PATH = path.join(ROOT_DIR, 'project.private.config.json');

const HOOK_CMD = 'node scripts/sync-env.js';
const DEFAULT_CLIENT_KEYS = ['CLOUD_ENV_ID', 'AUDIO_CLOUD_BASE_ID', 'MEDICINE_SUBSCRIBE_TMPL_ID'];
const EXCLUDED_CLIENT_KEYS = new Set(['WX_APPID']);
const VALID_KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

function parseDotEnv(raw) {
  const result = {};
  const text = String(raw || '').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    if (!VALID_KEY_RE.test(key)) continue;
    let val = trimmed.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

function collectClientEnv(values) {
  const src = values && typeof values === 'object' ? values : {};
  const clientEnv = {};

  for (const key of DEFAULT_CLIENT_KEYS) {
    clientEnv[key] = String(src[key] || '').trim();
  }

  const extraKeys = Object.keys(src)
    .filter(
      (key) =>
        VALID_KEY_RE.test(key) &&
        !DEFAULT_CLIENT_KEYS.includes(key) &&
        !EXCLUDED_CLIENT_KEYS.has(key) &&
        !key.startsWith('SERVER_')
    )
    .sort();

  for (const key of extraKeys) {
    clientEnv[key] = String(src[key] || '').trim();
  }

  return clientEnv;
}

function buildMiniprogramEnvContent(values) {
  const clientEnv = collectClientEnv(values);
  const entries = Object.keys(clientEnv).map(
    (key) => `  ${key}: ${JSON.stringify(clientEnv[key])}`
  );

  return [
    '/**',
    ' * 本地环境配置注入文件（由 scripts/sync-env.js 从根目录 .env.local 自动生成）',
    ' *',
    ' * - 公共仓库默认保持空字符串，克隆后无需任何配置即可直接运行「本地演示模式」。',
    ' * - 本机开发请将真实配置写在根目录 `.env.local`（已被 .gitignore 忽略），',
    ' *   并运行 `node scripts/sync-env.js` 自动同步；代码里可用 `config.ENV.XXX` / `config.getEnv("XXX")` 读取。',
    ' */',
    'module.exports = {',
    entries.join(',\n'),
    '};',
    ''
  ].join('\n');
}

function writeFileIfChanged(filePath, nextContent) {
  let prevContent = null;
  try {
    prevContent = fs.readFileSync(filePath, 'utf8');
  } catch (e) {
    prevContent = null;
  }
  if (prevContent === nextContent) {
    return false;
  }
  fs.writeFileSync(filePath, nextContent, 'utf8');
  return true;
}

function syncPrivateProjectConfig(wxAppId) {
  let cfg = {};
  if (fs.existsSync(PRIVATE_CONFIG_PATH)) {
    try {
      cfg = JSON.parse(fs.readFileSync(PRIVATE_CONFIG_PATH, 'utf8'));
    } catch (err) {
      console.warn('[sync-env] 读取 project.private.config.json 失败，已跳过更新:', err.message);
      return false;
    }
  }

  if (wxAppId) {
    cfg.appid = wxAppId;
  }

  cfg.scripts = {
    ...(cfg.scripts || {}),
    beforeCompile: HOOK_CMD,
    beforePreview: HOOK_CMD,
    beforeUpload: HOOK_CMD
  };

  const nextJson = `${JSON.stringify(cfg, null, 2)}\n`;
  return writeFileIfChanged(PRIVATE_CONFIG_PATH, nextJson);
}

function main() {
  const isReset = process.argv.includes('--reset');

  if (isReset) {
    const emptyContent = buildMiniprogramEnvContent({});
    const changed = writeFileIfChanged(MINIPROGRAM_ENV_PATH, emptyContent);
    console.log(
      changed
        ? '[sync-env] 已将 miniprogram/env.js 重置为空白默认值'
        : '[sync-env] miniprogram/env.js 已为空白默认值'
    );
    return;
  }

  if (!fs.existsSync(ENV_LOCAL_PATH)) {
    console.log('[sync-env] 未检测到 .env.local，保持当前默认配置（本地演示模式）');
    return;
  }

  const rawEnv = fs.readFileSync(ENV_LOCAL_PATH, 'utf8');
  const env = parseDotEnv(rawEnv);

  const envJsChanged = writeFileIfChanged(
    MINIPROGRAM_ENV_PATH,
    buildMiniprogramEnvContent(env)
  );
  const privateCfgChanged = syncPrivateProjectConfig(String(env.WX_APPID || '').trim());

  const updated = [];
  if (envJsChanged) updated.push('miniprogram/env.js');
  if (privateCfgChanged) updated.push('project.private.config.json');

  if (updated.length > 0) {
    console.log(`[sync-env] 已从 .env.local 同步配置至: ${updated.join(', ')}`);
  } else {
    console.log('[sync-env] 本地配置已是最新，无需重复写入');
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  parseDotEnv,
  collectClientEnv,
  buildMiniprogramEnvContent
};
