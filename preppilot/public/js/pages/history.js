import { api, initApp, qs, esc, fmtDate, fmtDuration, scorePill, cap, emptyState, fail } from '../app.js';

try {
  await initApp();
  const { interviews } = await api('GET', '/api/interviews');
  const status = i => i.status === 'completed' ? scorePill(i.score) : i.status === 'in_progress' ? '<span class="badge warn"><span class="dot"></span>In progress</span>' : '<span class="badge">Scoring…</span>';
  const link = i => i.status === 'in_progress' ? `/interview/${i.mode === 'voice' ? 'voice-interview' : 'interview-room'}.html?id=${i.id}` : `/reports/performance-report.html?id=${i.id}`;
  qs('#list').innerHTML = interviews.length
    ? `<table><thead><tr><th>Interview</th><th class="hide-sm">Mode</th><th>Date</th><th class="hide-sm">Duration</th><th class="num">Score</th><th></th></tr></thead><tbody>
      ${interviews.map(i => `<tr><td><b>${esc(i.roleTitle)}</b>${i.kind === 'drill' ? ` <span class="badge">Drill · ${esc(i.focus)}</span>` : i.kind === 'retry' ? ' <span class="badge">Retry</span>' : ''}</td><td class="hide-sm">${cap(i.mode)}</td><td class="nowrap">${fmtDate(i.completedAt || i.startedAt)}</td><td class="hide-sm">${i.durationSec ? fmtDuration(i.durationSec) : '—'}</td>
        <td class="num">${status(i)}</td><td class="num"><a href="${link(i)}">${i.status === 'in_progress' ? 'Resume' : 'Report'}</a></td></tr>`).join('')}</tbody></table>`
    : emptyState({ iconName: 'chart', title: 'No interviews yet', body: 'Your completed interviews and reports will appear here.', action: '<a class="btn" href="/interview/interview-config.html">Start your first interview</a>' });
} catch (e) { fail(e); }
