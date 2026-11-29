// Test aturan cewek (no. 2), urutan pengganti (no. 3), selesai/bayar, dan migrasi data. Jalankan: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../src/logic.js');

let n = 0;
const P = (x, s = 'B', c = 0, extra = {}) => ({ id: 'id' + (++n), n: 'Pemain' + n, s, g: 0, x, c, on: true, here: true, done: false, paid: false, ...extra });
const seeded = seed => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const byId = ps => new Map(ps.map(p => [p.id, p]));
const fem = (ps, ids) => ids.map(id => byId(ps).get(id)).filter(L.isF).length;

test('isValidGame: komposisi yang boleh', () => {
  const [a, b, c, d] = [P('L'), P('L'), P('L'), P('L')];
  const [e, f, g, h] = [P('P'), P('P'), P('P'), P('P')];
  assert.ok(L.isValidGame([a, b, c, d]), '4 cowok');
  assert.ok(L.isValidGame([e, f, g, h]), 'cewek+cewek vs cewek+cewek');
  assert.ok(L.isValidGame([a, e, b, f]), 'campuran vs campuran');
  assert.ok(L.isValidGame([e, a, f, b]), 'campuran vs campuran (urutan slot lain)');
});

test('isValidGame: komposisi yang dilarang', () => {
  const [a, b, c, d] = [P('L'), P('L'), P('L'), P('L')];
  const [e, f, g] = [P('P'), P('P'), P('P')];
  assert.equal(L.isValidGame([a, b, c, e]), false, '1 cewek');
  assert.equal(L.isValidGame([e, f, g, a]), false, '3 cewek');
  assert.equal(L.isValidGame([e, f, a, b]), false, '2 cewek satu tim vs 2 cowok');
  assert.equal(L.isValidGame([a, b, e, f]), false, '2 cowok vs 2 cewek satu tim');
  assert.equal(L.isValidGame([a, b, c]), false, 'kurang dari 4');
  assert.equal(L.isValidGame([a, b, c, null]), false, 'slot kosong');
});

test('bestSplit: 2 cowok + 2 cewek selalu dibagi campuran vs campuran', () => {
  const q = [P('L', 'A'), P('L', 'A'), P('P', 'C'), P('P', 'C')];
  const sp = L.bestSplit(q);
  assert.ok(sp);
  const m = byId(q), arr = sp.ids.map(id => m.get(id));
  assert.ok(L.isValidGame(arr));
  assert.equal(L.isF(arr[0]) + L.isF(arr[1]), 1);
  assert.equal(L.bestSplit([P('L'), P('L'), P('L'), P('P')]), null, '1 cewek tidak bisa dibagi');
});

test('suggest: tidak pernah melanggar aturan cewek (acak, 300 percobaan)', () => {
  const rng = seeded(42);
  for (let t = 0; t < 300; t++) {
    const count = 4 + Math.floor(rng() * 14);
    const ps = Array.from({ length: count }, () => P(rng() < 0.4 ? 'P' : 'L', L.SKILLS[Math.floor(rng() * 6)], Math.floor(rng() * 4)));
    const courts = [null, null, null];
    for (let ci = 0; ci < 3; ci++) {
      const s = L.suggest(ps, courts, ci, null, rng);
      if (s.error) continue;
      const m = byId(ps), q = s.ids.map(id => m.get(id));
      assert.ok(L.isValidGame(q), `percobaan ${t} lapangan ${ci}: ${q.map(p => p.x).join('')}`);
      assert.equal(new Set(s.ids).size, 4);
      courts[ci] = s;
    }
  }
});

test('suggest: tetap mendahulukan yang paling jarang main', () => {
  const fresh = [P('L', 'B', 0), P('L', 'B', 0), P('L', 'B', 0), P('L', 'B', 0)];
  const veteran = [P('L', 'B', 5), P('L', 'B', 5), P('L', 'B', 5), P('L', 'B', 5)];
  const s = L.suggest([...veteran, ...fresh], [null], 0, null, seeded(7));
  assert.deepEqual(new Set(s.ids), new Set(fresh.map(p => p.id)));
});

test('suggest: 3 cowok + 1 cewek -> pesan jelas, tanpa game', () => {
  const ps = [P('L'), P('L'), P('L'), P('P')];
  const s = L.suggest(ps, [null], 0, null, seeded(1));
  assert.ok(s.error);
  assert.match(s.error, /3 cowok, 1 cewek/);
  assert.equal(s.ids, undefined);
});

