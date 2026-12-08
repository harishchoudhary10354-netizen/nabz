import { api, initApp, qs, esc, cap, fail, toast, formData, busy, showError } from '../app.js';

let roles = [], editing = null, qRole = null;

async function load() {
  const r = await api('GET', '/api/admin/roles');
  roles = r.roles;
  qs('#generalCount').textContent = `${r.generalQuestions} active questions shared by every role`;
  qs('#list').innerHTML = `<table><thead><tr><th>Role</th><th>Core skills</th><th class="num">Questions</th><th class="num">Interviews</th><th>Status</th><th></th></tr></thead><tbody>
    ${roles.map(x => `<tr><td><b>${esc(x.title)}</b><span class="sub">${esc(x.description)}</span></td>
      <td><span class="small muted">${x.skills.slice(0, 5).map(esc).join(', ')}${x.skills.length > 5 ? ` +${x.skills.length - 5}` : ''}</span></td>
      <td class="num">${x.questions}</td><td class="num">${x.interviews}</td>
      <td><span class="badge ${x.active ? 'good' : ''}"><span class="dot"></span>${x.active ? 'Active' : 'Hidden'}</span></td>
      <td class="num nowrap"><button class="btn ghost sm" data-edit="${x.id}">Edit</button><button class="btn secondary sm" data-qs="${x.id}">Questions</button></td></tr>`).join('')}</tbody></table>`;
}

function openRole(role) {
  editing = role;
  const f = qs('#roleForm');
  qs('#roleDlgTitle').textContent = role ? `Edit ${role.title}` : 'Add role';
  f.title.value = role?.title || ''; f.description.value = role?.description || ''; f.skills.value = (role?.skills || []).join(', '); f.active.checked = role ? !!role.active : true;
  qs('#roleError').classList.add('hidden');
  qs('#roleDlg').showModal();
}

async function loadQuestions() {
  const { questions } = await api('GET', `/api/admin/roles/${qRole}/questions`);
  qs('#qList').innerHTML = questions.length ? `<div class="table-wrap"><table><thead><tr><th>Question</th><th>Type</th><th>Level</th><th></th></tr></thead><tbody>
    ${questions.map(x => `<tr class="${x.active ? '' : 'muted'}"><td>${esc(x.text)}<span class="sub">${x.keywords.map(esc).join(', ')}</span>${x.model_answer ? '<span class="sub">✓ Model answer</span>' : ''}</td><td>${cap(x.category)}${x.topic ? `<span class="sub">${esc(x.topic)}</span>` : ''}</td><td>${cap(x.difficulty)}</td>
      <td class="num"><button class="btn ${x.active ? 'ghost' : 'secondary'} sm" data-q="${x.id}" data-v="${x.active ? 0 : 1}">${x.active ? 'Disable' : 'Enable'}</button></td></tr>`).join('')}</tbody></table></div>`
    : '<p class="muted">No questions yet. Add the first one below.</p>';
}

async function openQuestions(id) {
  qRole = id;
  qs('#qDlgTitle').textContent = id === 'general' ? 'General behavioural questions' : `${roles.find(r => r.id === id).title} questions`;
  qs('#qCat').value = id === 'general' ? 'behavioural' : 'technical';
  qs('#qCat').disabled = id === 'general';
  await loadQuestions();
  qs('#qDlg').showModal();
}

try {
  await initApp({ admin: true });
  await load();
  qs('#addRole').onclick = () => openRole(null);
  document.addEventListener('click', e => { const c = e.target.closest('[data-close]'); if (c) c.closest('dialog').close(); });
  qs('#list').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.edit) openRole(roles.find(r => r.id === Number(b.dataset.edit)));
    if (b.dataset.qs) openQuestions(Number(b.dataset.qs)).catch(fail);
  });
  qs('#generalBtn').onclick = () => openQuestions('general').catch(fail);

  qs('#roleForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = formData(e.target);
    const body = { title: f.title, description: f.description, skills: f.skills, active: !!f.active };
    try {
      await busy(e.submitter, () => editing ? api('PUT', `/api/admin/roles/${editing.id}`, body) : api('POST', '/api/admin/roles', body));
      qs('#roleDlg').close();
      toast(editing ? 'Role updated' : 'Role added');
      await load();
    } catch (err) { showError(qs('#roleError'), err); }
  });

  qs('#qList').addEventListener('click', async e => {
    const b = e.target.closest('button[data-q]'); if (!b) return;
    try { await api('PATCH', `/api/admin/questions/${b.dataset.q}`, { active: b.dataset.v === '1' }); await loadQuestions(); await load(); } catch (err) { toast(err.message, 'error'); }
  });
  qs('#qForm').addEventListener('submit', async e => {
    e.preventDefault();
    qs('#qError').classList.add('hidden');
    const f = formData(e.target);
    if (qRole === 'general') f.category = 'behavioural';
    try {
      await busy(e.submitter, () => api('POST', `/api/admin/roles/${qRole}/questions`, f));
      e.target.text.value = ''; e.target.keywords.value = ''; e.target.topic.value = ''; e.target.modelAnswer.value = '';
      toast('Question added');
      await loadQuestions(); await load();
    } catch (err) { showError(qs('#qError'), err); }
  });
} catch (e) { fail(e); }
