/* Mabar Badminton — semua data tinggal di perangkat ini (localStorage). Tanpa iklan/tracker. */
'use strict';
(() => {
const APP_VERSION = '__APP_VERSION__';
const KEY = 'mabar-app-v1';
const SKILLS = ['A', 'A-B', 'B', 'C-B', 'C', '0'];
const FILTERS = ['all', 'A', 'B', 'C', 'P'];
const SORTS = ['list', 'low', 'name'];
const MAX_PLAYERS = 300, MAX_COURTS = 8, MAX_NAME = 60, MAX_RESTORE_BYTES = 1024 * 1024;

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/* ---------- platform ---------- */
const Cap = window.Capacitor;
const NATIVE = !!(Cap && typeof Cap.isNativePlatform === 'function' && Cap.isNativePlatform());
const Native = NATIVE && typeof Cap.registerPlugin === 'function' && Cap.isPluginAvailable('MabarNative') ? Cap.registerPlugin('MabarNative') : null;

/* ---------- validasi & sanitasi (input selalu diperlakukan sebagai teks) ---------- */
const BAD_CHARS = new RegExp('[' + [[0x0, 0x1f], [0x7f, 0x9f], [0x2028, 0x202e], [0x2066, 0x2069]].map(([a, b]) => String.fromCharCode(92) + 'u' + a.toString(16).padStart(4, '0') + '-' + String.fromCharCode(92) + 'u' + b.toString(16).padStart(4, '0')).join('') + ']', 'g');
const cleanText = (v, max) => String(v ?? '').replace(BAD_CHARS, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
function normSkill(v) {
  const s = String(v ?? '').toUpperCase().replace(/\s/g, '');
  if (SKILLS.includes(s)) return s;
  if (s === 'B-A') return 'A-B';
  if (s === 'B-C') return 'C-B';
  return /^[ABC0]/.test(s) ? s[0] : '0';
}
const intIn = (v, lo, hi, d) => { const n = Number(v); return Number.isInteger(n) && n >= lo && n <= hi ? n : d; };
const validDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(new Date(v + 'T00:00:00'));
const validTime = v => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
let uid = 0;
const newId = () => 'p' + (++uid) + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const mk = (n, s, g, x) => ({ id: newId(), n: cleanText(n, MAX_NAME) || 'Tanpa nama', s: normSkill(s), g: g ? 1 : 0, x: x === 'P' ? 'P' : 'L', c: 0, on: true });
const defaultCfg = () => ({ title: 'Mabar Badminton', date: todayISO(), start: '17:00', end: '19:00', courts: 3 });
const emptyCourts = n => Array.from({ length: n }, () => null);

/** Membangun state baru yang bersih dari data mentah (localStorage / file backup). Tidak pernah menyalin objek mentah. */
function sanitize(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Format data tidak dikenal');
  if (!Array.isArray(raw.players)) throw new Error('Data pemain tidak ditemukan');
  if (raw.players.length > MAX_PLAYERS) throw new Error(`Terlalu banyak pemain (maks ${MAX_PLAYERS})`);
  const rc = raw.cfg && typeof raw.cfg === 'object' ? raw.cfg : {};
  const d = defaultCfg();
  const cfg = {
    title: cleanText(rc.title, MAX_NAME) || d.title,
    date: validDate(rc.date) ? rc.date : d.date,
    start: validTime(rc.start) ? rc.start : d.start,
    end: validTime(rc.end) ? rc.end : d.end,
    courts: intIn(rc.courts, 1, MAX_COURTS, Array.isArray(raw.courts) && raw.courts.length >= 1 && raw.courts.length <= MAX_COURTS ? raw.courts.length : d.courts)
  };
  const seen = new Set(), players = [];
  for (const p of raw.players) {
    if (!p || typeof p !== 'object') continue;
    const n = cleanText(p.n, MAX_NAME);
    if (!n) continue;
    let id = typeof p.id === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(p.id) && !seen.has(p.id) ? p.id : newId();
    seen.add(id);
    players.push({ id, n, s: normSkill(p.s), g: p.g ? 1 : 0, x: p.x === 'P' ? 'P' : 'L', c: intIn(p.c, 0, 9999, 0), on: p.on !== false });
  }
  const used = new Set();
  const courts = emptyCourts(cfg.courts).map((_, i) => {
    const c = Array.isArray(raw.courts) ? raw.courts[i] : null;
    if (!c || typeof c !== 'object' || !Array.isArray(c.ids) || c.ids.length !== 4) return null;
    const ids = c.ids.map(String);
    if (new Set(ids).size !== 4 || ids.some(x => !seen.has(x) || used.has(x))) return null;
    ids.forEach(x => used.add(x));
    return { ids, key: ids.slice().sort().join(), live: c.live === true };
  });
  return { players, courts, cfg, f: FILTERS.includes(raw.f) ? raw.f : 'all', sort: SORTS.includes(raw.sort) ? raw.sort : 'list' };
}

/* ---------- state ---------- */
let st = { players: [], courts: emptyCourts(3), cfg: defaultCfg(), f: 'all', sort: 'list' };
try {
  const raw = localStorage.getItem(KEY);
  if (raw) {
    try { st = sanitize(JSON.parse(raw)); }
    catch (e) { try { localStorage.setItem(KEY + '-rusak-' + Date.now(), raw); } catch (_) { /* penuh */ } }
  }
} catch (e) { /* storage tidak tersedia */ }
let editing = false, last = null, tt = null;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { toast('Gagal menyimpan data di perangkat', null); } };
if (!NATIVE && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

const opts = sel => SKILLS.map(s => `<option value="${s}"${s === sel ? ' selected' : ''}>${s}</option>`).join('');
const sv = { A: 3, B: 2, C: 1, '0': 2 };
const lvl = s => { const p = s.split('-').map(k => sv[k] ?? 2); return p.reduce((a, b) => a + b, 0) / p.length; };
const find = id => st.players.find(p => p.id === id);
const courtOf = id => st.courts.findIndex(c => c && c.ids.includes(id));
const skillBadge = s => `<span class="sk" data-s="${esc(s)}">${esc(s)}</span>`;
$('newSkill').innerHTML = opts('B');
$('cfCourts').innerHTML = Array.from({ length: MAX_COURTS }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('');

/* ---------- saran lapangan ---------- */
function bestSplit(q) {
  let best = null;
  for (const [a, b, c, d] of [[0, 1, 2, 3], [0, 2, 1, 3], [0, 3, 1, 2]]) {
    const t1 = [q[a], q[b]], t2 = [q[c], q[d]];
    const diff = Math.abs(lvl(t1[0].s) + lvl(t1[1].s) - lvl(t2[0].s) - lvl(t2[1].s));
    const fx = t => t.filter(p => p.x === 'P').length;
    const cost = diff + (Math.abs(fx(t1) - fx(t2)) >= 2 ? 0.6 : 0);
    if (!best || cost < best.cost) best = { cost, diff, ids: [t1[0].id, t1[1].id, t2[0].id, t2[1].id] };
  }
  return best;
}
function suggest(ci, avoid) {
  const busy = new Set(st.courts.flatMap((c, i) => c && i !== ci ? c.ids : []));
  const av = st.players.filter(p => p.on !== false && !busy.has(p.id)).map(p => ({ p, r: Math.random() }));
  if (av.length < 4) return null;
  av.sort((a, b) => a.p.c - b.p.c || a.r - b.r);
  const pool = av.slice(0, Math.min(av.length, 10)).map(o => o.p);
  let best = null; const n = pool.length;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) for (let l = k + 1; l < n; l++) {
    const q = [pool[i], pool[j], pool[k], pool[l]], L = q.map(p => lvl(p.s));
    const sp = bestSplit(q);
    const key = q.map(p => p.id).sort().join();
    const cost = q.reduce((a, p) => a + p.c, 0) * 4 + (Math.max(...L) - Math.min(...L)) * 1.5 + sp.cost * 2 + Math.random() * 0.8 + (avoid && key === avoid ? 50 : 0);
    if (!best || cost < best.cost) best = { cost, ids: sp.ids, key };
  }
  return best && { ids: best.ids, key: best.key, live: false };
}

/* ---------- tampilan ---------- */
function fmtDate(iso, long) {
  if (!validDate(iso)) return '';
  const d = new Date(iso + 'T00:00:00');
  try { return new Intl.DateTimeFormat('id-ID', long ? { weekday: 'long', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' }).format(d).replace(/\./g, ''); }
  catch (e) { return iso; }
}
function renderHeader() {
  const c = st.cfg;
  $('title').textContent = c.title;
  document.title = c.date ? `${c.title} ${fmtDate(c.date)}` : c.title;
  const jam = `${c.start.replace(':', '.')}–${c.end.replace(':', '.')}`;
  $('meta').textContent = [fmtDate(c.date, true), jam, `${c.courts} lapangan`].filter(Boolean).join(' · ');
}
function plHtml(id) {
  const p = find(id); if (!p) return '<div class="pl"><i>pemain dihapus</i></div>';
  return `<div class="pl${p.x === 'P' ? ' f' : ''}">${esc(p.n)} <i>${p.c}x</i>${skillBadge(p.s)}</div>`;
}
function renderCourts() {
  $('courts').innerHTML = st.courts.map((c, i) => {
    const h = `<div class="ct-h"><b>Lapangan ${i + 1}</b><span class="tag">${!c ? 'Kosong' : c.live ? 'Sedang main' : 'Saran'}</span></div>`;
    if (!c) return `<div class="ct">${h}<div class="acts"><button class="btn" type="button" data-c="fill" data-i="${i}">Isi saran</button></div></div>`;
    const m = `<div class="match"><div class="team">${plHtml(c.ids[0])}${plHtml(c.ids[1])}</div><span class="vs">VS</span><div class="team">${plHtml(c.ids[2])}${plHtml(c.ids[3])}</div></div>`;
    const a = c.live ? `<button class="btn" type="button" data-c="done" data-i="${i}">Selesai</button>` :
      `<button class="btn" type="button" data-c="start" data-i="${i}">Mulai (+1 ke 4 pemain)</button><button class="btn ghost" type="button" data-c="swap" data-i="${i}">Ganti saran</button><button class="btn ghost" type="button" data-c="clear" data-i="${i}">Kosongkan</button>`;
    return `<div class="ct${c.live ? ' live' : ''}">${h}${m}<div class="acts">${a}</div></div>`;
  }).join('');
}
function view() {
  let ps = st.players.map((p, i) => ({ ...p, i }));
  if (st.f === 'P') ps = ps.filter(p => p.x === 'P');
  else if (st.f !== 'all') ps = ps.filter(p => p.s.split('-').includes(st.f));
  if (st.sort === 'low') ps.sort((a, b) => a.c - b.c || a.i - b.i);
  if (st.sort === 'name') ps.sort((a, b) => a.n.localeCompare(b.n, 'id'));
  return ps;
}
function render(popId) {
  renderHeader();
  const all = st.players;
  const cs = all.map(p => p.c), min = cs.length ? Math.min(...cs) : 0, max = cs.length ? Math.max(...cs) : 0;
  $('stats').innerHTML = `<div class="st"><b>${all.length}</b><span>pemain (${all.filter(p => p.x === 'P').length} cewek)</span></div><div class="st"><b>${all.filter(p => p.c === 0).length}</b><span>belum main</span></div><div class="st"><b>${min}–${max}</b><span>jarak main</span></div>`;
  document.querySelectorAll('.chip').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === st.f));
  $('sort').value = st.sort;
  $('editBtn').textContent = editing ? 'Selesai edit' : 'Edit nama, skill & cewek/cowok';
  $('hint').textContent = editing ? 'Mode edit: ubah data, lalu tekan "Selesai edit".' : 'Tap nama pemain untuk menambah 1 permainan secara manual. Tombol − untuk mengurangi kalau salah tekan.';
  renderCourts();
  const ps = view();
  $('list').innerHTML = ps.length ? ps.map(p => {
    const ci = courtOf(p.id), cc = ci >= 0 ? st.courts[ci] : null;
    const sub = [p.g ? 'join threads' : '', cc ? `<b>${cc.live ? 'Main' : 'Saran'} lap ${ci + 1}</b>` : '', p.on === false ? 'tidak ikut saran' : ''].filter(Boolean).join(' · ');
    const cls = [p.x === 'P' ? 'f' : '', max > min && p.c === min ? 'low' : '', p.on === false ? 'off' : ''].join(' ');
    return editing ?
      `<li data-id="${esc(p.id)}" class="${p.x === 'P' ? 'f' : ''}"><div class="edit-row"><input type="text" data-k="n" value="${esc(p.n)}" maxlength="${MAX_NAME}" aria-label="Nama"><select data-k="s" aria-label="Skill">${opts(p.s)}</select><select data-k="x" aria-label="Jenis kelamin"><option value="L"${p.x === 'L' ? ' selected' : ''}>Cowok</option><option value="P"${p.x === 'P' ? ' selected' : ''}>Cewek</option></select><label class="chk"><input type="checkbox" data-k="on"${p.on !== false ? ' checked' : ''}>Ikut saran</label><button class="del" type="button" data-del="${esc(p.id)}">Hapus</button></div></li>` :
      `<li data-id="${esc(p.id)}" class="${cls}"><button class="tap" type="button" data-inc="${esc(p.id)}" aria-label="Tambah main ${esc(p.n)}"><span class="no">${p.i + 1}</span><span class="nm">${esc(p.n)}${sub ? `<small>${sub}</small>` : ''}</span>${skillBadge(p.s)}<span class="cnt ${p.c ? '' : 'zero'}${p.id === popId ? ' pop' : ''}">${p.c}</span></button><button class="minus" type="button" data-dec="${esc(p.id)}" aria-label="Kurangi ${esc(p.n)}"${p.c ? '' : ' disabled'}>−</button></li>`;
  }).join('') : (st.players.length ? '<li class="empty">Tidak ada pemain di filter ini.</li>' : '<li class="empty">Belum ada pemain. Tambahkan di bagian Kelola pemain, atau tempel daftar sekaligus.</li>');
}
function toast(txt, undo) {
  last = undo; $('undo').hidden = !undo; $('toastTxt').textContent = txt; $('toast').classList.add('show');
  clearTimeout(tt); tt = setTimeout(() => { $('toast').classList.remove('show'); last = null; }, 4000);
}
function ask(txt, ok) { $('dlgTxt').textContent = txt; $('dlg').classList.add('show'); $('dlgOk').focus(); $('dlgOk').onclick = () => { $('dlg').classList.remove('show'); ok(); }; }
$('dlgNo').onclick = () => $('dlg').classList.remove('show');

/* ---------- aksi lapangan & pemain ---------- */
function fill(i, avoid) { const s = suggest(i, avoid); if (!s) { toast('Pemain yang tersedia kurang dari 4', null); return false; } st.courts[i] = s; return true; }
$('courts').addEventListener('click', e => {
  const b = e.target.closest('[data-c]'); if (!b) return; const i = +b.dataset.i, c = st.courts[i], a = b.dataset.c;
  if (a === 'fill') { fill(i); }
  else if (!c) return;
  else if (a === 'swap') { fill(i, c.key); }
  else if (a === 'clear') { st.courts[i] = null; }
  else if (a === 'start') { const ps = c.ids.map(find).filter(Boolean); ps.forEach(p => p.c++); c.live = true; toast(`Lapangan ${i + 1} mulai, +1 ke ${ps.length} pemain`, () => { ps.forEach(p => p.c--); c.live = false; }); }
  else if (a === 'done') { st.courts[i] = null; toast(`Lapangan ${i + 1} selesai`, () => { st.courts[i] = c; }); }
  save(); render();
});
$('fillAll').onclick = () => { let n = 0; st.courts.forEach((c, i) => { if (!c && fill(i)) n++; }); if (n) toast(`${n} lapangan diisi saran`, null); else if (st.courts.every(Boolean)) toast('Semua lapangan sudah terisi', null); save(); render(); };
$('list').addEventListener('click', e => {
  const inc = e.target.closest('[data-inc]'), dec = e.target.closest('[data-dec]'), del = e.target.closest('[data-del]');
  if (inc) { const p = find(inc.dataset.inc); if (!p) return; p.c++; save(); render(p.id); toast(`${p.n} +1 → ${p.c}x main`, () => { p.c--; }); }
  else if (dec) { const p = find(dec.dataset.dec); if (p && p.c > 0) { p.c--; save(); render(); toast(`${p.n} −1 → ${p.c}x main`, () => { p.c++; }); } }
  else if (del) { const p = find(del.dataset.del); if (!p) return; ask(`Hapus ${p.n} dari daftar?`, () => { const i = st.players.indexOf(p); st.players.splice(i, 1); save(); render(); toast(`${p.n} dihapus`, () => { st.players.splice(i, 0, p); }); }); }
});
$('list').addEventListener('change', e => {
  const li = e.target.closest('li'), k = e.target.dataset.k; if (!li || !k) return;
  const p = find(li.dataset.id); if (!p) return;
  if (k === 'on') p.on = e.target.checked;
  else if (k === 'n') { const v = cleanText(e.target.value, MAX_NAME); if (!v) return; p.n = v; }
  else if (k === 's') p.s = normSkill(e.target.value);
  else if (k === 'x') p.x = e.target.value === 'P' ? 'P' : 'L';
  save(); if (k !== 'n') render();
});
$('undo').onclick = () => { if (last) { last(); last = null; save(); render(); } $('toast').classList.remove('show'); };
$('filters').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b && FILTERS.includes(b.dataset.f)) { st.f = b.dataset.f; save(); render(); } });
$('sort').onchange = e => { if (SORTS.includes(e.target.value)) { st.sort = e.target.value; save(); render(); } };
$('editBtn').onclick = () => { editing = !editing; render(); };
$('add').onclick = () => {
  const n = cleanText($('newName').value, MAX_NAME); if (!n) return $('newName').focus();
  if (st.players.length >= MAX_PLAYERS) return toast(`Maksimal ${MAX_PLAYERS} pemain`, null);
  st.players.push(mk(n, $('newSkill').value, 0, $('newSex').value)); $('newName').value = ''; save(); render(); toast(`${n} ditambahkan`, () => { st.players.pop(); });
};
$('newName').addEventListener('keydown', e => { if (e.key === 'Enter') $('add').click(); });
function resetCounts(msg, also) {
  const old = st.players.map(p => p.c), oc = st.courts.slice(), ocfg = { ...st.cfg };
  st.players.forEach(p => { p.c = 0; }); st.courts = emptyCourts(st.cfg.courts); if (also) also();
  save(); render(); toast(msg, () => { st.players.forEach((p, i) => { p.c = old[i] ?? p.c; }); st.courts = oc; st.cfg = ocfg; });
}
$('reset').onclick = () => ask('Reset jumlah main semua pemain ke 0 dan kosongkan lapangan?', () => resetCounts('Semua direset'));
$('bulkGo').onclick = () => {
  const rows = $('bulk').value.split('\n').map(l => l.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean).slice(0, MAX_PLAYERS);
  const ps = rows.map(l => {
    const m = l.match(/^(.*?)\s*(?:\(([^)]*)\)|[-–:]\s*([A-Ca-c0](?:\s*-\s*[A-Ca-c])?))\s*$/);
    let n = l, s = '0'; if (m) { n = m[1]; s = m[2] || m[3] || '0'; } return mk(n.trim() || l, s);
  });
  if (!ps.length) return;
  ask(`Ganti daftar dengan ${ps.length} pemain baru? Jumlah main kembali ke 0.`, () => { st.players = ps; st.courts = emptyCourts(st.cfg.courts); $('bulk').value = ''; save(); render(); });
};
async function copyText(t) {
  if (Native) { await Native.copyText({ text: t }); return; }
  try { await navigator.clipboard.writeText(t); return; } catch (e) { /* fallback */ }
  const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.className = 'offscreen';
  document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove();
  if (!ok) throw new Error('copy');
}
$('copy').onclick = async () => {
  const t = `Rekap mabar ${fmtDate(st.cfg.date)}\n` + st.players.map((p, i) => `${i + 1}. ${p.n} (${p.s}${p.x === 'P' ? ', cewek' : ''}): ${p.c}x`).join('\n');
  try { await copyText(t); toast('Rekap disalin', null); } catch (e) { toast('Gagal menyalin di tampilan ini', null); }
};

