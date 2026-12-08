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
  qs('#weeklyGoal').innerHTML = [1, 2, 3, 4, 5, 7, 10, 14].map(n => `<option value="${n}" ${n === user.weeklyGoal ? 'selected' : ''}>${n} session${n === 1 ? '' : 's'} a week</option>`).join('');
  render(user);
  if (user.isDemo) {
    qs('#email').disabled = true;
    qs('#delPw').closest('.field').remove();
    qs('#pwForm').closest('.card').innerHTML = '<h2>Password</h2><p class="muted small mt-sm">Demo accounts don’t have a password. <a href="/register.html">Create a free account</a> to keep your progress.</p>';
  }

  qs('#profileForm').addEventListener('submit', async e => {
    e.preventDefault();
    qs('#error').classList.add('hidden');
    try {
      const f = formData(e.target);
      const r = await busy(e.submitter, () => api('PUT', '/api/me', { ...f, email: f.email ?? user.email, targetRoleId: f.targetRoleId || null, weeklyGoal: Number(f.weeklyGoal) }));
      render(r.user);
      toast('Profile saved');
    } catch (err) { showError(qs('#error'), err); }
  });

  qs('#pwForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await busy(e.submitter, () => api('PUT', '/api/me/password', formData(e.target)));
      e.target.reset();
      toast('Password updated');
    } catch (err) { toast(err.message, 'error'); }
  });

  qs('#deleteBtn').onclick = () => { qs('#deleteForm').classList.remove('hidden'); qs('#deleteBtn').classList.add('hidden'); qs('#delPw')?.focus(); };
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
