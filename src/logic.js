/* Logika murni Mabar Badminton (tanpa DOM): validasi data, migrasi, aturan game, saran, pengganti.
   Dipakai browser (window.MabarLogic) dan test Node (require). */
'use strict';
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MabarLogic = Object.freeze(api);
})(typeof self !== 'undefined' ? self : globalThis, function () {
  const SCHEMA = 3;
  const SKILLS = ['A', 'A-B', 'B', 'C-B', 'C', '0'];
  const FILTERS = ['all', 'A', 'B', 'C', 'P', 'H'];
  const SORTS = ['list', 'low', 'name'];
  const MAX_PLAYERS = 300, MAX_COURTS = 8, MAX_NAME = 60;

  /* ---------- teks & nilai ---------- */
  const BS = String.fromCharCode(92);
  const BAD_CHARS = new RegExp('[' + [[0x0, 0x1f], [0x7f, 0x9f], [0x2028, 0x202e], [0x2066, 0x2069]]
    .map(([a, b]) => BS + 'u' + a.toString(16).padStart(4, '0') + '-' + BS + 'u' + b.toString(16).padStart(4, '0')).join('') + ']', 'g');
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
  const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  let uid = 0;
  const newId = () => 'p' + (++uid) + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const mk = (n, s, g, x) => ({ id: newId(), n: cleanText(n, MAX_NAME) || 'Tanpa nama', s: normSkill(s), g: g ? 1 : 0, x: x === 'P' ? 'P' : 'L', c: 0, on: true, here: true, done: false, paid: false });
  const defaultCfg = () => ({ title: 'Mabar Badminton', date: todayISO(), start: '17:00', end: '19:00', courts: 3 });
  const emptyCourts = n => Array.from({ length: n }, () => null);
  const courtKey = ids => ids.slice().sort().join();

  /* ---------- skill ---------- */
  const SV = { A: 3, B: 2, C: 1, '0': 2 };
  const lvl = s => { const p = String(s).split('-').map(k => SV[k] ?? 2); return p.reduce((a, b) => a + b, 0) / p.length; };
  const isF = p => !!p && p.x === 'P';

  /* ---------- aturan cewek (urutan slot: [tim1a, tim1b, tim2a, tim2b]) ----------
     Boleh: 4 cowok | 4 cewek | campuran vs campuran (tiap tim 1 cowok + 1 cewek).
     Tidak boleh: 1 atau 3 cewek, atau 2 cewek satu tim melawan 2 cowok. */
  function isValidGame(q) {
    if (!Array.isArray(q) || q.length !== 4 || q.some(p => !p)) return false;
    const f1 = isF(q[0]) + isF(q[1]), f2 = isF(q[2]) + isF(q[3]), f = f1 + f2;
    return f === 0 || f === 4 || (f1 === 1 && f2 === 1);
  }
  /** Apakah 4 pemain ini bisa disusun jadi game yang sah (dalam susunan tim apa pun)? */
  const canFormGame = q => { const f = q.filter(isF).length; return f === 0 || f === 2 || f === 4; };

  /** Pembagian tim paling seimbang yang tetap sah menurut aturan cewek. null bila tidak ada. */
  function bestSplit(q) {
    let best = null;
    for (const [a, b, c, d] of [[0, 1, 2, 3], [0, 2, 1, 3], [0, 3, 1, 2]]) {
      const arr = [q[a], q[b], q[c], q[d]];
      if (!isValidGame(arr)) continue;
      const diff = Math.abs(lvl(arr[0].s) + lvl(arr[1].s) - lvl(arr[2].s) - lvl(arr[3].s));
      if (!best || diff < best.diff) best = { diff, ids: arr.map(p => p.id) };
    }
    return best;
  }

  /** Boleh dipakai saran/pengganti: sudah datang dan belum selesai main. */
  const isAvailable = p => !!p && p.here === true && !p.done;
  const shortMsg = (n, extra) => `Pemain yang sudah datang dan siap main baru ${n} (butuh 4).${extra ? ' ' + extra : ''} Centang "Sudah datang" di daftar pemain.`;

  /** Saran 4 pemain untuk lapangan ci: paling jarang main, skill mirip, tim seimbang, sesuai aturan cewek.
      Mengembalikan {ids,key,live:false} atau {error}. */
  function suggest(players, courts, ci, avoid, rng = Math.random) {
    const busy = new Set(courts.flatMap((c, i) => c && i !== ci ? c.ids : []));
    const av = players.filter(p => isAvailable(p) && p.on !== false && !busy.has(p.id)).map(p => ({ p, r: rng() }));
    if (av.length < 4) {
      const resting = players.filter(p => isAvailable(p) && p.on === false && !busy.has(p.id)).length;
      return { error: shortMsg(av.length, resting ? `${resting} lainnya sedang tidak ikut saran.` : '') };
    }
    av.sort((a, b) => a.p.c - b.p.c || a.r - b.r);
    const pool = av.slice(0, Math.min(av.length, 10)).map(o => o.p);
    let best = null; const n = pool.length;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) for (let l = k + 1; l < n; l++) {
      const q = [pool[i], pool[j], pool[k], pool[l]];
      if (!canFormGame(q)) continue;
      const sp = bestSplit(q);
      if (!sp) continue;
      const L = q.map(p => lvl(p.s)), key = courtKey(q.map(p => p.id));
      const cost = q.reduce((a, p) => a + p.c, 0) * 4 + (Math.max(...L) - Math.min(...L)) * 1.5 + sp.diff * 2 + rng() * 0.8 + (avoid && key === avoid ? 50 : 0);
      if (!best || cost < best.cost) best = { cost, ids: sp.ids, key };
    }
    if (best) return { ids: best.ids, key: best.key, live: false };
    const P = av.filter(o => isF(o.p)).length, Lk = av.length - P;
    return { error: `Tidak ada susunan yang sesuai aturan (tersedia ${Lk} cowok, ${P} cewek). Satu game harus 4 cowok, 4 cewek, atau 2 cowok + 2 cewek dengan tiap tim 1 cowok + 1 cewek.` };
  }

  /** Kandidat pengganti untuk slot di lapangan ci, urut paling cocok:
      jumlah main paling sedikit, lalu skill paling mirip dengan pemain yang diganti. */
  function replacementCandidates(players, courts, ci, slot) {
    const c = courts[ci];
    if (!c || slot < 0 || slot > 3) return [];
    const byId = new Map(players.map(p => [p.id, p]));
    const busy = new Set(courts.flatMap(x => x ? x.ids : []));
    const cur = c.ids.map(id => byId.get(id));
    const old = cur[slot];
    const base = lvl(old ? old.s : '0');
    return players
      .filter(p => !busy.has(p.id) && isAvailable(p))
      .filter(p => { const q = cur.slice(); q[slot] = p; return q.every(Boolean) ? isValidGame(q) : true; })
      .map(p => ({ p, d: Math.abs(lvl(p.s) - base) }))
      .sort((a, b) => a.p.c - b.p.c || a.d - b.d || a.p.n.localeCompare(b.p.n, 'id'))
      .map(o => o.p);
  }

  /** Ganti pemain di slot. Kalau lapangan sudah Mulai, +1 dipindah dari pemain lama ke pengganti. */
  function applyReplacement(players, court, slot, newPid) {
    const byId = new Map(players.map(p => [p.id, p]));
    const oldP = byId.get(court.ids[slot]), newP = byId.get(newPid);
    if (!newP) return null;
    const change = { oldId: court.ids[slot], newId: newPid, moved: false };
    if (court.live) {
      if (oldP && oldP.c > 0) oldP.c--;
      newP.c++;
      change.moved = true;
    }
    court.ids[slot] = newPid;
    court.key = courtKey(court.ids);
    return change;
  }

  const hereSummary = players => ({ here: players.filter(p => p.here === true).length, total: players.length });
  const paySummary = players => { const d = players.filter(p => p.done); return { done: d.length, paid: d.filter(p => p.paid).length }; };

  /** Membangun state baru yang bersih dari data mentah (localStorage / backup), termasuk migrasi versi lama. */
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
      const id = typeof p.id === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(p.id) && !seen.has(p.id) ? p.id : newId();
      seen.add(id);
      const done = p.done === true;
      // Migrasi: data sebelum 1.2.0 belum punya kehadiran -> dianggap sudah datang agar sesi yang berjalan tidak terputus.
      const here = typeof p.here === 'boolean' ? p.here : true;
      players.push({ id, n, s: normSkill(p.s), g: p.g ? 1 : 0, x: p.x === 'P' ? 'P' : 'L', c: intIn(p.c, 0, 9999, 0), on: p.on !== false, here, done, paid: done && p.paid === true });
    }
    const used = new Set();
    const courts = emptyCourts(cfg.courts).map((_, i) => {
      const c = Array.isArray(raw.courts) ? raw.courts[i] : null;
      if (!c || typeof c !== 'object' || !Array.isArray(c.ids) || c.ids.length !== 4) return null;
      const ids = c.ids.map(String);
      if (new Set(ids).size !== 4 || ids.some(x => !seen.has(x) || used.has(x))) return null;
      ids.forEach(x => used.add(x));
      return { ids, key: courtKey(ids), live: c.live === true };
    });
    return { v: SCHEMA, players, courts, cfg, f: FILTERS.includes(raw.f) ? raw.f : 'all', sort: SORTS.includes(raw.sort) ? raw.sort : 'list' };
  }

  return {
    SCHEMA, SKILLS, FILTERS, SORTS, MAX_PLAYERS, MAX_COURTS, MAX_NAME,
    cleanText, normSkill, intIn, validDate, validTime, todayISO, newId, mk, defaultCfg, emptyCourts, courtKey,
    lvl, isF, isAvailable, hereSummary, isValidGame, canFormGame, bestSplit, suggest, replacementCandidates, applyReplacement, paySummary, sanitize
  };
});
