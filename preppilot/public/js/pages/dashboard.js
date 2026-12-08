import { api, initApp, qs, esc, icon, fmtDate, fmtDuration, scorePill, meters, emptyState, fail, cap, param, toast } from '../app.js';

try {
  const user = await initApp();
  qs('#hello').textContent = `Welcome, ${user.firstName}`;
  if (param('welcome')) toast('Your account is ready. Upload a resume or start your first interview.');
  const d = await api('GET', '/api/dashboard');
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
      ${d.recent.map(r => `<tr><td><b>${esc(r.role_title)}</b></td><td class="hide-sm">${cap(r.mode)}</td><td class="nowrap">${fmtDate(r.date)}</td><td class="num">${r.status === 'completed' ? scorePill(r.score) : '<span class="badge">Scoring…</span>'}</td>
        <td class="num"><a href="/reports/performance-report.html?id=${r.id}">Report</a></td></tr>`).join('')}</tbody></table>`
    : emptyState({ iconName: 'video', title: 'No interviews yet', body: 'Completed interviews and their scores will show here.', action: '<a class="btn" href="/interview/interview-config.html">Start your first interview</a>' });
} catch (e) { fail(e); }
