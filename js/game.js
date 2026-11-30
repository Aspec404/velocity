/* VELOCITY gameplay: Phase 1 (loop, audio clock, player core) + Phase 2 (moving notes, judgment, scoring) + Phase 3 (momentum physics, dash) + Phase 4 (projectiles, lasers, warnings, swept collisions) + Phase 5 (HP, passive drain, game over, results) + Phase 6 (instability meter, SYSTEM DESTABILIZED lockout) + hover notes + mixed hazard patterns. */
(function () {
  var V = window.VEL, $ = function (s) { return document.querySelector(s); };
  var CFG = { step: 1 / 120, accel: 11000, vmax: 2000, decel: 9500, snap: 38, friction: 1, bounce: .3, radius: 10, lead: 3, noteScale: .3, hitPad: 10, dashDist: 640, dashTime: .16, dashExit: 1800, dashCool: .9,
    warn: [1500, 1250, 1000], lock: 300, iframes: 1100, beamW: .04, projR: .014,
    hpDrain: [2, 5, 8], hpHaz: 10, missGrace: 30,
    hoverRate: [.35, .4, .45], approach: [1600, 1300, 1050], lockHp: 12, insStray: 5, insSpam: 9, insRev: 7, insSpeed: 800, insWin: 160, insHit: 3, insDecay: 7, insDodge: .3, insQuiet: 700, lockMs: 7000, lockGrace: 1000, lockReset: 40 };   // insXxx = instability tuning, lockMs = lockout length   // hpDrain = % per second for Easy / Normal / Hard; hpHaz = % lost per hazard hit
  /* timing windows in ms either side of the hit time */
  var JD = [{ n: 'PERFECT', w: 70, p: 300, a: 100, hp: 10, c: 'j1' }, { n: 'STABLE', w: 120, p: 200, a: 80, hp: 7, c: 'j2' }, { n: 'CLOSE', w: 170, p: 100, a: 50, hp: 4, c: 'j3' }, { n: 'OFFBEAT', w: 220, p: 50, a: 20, hp: 1, c: '#ff6b6b' }];
  var MISS = { n: 'MISS', a: 0, p: 0, hp: -12, c: '#8a8a96' }, WIN = 220;
  var DANGER = '#ff4d6d', WARNC = '#ffd23f';
  var scr = $('#game'), cv = $('#gc'), cx = cv.getContext('2d'), W = 0, H = 0;
  var st = null, raf = 0, ptr = { x: 0, y: 0 }, pl = { x: 0, y: 0, vx: 0, vy: 0, px: 0, py: 0, cx: 0, cy: 0 }, trail = [], rip = [], pops = [], acc = 0, last = 0, fc = 0, fT = 0, fps = 0, fw = 0, fws = 0, txt = {};

  function lb(a, t) { var lo = 0, hi = a.length, m; while (lo < hi) { m = (lo + hi) >> 1; if (a[m].hit < t) lo = m + 1; else hi = m; } return lo; }   // first note with hit >= t
  function keep(a, f) { var j = 0, i; for (i = 0; i < a.length; i++) if (f(a[i])) a[j++] = a[i]; a.length = j; return a; }                             // filter in place, no per-frame garbage
  var cache = {};   // generated charts/hazards per song, difficulty and screen size, so Restart is instant (stored as JSON so every run gets fresh objects)
  function built(song, diff, len) {
    var key = song.t + '|' + diff + '|' + W + 'x' + H + '|' + len;
    if (!cache[key]) { var c = makeChart(song, diff, len); cache[key] = JSON.stringify({ c: c, h: makeHazards(song, diff, len, c) }); }
    return JSON.parse(cache[key]);
  }
  function size() {
    var d = devicePixelRatio || 1; W = innerWidth; H = innerHeight;
    cv.width = W * d; cv.height = H * d; cx.setTransform(d, 0, 0, d, 0, 0);
    pl.x = Math.min(Math.max(pl.x, CFG.radius), W - CFG.radius); pl.y = Math.min(Math.max(pl.y, CFG.radius), H - CFG.radius);
  }
  addEventListener('resize', function () { if (st) size(); });
  function fmt(ms) { var s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  function setW(id, v) { var t = v.toFixed(1) + '%', k = id + '#w'; if (txt[k] !== t) { txt[k] = t; $(id).style.width = t; } }
  function setTxt(id, v) { if (txt[id] !== v) { txt[id] = v; $(id).textContent = v; } }
  function col(c) { return c.charAt(0) === '#' ? c : V.skin()[c]; }
  function noteR() { return V.skin().size * CFG.noteScale; }
  function accPct() { var n = st.judged + (st.vd || 0); return n ? st.accSum / n : 100; }
  /* white is reserved for the perfect-timing signal, so a (near) white skin color falls back to blue in gameplay */
  function noteCol(s) {
    var m = /^#([0-9a-f]{6})$/i.exec(s.note), v;
    if (m) { v = parseInt(m[1], 16); if ((v >> 16 & 255) > 225 && (v >> 8 & 255) > 225 && (v & 255) > 225) return '#4aa8ff'; }
    return s.note;
  }

  /* audio clock: the Web Audio clock is the source of truth for song time */
  function songMs() {
    var c = V.audio().ctx; if (!c) return 0;
    return (c.currentTime - (c.outputLatency || c.baseLatency || 0) - st.startAt) * 1000 - V.offset();
  }

  /* ---- chart (generated test chart; real JSON beatmaps come later) ---- */
  function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function makeChart(song, diff, len) {
    var beat = 60000 / song.bpm, gap = beat * [2, 1, 1][diff], app = CFG.approach[diff], r = rng(song.bpm * 31 + diff), out = [], t = beat * 8, px = .5, py = .55, asp = W / H, hr = rng(song.bpm * 7 + diff * 3 + 1);   // hr: own random stream, so the note layout itself is unchanged
    var kinds = [['pulse'], ['pulse', 'pulse', 'drifter', 'orbit'], ['pulse', 'drifter', 'orbit']][diff];
    while (t < len - 3500) {
      var reach = Math.min(.55, gap / 1000 * .32 + .12), a = r() * 6.2832, d = r() * reach;   // reachable from the previous note
      var x = Math.min(.92, Math.max(.08, px + Math.cos(a) * d / asp)), y = Math.min(.88, Math.max(.2, py + Math.sin(a) * d));
      var k = kinds[Math.floor(r() * kinds.length)], n = { k: k, hit: t, spawn: t - app, hx: x, hy: y }; n.hover = hr() < CFG.hoverRate[diff];
      if (k === 'pulse') { var m = Math.floor(r() * 3), sp = (.05 + r() * .06 + diff * .03) * (r() < .5 ? -1 : 1); n.vx = m === 1 ? 0 : sp; n.vy = m === 0 ? 0 : sp * (r() < .5 ? -1 : 1); }
      else if (k === 'drifter') { n.vx = (r() - .5) * .16; n.vy = (r() - .5) * .16; n.f = 2 + r() * 2; n.A = .04 + r() * .03; }
      else { n.rx = .08 + r() * .05; n.ry = .06 + r() * .05; n.w = (r() < .5 ? -1 : 1) * (1.2 + r() * .8 + diff * .3); n.ph = r() * 6.2832; }
      out.push(n); px = x; py = y; t += gap;
    }
    return out;
  }
  /* note position at song time ms; every path passes through (hx, hy) exactly at hit time */
  function pos(n, ms) {
    var u = Math.min(W, H), dt = (ms - n.hit) / 1000, x = n.hx * W, y = n.hy * H, m = noteR() + 6;
    if (n.k === 'orbit') { var a = n.ph + n.w * dt; x += (Math.cos(a) - Math.cos(n.ph)) * n.rx * u; y += (Math.sin(a) - Math.sin(n.ph)) * n.ry * u; }
    else { x += n.vx * u * dt; y += n.vy * u * dt; if (n.k === 'drifter') { x += Math.sin(dt * n.f) * n.A * u; y += (1 - Math.cos(dt * n.f)) * n.A * u * .5; } }
    return [Math.min(W - m, Math.max(m, x)), Math.min(H - m, Math.max(m, y))];
  }

  /* ---- hazards (Phase 4) ----
     Event types (all times in song ms, positions normalized 0..1 like notes):
       proj : projectiles from (x, y) along the angles in d[]  (aim:1 = single shot aimed at the player, ring:1 = burst)
       beam : laser line through (x, y) at angle a for dur ms   (cross = two beams)
       rot  : laser ray pivoting at (x, y), starting at angle a, turning w rad/s for dur ms
     Every event warns from t0 until fire, is dangerous from fire until act, and is drawn until end. */
  function beamT() { return Math.max(24, Math.min(44, Math.min(W, H) * CFG.beamW)); }
  function projR() { return Math.max(8, Math.min(W, H) * CFG.projR); }
  /* is a circle at (x, y) with radius rad touching hazard h at song time ms? used by the runtime AND the chart fairness check */
  function danger(h, ms, x, y, rad) {
    if (ms < h.fire || ms > h.act) return false;
    var U = Math.min(W, H), D = Math.hypot(W, H), t = (ms - h.fire) / 1000, px = h.x * W, py = h.y * H, i, a, c, s, d;
    if (h.k === 'proj') {
      d = h.sp * U * t;
      for (i = 0; i < h.d.length; i++) if (Math.hypot(px + Math.cos(h.d[i]) * d - x, py + Math.sin(h.d[i]) * d - y) < projR() * .85 + rad) return true;
      return false;
    }
    a = h.k === 'rot' ? h.a + h.w * t : h.a; c = Math.cos(a); s = Math.sin(a);
    if (h.k === 'beam') return Math.abs((x - px) * s - (y - py) * c) < beamT() * .42 + rad;
    d = Math.max(0, Math.min(D, (x - px) * c + (y - py) * s));
    return Math.hypot(x - px - c * d, y - py - s * d) < beamT() * .42 + rad;
  }
  /* fairness: no hazard may touch a note's position while that note can still be hit (+/- the judgment window) */
  function clear(list, notes) {
    var i, j, h, n, ms, p, lim = noteR() + CFG.radius + 18;
    for (i = 0; i < list.length; i++) {
      h = list[i];
      for (j = lb(notes, h.fire - 300); j < notes.length; j++) {
        n = notes[j]; if (n.hit > h.act + 300) break;
        for (ms = n.hit - WIN; ms <= n.hit + WIN; ms += 40) { p = pos(n, ms); if (danger(h, ms, p[0], p[1], lim)) return false; }
      }
    }
    return true;
  }
  function makeHazards(song, diff, len, notes) {
    var beat = 60000 / song.bpm, r = rng(song.bpm * 17 + diff * 5 + 3), U = Math.min(W, H), D = Math.hypot(W, H), warn = CFG.warn[diff], out = [], t = beat * 16, gap = [6, 4, 3][diff] * beat, k, fire, L, tr, busy;
    /* single hazards plus MIXED patterns (2 to 3 hazard types chained in time, one pattern at a time, so never everything at once):
       volley = shots from one spot | spiral = turning rings | lattice = beams one after another | sweepshot = spinning laser + shots | burstbeam = ring then a beam through it | pincer = two diagonal beams */
    var mix = [['aim', 'aim', 'burst', 'beam', 'beam', 'volley', 'burstbeam'],
      ['aim', 'burst', 'beam', 'cross', 'rot', 'volley', 'spiral', 'lattice', 'sweepshot', 'burstbeam'],
      ['aim', 'burst', 'beam', 'cross', 'rot', 'aim2', 'volley', 'spiral', 'lattice', 'sweepshot', 'burstbeam', 'pincer']][diff];
    function fin(h, travel) {
      h.t0 = h.fire - warn;
      if (h.k === 'proj') { h.act = h.fire + travel; h.end = h.act; } else { h.act = h.fire + h.dur; h.end = h.act + 220; }
      return h;
    }
    function near(ms) { var i = lb(notes, ms); return i > 0 && Math.abs(notes[i - 1].hit - ms) <= Math.abs((notes[i] || notes[i - 1]).hit - ms) ? notes[i - 1] : (notes[i] || notes[i - 1]); }
    function edge() { var s = Math.floor(r() * 4), v = .12 + r() * .76; return s === 0 ? [v, 0] : s === 1 ? [1, v] : s === 2 ? [v, 1] : [0, v]; }
    function shot(f, o0) {
      var o = o0 || edge(), n = near(f), sp = .55 + r() * .2 + diff * .1;    // aimed at where the player most likely is (the nearest note); the runtime re-aims at the real player until lock
      return fin({ k: 'proj', aim: 1, x: o[0], y: o[1], d: [Math.atan2((n.hy - o[1]) * H, (n.hx - o[0]) * W)], sp: sp, fire: f }, D / (sp * U) * 1000);
    }
    function mkBeam(x, y, a, f) { return fin({ k: 'beam', x: x, y: y, a: a, dur: 420 + diff * 70, fire: f }); }
    function mkRot(x, y, a, f) { return fin({ k: 'rot', x: x, y: y, a: a, w: (r() < .5 ? -1 : 1) * (.75 + diff * .15), dur: 1800, fire: f }); }
    function mkRing(x, y, a, sp, f) { var n = [8, 10, 12][diff], d = [], i; for (i = 0; i < n; i++) d.push(a + i / n * 6.2832); return fin({ k: 'proj', ring: 1, x: x, y: y, d: d, sp: sp, fire: f }, D / (sp * U) * 1000); }
    var MAXC = [3, 4, 5][diff];                                  // never more than this many hazards dangerous at the same moment
    function live(h) { return h.k === 'proj' ? h.fire + Math.min(h.act - h.fire, 2200) : h.act; }   // a shot only counts while it is still on screen
    function peak(L) { var m = 0; L.forEach(function (e) { var c = 0; L.forEach(function (o) { if (o.fire <= e.fire && live(o) > e.fire) c++; }); m = Math.max(m, c); }); return m; }
    function build(kind, f) {
      var x, y, a, i, n, d, sp, dur, b, v, o;
      if (kind === 'aim') return [shot(f)];
      if (kind === 'aim2') return [shot(f), shot(f + beat)];
      if (kind === 'volley') { o = edge(); v = []; for (i = 0; i < [2, 3, 4][diff]; i++) v.push(shot(f + i * beat / 2, o)); return v; }
      if (kind === 'spiral') { x = .25 + r() * .5; y = .3 + r() * .4; a = r() * 6.2832; sp = .34 + diff * .05; v = []; for (i = 0; i < [2, 3, 4][diff]; i++) v.push(mkRing(x, y, a + i * .45, sp, f + i * beat)); return v; }
      if (kind === 'lattice') { v = [mkBeam(.5, .2 + r() * .6, 0, f), mkBeam(.15 + r() * .7, .5, 1.5708, f + beat)]; if (diff) v.push(mkBeam(.5, .2 + r() * .6, 0, f + beat * 2)); return v; }
      if (kind === 'sweepshot') { x = .25 + r() * .5; y = .3 + r() * .4; v = [mkRot(x, y, r() * 6.2832, f), shot(f + beat * 2)]; if (diff > 1) v.push(shot(f + beat * 3)); return v; }
      if (kind === 'burstbeam') { x = .2 + r() * .6; y = .25 + r() * .55; sp = .36 + r() * .08 + diff * .06; return [mkRing(x, y, r() * 6.2832, sp, f), mkBeam(x, y, r() < .5 ? 0 : 1.5708, f + beat)]; }
      if (kind === 'pincer') { x = .25 + r() * .5; y = .3 + r() * .4; return [mkBeam(x, y, .7854, f), mkBeam(x, y, -.7854, f + beat / 2)]; }
      if (kind === 'burst') {
        x = .2 + r() * .6; y = .25 + r() * .55; n = [8, 10, 12][diff]; a = r() * 6.2832; sp = .36 + r() * .08 + diff * .06; d = [];
        for (i = 0; i < n; i++) d.push(a + i / n * 6.2832);
        return [fin({ k: 'proj', ring: 1, x: x, y: y, d: d, sp: sp, fire: f }, D / (sp * U) * 1000)];
      }
      if (kind === 'rot') {
        x = .2 + r() * .6; y = .25 + r() * .55; a = r() * 6.2832;
        return [fin({ k: 'rot', x: x, y: y, a: a, w: (r() < .5 ? -1 : 1) * (.75 + diff * .15), dur: 1800, fire: f })];
      }
      x = .15 + r() * .7; y = .2 + r() * .65; dur = 420 + diff * 70;
      a = r() < .65 ? [0, 1.5708, .7854, -.7854][Math.floor(r() * 4)] : r() * 3.1416;
      b = [fin({ k: 'beam', x: x, y: y, a: a, dur: dur, fire: f })];
      if (kind === 'cross') b.push(fin({ k: 'beam', x: x, y: y, a: a + 1.5708, dur: dur, fire: f }));
      return b;
    }
    while (t < len - 5000) {
      k = mix[Math.floor(r() * mix.length)]; fire = Math.ceil(t / beat) * beat; L = null;
      for (tr = 0; tr < 12 && !L; tr++) { L = build(k, fire); if (!clear(L, notes) || peak(out.filter(function (o) { return live(o) > fire - 200; }).concat(L)) > MAXC) L = null; }
      if (L) {
        busy = 0; L.forEach(function (h) { h.pat = k; out.push(h); busy = Math.max(busy, h.k === 'proj' ? h.fire + 1100 : h.act); });
        t = busy + gap;
      } else t = fire + beat * 2;
    }
    out.sort(function (a, b) { return a.t0 - b.t0; });
    return out;
  }

  /* swept collision: the player core is tested along its path between frames against hazards at sub-steps (~8 ms), so fast shots and dashes cannot tunnel through */
  function collide(ms) {
    var p = st.pms, n, i, j, f, tm, qx, qy; st.pms = ms;
    if (p === null || ms <= p || ms - p > 250) { pl.cx = pl.x; pl.cy = pl.y; return; }
    n = Math.min(24, Math.ceil((ms - p) / 8));
    for (i = 1; i <= n; i++) {
      f = i / n; tm = p + (ms - p) * f; if (tm < st.inv) continue;
      qx = pl.cx + (pl.x - pl.cx) * f; qy = pl.cy + (pl.y - pl.cy) * f;
      for (j = 0; j < st.hact.length; j++) if (danger(st.hact[j], tm, qx, qy, CFG.radius)) { hazardHit(st.hact[j], tm); break; }
    }
    pl.cx = pl.x; pl.cy = pl.y;
  }
  function hazardHit(h, tm) {
    st.haz++; st.inv = tm + CFG.iframes; st.hitAt = performance.now(); thud();
    heal(-CFG.hpHaz);
  }
  function beep(f, v) {
    var a = V.audio(), now = performance.now(), t, o, g; if (!a.ctx || now - st.beepAt < 60) return; st.beepAt = now;
    t = a.ctx.currentTime; o = a.ctx.createOscillator(); g = a.ctx.createGain(); o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + .09); o.connect(g); g.connect(a.master); o.start(t); o.stop(t + .1);
  }
  function thud() {
    var a = V.audio(), t = a.ctx.currentTime, o = a.ctx.createOscillator(), g = a.ctx.createGain();
    o.type = 'square'; o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(55, t + .2);
    g.gain.setValueAtTime(.12, t); g.gain.exponentialRampToValueAtTime(.001, t + .22); o.connect(g); g.connect(a.master); o.start(t); o.stop(t + .23);
  }
  function hazards(ms) {
    while (st.hi < st.hz.length && st.hz[st.hi].t0 <= ms) st.hact.push(st.hz[st.hi++]);
    keep(st.hact, function (h) { return ms <= h.end; });
    st.hact.forEach(function (h) {
      if (h.aim && ms < h.fire - CFG.lock) h.d[0] = Math.atan2(pl.y - h.y * H, pl.x - h.x * W);   // aim line follows the player until it locks
      if (!h.b1 && ms >= h.t0) { h.b1 = 1; if (ms - h.t0 < 250) beep(520, .05); }                 // warning starts
      if (!h.b2 && ms >= h.fire - CFG.lock) { h.b2 = 1; if (ms - (h.fire - CFG.lock) < 250) beep(880, .06); }   // locked: danger incoming
    });
  }

  /* ---- HP (Phase 5) ----
     hits restore HP, misses and hazard hits cost HP, and while notes are in play HP also drains passively. */
  function heal(d, quiet) {
    st.hp = Math.max(0, Math.min(100, st.hp + d));
    if (d < 0 && !quiet) st.hpHit = performance.now();
  }
  function drain(ms) {
    var p = st.hpMs, a, b; st.hpMs = ms;
    if (p === null || ms <= p || ms - p > 250) return;
    if (st.lastLk && ms >= st.lastLk.a && ms < st.lastLk.b + CFG.lockGrace) return;   // no passive drain during a lockout
    a = Math.max(p, st.d0); b = Math.min(ms, st.d1);                       // only drains from the first note until the last one
    if (b > a) heal(-CFG.hpDrain[st.diff] * (b - a) / 1000, true);
  }

  /* ---- Instability (Phase 6) ----
     Erratic input (clicks that land on nothing, click spam, frantic cursor direction flips) fills the meter. Clean hits and calm play drain it.
     At 100% the player is locked out for lockMs of SONG time (so pausing pauses it), with no scoring, HP loss or hazard damage meanwhile. */
  function stageOf(v) { return v >= 100 ? 3 : v >= 50 ? 2 : v >= 25 ? 1 : 0; }
  function erratic(a) {
    if (st.lk || st.state !== 'play') return;
    var now = performance.now();
    st.heat = Math.max(0, st.heat - (now - st.insAt) / 500) + 1;       // events in quick succession snowball a little
    st.insAt = now; st.ins = Math.min(100, st.ins + a * (1 + Math.min(1, st.heat * .12)));
  }
  function clicked(now, hit) {
    var gap = now - st.click; st.click = now;
    st.ck.push(now); while (now - st.ck[0] > 1000) st.ck.shift();
    if (st.ck.length > 6) erratic(CFG.insSpam);                              // more clicks per second than any chart asks for
    if (!hit) erratic(CFG.insStray + (gap < 220 ? CFG.insSpam : 0));         // a click that landed on nothing, worse right after another click
  }
  function dodging(ms) { var i, h; for (i = 0; i < st.hact.length; i++) { h = st.hact[i]; if (ms >= h.fire - 900 && ms <= h.act + 250) return true; } return false; }
  function watch(dt, now, ms) {                                                  // frantic cursor flips: fast one way, then fast the opposite way within insWin ms
    var vx = (ptr.x - st.lx) / dt, vy = (ptr.y - st.ly) / dt, sp = Math.hypot(vx, vy), ux, uy;
    st.lx = ptr.x; st.ly = ptr.y; if (sp < CFG.insSpeed) return;
    ux = vx / sp; uy = vy / sp;
    if (st.dx !== null && ux * st.dx + uy * st.dy < -.5 && now - st.dtm < CFG.insWin && now - st.rev > 90) { st.rev = now; erratic(CFG.insRev * (dodging(ms) ? CFG.insDodge : 1)); }
    st.dx = ux; st.dy = uy; st.dtm = now;
  }
  function sweep(f0, f1, dur, type, v) {
    var a = V.audio(), t, o, g; if (!a.ctx) return;
    t = a.ctx.currentTime; o = a.ctx.createOscillator(); g = a.ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + dur + .02); o.connect(g); g.connect(a.master); o.start(t); o.stop(t + dur + .03);
  }
  function lockOut(ms) {
    st.lk = st.lastLk = { a: ms, b: ms + CFG.lockMs }; st.ins = 100; st.lockN++; st.istage = 3;
    heal(-CFG.lockHp);                                                          // causing a lockout costs HP, so chaos is never a free pass
    st.inv = Math.max(st.inv, st.lk.b + CFG.lockGrace);                        // nothing can hurt a player who cannot move
    pl.vx = pl.vy = 0; pl.dash = null; scr.classList.add('lock'); sweep(420, 50, .6, 'sawtooth', .08);
  }
  function unlock() {
    st.lk = null; st.ins = CFG.lockReset; st.istage = 1; st.insAt = performance.now(); st.ck = [];   // the meter does not snap back to 0
    st.lx = ptr.x; st.ly = ptr.y; st.dx = null; scr.classList.remove('lock'); sweep(240, 900, .25, 'square', .05);
  }
  function insight(ms, dt) {
    var now = performance.now(), g;
    if (st.lk) { if (ms >= st.lk.b) unlock(); return; }
    if (dt >= .004) watch(dt, now, ms);
    if (now - st.insAt > CFG.insQuiet) st.ins = Math.max(0, st.ins - CFG.insDecay * dt);   // controlled play lets it cool down
    if (st.ins >= 100) { lockOut(ms); return; }
    g = stageOf(st.ins);
    if (g > st.istage) beep(g === 2 ? 660 : 440, .05);
    if (g === 2 && now - st.ibeep > 700) { st.ibeep = now; beep(300, .035); }
    st.istage = g;
  }
  /* a note that expires during a lockout (or the grace after it) is forgiven: no miss, no combo break, no accuracy change */
  function forgiven(n) { var L = st.lastLk; return !!L && n.hit + WIN + CFG.missGrace >= L.a && n.hit <= L.b + CFG.lockGrace; }
  function glitch(amt, now) {
    if (amt <= 0 || (amt < .2 && ((now / 70) | 0) % 3)) return;               // the subtle stage only twitches now and then
    var r = rng(((now / 70) | 0) + 7), dp = cv.width / W, n = Math.round(1 + amt * 9), i, y, h, o;
    for (i = 0; i < n; i++) { y = r() * (H - 70); h = 4 + r() * (10 + amt * 50); o = (r() - .5) * (4 + amt * 60); cx.drawImage(cv, 0, y * dp, cv.width, h * dp, o, y, W, h); }
  }

  /* ---- hover notes: no click. Be on the note when its ring closes and it triggers by itself.
     On it at the hit time = PERFECT. Arrive late and you are judged by how late (up to the normal window). Just passing through early does nothing. ---- */
  function hover(ms) {
    var R = noteR() + CFG.radius + CFG.hitPad;
    st.active.forEach(function (n) {
      if (!n.hover || n.done) return;
      var p = pos(n, ms), inside = Math.hypot(p[0] - pl.x, p[1] - pl.y) <= R, d, j;
      if (ms < n.hit) { n.armed = inside; return; }
      if (!inside) return;
      d = n.armed ? 0 : ms - n.hit; if (d > WIN) return;
      j = JD.filter(function (w) { return Math.abs(d) <= w.w; })[0]; settle(n, j, d, ms); tick(j);
    });
  }

  /* ---- judgment ---- */
  function tick(j) {
    var a = V.audio(), t = a.ctx.currentTime, o = a.ctx.createOscillator(), g = a.ctx.createGain();
    o.type = 'square'; o.frequency.value = j === JD[0] ? 1760 : 1318; g.gain.setValueAtTime(.07, t); g.gain.exponentialRampToValueAtTime(.001, t + .06);
    o.connect(g); g.connect(a.master); o.start(t); o.stop(t + .07);
  }
  function settle(n, j, d, ms) {
    n.done = 1; n.j = j; n.doneAt = ms; st.judged++; st.accSum += j.a; st.cnt[j.n]++; heal(j.hp);
    if (j !== MISS) st.ins = Math.max(0, st.ins - CFG.insHit);   // clean hits calm the system
    if (j === MISS) st.combo = 0; else { st.combo++; st.max = Math.max(st.max, st.combo); st.score += Math.round(j.p * (1 + Math.min(st.combo, 100) / 50)); }
    var p = pos(n, ms); pops.push({ x: p[0], y: p[1], t: performance.now(), j: j, d: d });
  }
  function tryHit(dl) {
    if (!st || st.state !== 'play' || st.lk) return false;
    var ms = songMs() - (dl || 0), best = null, bd = 1e9, R = noteR() + CFG.radius + CFG.hitPad;
    st.active.forEach(function (n) {
      if (n.done || n.hover) return; var d = ms - n.hit; if (Math.abs(d) > WIN) return;   // hover notes ignore clicks
              // 3. inside the judgment window
      var p = pos(n, ms); if (Math.hypot(p[0] - pl.x, p[1] - pl.y) > R) return;       // 2. player core in hit radius
      if (Math.abs(d) < bd) { bd = Math.abs(d); best = n; }
    });
    if (!best) return false;
    var d = ms - best.hit, j = JD.filter(function (w) { return Math.abs(d) <= w.w; })[0];
    settle(best, j, d, ms); tick(j); return true;
  }

  /* a click while your core sits on a hover note is just habit, not erratic input */
  function onHoverNote(dl) {
    var ms = songMs() - (dl || 0), R = noteR() + CFG.radius + CFG.hitPad, i, n, p;
    for (i = 0; i < st.active.length; i++) { n = st.active[i]; if (!n.hover || n.done || ms < n.hit - 500 || ms > n.hit + WIN) continue; p = pos(n, ms); if (Math.hypot(p[0] - pl.x, p[1] - pl.y) <= R) return true; }
    return false;
  }

  /* ---- dash (right-click): burst toward the cursor ---- */
  function dash() {
    if (!st || st.state === 'paused' || st.state === 'done' || pl.dc > 0 || pl.dash || st.lk) return;
    var dx = ptr.x - pl.x, dy = ptr.y - pl.y, d = Math.hypot(dx, dy); if (d < 24) return;
    /* far cursor: launch hard and exit at dashExit px/s so normal steering takes over with no stall. near cursor: ease out and stop on it. */
    var dist = Math.min(d, CFG.dashDist), full = Math.min(1, Math.max(0, (d - CFG.dashDist * .6) / (CFG.dashDist * .4))), vEnd = CFG.dashExit * full,
      T = CFG.dashTime * (.6 + .4 * dist / CFG.dashDist), vPeak = Math.max(vEnd, 2 * dist / T - vEnd);
    pl.dash = { t: T, T: T, ux: dx / d, uy: dy / d, a: vPeak, b: vEnd }; pl.dc = CFG.dashCool;
    var a = V.audio(), t = a.ctx.currentTime, o = a.ctx.createOscillator(), g = a.ctx.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(700, t); o.frequency.exponentialRampToValueAtTime(180, t + .14);
    g.gain.setValueAtTime(.05, t); g.gain.exponentialRampToValueAtTime(.001, t + .15); o.connect(g); g.connect(a.master); o.start(t); o.stop(t + .16);
  }

  /* ---- player core physics (fixed step): steering + acceleration + friction + bouncy walls ---- */
  function stepPlayer(dt) {
    var r = CFG.radius, m = (V.feel ? V.feel() : 100) / 100, dd = pl.dash;
    pl.px = pl.x; pl.py = pl.y;
    if (st && st.lk) { pl.vx = pl.vy = 0; pl.dash = null; if (pl.dc > 0) pl.dc = Math.max(0, pl.dc - dt); return; }   // lockout: movement disabled
    if (pl.dc > 0) pl.dc = Math.max(0, pl.dc - dt);
    if (dd) {
      var f = Math.max(0, dd.t / dd.T), sp = dd.b + (dd.a - dd.b) * f; pl.vx = dd.ux * sp; pl.vy = dd.uy * sp; dd.t -= dt; dd.g = (dd.g || 0) + 1;
      pl.ghosts.push({ x: pl.x, y: pl.y, t: performance.now() });
      if (dd.t <= 0) pl.dash = null;   // keeps its exit speed
    } else {
      var dx = ptr.x - pl.x, dy = ptr.y - pl.y, d = Math.hypot(dx, dy), spd = Math.hypot(pl.vx, pl.vy), vdx = 0, vdy = 0;
      /* target speed: top speed, braking curve, and a soft snap so the core settles on the cursor without jitter */
      if (d > 1) { var vs = Math.min(CFG.vmax * m, Math.sqrt(2 * CFG.decel * m * d), d * CFG.snap * m); vdx = dx / d * vs; vdy = dy / d * vs; }
      var ex = vdx - pl.vx, ey = vdy - pl.vy, el = Math.hypot(ex, ey);
      if (el > 0) { var lim = (Math.hypot(vdx, vdy) >= spd ? CFG.accel : CFG.decel) * m * dt, k = Math.min(1, lim / el); pl.vx += ex * k; pl.vy += ey * k; }
      var fr = Math.max(0, 1 - CFG.friction * dt); pl.vx *= fr; pl.vy *= fr;
    }
    pl.x += pl.vx * dt; pl.y += pl.vy * dt;
    if (pl.x < r) { pl.x = r; pl.vx = Math.abs(pl.vx) * CFG.bounce; } else if (pl.x > W - r) { pl.x = W - r; pl.vx = -Math.abs(pl.vx) * CFG.bounce; }
    if (pl.y < r) { pl.y = r; pl.vy = Math.abs(pl.vy) * CFG.bounce; } else if (pl.y > H - r) { pl.y = H - r; pl.vy = -Math.abs(pl.vy) * CFG.bounce; }
  }

  function loop(now) {
    raf = requestAnimationFrame(loop); if (!st) return;
    var dt = Math.min(.1, (now - last) / 1000); last = now;
    if (st.state !== 'paused' && st.state !== 'done') {
      acc += dt;
      while (acc >= CFG.step) { stepPlayer(CFG.step); acc -= CFG.step; }
      var ms = songMs();
      if (st.state === 'count' && ms >= 0) st.state = 'play';
      while (st.i < st.chart.length && st.chart[st.i].spawn <= ms) st.active.push(st.chart[st.i++]);
      if (st.state === 'play' && !st.lk) hover(ms);
      st.active.forEach(function (n) { if (!n.done && ms > n.hit + WIN + CFG.missGrace) { if (forgiven(n)) { n.done = 1; n.void = 1; n.doneAt = ms; st.vd = (st.vd || 0) + 1; } else settle(n, MISS, 0, ms); } });
      keep(st.active, function (n) { return !n.done || ms - n.doneAt < 450; });
      hazards(ms);
      if (st.state === 'play') { insight(ms, dt); drain(ms); collide(ms); }
      if (st.state === 'play' && st.hp <= 0) fail(ms);
      else if (st.state === 'play' && ms >= st.len) finish();
    }
    fc++; fT += dt; fw = Math.max(fw, dt * 1000); if (fT >= .5) { fps = Math.round(fc / fT); fws = Math.round(fw); fc = 0; fT = 0; fw = 0; }
    draw(songMs(), acc / CFG.step);
  }

  /* ---- rendering ---- */
  function shp(x, y, r, s) {
    var i, a; cx.beginPath();
    if (s === 'hex') { for (i = 0; i < 6; i++) { a = i / 6 * 6.2832 - 1.5708; if (i) cx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); else cx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } cx.closePath(); }
    else if (s === 'diamond') { cx.moveTo(x, y - r); cx.lineTo(x + r, y); cx.lineTo(x, y + r); cx.lineTo(x - r, y); cx.closePath(); }
    else if (s === 'squircle') { var q = r * .64; cx.moveTo(x - r + q, y - r); cx.arcTo(x + r, y - r, x + r, y + r, q); cx.arcTo(x + r, y + r, x - r, y + r, q); cx.arcTo(x - r, y + r, x - r, y - r, q); cx.arcTo(x - r, y - r, x + r, y - r, q); cx.closePath(); }
    else cx.arc(x, y, r, 0, 6.2832);
  }
  function dot(x, y, r) { cx.beginPath(); cx.arc(x, y, r, 0, 6.2832); cx.fill(); }
  function drawNote(n, ms, s) {
    var p = pos(n, ms), R = noteR(), age = ms - n.spawn, q, k, nc = noteCol(s), al, d, perfect, inRange;
    if (n.done) {
      q = (ms - n.doneAt) / 400; if (q >= 1) return;
      if (n.void) { cx.globalAlpha = (1 - q) * .25; cx.fillStyle = MISS.c; shp(p[0], p[1], R, s.shape); cx.fill(); }
      else if (n.j === MISS) { cx.globalAlpha = (1 - q) * .5; cx.fillStyle = MISS.c; shp(p[0], p[1], R, s.shape); cx.fill(); }
      else { cx.globalAlpha = 1 - q; cx.fillStyle = col(n.j.c); cx.beginPath(); cx.arc(p[0], p[1], R * (1 + q * .8), 0, 6.2832); cx.arc(p[0], p[1], R * (1 + q * .8) - 8 * (1 - q), 0, 6.2832, true); cx.fill(); cx.globalAlpha = (1 - q) * .8; shp(p[0], p[1], R * (1 - q * .5), s.shape); cx.fill(); }
      cx.globalAlpha = 1; return;
    }
    d = ms - n.hit; al = Math.min(1, age / 220);
    /* the note turns white while a click is guaranteed PERFECT (the window is trimmed a little at the late end to cover one frame of display delay) */
    perfect = d >= -JD[0].w + 4 && d <= JD[0].w - 20;
    inRange = Math.hypot(p[0] - pl.x, p[1] - pl.y) <= R + CFG.radius + CFG.hitPad;
    k = Math.max(0, (n.hit - ms) / (n.hit - n.spawn));                               // 1 at spawn, 0 at hit time
    if (n.hover) {                                                                    // blue + dashed ring + hollow body = no click needed
      var hc = '#4aa8ff';
      cx.globalAlpha = al; cx.strokeStyle = hc; cx.lineWidth = s.ringw; cx.setLineDash([12, 9]); cx.lineDashOffset = -ms * .04;
      cx.beginPath(); cx.arc(p[0], p[1], R * (1 + 1.6 * k), 0, 6.2832); cx.stroke(); cx.setLineDash([]);
      cx.globalAlpha = al * (inRange ? .55 : .14); cx.fillStyle = hc; shp(p[0], p[1], R, s.shape); cx.fill();      // fills up while your core is on it
      cx.globalAlpha = al; cx.lineWidth = 5; shp(p[0], p[1], R, s.shape); cx.stroke();
      cx.fillStyle = hc; dot(p[0], p[1], R * (.16 + .14 * (1 - k)));
      if (inRange) { cx.strokeStyle = '#fff'; cx.lineWidth = 3; cx.globalAlpha = al * .9; shp(p[0], p[1], R + 7, s.shape); cx.stroke(); }
      cx.globalAlpha = 1; return;
    }
    cx.globalAlpha = al; cx.strokeStyle = s.ring; cx.lineWidth = s.ringw; cx.beginPath(); cx.arc(p[0], p[1], R * (1 + 1.6 * k), 0, 6.2832); cx.stroke();
    if (perfect) {
      cx.globalAlpha = al * .22; cx.fillStyle = '#fff'; shp(p[0], p[1], R * 1.55, s.shape); cx.fill();   // halo
      cx.globalAlpha = al; shp(p[0], p[1], R, s.shape); cx.fill();                                      // white body
      cx.fillStyle = nc; dot(p[0], p[1], R * .5); cx.fillStyle = '#fff'; dot(p[0], p[1], R * .2);       // inverted core
    } else {
      cx.globalAlpha = al * .25; cx.fillStyle = nc; shp(p[0], p[1], R * 1.18, s.shape); cx.fill();      // soft base
      cx.globalAlpha = al; shp(p[0], p[1], R, s.shape); cx.fill();                                      // body
      cx.fillStyle = '#141416'; dot(p[0], p[1], R * .56); cx.fillStyle = nc; dot(p[0], p[1], R * .2);   // dark core + pip
    }
    if (inRange) { cx.globalAlpha = al * .9; cx.strokeStyle = s.ring; cx.lineWidth = 3; shp(p[0], p[1], R + 7, s.shape); cx.stroke(); }   // ring = your core can hit it
    cx.globalAlpha = 1;
  }

  /* small shapes for hazards */
  function tri(x, y, a, r) { var c = Math.cos(a), s = Math.sin(a); cx.beginPath(); cx.moveTo(x + c * r, y + s * r); cx.lineTo(x - c * r * .6 - s * r * .8, y - s * r * .6 + c * r * .8); cx.lineTo(x - c * r * .6 + s * r * .8, y - s * r * .6 - c * r * .8); cx.closePath(); cx.fill(); }
  function kite(x, y, a, r) { var c = Math.cos(a), s = Math.sin(a); cx.beginPath(); cx.moveTo(x + c * r * 1.6, y + s * r * 1.6); cx.lineTo(x - c * r * .9 - s * r, y - s * r * .9 + c * r); cx.lineTo(x - c * r * .35, y - s * r * .35); cx.lineTo(x - c * r * .9 + s * r, y - s * r * .9 - c * r); cx.closePath(); cx.fill(); }
  function warnIcon(x, y, r) { cx.beginPath(); cx.moveTo(x, y - r); cx.lineTo(x + r * .95, y + r * .7); cx.lineTo(x - r * .95, y + r * .7); cx.closePath(); cx.stroke(); cx.fillRect(x - 1.8, y - r * .35, 3.6, r * .55); cx.fillRect(x - 1.8, y + r * .32, 3.6, 3.6); }

  function drawHaz(h, ms) {
    var U = Math.min(W, H), D = Math.hypot(W, H), x = h.x * W, y = h.y * H, T = beamT(), i, a, c, s, q, pu, lk, fa, f, t, th, r, d, qx, qy, a0, a1, zr;
    cx.save();
    if (ms < h.fire) {
      /* WARNING: yellow, pulsing faster as it nears; turns red and solid for the last 'lock' ms */
      q = Math.max(0, (ms - h.t0) / (h.fire - h.t0)); pu = .5 + .5 * Math.sin(ms * (.018 + .05 * q)); lk = ms >= h.fire - CFG.lock; fa = Math.min(1, (ms - h.t0) / 150);
      cx.strokeStyle = cx.fillStyle = lk ? DANGER : WARNC; cx.lineWidth = 2.5; cx.setLineDash(lk ? [] : [14, 10]); cx.lineDashOffset = -ms * .05;
      if (h.k === 'proj' && !h.ring) {                                   // aimed shot: targeting line + chevron at the edge
        a = h.d[0]; c = Math.cos(a); s = Math.sin(a);
        cx.globalAlpha = fa * (lk ? .85 : .3 + .4 * pu); cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x + c * D, y + s * D); cx.stroke();
        cx.setLineDash([]); cx.globalAlpha = fa * (.7 + .3 * pu); tri(x + c * 30, y + s * 30, a, 14 + 6 * pu);
      } else if (h.k === 'proj') {                                       // burst: flashing zone + a spoke per projectile + charging core
        zr = U * .12;
        cx.globalAlpha = fa * (.06 + .12 * pu); dot(x, y, zr);
        cx.globalAlpha = fa * (.5 + .4 * pu); cx.beginPath(); cx.arc(x, y, zr, 0, 6.2832); cx.stroke();
        cx.globalAlpha = fa * (.22 + .3 * pu);
        for (i = 0; i < h.d.length; i++) { a = h.d[i]; cx.beginPath(); cx.moveTo(x + Math.cos(a) * zr, y + Math.sin(a) * zr); cx.lineTo(x + Math.cos(a) * D, y + Math.sin(a) * D); cx.stroke(); }
        cx.setLineDash([]); cx.globalAlpha = fa * .9; dot(x, y, 6 + 14 * q);
      } else if (h.k === 'beam') {                                       // laser line: the exact danger strip flashes
        cx.save(); cx.translate(x, y); cx.rotate(h.a);
        cx.globalAlpha = fa * ((lk ? .2 : .06) + .14 * pu); cx.fillRect(-D, -T / 2, 2 * D, T);
        cx.globalAlpha = fa * (lk ? .9 : .35 + .35 * pu); cx.beginPath(); cx.moveTo(-D, -T / 2); cx.lineTo(D, -T / 2); cx.moveTo(-D, T / 2); cx.lineTo(D, T / 2); cx.stroke();
        cx.restore();
      } else {                                                           // rotating laser: the whole swept wedge flashes, arrow shows the turn direction
        a0 = h.a; a1 = h.a + h.w * h.dur / 1000;
        cx.globalAlpha = fa * ((lk ? .16 : .05) + .12 * pu); cx.beginPath(); cx.moveTo(x, y); cx.arc(x, y, D, Math.min(a0, a1), Math.max(a0, a1)); cx.closePath(); cx.fill();
        cx.globalAlpha = fa * (lk ? .9 : .4 + .35 * pu); cx.beginPath(); cx.moveTo(x + Math.cos(a0) * D, y + Math.sin(a0) * D); cx.lineTo(x, y); cx.lineTo(x + Math.cos(a1) * D, y + Math.sin(a1) * D); cx.stroke();
        cx.setLineDash([]); cx.globalAlpha = fa * .85; cx.beginPath(); cx.arc(x, y, 56, a0, a1, h.w < 0); cx.stroke();
        tri(x + Math.cos(a1) * 56, y + Math.sin(a1) * 56, a1 + (h.w > 0 ? 1.5708 : -1.5708), 11);
      }
      if (h.k !== 'proj') { cx.setLineDash([]); cx.globalAlpha = fa * .95; warnIcon(x, y, 15 + 3 * pu); }
    } else {
      /* ACTIVE: solid red with a white core so it never blends into the notes */
      t = (ms - h.fire) / 1000;
      if (h.k === 'proj') {
        r = projR(); d = h.sp * U * t; f = Math.min(1, t * 14); cx.fillStyle = DANGER;
        for (i = 0; i < h.d.length; i++) {
          a = h.d[i]; c = Math.cos(a); s = Math.sin(a); qx = x + c * d; qy = y + s * d;
          if (qx < -60 || qy < -60 || qx > W + 60 || qy > H + 60) continue;
          cx.globalAlpha = .3 * f; cx.beginPath(); cx.moveTo(qx - s * r * .8, qy + c * r * .8); cx.lineTo(qx - c * r * 8, qy - s * r * 8); cx.lineTo(qx + s * r * .8, qy - c * r * .8); cx.closePath(); cx.fill();   // tail
          cx.globalAlpha = f; kite(qx, qy, a, r); cx.fillStyle = '#fff'; dot(qx, qy, r * .3); cx.fillStyle = DANGER;
        }
      } else {
        f = ms > h.act ? Math.max(0, 1 - (ms - h.act) / 220) : 1;
        th = T * (t < .07 ? 1.5 - t * 7.14 : 1) * f; cx.fillStyle = DANGER;
        if (h.k === 'rot') {
          a0 = h.a; a1 = h.a + h.w * h.dur / 1000;
          cx.globalAlpha = .07 * f; cx.beginPath(); cx.moveTo(x, y); cx.arc(x, y, D, Math.min(a0, a1), Math.max(a0, a1)); cx.closePath(); cx.fill();   // faint wedge stays visible
        }
        cx.translate(x, y); cx.rotate(h.k === 'rot' ? h.a + h.w * Math.min(t, h.dur / 1000) : h.a);
        i = h.k === 'rot' ? 0 : -D;
        cx.globalAlpha = .95 * f; cx.fillRect(i, -th / 2, D - i, th);
        cx.globalAlpha = f; cx.fillStyle = '#fff'; cx.fillRect(i, -th * .14, D - i, th * .28);
        if (h.k === 'rot') { cx.fillStyle = DANGER; dot(0, 0, th * .8); cx.fillStyle = '#fff'; dot(0, 0, th * .3); }
      }
    }
    cx.restore();
  }

  function draw(ms, a) {
    var s = V.skin(), x = pl.px + (pl.x - pl.px) * a, y = pl.py + (pl.y - pl.py) * a, i, beat = 60000 / st.song.bpm, now = performance.now(), bl;
    cx.globalAlpha = 1; cx.fillStyle = '#141416'; cx.fillRect(0, 0, W, H);
    cx.fillStyle = s.ring;
    if (ms >= 0) {
      var ph = (ms % beat) / beat, bi = Math.floor(ms / beat), m = Math.min(W, H);
      cx.globalAlpha = Math.pow(1 - ph, 2) * .1; cx.beginPath(); cx.arc(W / 2, H / 2, m * (.1 + .42 * ph), 0, 6.2832); cx.fill();
      for (i = 0; i < 4; i++) { cx.globalAlpha = i === bi % 4 ? .9 : .18; cx.fillRect(W / 2 - 60 + i * 32, H - 36, 24, 8); }
    }
    cx.globalAlpha = 1; st.hact.forEach(function (h) { drawHaz(h, ms); });                 // hazards sit under the notes so notes stay readable
    cx.globalAlpha = 1; st.active.forEach(function (n) { drawNote(n, ms, s); });
    cx.fillStyle = '#fff';
    for (i = rip.length - 1; i >= 0; i--) {
      var r = rip[i], q = (now - r.t) / 300; if (q >= 1) { rip.splice(i, 1); continue; }
      cx.globalAlpha = (1 - q) * .5; cx.beginPath(); cx.arc(r.x, r.y, CFG.radius + q * 40, 0, 6.2832); cx.arc(r.x, r.y, CFG.radius + q * 40 - 4, 0, 6.2832, true); cx.fill();
    }
    cx.globalAlpha = .55; cx.beginPath(); cx.arc(ptr.x, ptr.y, 4, 0, 6.2832); cx.fill();
    keep(pl.ghosts, function (g) { return now - g.t < 280; });
    var gp = null; cx.strokeStyle = '#fff'; cx.lineCap = 'round';                              // dash streak: a fading ribbon joins the afterimages so a fast dash stays readable
    pl.ghosts.forEach(function (g) { var gl = 1 - (now - g.t) / 280; if (gp) { cx.globalAlpha = gl * .4; cx.lineWidth = CFG.radius * 2 * gl; cx.beginPath(); cx.moveTo(gp.x, gp.y); cx.lineTo(g.x, g.y); cx.stroke(); } gp = g; });
    if (gp) { cx.globalAlpha = .3; cx.lineWidth = CFG.radius * 1.4; cx.beginPath(); cx.moveTo(gp.x, gp.y); cx.lineTo(x, y); cx.stroke(); }
    cx.lineCap = 'butt';
    trail.push([x, y]); if (trail.length > 16) trail.shift();
    for (i = 0; i < trail.length; i++) { cx.globalAlpha = i / trail.length * .35; cx.beginPath(); cx.arc(trail[i][0], trail[i][1], CFG.radius * (i / trail.length), 0, 6.2832); cx.fill(); }
    bl = ms < st.inv && ((now / 90) | 0) % 2 ? .35 : 1;                                       // core blinks while invulnerable after a hazard hit
    cx.globalAlpha = .22 * bl; cx.beginPath(); cx.arc(x, y, CFG.radius + 7, 0, 6.2832); cx.fill();
    cx.globalAlpha = bl; cx.beginPath(); cx.arc(x, y, CFG.radius, 0, 6.2832); cx.fill();
    if (pl.dc > 0) { cx.strokeStyle = '#fff'; cx.lineWidth = 3; cx.globalAlpha = .55; cx.beginPath(); cx.arc(x, y, CFG.radius + 14, -1.5708, -1.5708 + 6.2832 * (1 - pl.dc / CFG.dashCool)); cx.stroke(); cx.globalAlpha = 1; }
    /* judgment indicators */
    cx.textAlign = 'center';
    for (i = pops.length - 1; i >= 0; i--) {
      var pp = pops[i], pq = (now - pp.t) / 700; if (pq >= 1) { pops.splice(i, 1); continue; }
      cx.globalAlpha = 1 - pq * pq; cx.fillStyle = col(pp.j.c); cx.font = '800 17px Unbounded,sans-serif';
      cx.fillText(pp.j.n, pp.x, pp.y - noteR() - 14 - pq * 24);
      if (pp.j !== MISS && pp.j !== JD[0]) { cx.font = '600 12px "DM Sans",sans-serif'; cx.fillText((pp.d > 0 ? '+' : '') + Math.round(pp.d) + ' ms', pp.x, pp.y - noteR() + 4 - pq * 24); }
    }
    /* hazard hit feedback: red flash + border */
    var hq = (now - st.hitAt) / 450;
    if (hq < 1) { cx.globalAlpha = (1 - hq) * .2; cx.fillStyle = DANGER; cx.fillRect(0, 0, W, H); cx.globalAlpha = 1 - hq; cx.strokeStyle = DANGER; cx.lineWidth = 10; cx.strokeRect(5, 5, W - 10, H - 10); }
    cx.globalAlpha = 1;
    /* low HP warning */
    if (st.hp < 25 && st.state !== 'done') { cx.globalAlpha = .09 + .06 * Math.sin(now / 150); cx.strokeStyle = DANGER; cx.lineWidth = 14; cx.strokeRect(7, 7, W - 14, H - 14); cx.globalAlpha = 1; }
    /* instability (Phase 6): warnings + distortion. CRT and greyscale belong to the lockout only (see game.css) */
    var iv = st.lk ? 100 - (100 - CFG.lockReset) * Math.min(1, (ms - st.lk.a) / CFG.lockMs) : st.ins, ig = st.lk ? 3 : stageOf(iv);
    if (ig === 1) { cx.globalAlpha = .05 + .04 * Math.sin(now / 260); cx.strokeStyle = WARNC; cx.lineWidth = 4; cx.strokeRect(2, 2, W - 4, H - 4); }
    else if (ig === 2) { cx.globalAlpha = .12 + .1 * Math.sin(now / 110); cx.strokeStyle = '#ff8a2b'; cx.lineWidth = 8; cx.strokeRect(4, 4, W - 8, H - 8); }
    if (st.lk) { cx.globalAlpha = .07; cx.fillStyle = '#fff'; cx.fillRect(0, (now / 5) % (H + 140) - 140, W, 110); cx.globalAlpha = .7; cx.strokeStyle = '#fff'; cx.lineWidth = 2; cx.setLineDash([5, 6]); cx.beginPath(); cx.arc(x, y, CFG.radius + 12, now / 400, now / 400 + 6.2832); cx.stroke(); cx.setLineDash([]); }
    cx.globalAlpha = 1;
    if (st.state !== 'done') glitch(st.lk ? .95 : ig === 2 ? .3 + (iv - 50) / 50 * .45 : ig === 1 ? .12 : 0, now);
    /* hud */
    setTxt('#gtime', fmt(ms) + ' / ' + fmt(st.len));
    $('#gprog i').style.width = Math.max(0, Math.min(100, ms / st.len * 100)).toFixed(2) + '%';
    setTxt('#gscore', st.score.toLocaleString()); setTxt('#gacc', accPct().toFixed(2) + '%'); setTxt('#gcombo', st.combo > 1 ? st.combo + 'x' : ''); setTxt('#ghaz', 'Hazard hits ' + st.haz);
    var dh = Math.min(.1, (now - (st.hpT || now)) / 1000), lw = st.hp < 25; st.hpT = now;
    if (st.hpLag < st.hp) st.hpLag = st.hp; else if (now - st.hpHit > 380) st.hpLag = Math.max(st.hp, st.hpLag - 45 * dh);   // red chunk shows what you just lost, then catches up
    setTxt('#ghpt', 'HP ' + Math.ceil(st.hp) + '%'); setW('#ghp .bar i', st.hp); setW('#ghp .bar u', st.hpLag);
    if (txt.low !== lw) { txt.low = lw; $('#ghp').classList.toggle('low', lw); }
    setTxt('#gist', st.lk ? 'DESTABILIZED' : ['STABLE', 'UNSTABLE', 'CRITICAL'][ig]); setTxt('#gisp', Math.floor(iv) + '%'); setW('#gins .bar i', iv);
    if (txt.ig !== ig) { txt.ig = ig; $('#gins').className = 's' + ig; }
    if (st.lk) setTxt('#gsysc', Math.max(0, (st.lk.b - ms) / 1000).toFixed(1) + 's');
    var cn = $('#gcount');
    if (ms < 0) { cn.style.opacity = 1 - ((-ms) % 1000) / 1000; setTxt('#gcount', String(Math.ceil(-ms / 1000))); }
    else if (ms < 600) { cn.style.opacity = 1 - ms / 600; setTxt('#gcount', 'GO'); } else cn.style.opacity = 0;
    setTxt('#gdbg', fps + ' fps (worst frame ' + fws + ' ms) · sim 120 Hz · speed ' + Math.round(Math.hypot(pl.vx, pl.vy)) + ' px/s · hazards ' + st.hact.length + ' · instability ' + Math.round(st.ins));
  }

  /* ---- release polish (Phase 8): step-by-step reveals, results screen, first-time tutorial ---- */
  var rvT = [], DNAME = ['Easy', 'Normal', 'Hard'], TIPS = [
    ['Move', 'your core follows the mouse with momentum.'], ['Click', 'a note while your core is on it. A white note is a guaranteed PERFECT.'],
    ['Hover notes', '(blue, dashed) need no click. Just be on them when the ring closes.'], ['Right-click', 'dashes toward your cursor.'],
    ['Hazards', 'yellow means warning, red means it fires. Do not touch them.'], ['Survive', 'HP drains when you miss or stall. Frantic clicking or shaking fills the instability meter, and at 100% your controls lock for 7 seconds and it costs you HP.']];
  function tipHtml(rv) { return TIPS.map(function (t) { return '<li' + (rv ? ' class="rv"' : '') + '><b>' + t[0] + '</b> ' + t[1] + '</li>'; }).join(''); }
  $('#gtips').innerHTML = tipHtml(false); $('#ttips').innerHTML = tipHtml(true);
  function rvClear() { rvT.forEach(clearTimeout); rvT = []; }
  /* shows the items one after another (buttons slower than text), and each stays unclickable until it has appeared */
  function reveal(list, t0, onEnd) {
    rvClear(); var t = t0;
    list = list.filter(function (e) { return e.style.display !== 'none'; });
    list.forEach(function (e) { e.classList.remove('show'); t += e.tagName === 'BUTTON' ? 420 : e.classList.contains('jr') ? 150 : 120; rvT.push(setTimeout(function () { e.classList.add('show'); }, Math.max(30, t))); });
    if (onEnd) rvT.push(setTimeout(onEnd, t + 60));
  }
  function seenTut() { try { return !!localStorage.getItem('vel-tut'); } catch (e) { return false; } }
  function countUp(el, to, ms) { var t0 = performance.now(); (function f() { var q = Math.min(1, (performance.now() - t0) / ms); el.textContent = Math.round(to * (1 - Math.pow(1 - q, 3))).toLocaleString(); if (q < 1) rvT.push(setTimeout(f, 33)); })(); }
  function rankOf(failed) { var a = accPct(); return failed ? 'F' : a >= 95 ? 'S' : a >= 88 ? 'A' : a >= 78 ? 'B' : a >= 65 ? 'C' : 'D'; }
  function showResults(title, lead, ms, failed) {
    var c = st.cnt, r = rankOf(failed), tot = Math.max(1, st.judged + (st.vd || 0)), isNew = !failed && (!st.prevBest || st.score > st.prevBest.s), el = $('#gresult'),
      rows = [['PERFECT', c.PERFECT, 'j1'], ['STABLE', c.STABLE, 'j2'], ['CLOSE', c.CLOSE, 'j3'], ['OFFBEAT', c.OFFBEAT, '#ff6b6b'], ['MISS', c.MISS, '#8a8a96']];
    st.rsReady = false; st.rank = r;
    $('#rrank').textContent = r; $('#rrank').className = 'rs-rank r' + r; $('#rtitle').textContent = title; $('#rsub').textContent = lead + ' · ' + st.song.t + ' · ' + DNAME[st.diff];
    $('#rscore').textContent = '0'; $('#racc').textContent = accPct().toFixed(2) + '%'; $('#rcombo').textContent = st.max + 'x';
    $('#rjudge').innerHTML = rows.map(function (x) { return '<div class="jr rv"><span style="background:' + col(x[2]) + '"></span><b>' + x[0] + '</b><div class="tk"><i style="--w:' + (x[1] / tot * 100).toFixed(1) + '%;background:' + col(x[2]) + '"></i></div><em>' + x[1] + '</em></div>'; }).join('');
    $('#rmore').innerHTML = [['Hits', st.judged - c.MISS], ['Misses', c.MISS], ['Hazard hits', st.haz], ['Lockouts', st.lockN], ['Survived', fmt(ms) + ' / ' + fmt(st.len)]].map(function (x) { return '<div class="rv"><small>' + x[0] + '</small><b>' + x[1] + '</b></div>'; }).join('');
    $('#rnew').style.display = isNew ? '' : 'none';
    el.classList.remove('off'); scr.classList.add('paused');
    reveal([].slice.call(el.querySelectorAll('.rv')), 0, function () { if (st) st.rsReady = true; });
    rvT.push(setTimeout(function () { countUp($('#rscore'), st.score, 900); }, 380));
  }
  function showTut(cb) {
    $('#gtut').classList.remove('off'); scr.classList.add('paused'); st = null; $('#gtgo').onclick = function () { try { localStorage.setItem('vel-tut', '1'); } catch (e) {} rvClear(); $('#gtut').classList.add('off'); scr.classList.remove('paused'); cb(); };
    reveal([].slice.call($('#gtut').querySelectorAll('.rv')), 0);
  }

  /* ---- flow ---- */
  function start(song, diff) {
    var au = V.audio(); if (!au.ctx) { V.toast('Tap to start first'); return; }
    var go = function () {
      var p = song.len.split(':'), len = (+p[0] * 60 + +p[1]) * 1000, chart;
      V.go('game'); size(); var bd = built(song, diff, len); chart = bd.c;
      st = { song: song, diff: diff, state: 'count', startAt: V.playSong(song, CFG.lead), len: len, chart: chart, i: 0, active: [], hz: bd.h, hi: 0, hact: [], haz: 0, inv: -1, hitAt: -1e9, pms: null, beepAt: 0, hp: 100, hpLag: 100, hpHit: -1e9, hpMs: null, hpT: 0, d0: chart.length ? chart[0].hit : 0, d1: chart.length ? chart[chart.length - 1].hit + WIN : 0,
        ins: 0, insAt: -1e9, heat: 0, lk: null, lastLk: null, lockN: 0, istage: 0, ibeep: 0, click: -1e9, ck: [], lx: W / 2, ly: H / 2, dx: null, dy: null, dtm: 0, rev: 0,
        score: 0, combo: 0, max: 0, accSum: 0, judged: 0, cnt: { PERFECT: 0, STABLE: 0, CLOSE: 0, OFFBEAT: 0, MISS: 0 } };
      pl.x = pl.px = pl.cx = ptr.x = W / 2; pl.y = pl.py = pl.cy = ptr.y = H / 2; pl.vx = pl.vy = 0; pl.dash = null; pl.dc = 0; pl.ghosts = []; trail = []; rip = []; pops = []; acc = 0; txt = {};
      scr.classList.remove('paused', 'lock'); rvClear(); $('#gpause').classList.add('off'); $('#gresult').classList.add('off'); $('#gtut').classList.add('off');
      $('#gtitle').innerHTML = song.t + '<small>' + ['Easy', 'Normal', 'Hard'][diff] + ' · ' + song.bpm + ' BPM</small>';
      last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
    };
    if (!seenTut()) { V.go('game'); showTut(function () { au.ctx.resume().then(go, go); }); } else au.ctx.resume().then(go, go);
  }
  function overlay(title, desc, canResume) {
    $('#gpt').textContent = title; $('#gpd').textContent = desc; $('#gres').style.display = canResume ? '' : 'none';
    $('#gpd').style.display = desc ? '' : 'none'; $('#gpause').classList.remove('off'); scr.classList.add('paused'); reveal([].slice.call($('#gpause').querySelectorAll('.rv')), -300);
  }
  function pause() {
    if (!st || st.state === 'paused' || st.state === 'done') return;
    st.prev = st.state; st.state = 'paused'; V.audio().ctx.suspend(); overlay('Paused', '', true);
  }
  function resume() {
    if (!st || st.state !== 'paused') return;
    V.audio().ctx.resume().then(function () { st.state = st.prev; last = performance.now(); st.dx = null; st.lx = ptr.x; st.ly = ptr.y; rvClear(); $('#gpause').classList.add('off'); scr.classList.remove('paused'); });
  }
  function report(title, lead, ms, failed) { showResults(title, lead, ms, failed); }
  function finish() {
    st.state = 'done'; scr.classList.remove('lock'); V.audio().ctx.suspend();
    st.prevBest = V.getBest(st.song.t + st.diff); V.setBest(st.song.t + st.diff, { s: st.score, a: +accPct().toFixed(2), r: rankOf(false) }, st.score);
    if (V.submit) V.submit(st.song, st.diff, { s: st.score, a: +accPct().toFixed(2), c: st.max, r: rankOf(false) });   // online leaderboard (no-op offline)
    report('Song complete', 'HP left ' + Math.ceil(st.hp) + '%', st.len, false);
  }
  function fail(ms) {
    st.state = 'done'; st.hp = 0; scr.classList.remove('lock'); V.audio().ctx.suspend();
    report('Game over', 'Your HP hit 0%.', ms, true);
  }
  function quit() { var c = V.audio().ctx; cancelAnimationFrame(raf); st = null; rvClear(); $('#gresult').classList.add('off'); $('#gpause').classList.add('off'); $('#gtut').classList.add('off'); scr.classList.remove('lock', 'paused'); c.resume().then(function () { V.refresh(); V.go('songs'); }); }
  $('#gres').addEventListener('click', resume);
  $('#grst').addEventListener('click', function () { if (st) start(st.song, st.diff); });
  $('#gquit').addEventListener('click', quit);
  $('#rretry').addEventListener('click', function () { if (st && st.rsReady) start(st.song, st.diff); });
  $('#rsongs').addEventListener('click', function () { if (st && st.rsReady) quit(); });
  $('#gtback').addEventListener('click', function () { rvClear(); $('#gtut').classList.add('off'); scr.classList.remove('paused'); V.go('songs'); });
  var mv = function (e) { ptr.x = e.clientX; ptr.y = e.clientY; };
  scr.addEventListener('pointermove', mv);
  scr.addEventListener('pointerrawupdate', mv);   // lower-latency pointer samples where supported
  scr.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  scr.addEventListener('pointerdown', function (e) {
    if (!st || st.state === 'paused' || st.state === 'done' || e.target.closest('.gov')) return;
    ptr.x = e.clientX; ptr.y = e.clientY;
    if (e.button === 2) { dash(); return; }
    if (e.button !== 0) return;
    var dl = performance.now() - e.timeStamp; if (!(dl >= 0 && dl < 100)) dl = 0;   // how long the click waited before we handled it
    if (st.lk) return;   // input is disabled during a system lockout
    rip.push({ x: pl.x, y: pl.y, t: performance.now() }); clicked(performance.now(), tryHit(dl) || onHoverNote(dl));
  });
  addEventListener('keydown', function (e) {
    if (document.body.dataset.s !== 'game') return;
    if (!st) { if (e.key === 'Escape' && !$('#gtut').classList.contains('off')) $('#gtback').click(); return; }
    if (e.key === 'Escape') { if (st.state === 'paused') resume(); else if (st.state === 'done') { if (st.rsReady) quit(); } else pause(); }
  });
  document.addEventListener('visibilitychange', function () { if (document.hidden) pause(); });
  /* chart summary for the song select: the notes and hazards of the REAL generated chart, bucketed across the song (same cache the game plays from) */
  function preview(song, diff, nb) {
    var p = song.len.split(':'), len = (+p[0] * 60 + +p[1]) * 1000, o = { len: len, c: [], v: [], z: [], nc: 0, nv: 0, nz: 0 }, bd, i, b;
    if (!W) size();
    bd = built(song, diff, len);
    for (i = 0; i < nb; i++) { o.c.push(0); o.v.push(0); o.z.push(0); }
    bd.c.forEach(function (n) { b = Math.max(0, Math.min(nb - 1, Math.floor(n.hit / len * nb))); if (n.hover) { o.v[b]++; o.nv++; } else { o.c[b]++; o.nc++; } });
    bd.h.forEach(function (h) { b = Math.max(0, Math.min(nb - 1, Math.floor(h.fire / len * nb))); o.z[b]++; o.nz++; });
    return o;
  }
  window.VelocityGame = { preview: preview, start: start, config: CFG, state: function () { return st; }, player: function () { return pl; },
    test: { makeChart: makeChart, makeHazards: makeHazards, clear: clear, danger: danger, pos: pos, noteR: noteR, size: size, JD: JD, WIN: WIN } };   // read-only hooks for tools/sim.js
})();
