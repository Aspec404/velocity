/* VELOCITY Phase 7 test harness: runs the REAL js/game.js headlessly (stubbed DOM, canvas and audio, fake clocks)
   and plays it with bots. Usage: node tools/sim.js [quick|full] */
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '../js/game.js'), 'utf8');
const SONGS = [{ t: 'First Motion', bpm: 120, len: '2:10' }, { t: 'Neon Drift', bpm: 140, len: '2:45' }, { t: 'Orbit Bloom', bpm: 100, len: '3:05' }, { t: 'Hyperlane', bpm: 170, len: '2:30' }];
const DN = ['Easy', 'Normal', 'Hard'];
const SKIN = { note: '#ffffff', ring: '#3ddc84', size: 120, shape: 'circle', ringw: 6, j1: '#3ddc84', j2: '#ffd23f', j3: '#ff8a2b' };

function env(W, H, tut) {
  const E = { now: 0, ac: 0, raf: null, els: {}, wh: {}, tq: [], flush(n) { while (n-- > 0 && E.tq.length) E.tq.shift()(); } };
  const ctxP = new Proxy({}, { get: (t, k) => (k === 'canvas' ? { width: W, height: H } : () => ctxP), set: () => true });
  const el = sel => E.els[sel] || (E.els[sel] = { click() { const f = this.handlers.click || this.onclick; if (f) f(); }, style: {}, dataset: {}, classList: (() => { const s = new Set(); return { add: (...a) => a.forEach(x => s.add(x)), remove: (...a) => a.forEach(x => s.delete(x)), toggle(x, f) { ((f === undefined) ? !s.has(x) : f) ? s.add(x) : s.delete(x); }, contains: x => s.has(x) }; })(), textContent: '', innerHTML: '', width: 0, height: 0, handlers: {}, addEventListener(t, f) { this.handlers[t] = f; }, getContext() { return ctxP; }, closest() { return null; }, querySelectorAll() { return []; }, onclick: null }, ['#gtut', '#gpause', '#gresult'].includes(sel) && E.els[sel].classList.add('off'), E.els[sel]);
  const osc = () => ({ type: '', frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, start() {}, stop() {} });
  const gain = () => ({ gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} });
  const ac = { get currentTime() { return E.ac; }, outputLatency: 0, resume() { return { then(f) { f(); } }; }, suspend() {}, createOscillator: osc, createGain: gain };
  const V = { audio: () => ({ ctx: ac, master: {} }), offset: () => 0, feel: () => 100, skin: () => SKIN, playSong: (s, d) => E.ac + d, go() {}, toast() {}, setBest() {}, getBest() { return null; }, refresh() {}, submit(s, d, r) { (E.subs = E.subs || []).push([s.t, d, r]); } };
  const sb = { window: { VEL: V }, document: { querySelector: el, body: { dataset: { s: 'game' } }, hidden: false, addEventListener(k, f) { E.wh[k] = f; } }, performance: { now: () => E.now }, requestAnimationFrame: f => { E.raf = f; return 1; }, cancelAnimationFrame() {}, innerWidth: W, innerHeight: H, devicePixelRatio: 1, addEventListener(k, f) { E.wh[k] = f; }, Math, Date, console, setTimeout: f => { E.tq.push(f); return E.tq.length; }, clearTimeout() {}, localStorage: { getItem: () => (tut ? null : '1'), setItem() {} } };
  vm.createContext(sb); vm.runInContext(SRC, sb);
  E.G = sb.window.VelocityGame; E.sb = sb; E.el = el; return E;
}
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const lenMs = s => { const p = s.len.split(':'); return (+p[0] * 60 + +p[1]) * 1000; };

/* ---------- 1. chart + fairness audit (no bots) ---------- */
function audit(viewports) {
  const rows = [];
  for (const [W, H] of viewports) {
    const e = env(W, H); e.sb.innerWidth = W; e.sb.innerHeight = H; e.G.test.size();
    const T = e.G.test;
    for (const s of SONGS) for (let d = 0; d < 3; d++) {
      const len = lenMs(s), t0 = process.hrtime.bigint(), notes = T.makeChart(s, d, len), hz = T.makeHazards(s, d, len, notes), ms = Number(process.hrtime.bigint() - t0) / 1e6;
      let viol = 0, peak = 0, reachMax = 0, tight = 0;
      for (const h of hz) { if (!T.clear([h], notes)) viol++; let c = 0; for (const o of hz) if (o.fire <= h.fire && (o.k === 'proj' ? o.fire + Math.min(o.act - o.fire, 2200) : o.act) > h.fire) c++; peak = Math.max(peak, c); }
      for (let i = 1; i < notes.length; i++) {
        const a = T.pos(notes[i - 1], notes[i - 1].hit), b = T.pos(notes[i], notes[i].hit), need = Math.hypot(a[0] - b[0], a[1] - b[1]) / ((notes[i].hit - notes[i - 1].hit) / 1000);
        reachMax = Math.max(reachMax, need); if (need > 1200) tight++;
      }
            rows.push({ vp: W + 'x' + H, song: s.t, diff: DN[d], notes: notes.length, hz: hz.length, perMin: +(hz.length / (len / 60000)).toFixed(1), peak, viol, reach: Math.round(reachMax), tight, genMs: +ms.toFixed(1) });
    }
  }
  return rows;
}

