'use strict';
const crypto = require('node:crypto');

// ---- dates in the clinic's time zone ----
function dayIn(tz, at = Date.now()) {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(at));
}
function addDays(day, n) {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}
function daysBetween(a, b) {
  const p = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((p(b) - p(a)) / 864e5);
}
function validTz(tz) {
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; }
}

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
  const got = crypto.scryptSync(pw, Buffer.from(s, 'base64'), want.length, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(want, got);
}
const randomId = (bytes = 24) => crypto.randomBytes(bytes).toString('base64url');

// ---- input cleaning ----
class BadRequest extends Error { constructor(msg) { super(msg); this.status = 400; } }
function str(v, { max = 200, required = false, name = 'field' } = {}) {
  const s = (v == null ? '' : String(v)).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
  if (required && !s) throw new BadRequest(`${name} is required`);
  if (s.length > max) throw new BadRequest(`${name} is too long (max ${max})`);
  return s;
}
function int(v, { min = 0, max = 1e9, name = 'number', optional = false } = {}) {
  if ((v === '' || v == null) && optional) return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new BadRequest(`${name} must be a whole number from ${min} to ${max}`);
  return n;
}
function phone(v) {
  const digits = String(v ?? '').replace(/\D/g, '');
  if (!digits) return '';
  let d = digits.replace(/^0+/, '');
  if (d.length === 10) d = '91' + d;
  if (d.length < 11 || d.length > 15) throw new BadRequest('Phone number looks wrong. Use a 10-digit mobile number.');
  return d;
}
function email(v) {
  const s = str(v, { max: 254, required: true, name: 'Email' }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw new BadRequest('Email looks wrong');
  return s;
}
function password(v) {
  const s = String(v ?? '');
  if (s.length < 8) throw new BadRequest('Password must be at least 8 characters');
  if (s.length > 200) throw new BadRequest('Password is too long');
  return s;
}
function slugify(s) {
  return String(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').replace(/[\s_-]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'clinic';
}
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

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

module.exports = { dayIn, addDays, daysBetween, validTz, hashPassword, checkPassword, randomId, BadRequest, str, int, phone, email, password, slugify, esc, limiter };
