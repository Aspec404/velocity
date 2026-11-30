(function () {
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var root = document.documentElement.style;
  function load(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v || d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} if (window.VelCloud && VelCloud.enabled) VelCloud.scheduleSave(); }

  /* ---------- screens ---------- */
  function go(id) {
    $$('.screen').forEach(function (s) { s.classList.toggle('on', s.id === id); });
    document.body.dataset.s = id; closeDrawer();
    if (id === 'account') drawAccount(); else if (id === 'pfpage') drawPage();
    if (id === 'songs') { renderDetail(); paintList(); if (innerWidth > 820) setTimeout(centre, 90); else $('.ss').scrollTop = 0; }
  }
  $$('[data-go]').forEach(function (b) { b.addEventListener('click', function () { if (b.dataset.t) $('#soont').textContent = b.dataset.t; go(b.dataset.go); }); });
  $$('#fx button').forEach(function (b) { b.addEventListener('click', function () { sk.fx[b.dataset.v] = !sk.fx[b.dataset.v]; applySkin(); }); });
  $('#int').addEventListener('input', function (e) { sk.int = +e.target.value; applySkin(); });
  var toastT;
  function toast(t) { var e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { e.classList.remove('on'); }, 2400); }

  /* ---------- note skin (+ visualizer settings) ---------- */
  var CLIPS = {
    circle: 'circle(50%)',
    hex: 'polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%)',
    diamond: 'polygon(50% 0,100% 50%,50% 100%,0 50%)',
    squircle: 'inset(0 round 32%)'
  };
  var PRESETS = [
    { n: 'Classic', note: '#4aa8ff', ring: '#3ddc84', j1: '#3ddc84', j2: '#ffd23f', j3: '#ff8a2b' },
    { n: 'Neon', note: '#19e3ff', ring: '#ff4f9a', j1: '#19e3ff', j2: '#7b5cff', j3: '#ff4f9a' },
    { n: 'Gold', note: '#ffd23f', ring: '#ff8a2b', j1: '#ffd23f', j2: '#ff8a2b', j3: '#ff3d4f' },
    { n: 'Bubble', note: '#ff7ac8', ring: '#8be9ff', j1: '#8be9ff', j2: '#ffe66d', j3: '#ff7ac8' }
  ];
  var NCOL = ['note', 'ring', 'j1', 'j2', 'j3'];
  var NKEYS = NCOL.concat(['shape', 'size', 'ringw']);
  var DEF = { note: '#4aa8ff', ring: '#3ddc84', j1: '#3ddc84', j2: '#ffd23f', j3: '#ff8a2b', shape: 'circle', size: 120, ringw: 6, viz: 'bars', int: 100, fx: { wave: true, part: true, floor: true } };
  var saved = load('vel-skin', {}), sk = {};
  Object.keys(DEF).forEach(function (k) { sk[k] = saved[k] !== undefined ? saved[k] : DEF[k]; });
  sk.fx = Object.assign({}, DEF.fx, saved.fx || {});
  if (!CLIPS[sk.shape]) sk.shape = 'circle';
  if (String(sk.note).toLowerCase() === '#ffffff') sk.note = DEF.note;   // white is reserved for the perfect-timing signal on notes
  var cols = ['#3ddc84', '#ffd23f', '#ff8a2b']; // song select accents (fixed theme)

  function applySkin() {
    root.setProperty('--note', sk.note); root.setProperty('--ring', sk.ring);
    root.setProperty('--j1', sk.j1); root.setProperty('--j2', sk.j2); root.setProperty('--j3', sk.j3);
    root.setProperty('--clip', CLIPS[sk.shape]);
    root.setProperty('--ns', sk.size + 'px'); root.setProperty('--rt', sk.ringw + 'px');
    NCOL.forEach(function (k) { $('#' + k).value = sk[k]; });
    $('#size').value = sk.size; $('#sizev').textContent = sk.size + ' px';
    $('#ringw').value = sk.ringw; $('#ringv').textContent = sk.ringw + ' px';
    markSeg('#shape', sk.shape);
    markSeg('#vstyle', sk.viz); $$('#fx button').forEach(function (b) { b.classList.toggle('on', !!sk.fx[b.dataset.v]); }); $('#int').value = sk.int; $('#intv').textContent = sk.int + '%';
    save('vel-skin', sk);
  }
  function markSeg(sel_, v) { $$(sel_ + ' button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === v); }); }
  PRESETS.forEach(function (p) {
    var b = document.createElement('button'); b.className = 'pre'; b.title = p.n; b.setAttribute('aria-label', p.n + ' preset');
    b.innerHTML = '<i style="background:' + p.note + '"></i><i style="background:' + p.ring + '"></i><i style="background:' + p.j1 + '"></i>';
    b.addEventListener('click', function () { NCOL.forEach(function (k) { sk[k] = p[k]; }); applySkin(); });
    $('#presets').appendChild(b);
  });
  NCOL.forEach(function (k) { $('#' + k).addEventListener('input', function (e) { sk[k] = e.target.value; applySkin(); }); });
  $('#size').addEventListener('input', function (e) { sk.size = +e.target.value; applySkin(); });
  $('#ringw').addEventListener('input', function (e) { sk.ringw = +e.target.value; applySkin(); });
  [['shape', 'shape'], ['vstyle', 'viz']].forEach(function (p) {
    $$('#' + p[0] + ' button').forEach(function (b) { b.addEventListener('click', function () { sk[p[1]] = b.dataset.v; applySkin(); }); });
  });
  $('#reset').addEventListener('click', function () { NKEYS.forEach(function (k) { sk[k] = DEF[k]; }); applySkin(); toast('Note skin reset'); });

  /* ---------- songs: osu-style select (info panel on the left, scrolling card list on the right) ----------
     The four songs below are TEST charts generated by game.js. Official (dev) and community charts will come from the backend:
     a song's `src` decides its badge ('test' | 'dev' | 'custom') and fromRow()/VEL.setSongs() map rows of the Phase 9 chart_set_cards view. */
  var SONGS = [
    { t: 'First Motion', a: 'Original Artist', bpm: 120, len: '2:10', root: 130.8, wave: 'triangle', d: [1, 2, 3], src: 'test' },
    { t: 'Neon Drift', a: 'Original Artist', bpm: 140, len: '2:45', root: 146.8, wave: 'sawtooth', d: [2, 3, 4], src: 'test' },
    { t: 'Orbit Bloom', a: 'Original Artist', bpm: 100, len: '3:05', root: 110, wave: 'sine', d: [1, 3, 4], src: 'test' },
    { t: 'Hyperlane', a: 'Original Artist', bpm: 170, len: '2:30', root: 164.8, wave: 'square', d: [3, 4, 5], src: 'test' }
  ];
  var DN = ['Easy', 'Normal', 'Hard'], DCOL = ['#3ddc84', '#ffd23f', '#ff8a2b'], SCOL = ['#3ddc84', '#ffd23f', '#ff8a2b', '#4aa8ff'];
  var SRC = { test: ['TEST CHART', '#d4d4db', 'Test'], dev: ['OFFICIAL', '#3ddc84', 'Official'], custom: ['COMMUNITY', '#4aa8ff', 'Community'] };
  var FB = { approach: [1600, 1300, 1050], hpDrain: [2, 5, 8] };      // used until game.js has loaded its CFG
  var sel = 0, dif = 1, sortBy = 'def', srcBy = 'all', query = '', best = load('vel-best', {}), list = $('#list'), prevC = {}, prevT = 0;
  function esc(x) { return String(x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }   // community titles are user text, never trust them
  function acc(s, i) { return s.accent || SCOL[i % SCOL.length]; }
  function rate(s, k) { return s.stars ? +(+s.stars[k]).toFixed(1) : +(s.d[k] * .9 + (s.bpm - 90) / 80).toFixed(1); }                       // star rating shown on cards
  function starTxt(s, k) { var v = rate(s, k); return v > 0 ? v.toFixed(1) : '–'; }
  function starCol(v) { return v <= 0 ? '#6b6b75' : v < 2 ? '#4aa8ff' : v < 3 ? '#3ddc84' : v < 4 ? '#ffd23f' : v < 5 ? '#ff8a2b' : v < 6 ? '#ff4d6d' : '#b36bff'; }
  function secs(s) { var p = s.len.split(':'); return +p[0] * 60 + +p[1]; }
  function noteCount(s, k) { var beat = 60000 / s.bpm, from = beat * 8, to = secs(s) * 1000 - 3500; return to > from ? Math.ceil((to - from) / (beat * [2, 1, 1][k])) : 0; }   // mirrors the chart generator in game.js
  function slug(s) { return s.t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }                                              // score key = builtin:<slug>:<difficulty> (see the Phase 9 SQL)
  function chartKey(s, k) { return s.remote ? (s.cids && s.cids[k]) || null : 'builtin:' + slug(s) + ':' + k; }                           // what the online leaderboard is keyed by
  function bestRank(s) { var o = 'SABCD', r = '', k, b; for (k = 0; k < 3; k++) { b = best[s.t + k]; if (b && b.r && o.indexOf(b.r) >= 0 && (r === '' || o.indexOf(b.r) < o.indexOf(r))) r = b.r; } return r; }
  function hx(r, sm) { return '<span class="hx' + (sm ? ' sm' : '') + ' r' + (r || 'N') + '">' + (r || '–') + '</span>'; }
  function hash(str) { var h = 2166136261, i; for (i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return h >>> 0; }
  function rnd(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hexPts(x, y, z) { var p = [], k, a; for (k = 0; k < 6; k++) { a = k / 6 * 6.2832 - 1.5708; p.push((x + Math.cos(a) * z).toFixed(1) + ',' + (y + Math.sin(a) * z).toFixed(1)); } return p.join(' '); }
  /* generated cover art: every song gets its own composition, drawn from the game's own shapes (note + approach rings / orbiting note / burst + laser).
     Real covers (chart_sets.cover_path) can replace this later. v: 'h' banner, 't' card thumbnail, 'bg' backdrop */
  function art(s, i, v) {
    var r = rnd(hash(s.t + '|' + s.bpm)), c = acc(s, i), lay = hash(s.t) % 3, o = '<rect width="400" height="200" fill="' + c + '"/>', k, a, t, x = 172 + r() * 56, y = 82 + r() * 36, z = 30 + r() * 18, ang = r() * 180, ca, sa, px, py;
    for (k = 0; k < 26; k++) o += '<rect x="' + (k * 15.6).toFixed(1) + '" y="' + (190 - r() * 84).toFixed(1) + '" width="9" height="200" fill="#141416" opacity=".12"/>';
    if (lay === 0) {                                              // a note with approach rings
      o += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (z + 40).toFixed(1) + '" fill="none" stroke="#fff" stroke-width="4" opacity=".28"/><circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (z + 20).toFixed(1) + '" fill="none" stroke="#fff" stroke-width="5" opacity=".5"/>';
      o += '<g class="p"><circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + z.toFixed(1) + '" fill="#141416" opacity=".92"/><circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (z * .38).toFixed(1) + '" fill="' + c + '"/></g>';
    } else if (lay === 1) {                                       // a note circling on an orbit
      o += '<ellipse cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" rx="120" ry="44" transform="rotate(' + ang.toFixed(0) + ' ' + x.toFixed(1) + ' ' + y.toFixed(1) + ')" fill="none" stroke="#fff" stroke-width="4" opacity=".42"/>';
      ca = Math.cos(ang / 57.3); sa = Math.sin(ang / 57.3);
      for (k = 0; k < 3; k++) { t = r() * 6.2832; px = x + 120 * Math.cos(t) * ca - 44 * Math.sin(t) * sa; py = y + 120 * Math.cos(t) * sa + 44 * Math.sin(t) * ca; o += '<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="' + (7 + k * 4) + '" fill="#141416" opacity=".85"/>'; }
      o += '<g class="p"><circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + z.toFixed(1) + '" fill="#141416" opacity=".92"/><circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (z * .38).toFixed(1) + '" fill="#fff" opacity=".9"/></g>';
    } else {                                                      // a burst of projectiles with a laser through it
      o += '<rect x="-60" y="' + (y - 13).toFixed(1) + '" width="520" height="26" fill="#141416" opacity=".3" transform="rotate(' + (ang - 90).toFixed(0) + ' ' + x.toFixed(1) + ' ' + y.toFixed(1) + ')"/>';
      for (k = 0; k < 12; k++) { a = k / 12 * 6.2832 + ang / 57.3; o += '<line x1="' + (x + Math.cos(a) * (z + 14)).toFixed(1) + '" y1="' + (y + Math.sin(a) * (z + 14)).toFixed(1) + '" x2="' + (x + Math.cos(a) * 190).toFixed(1) + '" y2="' + (y + Math.sin(a) * 190).toFixed(1) + '" stroke="#141416" stroke-width="6" opacity=".38"/>'; }
      o += '<g class="p"><circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + z.toFixed(1) + '" fill="#141416" opacity=".92"/><circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (z * .38).toFixed(1) + '" fill="' + c + '"/></g>';
    }
    o += '<g class="p"><polygon points="' + hexPts(r() < .5 ? 40 + r() * 40 : 320 + r() * 40, 36 + r() * 128, 20 + r() * 16) + '" fill="#fff" opacity=".4"/></g>';
    return '<svg viewBox="' + (v === 't' ? '110 20 180 160' : '0 0 400 200') + '" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' + o + '</svg>';
  }
  /* sound feedback for the menu: a short blip when you move around the list (goes through the music volume) */
  function tick(f, v) {
    if (!AC || AC.state !== 'running' || !master) return;
    var t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain(); o.type = 'sine'; o.frequency.value = f; env(g, t, v || .05, .08);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + .1);
  }
  function order() {
    var q = query.trim().toLowerCase(), idx = [];
    SONGS.forEach(function (s, i) { if ((srcBy === 'all' || s.src === srcBy) && (!q || (s.t + ' ' + s.a).toLowerCase().indexOf(q) >= 0)) idx.push(i); });
    if (sortBy !== 'def') idx.sort(function (a, b) { var A = SONGS[a], B = SONGS[b]; return sortBy === 'bpm' ? A.bpm - B.bpm : sortBy === 'rating' ? rate(A, dif) - rate(B, dif) : A.t.localeCompare(B.t); });
    return idx;
  }
  /* source chips (All / Official / Community / Test): they only appear once there is more than one kind of chart in the list */
  function buildChips() {
    var seg = $('#srcseg'), have = {}, keep = [];
    SONGS.forEach(function (s) { have[s.src] = 1; });
    ['dev', 'custom', 'test'].forEach(function (k) { if (have[k]) keep.push(k); });
    if (keep.length < 2) { seg.innerHTML = ''; srcBy = 'all'; return; }
    if (srcBy !== 'all' && !have[srcBy]) srcBy = 'all';
    seg.innerHTML = ['all'].concat(keep).map(function (k) { return '<button data-v="' + k + '">' + (k === 'all' ? 'All' : SRC[k][2]) + '</button>'; }).join('');
    markSeg('#srcseg', srcBy);
  }
  function buildList() {
    var ord = order(); list.innerHTML = '';
    ord.forEach(function (i, n) {
      var s = SONGS[i], b = document.createElement('button');
      b.className = 'sc'; b.dataset.song = i; b.style.setProperty('--i', n); b.style.setProperty('--c', acc(s, i));
      b.innerHTML = '<div class="th">' + art(s, i, 't') + '</div><div class="tx"><b>' + esc(s.t) + '<em class="star"></em></b><small>' + esc(s.a) + ' - ' + s.bpm + ' BPM · ' + s.len + '</small></div>' +
        '<div class="rt">' + stTag(s, 1) + (s.src !== 'test' ? '<em class="src" style="--sc:' + SRC[s.src][1] + '">' + SRC[s.src][0] + '</em>' : '') + hx(bestRank(s), 1) + '<div class="dd"><u></u><u></u><u></u></div></div>';
      b.addEventListener('click', function () { pick(i); });
      list.appendChild(b);
    });
    $('#qn').textContent = ord.length + ' / ' + SONGS.length;
    if (!ord.length) list.innerHTML = '<p class="mu none">No songs match.</p>';
  }
  function paintList() {   // selected card slides out, the others curve away from it (smaller and fainter the further they are)
    var ord = order(), sp = ord.indexOf(sel);
    $$('.sc').forEach(function (e) {
      var i = +e.dataset.song, d = Math.abs(ord.indexOf(i) - sp), u = e.querySelectorAll('.dd u'), k, v = rate(SONGS[i], dif), st = e.querySelector('.star');
      e.classList.toggle('on', i === sel);
      e.style.setProperty('--ox', (i === sel ? -34 : 10 + Math.min(d, 6) * 12 + d * d * 1.4) + 'px');
      e.style.setProperty('--z', i === sel ? 1 : (1 - Math.min(d, 5) * .016).toFixed(3)); e.style.setProperty('--op', i === sel ? 1 : Math.max(.5, 1 - d * .08).toFixed(2));
      st.textContent = '★ ' + starTxt(SONGS[i], dif); st.style.setProperty('--sc', starCol(v));
      for (k = 0; k < u.length; k++) { u[k].style.setProperty('--d', DCOL[k]); u[k].classList.toggle('on', k === dif); }
    });
  }
  /* chart preview: where the notes (click / hover) and hazards of the selected chart sit across the song. Built from the real generated chart. */
  function paintGraph(d) {
    var n = 48, h = '', i, mx = 1, c, v, z, g = $('#grs'), lg = $('#grl');
    if (d) for (i = 0; i < n; i++) mx = Math.max(mx, d.c[i] + d.v[i]);
    for (i = 0; i < n; i++) {
      if (!d) { c = 8 + (i * 37 % 23); h += '<rect class="sk" x="' + i * 10 + '" y="' + (50 - c) + '" width="8" height="' + c + '" rx="2"/>'; continue; }
      c = d.c[i] / mx * 48; v = d.v[i] / mx * 48; z = d.z[i];
      h += '<g style="--i:' + i + '"><rect x="' + i * 10 + '" y="' + (50 - c).toFixed(1) + '" width="8" height="' + c.toFixed(1) + '" rx="2" fill="#fff" opacity=".85"/>' +
        '<rect x="' + i * 10 + '" y="' + (50 - c - v).toFixed(1) + '" width="8" height="' + v.toFixed(1) + '" rx="2" fill="#4aa8ff"/>' + (z ? '<rect x="' + i * 10 + '" y="56" width="8" height="8" rx="2" fill="#ff4d6d" opacity="' + Math.min(1, .45 + z * .3).toFixed(2) + '"/>' : '') + '</g>';
    }
    g.innerHTML = h;
    lg.innerHTML = '<span><i style="background:#fff"></i>Click ' + (d ? d.nc : '…') + '</span><span><i style="background:#4aa8ff"></i>Hover ' + (d ? d.nv : '…') + '</span><span><i style="background:#ff4d6d"></i>Hazards ' + (d ? d.nz : '…') + '</span>';
  }
  function chartGraph() {
    var g = $('#gr'), s = SONGS[sel], G = window.VelocityGame, key = s.t + '|' + dif;
    if (!g) return;
    if (!G || !G.preview || s.remote) { g.style.display = 'none'; return; }      // online charts bring their own data later
    g.style.display = ''; clearTimeout(prevT);
    if (prevC[key]) { paintGraph(prevC[key]); return; }
    paintGraph(null);
    prevT = setTimeout(function () {                                              // generating a chart can take ~50 ms, so let the screen draw first
      try { prevC[key] = G.preview(s, dif, 48); } catch (e) { prevC[key] = null; }
      if (prevC[key] && key === SONGS[sel].t + '|' + dif) paintGraph(prevC[key]);
    }, 40);
  }
  function renderDetail() {
    var s = SONGS[sel], d = $('#detail'), g = window.VelocityGame, hp = (g && g.config && g.config.hpDrain ? g.config.hpDrain : FB.hpDrain)[dif], src = SRC[s.src] || SRC.test;
    d.style.setProperty('--c', acc(s, sel)); d.style.setProperty('--beat', (60 / s.bpm).toFixed(3) + 's'); $('#songs').style.setProperty('--c', acc(s, sel)); $('#songs').style.setProperty('--beat', (60 / s.bpm).toFixed(3) + 's');
    d.innerHTML = '<div class="bn"><div class="art">' + art(s, sel, 'h') + '</div><div class="bt"><span class="tag" style="background:' + src[1] + '">' + src[0] + '</span>' + stTag(s) + '<h2>' + esc(s.t) + '</h2><p>' + esc(s.a) + (s.by ? ' · charted by ' + esc(s.by) : '') + '</p></div></div>' +
      '<div class="sr"><div><small>Notes</small><b>' + noteCount(s, dif) + '</b></div><div><small>Length</small><b>' + s.len + '</b></div><div><small>BPM</small><b>' + s.bpm + '</b></div><div><small>HP drain</small><b>' + hp + '%/s</b></div></div>' +
      '<div class="gr" id="gr"><h3 class="rh">Chart preview</h3><svg viewBox="0 0 480 66" preserveAspectRatio="none" id="grs"></svg><div class="lg" id="grl"></div></div>' +
      '<div class="diffs">' + DN.map(function (n, k) { var bk = best[s.t + k]; return '<button class="df' + (k === dif ? ' on' : '') + '" data-k="' + k + '"><b>' + n + '</b><small>★ ' + starTxt(s, k) + '</small>' + (bk && bk.r ? '<em class="rk">' + bk.r + '</em>' : '') + '</button>'; }).join('') + '</div>' +
      '<h3 class="rh">Your scores</h3><div class="rl">' + DN.map(function (n, k) { var bk = best[s.t + k], r = bk && bk.r ? bk.r : ''; return '<div class="rw' + (k === dif ? ' on' : '') + '"><span class="hx r' + (r || 'N') + '">' + (r || '–') + '</span><b>' + n + '</b><i>' + (bk ? bk.s.toLocaleString() : 'No score yet') + '</i><em>' + (bk ? bk.a + '%' : '') + '</em></div>'; }).join('') + '</div>';
    if (dev && s.remote) d.insertAdjacentHTML('beforeend', '<div class="dv"><h3 class="rh">Dev tools</h3><div class="gbtn"><button class="btn" data-dev="pub">' + (s.status === 'published' ? 'Unpublish (make private)' : 'Publish to everyone') + '</button><button class="btn alt" data-dev="del">' + (delArm === s.id ? 'Click again to delete' : 'Delete chart') + '</button></div></div>');
    $$('.df').forEach(function (b) { b.addEventListener('click', function () { setDif(+b.dataset.k); }); });
    chartGraph();
  }
  function centre() { var c = list.querySelector('.sc.on'); if (c && c.scrollIntoView) c.scrollIntoView({ block: innerWidth <= 820 ? 'nearest' : 'center', behavior: 'smooth' }); }
  function setDif(k) { var o = dif; dif = Math.max(0, Math.min(2, k)); if (dif !== o) tick(392 + dif * 130, .045); renderDetail(); paintList(); }
  function pick(i, force) {
    var ch = i !== sel; sel = (i + SONGS.length) % SONGS.length; renderDetail(); paintList();
    $('#sbg').innerHTML = art(SONGS[sel], sel, 'bg'); centre();
    if (ch) tick([523, 587, 659, 784, 880][sel % 5], .05);
    if (ch || force) setSong(SONGS[sel]);
  }
  function nav(dir) { var ord = order(); if (ord.length) pick(ord[(ord.indexOf(sel) + dir + ord.length) % ord.length]); }
  function rand() { var ord = order().filter(function (i) { return i !== sel; }); if (ord.length) pick(ord[Math.floor(Math.random() * ord.length)]); }
  function play() {
    var s = SONGS[sel];
    if (s.remote) { toast('Online charts can not be played yet. The chart loader comes with the backend.'); return; }
    if (window.VelocityGame) VelocityGame.start(s, dif);
  }
  /* ---- backend bridge (Phase 9): rows of the chart_set_cards view -> songs. Listing works; playing needs the chart + audio loader in game.js. ---- */
  function fromRow(r) {
    if (!r || !r.title) return null;
    var st = [0, 0, 0], d = [1, 1, 1], ids = [], sec = Math.round((+r.length_ms || 0) / 1000), k;
    (r.diffs || []).forEach(function (x) { if (x && x.difficulty >= 0 && x.difficulty <= 2) { st[x.difficulty] = +x.stars || 1; ids[x.difficulty] = x.id; } });
    for (k = 0; k < 3; k++) d[k] = Math.max(1, Math.min(5, Math.round(st[k] / 1.4)));
    return { t: String(r.title), a: String(r.artist || ''), bpm: +r.bpm || 120, len: Math.floor(sec / 60) + ':' + ('0' + sec % 60).slice(-2), root: 130.8, wave: 'triangle', d: d, stars: st, src: r.source === 'dev' ? 'dev' : 'custom',
      accent: /^#[0-9a-f]{6}$/i.test(r.accent || '') ? r.accent : null, by: r.author_name || '', id: r.id, cids: ids, remote: true, status: r.status === 'draft' || r.status === 'hidden' ? r.status : 'published' };
  }
  var TESTS = SONGS.slice(), ONLINE = [], showTests = true, dev = false, delArm = null;     // test charts live in this file; online rows come from Supabase
  function rebuild() {   // the test charts can be switched off site-wide by a dev, but never if that would leave the list empty
    var keep = SONGS[sel], i;
    SONGS = (showTests || !ONLINE.length ? TESTS : []).concat(ONLINE);
    i = SONGS.indexOf(keep); sel = i >= 0 ? i : Math.max(0, Math.min(sel, SONGS.length - 1));
    buildChips(); buildList(); renderDetail(); paintList(); drawDevBar();
  }
  function setSongs(rows) { ONLINE = (rows || []).map(fromRow).filter(Boolean); rebuild(); }
  function stTag(s, card) {   // drafts and hidden charts are only ever sent to devs, so only devs can see these tags
    var t = s.status === 'draft' ? ['DRAFT', '#ffd23f'] : s.status === 'hidden' ? ['HIDDEN', '#ff4d6d'] : null;
    return !t ? '' : card ? '<em class="src" style="--sc:' + t[1] + '">' + t[0] + '</em>' : '<span class="tag" style="background:' + t[1] + '">' + t[0] + '</span>';
  }
  $('#q').addEventListener('input', function (e) { query = e.target.value; buildList(); var ord = order(); if (ord.length && ord.indexOf(sel) < 0) pick(ord[0]); else paintList(); });
  $$('#sortseg button').forEach(function (b) { b.addEventListener('click', function () { sortBy = b.dataset.v; markSeg('#sortseg', sortBy); buildList(); paintList(); }); });
  $('#srcseg').addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('button'); if (!b) return; srcBy = b.dataset.v; markSeg('#srcseg', srcBy); buildList(); var ord = order(); if (ord.length && ord.indexOf(sel) < 0) pick(ord[0]); else paintList(); });
  $('#rnd').addEventListener('click', rand); $('#playb').addEventListener('click', play);
  buildChips(); buildList(); markSeg('#sortseg', sortBy);
  addEventListener('keydown', function (e) {
    var scr = document.body.dataset.s, typing = e.target && e.target.tagName === 'INPUT';
    if (e.target && e.target.closest && e.target.closest('#drawer')) { if (e.key === 'Escape') closeDrawer(); return; }   // chat and name boxes: Enter / arrows must not start or change a song
    if (e.key === 'Escape' && scr !== 'game') go(scr === 'skins' || scr === 'visual' ? 'settings' : 'menu');
    if (scr !== 'songs') return;
    if (e.key === 'ArrowDown') { e.preventDefault(); nav(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); nav(-1); }
    else if (!typing && e.key === 'ArrowRight') { e.preventDefault(); setDif(dif + 1); }
    else if (!typing && e.key === 'ArrowLeft') { e.preventDefault(); setDif(dif - 1); }
    else if (!typing && (e.key === 'r' || e.key === 'R')) rand();
    else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') play();
  });

  /* ---------- audio (synthesized so the visualizer is real) ---------- */
  var AC, an, master, fd, noise, step = 0, nextT = 0, song = SONGS[0], timer, vol = load('vel-vol', 70), off = load('vel-off', 0);
  var LEAD = [0, -1, 2, -1, 4, -1, 2, -1, 0, -1, 3, -1, 5, -1, 3, 7], BASS = [0, 0, -4, -2], SC = [0, 2, 4, 7, 9, 12];
  function initAudio() {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    master = AC.createGain(); master.gain.value = vol / 100;
    an = AC.createAnalyser(); an.fftSize = 256; an.smoothingTimeConstant = .78;
    master.connect(an); an.connect(AC.destination); fd = new Uint8Array(an.frequencyBinCount);
    var b = AC.createBuffer(1, AC.sampleRate * .1, AC.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noise = b; nextT = AC.currentTime + .1; timer = setInterval(sched, 25);
  }
  function env(g, t, peak, dur) { g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); }
  function osc(type, f, t, peak, dur) {
    var o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.value = f;
    env(g, t, peak, dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + .02);
  }
  function note(t, s) {
    var n = step % 16, bar = (step >> 4) % 4;
    if (n % 4 === 0) {
      var o = AC.createOscillator(), g = AC.createGain(); o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(42, t + .14);
      env(g, t, 1, .3); o.connect(g); g.connect(master); o.start(t); o.stop(t + .32);
    }
    if (n % 2 === 1) {
      var src = AC.createBufferSource(), hp = AC.createBiquadFilter(), g2 = AC.createGain(); src.buffer = noise; hp.type = 'highpass'; hp.frequency.value = 7000;
      env(g2, t, .22, .05); src.connect(hp); hp.connect(g2); g2.connect(master); src.start(t); src.stop(t + .06);
    }
    if (n % 4 === 0) osc('sine', s.root / 2 * Math.pow(2, BASS[bar] / 12), t, .5, .35);
    if (LEAD[n] >= 0) osc(s.wave, s.root * 2 * Math.pow(2, (BASS[bar] + SC[LEAD[n] % 6]) / 12), t, .1, .22);
  }
  function sched() { while (nextT < AC.currentTime + .12) { note(nextT, song); nextT += 60 / song.bpm / 4; step++; } }
  function setSong(s) { song = s; step = 0; if (AC) nextT = AC.currentTime + .05; }

  /* ---------- settings ---------- */
  function vols() { $('#volv').textContent = vol + '%'; $('#offv').textContent = off + ' ms'; }
  $('#vol').value = vol; $('#off').value = off; vols();
  $('#vol').addEventListener('input', function (e) { vol = +e.target.value; if (master) master.gain.value = vol / 100; save('vel-vol', vol); vols(); });
  $('#off').addEventListener('input', function (e) { off = +e.target.value; save('vel-off', off); vols(); });
  var feel = load('vel-feel', 100);
  function feels() { $('#feelv').textContent = feel + '%'; }
  $('#feel').value = feel; feels();
  $('#feel').addEventListener('input', function (e) { feel = +e.target.value; save('vel-feel', feel); feels(); });

  /* ---------- radial visualizer: white rectangle bars + pulsing logo ---------- */
  var songsEl = $('#songs'), lastBass = -1, cv = $('#viz'), cx = cv.getContext('2d'), W = 0, H = 0, bass = 0, N = 72, rot = 0, avg = 0, cool = 0, flash = 0, beats = 0, waves = [], parts = [];
  function rs() { var d = devicePixelRatio || 1; W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; cx.setTransform(d, 0, 0, d, 0, 0); }
  addEventListener('resize', rs); rs();
  function onBeat(mx, my, base, R) {
    flash = 1; beats++;
    if (sk.fx.wave) waves.push({ r: base, a: .85 });
    if (sk.fx.part) for (var i = 0; i < 12 && parts.length < 140; i++) {
      var a = Math.random() * 6.2832, sp = 2 + Math.random() * 5 * (sk.int / 100);
      parts.push({ x: mx + Math.cos(a) * base, y: my + Math.sin(a) * base, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, s: 6 + Math.random() * 12, k: i % 3, l: 1, r: Math.random() * 6 });
    }
  }
  function frame(ts) {
    if (document.body.dataset.s === 'game') { requestAnimationFrame(frame); return; }
    var t = ts / 1000, v = new Array(N), i, sum = 0, k = sk.int / 100, onMenu = document.body.dataset.s === 'menu';
    if (an) {
      an.getByteFrequencyData(fd);
      for (i = 0; i < N; i++) { var q = i < N / 2 ? i : N - 1 - i; v[i] = Math.pow(fd[2 + q] / 255, 1.3); }
      for (i = 0; i < 5; i++) sum += fd[i]; bass = Math.pow(sum / 5 / 255, 2.2);
    } else {
      for (i = 0; i < N; i++) v[i] = .12 + .1 * Math.sin(t * 2 + i * .35);
      bass = .08 + .06 * Math.sin(t * 2.4);
    }
    var mk = $('#mark').getBoundingClientRect(), mx = mk.left + mk.width / 2, my = mk.top + mk.height / 2, base = mk.width / 2 + 34, R = Math.min(W, H) * .22;
    if (!onMenu) { mx = W / 2; my = H / 2; base = Math.min(W, H) * .2; }
    $('#logo').style.transform = 'scale(' + (1 + bass * .16 * k).toFixed(3) + ')';
    if (document.body.dataset.s === 'songs') { var bq = Math.round(bass * 40) / 40; if (bq !== lastBass) { lastBass = bq; songsEl.style.setProperty('--bass', bq); } }
    avg = avg * .94 + bass * .06;
    if (an && bass > avg * 1.3 && bass > .28 && ts - cool > 180) { cool = ts; onBeat(mx, my, base, R); }
    rot += .0025 + bass * .02 * k;
    cx.clearRect(0, 0, W, H);
    cx.fillStyle = '#fff'; cx.strokeStyle = '#fff';
    // beat flash glow
    cx.globalAlpha = flash * .14; cx.beginPath(); cx.arc(mx, my, base * 3.2, 0, 6.2832); cx.fill(); flash *= .9;
    // floor spectrum: tall white rectangles
    if (sk.fx.floor && (onMenu || document.body.dataset.s === 'visual')) {
      var FN = 36, bw = W / FN, fw = bw * .62; cx.globalAlpha = .38;
      for (i = 0; i < FN; i++) { var fv = v[Math.floor(i / FN * N / 2)], fh = 14 + fv * H * .26 * k; cx.fillRect(bw * i + (bw - fw) / 2, H - fh, fw, fh + 4); }
    }
    cx.globalAlpha = 1;
    // shockwaves as solid white rings
    waves = waves.filter(function (w) { return w.a > .02; });
    waves.forEach(function (w) {
      w.r += 6 + 10 * (1 - w.a); w.a *= .955; cx.globalAlpha = w.a * .6;
      cx.beginPath(); cx.arc(mx, my, w.r + 10 * w.a + 2, 0, 6.2832); cx.arc(mx, my, w.r, 0, 6.2832, true); cx.fill();
    });
    cx.globalAlpha = 1; cx.lineCap = 'butt';
    // outer + inner mirrored bars (square ends = long rectangles), slowly rotating
    for (i = 0; i < N; i++) {
      var a = i / N * 6.2832 - 1.5708 + rot, len = 8 + v[i] * (R + 40) * k, c = Math.cos(a), s = Math.sin(a);
      if (sk.viz === 'dots') {
        cx.beginPath(); cx.arc(mx + c * (base + len), my + s * (base + len), 3 + v[i] * 9, 0, 6.2832); cx.fill();
        cx.globalAlpha = .5; cx.beginPath(); cx.arc(mx + c * (base - 10 - len * .35), my + s * (base - 10 - len * .35), 2 + v[i] * 5, 0, 6.2832); cx.fill(); cx.globalAlpha = 1;
      } else {
        cx.lineWidth = Math.max(6, Math.min(W, H) * .012); cx.beginPath(); cx.moveTo(mx + c * base, my + s * base); cx.lineTo(mx + c * (base + len), my + s * (base + len)); cx.stroke();
        cx.globalAlpha = .45; cx.beginPath(); cx.moveTo(mx + c * (base - 12), my + s * (base - 12)); cx.lineTo(mx + c * (base - 12 - len * .35), my + s * (base - 12 - len * .35)); cx.stroke(); cx.globalAlpha = 1;
      }
    }
    // orbiting white squares on an outer ring
    for (i = 0; i < 24; i++) {
      var oa = i / 24 * 6.2832 - rot * 1.8, orr = base + R + 70 + bass * 24 * k, sz = 6 + bass * 12 * k;
      cx.globalAlpha = .75; cx.save(); cx.translate(mx + Math.cos(oa) * orr, my + Math.sin(oa) * orr); cx.rotate(oa + 1.5708); cx.fillRect(-sz / 2, -sz / 2, sz, sz); cx.restore();
    }
    cx.globalAlpha = 1;
    // beat particles: circles, squares, triangles (all white)
    parts = parts.filter(function (p) { return p.l > 0; });
    parts.forEach(function (p) {
      p.x += p.vx; p.y += p.vy; p.vx *= .985; p.vy *= .985; p.l -= .014; p.r += .05;
      cx.globalAlpha = Math.max(0, p.l); cx.save(); cx.translate(p.x, p.y); cx.rotate(p.r); cx.beginPath();
      if (p.k === 0) cx.arc(0, 0, p.s / 2, 0, 6.2832);
      else if (p.k === 1) cx.rect(-p.s / 2, -p.s / 2, p.s, p.s);
      else { cx.moveTo(0, -p.s / 2); cx.lineTo(p.s / 2, p.s / 2); cx.lineTo(-p.s / 2, p.s / 2); cx.closePath(); }
      cx.fill(); cx.restore();
    });
    cx.globalAlpha = .1 + bass * .25; cx.beginPath(); cx.arc(mx, my, base - 14 + bass * 16, 0, 6.2832); cx.fill(); cx.globalAlpha = 1;
    requestAnimationFrame(frame);
  }

  /* ---------- topbar + drawers ---------- */
  var IC = { home: 'M12 3 2 12h3v9h5v-6h4v6h5v-9h3z', modes: 'M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z', bell: 'M12 22a2.5 2.5 0 0 0 2.5-2.5h-5A2.5 2.5 0 0 0 12 22zm7-6v-5a7 7 0 0 0-5-6.7V3a2 2 0 0 0-4 0v1.3A7 7 0 0 0 5 11v5l-2 2v1h18v-1z', logs: 'M5 2h10l5 5v15H5zM8 12h8v2H8zm0 4h8v2H8zm0-8h4v2H8z', board: 'M9 6h6v16H9zM2 12h6v10H2zm14 4h6v6h-6z', chat: 'M3 3h18v14H8l-5 5z', music: 'M9 3v12.3a3.5 3.5 0 1 0 2 3.2V8h8V3z', play: 'M7 4v16l14-8z', edit: 'M3 17.25V21h3.75L18 9.75 14.25 6zM20.7 7.05a1 1 0 0 0 0-1.4l-2.35-2.35a1 1 0 0 0-1.4 0L15 5.25 18.75 9z', explore: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM16.8 7.2l-2.4 7.2-7.2 2.4 2.4-7.2z', tune: 'M4 6h9v2H4zM15 4h2v6h-2zM17 6h3v2h-3zM4 11h3v2H4zM9 9h2v6H9zM11 11h9v2h-9zM4 16h11v2H4zM17 14h2v6h-2zM19 16h1v2h-1z' };
  IC.back = 'M15.4 5.4 14 4l-8 8 8 8 1.4-1.4L8.8 12z'; IC.shuffle = 'M10.59 9.17 5.41 4 4 5.41l5.17 5.17zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4zm.33 9.41-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04z';
  $$('[data-i]').forEach(function (b) { b.insertAdjacentHTML('afterbegin', '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="' + IC[b.dataset.i] + '"/></svg>'); });
  var pname = load('vel-name', 'Player');
  function disp() { var C = window.VelCloud && VelCloud.enabled ? VelCloud : null; return (C && C.displayName && C.displayName()) || pname; }   // display name when signed in, else the offline name
  function showName() { var n = disp(); $('#pname').textContent = n; $('#av').textContent = n.charAt(0).toUpperCase(); }
  showName();
  function it(a, b) { return '<div class="it"><b>' + a + '</b><small>' + b + '</small></div>'; }
  function row(a, b) { return '<div class="it r2"><span>' + a + '</span><span class="pt">' + b + '</span></div>'; }
  var DR = {
    modes: { t: 'Modes', l: 1, h: it('Classic', 'Click moving targets on the beat. Available in the prototype.') + it('Survival', 'Coming later') + it('Zen', 'Coming later') },
    notif: { t: 'Notifications', h: it('Welcome to VELOCITY', 'Your note skin saves automatically.') + it('New in Settings', 'Find the Note Skin Editor and VELOCITY Visualizer under Settings.') },
    logs: { t: 'Dev logs', h: it('v1.2', 'Song select: unique cover art per song, banner and backdrop that pulse with the music, chart preview graph, rank badges, menu sounds and source tags (test / official / community). Fixes: lockout greyscale stuck on the results screen, lockouts now cost HP, clicking on hover notes no longer fills the instability meter.') + it('v1.1', 'Song select redesign: info panel, card list, search, sort, random and a slanted bottom bar. Overlay scroll fix.') + it('v1.0', 'Phase 8: results screen with ranks, first-time tutorial, step-by-step buttons and release polish.') + it('v0.8', 'Phase 4: projectiles, lasers, warning indicators and swept collisions. Notes turn white in the perfect window. Snappier player core.') + it('v0.7', 'Phase 3: faster core with momentum, friction, wall bounce, right-click dash and a player speed setting.') + it('v0.6', 'Phase 2: moving notes, judgments, score and accuracy. Style pass and menu icons.') + it('v0.5', 'Gameplay foundation: game screen, loop, audio clock and player core.') + it('v0.4', 'Dark grey topbar and menu bar, note skin editor, white bar visualizer on a color gradient.') + it('v0.3', 'Topbar, trapezoid menu and a cooler visualizer.') + it('v0.2', 'UI revamp, song select and skin editor.') + it('v0.1', 'Homepage and first moving-target prototype.') },
    board: { t: 'Leaderboard', h: '', o: function () { bdif = dif; drawBoard(); } },
    chat: { t: 'Global chat', h: '', o: openChat, c: closeChat },
    profile: { t: 'Profile', h: '<label class="mu" for="nm">Display name</label><input type="text" id="nm" maxlength="16">' }
  };
  var cur = null;
  function closeDrawer() { var old = cur && DR[cur]; cur = null; if (old && old.c) old.c(); $('#drawer').classList.remove('on'); $$('#tb .ib,#prof').forEach(function (b) { b.classList.remove('on'); }); }
  function openDrawer(k, btn) {
    if (cur === k) { closeDrawer(); return; }
    closeDrawer(); cur = k; var d = DR[k];
    $('#dt').textContent = d.t; $('#db').innerHTML = d.h; $('#drawer').classList.toggle('left', !!d.l); $('#drawer').classList.add('on'); btn.classList.add('on');
    if (k === 'profile') drawProfile();
    else if (d.o) d.o();
  }
  /* ---------- dev tools (only players listed in public.devs ever see these; the server enforces it too) ---------- */
  function drawDevBar() { var seg = $('#devseg'); seg.innerHTML = dev ? '<button data-dev="tests" class="' + (showTests ? 'on' : '') + '">Test charts: ' + (showTests ? 'shown' : 'hidden') + '</button>' : ''; }
  function loadOnline() {
    var C = CL(); if (!C) return;
    Promise.all([C.flags(), C.songs()]).then(function (a) {
      if (a[0].ok) (a[0].data || []).forEach(function (f) { if (f.key === 'show_test_charts') showTests = f.value !== false; });
      if (a[1].ok) ONLINE = (a[1].data || []).map(fromRow).filter(Boolean);
      rebuild();
    });
  }
  function devDone(msg) { return function (r) { if (!r.ok) { toast(r.error === 'not allowed' ? 'Only devs can do that' : 'Could not do that: ' + r.error); return; } toast(msg); loadOnline(); }; }
  function devAct(a) {
    var C = CL(), s = SONGS[sel]; if (!dev || !C) return;
    if (a === 'tests') {
      if (showTests && !ONLINE.length) { toast('Add an online chart first. The test charts stay until then.'); return; }
      C.setFlag('show_test_charts', !showTests).then(function (r) { if (!r.ok) { toast('Could not change that: ' + r.error); return; } showTests = !showTests; toast(showTests ? 'Test charts are shown to everyone' : 'Test charts are hidden for everyone'); rebuild(); });
      return;
    }
    if (!s || !s.remote) return;
    if (a === 'del') {
      if (delArm !== s.id) { delArm = s.id; renderDetail(); setTimeout(function () { if (delArm === s.id) { delArm = null; renderDetail(); } }, 3500); return; }
      delArm = null; C.deleteSet(s.id).then(devDone('Chart deleted')); return;
    }
    if (a === 'pub') C.setStatus(s.id, s.status === 'published' ? 'draft' : 'published').then(devDone(s.status === 'published' ? 'Chart is private again' : 'Chart published for everyone'));
  }
  [$('#devseg'), $('#detail')].forEach(function (box) { box.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-dev]'); if (b) devAct(b.dataset.dev); }); });

  /* ---------- online (all optional: with no VelCloud the game works offline exactly as before) ---------- */
  function CL() { return window.VelCloud && VelCloud.enabled ? VelCloud : null; }
  var OFFN = '<p class="mu">Offline mode: online features are not available right now.</p>', bdif = 1, bTok = 0, myName = '', seen = {}, offAuth = false;
  function drawBoard() {
    var s = SONGS[sel];
    $('#db').innerHTML = '<div class="it"><b>' + esc(s.t) + '</b><small>' + esc(s.a || '') + '</small></div><div class="seg" id="bdseg">' + [0, 1, 2].map(function (k) { return '<button data-bd="' + k + '"' + (k === bdif ? ' class="on"' : '') + '>' + DN[k] + '</button>'; }).join('') + '</div><div id="lbrows" class="rows"></div>';
    fillBoard();
  }
  function fillBoard() {
    var C = CL(), key = chartKey(SONGS[sel], bdif), box = $('#lbrows'), tk = ++bTok;
    if (!C) { box.innerHTML = OFFN; return; }
    if (!key) { box.innerHTML = '<p class="mu">This chart has no online leaderboard yet.</p>'; return; }
    box.innerHTML = '<p class="mu">Loading...</p>';
    C.leaderboard(key, 20).then(function (r) {
      if (tk !== bTok || cur !== 'board') return;
      box.innerHTML = !r.ok ? '<p class="mu">Could not load the leaderboard.</p>' : !r.data || !r.data.length ? '<p class="mu">No scores yet. Be the first!</p>'
        : r.data.map(function (x, i) { return '<div class="it r2' + (x.username === myName ? ' me' : '') + '"><span><b>' + (i + 1) + '. ' + esc(x.username) + '</b><small>' + (+x.accuracy).toFixed(2) + '% · ' + esc(x.rank) + ' · ' + (+x.max_combo) + 'x</small></span><span class="pt">' + (+x.score).toLocaleString() + '</span></div>'; }).join('');
    });
  }
  var stopChat = null;
  function addMsg(m) {
    if (!m || m.id === undefined || seen[m.id]) return; seen[m.id] = 1;
    var box = $('#cmsgs'), d = document.createElement('div'), n = document.createElement('b'), pin = box.scrollTop + box.clientHeight >= box.scrollHeight - 40;
    d.className = 'cm' + (m.username === myName ? ' me' : ''); n.textContent = m.username || '?'; d.appendChild(n); d.appendChild(document.createTextNode(' ' + m.body)); box.appendChild(d);   // textContent only: chat text is user text
    if (pin) box.scrollTop = box.scrollHeight;
  }
  function openChat() {
    var C = CL(); seen = {};
    if (!C) { $('#db').innerHTML = OFFN; return; }
    $('#db').innerHTML = '<div id="cmsgs" class="cmsgs"><p class="mu">Loading...</p></div><input type="text" id="cin" maxlength="200" placeholder="Say something and press Enter" autocomplete="off">';
    var box = $('#cmsgs');
    C.chatRecent(50).then(function (r) {
      if (cur !== 'chat') return; box.innerHTML = '';
      if (!r.ok) { box.innerHTML = '<p class="mu">Could not load the chat.</p>'; return; }
      if (!r.data.length) box.innerHTML = '<p class="mu">No messages yet. Say hi!</p>';
      r.data.forEach(addMsg); box.scrollTop = box.scrollHeight;
    });
    stopChat = C.chatListen(function (m) { if (cur !== 'chat') return; var e = box.querySelector('.mu'); if (e && e.parentNode === box) box.innerHTML = ''; addMsg(m); });
    $('#cin').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return; var v = this.value.trim(); if (!v) return; this.value = '';
      C.chatSend(v).then(function (r) { if (!r.ok) toast(/slow down/i.test(r.error) ? 'Slow down a little' : C.me() ? 'Could not send your message' : 'Chat is not available right now'); });
    });
  }
  function closeChat() { if (stopChat) { stopChat(); stopChat = null; } }
  function maskMail(m) { var i = String(m).indexOf('@'); return i < 2 ? m : m.charAt(0) + '***' + m.slice(i); }
  function kv(a, b, act) { return '<div class="kv"><span><small>' + a + '</small><b>' + esc(b) + '</b></span>' + (act ? '<button class="btn alt sm" data-pf="' + act + '">Copy</button>' : '') + '</div>'; }
  function who() { return myName || pname; }
  function drawProfile() {
    var C = CL(), me = C && C.me();
    if (!C || !me) {   // offline (or not connected yet): the name only lives on this device
      $('#db').innerHTML = '<label class="mu" for="nm">Display name</label><input type="text" id="nm" maxlength="16">' + (C ? '<p class="mu">Could not connect your online account' + (C.error() ? ': ' + esc(C.error()) : '. Try again in a moment.') + '</p><button class="btn" data-pf="retry">Try again</button><button class="btn alt" data-pf="signin">Sign in with an existing account</button>' : '');
      var nm = $('#nm'); nm.value = pname; nm.addEventListener('input', function () { pname = nm.value.trim() || 'Player'; save('vel-name', pname); showName(); }); return;
    }
    $('#db').innerHTML = (C.displayName && C.displayName() ? '<div class="kv"><span><small>Display name</small><b>' + esc(C.displayName()) + '</b></span></div>' : '') + '<div class="kv"><span><small>User</small><b>@' + esc(who()) + '</b></span></div>' + kv('User ID', me.id, 'copy') +
      '<button class="btn" data-pf="view">View my profile</button>' +
      (me.is_anonymous ? '<p class="mu">You are playing as a guest. Sign in to keep your progress on any device.</p><button class="btn alt" data-pf="signin">Sign in / Create account</button>' : '<p class="mu">Signed in as @' + esc(who()) + '</p>');
  }
  function copyText(t) {
    var ok = function () { toast('Copied'); }, bad = function () { toast('Could not copy. Select it and copy by hand.'); };
    try { if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(t).then(ok, bad); return; } } catch (e) {}
    bad();
  }
  function pfAct(a) {
    var C = CL(), me = C && C.me();
    if (a === 'copy' && me) copyText(me.id);
    else if (a === 'view') go('pfpage');
    else if (a === 'retry' && C) C.start().then(function () { if (cur === 'profile') drawProfile(); });
    else if (a === 'signin') { ac = { tab: 'create', u: '', d: '' }; go('account'); }
    else if (a === 'savename' && C) C.setUsername($('#pfnm').value.trim()).then(function (r) { toast(r.ok ? 'Name saved' : r.error); if (r.ok) drawPage(); });
    else if (a === 'savedisp' && C) C.setDisplayName($('#pfdn').value.trim()).then(function (r) { toast(r.ok ? 'Display name saved' : r.error); if (r.ok) { showName(); drawPage(); } });
    else if (a === 'signout' && C) C.signOut().then(function () { toast('Signed out. You are playing as a new guest.'); go('menu'); });
  }
  /* profile page */
  function drawPage() {
    var C = CL(), me = C && C.me(), box = $('#pfbox'), rk = { S: 0, A: 0, B: 0, C: 0, D: 0 }, top = 0, n = 0, joined = '', dn = C && C.displayName ? C.displayName() : '';
    Object.keys(best).forEach(function (k) { var b = best[k]; if (!b) return; n++; rk[b.r] = (rk[b.r] || 0) + 1; top = Math.max(top, +b.s || 0); });
    try { joined = me && me.created_at ? new Date(me.created_at).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : ''; } catch (e) {}
    box.innerHTML = '<div class="pc"><span class="av big">' + esc(who().charAt(0).toUpperCase()) + '</span><div><h3 class="pn">' + (dn ? esc(dn) : '@' + esc(who())) + '</h3><small class="mu">' + (!me ? 'Offline: this profile lives on this device' : me.is_anonymous ? 'Guest account' : (dn ? '@' + esc(who()) + ' · ' : '') + 'Player account') + '</small></div></div>' +
      (me ? kv('User ID', me.id, 'copy') + (joined ? kv('Joined', joined) : '') + (me && !me.is_anonymous && C && C.recoveryEmail && C.recoveryEmail() ? kv('Recovery email', maskMail(C.recoveryEmail())) : '') : '') +
      '<h3>Your stats</h3><div class="stats"><div class="kv"><span><small>Charts played</small><b>' + n + '</b></span></div><div class="kv"><span><small>Top score</small><b>' + top.toLocaleString() + '</b></span></div></div>' +
      '<div class="rks">' + ['S', 'A', 'B', 'C', 'D'].map(function (r) { return '<div class="rkc"><span class="hx sm r' + r + '">' + r + '</span><b>' + (rk[r] || 0) + '</b></div>'; }).join('') + '</div>' +
      (me && me.is_anonymous ? '<h3>Online name</h3><input type="text" id="pfnm" maxlength="16" value="' + esc(who()) + '"><button class="btn" data-pf="savename">Save name</button>' : me ? '<h3>Display name</h3><input type="text" id="pfdn" maxlength="20" value="' + esc(dn) + '"><button class="btn" data-pf="savedisp">Save display name</button>' : '') +
      (me && me.is_anonymous ? '<p class="mu">Guest progress only lives in this browser. Create an account to keep it.</p><button class="btn alt" data-pf="signin">Sign in / Create account</button>' : me ? '<button class="btn alt" data-pf="signout">Sign out</button>' : '');
  }
  /* sign in / create account: username + display name + password (with a strength bar) */
  var ac = { tab: 'create', u: '', d: '' }, acKey = '';
  function fld(id, label, type, extra, hint) { return '<label class="mu" for="' + id + '">' + label + '</label><input type="' + type + '" id="' + id + '" ' + extra + ' autocapitalize="none" spellcheck="false"><small class="fh" id="h' + id + '">' + (hint || '') + '</small>'; }
  function drawAccount() {
    var C = CL(), me = C && C.me(), box = $('#acbox'); acKey = me ? me.id + (me.is_anonymous ? 'g' : 'a') : '';
    if (!C) { box.innerHTML = '<h3>Sign in</h3>' + OFFN; return; }
    var note = me ? '' : '<p class="mu">Could not start a guest session' + (C.error() ? ': ' + esc(C.error()) : '') + '. You can still create an account or sign in.</p><button class="btn alt sm" data-ac="retry">Try again</button>';
    if (me && !me.is_anonymous) { box.innerHTML = '<h3>You are signed in</h3><p class="mu">Signed in as @' + esc(who()) + '</p><button class="btn" data-ac="profile">View my profile</button>'; return; }
    var tabs = '<div class="seg" id="actabs"><button data-ac="tab-create" class="' + (ac.tab === 'create' ? 'on' : '') + '">Create account</button><button data-ac="tab-signin" class="' + (ac.tab === 'signin' ? 'on' : '') + '">Sign in</button></div>', h;
    if (ac.tab === 'signin') h = tabs + '<h3>Sign in</h3><p class="mu">Welcome back. Use the username and password you created.' + (me ? ' Scores you set online as this guest stay with the guest account. The best scores saved on this device are merged into your account.' : '') + '</p>' + fld('acu', 'Username', 'text', 'maxlength="16" autocomplete="username"') + fld('acp', 'Password', 'password', 'maxlength="72" autocomplete="current-password"') + '<button class="btn" data-ac="signin">Sign in</button><button class="btn alt sm" data-ac="peek">Show / hide password</button><p class="mu" id="acmsg"></p>';
    else h = tabs + '<h3>Create your account</h3><p class="mu">Your progress and settings follow you to every device. ' + (me ? 'Your guest scores come with you.' : '') + '</p>' +
      fld('acu', 'Username', 'text', 'maxlength="16" autocomplete="username" placeholder="neonrider42"', 'Lowercase letters and numbers only, 3-16 characters') +
      fld('acd', 'Display name', 'text', 'maxlength="20" autocomplete="nickname" placeholder="Neon Rider!"', 'Capitals and simple symbols are fine, 2-20 characters') +
      fld('ace', C.emailRequired ? 'Email' : 'Email (optional)', 'email', 'maxlength="254" autocomplete="email" inputmode="email" placeholder="you@example.com"', C.emailRequired ? 'Needed to recover your account' : 'Used to recover your account. You can skip it') +
      fld('acp', 'Password', 'password', 'maxlength="72" autocomplete="new-password"', '') +
      '<div class="pwm" id="pwm" data-l="-1"><div class="pwb"><i id="pwf"></i></div><b id="pwl"></b></div><small class="fh" id="pwh">At least 8 characters</small>' +
      fld('acc', 'Confirm password', 'password', 'maxlength="72" autocomplete="new-password"', '') +
      '<button class="btn" data-ac="create">Create account</button><button class="btn alt sm" data-ac="peek">Show / hide password</button><p class="mu" id="acmsg"></p><p class="mu">Resetting a password by email is not switched on yet, so pick a password you will remember.</p>';
    box.innerHTML = note + h + '<button class="btn alt" data-ac="guest">Keep playing as a guest</button>';
    if ($('#acu')) $('#acu').value = ac.u; if ($('#acd')) $('#acd').value = ac.d; if ($('#ace')) $('#ace').value = ac.e || ''; acInput();
  }
  function hint(id, bad, text) { var e = $('#h' + id); if (!e) return; e.textContent = text; e.className = 'fh' + (bad ? ' bad' : ''); }
  function acInput() {   // live checks while typing: lowercase the username, rate the password, compare the confirmation
    var C = CL(), u = $('#acu'), d = $('#acd'), p = $('#acp'), c = $('#acc'); if (!C || !u) return;
    u.value = String(u.value).toLowerCase(); ac.u = u.value; if (d) ac.d = d.value;
    if (ac.tab !== 'create') return;
    var R = C.rules, e;
    if (u.value) { e = R.username(u.value); hint('acu', !!e, e || 'Looks good'); } else hint('acu', false, 'Lowercase letters and numbers only, 3-16 characters');
    if (d.value) { e = R.displayName(d.value); hint('acd', !!e, e || 'Looks good'); } else hint('acd', false, 'Capitals and simple symbols are fine, 2-20 characters');
    var em = $('#ace'); if (em) { ac.e = em.value; var ev = em.value.trim(); if (ev) { e = R.email(ev); hint('ace', !!e, e || 'Looks good'); } else hint('ace', false, C.emailRequired ? 'Needed to recover your account' : 'Used to recover your account. You can skip it'); }
    var st = R.strength(p.value, u.value), m = $('#pwm'); m.dataset.l = String(p.value ? st.level : -1); $('#pwf').style.width = (p.value ? st.score : 0) + '%'; $('#pwl').textContent = p.value ? st.label : '';
    e = p.value && R.password(p.value); $('#pwh').textContent = e || st.hint; $('#pwh').className = 'fh' + (e || (p.value && st.level === 0) ? ' bad' : '');
    if (c.value) hint('acc', c.value !== p.value, c.value !== p.value ? 'The passwords do not match' : 'Passwords match'); else hint('acc', false, '');
  }
  function acMsg(t) { var m = $('#acmsg'); if (m) m.textContent = t || ''; }
  function acAct(a) {
    var C = CL(); if (!C) return;
    if (a === 'guest') { go('menu'); return; }
    if (a === 'profile') { go('pfpage'); return; }
    if (a === 'retry') { C.start().then(drawAccount); return; }
    if (a === 'tab-create' || a === 'tab-signin') { ac.tab = a === 'tab-create' ? 'create' : 'signin'; drawAccount(); return; }
    if (a === 'peek') { ['#acp', '#acc'].forEach(function (q) { var f = $(q); if (f) f.type = f.type === 'password' ? 'text' : 'password'; }); return; }
    if (a === 'create') { acMsg('Creating your account...'); C.createAccount({ username: $('#acu').value.trim(), display: $('#acd').value.trim(), email: $('#ace') ? $('#ace').value.trim() : '', password: $('#acp').value, confirm: $('#acc').value }).then(function (r) { if (!r.ok) { acMsg(r.error); if (r.taken) hint('acu', true, 'That username is taken'); return; } ac = { tab: 'create', u: '', d: '' }; showName(); toast('Account created'); go('pfpage'); }); }
    else if (a === 'signin') { acMsg('Signing in...'); C.signIn($('#acu').value.trim().toLowerCase(), $('#acp').value).then(function (r) { if (!r.ok) { acMsg(r.error); return; } ac = { tab: 'create', u: '', d: '' }; showName(); toast('Signed in'); go('pfpage'); }); }
  }
  $('#db').addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-pf]'); if (t) { pfAct(t.dataset.pf); return; }
    var b = e.target.closest && e.target.closest('[data-bd]'); if (!b) return;
    bdif = +b.dataset.bd; $$('#bdseg button').forEach(function (x) { x.classList.toggle('on', x.dataset.bd === b.dataset.bd); }); fillBoard();
  });
  $('#pfbox').addEventListener('click', function (e) { var t = e.target.closest && e.target.closest('[data-pf]'); if (t) pfAct(t.dataset.pf); });
  $('#acbox').addEventListener('click', function (e) { var t = e.target.closest && e.target.closest('[data-ac]'); if (t) acAct(t.dataset.ac); });
  $('#acbox').addEventListener('input', acInput);
  $('#acbox').addEventListener('keydown', function (e) { if (e.key === 'Enter') acAct(ac.tab === 'signin' ? 'signin' : 'create'); });
  $$('[data-act]').forEach(function (b) {
    b.addEventListener('click', function (e) {
      e.stopPropagation(); var a = b.dataset.act;
      if (a === 'home') go('menu'); else if (a === 'music') go('settings'); else openDrawer(a, b);
    });
  });
  document.addEventListener('click', function (e) { if (cur && !e.target.closest('#drawer')) closeDrawer(); });

    /* ---------- bridge for game.js ---------- */
  window.VEL = {
    go: go, toast: toast,
    audio: function () { return { ctx: AC, master: master, an: an }; },
    skin: function () { return sk; },
    offset: function () { return off; },
    feel: function () { return feel; },
    playSong: function (s, delay) { song = s; step = 0; if (AC) nextT = AC.currentTime + delay; return AC ? nextT : 0; },
    previewSong: function () { setSong(SONGS[sel]); },
    getBest: function (k) { return best[k] || null; },
    setBest: function (k, v) { if (!best[k] || v.s > best[k].s) { best[k] = v; save('vel-best', best); } },
    setSongs: setSongs,
    submit: function (s, k, r) {
      var C = CL(), key = chartKey(s, k); if (!C || !C.me() || !key || (s.status && s.status !== 'published')) return;
      C.submitScore({ key: key, score: r.s, accuracy: r.a, combo: r.c, rank: r.r }).then(function (x) { if (!x.ok) console.warn('[cloud] score not submitted:', x.error); toast(x.ok ? 'Score submitted online' : 'Could not submit online. Your score is saved on this device.'); });
    },
    drawer: function (k) { openDrawer(k, document.querySelector('[data-act="' + k + '"]')); },
    refresh: function () { buildList(); pick(sel, true); }
  };

  /* ---------- start ---------- */
  $('#start').addEventListener('click', function () { initAudio(); $('#gate').classList.add('off'); });
  applySkin(); pick(0); go('menu'); requestAnimationFrame(frame);

  /* ---------- go online (skipped entirely when js/config.js has no keys or Supabase can not be reached) ---------- */
  function goOnline() {
    if (!CL()) return;
    VelCloud.on('dev', function (d) { dev = !!d; loadOnline(); });
    VelCloud.on('profile', function (n) {
      myName = n; var local = pname;
      if (/^player_[0-9a-f]{8}$/.test(n) && local !== 'Player' && /^[A-Za-z0-9_]{3,16}$/.test(local) && local !== n) VelCloud.setUsername(local);   // first visit: keep the name chosen offline
      else { pname = n; save('vel-name', n); showName(); }
    });
    VelCloud.on('signed-out', function () { best = load('vel-best', {}); pname = 'Player'; myName = ''; showName(); buildList(); pick(sel, true); });
    VelCloud.on('auth', function () { showName(); if (document.body.dataset.s === 'account') { var m = VelCloud.me(), k = m ? m.id + (m.is_anonymous ? 'g' : 'a') : ''; if (k !== acKey) drawAccount(); } else if (document.body.dataset.s === 'pfpage') drawPage(); });
    VelCloud.on('save-pulled', function () { best = load('vel-best', {}); buildList(); pick(sel, true); });
    loadOnline();   // public data first (fast), then again once the account is known: a dev's list also holds the private drafts
    VelCloud.start();
  }
  window.VEL.goOnline = goOnline; goOnline();
})();
