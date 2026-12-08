import { api, qs, formData, showError, busy, esc } from '../app.js';

qs('#form').addEventListener('submit', async e => {
  e.preventDefault();
  qs('#error').classList.add('hidden');
  try {
    const r = await busy(e.submitter || qs('button', e.target), () => api('POST', '/api/auth/forgot', { email: formData(e.target).email }, { redirectOn401: false }));
    const ok = qs('#ok');
    ok.innerHTML = esc(r.message) + (r.resetLink ? `<br><br><b>No email service is set up on this server</b>, so here is your link: <a href="${esc(r.resetLink)}">Reset password</a>` : '');
    ok.classList.remove('hidden');
    e.target.classList.add('hidden');
  } catch (err) { showError(qs('#error'), err); }
});
