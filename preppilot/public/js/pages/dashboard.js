import { api, initApp, qs, esc, icon, fmtDate, fmtDuration, scorePill, meters, emptyState, fail, cap, param, toast, plural } from '../app.js';

function renderChecklist(c) {
  if (!c || c.done === c.items.length || localStorage.getItem('pp-hide-checklist')) return;
  qs('#checklist').innerHTML = `<section class="card checklist">
    <div class="card-head"><div><h2>Get set up</h2><p>${c.done} of ${c.items.length} done</p></div><button class="btn ghost sm" id="hideChecklist" aria-label="Hide checklist">${icon('x')}</button></div>
    <div class="meter"><i style="width:${Math.round(c.done / c.items.length * 100)}%"></i></div>
    <ol class="check-items">${c.items.map(i => `<li class="${i.done ? 'done' : ''}"><span class="st">${i.done ? icon('check') : ''}</span>${i.done ? `<span>${esc(i.label)}</span>` : `<a href="${i.href}">${esc(i.label)}</a>`}</li>`).join('')}</ol>
  </section>`;
  qs('#hideChecklist').onclick = () => { localStorage.setItem('pp-hide-checklist', '1'); qs('#checklist').innerHTML = ''; };
}

// Streak, weekly goal and a 12-week activity calendar (weeks as columns, Monday at the top).
function renderHabit(a) {
  if (!a) return;
  const el = qs('#habit');
  el.hidden = false;
  const goalPct = Math.min(100, Math.round(a.thisWeek / a.weeklyGoal * 100));
  const level = n => n === 0 ? 0 : n === 1 ? 1 : n === 2 ? 2 : 3;
  const weeks = [];
  for (let i = 0; i < a.calendar.length; i += 7) weeks.push(a.calendar.slice(i, i + 7));
  const fmt = d => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const months = weeks.map((w, i) => { const m = new Date(`${w[0].date}T12:00:00`).toLocaleDateString(undefined, { month: 'short' }); const prev = i ? new Date(`${weeks[i - 1][0].date}T12:00:00`).toLocaleDateString(undefined, { month: 'short' }) : ''; return m !== prev ? m : ''; });
  el.innerHTML = `
    <div class="habit-stat"><div class="flame ${a.streak ? 'lit' : ''}">${icon('flame')}</div><div><div class="v">${plural(a.streak, 'day')}</div><div class="k">${a.streak ? (a.practisedToday ? 'Streak. You practised today' : 'Streak. Practise today to keep it') : 'No streak yet. Practise today to start one'}</div><div class="tiny muted">Best: ${plural(a.bestStreak, 'day')}</div></div></div>
    <div class="habit-stat"><div class="goal-ring" style="--p:${goalPct}"><b>${a.thisWeek}/${a.weeklyGoal}</b></div><div><div class="v">${a.thisWeek >= a.weeklyGoal ? 'Goal reached' : `${a.weeklyGoal - a.thisWeek} to go`}</div><div class="k">Weekly goal: ${plural(a.weeklyGoal, 'session')}</div><a class="tiny" href="/profile.html#goal">Change goal</a></div></div>
    <div class="heatmap-wrap"><div class="row-between"><span class="label">Last 12 weeks</span><span class="legend tiny muted">Less <i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i> More</span></div>
      <div class="heatmap" role="img" aria-label="Practice sessions over the last 12 weeks">
        <div class="hm-months">${months.map(m => `<span>${m}</span>`).join('')}</div>
        <div class="hm-grid">${weeks.map(w => `<div class="hm-col">${w.map(c => `<i class="l${level(c.count)}" data-tip="${fmt(c.date)}: ${c.count ? plural(c.count, 'session') : 'no practice'}"></i>`).join('')}</div>`).join('')}</div>
      </div>
      <div class="tooltip hidden" id="hmTip"></div></div>`;
  const tip = qs('#hmTip'), wrap = el.querySelector('.heatmap-wrap');
  el.querySelectorAll('.hm-grid i').forEach(c => {
    c.onmouseenter = () => { const r = c.getBoundingClientRect(), w = wrap.getBoundingClientRect(); tip.textContent = c.dataset.tip; tip.classList.remove('hidden'); tip.style.left = `${r.left - w.left + r.width / 2}px`; tip.style.top = `${r.top - w.top - 8}px`; };
    c.onmouseleave = () => tip.classList.add('hidden');
  });
}