/* ---------- 2. bots ---------- */
const BOTS = {
  perfect: { sigma: 12, skip: 0, dodge: 600 },
  good: { sigma: 45, skip: .05, dodge: 600 },
  average: { sigma: 90, skip: .2, dodge: 350, stray: .06 },
  naive: { sigma: 45, skip: .05, dodge: 0 },
  afk: { afk: true },
  spam: { sigma: 45, skip: .05, dodge: 600, spam: 90 },
  shake: { sigma: 45, skip: .05, dodge: 600, shake: true }
};
function play(song, diff, name, W, H) {
  const B = BOTS[name], e = env(W, H), G = e.G, T = G.test, R = rng(song.bpm * 3 + diff + name.length), gz = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(6.2832 * R());
  G.start(song, diff); const st = G.state(), pl = G.player(), H_ = e.el('#game').handlers, dt = 1000 / 60;
  let bi = 0, hs = 0, spamT = 0, minHp = 100, maxIns = 0, firstLock = null, fr = 0, k = 0;
  const mv = (x, y) => { H_.pointermove({ clientX: x, clientY: y }); }, click = (x, y) => H_.pointerdown({ button: 0, clientX: x, clientY: y, timeStamp: e.now, target: { closest: () => null } });
  while (G.state() && st.state !== 'done') {
    const ms = (e.ac - st.startAt) * 1000; let tx = W / 2, ty = H / 2;
    if (!B.afk) {
      while (bi < st.chart.length && (st.chart[bi].done || st.chart[bi].hit + T.WIN < ms || st.chart[bi].sk)) { bi++; }
      const n = st.chart[bi];
      if (n && n.sk === undefined) { n.sk = R() < B.skip; n.nz = gz() * B.sigma; if (n.sk) { bi++; } }
      const m = st.chart[bi];
      if (m) { const p = T.pos(m, Math.min(ms + 60, m.hit)); tx = p[0]; ty = p[1]; }
      if (B.dodge) {
        while (hs < st.hz.length && st.hz[hs].end < ms) hs++;
        const rel = []; for (let i = hs; i < st.hz.length && st.hz[i].t0 <= ms + B.dodge; i++) if (st.hz[i].end >= ms && st.hz[i].fire - B.dodge <= ms + 1) rel.push(st.hz[i]);
        const bad = (x, y) => { for (let tt = 0; tt <= B.dodge; tt += 60) for (const h of rel) if (T.danger(h, ms + tt, x, y, 22)) return true; return false; };
        if (rel.length && bad(tx, ty)) {
          let best = null, bd = 1e9;
          for (let r = 40; r <= 360; r += 40) for (let a = 0; a < 12; a++) { const x = tx + Math.cos(a / 12 * 6.2832) * r, y = ty + Math.sin(a / 12 * 6.2832) * r; if (x < 15 || y < 15 || x > W - 15 || y > H - 15 || bad(x, y)) continue; if (r < bd) { bd = r; best = [x, y]; } }
          if (best) { tx = best[0]; ty = best[1]; }
        }
      }
      if (B.shake) { k ^= 1; tx += k ? 260 : -260; }
      mv(tx, ty);
      if (m && !m.hover && !m.clk && ms >= m.hit + m.nz) { const p = T.pos(m, ms); if (Math.hypot(p[0] - pl.x, p[1] - pl.y) <= T.noteR() + 20 || R() < (B.stray || 0)) { click(pl.x, pl.y); } m.clk = 1; }
      if (B.spam && ms > 0 && e.now - spamT > B.spam) { spamT = e.now; click(pl.x, pl.y); }
    } else mv(W / 2, H / 2);
    e.now += dt; e.ac += dt / 1000; e.raf(e.now); fr++;
    minHp = Math.min(minHp, st.hp); maxIns = Math.max(maxIns, st.ins); if (st.lk && firstLock === null) firstLock = Math.round(ms / 1000);
    if (fr > 60 * 400) break;
  }
  const c = st.cnt, ms = (e.ac - st.startAt) * 1000;
  return { bot: name, diff: DN[diff], result: st.hp <= 0 ? 'FAIL' : 'clear', surv: Math.min(100, Math.round(ms / st.len * 100)), hp: Math.ceil(st.hp), minHp: Math.ceil(minHp), acc: +(st.judged + (st.vd || 0) ? st.accSum / (st.judged + (st.vd || 0)) : 100).toFixed(1), P: c.PERFECT, S: c.STABLE, C: c.CLOSE, O: c.OFFBEAT, miss: c.MISS, hazHits: st.haz, locks: st.lockN, maxIns: Math.round(maxIns), firstLockS: firstLock };
}
const tab = rows => { if (!rows.length) return ''; const k = Object.keys(rows[0]), w = k.map(c => Math.max(c.length, ...rows.map(r => String(r[c]).length))); return [k.map((c, i) => c.padEnd(w[i])).join('  '), ...rows.map(r => k.map((c, i) => String(r[c]).padEnd(w[i])).join('  '))].join('\n'); };

