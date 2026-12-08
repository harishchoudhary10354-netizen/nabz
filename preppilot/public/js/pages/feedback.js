import { api, initApp, qs, esc, icon, tone, scoreLabel, cap, param, meters, fail } from '../app.js';

try {
  await initApp();
  const id = Number(param('id'));
  const pos = Number(param('q')) || 1;
  if (!id) { location.replace('/reports/history.html'); throw null; }
  const { interview: iv } = await api('GET', `/api/interviews/${id}`);
  if (iv.status !== 'completed') { location.replace(`/reports/processing.html?id=${id}`); throw null; }
  const q = iv.questions.find(x => x.position === pos) || iv.questions[0];
  const f = q.feedback || {}, s = f.scores || {}, m = f.metrics || {};
  const total = iv.questions.length;
  const nav = (p, label, ic) => p >= 1 && p <= total ? `<a class="btn secondary sm" href="?id=${id}&q=${p}">${ic === 'back' ? icon('back') : ''}${label}${ic === 'arrow' ? icon('arrow') : ''}</a>` : '<span></span>';
  qs('#content').innerHTML = `
    <div class="page-head"><div><div class="crumbs"><a href="/reports/performance-report.html?id=${id}">${esc(iv.roleTitle)} report</a> / Question ${q.position}</div>
      <h1>Question ${q.position} of ${total}</h1></div><div class="row">${nav(q.position - 1, 'Previous', 'back')}${nav(q.position + 1, 'Next', 'arrow')}</div></div>
    <div class="grid main-side">
      <div>
        <section class="card">
          <div class="row-between"><span class="badge primary">${cap(q.category)}${q.topic ? ` · ${esc(q.topic)}` : ''}</span><span class="score-pill ${tone(q.score)}">${q.score ?? 0}/100 · ${scoreLabel(q.score ?? 0)}</span></div>
          <h2 class="question">${esc(q.text)}</h2>
          <span class="label mt">Your answer</span>
          <div class="answer-quote">${q.skipped ? '<span class="muted">You skipped this question.</span>' : esc(q.answer)}</div>
        </section>
        <section class="card">
          <h2>What went well</h2>
          ${f.strengths?.length ? `<ul class="checks mt">${f.strengths.map(x => `<li>${icon('check')}<span>${esc(x)}</span></li>`).join('')}</ul>` : '<p class="muted mt-sm">Nothing stood out yet. Use the suggestions below.</p>'}
          <h2 class="mt" style="margin-top:24px">Improve next time</h2>
          ${f.improvements?.length ? `<ul class="fixes mt">${f.improvements.map(x => `<li>${icon('alert')}<span>${esc(x)}</span></li>`).join('')}</ul>` : '<p class="muted mt-sm">No major issues found.</p>'}
          ${f.tip ? `<div class="callout mt"><b>Coaching tip</b>${esc(f.tip)}</div>` : ''}
        </section>
      </div>
      <div>
        <section class="card"><h2>Scores</h2><div class="mt">${meters([['Technical', s.technical], ['Communication', s.communication], ['Confidence', s.confidence], ['Clarity', s.clarity]])}</div></section>
        <section class="card"><h2>Delivery</h2><div class="kv mt">
          <div><span>Words</span><b>${m.words ?? 0}</b></div>
          <div><span>Pace</span><b>${m.wpm ? `${m.wpm} wpm` : '—'}</b></div>
          <div><span>Filler words</span><b>${m.fillers ?? 0}</b></div>
          <div><span>Hedging phrases</span><b>${m.hedges ?? 0}</b></div>
        </div></section>
      </div>
    </div>`;
} catch (e) { if (e) fail(e); }
