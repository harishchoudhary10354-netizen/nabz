import { api, initApp, qs, esc, icon, fmtDate, fmtDuration, scoreLabel, tone, scorePill, cap, param, emptyState, fail, confirmDialog, toast } from '../app.js';

const ring = s => {
  const c = 2 * Math.PI * 56;
  return `<div class="ring"><svg viewBox="0 0 132 132"><circle class="track" cx="66" cy="66" r="56"/><circle class="val" cx="66" cy="66" r="56" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - s / 100)}"/></svg>
    <div class="num"><b>${s}</b><span>out of 100</span></div></div>`;
};

try {
  await initApp();
  let id = Number(param('id'));
  if (!id) {
    const { interviews } = await api('GET', '/api/interviews');
    const latest = interviews.find(i => i.status === 'completed');
    if (!latest) {
      qs('#content').innerHTML = `<div class="page-head"><div><span class="eyebrow">Reports</span><h1>Interview report</h1></div></div><div class="card">${emptyState({ iconName: 'chart', title: 'No reports yet', body: 'Finish an interview to get a detailed report.', action: '<a class="btn" href="/interview/interview-config.html">Start interview</a>' })}</div>`;
      throw null;
    }
    id = latest.id;
  }
  const { interview: iv } = await api('GET', `/api/interviews/${id}`);
  if (iv.status === 'in_progress' || iv.status === 'evaluating') { location.replace(`/reports/processing.html?id=${id}`); throw null; }
  const s = iv.scores, m = iv.metrics;
  const dims = [['Technical', s.technical], ['Communication', s.communication], ['Confidence', s.confidence], ['Clarity', s.clarity]];
  document.title = `${iv.roleTitle} report · PrepPilot AI`;
  qs('#content').innerHTML = `
    <div class="page-head">
      <div><div class="crumbs"><a href="/reports/history.html">Reports</a> / ${fmtDate(iv.completedAt)}</div><h1>${esc(iv.roleTitle)} interview</h1>
        <p>${cap(iv.mode)} interview · ${cap(iv.difficulty)} · ${esc(iv.experience)} · ${fmtDuration(iv.durationSec)}</p></div>
      <div class="row no-print"><button class="btn secondary" id="printBtn">${icon('download')} Export PDF</button><a class="btn" href="/interview/interview-config.html">Practise again</a></div>
    </div>
    <section class="card">
      <div class="score-hero">${ring(iv.score)}
        <div class="grow"><span class="badge ${tone(iv.score)}">${scoreLabel(iv.score)}</span>
          <h2 class="mt-sm">${iv.score >= 70 ? 'Great work. You’re interview-ready in several areas.' : iv.score >= 50 ? 'Solid foundation, with clear areas to improve.' : 'A good starting point. Focus on the fixes below.'}</h2>
          <p class="muted mt-sm">${esc(iv.summary)}</p>
          <p class="tiny muted mt">${iv.evaluator === 'claude' ? 'Scored by Claude (AI).' : 'Scored by PrepPilot’s built-in rules (keywords, structure, length, filler words and pace).'}</p></div>
      </div>
    </section>
    <div class="stats mt">${dims.map(([k, v]) => `<div class="stat"><div class="k">${k}</div><div class="v">${v ?? 0}<small>%</small></div><div class="d">${scoreLabel(v ?? 0)}</div></div>`).join('')}</div>
    <div class="grid two">
      <section class="card"><div class="card-head"><div><h2>Score by skill</h2><p>Averaged across answered questions</p></div></div>
        <div class="bars">${dims.map(([k, v]) => `<div class="bar" title="${k}: ${v ?? 0}%"><span class="val">${v ?? 0}</span><i style="height:${v ?? 0}%"></i></div>`).join('')}</div>
        <div class="bar-labels">${dims.map(([k]) => `<span>${k}</span>`).join('')}</div></section>
      <section class="card"><div class="card-head"><div><h2>Delivery</h2><p>How you answered</p></div></div>
        <div class="kv">
          <div><span>Questions answered</span><b>${m.answered ?? 0} of ${iv.questions.length}</b></div>
          <div><span>Words spoken or written</span><b>${m.words ?? 0}</b></div>
          <div><span>Speaking pace</span><b>${m.wpm ? `${m.wpm} wpm <span class="badge ${m.wpm >= 110 && m.wpm <= 170 ? 'good' : 'warn'}">${m.wpm < 110 ? 'Slow' : m.wpm > 170 ? 'Fast' : 'Good'}</span>` : '<span class="muted">Typed answers</span>'}</b></div>
          <div><span>Filler words</span><b>${m.fillers ?? 0} <span class="badge ${(m.fillers ?? 0) <= (m.words || 1) / 50 ? 'good' : 'warn'}">${(m.fillers ?? 0) <= (m.words || 1) / 50 ? 'Low' : 'High'}</span></b></div>
          <div><span>Time taken</span><b>${fmtDuration(iv.durationSec)}</b></div>
        </div></section>
    </div>
    <section class="card flush mt">
      <div class="card-head" style="padding-bottom:16px"><div><h2>Question-by-question feedback</h2><p>Select a question for detailed coaching</p></div></div>
      ${iv.questions.map(q => `<a class="q-row" href="/reports/question-feedback.html?id=${iv.id}&q=${q.position}"><span class="n">${q.position}</span>
        <span class="txt"><b>${esc(q.text)}</b><span>${q.skipped ? 'Skipped' : esc(q.feedback?.strengths?.[0] || q.feedback?.improvements?.[0] || '')}</span></span>${scorePill(q.score)}${icon('arrow')}</a>`).join('')}
    </section>
    <p class="center mt no-print"><button class="btn ghost sm" id="deleteBtn">${icon('trash')} Delete this report</button></p>`;
  qs('#printBtn').onclick = () => window.print();
  qs('#deleteBtn').onclick = async () => {
    if (!await confirmDialog({ title: 'Delete this report?', body: 'The interview and its feedback will be removed from your history.', confirm: 'Delete', danger: true })) return;
    await api('DELETE', `/api/interviews/${iv.id}`);
    toast('Report deleted');
    location.href = '/reports/history.html';
  };
} catch (e) { if (e) fail(e); }
