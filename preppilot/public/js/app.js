// Shared helpers for every page: API calls, the app shell, formatting and small UI pieces.

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export async function api(method, path, body, { redirectOn401 = true, raw = false, headers = {} } = {}) {
  const opts = { method, headers: { ...headers }, credentials: 'same-origin' };
  if (method !== 'GET') opts.headers['X-PrepPilot'] = '1';
  if (body !== undefined) {
    if (raw) opts.body = body;
    else { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  }
  let res;
  try { res = await fetch(path, opts); } catch { throw new ApiError(0, 'Cannot reach the server. Check your connection.'); }
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (res.status === 401 && redirectOn401) {
    location.href = `/login.html?next=${encodeURIComponent(location.pathname + location.search)}`;
    return new Promise(() => {});
  }
  if (!res.ok && res.status !== 202) throw new ApiError(res.status, data?.error || `Request failed (${res.status})`);
  return { ...(data || {}), _status: res.status };
}

// ---------- formatting ----------
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const qs = (sel, root = document) => root.querySelector(sel);
export const qsa = (sel, root = document) => [...root.querySelectorAll(sel)];
export const param = name => new URLSearchParams(location.search).get(name);
const toDate = v => (typeof v === 'number' ? new Date(v) : new Date(String(v).replace(' ', 'T') + (String(v).includes('Z') || typeof v === 'number' ? '' : 'Z')));
export const fmtDate = v => v == null ? '—' : toDate(v).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
export const fmtDateTime = v => v == null ? '—' : toDate(v).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export function fmtDuration(sec) {
  if (!sec) return '0m';
  if (sec < 60) return '<1m';
  const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}
export const fmtClock = sec => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.max(0, sec % 60)).padStart(2, '0')}`;
export const tone = s => s == null ? '' : s >= 75 ? 'good' : s >= 50 ? 'warn' : 'bad';
export const scorePill = s => s == null ? '<span class="muted">—</span>' : `<span class="score-pill ${tone(s)}">${s}</span>`;
export const scoreLabel = s => s >= 85 ? 'Excellent' : s >= 70 ? 'Strong' : s >= 50 ? 'Fair' : 'Needs work';
export const initials = u => ((u.firstName || u.first_name || '?')[0] + ((u.lastName || u.last_name || '')[0] || '')).toUpperCase();
export const cap = s => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ---------- icons (simple 24px line icons) ----------
const P = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
  file: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h6"/>',
  video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  micOff: '<path d="M15 9.3V6a3 3 0 0 0-5.7-1.3M9 9v2a3 3 0 0 0 5 2.2"/><path d="M19 11a7 7 0 0 1-1.2 3.9M5 11a7 7 0 0 0 10.6 6M12 18v3M3 3l18 18"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.9V16h5v-.2c0-.8.4-1.5 1-1.9A6 6 0 0 0 12 3z"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="m5 12 5 5L20 7"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  back: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  trend: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>',
  cam: '<path d="M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="4"/>',
  camOff: '<path d="M3 3l18 18M9 4h6l2 2h2a2 2 0 0 1 2 2v9M21 18.5V18M17 20H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2"/><path d="M9.5 10.5a4 4 0 0 0 5 5"/>',
  skip: '<path d="m5 4 10 8-10 8z"/><path d="M19 5v14"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m14 6 4 4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  sparkle: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  logo: '<path d="M4 18 10 6l4 8 2-4 4 8"/>',
  volume: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
  volumeOff: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="m17 9 5 6M22 9l-5 6"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  flame: '<path d="M12 21c4 0 7-2.7 7-6.8 0-3.9-2.6-6.3-4.3-8.7-.5 2.3-1.7 3.6-3.2 4.3C11.8 6.6 10.4 4.4 8 3c.3 3.5-3 6-3 11.2C5 18.3 8 21 12 21z"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  play: '<path d="m7 4 13 8-13 8z"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  book: '<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 21.5A2.5 2.5 0 0 1 6.5 19H20"/>',
};
export const icon = (name, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] || ''}</svg>`;
export const brand = (href = '/') => `<a class="brand" href="${href}"><span class="brand-mark"><svg viewBox="0 0 24 24">${P.logo}</svg></span>PrepPilot <small>AI</small></a>`;