/* ---------- pengaturan ---------- */
let lastFocus = null;
function openSettings() {
  const c = st.cfg;
  $('cfTitle').value = c.title; $('cfDate').value = c.date; $('cfStart').value = c.start; $('cfEnd').value = c.end; $('cfCourts').value = String(c.courts);
  lastFocus = document.activeElement; $('sheet').hidden = false; document.body.classList.add('lock'); $('closeSet').focus();
}
function closeSettings() { $('sheet').hidden = true; document.body.classList.remove('lock'); if (lastFocus) lastFocus.focus(); }
$('openSet').onclick = openSettings;
$('closeSet').onclick = closeSettings;
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if ($('dlg').classList.contains('show')) $('dlg').classList.remove('show'); else if (!$('sheet').hidden) closeSettings();
});
$('cfSave').onclick = () => {
  const title = cleanText($('cfTitle').value, MAX_NAME), date = $('cfDate').value, start = $('cfStart').value, end = $('cfEnd').value;
  const courts = intIn(Number($('cfCourts').value), 1, MAX_COURTS, st.cfg.courts);
  if (!title) { toast('Judul tidak boleh kosong', null); return $('cfTitle').focus(); }
  if (!validDate(date)) { toast('Tanggal belum diisi', null); return $('cfDate').focus(); }
  if (!validTime(start) || !validTime(end)) { toast('Jam belum lengkap', null); return; }
  const apply = () => {
    const old = { cfg: { ...st.cfg }, courts: st.courts.slice() };
    st.cfg = { title, date, start, end, courts };
    st.courts = Array.from({ length: courts }, (_, i) => old.courts[i] || null);
    save(); render(); closeSettings();
    toast('Pengaturan disimpan', () => { st.cfg = old.cfg; st.courts = old.courts; });
  };
  const lost = st.courts.slice(courts).filter(Boolean);
  if (lost.length) ask(`${lost.length} lapangan yang sedang terisi akan dihapus (hitungan main tetap). Lanjut?`, apply); else apply();
};
$('newSession').onclick = () => ask('Mulai sesi baru? Hitungan main semua pemain kembali ke 0 dan lapangan dikosongkan. Daftar pemain tetap. Tanggal diganti ke hari ini.', () => {
  resetCounts('Sesi baru dimulai', () => { st.cfg = { ...st.cfg, date: todayISO() }; });
  closeSettings();
});

