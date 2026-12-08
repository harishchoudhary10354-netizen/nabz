import { api, initApp, qs, formData, showError, busy, fillSelect, toast, initials, fmtDate, cap, confirmDialog, fail } from '../app.js';

function render(user) {
  qs('#avatar').textContent = initials(user);
  qs('#fullName').textContent = `${user.firstName} ${user.lastName}`.trim();
  qs('#since').textContent = `Member since ${fmtDate(user.createdAt)}${user.isAdmin ? ' · Admin' : ''}`;
  for (const k of ['firstName', 'lastName', 'email']) qs(`#${k}`).value = user[k] || '';
}

try {
  const user = await initApp();
  const opts = await api('GET', '/api/options');
  fillSelect(qs('#targetRoleId'), opts.roles, { value: user.targetRoleId, placeholder: 'No target role' });
  fillSelect(qs('#experience'), opts.experience, { value: user.experience });
  qs('#difficulty').innerHTML = opts.difficulty.map(d => `<option value="${d}" ${d === user.difficulty ? 'selected' : ''}>${cap(d)}</option>`).join('');
  render(user);

  qs('#profileForm').addEventListener('submit', async e => {
    e.preventDefault();
    qs('#error').classList.add('hidden');
    try {
      const f = formData(e.target);
      const r = await busy(e.submitter, () => api('PUT', '/api/me', { ...f, targetRoleId: f.targetRoleId || null }));
      render(r.user);
      toast('Profile saved');
    } catch (err) { showError(qs('#error'), err); }
  });

  qs('#pwForm').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await busy(e.submitter, () => api('PUT', '/api/me/password', formData(e.target)));
      e.target.reset();
      toast('Password updated');
    } catch (err) { toast(err.message, 'error'); }
  });

  qs('#deleteBtn').onclick = () => { qs('#deleteForm').classList.remove('hidden'); qs('#deleteBtn').classList.add('hidden'); qs('#delPw').focus(); };
  qs('#cancelDelete').onclick = () => { qs('#deleteForm').classList.add('hidden'); qs('#deleteBtn').classList.remove('hidden'); };
  qs('#deleteForm').addEventListener('submit', async e => {
    e.preventDefault();
    if (!await confirmDialog({ title: 'Delete your account?', body: 'Your profile, resume and all interview reports will be permanently deleted. This cannot be undone.', confirm: 'Delete account', danger: true })) return;
    try {
      await busy(e.submitter, () => api('DELETE', '/api/me', formData(e.target)));
      location.href = '/';
    } catch (err) { toast(err.message, 'error'); }
  });
} catch (e) { fail(e); }