// ---------- toasts ----------
export function toast(message, type = 'good') {
  let box = qs('.toasts');
  if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status'); document.body.append(box); }
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.innerHTML = `${icon(type === 'error' ? 'alert' : 'check')}<span>${esc(message)}</span>`;
  box.append(t);
  setTimeout(() => t.remove(), 4000);
}

// ---------- forms ----------
export function formData(form) { return Object.fromEntries(new FormData(form).entries()); }
export function showError(el, err) {
  if (!el) return toast(err.message || String(err), 'error');
  el.textContent = err.message || String(err);
  el.classList.remove('hidden');
}
export async function busy(button, fn) {
  const label = button.innerHTML;
  button.disabled = true;
  button.innerHTML = `<span class="spin"></span>${button.dataset.busy || 'Please wait…'}`;
  try { return await fn(); } finally { button.disabled = false; button.innerHTML = label; }
}
export function fillSelect(select, items, { value, placeholder } = {}) {
  select.innerHTML = (placeholder ? `<option value="">${esc(placeholder)}</option>` : '') +
    items.map(i => typeof i === 'string' ? `<option ${i === value ? 'selected' : ''}>${esc(i)}</option>` : `<option value="${i.id}" ${String(i.id) === String(value) ? 'selected' : ''}>${esc(i.title)}</option>`).join('');
}
export function confirmDialog({ title, body, confirm = 'Confirm', danger = false }) {
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.innerHTML = `<div class="dlg-head"><h2>${esc(title)}</h2></div><div class="dlg-body"><p class="muted">${esc(body)}</p></div>
      <div class="dlg-foot"><button class="btn secondary" value="no">Cancel</button><button class="btn ${danger ? 'danger' : ''}" value="yes">${esc(confirm)}</button></div>`;
    document.body.append(d);
    d.addEventListener('click', e => { if (e.target.matches('button')) { d.close(e.target.value); } });
    d.addEventListener('close', () => { resolve(d.returnValue === 'yes'); d.remove(); });
    d.showModal();
  });
}

// ---------- app shell ----------
const NAV = [
  { href: '/dashboard.html', label: 'Dashboard', icon: 'home', match: ['/dashboard'] },
  { href: '/resume/resume-upload.html', label: 'Resume', icon: 'file', match: ['/resume/'] },
  { href: '/interview/interview-config.html', label: 'Interviews', icon: 'video', match: ['/interview/'] },
  { href: '/reports/history.html', label: 'Reports', icon: 'chart', match: ['/reports/'] },
  { href: '/career/career-dashboard.html', label: 'Career', icon: 'compass', match: ['/career/career'] },
  { href: '/career/recommendations.html', label: 'Recommendations', icon: 'bulb', match: ['/career/recommend'] },
];
const ADMIN_NAV = [
  { href: '/admin/admin-dashboard.html', label: 'Overview', icon: 'shield', match: ['/admin/admin'] },
  { href: '/admin/users.html', label: 'Users', icon: 'users', match: ['/admin/users'] },
  { href: '/admin/interviews.html', label: 'Interviews', icon: 'list', match: ['/admin/interviews'] },
  { href: '/admin/jobs.html', label: 'Roles & questions', icon: 'briefcase', match: ['/admin/jobs'] },
];

export let currentUser = null;

