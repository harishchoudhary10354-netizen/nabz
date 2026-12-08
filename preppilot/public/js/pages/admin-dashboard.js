import { api, initApp, qs, esc, icon, fmtDate, fail } from '../app.js';

try {
  await initApp({ admin: true });
  const s = await api('GET', '/api/admin/stats');
  qs('#stats').innerHTML = `
    <div class="stat"><div class="k">${icon('users')}Total users</div><div class="v">${s.users.toLocaleString()}</div><div class="d"><span class="up">+${s.newUsers30d}</span> in 30 days${s.demoUsers ? ` · ${s.demoUsers} demo` : ''}</div></div>
    <div class="stat"><div class="k">${icon('video')}Interviews started</div><div class="v">${s.interviews30d.toLocaleString()}</div><div class="d">last 30 days</div></div>
    <div class="stat"><div class="k">${icon('chart')}Reports generated</div><div class="v">${s.completed30d.toLocaleString()}</div><div class="d">${s.interviews30d ? Math.round(s.completed30d / s.interviews30d * 100) : 0}% completion · avg ${s.averageScore ?? '—'}</div></div>
    <div class="stat"><div class="k">${icon('clock')}Interviewing now</div><div class="v">${s.activeNow}</div><div class="d">users in a live session</div></div>`;
  qs('#recent').innerHTML = `<table><thead><tr><th>User</th><th>Target role</th><th class="num">Interviews</th><th>Joined</th><th>Status</th></tr></thead><tbody>
    ${s.recentUsers.map(u => `<tr><td><b>${esc(u.first_name)} ${esc(u.last_name)}</b><span class="sub">${esc(u.email)}</span></td><td>${esc(u.role || '—')}</td><td class="num">${u.interviews}</td><td>${fmtDate(u.created_at)}</td>
      <td><span class="badge ${u.status === 'active' ? 'good' : 'bad'}"><span class="dot"></span>${u.status === 'active' ? 'Active' : 'Suspended'}</span></td></tr>`).join('')}</tbody></table>`;
} catch (e) { fail(e); }
