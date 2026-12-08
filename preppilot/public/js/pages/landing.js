import { api, qs } from '../app.js';
api('GET', '/api/session').then(({ user }) => {
  if (!user) return;
  qs('#topnav').innerHTML = '<a href="/dashboard.html" class="btn">Go to dashboard</a>';
  qs('#heroActions').innerHTML = `<a class="btn lg" href="/dashboard.html">Continue, ${user.firstName.replace(/[<>&"]/g, '')}</a><a class="btn secondary lg" href="/interview/interview-config.html">Start an interview</a>`;
}).catch(() => {});
