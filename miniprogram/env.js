/**
 * 本地环境配置注入文件（由 scripts/sync-env.js 从根目录 .env.local 自动生成）
 *
 * - 公共仓库默认保持空字符串，克隆后无需任何配置即可直接运行「本地演示模式」。
 * - 本机开发请将真实配置写在根目录 `.env.local`（已被 .gitignore 忽略），
 *   并运行 `node scripts/sync-env.js` 自动同步；代码里可用 `config.ENV.XXX` / `config.getEnv("XXX")` 读取。
 */
module.exports = {
  CLOUD_ENV_ID: "",
  AUDIO_CLOUD_BASE_ID: "",
  MEDICINE_SUBSCRIBE_TMPL_ID: ""
};