test('suggest: 3 cowok + 3 cewek memilih 2+2 campuran atau tidak sama sekali melanggar', () => {
  const ps = [P('L'), P('L'), P('L'), P('P'), P('P'), P('P')];
  const s = L.suggest(ps, [null], 0, null, seeded(3));
  assert.ok(!s.error);
  assert.equal(fem(ps, s.ids), 2);
  assert.ok(L.isValidGame(s.ids.map(id => byId(ps).get(id))));
});

test('suggest: pemain selesai main dan yang tidak ikut saran dilewati', () => {
  const ps = [P('L'), P('L'), P('L'), P('L'), P('L', 'B', 0, { done: true }), P('L', 'B', 0, { on: false })];
  const s = L.suggest(ps, [null], 0, null, seeded(5));
  assert.deepEqual(new Set(s.ids), new Set(ps.slice(0, 4).map(p => p.id)));
  ps[0].done = true;
  assert.ok(L.suggest(ps, [null], 0, null, seeded(5)).error);
});

test('pengganti: urut jumlah main, lalu skill paling mirip', () => {
  const court = [P('L', 'B', 1), P('L', 'B', 1), P('L', 'B', 1), P('L', 'B', 1)];
  const c1 = P('L', 'A', 2), c2 = P('L', 'C', 0), c3 = P('L', 'B', 0), c4 = P('L', 'A-B', 0), c5 = P('L', 'B', 3);
  const ps = [...court, c1, c2, c3, c4, c5];
  const courts = [{ ids: court.map(p => p.id), key: '', live: false }];
  const got = L.replacementCandidates(ps, courts, 0, 1).map(p => p.id);
  // main 0: B (selisih 0), A-B (0.5), C (1); lalu main 2: A; lalu main 3: B
  assert.deepEqual(got, [c3.id, c4.id, c2.id, c1.id, c5.id]);
});

test('pengganti: hanya kandidat yang tetap sesuai aturan cewek, bukan di lapangan lain, belum selesai', () => {
  const t1a = P('L'), t1b = P('P'), t2a = P('L'), t2b = P('P'); // campuran vs campuran
  const freeL = P('L'), freeP = P('P'), doneP = P('P', 'B', 0, { done: true }), otherCourt = P('P');
  const o2 = P('L'), o3 = P('L'), o4 = P('L');
  const ps = [t1a, t1b, t2a, t2b, freeL, freeP, doneP, otherCourt, o2, o3, o4];
  const courts = [{ ids: [t1a.id, t1b.id, t2a.id, t2b.id], live: false }, { ids: [otherCourt.id, o2.id, o3.id, o4.id], live: false }];
  const forFemale = L.replacementCandidates(ps, courts, 0, 1).map(p => p.id);
  assert.deepEqual(forFemale, [freeP.id], 'cewek hanya boleh diganti cewek di game campuran');
  const forMale = L.replacementCandidates(ps, courts, 0, 0).map(p => p.id);
  assert.deepEqual(forMale, [freeL.id]);
  for (const id of [...forFemale, ...forMale]) {
    const q = courts[0].ids.slice(); q[forFemale.includes(id) ? 1 : 0] = id;
    assert.ok(L.isValidGame(q.map(x => byId(ps).get(x))));
  }
});

test('pengganti: lapangan sudah Mulai -> +1 pindah dari pemain lama ke pengganti', () => {
  const q = [P('L', 'B', 3), P('L'), P('L'), P('L')], sub = P('L', 'B', 1);
  const ps = [...q, sub];
  const court = { ids: q.map(p => p.id), key: '', live: true };
  const ch = L.applyReplacement(ps, court, 0, sub.id);
  assert.equal(q[0].c, 2);
  assert.equal(sub.c, 2);
  assert.ok(ch.moved);
  assert.equal(court.ids[0], sub.id);
  const notLive = { ids: [sub.id, q[1].id, q[2].id, q[3].id], live: false };
  L.applyReplacement(ps, notLive, 0, q[0].id);
  assert.equal(q[0].c, 2, 'saran belum mulai: hitungan tidak berubah');
  assert.equal(sub.c, 2);
});

