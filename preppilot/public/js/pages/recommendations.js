import { api, initApp, qs, esc, icon, emptyState, fail, toast } from '../app.js';

async function load() {
  const { recommendations: recs } = await api('GET', '/api/recommendations');
  const tagTone = { 'HIGH IMPACT': 'bad', SKILL: 'primary', PROFILE: 'warn', HABIT: 'good', 'GET STARTED': 'primary' };
  qs('#recs').innerHTML = recs.length ? recs.map(r => `<div class="card rec ${r.done ? 'done' : ''}">
      <div><span class="badge ${tagTone[r.tag] || ''}">${esc(r.tag)}</span></div>
      <h3>${esc(r.title)}</h3><p>${esc(r.body)}</p>
      <div class="actions">${r.action && !r.done ? `<a class="btn sm" href="${esc(r.action.href)}">${esc(r.action.label)}</a>` : ''}
        <button class="btn ${r.done ? 'ghost' : 'secondary'} sm" data-key="${esc(r.key)}" data-done="${r.done}">${r.done ? 'Mark as not done' : `${icon('check')} Mark complete`}</button></div></div>`).join('')
    : `<div class="card" style="grid-column:1/-1">${emptyState({ iconName: 'star', title: 'You’re all caught up', body: 'Complete another interview to get fresh recommendations.' })}</div>`;
}

try {
  await initApp();
  await load();
  qs('#recs').addEventListener('click', async e => {
    const b = e.target.closest('button[data-key]'); if (!b) return;
    try {
      await api('POST', '/api/recommendations/done', { key: b.dataset.key, done: b.dataset.done !== 'true' });
      await load();
      if (b.dataset.done !== 'true') toast('Nice work. Marked complete.');
    } catch (err) { toast(err.message, 'error'); }
  });
} catch (e) { fail(e); }
