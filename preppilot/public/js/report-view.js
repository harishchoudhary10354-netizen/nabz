// Report rendering shared by the signed-in report and the public share page.
import { esc, icon, fmtDate, fmtDuration, scoreLabel, tone, scorePill, cap } from './app.js';

export const ring = s => {
  const c = 2 * Math.PI * 56;
  return `<div class="ring"><svg viewBox="0 0 132 132"><circle class="track" cx="66" cy="66" r="56"/><circle class="val" cx="66" cy="66" r="56" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - s / 100)}"/></svg>
    <div class="num"><b>${s}</b><span>out of 100</span></div></div>`;
};
export const SOURCE = { resume: 'From your resume', jd: 'From the job post' };
export const kindLabel = iv => iv.kind === 'retry' ? 'Question retry' : iv.kind === 'drill' ? `Topic drill · ${esc(iv.focus)}` : `${cap(iv.mode)} interview`;

export function headline(iv) {
  return iv.score >= 70 ? 'Great work. You’re interview-ready in several areas.' : iv.score >= 50 ? 'Solid foundation, with clear areas to improve.' : 'A good starting point. Focus on the fixes below.';
}

export function scoreSections(iv) {
  const s = iv.scores, m = iv.metrics;
  const dims = [['Technical', s.technical], ['Communication', s.communication], ['Confidence', s.confidence], ['Clarity', s.clarity]];
  return `
    <div class="stats mt">${dims.map(([k, v]) => `<div class="stat"><div class="k">${k}</div><div class="v">${v ?? 0}<small>%</small></div><div class="d">${scoreLabel(v ?? 0)}</div></div>`).join('')}</div>
    <div class="grid two">
      <section class="card"><div class="card-head"><div><h2>Score by skill</h2><p>Averaged across answered questions</p></div></div>
        <div class="bars">${dims.map(([k, v]) => `<div class="bar" title="${k}: ${v ?? 0}%"><span class="val">${v ?? 0}</span><i style="height:${v ?? 0}%"></i></div>`).join('')}</div>
        <div class="bar-labels">${dims.map(([k]) => `<span>${k}</span>`).join('')}</div></section>
      <section class="card"><div class="card-head"><div><h2>Delivery</h2><p>How you answered</p></div></div>
        <div class="kv">
          <div><span>Questions answered</span><b>${m.answered ?? 0} of ${iv.questions.length}</b></div>
          ${iv.questions.some(q => q.followupQ) ? `<div><span>Follow-ups answered</span><b>${iv.questions.filter(q => q.followupQ && q.followupA).length} of ${iv.questions.filter(q => q.followupQ).length}</b></div>` : ''}
          <div><span>Words spoken or written</span><b>${m.words ?? 0}</b></div>
          <div><span>Speaking pace</span><b>${m.wpm ? `${m.wpm} wpm <span class="badge ${m.wpm >= 110 && m.wpm <= 170 ? 'good' : 'warn'}">${m.wpm < 110 ? 'Slow' : m.wpm > 170 ? 'Fast' : 'Good'}</span>` : '<span class="muted">Typed answers</span>'}</b></div>
          <div><span>Filler words</span><b>${m.fillers ?? 0} <span class="badge ${(m.fillers ?? 0) <= (m.words || 1) / 50 ? 'good' : 'warn'}">${(m.fillers ?? 0) <= (m.words || 1) / 50 ? 'Low' : 'High'}</span></b></div>
          <div><span>Time taken</span><b>${fmtDuration(iv.durationSec)}</b></div>
        </div></section>
    </div>`;
}

export function scoreHero(iv) {
  return `<section class="card">
      <div class="score-hero">${ring(iv.score)}
        <div class="grow"><span class="badge ${tone(iv.score)}">${scoreLabel(iv.score)}</span>
          <h2 class="mt-sm">${headline(iv)}</h2>
          <p class="muted mt-sm">${esc(iv.summary)}</p>
          <p class="tiny muted mt">${iv.evaluator === 'claude' ? 'Scored by Claude (AI).' : 'Scored by PrepPilot’s built-in rules (keywords, structure, length, filler words and pace).'}</p></div>
      </div>
    </section>`;
}

// Key points a strong answer covers, ticked when the candidate mentioned them.
export function coverageList(covered) {
  if (!covered?.length) return '';
  const hit = covered.filter(c => c.hit).length;
  return `<div class="coverage"><div class="row-between"><span class="label">Key points covered</span><span class="small muted">${hit} of ${covered.length}</span></div>
    <ul>${covered.map(c => `<li class="${c.hit ? 'hit' : ''}">${icon(c.hit ? 'check' : 'x')}<span>${esc(c.point)}</span></li>`).join('')}</ul></div>`;
}

export function followupBlock(q) {
  if (!q.followupQ) return '';
  return `<div class="followup-block"><span class="label">${icon('sparkle')} Interviewer follow-up</span><p class="fq">${esc(q.followupQ)}</p>
    <div class="answer-quote">${q.followupA ? esc(q.followupA) : '<span class="muted">No answer given.</span>'}</div></div>`;
}

// The public page shows every question inline, since it has no question pages.
export function sharedQuestions(iv) {
  return iv.questions.map(q => {
    const f = q.feedback || {};
    return `<details class="q-detail"><summary><span class="n">${q.position}</span><span class="txt"><b>${esc(q.text)}</b><span>${q.skipped ? 'Skipped' : esc(f.strengths?.[0] || f.improvements?.[0] || '')}</span></span>${scorePill(q.score)}</summary>
      <div class="q-body">
        <span class="label">Answer</span><div class="answer-quote">${q.skipped ? '<span class="muted">Skipped.</span>' : esc(q.answer)}</div>
        ${followupBlock(q)}
        ${coverageList(f.covered)}
        ${f.strengths?.length ? `<span class="label mt">What went well</span><ul class="checks">${f.strengths.map(x => `<li>${icon('check')}<span>${esc(x)}</span></li>`).join('')}</ul>` : ''}
        ${f.improvements?.length ? `<span class="label mt">To improve</span><ul class="fixes">${f.improvements.map(x => `<li>${icon('alert')}<span>${esc(x)}</span></li>`).join('')}</ul>` : ''}
      </div></details>`;
  }).join('');
}

export const meta = iv => `${kindLabel(iv)} · ${cap(iv.difficulty)} · ${esc(iv.experience)} · ${fmtDuration(iv.durationSec)} · ${fmtDate(iv.completedAt)}`;
