/**
 * 家庭邀请码工具：
 * - 新版高强度邀请码：12 位不含易混淆字符（剔除 0/O/1/I/L）的大写字母+数字组合，
 *   按 4-4-4 分组展示为 XXXX-XXXX-XXXX（例如 K7M9-X4P2-Q8R5），同时包含字母与数字。
 * - 向下兼容历史已生成的 6 位纯数字邀请码，便于老家庭平滑过渡。
 */

const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const COMPLEX_CODE_RE = /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const LEGACY_CODE_RE = /^\d{6}$/;

function normalizeInviteCode(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[－—–_]/g, '-')
    .replace(/\s+/g, '')
    .toUpperCase();
  if (!cleaned) return '';

  const compact = cleaned.replace(/[^A-Z0-9]/g, '');
  if (compact.length === 12) {
    return `${compact.slice(0, 4)}-${compact.slice(4, 8)}-${compact.slice(8, 12)}`;
  }
  if (LEGACY_CODE_RE.test(compact)) {
    return compact;
  }
  return cleaned;
}

function isValidInviteCodeFormat(raw) {
  const code = normalizeInviteCode(raw);
  return COMPLEX_CODE_RE.test(code) || LEGACY_CODE_RE.test(code);
}

function isComplexInviteCode(raw) {
  const code = normalizeInviteCode(raw);
  return COMPLEX_CODE_RE.test(code) && /[A-Z]/.test(code) && /\d/.test(code);
}

function generateLocalDemoInviteCode() {
  for (let attempt = 0; attempt < 20; attempt++) {
    let chars = '';
    for (let i = 0; i < 12; i++) {
      const idx = Math.floor(Math.random() * INVITE_ALPHABET.length);
      chars += INVITE_ALPHABET[idx];
    }
    if (/[A-Z]/.test(chars) && /\d/.test(chars)) {
      return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
    }
  }
  return 'M8K4-X7P2-Q9R5';
}

module.exports = {
  INVITE_ALPHABET,
  normalizeInviteCode,
  isValidInviteCodeFormat,
  isComplexInviteCode,
  generateLocalDemoInviteCode
};