try {
  const user = await initApp();
  qs('#hello').textContent = `Welcome, ${user.firstName}`;
  if (param('welcome')) toast('Your account is ready. Upload a resume or start your first interview.');
  const d = await api('GET', `/api/dashboard?tz=${new Date().getTimezoneOffset()}`);
  renderChecklist(d.checklist);
  renderHabit(d.activity);
  const s = d.stats;
  const change = s.scoreChange == null ? 'Average of last 10' : `<span class="${s.scoreChange >= 0 ? 'up' : 'down'}">${s.scoreChange >= 0 ? '↑' : '↓'} ${Math.abs(s.scoreChange)} pts vs last month</span>`;
  qs('#stats').innerHTML = `
    <div class="stat"><div class="k">${icon('star')}Average score</div><div class="v">${s.averageScore ?? '—'}${s.averageScore != null ? '<small>/100</small>' : ''}</div><div class="d">${change}</div></div>
    <div class="stat"><div class="k">${icon('video')}Interviews</div><div class="v">${s.interviews}</div><div class="d">${s.interviewsThisWeek} this week</div></div>
    <div class="stat"><div class="k">${icon('clock')}Practice time</div><div class="v">${fmtDuration(s.practiceSec)}</div><div class="d">${fmtDuration(s.practiceWeekSec)} this week</div></div>
    <div class="stat"><div class="k">${icon('target')}Readiness</div><div class="v">${s.readiness != null ? `${s.readiness}%` : '—'}</div><div class="d">${s.targetRole ? esc(s.targetRole) : '<a href="/profile.html">Set a target role</a>'}</div></div>`;

  const ip = d.inProgress;
  qs('#continue').innerHTML = ip
    ? `<div class="hero-row"><div class="icon-tile">${icon(ip.mode === 'voice' ? 'mic' : 'video')}</div>
        <div class="grow"><h3>${esc(ip.role_title)} mock interview</h3><p class="muted small">${ip.done} of ${ip.total} answered · ${cap(ip.mode)}</p>
        <div class="meter mt-sm"><i style="width:${Math.round(ip.done / ip.total * 100)}%"></i></div></div>
        <a class="btn sm" href="/interview/${ip.mode === 'voice' ? 'voice-interview' : 'interview-room'}.html?id=${ip.id}">Resume</a></div>`
    : `<div class="hero-row"><div class="icon-tile">${icon('sparkle')}</div><div class="grow"><h3>${s.interviews ? 'Ready for another round?' : 'Take your first mock interview'}</h3>
        <p class="muted small">${s.targetRole ? `Practise ${esc(s.targetRole)} questions` : 'Choose a role'} · about 15–20 minutes</p></div>
        <a class="btn sm" href="/interview/interview-config.html">Start</a></div>`;
  if (!d.hasResume) qs('#continue').insertAdjacentHTML('beforeend', `<div class="list-item mt"><div class="icon-tile warn">${icon('file')}</div><div class="grow"><h3>Add your resume</h3><p class="muted small">Find skill gaps for your target role.</p></div><a class="btn secondary sm" href="/resume/resume-upload.html">Upload</a></div>`);

  const k = d.skills;
  qs('#skills').innerHTML = k.technical == null
    ? emptyState({ iconName: 'chart', title: 'No scores yet', body: 'Your skill breakdown appears after your first interview.' })
    : meters([['Technical', k.technical], ['Communication', k.communication], ['Confidence', k.confidence], ['Clarity', k.clarity]]);

  qs('#recent').innerHTML = d.recent.length
    ? `<table><thead><tr><th>Interview</th><th class="hide-sm">Mode</th><th>Date</th><th class="num">Score</th><th></th></tr></thead><tbody>
      ${d.recent.map(r => `<tr><td><b>${esc(r.role_title)}</b>${r.kind === 'drill' ? ` <span class="badge">Drill · ${esc(r.focus)}</span>` : r.kind === 'retry' ? ' <span class="badge">Retry</span>' : ''}</td><td class="hide-sm">${cap(r.mode)}</td><td class="nowrap">${fmtDate(r.date)}</td><td class="num">${r.status === 'completed' ? scorePill(r.score) : '<span class="badge">Scoring…</span>'}</td>
        <td class="num"><a href="/reports/performance-report.html?id=${r.id}">Report</a></td></tr>`).join('')}</tbody></table>`
    : emptyState({ iconName: 'video', title: 'No interviews yet', body: 'Completed interviews and their scores will show here.', action: '<a class="btn" href="/interview/interview-config.html">Start your first interview</a>' });
} catch (e) { fail(e); }