test('migrasi: data versi 1.0.0 terbaca, status selesai/bayar default false', () => {
  const v1 = { players: [{ id: 'p1abc', n: 'Andi', s: 'B', g: 0, x: 'L', c: 3, on: true }, { id: 'p2abc', n: 'Sari', s: 'A-B', x: 'P', c: 1, on: false }],
    courts: [{ ids: ['p1abc', 'p2abc', 'x', 'y'], live: true }, null, null], cfg: { title: 'Mabar', date: '2026-11-29', start: '17:00', end: '19:00', courts: 3 }, f: 'all', sort: 'low' };
  const st = L.sanitize(v1);
  assert.equal(st.v, L.SCHEMA);
  assert.equal(st.players.length, 2);
  assert.deepEqual(st.players.map(p => [p.c, p.done, p.paid, p.on, p.here]), [[3, false, false, true, true], [1, false, false, false, true]]);
  assert.equal(st.courts[0], null, 'lapangan dengan pemain tak dikenal dibuang');
  assert.equal(st.sort, 'low');
});

test('sanitize: lunas tanpa selesai main ditolak, tipe aneh dinormalkan', () => {
  const st = L.sanitize({ players: [{ id: 'a1', n: 'X', done: 'yes', paid: true }, { id: 'a2', n: 'Y', done: true, paid: true }] });
  assert.deepEqual(st.players.map(p => [p.done, p.paid]), [[false, false], [true, true]]);
  assert.deepEqual(L.paySummary(st.players), { done: 1, paid: 1 });
});

/* ---------- kehadiran (1.2.0) ---------- */

test('kehadiran: saran tidak pernah memilih pemain belum datang (acak, 500 percobaan)', () => {
  const rng = seeded(2026);
  for (let t = 0; t < 500; t++) {
    const count = 4 + Math.floor(rng() * 16);
    const ps = Array.from({ length: count }, () => P(rng() < 0.4 ? 'P' : 'L', L.SKILLS[Math.floor(rng() * 6)], Math.floor(rng() * 4),
      { here: rng() < 0.6, done: rng() < 0.1, on: rng() < 0.9 }));
    const courts = [null, null, null, null];
    for (let ci = 0; ci < 4; ci++) {
      const s = L.suggest(ps, courts, ci, null, rng);
      if (s.error) { assert.ok(/datang|aturan/.test(s.error), s.error); continue; }
      const m = byId(ps);
      for (const id of s.ids) {
        const p = m.get(id);
        assert.equal(p.here, true, `percobaan ${t}: ${p.n} belum datang tapi dipilih`);
        assert.equal(p.done, false);
      }
      courts[ci] = s;
    }
  }
});

test('kehadiran: kurang dari 4 yang datang -> pesan jelas, tanpa game', () => {
  const ps = [P('L'), P('L'), P('L'), P('L', 'B', 0, { here: false }), P('L', 'B', 0, { here: false })];
  const s = L.suggest(ps, [null], 0, null, seeded(9));
  assert.equal(s.ids, undefined);
  assert.match(s.error, /sudah datang dan siap main baru 3 \(butuh 4\)/);
});

test('kehadiran: pemain di lapangan lain dan yang selesai tidak dihitung', () => {
  const a = [P('L'), P('L'), P('L'), P('L')], b = [P('L'), P('L'), P('L'), P('L', 'B', 0, { done: true })];
  const courts = [{ ids: a.map(p => p.id), live: true }, null];
  const s = L.suggest([...a, ...b], courts, 1, null, seeded(4));
  assert.match(s.error, /baru 3/);
});

test('kehadiran: daftar pengganti hanya pemain yang sudah datang', () => {
  const q = [P('L'), P('L'), P('L'), P('L')];
  const yes = P('L', 'B', 5), no = P('L', 'B', 0, { here: false }), fin = P('L', 'B', 0, { done: true });
  const ps = [...q, yes, no, fin];
  const got = L.replacementCandidates(ps, [{ ids: q.map(p => p.id), live: false }], 0, 2).map(p => p.id);
  assert.deepEqual(got, [yes.id]);
});

test('kehadiran: pemain baru otomatis sudah datang; data lama tanpa field dianggap datang', () => {
  assert.equal(L.mk('Baru', 'B').here, true);
  const st = L.sanitize({ players: [{ id: 'a1', n: 'Lama' }, { id: 'a2', n: 'Belum', here: false }, { id: 'a3', n: 'Aneh', here: 'ya' }] });
  assert.deepEqual(st.players.map(p => p.here), [true, false, true]);
  assert.deepEqual(L.hereSummary(st.players), { here: 2, total: 3 });
  assert.equal(st.v, 3);
});
