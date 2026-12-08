import { api, initApp, qs, esc, icon, fmtDate, scorePill, param, emptyState, fail, confirmDialog, toast, busy } from '../app.js';
import { scoreHero, scoreSections, kindLabel, SOURCE } from '../report-view.js';

function retryBanner(iv) {
  const r = iv.retryOf, now = iv.score;
  if (!r) return '';
  const d = now - (r.score ?? 0);
  return `<section class="card retry-compare">
    <div><span class="eyebrow">Retry result</span><h2 class="mt-sm">${d > 0 ? `You improved by ${d} points` : d === 0 ? 'Same score as last time' : `${-d} points lower than last time`}</h2>
      <p class="muted small">Compared with your first attempt on ${fmtDate(r.date)}.</p></div>
    <div class="compare"><div><span class="small muted">First attempt</span><b>${r.score ?? 0}</b></div>${icon('arrow')}<div><span class="small muted">This attempt</span><b class="${d > 0 ? 'up' : ''}">${now}</b></div></div>
    <a class="btn secondary sm" href="/reports/performance-report.html?id=${r.interviewId}">View first attempt</a>
  </section>`;
}

async function shareDialog(iv) {
  const d = document.createElement('dialog');
  const render = token => {
    const url = token ? `${location.origin}/r/${token}` : '';
    d.innerHTML = `<div class="dlg-head"><h2>Share this report</h2></div><div class="dlg-body">
      <p class="muted">Anyone with the link can see this report, your first name and your answers. They can’t see your email, resume or other interviews. Great for getting advice from a mentor or friend.</p>
      ${token ? `<div class="copy-row mt"><input readonly value="${esc(url)}" aria-label="Share link"><button type="button" class="btn" id="copyBtn">${icon('copy')} Copy</button></div>
        <p class="mt"><button type="button" class="btn ghost sm" id="unshareBtn">Turn off this link</button></p>`
      : `<p class="mt"><button type="button" class="btn" id="makeBtn" data-busy="Creating link…">${icon('share')} Create share link</button></p>`}</div>
      <div class="dlg-foot"><button type="button" class="btn secondary" id="doneBtn">Done</button></div>`;
    qs('#doneBtn', d).onclick = () => d.close();
    qs('#copyBtn', d)?.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { qs('input', d).select(); toast('Press Ctrl+C to copy'); }
    });
    qs('#makeBtn', d)?.addEventListener('click', async e => { const r = await busy(e.currentTarget, () => api('POST', `/api/interviews/${iv.id}/share`)); iv.shareToken = r.token; render(r.token); });
    qs('#unshareBtn', d)?.addEventListener('click', async () => { await api('DELETE', `/api/interviews/${iv.id}/share`); iv.shareToken = null; toast('Link turned off'); render(null); });
  };
  render(iv.shareToken);
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.showModal();
}

export async function retry(answerId, btn) {
  const { interview } = await (btn ? busy(btn, () => api('POST', '/api/interviews/retry', { answerId })) : api('POST', '/api/interviews/retry', { answerId }));
  location.href = `/interview/${interview.mode === 'voice' ? 'voice-interview' : 'interview-room'}.html?id=${interview.id}`;
}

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
  const weakest = iv.questions.filter(q => q.score != null).sort((a, b) => a.score - b.score)[0];
  document.title = `${iv.roleTitle} report · PrepPilot AI`;
  qs('#content').innerHTML = `
    <div class="page-head">
      <div><div class="crumbs"><a href="/reports/history.html">Reports</a> / ${fmtDate(iv.completedAt)}</div><h1>${esc(iv.roleTitle)}${iv.kind === 'full' ? ' interview' : ''}</h1>
        <p>${kindLabel(iv)} · ${esc(iv.difficulty)} · ${esc(iv.experience)}</p></div>
      <div class="row no-print"><button class="btn secondary" id="shareBtn">${icon('share')} Share</button><button class="btn secondary" id="printBtn">${icon('download')} PDF</button><a class="btn" href="/interview/interview-config.html">Practise again</a></div>
    </div>
    ${retryBanner(iv)}
    ${scoreHero(iv)}
    ${weakest && weakest.score < 75 && iv.kind !== 'retry' ? `<section class="card next-step no-print"><div class="icon-tile">${icon('refresh')}</div><div class="grow"><b>Quickest win: retry “${esc(weakest.text)}”</b><p class="muted small">It scored ${weakest.score}/100. Read the model answer first, then try again and compare.</p></div>
      <a class="btn secondary" href="/reports/question-feedback.html?id=${iv.id}&q=${weakest.position}">See model answer</a><button class="btn" id="retryWeakBtn" data-busy="Starting…">Retry now</button></section>` : ''}
    ${scoreSections(iv)}
    <section class="card flush mt">
      <div class="card-head" style="padding-bottom:16px"><div><h2>Question-by-question feedback</h2><p>Select a question to see detailed coaching and a model answer</p></div></div>
      ${iv.questions.map(q => `<a class="q-row" href="/reports/question-feedback.html?id=${iv.id}&q=${q.position}"><span class="n">${q.position}</span>
        <span class="txt"><b>${esc(q.text)}</b><span>${SOURCE[q.source] ? `<em class="src">${SOURCE[q.source]}</em> · ` : ''}${q.followupQ ? '<em class="src">Follow-up asked</em> · ' : ''}${q.skipped ? 'Skipped' : esc(q.feedback?.strengths?.[0] || q.feedback?.improvements?.[0] || '')}</span></span>${scorePill(q.score)}${icon('arrow')}</a>`).join('')}
    </section>
    <p class="center mt no-print"><button class="btn ghost sm" id="deleteBtn">${icon('trash')} Delete this report</button></p>`;
  qs('#printBtn').onclick = () => window.print();
  qs('#shareBtn').onclick = () => shareDialog(iv);
  if (qs('#retryWeakBtn')) qs('#retryWeakBtn').onclick = e => retry(weakest.answerId, e.currentTarget).catch(err => toast(err.message, 'error'));
  qs('#deleteBtn').onclick = async () => {
    if (!await confirmDialog({ title: 'Delete this report?', body: 'The interview and its feedback will be removed from your history.', confirm: 'Delete', danger: true })) return;
    await api('DELETE', `/api/interviews/${iv.id}`);
    toast('Report deleted');
    location.href = '/reports/history.html';
  };
} catch (e) { if (e) fail(e); }
