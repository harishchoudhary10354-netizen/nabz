import { api, qs, formData, showError, busy, param, toast } from '../app.js';

const token = param('token');
if (!token) showError(qs('#error'), new Error('This link is missing its token. Request a new reset link.'));

qs('#form').addEventListener('submit', async e => {
  e.preventDefault();
  const f = formData(e.target);
  qs('#error').classList.add('hidden');
  if (f.password !== f.confirm) return showError(qs('#error'), new Error('The two passwords do not match'));
  try {
    await busy(e.submitter || qs('button', e.target), () => api('POST', '/api/auth/reset', { token, password: f.password }, { redirectOn401: false }));
    toast('Password updated. Sign in with your new password.');
    setTimeout(() => { location.href = '/login.html'; }, 1200);
  } catch (err) { showError(qs('#error'), err); }
});
