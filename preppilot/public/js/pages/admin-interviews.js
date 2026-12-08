import { api, initApp, qs, esc, fmtDateTime, scorePill, cap, fail } from '../app.js';

async function load() {
  const { interviews, serverNow } = await api('GET', `/api/admin/interviews${qs('#status').value ? `?status=${qs('#status').value}` : ''}`);
  const st = i => {
    if (i.status === 'completed') return '<span class="badge good"><span class="dot"></span>Completed</span>';
    if (i.status === 'abandoned') return '<span class="badge">Abandoned</span>';
    if (i.status === 'evaluating') return '<span class="badge primary">Scoring</span>';
    return serverNow < i.started_at + i.time_limit_sec * 1000 ? '<span class="badge warn live"><span class="dot"></span>Live</span>' : '<span class="badge">Unfinished</span>';
  };
  qs('#count').textContent = `${interviews.length} interview${interviews.length === 1 ? '' : 's'}`;
  qs('#list').innerHTML = `<table><thead><tr><th>User</th><th>Role</th><th>Mode</th><th>Started</th><th class="num">Progress</th><th class="num">Score</th><th>Status</th></tr></thead><tbody>
    ${interviews.map(i => `<tr><td><b>${esc(i.user_name)}</b><span class="sub">${esc(i.email)}</span></td><td>${esc(i.role_title)}</td><td>${cap(i.mode)}</td><td>${fmtDateTime(i.started_at)}</td>
      <td class="num">${i.done}/${i.total}</td><td class="num">${scorePill(i.score)}${i.evaluator ? `<span class="sub">${i.evaluator === 'claude' ? 'Claude' : 'Rules'}</span>` : ''}</td><td>${st(i)}</td></tr>`).join('')
    || '<tr><td colspan="7" class="center muted">No interviews yet.</td></tr>'}</tbody></table>`;
}

try {
  await initApp({ admin: true });
  await load();
  qs('#status').onchange = () => load().catch(fail);
  qs('#refresh').onclick = () => load().catch(fail);
} catch (e) { fail(e); }