/* ---------- backup & pulihkan ---------- */
$('backup').onclick = async () => {
  const data = { app: 'mabar-badminton', format: 1, version: APP_VERSION, exportedAt: new Date().toISOString(), data: { players: st.players, courts: st.courts, cfg: st.cfg } };
  const text = JSON.stringify(data, null, 1), filename = `mabar-backup-${todayISO()}.json`;
  try {
    if (Native) { const r = await Native.saveText({ filename, text }); if (r && r.saved) toast('Backup tersimpan', null); return; }
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast('Backup diunduh', null);
  } catch (e) { toast('Backup gagal disimpan', null); }
};
function restoreFrom(text) {
  if (typeof text !== 'string' || !text.length) return toast('File kosong', null);
  if (text.length > MAX_RESTORE_BYTES) return toast('File terlalu besar (maks 1 MB)', null);
  let raw;
  try { raw = JSON.parse(text); } catch (e) { return toast('File bukan backup yang valid', null); }
  if (!raw || raw.app !== 'mabar-badminton' || raw.format !== 1 || !raw.data) return toast('Ini bukan file backup Mabar Badminton', null);
  let next;
  try { next = sanitize(raw.data); } catch (e) { return toast('Backup ditolak: ' + e.message, null); }
  const when = typeof raw.exportedAt === 'string' && !isNaN(new Date(raw.exportedAt)) ? ` (backup ${new Date(raw.exportedAt).toLocaleDateString('id-ID')})` : '';
  ask(`Pulihkan ${next.players.length} pemain${when}? Data sekarang akan diganti.`, () => {
    const prev = st; st = next; save(); render(); closeSettings();
    toast('Data dipulihkan', () => { st = prev; });
  });
}
$('restore').onclick = async () => {
  if (Native) {
    try { const r = await Native.openText(); if (r && typeof r.text === 'string') restoreFrom(r.text); }
    catch (e) { if (!/batal|cancel/i.test(String(e && e.message))) toast('Gagal membuka file', null); }
    return;
  }
  $('restoreFile').value = ''; $('restoreFile').click();
};
$('restoreFile').onchange = async e => {
  const f = e.target.files && e.target.files[0]; if (!f) return;
  if (f.size > MAX_RESTORE_BYTES) return toast('File terlalu besar (maks 1 MB)', null);
  try { restoreFrom(await f.text()); } catch (err) { toast('Gagal membaca file', null); }
};

