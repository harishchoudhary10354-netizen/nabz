import { api, qs, qsa, icon, themeButton, startDemo, esc } from '../app.js';

qsa('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
themeButton(qs('#themeBtn'));
qs('#demoBtn').onclick = e => startDemo(e.currentTarget);
api('GET', '/api/session').then(({ user }) => {
  if (!user) return;
  qs('#topnav').innerHTML = '<button class="btn ghost icon-only" id="themeBtn" type="button"></button><a href="/dashboard.html" class="btn">Go to dashboard</a>';
  themeButton(qs('#themeBtn'));
  qs('#heroActions').innerHTML = `<a class="btn lg" href="/dashboard.html">Continue, ${esc(user.firstName)}</a><a class="btn secondary lg" href="/interview/interview-config.html">Start an interview</a>`;
}).catch(() => {});
