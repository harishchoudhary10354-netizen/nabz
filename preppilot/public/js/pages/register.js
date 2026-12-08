import { api, qs, formData, showError, busy, fillSelect } from '../app.js';

api('GET', '/api/options').then(o => fillSelect(qs('#targetRoleId'), o.roles, { placeholder: 'Choose a role (optional)' }))
  .catch(err => showError(qs('#error'), err));

qs('#form').addEventListener('submit', async e => {
  e.preventDefault();
  const f = formData(e.target);
  qs('#error').classList.add('hidden');
  if (!f.firstName.trim()) return showError(qs('#error'), new Error('Enter your first name'));
  if ((f.password || '').length < 8) return showError(qs('#error'), new Error('Password must be at least 8 characters'));
  try {
    await busy(e.submitter || qs('button', e.target), () => api('POST', '/api/auth/register', { ...f, targetRoleId: f.targetRoleId || null }, { redirectOn401: false }));
    location.href = '/dashboard.html?welcome=1';
  } catch (err) { showError(qs('#error'), err); }
});