export async function initApp({ admin = false } = {}) {
  const { user } = await api('GET', '/api/me');
  if (admin && !user.isAdmin) { location.href = '/dashboard.html'; return new Promise(() => {}); }
  currentUser = user;
  const path = location.pathname;
  const link = n => `<a href="${n.href}" class="${n.match.some(m => path.startsWith(m)) ? 'active' : ''}">${icon(n.icon)}<span>${n.label}</span></a>`;
  const side = document.createElement('aside');
  side.className = 'sidebar';
  side.innerHTML = `${brand('/dashboard.html')}
    <nav class="nav" aria-label="Main">${NAV.map(link).join('')}
      ${user.isAdmin ? `<div class="nav-label">Admin</div>${ADMIN_NAV.map(link).join('')}` : ''}</nav>
    <div class="sidebar-foot">
      <a class="user-chip" href="/profile.html"><span class="avatar">${esc(initials(user))}</span><span class="who"><b>${esc(user.firstName)} ${esc(user.lastName)}</b><span>${esc(user.email)}</span></span></a>
      <button class="btn ghost sm theme-btn" id="themeBtn"></button>
      <button class="btn ghost sm logout" id="logoutBtn">${icon('logout')} Sign out</button>
    </div>`;
  const bar = document.createElement('div');
  bar.className = 'mobilebar';
  bar.innerHTML = `${brand('/dashboard.html')}<button class="btn ghost sm" id="menuBtn" aria-label="Open menu">${icon('menu')}</button>`;
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  document.body.prepend(side, bar, scrim);
  qs('#menuBtn').onclick = () => document.body.classList.toggle('nav-open');
  scrim.onclick = () => document.body.classList.remove('nav-open');
  qs('#logoutBtn').onclick = async () => { await api('POST', '/api/auth/logout'); location.href = '/login.html'; };
  themeButton(qs('#themeBtn'));
  if (user.isDemo) {
    qs('main')?.insertAdjacentHTML('afterbegin', `<div class="demo-banner">${icon('sparkle')}<span><b>You’re exploring a demo account.</b> It comes with sample interviews and is deleted after a day.</span><a class="btn sm" href="/register.html" id="demoSignup">Create your free account</a></div>`);
    qs('#demoSignup').onclick = async e => { e.preventDefault(); await api('POST', '/api/auth/logout'); location.href = '/register.html'; };
  }
  document.body.classList.add('ready');
  return user;
}

// ---------- speech-to-text support ----------
// Live transcription uses the browser's speech service. Chrome and Edge include it. Browsers built on
// Chromium without it (VS Code's built-in browser and other Electron apps, Brave) expose the API but
// every attempt fails with a "network" error, so treat them as unsupported up front.
const SR_BROKEN = 'pp-sr-broken', SR_LOCAL = 'pp-sr-local';
export const SPEECH_LANG = /^en/i.test(navigator.language) ? navigator.language : 'en-US';
export function speechSupport() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return { SR: null, reason: 'unsupported' };
  if (/\bElectron\//.test(navigator.userAgent)) return { SR: null, reason: 'embedded' };
  if (navigator.brave) return { SR: null, reason: 'brave' };
  if (localStorage.getItem(SR_LOCAL)) return { SR, reason: null, local: true };
  if (sessionStorage.getItem(SR_BROKEN)) return { SR: null, reason: 'network' };
  return { SR, reason: null, local: false };
}
export const markSpeechBroken = (broken = true) => { if (broken) sessionStorage.setItem(SR_BROKEN, '1'); else sessionStorage.removeItem(SR_BROKEN); };
export const markSpeechLocal = (on = true) => { if (on) localStorage.setItem(SR_LOCAL, '1'); else localStorage.removeItem(SR_LOCAL); };
// Recent Chrome and Edge can transcribe on the device itself when their online speech service is
// unreachable. Returns 'available', 'downloadable', 'downloading' or 'unavailable'.
export async function onDeviceSpeech() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR || typeof SR.available !== 'function' || !('processLocally' in SR.prototype)) return 'unavailable';
  try { return await SR.available({ langs: [SPEECH_LANG], processLocally: true }); } catch { return 'unavailable'; }
}
// Downloads the on-device language pack. Must be called from a click.
export async function installOnDeviceSpeech() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  try { return !!(await SR.install({ langs: [SPEECH_LANG], processLocally: true })); } catch { return false; }
}
export const SPEECH_HELP = {
  unsupported: 'Live transcription isn’t available in this browser. Open PrepPilot in Google Chrome or Microsoft Edge to answer out loud, or type your answers.',
  embedded: 'Live transcription doesn’t work in built-in browsers such as VS Code’s. Open PrepPilot in Google Chrome or Microsoft Edge to answer out loud, or type your answers.',
  brave: 'Brave blocks the speech service that live transcription needs. Open PrepPilot in Google Chrome or Microsoft Edge to answer out loud, or type your answers.',
  network: 'Live transcription couldn’t reach your browser’s online speech service (it may be blocked by a firewall, VPN or browser setting). Update Chrome or Edge to use on-device transcription, or type your answers.',
  download: 'Your browser’s online speech service can’t be reached, but it can transcribe on this computer instead after a one-time download.',
};

