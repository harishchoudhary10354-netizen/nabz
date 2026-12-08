import { api, qs, formData, showError, busy, param, startDemo } from '../app.js';

qs('#demoBtn').onclick = e => startDemo(e.currentTarget);

const next = param('next');
const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard.html';
// Already signed in? Go straight on.
api('GET', '/api/session').then(({ user }) => { if (user) location.href = safeNext; }).catch(() => {});

qs('#form').addEventListener('submit', async e => {
  e.preventDefault();
  const f = formData(e.target);
  qs('#error').classList.add('hidden');
  if (!f.email || !f.password) return showError(qs('#error'), new Error('Enter your email and password'));
  try {
    await busy(e.submitter || qs('button', e.target), () => api('POST', '/api/auth/login', { email: f.email, password: f.password, remember: !!f.remember }, { redirectOn401: false }));
    location.href = safeNext;
  } catch (err) { showError(qs('#error'), err); }
});
