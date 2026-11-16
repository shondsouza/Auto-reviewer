import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

/** A fresh, unguessable session id (256 bits). It lives only in the browser's cookie. */
export const newSessionId = () => randomBytes(32).toString('base64url');

/** What is stored in the database instead of the id: a leaked database cannot be used as cookies. */
export const hashSessionId = (id) => createHash('sha256').update(id).digest('hex');

/** The shape of a session id (43 base64url characters), checked before touching the database. */
export const isSessionIdShape = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{43}$/.test(v);

/** Constant-time string comparison (false for different lengths). */
export function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

const keyFrom = (secret, purpose) =>
  createHash('sha256').update(`autoreviewer:${purpose}:${secret}`).digest();

/**
 * Encrypt a GitHub user token for storage (AES-256-GCM, random IV, authenticated).
 * @returns {string} "v1.<iv>.<tag>.<ciphertext>", all base64url
 */
export function encryptToken(token, secret) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFrom(secret, 'token'), iv);
  const data = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return ['v1', iv, cipher.getAuthTag(), data]
    .map((p) => (Buffer.isBuffer(p) ? p.toString('base64url') : p))
    .join('.');
}

/** @returns {string} the token; throws if the value was tampered with or the secret changed */
export function decryptToken(value, secret) {
  const [version, iv, tag, data] = String(value).split('.');
  if (version !== 'v1' || !iv || !tag || !data) throw new Error('unrecognised token format');
  const decipher = createDecipheriv(
    'aes-256-gcm',
    keyFrom(secret, 'token'),
    Buffer.from(iv, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(data, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

const mac = (value, secret) =>
  createHmac('sha256', keyFrom(secret, 'sign')).update(value).digest('base64url');

/** "value.signature": proves a cookie was written by this server. */
export const sign = (value, secret) => `${value}.${mac(value, secret)}`;

/** @returns {string|null} the original value, or null if the signature does not match */
export function unsign(signed, secret) {
  if (typeof signed !== 'string') return null;
  const i = signed.lastIndexOf('.');
  if (i < 1) return null;
  const value = signed.slice(0, i);
  return safeEqual(signed.slice(i + 1), mac(value, secret)) ? value : null;
}

/**
 * Only same-site paths may be used as a post-login destination (no open redirect).
 * Accepts "/", "/reviews/abc?x=1"; rejects "//host", "/\\host", "https://...", "javascript:...",
 * control characters and absurd lengths. Anything unsafe becomes "/".
 */
export function safeReturnTo(value) {
  if (typeof value !== 'string' || value.length > 300) return '/';
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/';
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) return '/';
  return value;
}

/** Minimal Cookie header parser (first occurrence of a name wins). */
export function parseCookies(header) {
  const out = {};
  for (const part of String(header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    const name = part.slice(0, i).trim();
    if (!name || name in out) continue;
    try {
      out[name] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      out[name] = part.slice(i + 1).trim();
    }
  }
  return out;
}
