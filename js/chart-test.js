/* Tests js/chart.js (chart format v1): validation, compile to the shapes game.js plays, triggers/groups, and a round trip
   through the REAL game.js generator. Usage: node js/chart-test.js */
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '../js/game.js'), 'utf8');
const C = require('./chart.js');
const SONGS = [{ t: 'First Motion', bpm: 120, len: '2:10' }, { t: 'Neon Drift', bpm: 140, len: '2:45' }, { t: 'Orbit Bloom', bpm: 100, len: '3:05' }, { t: 'Hyperlane', bpm: 170, len: '2:30' }];
const lenMs = s => { const p = s.len.split(':'); return (+p[0] * 60 + +p[1]) * 1000; };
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

const out = [], ok = (n, c) => out.push((c ? 'PASS  ' : 'FAIL  ') + n);
const good = () => ({ v: 1, bpm: 140, offset: 120, objects: [
  { id: 1, type: 'click', t: 8000, x: .5, y: .4, g: [1, 12] }, { id: 2, type: 'hover', t: 8500, x: .3, y: .5, m: { t: 'orbit', rx: .1, ry: .08, w: 1.5, ph: 1 } },
  { id: 3, type: 'shot', t: 10000, x: .1, y: .5, angle: 0, speed: .6, aim: true }, { id: 4, type: 'laser', t: 12000, x: .5, y: .5, angle: 90, d: 800 },
  { id: 5, type: 'sweep', t: 14000, x: .5, y: .5, angle: 10, spin: 45, d: 1800 }, { id: 6, type: 'shot', t: 16000, x: .5, y: .5, angle: 20, speed: .4, ring: 8 } ],
  triggers: [{ type: 'move', t: 8200, d: 1000, ease: 'linear', target: 12, dx: .2, dy: 0 }] });
const bad = (f) => { const d = good(); f(d); return C.validate(d); };

