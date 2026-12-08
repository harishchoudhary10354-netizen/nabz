import { api, qs, esc, param, themeButton, emptyState } from '../app.js';
import { scoreHero, scoreSections, sharedQuestions, meta } from '../report-view.js';

themeButton(qs('#themeBtn'));
try {
  const { candidate, interview: iv } = await api('GET', `/api/shared/${encodeURIComponent(param('t') || '')}`, undefined, { redirectOn401: false });
  document.title = `${candidate}’s ${iv.roleTitle} interview · PrepPilot AI`;
  qs('#content').innerHTML = `
    <div class="page-head"><div><span class="eyebrow">Shared report</span><h1>${esc(candidate)}’s ${esc(iv.roleTitle)} interview</h1><p>${meta(iv)}</p></div></div>
    ${scoreHero(iv)}
    ${scoreSections(iv)}
    <section class="card flush mt"><div class="card-head" style="padding-bottom:16px"><div><h2>Answers and feedback</h2><p>Open a question to read the answer and the coaching</p></div></div>${sharedQuestions(iv)}</section>`;
} catch (e) {
  qs('#content').innerHTML = `<div class="card">${emptyState({ iconName: 'alert', title: 'This report isn’t available', body: e.message || 'The link may have been turned off.', action: '<a class="btn" href="/">Go to PrepPilot</a>' })}</div>`;
}
