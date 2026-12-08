import { api, initApp, qs, esc, icon, tone, scoreLabel, cap, param, meters, fail, toast, busy } from '../app.js';
import { coverageList, followupBlock, SOURCE } from '../report-view.js';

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
  const model = q.modelAnswer;
  qs('#content').innerHTML = `
    <div class="page-head"><div><div class="crumbs"><a href="/reports/performance-report.html?id=${id}">${esc(iv.roleTitle)} report</a> / Question ${q.position}</div>
      <h1>Question ${q.position} of ${total}</h1></div><div class="row">${nav(q.position - 1, 'Previous', 'back')}${nav(q.position + 1, 'Next', 'arrow')}</div></div>
    <div class="grid main-side">
      <div>
        <section class="card">
          <div class="row-between"><span class="row"><span class="badge primary">${cap(q.category)}${q.topic ? ` · ${esc(q.topic)}` : ''}</span>${SOURCE[q.source] ? `<span class="badge">${SOURCE[q.source]}</span>` : ''}</span><span class="score-pill ${tone(q.score)}">${q.score ?? 0}/100 · ${scoreLabel(q.score ?? 0)}</span></div>
          <h2 class="question">${esc(q.text)}</h2>
          <div class="tabs mt" role="tablist">
            <button role="tab" class="tab active" aria-selected="true" data-tab="yours">Your answer</button>
            ${model ? '<button role="tab" class="tab" aria-selected="false" data-tab="model">Model answer</button><button role="tab" class="tab hide-sm" aria-selected="false" data-tab="both">Side by side</button>' : ''}
          </div>
          <div class="tab-panels" data-show="yours">
            <div class="panel yours"><span class="label">Your answer</span><div class="answer-quote">${q.skipped ? '<span class="muted">You skipped this question.</span>' : esc(q.answer)}</div>${followupBlock(q)}</div>
            ${model ? `<div class="panel model"><span class="label">${icon('book')} Model answer</span><div class="answer-quote model-answer">${esc(model)}</div>
              <p class="tiny muted mt-sm">One strong way to answer at this level. Use it for structure and key points; say it in your own words.</p></div>` : ''}
          </div>
          <div class="row mt no-print">
            <button class="btn" id="retryBtn" data-busy="Starting…">${icon('refresh')} Retry this question</button>
            ${model && 'speechSynthesis' in window ? `<button class="btn secondary" id="listenBtn">${icon('volume')} Listen to model answer</button>` : ''}
          </div>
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
        ${f.covered?.length ? `<section class="card">${coverageList(f.covered)}</section>` : ''}
        <section class="card"><h2>Delivery</h2><div class="kv mt">
          <div><span>Words</span><b>${m.words ?? 0}</b></div>
          <div><span>Pace</span><b>${m.wpm ? `${m.wpm} wpm` : '—'}</b></div>
          <div><span>Filler words</span><b>${m.fillers ?? 0}</b></div>
          <div><span>Hedging phrases</span><b>${m.hedges ?? 0}</b></div>
        </div></section>
      </div>
    </div>`;

  // Tabs: your answer / model answer / both
  const panels = qs('.tab-panels');
  document.querySelectorAll('.tab').forEach(t => {
    t.onclick = () => {
      document.querySelectorAll('.tab').forEach(x => { x.classList.toggle('active', x === t); x.setAttribute('aria-selected', String(x === t)); });
      panels.dataset.show = t.dataset.tab;
    };
  });
  qs('#retryBtn').onclick = async e => {
    try {
      const { interview } = await busy(e.currentTarget, () => api('POST', '/api/interviews/retry', { answerId: q.answerId }));
      location.href = `/interview/${interview.mode === 'voice' ? 'voice-interview' : 'interview-room'}.html?id=${interview.id}`;
    } catch (err) { toast(err.message, 'error'); }
  };
  if (qs('#listenBtn')) {
    let playing = false;
    const btn = qs('#listenBtn');
    const reset = () => { playing = false; btn.innerHTML = `${icon('volume')} Listen to model answer`; };
    btn.onclick = () => {
      if (playing) { speechSynthesis.cancel(); reset(); return; }
      const u = new SpeechSynthesisUtterance(model);
      const v = speechSynthesis.getVoices().find(x => /^en/i.test(x.lang) && /natural|neural|google/i.test(x.name)) || speechSynthesis.getVoices().find(x => /^en/i.test(x.lang));
      if (v) u.voice = v;
      u.onend = u.onerror = reset;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
      playing = true;
      btn.innerHTML = `${icon('x')} Stop`;
    };
    window.addEventListener('pagehide', () => speechSynthesis.cancel());
  }
} catch (e) { if (e) fail(e); }