/* ---- validate ---- */
let v = C.validate(good()); ok('a well-formed chart validates', v.ok && v.errors.length === 0);
ok('not an object / wrong version / bad bpm are rejected', !C.validate(null).ok && !C.validate([]).ok && !bad(d => { d.v = 2; }).ok && !bad(d => { d.bpm = 5; }).ok && !bad(d => { d.bpm = 'fast'; }).ok);
ok('objects must be a list; too many objects are rejected', !bad(d => { d.objects = 5; }).ok && !bad(d => { d.objects = Array.from({ length: 2001 }, (_, i) => ({ id: i + 1, type: 'click', t: i, x: .5, y: .5 })); }).ok);
ok('unknown object type, bad id (zero, text, duplicate), bad time are rejected', !bad(d => { d.objects[0].type = 'bomb'; }).ok && !bad(d => { d.objects[0].id = 0; }).ok && !bad(d => { d.objects[0].id = 'a'; }).ok && !bad(d => { d.objects[1].id = 1; }).ok && !bad(d => { d.objects[0].t = -5; }).ok && !bad(d => { d.objects[0].t = 1.5; }).ok);
ok('notes outside the playfield or with NaN positions are rejected', !bad(d => { d.objects[0].x = 1.05; }).ok && !bad(d => { d.objects[0].y = NaN; }).ok && !bad(d => { delete d.objects[0].x; }).ok);
ok('group IDs: whole numbers 1..9999, at most 8 per object', !bad(d => { d.objects[0].g = [0]; }).ok && !bad(d => { d.objects[0].g = [10000]; }).ok && !bad(d => { d.objects[0].g = [1.5]; }).ok && !bad(d => { d.objects[0].g = [1, 2, 3, 4, 5, 6, 7, 8, 9]; }).ok && !bad(d => { d.objects[0].g = 'x'; }).ok && bad(d => { d.objects[0].g = [1, 2, 3, 4, 5, 6, 7, 8]; }).ok);
ok('motion rules: line / drift / orbit need their numbers', !bad(d => { d.objects[1].m = { t: 'wobble' }; }).ok && !bad(d => { d.objects[1].m = { t: 'orbit', rx: .1 }; }).ok && bad(d => { d.objects[1].m = { t: 'line', vx: .05, vy: 0 }; }).ok && bad(d => { d.objects[1].m = { t: 'drift', vx: .05, vy: 0, f: 2, A: .05 }; }).ok);
ok('hazard rules: shot needs angle + speed, laser/sweep need a duration, ring 2..24', !bad(d => { delete d.objects[2].angle; }).ok && !bad(d => { d.objects[2].speed = 0; }).ok && !bad(d => { d.objects[3].d = 5; }).ok && !bad(d => { d.objects[4].spin = 9999; }).ok && !bad(d => { d.objects[5].ring = 1; }).ok && !bad(d => { d.objects[5].ring = 25; }).ok && !bad(d => { d.objects[0].warn = 10; }).ok);
ok('trigger rules: move needs target, time, duration, easing, offsets', !bad(d => { d.triggers[0].target = 0; }).ok && !bad(d => { d.triggers[0].ease = 'bouncy'; }).ok && !bad(d => { d.triggers[0].dx = 9; }).ok && !bad(d => { d.triggers[0].d = -1; }).ok && !bad(d => { d.triggers[0].type = 'wiggle'; }).ok);
ok('planned trigger types give a clear "not available yet" error', /planned but not available yet/.test(bad(d => { d.triggers.push({ type: 'rotate', t: 0, d: 10, target: 1 }); }).errors.join()));
ok('a trigger aimed at an empty group is a warning, not an error', (() => { const r = bad(d => { d.triggers[0].target = 77; }); return r.ok && r.warnings.some(w => /group 77/.test(w)); })());
ok('limit of 1000 triggers', !bad(d => { d.triggers = Array.from({ length: 1001 }, () => ({ type: 'move', t: 0, d: 0, target: 1, dx: 0, dy: 0 })); }).ok);
ok('hold notes validate (mode, duration, 2+ path points) but are flagged as not playable yet', (() => { const h = { id: 9, type: 'hold', mode: 'click', t: 9000, d: 1500, x: .2, y: .5, path: [[.2, .5], [.4, .3], [.7, .5]] }; const r = bad(d => { d.objects.push(h); }); return r.ok && r.warnings.some(w => /not playable yet/.test(w)) && !bad(d => { d.objects.push(Object.assign({}, h, { path: [[.2, .5]] })); }).ok && !bad(d => { d.objects.push(Object.assign({}, h, { mode: 'tap' })); }).ok; })());
ok('error list is capped so a broken chart does not flood the editor', C.validate({ v: 1, bpm: 120, objects: Array.from({ length: 500 }, () => ({ type: 'nope' })) }).errors.length <= 42);
ok('noteCount counts click + hover + hold only (same rule as the SQL trigger)', C.noteCount(good()) === 2 && C.noteCount({ objects: [{ type: 'hold' }, { type: 'click' }, { type: 'shot' }] }) === 2);

