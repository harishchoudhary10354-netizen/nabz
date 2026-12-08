'use strict';
const crypto = require('node:crypto');

// ---- passwords ----
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}
function checkPassword(pw, stored) {
  const [kind, s, h] = String(stored).split('$');
  if (kind !== 'scrypt' || !s || !h) return false;
  const want = Buffer.from(h, 'base64');
  const got = crypto.scryptSync(String(pw), Buffer.from(s, 'base64'), want.length, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(want, got);
}
const randomId = (bytes = 24) => crypto.randomBytes(bytes).toString('base64url');
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');

// ---- input cleaning ----
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = msg => new HttpError(400, msg);
function str(v, { max = 200, required = false, name = 'Field' } = {}) {
  const s = (v == null ? '' : String(v)).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
  if (required && !s) throw bad(`${name} is required`);
  if (s.length > max) throw bad(`${name} is too long (max ${max} characters)`);
  return s;
}
function int(v, { min = 0, max = 1e9, name = 'Number', optional = false } = {}) {
  if ((v === '' || v == null) && optional) return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw bad(`${name} must be a whole number from ${min} to ${max}`);
  return n;
}
function oneOf(v, list, name = 'Value') {
  if (!list.includes(v)) throw bad(`${name} must be one of: ${list.join(', ')}`);
  return v;
}
function email(v) {
  const s = str(v, { max: 254, required: true, name: 'Email' }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw bad('Enter a valid email address');
  return s;
}
function password(v) {
  const s = String(v ?? '');
  if (s.length < 8) throw bad('Password must be at least 8 characters');
  if (s.length > 200) throw bad('Password is too long');
  return s;
}
function strList(v, { max = 30, itemMax = 60, name = 'List' } = {}) {
  const arr = Array.isArray(v) ? v : String(v ?? '').split(',');
  const out = [...new Set(arr.map(x => str(x, { max: itemMax, name })).filter(Boolean))];
  if (out.length > max) throw bad(`${name} can have at most ${max} items`);
  return out;
}
const json = (s, fallback) => { try { return JSON.parse(s); } catch { return fallback; } };

// ---- tiny in-memory rate limiter ----
function limiter({ windowMs, max }) {
  const hits = new Map();
  setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.reset < now) hits.delete(k); }, windowMs).unref();
  return key => {
    const now = Date.now();
    let h = hits.get(key);
    if (!h || h.reset < now) { h = { n: 0, reset: now + windowMs }; hits.set(key, h); }
    h.n++;
    return h.n <= max;
  };
}

module.exports = { hashPassword, checkPassword, randomId, sha256, HttpError, bad, str, int, oneOf, email, password, strList, json, limiter };
