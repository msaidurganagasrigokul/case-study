const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmtSize = (b) => (b < 1024 ? `${b} B` : `${(b / 1024).toFixed(1)} KB`);
const fileUrl = (id) => `/api/files/${encodeURIComponent(id)}`;
const isError = (status) => status === 0 || status >= 300;
const AUTO_SCROLL = true;
let auth = null; // Kept in memory; refreshing the page logs the user out.
let authMode = 'login';
let pendingDelete = [];
const authHeader = () => (auth ? { Authorization: `Bearer ${auth.token}` } : {});

function setField(input, ok, msg) {
  const field = input.closest('.field');
  field.classList.toggle('valid', ok);
  field.classList.toggle('invalid', !ok);
  field.querySelector('.msg').textContent = ok ? '✓ Looks good' : msg;
  return ok;
}
const notEmpty = (msg) => (el) => setField(el, el.value.trim() !== '', msg);
const hasFile = (msg) => (el) => setField(el, el.files.length > 0, msg);
const rules = {
  username: notEmpty('Enter a username'),
  password: (el) => setField(el, el.value.length >= 8, 'At least 8 characters'),
  file: hasFile('Choose a file'),
  editId: notEmpty('Enter a file ID'),
  newName: notEmpty('Enter a new name'),
  newFile: hasFile('Choose a replacement file'),
  delName: notEmpty('Enter a file name'),
};
const isValid = (...ids) => ids.map((id) => rules[id]($(id))).every(Boolean);
Object.keys(rules).forEach((id) => {
  const el = $(id);
  el.addEventListener(el.type === 'file' ? 'change' : 'input', () => rules[id](el));
});
function clearFields(...ids) {
  ids.forEach((id) => {
    $(id).value = '';
    const field = $(id).closest('.field');
    field.classList.remove('valid', 'invalid');
    field.querySelector('.msg').textContent = '';
  });
}

function toggleMenu(open = $('menuList').hidden) {
  $('menuList').hidden = !open;
  $('menuBtn').setAttribute('aria-expanded', String(open));
}
function setAuth(value) {
  auth = value;
  $('guestActions').hidden = Boolean(value);
  $('userMenu').hidden = !value;
  $('whoami').textContent = value ? value.username : '';
  toggleMenu(false);
}
function setMode(mode) {
  authMode = mode;
  const isLogin = mode === 'login';
  $('authTitle').textContent = isLogin ? 'Login' : 'Create an account';
  $('authSubmit').textContent = isLogin ? 'Login' : 'Register';
  $('switchText').textContent = isLogin ? 'No account yet?' : 'Already registered?';
  $('authSwitch').textContent = isLogin ? 'Register' : 'Login';
  $('password').autocomplete = isLogin ? 'current-password' : 'new-password';
  $('authError').textContent = '';
}
function openAuth(mode) {
  setMode(mode);
  clearFields('username', 'password');
  $('authDialog').showModal();
  $('username').focus();
}
function closeAuth() {
  $('authDialog').close();
}
function handleBackdropClick(e) {
  if (e.target === $('authDialog')) closeAuth();
}
function handleOutsideClick(e) {
  if (!$('userMenu').contains(e.target)) toggleMenu(false);
}
function handleKeydown(e) {
  if (e.key === 'Escape') toggleMenu(false);
}