/* ---- compile ---- */
const c = C.compile(good(), { W: 1920, H: 1080, diff: 1 });
ok('compile gives notes + hazards in the shapes game.js plays', c.ok && c.notes.length === 2 && c.hz.length === 4 && c.notes[0].k === 'pulse' && c.notes[1].k === 'orbit' && c.notes[1].hover === true && c.hz.map(h => h.k).sort().join() === 'beam,proj,proj,rot');
ok('notes spawn one approach time (Normal 1300 ms) before the hit', c.notes[0].spawn === 8000 - 1300 && c.notes[0].hit === 8000 && c.notes[0].hx === .5);
ok('hazards warn for the difficulty default (Normal 1250 ms) and a per-object warn overrides it', (() => { const s = c.hz.find(h => h.id === 3); const o = C.compile((() => { const d = good(); d.objects[3].warn = 500; return d; })(), { diff: 1 }); return s.t0 === 10000 - 1250 && o.hz.find(h => h.id === 4).t0 === 12000 - 500; })());
ok('angles are converted from degrees to radians; aim and ring flags survive', (() => { const l = c.hz.find(h => h.id === 4), s = c.hz.find(h => h.id === 3), r = c.hz.find(h => h.id === 6), w = c.hz.find(h => h.id === 5); return Math.abs(l.a - Math.PI / 2) < 1e-9 && s.aim === 1 && !s.ring && r.ring === 1 && r.d.length === 8 && Math.abs(r.d[1] - r.d[0] - Math.PI / 4) < 1e-9 && Math.abs(w.w - 45 * Math.PI / 180) < 1e-9; })());
ok('beam/sweep end = fire + duration (+220 fade); shots end when they leave the screen', (() => { const l = c.hz.find(h => h.id === 4), s = c.hz.find(h => h.id === 3); return l.act === 12800 && l.end === 13020 && s.act > s.fire + 500; })());
ok('notes and hazards come out sorted (game.js binary-searches them)', c.notes.every((n, i) => !i || c.notes[i - 1].hit <= n.hit) && c.hz.every((h, i) => !i || c.hz[i - 1].t0 <= h.t0));
ok('an invalid chart does not compile and says why', (() => { const r = C.compile({ v: 1, bpm: 1, objects: [] }); return r.ok === false && r.errors.length > 0; })());
ok('hold notes are skipped by compile for now (E4), the rest still compiles', (() => { const d = good(); d.objects.push({ id: 9, type: 'hold', mode: 'hover', t: 9000, d: 1500, x: .2, y: .5, path: [[.2, .5], [.5, .5]] }); const r = C.compile(d, {}); return r.ok && r.notes.length === 2 && r.meta.noteCount === 3; })());

/* ---- scene: group IDs + triggers ---- */
const sc = c.scene, n1 = c.notes.find(n => n.id === 1), n2 = c.notes.find(n => n.id === 2);
ok('scene: an object in the target group is moved, others are not', sc.moving === 1 && sc.shift(n2, 9000)[0] === 0 && sc.shift(n1, 9000)[0] > 0);
ok('scene: nothing moves before the trigger starts; it ends exactly at the offset and stays there', sc.shift(n1, 8200)[0] === 0 && Math.abs(sc.shift(n1, 9200)[0] - .2) < 1e-9 && Math.abs(sc.shift(n1, 60000)[0] - .2) < 1e-9 && sc.shift(n1, 60000)[1] === 0);
ok('scene: halfway through a linear move is halfway there', Math.abs(sc.shift(n1, 8700)[0] - .1) < 1e-9);
ok('scene: stateAt lists only objects that triggers touch', (() => { const s = sc.stateAt(9200); return Object.keys(s).join() === '1' && Math.abs(s[1][0] - .2) < 1e-9; })());
ok('scene: several triggers on one group add up; easing curves start/end at 0/1', (() => { const d = good(); d.triggers.push({ type: 'move', t: 8200, d: 0, ease: 'linear', target: 1, dx: 0, dy: .1 }, { type: 'move', t: 12000, d: 500, ease: 'inOutSine', target: 12, dx: -.1, dy: 0 }); const r = C.compile(d, {}), a = r.notes.find(n => n.id === 1); const early = r.scene.shift(a, 9200), late = r.scene.shift(a, 13000); return Math.abs(early[0] - .2) < 1e-9 && Math.abs(early[1] - .1) < 1e-9 && Math.abs(late[0] - .1) < 1e-9 && Object.keys(C.EASE).every(k => Math.abs(C.EASE[k](0)) < 1e-9 && Math.abs(C.EASE[k](1) - 1) < 1e-9); })());
ok('scene: hazards can be in groups and move too', (() => { const d = good(); d.objects[3].g = [12]; const r = C.compile(d, {}), l = r.hz.find(h => h.id === 4); return Math.abs(r.scene.shift(l, 20000)[0] - .2) < 1e-9; })());