const mode = process.argv[2] || 'quick';

/* ---------- 3. UI flow test: pause, resume, restart, finish, retry, fail, quit, tutorial ---------- */
if (mode === 'flow') {
  const out = [], ok = (n, c) => out.push((c ? 'PASS  ' : 'FAIL  ') + n);
  const run = (tut) => {
    const e = env(1280, 720, tut), G = e.G, has = (s, c) => e.el(s).classList.contains(c), key = k => e.wh.keydown({ key: k }), fr = n => { for (let i = 0; i < n; i++) { e.now += 16.67; e.ac += .01667; e.raf(e.now); } };
    const click = s => (e.el(s).handlers.click || e.el(s).onclick)();
    return { e, G, has, key, fr, click };
  };
  let r = run(false); r.G.start(SONGS[0], 1); let st = r.G.state();
  ok('start -> countdown', st.state === 'count'); r.fr(240); ok('countdown -> play', st.state === 'play');
  r.key('Escape'); ok('Esc pauses', st.state === 'paused' && !r.has('#gpause', 'off')); r.e.flush(20);
  r.click('#gres'); ok('Resume resumes + hides menu', st.state === 'play' && r.has('#gpause', 'off'));
  r.key('Escape'); r.click('#grst'); const st2 = r.G.state(); ok('Restart makes a fresh run', st2 !== st && st2.state === 'count' && st2.score === 0 && r.has('#gpause', 'off'));
  r.fr(240); r.e.ac += st2.len / 1000; r.fr(2); ok('song end -> done + results shown', st2.state === 'done' && !r.has('#gresult', 'off'));
  ok('results locked until revealed', !st2.rsReady); r.key('Escape'); ok('Esc ignored while results reveal', r.G.state() === st2); r.e.flush(60);
  ok('results unlock after reveal', st2.rsReady === true);
  r.click('#rretry'); const st3 = r.G.state(); ok('Retry starts new run, hides results', st3 !== st2 && st3.state === 'count' && r.has('#gresult', 'off'));
  r.fr(240); st3.hp = 0; r.fr(2); ok('HP 0 -> Game over results', st3.state === 'done' && st3.rank === 'F');
  r.e.flush(60); r.key('Escape'); ok('Esc leaves results after reveal', r.G.state() === null && r.has('#gresult', 'off'));
  r = run(false); r.G.start(SONGS[1], 0); r.fr(240); r.key('Escape'); r.click('#gquit'); ok('Quit from pause clears run', r.G.state() === null && r.has('#gpause', 'off'));
  r = run(true); r.G.start(SONGS[0], 1); ok('first run shows tutorial, no run yet', r.G.state() === null && !r.has('#gtut', 'off')); r.e.flush(20);
  r.key('Escape'); ok('Esc closes tutorial', r.has('#gtut', 'off'));
  r = run(true); r.G.start(SONGS[0], 1); r.click('#gtgo'); ok('Got it starts the run', r.G.state() && r.G.state().state === 'count' && r.has('#gtut', 'off'));
  /* regression: the lockout must not leak onto the results screen, must cost HP, and chaos must never clear a song */
  r = run(false); r.G.start(SONGS[0], 1); st = r.G.state(); r.fr(240); st.i = st.chart.length; st.active.length = 0;
  r.e.ac = st.startAt + (st.len - 3000) / 1000; st.ins = 100; st.insAt = r.e.now; r.fr(2);
  ok('chaos locks you out (greyscale on)', !!st.lk && r.has('#game', 'lock'));
  ok('causing a lockout costs HP', st.hp === 100 - r.G.config.lockHp);
  r.fr(60 * 4); ok('song ends during the lockout -> results', st.state === 'done' && !r.has('#gresult', 'off'));
  ok('lockout greyscale is cleared on the results screen', !r.has('#game', 'lock'));
  ok('clearing a song submits the score online (chart, diff, score, combo, rank)', r.e.subs && r.e.subs.length === 1 && r.e.subs[0][0] === 'First Motion' && r.e.subs[0][1] === 1 && typeof r.e.subs[0][2].s === 'number' && typeof r.e.subs[0][2].c === 'number' && /^[SABCD]$/.test(r.e.subs[0][2].r));
  for (const b of ['spam', 'shake']) { const rs = play(SONGS[0], 1, b, 1280, 720); ok('"' + b + '" bot can no longer clear a song', rs.result === 'FAIL'); }
  r = run(false); r.G.start(SONGS[0], 1); st = r.G.state(); r.fr(240); st.hp = 0; r.fr(2); ok('game over is never submitted online', st.state === 'done' && !(r.e.subs && r.e.subs.length));
  r = run(false); r.G.start(SONGS[0], 1); st = r.G.state(); r.fr(240);
  const hn = st.chart.find(n => n.hover), pl0 = r.G.player(), mv = (x, y) => r.e.el('#game').handlers.pointermove({ clientX: x, clientY: y }), clk = (x, y) => r.e.el('#game').handlers.pointerdown({ button: 0, clientX: x, clientY: y, timeStamp: r.e.now, target: { closest: () => null } });
  st.i = st.chart.length; st.active.length = 0; st.active.push(hn); r.e.ac = st.startAt + (hn.hit - 300) / 1000; const hp0 = r.G.test.pos(hn, hn.hit - 300); mv(hp0[0], hp0[1]); r.fr(1); pl0.x = hp0[0]; pl0.y = hp0[1];
  st.ins = 0; clk(pl0.x, pl0.y); ok('clicking while on a hover note is not erratic input', st.ins === 0);
  pl0.x = 4; pl0.y = 4; clk(4, 4); ok('a click that lands on nothing still is', st.ins > 0);
  const pv = r.G.preview(SONGS[0], 1, 48); ok('chart preview has data for the song select', pv.nc + pv.nv > 100 && pv.nz > 10 && pv.c.length === 48);
  console.log(out.join('\n')); process.exit(out.some(l => l.startsWith('FAIL')) ? 1 : 0);
}
console.log('== CHART + FAIRNESS AUDIT ==');
const aud = audit(mode === 'full' ? [[1920, 1080], [1366, 768], [1024, 768], [390, 844]] : [[1920, 1080], [390, 844]]);
console.log(tab(aud));
console.log('\nfairness violations:', aud.reduce((a, r) => a + r.viol, 0), ' | slowest chart build:', Math.max(...aud.map(r => r.genMs)), 'ms | max simultaneous hazards:', Math.max(...aud.map(r => r.peak)));
console.log('\n== BOT RUNS (1920x1080) ==');
const songs = mode === 'full' ? SONGS : [SONGS[0], SONGS[3]];
const all = [];
for (const s of songs) { const rows = []; for (let d = 0; d < 3; d++) for (const b of Object.keys(BOTS)) { const t = Date.now(), r = play(s, d, b, 1920, 1080); r.simS = ((Date.now() - t) / 1000).toFixed(1); rows.push(r); all.push(r); } console.log('\n-- ' + s.t + ' (' + s.bpm + ' BPM) --\n' + tab(rows)); }

console.log('\n== SUMMARY (all songs) ==');
const agg = {}; for (const r of all) { const k = r.bot + ' ' + r.diff; (agg[k] = agg[k] || []).push(r); }
const avg = (a, f) => +(a.reduce((x, r) => x + f(r), 0) / a.length).toFixed(1);
console.log(tab(Object.keys(agg).map(k => { const a = agg[k]; return { bot: k, runs: a.length, fails: a.filter(r => r.result === 'FAIL').length, avgAcc: avg(a, r => r.acc), avgMinHp: avg(a, r => r.minHp), hazHits: avg(a, r => r.hazHits), lockouts: a.reduce((x, r) => x + r.locks, 0), maxIns: Math.max(...a.map(r => r.maxIns)) }; })));