// ---------- theme ----------
export const theme = () => document.documentElement.dataset.theme || 'light';
export function setTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('pp-theme', t); } catch { /* storage blocked */ }
  window.dispatchEvent(new Event('themechange'));
}
export function themeButton(btn) {
  if (!btn) return;
  const paint = () => { const dark = theme() === 'dark'; btn.innerHTML = `${icon(dark ? 'sun' : 'moon')}<span>${dark ? 'Light mode' : 'Dark mode'}</span>`; btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode'); };
  paint();
  btn.onclick = () => { setTheme(theme() === 'dark' ? 'light' : 'dark'); paint(); };
}

// One-click demo: creates a throwaway account with sample data.
export async function startDemo(btn) {
  try { await busy(btn, () => api('POST', '/api/auth/demo')); location.href = '/dashboard.html'; }
  catch (e) { toast(e.message, 'error'); }
}

export function emptyState({ iconName = 'sparkle', title, body = '', action = '' }) {
  return `<div class="empty"><div class="icon">${icon(iconName)}</div><h3>${esc(title)}</h3><p>${esc(body)}</p>${action}</div>`;
}

export function fail(err) {
  console.error(err);
  document.body.classList.add('ready');
  toast(err.message || 'Something went wrong', 'error');
}

// ---------- charts ----------
// Single-series line chart of scores (0–100) with hover tooltips.
export function lineChart(el, points, { height = 240 } = {}) {
  if (!points.length) { el.innerHTML = emptyState({ iconName: 'trend', title: 'No data yet', body: 'Complete an interview to see your progress.' }); return; }
  // Draw at the element's real width so text stays at its true size.
  const W = Math.max(280, el.clientWidth || 640), H = height, L = 32, R = 12, T = 12, B = 28;
  const x = i => points.length === 1 ? (L + W - R) / 2 : L + i * ((W - L - R) / (points.length - 1));
  const y = v => T + (100 - v) / 100 * (H - T - B);
  const grid = [0, 25, 50, 75, 100].map(v => `<line class="grid-line" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis-text" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('');
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.value)}`).join(' ');
  const area = `${d} L${x(points.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  const step = Math.ceil(points.length / 6);
  const labels = points.map((p, i) => (i % step === 0 || i === points.length - 1) ? `<text class="axis-text" x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(p.label)}</text>` : '').join('');
  const dots = points.map((p, i) => `<g data-i="${i}"><circle class="hit" cx="${x(i)}" cy="${y(p.value)}" r="14"/><circle class="pt" cx="${x(i)}" cy="${y(p.value)}" r="4.5"/></g>`).join('');
  el.classList.add('chart');
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Score over time">
    <defs><linearGradient id="areaFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#4f46e5" stop-opacity=".14"/><stop offset="1" stop-color="#4f46e5" stop-opacity="0"/></linearGradient></defs>
    ${grid}<path class="area" d="${area}"/><path class="line" d="${d}"/>${labels}${dots}</svg><div class="tooltip hidden"></div>`;
  const tip = qs('.tooltip', el), svg = qs('svg', el);
  qsa('g[data-i]', el).forEach(g => {
    const p = points[+g.dataset.i];
    const show = () => {
      const c = qs('.pt', g), box = svg.getBoundingClientRect(), s = box.width / W;
      tip.innerHTML = `<b>${p.value}</b> · ${esc(p.tip || p.label)}`;
      tip.style.left = `${+c.getAttribute('cx') * s}px`; tip.style.top = `${+c.getAttribute('cy') * s}px`;
      tip.classList.remove('hidden'); c.classList.add('on');
    };
    const hide = () => { tip.classList.add('hidden'); qs('.pt', g).classList.remove('on'); };
    g.addEventListener('mouseenter', show); g.addEventListener('mouseleave', hide);
    if (p.href) g.addEventListener('click', () => { location.href = p.href; });
  });
  if (!el.dataset.resizes) {
    el.dataset.resizes = '1';
    let t, w = el.clientWidth;
    window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { if (el.clientWidth !== w) { w = el.clientWidth; lineChart(el, points, { height }); } }, 150); });
  }
}

export function meters(items) {
  return `<div class="meters">${items.map(([label, v]) => `<div><div class="row-between"><span>${esc(label)}</span><b>${v == null ? '—' : `${v}%`}</b></div><div class="meter"><i style="width:${v || 0}%"></i></div></div>`).join('')}</div>`;
}