/* ---- round trip through the real generator (the 4 built-in test charts, 3 difficulties, desktop + phone) ---- */
let rtOk = 0, rtAll = 0, worstPx = 0, worstMs = 0, fairBad = 0, dangerMis = 0, dangerN = 0, valBad = 0;
for (const [W, H] of [[1920, 1080], [390, 844]]) {
  const e = env(W, H); e.sb.innerWidth = W; e.sb.innerHeight = H; e.G.test.size(); const T = e.G.test;
  for (const s of SONGS) for (let d = 0; d < 3; d++) {
    const len = lenMs(s), notes = T.makeChart(s, d, len), hz = T.makeHazards(s, d, len, notes);
    const json = C.fromGame(notes, hz, { bpm: s.bpm }), vr = C.validate(json); if (!vr.ok) { valBad++; continue; }
    const back = C.compile(JSON.parse(JSON.stringify(json)), { W, H, diff: d }); rtAll++;
    const sameCount = back.notes.length === notes.length && back.hz.length === hz.length; if (sameCount) rtOk++;
    if (!sameCount) continue;
    back.notes.forEach((n, i) => { const o = notes[i]; if (n.hit !== Math.round(o.hit) || n.hover !== o.hover || n.k !== o.k) worstPx = 1e9; if (Math.abs(n.spawn - o.spawn) > 1) worstMs = Math.max(worstMs, Math.abs(n.spawn - o.spawn)); for (const ms of [o.hit - 800, o.hit, o.hit + 200]) { const a = T.pos(n, ms), b = T.pos(o, ms); worstPx = Math.max(worstPx, Math.hypot(a[0] - b[0], a[1] - b[1])); } });
    const ang = h => (h.k === 'proj' ? h.d[0] : h.a), byKey = a => a.slice().sort((x, y) => Math.round(x.fire) - Math.round(y.fire) || x.x - y.x || x.y - y.y || ang(x) - ang(y));
    const bo = byKey(hz), bb = byKey(back.hz);
    bb.forEach((h, i) => { const o = bo[i]; if (h.k !== o.k) worstPx = 1e9; worstMs = Math.max(worstMs, Math.abs(h.fire - o.fire), Math.abs(h.act - o.act), Math.abs(h.t0 - o.t0), Math.abs(h.end - o.end)); });
    if (!T.clear(back.hz, back.notes)) fairBad++;
    const R = require('crypto'); let seed = W * 7 + d * 13 + s.bpm; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let k = 0; k < 1500; k++) { const h = Math.floor(rnd() * bo.length), ho = bo[h], hb = bb[h], ms = ho.fire + rnd() * (ho.act - ho.fire), x = rnd() * W, y = rnd() * H; dangerN++; if (T.danger(ho, ms, x, y, 22) !== T.danger(hb, ms, x, y, 22)) dangerMis++; }
  }
}
ok('round trip: all 24 generated charts export to valid JSON v1', valBad === 0 && rtAll === 24);
ok('round trip: same number of notes and hazards after compile (24/24)', rtOk === 24);
ok('round trip: note positions over time match the original (worst ' + worstPx.toFixed(3) + ' px)', worstPx < .75);
ok('round trip: hazard timings match within 2 ms (worst ' + worstMs.toFixed(2) + ' ms, from rounding to whole ms)', worstMs <= 2);
ok('round trip: the fairness check still passes on every compiled chart', fairBad === 0);
ok('round trip: danger tests agree on ' + dangerN + ' random samples (mismatches: ' + dangerMis + ')', dangerMis / dangerN < .001);
console.log(out.join('\n')); process.exit(out.some(l => l.startsWith('FAIL')) ? 1 : 0);
