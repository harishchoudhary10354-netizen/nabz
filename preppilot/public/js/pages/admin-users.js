import { api, initApp, qs, esc, fmtDate, scorePill, fail, toast, confirmDialog, currentUser } from '../app.js';

let timer;
async function load() {
  const { users } = await api('GET', `/api/admin/users?q=${encodeURIComponent(qs('#search').value)}`);
  qs('#count').textContent = `${users.length} user${users.length === 1 ? '' : 's'}`;
  qs('#list').innerHTML = `<table><thead><tr><th>Name</th><th>Target role</th><th class="num">Interviews</th><th class="num">Avg score</th><th>Joined</th><th>Status</th><th></th></tr></thead><tbody>
    ${users.map(u => `<tr><td><b>${esc(u.first_name)} ${esc(u.last_name)}</b> ${u.is_admin ? '<span class="badge primary">Admin</span>' : ''}<span class="sub">${esc(u.email)}</span></td>
      <td>${esc(u.role || '—')}</td><td class="num">${u.interviews}</td><td class="num">${scorePill(u.avg_score)}</td><td>${fmtDate(u.created_at)}</td>
      <td><span class="badge ${u.status === 'active' ? 'good' : 'bad'}"><span class="dot"></span>${u.status === 'active' ? 'Active' : 'Suspended'}</span></td>
      <td class="num nowrap">${u.id === currentUser.id ? '<span class="muted small">You</span>' : `
        <button class="btn ghost sm" data-act="admin" data-id="${u.id}" data-v="${u.is_admin ? 0 : 1}">${u.is_admin ? 'Remove admin' : 'Make admin'}</button>
        <button class="btn ${u.status === 'active' ? 'danger-outline' : 'secondary'} sm" data-act="status" data-id="${u.id}" data-v="${u.status === 'active' ? 'suspended' : 'active'}">${u.status === 'active' ? 'Suspend' : 'Reactivate'}</button>`}</td></tr>`).join('')
    || '<tr><td colspan="7" class="center muted">No users match your search.</td></tr>'}</tbody></table>`;
}

try {
  await initApp({ admin: true });
  await load();
  qs('#search').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => load().catch(fail), 250); });
  qs('#list').addEventListener('click', async e => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const body = b.dataset.act === 'status' ? { status: b.dataset.v } : { isAdmin: b.dataset.v === '1' };
    if (body.status === 'suspended' && !await confirmDialog({ title: 'Suspend this user?', body: 'They will be signed out and cannot sign in until reactivated.', confirm: 'Suspend', danger: true })) return;
    if (body.isAdmin && !await confirmDialog({ title: 'Grant admin access?', body: 'Admins can manage users, roles and questions.', confirm: 'Make admin' })) return;
    try { await api('PATCH', `/api/admin/users/${b.dataset.id}`, body); toast('User updated'); await load(); } catch (err) { toast(err.message, 'error'); }
  });
} catch (e) { fail(e); }
