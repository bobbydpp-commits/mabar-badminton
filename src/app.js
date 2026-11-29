/* Mabar Badminton — semua data tinggal di perangkat ini (localStorage). Tanpa iklan/tracker. */
'use strict';
(() => {
const APP_VERSION = '__APP_VERSION__';
const KEY = 'mabar-app-v1'; // JANGAN diganti: data lama dibaca dari kunci ini (lihat UPGRADE.md)
const L = window.MabarLogic;
const { SKILLS, FILTERS, SORTS, MAX_PLAYERS, MAX_COURTS, MAX_NAME, cleanText, normSkill, intIn, validDate, validTime, todayISO, mk, defaultCfg, emptyCourts, sanitize } = L;
const MAX_RESTORE_BYTES = 1024 * 1024;

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- platform ---------- */
const Cap = window.Capacitor;
const NATIVE = !!(Cap && typeof Cap.isNativePlatform === 'function' && Cap.isNativePlatform());
const Native = NATIVE && typeof Cap.registerPlugin === 'function' && Cap.isPluginAvailable('MabarNative') ? Cap.registerPlugin('MabarNative') : null;

/* ---------- state (dengan migrasi data versi lama lewat sanitize) ---------- */
let st = { v: L.SCHEMA, players: [], courts: emptyCourts(3), cfg: defaultCfg(), f: 'all', sort: 'list' };
try {
  const raw = localStorage.getItem(KEY);
  if (raw) {
    try { const parsed = JSON.parse(raw); st = sanitize(parsed); if (parsed.v !== L.SCHEMA) localStorage.setItem(KEY, JSON.stringify(st)); /* migrasi tersimpan */ }
    catch (e) { try { localStorage.setItem(KEY + '-rusak-' + Date.now(), raw); } catch (_) { /* penuh */ } }
  }
} catch (e) { /* storage tidak tersedia */ }
let editing = false, last = null, tt = null;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { toast('Gagal menyimpan data di perangkat', null); } };
if (!NATIVE && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

const opts = sel => SKILLS.map(s => `<option value="${s}"${s === sel ? ' selected' : ''}>${s}</option>`).join('');
const find = id => st.players.find(p => p.id === id);
const courtOf = id => st.courts.findIndex(c => c && c.ids.includes(id));
const skillBadge = s => `<span class="sk" data-s="${esc(s)}">${esc(s)}</span>`;
const sexTxt = p => p.x === 'P' ? 'Cewek' : 'Cowok';
$('newSkill').innerHTML = opts('B');
$('cfCourts').innerHTML = Array.from({ length: MAX_COURTS }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('');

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
function plHtml(id, ci, slot) {
  const p = find(id);
  const inner = p ? `${esc(p.n)} <i>${p.c}x</i>${skillBadge(p.s)}` : '<i>pemain dihapus</i>';
  const label = p ? `Ganti ${esc(p.n)}` : 'Pilih pengganti';
  return `<button type="button" class="pl${p && p.x === 'P' ? ' f' : ''}" data-sw="${ci}" data-slot="${slot}" aria-label="${label}">${inner}<span class="swp" aria-hidden="true">⇄</span></button>`;
}
function renderCourts() {
  $('courts').innerHTML = st.courts.map((c, i) => {
    const h = `<div class="ct-h"><b>Lapangan ${i + 1}</b><span class="tag">${!c ? 'Kosong' : c.live ? 'Sedang main' : 'Saran'}</span></div>`;
    if (!c) return `<div class="ct">${h}<div class="acts"><button class="btn" type="button" data-c="fill" data-i="${i}">Isi saran</button></div></div>`;
    const m = `<div class="match"><div class="team">${plHtml(c.ids[0], i, 0)}${plHtml(c.ids[1], i, 1)}</div><span class="vs">VS</span><div class="team">${plHtml(c.ids[2], i, 2)}${plHtml(c.ids[3], i, 3)}</div></div>`;
    const a = c.live ? `<button class="btn" type="button" data-c="done" data-i="${i}">Selesai</button>` :
      `<button class="btn" type="button" data-c="start" data-i="${i}">Mulai (+1 ke 4 pemain)</button><button class="btn ghost" type="button" data-c="swap" data-i="${i}">Ganti saran</button><button class="btn ghost" type="button" data-c="clear" data-i="${i}">Kosongkan</button>`;
    return `<div class="ct${c.live ? ' live' : ''}">${h}${m}<div class="acts">${a}</div></div>`;
  }).join('');
}
function view() {
  let ps = st.players.map((p, i) => ({ ...p, i }));
  if (st.f === 'P') ps = ps.filter(p => p.x === 'P');
  else if (st.f === 'H') ps = ps.filter(p => p.here === true);
  else if (st.f !== 'all') ps = ps.filter(p => p.s.split('-').includes(st.f));
  if (st.sort === 'low') ps.sort((a, b) => a.c - b.c || a.i - b.i);
  if (st.sort === 'name') ps.sort((a, b) => a.n.localeCompare(b.n, 'id'));
  return ps;
}
function rowHtml(p, min, max) {
  const ci = courtOf(p.id), cc = ci >= 0 ? st.courts[ci] : null;
  const id = esc(p.id), nm = esc(p.n);
  const away = !p.done && p.here !== true;
  const sub = [p.done ? '<b class="dn">Selesai main</b>' : '', away ? '<b class="away-l">belum datang</b>' : '', p.g ? 'join threads' : '', cc ? `<b>${cc.live ? 'Main' : 'Saran'} lap ${ci + 1}</b>` : '', p.on === false && !p.done ? 'tidak ikut saran' : ''].filter(Boolean).join(' · ');
  const subHtml = sub ? `<small>${sub}</small>` : '';
  if (p.done) {
    const pay = p.paid
      ? `<button class="pay paid" type="button" data-pay="${id}" aria-label="${nm} sudah lunas. Tekan untuk membatalkan">✓ LUNAS</button>`
      : `<button class="pay" type="button" data-pay="${id}" aria-label="Tandai ${nm} sudah bayar">BAYAR</button>`;
    return `<li data-id="${id}" class="done${p.x === 'P' ? ' f' : ''}${p.paid ? ' is-paid' : ''}"><div class="info"><span class="no">${p.i + 1}</span><span class="nm">${nm}${subHtml}</span>${pay}<span class="cnt sm">${p.c}</span></div><div class="foot"><button class="mini" type="button" data-undone="${id}">Batal selesai</button></div></li>`;
  }
  const cls = [p.x === 'P' ? 'f' : '', max > min && p.c === min ? 'low' : '', p.on === false ? 'off' : '', away ? 'away' : ''].join(' ');
  const att = `<button class="att${away ? '' : ' on'}" type="button" role="checkbox" aria-checked="${!away}" data-here="${id}" aria-label="Sudah datang: ${nm}"><span class="box" aria-hidden="true">${away ? '' : '✓'}</span></button>`;
  return `<li data-id="${id}" class="${cls}">${att}<button class="tap" type="button" data-inc="${id}" aria-label="Tambah main ${nm}"><span class="no">${p.i + 1}</span><span class="nm">${nm}${subHtml}</span>${skillBadge(p.s)}<span class="cnt ${p.c ? '' : 'zero'}">${p.c}</span></button><div class="foot"><button class="minus" type="button" data-dec="${id}" aria-label="Kurangi ${nm}"${p.c ? '' : ' disabled'}>−</button><button class="mini" type="button" data-done="${id}" aria-label="Selesai main ${nm}">Selesai main</button></div></li>`;
}
function render(popId) {
  renderHeader();
  const all = st.players;
  const cs = all.map(p => p.c), min = cs.length ? Math.min(...cs) : 0, max = cs.length ? Math.max(...cs) : 0;
  const pay = L.paySummary(all), hs = L.hereSummary(all);
  $('stats').innerHTML = `<div class="st"><b>${all.length}</b><span>pemain (${all.filter(p => p.x === 'P').length} cewek)</span></div><div class="st"><b>${hs.here}/${hs.total}</b><span>datang</span></div><div class="st"><b>${all.filter(p => p.c === 0).length}</b><span>belum main</span></div><div class="st"><b>${min}–${max}</b><span>jarak main</span></div>` +
    (pay.done ? `<div class="st"><b>${pay.paid}/${pay.done}</b><span>lunas</span></div>` : '');
  $('hereSum').textContent = `${hs.here} dari ${hs.total} pemain sudah datang`;
  $('hereSum').hidden = !hs.total;
  $('allHere').disabled = !all.some(p => p.here !== true);
  $('resetHere').disabled = !all.some(p => p.here === true);
  $('paySum').hidden = !pay.done;
  $('paySum').textContent = `${pay.paid} dari ${pay.done} pemain sudah lunas`;
  document.querySelectorAll('.chip').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === st.f));
  $('sort').value = st.sort;
  $('editBtn').textContent = editing ? 'Selesai edit' : 'Edit nama, skill & cewek/cowok';
  $('hint').textContent = editing ? 'Mode edit: ubah data, lalu tekan "Selesai edit".' : 'Centang ✓ di kiri nama saat pemain sudah datang; hanya yang sudah datang masuk saran. Tap nama pemain untuk menambah 1 permainan secara manual. Tombol − untuk mengurangi kalau salah tekan. "Selesai main" untuk pemain yang sudah pulang.';
  renderCourts();
  const ps = view();
  $('list').innerHTML = ps.length ? ps.map(p => editing ?
    `<li data-id="${esc(p.id)}" class="${p.x === 'P' ? 'f' : ''}"><div class="edit-row"><input type="text" data-k="n" value="${esc(p.n)}" maxlength="${MAX_NAME}" aria-label="Nama"><select data-k="s" aria-label="Skill">${opts(p.s)}</select><select data-k="x" aria-label="Jenis kelamin"><option value="L"${p.x === 'L' ? ' selected' : ''}>Cowok</option><option value="P"${p.x === 'P' ? ' selected' : ''}>Cewek</option></select><label class="chk"><input type="checkbox" data-k="on"${p.on !== false ? ' checked' : ''}>Ikut saran</label><button class="del" type="button" data-del="${esc(p.id)}">Hapus</button></div></li>` :
    rowHtml(p, min, max)).join('') : (st.players.length ? '<li class="empty">Tidak ada pemain di filter ini.</li>' : '<li class="empty">Belum ada pemain. Tambahkan di bagian Kelola pemain, atau tempel daftar sekaligus.</li>');
  if (popId) { const el = document.querySelector(`#list li[data-id="${CSS.escape(popId)}"] .cnt`); if (el) el.classList.add('pop'); }
  $('finishAll').disabled = !all.length || all.every(p => p.done) && st.courts.every(c => !c);
}
function toast(txt, undo, ms = 4000) {
  last = undo; $('undo').hidden = !undo; $('toastTxt').textContent = txt; $('toast').classList.add('show');
  clearTimeout(tt); tt = setTimeout(() => { $('toast').classList.remove('show'); last = null; }, ms);
}
function ask(txt, ok, okLabel = 'Ya') { $('dlgTxt').textContent = txt; $('dlgOk').textContent = okLabel; $('dlg').classList.add('show'); $('dlgOk').focus(); $('dlgOk').onclick = () => { $('dlg').classList.remove('show'); ok(); }; }
$('dlgNo').onclick = () => $('dlg').classList.remove('show');

/* ---------- aksi lapangan ---------- */
function fill(i, avoid) {
  const s = L.suggest(st.players, st.courts, i, avoid);
  if (s.error) { toast(s.error, null, 7000); return false; }
  st.courts[i] = s; return true;
}
$('courts').addEventListener('click', e => {
  const sw = e.target.closest('[data-sw]');
  if (sw) return openPicker(+sw.dataset.sw, +sw.dataset.slot);
  const b = e.target.closest('[data-c]'); if (!b) return; const i = +b.dataset.i, c = st.courts[i], a = b.dataset.c;
  if (a === 'fill') { fill(i); }
  else if (!c) return;
  else if (a === 'swap') { fill(i, c.key); }
  else if (a === 'clear') { st.courts[i] = null; }
  else if (a === 'start') { const ps = c.ids.map(find).filter(Boolean); ps.forEach(p => p.c++); c.live = true; toast(`Lapangan ${i + 1} mulai, +1 ke ${ps.length} pemain`, () => { ps.forEach(p => p.c--); c.live = false; }); }
  else if (a === 'done') { st.courts[i] = null; toast(`Lapangan ${i + 1} selesai`, () => { st.courts[i] = c; }); }
  save(); render();
});
$('fillAll').onclick = () => {
  let n = 0, err = '';
  st.courts.forEach((c, i) => { if (c) return; const s = L.suggest(st.players, st.courts, i); if (s.error) err = err || s.error; else { st.courts[i] = s; n++; } });
  if (n) toast(`${n} lapangan diisi saran${err ? '. Sisanya: ' + err : ''}`, null, err ? 7000 : 4000);
  else if (st.courts.every(Boolean)) toast('Semua lapangan sudah terisi', null);
  else toast(err, null, 7000);
  save(); render();
};

/* ---------- ganti pemain manual ---------- */
let pickCtx = null, pickFocus = null;
function openPicker(ci, slot) {
  const c = st.courts[ci]; if (!c) return;
  const old = find(c.ids[slot]);
  const cands = L.replacementCandidates(st.players, st.courts, ci, slot);
  pickCtx = { ci, slot, oldId: c.ids[slot] };
  $('pickTitle').textContent = old ? `Ganti ${old.n}` : 'Pilih pengganti';
  $('pickSub').textContent = `Lapangan ${ci + 1}${c.live ? ' · sedang main: +1 pindah ke pengganti' : ''} · urut paling cocok`;
  $('pickList').innerHTML = cands.length ? cands.map(p =>
    `<li><button type="button" class="cand${p.x === 'P' ? ' f' : ''}" data-pick="${esc(p.id)}"><span class="nm">${esc(p.n)}<small>${sexTxt(p)} · ${p.c}x main${p.on === false ? ' · tidak ikut saran' : ''}</small></span>${skillBadge(p.s)}<span class="cnt sm${p.c ? '' : ' zero'}">${p.c}</span></button></li>`).join('')
    : '<li class="empty">Tidak ada pengganti: butuh pemain yang sudah datang, belum selesai main, tidak di lapangan lain, dan sesuai aturan (4 cowok, 4 cewek, atau tiap tim 1 cowok + 1 cewek).</li>';
  pickFocus = document.activeElement;
  $('pick').classList.add('show');
  const first = $('pickList').querySelector('button'); (first || $('pickClose')).focus();
}
function closePicker() { $('pick').classList.remove('show'); pickCtx = null; if (pickFocus && document.contains(pickFocus)) pickFocus.focus(); }
$('pickClose').onclick = closePicker;
$('pick').addEventListener('click', e => { if (e.target === $('pick')) closePicker(); });
$('pickList').addEventListener('click', e => {
  const b = e.target.closest('[data-pick]'); if (!b || !pickCtx) return;
  const { ci, slot, oldId } = pickCtx, c = st.courts[ci];
  if (!c || c.ids[slot] !== oldId) return closePicker();
  // validasi ulang saat menekan (data bisa berubah)
  if (!L.replacementCandidates(st.players, st.courts, ci, slot).some(p => p.id === b.dataset.pick)) { closePicker(); return toast('Pemain itu tidak bisa dipilih lagi', null); }
  const before = { ids: c.ids.slice(), key: c.key }, oldP = find(oldId), newP = find(b.dataset.pick);
  const oc = oldP ? oldP.c : 0, nc = newP.c;
  const ch = L.applyReplacement(st.players, c, slot, newP.id);
  closePicker(); save(); render();
  toast(`${oldP ? oldP.n : 'Pemain'} diganti ${newP.n}${ch.moved ? ' (+1 dipindah)' : ''}`, () => { c.ids = before.ids; c.key = before.key; if (oldP) oldP.c = oc; newP.c = nc; });
});

/* ---------- daftar pemain ---------- */
/** Kalau pemain dibatalkan kehadirannya saat masih di saran (belum Mulai), saran lapangan itu dikosongkan. */
function clearSuggestionsWithout() {
  const cleared = [];
  st.courts.forEach((c, i) => { if (c && !c.live && c.ids.some(id => { const p = find(id); return !p || p.here !== true; })) { st.courts[i] = null; cleared.push(i + 1); } });
  return cleared;
}
function toggleHere(p) {
  const s = snapshot();
  p.here = p.here !== true;
  const cleared = p.here ? [] : clearSuggestionsWithout();
  save(); render();
  toast(`${p.n} ${p.here ? 'sudah datang' : 'ditandai belum datang'}.${cleared.length ? ` Saran lapangan ${cleared.join(', ')} dikosongkan.` : ''}`, () => restoreSnap(s));
}
function markDone(p) {
  const prev = { done: p.done, paid: p.paid }, ci = courtOf(p.id), court = ci >= 0 ? st.courts[ci] : null;
  p.done = true;
  let note = '';
  if (court && !court.live) { st.courts[ci] = null; note = ` Saran lapangan ${ci + 1} dikosongkan.`; }
  save(); render();
  toast(`${p.n} selesai main.${note}`, () => { p.done = prev.done; p.paid = prev.paid; if (court && !court.live) st.courts[ci] = court; });
}
$('list').addEventListener('click', e => {
  const t = s => e.target.closest(s);
  const hr = t('[data-here]'), inc = t('[data-inc]'), dec = t('[data-dec]'), del = t('[data-del]'), dn = t('[data-done]'), und = t('[data-undone]'), pay = t('[data-pay]');
  if (hr) { const p = find(hr.dataset.here); if (p && !p.done) toggleHere(p); }
  else if (inc) { const p = find(inc.dataset.inc); if (!p || p.done) return; p.c++; save(); render(p.id); toast(`${p.n} +1 → ${p.c}x main`, () => { p.c--; }); }
  else if (dec) { const p = find(dec.dataset.dec); if (p && p.c > 0) { p.c--; save(); render(); toast(`${p.n} −1 → ${p.c}x main`, () => { p.c++; }); } }
  else if (dn) { const p = find(dn.dataset.done); if (p && !p.done) markDone(p); }
  else if (und) { const p = find(und.dataset.undone); if (!p) return; const paid = p.paid; p.done = false; p.paid = false; save(); render(); toast(`${p.n} batal selesai${paid ? ' (status lunas dihapus)' : ''}`, () => { p.done = true; p.paid = paid; }); }
  else if (pay) {
    const p = find(pay.dataset.pay); if (!p || !p.done) return;
    if (!p.paid) { p.paid = true; save(); render(); toast(`${p.n} LUNAS`, () => { p.paid = false; }); }
    else ask(`Batalkan status LUNAS untuk ${p.n}? Akan kembali ke BAYAR.`, () => { p.paid = false; save(); render(); toast(`${p.n} kembali belum bayar`, () => { p.paid = true; }); }, 'Batalkan LUNAS');
  }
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
function snapshot() { return { ps: st.players.map(p => ({ p, c: p.c, done: p.done, paid: p.paid, here: p.here })), courts: st.courts.slice(), cfg: { ...st.cfg } }; }
function restoreSnap(s) { s.ps.forEach(o => { o.p.c = o.c; o.p.done = o.done; o.p.paid = o.paid; o.p.here = o.here; }); st.courts = s.courts; st.cfg = s.cfg; }
$('reset').onclick = () => ask('Reset jumlah main semua pemain ke 0 dan kosongkan lapangan?', () => {
  const s = snapshot(); st.players.forEach(p => { p.c = 0; }); st.courts = emptyCourts(st.cfg.courts);
  save(); render(); toast('Semua direset', () => restoreSnap(s));
});
$('allHere').onclick = () => {
  const n = st.players.filter(p => p.here !== true).length; if (!n) return;
  ask(`Tandai ${n} pemain yang belum datang sebagai sudah datang?`, () => {
    const s = snapshot(); st.players.forEach(p => { p.here = true; });
    save(); render(); toast(`${n} pemain ditandai sudah datang`, () => restoreSnap(s));
  }, 'Tandai semua');
};
$('resetHere').onclick = () => ask('Reset kehadiran? Semua pemain ditandai belum datang. Saran lapangan yang belum Mulai dikosongkan; lapangan yang sedang main tetap.', () => {
  const s = snapshot(); st.players.forEach(p => { p.here = false; });
  const cleared = clearSuggestionsWithout();
  save(); render(); toast(`Kehadiran direset${cleared.length ? `, saran lapangan ${cleared.join(', ')} dikosongkan` : ''}`, () => restoreSnap(s), 6000);
}, 'Reset kehadiran');
$('finishAll').onclick = () => ask('Selesai main untuk semua? Semua lapangan ditutup dan semua pemain ditandai selesai main hari ini. Status bayar tidak berubah.', () => {
  const s = snapshot(); st.courts = emptyCourts(st.cfg.courts); st.players.forEach(p => { p.done = true; });
  save(); render(); toast('Semua selesai main. Tandai yang sudah bayar.', () => restoreSnap(s), 6000);
  $('list').scrollIntoView({ block: 'start' });
}, 'Selesai semua');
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
function rekap() {
  const pay = L.paySummary(st.players);
  const head = `Rekap mabar ${fmtDate(st.cfg.date)}` + (pay.done ? `\nLunas: ${pay.paid} dari ${pay.done} pemain` : '');
  return head + '\n' + st.players.map((p, i) => `${i + 1}. ${p.n} (${p.s}${p.x === 'P' ? ', cewek' : ''}): ${p.c}x${p.done ? (p.paid ? ' · LUNAS' : ' · BELUM BAYAR') : ''}`).join('\n');
}
$('copy').onclick = async () => {
  try { await copyText(rekap()); toast('Rekap disalin', null); } catch (e) { toast('Gagal menyalin di tampilan ini', null); }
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
  if ($('dlg').classList.contains('show')) $('dlg').classList.remove('show');
  else if ($('pick').classList.contains('show')) closePicker();
  else if (!$('sheet').hidden) closeSettings();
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
$('newSession').onclick = () => ask('Mulai sesi baru? Hitungan main, kehadiran, status selesai main, dan status bayar semua pemain direset, lapangan dikosongkan. Daftar pemain tetap. Tanggal diganti ke hari ini.', () => {
  const s = snapshot();
  st.players.forEach(p => { p.c = 0; p.here = false; p.done = false; p.paid = false; });
  st.courts = emptyCourts(st.cfg.courts); st.cfg = { ...st.cfg, date: todayISO() };
  save(); render(); closeSettings(); toast('Sesi baru dimulai', () => restoreSnap(s));
});

/* ---------- backup & pulihkan ---------- */
$('backup').onclick = async () => {
  const data = { app: 'mabar-badminton', format: 1, schema: L.SCHEMA, version: APP_VERSION, exportedAt: new Date().toISOString(), data: { players: st.players, courts: st.courts, cfg: st.cfg } };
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

/* ---------- orientasi: jaga posisi scroll saat HP diputar ---------- */
let anchor = null;
const keepAnchor = () => {
  const items = document.querySelectorAll('#list li[data-id]');
  for (const li of items) { const r = li.getBoundingClientRect(); if (r.bottom > 60) { anchor = { id: li.dataset.id, top: r.top }; return; } }
  anchor = null;
};
// Titik acuan dibekukan selama resize (scroll akibat perubahan layout tidak boleh menimpanya),
// lalu dipulihkan hanya bila orientasi benar-benar berubah (keyboard muncul tidak ikut menggeser).
let raf = 0, frozen = false, rt = 0;
const mq = window.matchMedia('(orientation: landscape)');
let orientBefore = mq.matches;
window.addEventListener('scroll', () => { if (!frozen && !raf) raf = requestAnimationFrame(() => { raf = 0; if (!frozen) keepAnchor(); }); }, { passive: true });
window.addEventListener('resize', () => {
  frozen = true; clearTimeout(rt);
  rt = setTimeout(() => {
    const a = anchor, turned = mq.matches !== orientBefore;
    orientBefore = mq.matches;
    if (turned && a) {
      const li = document.querySelector(`#list li[data-id="${CSS.escape(a.id)}"]`);
      if (li) window.scrollBy(0, li.getBoundingClientRect().top - a.top);
    }
    frozen = false; keepAnchor();
  }, 180);
});

render();
})();