/* ---------- versi & update ---------- */
const banner = (txt, label, go) => {
  $('updTxt').textContent = txt; $('updGo').textContent = label; $('updGo').disabled = false; $('updGo').onclick = go; $('upd').hidden = false;
};
$('updX').onclick = () => { $('upd').hidden = true; };
$('verTxt').textContent = `Versi ${APP_VERSION} · ${NATIVE ? 'Aplikasi Android' : 'Aplikasi web (PWA)'}`;

if (Native) {
  let avail = null, busy = false;
  const msg = {
    OFFLINE: 'Tidak ada internet. Aplikasi tetap bisa dipakai seperti biasa.',
    HASH_MISMATCH: 'File update tidak cocok dengan sidik SHA-256. Update dibatalkan demi keamanan.',
    NEED_PERMISSION: 'Izinkan "Instal aplikasi tidak dikenal" untuk Mabar Badminton, lalu tekan Unduh update lagi.',
    BAD_PACKAGE: 'File update bukan aplikasi ini atau tanda tangannya berbeda. Dibatalkan.',
    BAD_META: 'Info versi di server tidak valid.',
    TOO_LARGE: 'File update terlalu besar.'
  };
  const setState = t => { $('updState').textContent = t; };
  const showAvail = v => {
    avail = v; $('getUpd').hidden = false;
    setState(`Versi ${v.version} tersedia.${v.notes ? ' ' + cleanText(v.notes, 200) : ''}`);
    banner(`Versi baru ${v.version} tersedia`, 'Unduh update', doInstall);
  };
  async function check(manual) {
    if (busy) return;
    if (manual) setState('Memeriksa…');
    try {
      const r = await Native.check();
      if (r && r.available) showAvail(r);
      else if (manual) setState('Sudah versi terbaru.');
    } catch (e) { if (manual) setState(msg[e && e.code] || msg.OFFLINE); }
  }
  async function doInstall() {
    if (busy || !avail) return; busy = true; $('getUpd').disabled = true; $('updGo').disabled = true;
    const h = await Native.addListener('progress', p => { const t = `Mengunduh… ${intIn(p && p.percent, 0, 100, 0)}%`; setState(t); $('updTxt').textContent = t; });
    try { setState('Mengunduh…'); await Native.install(); setState('Membuka penginstal…'); $('upd').hidden = true; }
    catch (e) { const t = msg[e && e.code] || 'Unduhan gagal. Coba lagi nanti.'; setState(t); toast(t, null); $('updTxt').textContent = `Versi baru ${avail.version} tersedia`; }
    finally { busy = false; $('getUpd').disabled = false; $('updGo').disabled = false; if (h && h.remove) h.remove(); }
  }
  $('chkUpd').onclick = () => check(true);
  $('getUpd').onclick = doInstall;
  setState('Update dicek otomatis saat ada internet.');
  setTimeout(() => check(false), 2500);
} else if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  let reg = null, wantReload = false;
  const offer = () => {
    if (reg && reg.waiting && navigator.serviceWorker.controller) {
      $('updState').textContent = 'Versi baru sudah diunduh dan siap dipakai.';
      banner('Versi baru tersedia', 'Perbarui', () => { wantReload = true; $('updGo').disabled = true; reg.waiting && reg.waiting.postMessage('SKIP_WAITING'); });
    }
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (wantReload) { wantReload = false; location.reload(); } });
  navigator.serviceWorker.register('sw.js').then(r => {
    reg = r; offer();
    r.addEventListener('updatefound', () => { const w = r.installing; if (w) w.addEventListener('statechange', () => { if (w.state === 'installed') offer(); }); });
    setInterval(() => r.update().catch(() => {}), 60 * 60 * 1000);
  }).catch(() => {});
  $('updState').textContent = 'Aplikasi web memeriksa versi baru otomatis saat online.';
  $('chkUpd').onclick = async () => {
    if (!reg) return toast('Pemeriksaan update tidak tersedia di sini', null);
    $('updState').textContent = 'Memeriksa…';
    try { await reg.update(); } catch (e) { $('updState').textContent = 'Tidak bisa memeriksa (offline?).'; return; }
    setTimeout(() => { if (reg.waiting || reg.installing) offer(); else $('updState').textContent = 'Sudah versi terbaru.'; }, 1500);
  };
} else {
  $('chkUpd').hidden = true;
  $('updState').textContent = 'Pemeriksaan update tidak tersedia di tampilan ini.';
}

render();
})();
