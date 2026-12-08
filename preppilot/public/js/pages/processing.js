import { api, qs, qsa, param, showError } from '../app.js';

const id = Number(param('id'));
const steps = qsa('#steps > div');
let step = 1;
const check = '<svg class="i" viewBox="0 0 24 24"><path d="m5 12 5 5L20 7"/></svg>';
const advance = () => {
  if (step >= steps.length - 1) return;
  steps[step].className = 'done'; steps[step].querySelector('.st').innerHTML = check;
  step++; steps[step].className = 'active';
};
const timer = setInterval(advance, 2500);
const done = () => {
  clearInterval(timer);
  while (step < steps.length - 1) advance();
  steps[step].className = 'done'; steps[step].querySelector('.st').innerHTML = check;
  setTimeout(() => location.replace(`/reports/performance-report.html?id=${id}`), 600);
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

try {
  if (!id) throw new Error('No interview selected');
  const r = await api('POST', `/api/interviews/${id}/finish`);
  if (r.interview?.status === 'completed') done();
  else {
    // Another tab is already scoring it: wait for that to finish.
    for (let i = 0; i < 90; i++) {
      await sleep(2000);
      const { interview } = await api('GET', `/api/interviews/${id}`);
      if (interview.status === 'completed') { done(); break; }
      if (interview.status === 'in_progress') { await api('POST', `/api/interviews/${id}/finish`); }
    }
  }
} catch (e) {
  clearInterval(timer);
  qs('#loader').classList.add('hidden');
  qs('#title').textContent = 'We couldn’t score this interview';
  qs('#sub').innerHTML = 'Your answers are saved. <a href="">Try again</a> or go to your <a href="/dashboard.html">dashboard</a>.';
  showError(qs('#error'), e);
}
