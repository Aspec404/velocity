/* VELOCITY chart format v1 (phase E2): validate, compile, scene (group IDs + triggers), fromGame.
   Works in the browser (window.VelChart) and in node (require). See VELOCITY-CHART-FORMAT.md.
   Coordinates are 0..1 of the playfield, angles are DEGREES clockwise from the right edge, speeds are fractions of
   min(width, height) per second, times are song milliseconds. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.VelChart = factory();
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';
  var LIM = { objects: 2000, triggers: 1000, groups: 8, errors: 40, warnings: 20, time: 3600000 };
  var APPROACH = [1600, 1300, 1050];   // note approach time per difficulty (same as game.js CFG.approach)
  var WARN = [1500, 1250, 1000];       // default hazard warning time per difficulty (same as CFG.warn)
  var TYPES = { click: 1, hover: 1, hold: 1, shot: 1, laser: 1, sweep: 1 };
  var PLANNED = { rotate: 1, opacity: 1, color: 1, toggle: 1, pulse: 1, spawn: 1, follow: 1, collision: 1 };
  var RAD = Math.PI / 180, DEG = 180 / Math.PI;
  var EASE = {
    linear: function (p) { return p; },
    inSine: function (p) { return 1 - Math.cos(p * Math.PI / 2); },
    outSine: function (p) { return Math.sin(p * Math.PI / 2); },
    inOutSine: function (p) { return -(Math.cos(Math.PI * p) - 1) / 2; },
    inQuad: function (p) { return p * p; },
    outQuad: function (p) { return 1 - (1 - p) * (1 - p); },
    inOutQuad: function (p) { return p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; },
    inCubic: function (p) { return p * p * p; },
    outCubic: function (p) { return 1 - Math.pow(1 - p, 3); },
    inOutCubic: function (p) { return p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; }
  };
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function num(v) { return typeof v === 'number' && isFinite(v); }
  function int(v) { return num(v) && Math.floor(v) === v; }
  function within(v, a, b) { return num(v) && v >= a && v <= b; }

  /* ---------- validate ---------- */
  function validate(d) {
    var errors = [], warnings = [], more = 0, groups = {}, ids = {}, hold = false;
    function err(m) { if (errors.length < LIM.errors) errors.push(m); else more++; }
    function warn(m) { if (warnings.length < LIM.warnings) warnings.push(m); }
    function done() { var ok = errors.length === 0; if (more) errors.push('...and ' + more + ' more problems'); return { ok: ok, errors: errors, warnings: warnings }; }
    if (!d || typeof d !== 'object' || Array.isArray(d)) { err('the chart must be an object'); return done(); }
    if (d.v !== 1) err('unsupported chart version (expected "v": 1)');
    if (!within(d.bpm, 30, 400)) err('bpm must be a number from 30 to 400');
    if (d.offset !== undefined && !within(d.offset, -10000, 10000)) err('offset must be a number of ms from -10000 to 10000');
    if (!Array.isArray(d.objects)) err('objects must be a list');
    else if (d.objects.length > LIM.objects) err('too many objects (' + d.objects.length + ', the limit is ' + LIM.objects + ')');
    else d.objects.forEach(function (o, i) {
      var L = 'object ' + (i + 1);
      function bad(m) { err(L + ': ' + m); }
      function unit(v, k) { if (!within(v, 0, 1)) bad(k + ' must be a number from 0 to 1'); }
      function wide(v, k) { if (!within(v, -.5, 1.5)) bad(k + ' must be a number from -0.5 to 1.5'); }
      if (!o || typeof o !== 'object' || Array.isArray(o)) { bad('must be an object'); return; }
      if (!has(TYPES, o.type)) { bad('unknown type "' + String(o.type).slice(0, 20) + '"'); return; }
      if (o.id !== undefined) { if (!int(o.id) || o.id < 1) bad('id must be a whole number, 1 or more'); else if (ids[o.id]) bad('id ' + o.id + ' is used twice'); else ids[o.id] = 1; }
      if (!int(o.t) || o.t < 0 || o.t > LIM.time) bad('t must be a whole number of ms, 0 or more');
      if (o.warn !== undefined && !within(o.warn, 200, 3000)) bad('warn must be 200 to 3000 ms');
      if (o.g !== undefined) {
        if (!Array.isArray(o.g) || o.g.length > LIM.groups) bad('g must be a list of at most ' + LIM.groups + ' group IDs');
        else o.g.forEach(function (g) { if (!int(g) || g < 1 || g > 9999) bad('group IDs are whole numbers from 1 to 9999'); else groups[g] = 1; });
      }
      var t = o.type;
      if (t === 'click' || t === 'hover') {
        unit(o.x, 'x'); unit(o.y, 'y');
        if (o.m !== undefined) {
          var m = o.m;
          if (!m || typeof m !== 'object' || Array.isArray(m)) bad('m must be an object');
          else if (m.t === 'line') { if (!within(m.vx, -2, 2) || !within(m.vy, -2, 2)) bad('line motion needs vx and vy (-2 to 2)'); }
          else if (m.t === 'drift') { if (!within(m.vx, -2, 2) || !within(m.vy, -2, 2) || !within(m.f, 0, 20) || !within(m.A, 0, .5)) bad('drift motion needs vx, vy, f (0 to 20) and A (0 to 0.5)'); }
          else if (m.t === 'orbit') { if (!within(m.rx, 0, 1) || !within(m.ry, 0, 1) || !within(m.w, -30, 30) || !within(m.ph, -100, 100)) bad('orbit motion needs rx, ry (0 to 1), w and ph'); }
          else bad('unknown motion type');
        }
      } else if (t === 'hold') {
        hold = true;
        if (o.mode !== 'click' && o.mode !== 'hover') bad('hold mode must be "click" or "hover"');
        if (!int(o.d) || o.d < 100 || o.d > 60000) bad('hold d must be 100 to 60000 ms');
        if (o.x !== undefined) unit(o.x, 'x'); if (o.y !== undefined) unit(o.y, 'y');
        if (!Array.isArray(o.path) || o.path.length < 2 || o.path.length > 64) bad('hold path needs 2 to 64 points');
        else o.path.forEach(function (p) { if (!Array.isArray(p) || p.length !== 2 || !within(p[0], 0, 1) || !within(p[1], 0, 1)) bad('every path point must be [x, y] from 0 to 1'); });
      } else {
        wide(o.x, 'x'); wide(o.y, 'y');
        if (!within(o.angle, -720, 720)) bad('angle must be a number of degrees');
        if (t === 'shot') {
          if (!within(o.speed, .001, 3) || o.speed <= 0) bad('speed must be above 0 (up to 3)');
          if (o.aim !== undefined && typeof o.aim !== 'boolean') bad('aim must be true or false');
          if (o.ring !== undefined && (!int(o.ring) || o.ring < 2 || o.ring > 24)) bad('ring must be a whole number from 2 to 24');
        } else {
          if (!int(o.d) || o.d < 50 || o.d > 30000) bad('d must be 50 to 30000 ms');
          if (t === 'sweep' && !within(o.spin, -720, 720)) bad('spin must be -720 to 720 degrees per second');
        }
      }
    });
    if (hold) warn('hold notes are saved but not playable yet (they arrive in phase E4)');
    if (d.triggers !== undefined) {
      if (!Array.isArray(d.triggers)) err('triggers must be a list');
      else if (d.triggers.length > LIM.triggers) err('too many triggers (' + d.triggers.length + ', the limit is ' + LIM.triggers + ')');
      else d.triggers.forEach(function (r, i) {
        var L = 'trigger ' + (i + 1);
        function bad(m) { err(L + ': ' + m); }
        if (!r || typeof r !== 'object' || Array.isArray(r)) { bad('must be an object'); return; }
        if (has(PLANNED, r.type)) { bad('type "' + r.type + '" is planned but not available yet'); return; }
        if (r.type !== 'move') { bad('unknown type "' + String(r.type).slice(0, 20) + '"'); return; }
        if (!int(r.t) || r.t < 0 || r.t > LIM.time) bad('t must be a whole number of ms, 0 or more');
        if (!int(r.d) || r.d < 0 || r.d > 600000) bad('d must be a whole number of ms, 0 or more');
        if (r.ease !== undefined && !has(EASE, r.ease)) bad('unknown easing "' + String(r.ease).slice(0, 20) + '"');
        if (!int(r.target) || r.target < 1 || r.target > 9999) bad('target must be a group ID from 1 to 9999');
        else if (!groups[r.target]) warn(L + ' aims at group ' + r.target + ', which no object is in');
        if (r.dx !== undefined && !within(r.dx, -2, 2)) bad('dx must be -2 to 2');
        if (r.dy !== undefined && !within(r.dy, -2, 2)) bad('dy must be -2 to 2');
      });
    }
    return done();
  }

  function noteCount(d) {   // click + hover + hold (the SQL trigger in schema-v4 counts the same)
    var a = d && Array.isArray(d.objects) ? d.objects : [], n = 0, i, t;
    for (i = 0; i < a.length; i++) { t = a[i] && a[i].type; if (t === 'click' || t === 'hover' || t === 'hold') n++; }
    return n;
  }

  /* ---------- scene: the ONE place that answers "where is it at time t" ---------- */
  function makeScene(trigs, items) {
    var by = {};
    trigs.forEach(function (r) { (by[r.target] = by[r.target] || []).push({ t: r.t, d: r.d, e: EASE[r.ease || 'linear'], dx: r.dx || 0, dy: r.dy || 0 }); });
    var moved = items.filter(function (o) { return o.g.some(function (g) { return by[g]; }); });
    function shift(o, t) {   // [dx, dy] in 0..1 playfield units
      var x = 0, y = 0, g = o && o.g, i, j, L, k, p, e;
      if (!g || !g.length) return [0, 0];
      for (i = 0; i < g.length; i++) {
        L = by[g[i]]; if (!L) continue;
        for (j = 0; j < L.length; j++) { k = L[j]; if (t < k.t) continue; p = k.d > 0 ? Math.min(1, (t - k.t) / k.d) : 1; e = k.e(p); x += k.dx * e; y += k.dy * e; }
      }
      return [x, y];
    }
    function stateAt(t) { var s = {}; moved.forEach(function (o) { s[o.id] = shift(o, t); }); return s; }
    return { moving: moved.length, triggers: trigs.length, shift: shift, stateAt: stateAt };
  }

  /* ---------- compile: JSON -> the shapes game.js plays ---------- */
  function compile(d, opt) {
    var v = validate(d); if (!v.ok) return { ok: false, errors: v.errors, warnings: v.warnings };
    opt = opt || {};
    var W = opt.W > 0 ? opt.W : 1920, H = opt.H > 0 ? opt.H : 1080, diff = int(opt.diff) && opt.diff >= 0 && opt.diff <= 2 ? opt.diff : 1;
    var U = Math.min(W, H), D = Math.hypot(W, H), app = APPROACH[diff], wdef = WARN[diff], notes = [], hz = [], maxId = 0;
    d.objects.forEach(function (o) { if (o.id > maxId) maxId = o.id; });
    d.objects.forEach(function (o) {
      var id = o.id !== undefined ? o.id : ++maxId, g = (o.g || []).filter(function (x, i, a) { return a.indexOf(x) === i; }), w = o.warn !== undefined ? o.warn : wdef, t = o.type, n, h, m, i;
      if (t === 'click' || t === 'hover') {
        n = { id: id, g: g, k: 'pulse', hit: o.t, spawn: o.t - app, hx: o.x, hy: o.y, hover: t === 'hover' }; m = o.m;
        if (m && m.t === 'orbit') { n.k = 'orbit'; n.rx = m.rx; n.ry = m.ry; n.w = m.w; n.ph = m.ph; }
        else if (m && m.t === 'drift') { n.k = 'drifter'; n.vx = m.vx; n.vy = m.vy; n.f = m.f; n.A = m.A; }
        else { n.vx = m ? m.vx : 0; n.vy = m ? m.vy : 0; }
        notes.push(n);
      } else if (t === 'shot') {
        h = { id: id, g: g, k: 'proj', x: o.x, y: o.y, sp: o.speed, fire: o.t, t0: o.t - w };
        if (o.ring) { h.ring = 1; h.d = []; for (i = 0; i < o.ring; i++) h.d.push(o.angle * RAD + i * 2 * Math.PI / o.ring); }
        else { h.d = [o.angle * RAD]; if (o.aim) h.aim = 1; }
        h.act = o.t + D / (o.speed * U) * 1000; h.end = h.act; hz.push(h);
      } else if (t === 'laser' || t === 'sweep') {
        h = { id: id, g: g, k: t === 'laser' ? 'beam' : 'rot', x: o.x, y: o.y, a: o.angle * RAD, dur: o.d, fire: o.t, t0: o.t - w };
        if (t === 'sweep') h.w = o.spin * RAD;
        h.act = o.t + o.d; h.end = h.act + 220; hz.push(h);
      }   // hold: validated and saved, skipped until phase E4
    });
    notes.sort(function (a, b) { return a.hit - b.hit || a.id - b.id; });
    hz.sort(function (a, b) { return a.t0 - b.t0 || a.fire - b.fire || a.id - b.id; });
    return { ok: true, errors: [], warnings: v.warnings, notes: notes, hz: hz, scene: makeScene(d.triggers || [], notes.concat(hz)),
      meta: { bpm: d.bpm, offset: d.offset || 0, noteCount: noteCount(d), hazardCount: hz.length, objectCount: d.objects.length, triggerCount: (d.triggers || []).length } };
  }

  /* ---------- fromGame: a generated test chart -> JSON v1 ---------- */
  function fromGame(notes, hz, opt) {
    opt = opt || {};
    function r5(v) { return Math.round(v * 1e5) / 1e5; }
    function r4(v) { return Math.round(v * 1e4) / 1e4; }
    var out = [];
    (notes || []).forEach(function (n) {
      var o = { type: n.hover ? 'hover' : 'click', t: Math.round(n.hit), x: r5(n.hx), y: r5(n.hy) };
      if (n.k === 'orbit') o.m = { t: 'orbit', rx: r5(n.rx), ry: r5(n.ry), w: r5(n.w), ph: r5(n.ph) };
      else if (n.k === 'drifter') o.m = { t: 'drift', vx: r5(n.vx), vy: r5(n.vy), f: r5(n.f), A: r5(n.A) };
      else if (n.vx || n.vy) o.m = { t: 'line', vx: r5(n.vx || 0), vy: r5(n.vy || 0) };
      out.push(o);
    });
    (hz || []).forEach(function (h) {
      var o = { t: Math.round(h.fire), x: r5(h.x), y: r5(h.y) };
      if (h.k === 'proj') { o.type = 'shot'; o.angle = r4(h.d[0] * DEG); o.speed = r5(h.sp); if (h.ring) o.ring = h.d.length; else if (h.aim) o.aim = true; }
      else if (h.k === 'beam') { o.type = 'laser'; o.angle = r4(h.a * DEG); o.d = Math.round(h.dur); }
      else { o.type = 'sweep'; o.angle = r4(h.a * DEG); o.spin = r4(h.w * DEG); o.d = Math.round(h.dur); }
      out.push(o);
    });
    out = out.map(function (o, i) { return { o: o, i: i }; }).sort(function (a, b) { return a.o.t - b.o.t || a.i - b.i; }).map(function (e, i) { e.o.id = i + 1; return e.o; });
    return { v: 1, bpm: opt.bpm, offset: opt.offset || 0, objects: out, triggers: [] };
  }

  return { validate: validate, compile: compile, fromGame: fromGame, noteCount: noteCount, EASE: EASE, LIMITS: LIM };
});