async function request(method, url, body) {
  const opts = { method, headers: authHeader() };
  if (body instanceof FormData) opts.body = body;
  else if (body) { opts.body = JSON.stringify(body); opts.headers['Content-Type'] = 'application/json'; }
  const t0 = performance.now();
  let status = 0;
  let data;
  try {
    const res = await fetch(url, opts);
    status = res.status;
    const text = await res.text();
    try { data = JSON.parse(text); } catch { data = text; }
  } catch (err) {
    data = { error: `Could not reach the server: ${err.message}` };
  }
  if (status === 401 && auth && !url.startsWith('/api/auth')) setAuth(null); // token expired or invalid
  return { status, data, ms: Math.round(performance.now() - t0) };
}
function showResult(method, url, status, data, ms) {
  const cls = status === 0 || status >= 500 ? 's5' : status >= 400 ? 's4' : 's2';
  $('reqLine').innerHTML = `<span class="status ${cls}">${status || 'NO RESPONSE'}</span>${method} ${esc(url)} · ${ms} ms`;
  $('output').textContent = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
  if (AUTO_SCROLL) $('responseCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
async function call(method, url, body) {
  const res = await request(method, url, body);
  showResult(method, url, res.status, res.data, res.ms);
  return res;
}
async function checkHealth() {
  const ok = await fetch('/health').then((r) => r.ok).catch(() => false);
  $('health').textContent = ok ? 'Server online' : 'Server offline';
  $('health').className = ok ? 'ok' : 'bad';
}

async function handleAuthSubmit(e) {
  e.preventDefault();
  if (!isValid('username', 'password')) return;
  const body = { username: $('username').value.trim(), password: $('password').value };
  const { status, data } = await call('POST', `/api/auth/${authMode}`, body);
  if (isError(status)) {
    $('authError').textContent = data?.error?.message || 'Request failed, see the Response panel';
    return;
  }
  setAuth({ token: data.data.token, username: data.data.user.username });
  closeAuth();
}
function handleLogout() {
  setAuth(null);
  showResult('LOGOUT', '(token removed from this page)', 200, { success: true, message: 'Logged out' }, 0);
}

function rememberIds(files) {
  $('idList').innerHTML = files.map((f) => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('');
}
function renderResults(files, meta, ok) {
  const pageInfo = meta ? ` · page ${meta.page} of ${meta.totalPages}, ${meta.total} total` : '';
  $('resultsTitle').textContent = !ok ? 'Request failed, see the Response panel'
    : files.length ? `Results: ${files.length} file(s)${pageInfo}` : 'No files found';
  $('resultsTable').hidden = files.length === 0;
  $('results').innerHTML = files.map((f) => `<tr><td>${esc(f.name)}</td>
    <td>${esc(f.uploaded_by)}${auth && f.uploaded_by === auth.username ? ' (you)' : ''}</td>
    <td>${esc(f.type)}</td><td>${fmtSize(f.size)}</td>
    <td><button type="button" data-view="${esc(f.id)}">View</button></td></tr>`).join('');
}
function buildQuery() {
  const params = new URLSearchParams();
  const fields = { search: 'q', uploaded_by: 'qBy', sort: 'sort', order: 'order' };
  Object.entries(fields).forEach(([key, id]) => { const v = $(id).value.trim(); if (v) params.set(key, v); });
  return params.toString();
}
async function getFiles(query = '') {
  const { data } = await call('GET', query ? `/api/files?${query}` : '/api/files');
  const ok = Boolean(data?.success);
  if (ok) rememberIds(data.data);
  renderResults(ok ? data.data : [], data?.meta, ok);
  return ok;
}
function handleFilter(e) {
  e.preventDefault();
  getFiles(buildQuery()).then((ok) => {
    if (!ok) return;
    $('q').value = '';
    $('qBy').value = '';
    $('sort').value = '';
    $('order').value = '';
  });
}

async function viewFile(id) {
  const win = window.open('', '_blank'); // open the tab now so the popup blocker allows it
  const url = `${fileUrl(id)}/download`;
  const t0 = performance.now();
  const elapsed = () => Math.round(performance.now() - t0);
  try {
    const res = await fetch(url, { headers: authHeader() });
    if (!res.ok) {
      win?.close();
      if (res.status === 401 && auth) setAuth(null);
      showResult('GET', url, res.status, await res.json().catch(() => 'Request failed'), elapsed());
      return;
    }
    const blob = await res.blob();
    const type = blob.type || 'unknown type';
    const isText = type.startsWith('text/') || type.includes('json');
    const preview = isText ? await blob.text() : `Opened in a new tab (${type}, ${fmtSize(blob.size)})`;
    showResult('GET', url, res.status, preview, elapsed());
    const blobUrl = URL.createObjectURL(blob);
    if (win) win.location.href = blobUrl; else window.open(blobUrl, '_blank');
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60000); // free memory after a minute
  } catch (err) {
    win?.close();
    showResult('GET', url, 0, { error: `Could not reach the server: ${err.message}` }, elapsed());
  }
}
function handleViewClick(e) {
  const btn = e.target.closest('button[data-view]');
  if (btn) viewFile(btn.dataset.view);
}

async function handleUpload(e) {
  e.preventDefault();
  if (!isValid('file')) return;
  const fd = new FormData();
  fd.append('file', $('file').files[0]);
  const { status, data } = await call('POST', '/api/files', fd);
  if (!isError(status)) {
    clearFields('file');
    $('editId').value = data.data.id;
    rules.editId($('editId'));
  }
}

async function handleRename(e) {
  e.preventDefault();
  if (!isValid('editId', 'newName')) return;
  await call('PUT', fileUrl($('editId').value.trim()), { name: $('newName').value.trim() });
}
async function handleReplace() {
  if (!isValid('editId', 'newFile')) return;
  const fd = new FormData();
  fd.append('file', $('newFile').files[0]);
  const { status } = await call('PUT', fileUrl($('editId').value.trim()), fd);
  if (!isError(status)) clearFields('newFile');
}

function resetDelete() {
  pendingDelete = [];
  $('deleteBtn').disabled = true;
  $('deleteBtn').textContent = '2. Delete matching files';
  $('matches').innerHTML = '';
}
async function findByName(name, exact) {
  const found = [];
  let page = 1;
  let totalPages = 1;
  let ms = 0;
  while (page <= totalPages) { // the server returns at most 100 per page, so read every page
    const params = new URLSearchParams({ search: name, uploaded_by: auth?.username || '', limit: '100', page: String(page) });
    const res = await request('GET', `/api/files?${params}`);
    ms += res.ms;
    if (!res.data?.success) return { ...res, ms };
    found.push(...res.data.data);
    totalPages = res.data.meta?.totalPages || 1;
    page += 1;
  }
  const target = name.toLowerCase();
  const files = exact ? found.filter((f) => String(f.name).toLowerCase() === target) : found;
  return { status: 200, ms, files };
}
async function handleFind(e) {
  e.preventDefault();
  resetDelete();
  if (!isValid('delName')) return;
  const name = $('delName').value.trim();
  const exact = $('delMatch').value === 'exact';
  const label = `/api/files?search=${encodeURIComponent(name)} (${exact ? 'exact' : 'contains'} match, your files only)`;
  const res = await findByName(name, exact);
  if (!res.files) { showResult('GET', label, res.status, res.data, res.ms); return; }
  showResult('GET', label, res.status, { matches: res.files.length, files: res.files }, res.ms);
  pendingDelete = res.files;
  $('matches').innerHTML = res.files.length
    ? res.files.map((f) => `<li>${esc(f.name)} · ${esc(f.uploaded_by)} · ${esc(f.id)}</li>`).join('')
    : '<li>None of your files match this name</li>';
  $('deleteBtn').disabled = res.files.length === 0;
  $('deleteBtn').textContent = `2. Delete ${res.files.length} matching file(s)`;
}
async function handleDelete() {
  const files = pendingDelete;
  const name = $('delName').value.trim();
  resetDelete();
  const results = [];
  let ms = 0;
  for (const f of files) {
    const res = await request('DELETE', fileUrl(f.id));
    ms += res.ms;
    results.push({ id: f.id, name: f.name, status: res.status, message: res.data?.message || res.data?.error?.message });
  }
  const failed = results.find((r) => isError(r.status));
  const deleted = results.filter((r) => !isError(r.status)).length;
  showResult('DELETE', `${files.length} file(s) matching "${name}"`, failed ? failed.status : 200, { deleted, results }, ms);
}

$('loginOpen').addEventListener('click', () => openAuth('login'));
$('registerOpen').addEventListener('click', () => openAuth('register'));
$('authSwitch').addEventListener('click', () => setMode(authMode === 'login' ? 'register' : 'login'));
$('authCancel').addEventListener('click', closeAuth);
$('authDialog').addEventListener('click', handleBackdropClick);
$('authForm').addEventListener('submit', handleAuthSubmit);
$('menuBtn').addEventListener('click', () => toggleMenu());
$('logoutBtn').addEventListener('click', handleLogout);
document.addEventListener('click', handleOutsideClick);
document.addEventListener('keydown', handleKeydown);
$('getAllBtn').addEventListener('click', () => getFiles());
$('filterForm').addEventListener('submit', handleFilter);
$('results').addEventListener('click', handleViewClick);
$('uploadForm').addEventListener('submit', handleUpload);
$('renameForm').addEventListener('submit', handleRename);
$('replaceBtn').addEventListener('click', handleReplace);
$('deleteForm').addEventListener('submit', handleFind);
$('deleteBtn').addEventListener('click', handleDelete);
$('delName').addEventListener('input', resetDelete);
$('delMatch').addEventListener('change', resetDelete);
checkHealth();
