/* Smoke test for js/main.js (menus + song select) using a fake DOM. Usage: node tools/ui-smoke.js */
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '../js/main.js'), 'utf8');
const store = {}, made = [], els = {}, wh = {};
function mk(tag) {
  const cls = new Set(), e = { tag, children: [], handlers: {}, dataset: {}, value: '', textContent: '', innerHTML: '', className: '', width: 0, height: 0,
    style: { props: {}, setProperty(k, v) { this.props[k] = v; } }, classList: { add: x => cls.add(x), remove: x => cls.delete(x), toggle(x, f) { (f === undefined ? !cls.has(x) : f) ? cls.add(x) : cls.delete(x); }, contains: x => cls.has(x) },
    addEventListener(t, f) { this.handlers[t] = f; }, appendChild(c) { this.children.push(c); }, insertAdjacentHTML(_p, h) { this._h = (this._h || '') + h; }, setAttribute() {}, scrollIntoView() {}, click() { (this.handlers.click || (() => {}))(); },
    getContext: () => new Proxy({}, { get: () => () => 0, set: () => true }), getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }), closest: () => null,
    querySelector(s) { return el('~' + s); }, querySelectorAll() { return []; } };
  Object.defineProperty(e, 'className', { get() { return [...cls].join(' '); }, set(v) { cls.clear(); String(v).split(' ').filter(Boolean).forEach(x => cls.add(x)); } });
  Object.defineProperty(e, 'innerHTML', { get() { return e._h || ''; }, set(v) { e._h = v; if (e.tag === 'list') e.children = []; } });
  return e;
}
const el = s => els[s] || (els[s] = mk(s === '#list' ? 'list' : s));
const doc = { querySelector: el, querySelectorAll: s => (s === '.sc' ? el('#list').children : []), createElement: t => { const e = mk(t); made.push(e); return e; }, createTextNode: t => ({ textContent: t }), body: { dataset: { s: 'songs' } }, documentElement: { style: { setProperty() {} } }, addEventListener() {} };
const sb = { window: {}, document: doc, localStorage: { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; } }, innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, requestAnimationFrame() {}, setInterval() {}, setTimeout() {}, clearTimeout() {}, console, Math, JSON, Object, Array, Date, Uint8Array, addEventListener(t, f) { wh[t] = f; }, matchMedia: () => ({ matches: false }), performance: { now: () => 0 } };
sb.window = sb; vm.createContext(sb); vm.runInContext(SRC, sb);
const out = [], ok = (n, c) => out.push((c ? 'PASS  ' : 'FAIL  ') + n), cards = () => el('#list').children, on = () => cards().findIndex(c => c.classList.contains('on'));
sb.VEL.go('songs'); sb.VEL.setBest('First Motion1', { s: 123456, a: 91.5, r: 'A' }); sb.VEL.refresh();
ok('saved best + rank show in the detail panel', /123,456/.test(el('#detail')._h) && /rk">A</.test(el('#detail')._h));
ok('song cards built (4)', cards().length === 4);
ok('first song selected on load', on() === 0);
ok('cards get real accent colors (not scale numbers)', cards().every(c => /^#[0-9a-f]{6}$/i.test(c.style.props['--c'])) && /^#[0-9a-f]{6}$/i.test(el('#detail').style.props['--c']));
const key = k => wh.keydown({ key: k, target: { tagName: 'BODY' }, preventDefault() {} });
key('ArrowDown'); ok('Down selects next song', on() === 1); key('ArrowUp'); key('ArrowUp'); ok('Up wraps to last song', on() === 3);
key('ArrowRight'); ok('Right changes difficulty (detail re-rendered)', /class="df on" data-k="2"/.test(el('#detail')._h));
key('ArrowLeft'); key('ArrowLeft'); key('ArrowLeft'); ok('Left stops at Easy', /class="df on" data-k="0"/.test(el('#detail')._h));
el('#q').handlers.input({ target: { value: 'neon' } }); ok('search filters the list', cards().length === 1 && /Neon Drift/.test(cards()[0]._h) && on() === 0);
el('#q').handlers.input({ target: { value: '' } }); ok('clearing search restores all', cards().length === 4);
ok('bridge exposes getBest/setBest', typeof sb.VEL.setBest === 'function' && typeof sb.VEL.getBest === 'function');
let played = null; sb.VelocityGame = { config: { hpDrain: [2, 5, 8] }, start: (s, d) => { played = [s.t, d]; } };
key('Enter'); ok('Enter starts the selected song', played && typeof played[0] === 'string');
el('#rnd').handlers.click(); ok('Random picks a card', on() >= 0);

/* ---- v1.2: cooler song select ---- */
sb.VEL.setBest('First Motion1', { s: 123456, a: 91.5, r: 'A' }); sb.VEL.refresh();
ok('no "undefined"/NaN leaks into the detail panel or cards', !/undefined|NaN/.test(el('#detail')._h + cards().map(c => c._h).join('')));
{ const names = {}; (SRC.match(/function\s+([A-Za-z_$][\w$]*)\s*\(/g) || []).forEach(m => { const n = m.replace(/function\s+|\s*\(/g, ''); names[n] = (names[n] || 0) + 1; }); ok('no duplicate function names in main.js (a duplicate silently overrides the first one)', Object.values(names).every(v => v === 1)); }
ok('every song gets its own cover art', /<svg/.test(cards()[0]._h) && cards()[0]._h !== cards()[1]._h && cards()[1]._h !== cards()[2]._h);
ok('cards must not use data-i (the icon loader injects an svg into every [data-i] and wrecks the card grid)', cards().every(c => c.dataset.i === undefined && c.dataset.song !== undefined));
ok('card shows the rank badge of the best run', /hx sm rA/.test(cards()[0]._h));
ok('backdrop art is drawn for the selected song', /<svg/.test(el('#sbg')._h));
ok('chart preview is hidden until game.js can provide one', el('#gr').style.display === 'none');
sb.setTimeout = f => { f(); return 1; };
sb.VelocityGame.preview = (s, d, n) => ({ len: 130000, c: Array(n).fill(2), v: Array(n).fill(1), z: Array(n).fill(0).map((x, i) => (i % 5 ? 0 : 1)), nc: 96, nv: 48, nz: 10 });
el('#rnd').handlers.click(); key('ArrowRight');
ok('chart preview graph is drawn from the chart data', (el('#grs')._h.match(/<g /g) || []).length === 48 && /Hazards 10/.test(el('#grl')._h) && /Hover 48/.test(el('#grl')._h));
ok('only test charts: source chips stay hidden', el('#srcseg')._h === '');
sb.VEL.setSongs([
  { id: 'a1', title: 'Official <b>One</b>', artist: 'The Devs', bpm: 150, length_ms: 150000, source: 'dev', accent: '#ff4d6d', author_name: 'dev1', diffs: [{ id: 'x', difficulty: 0, stars: 2 }, { id: 'y', difficulty: 1, stars: 3.5 }, { id: 'z', difficulty: 2, stars: 5 }] },
  { id: 'a2', title: 'Community Jam', artist: 'Kai', bpm: 128, length_ms: 100000, source: 'custom', accent: 'javascript:alert(1)', author_name: 'kai', diffs: [{ id: 'q', difficulty: 1, stars: 2.2 }] },
  { title: '' }]);
ok('backend rows become cards next to the test charts (bad rows skipped)', cards().length === 6);
ok('official + community tags show on cards', /OFFICIAL/.test(cards()[4]._h) && /COMMUNITY/.test(cards()[5]._h));
ok('community text can not inject HTML', /Official &lt;b&gt;One&lt;\/b&gt;/.test(cards()[4]._h) && !/<b>One/.test(cards()[4]._h));
ok('a bad accent color falls back to the theme', /^#[0-9a-f]{6}$/i.test(cards()[5].style.props['--c']));
ok('source chips appear once there is more than one kind', /Official/.test(el('#srcseg')._h) && /Community/.test(el('#srcseg')._h) && /Test/.test(el('#srcseg')._h));
el('#srcseg').handlers.click({ target: { closest: () => ({ dataset: { v: 'dev' } }) } });
ok('Official chip filters the list', cards().length === 1 && /OFFICIAL/.test(cards()[0]._h) && on() === 0);
played = null; key('Enter'); ok('online charts are not started with a fake test chart', played === null);
el('#srcseg').handlers.click({ target: { closest: () => ({ dataset: { v: 'all' } }) } });
ok('All chip shows everything again', cards().length === 6);
sb.VEL.setSongs([]); ok('removing backend rows restores the 4 test charts and hides the chips', cards().length === 4 && el('#srcseg')._h === '');

/* ---- v1.3: online (fake VelCloud) ---- */
{
  let got = null, rows = [{ username: 'ana', score: 123456, accuracy: 97.5, max_combo: 80, rank: 'S' }, { username: '<b>x</b>', score: 5, accuracy: 50, max_combo: 1, rank: 'C' }], stopped = 0, sent = [], lbKey = null, onMsg = null;
  const tick = () => new Promise(r => setImmediate(r));
  sb.VEL.submit({ t: 'First Motion' }, 1, { s: 1, a: 1, c: 1, r: 'A' }); ok('offline: submit does nothing and does not throw', true);
  sb.VelCloud = { enabled: true, me: () => ({ id: 'u', is_anonymous: true }), submitScore: o => { got = o; return Promise.resolve({ ok: true }); },
    leaderboard: (k, n) => { lbKey = k; return Promise.resolve({ ok: true, data: rows }); },
    chatRecent: () => Promise.resolve({ ok: true, data: [{ id: 1, username: 'ana', body: 'hello <script>' }, { id: 2, username: 'bo', body: 'yo' }] }),
    chatListen: cb => { onMsg = cb; return () => { stopped++; }; }, chatSend: t => { sent.push(t); return Promise.resolve({ ok: true }); }, setUsername: () => Promise.resolve({ ok: true }), signInEmail: () => Promise.resolve({ ok: true }), scheduleSave() {} };
  sb.VEL.submit({ t: 'First Motion' }, 1, { s: 900, a: 95.5, c: 40, r: 'A' });
  ok('built-in chart key is builtin:<slug>:<difficulty>', got && got.key === 'builtin:first-motion:1' && got.score === 900 && got.accuracy === 95.5 && got.combo === 40 && got.rank === 'A');
  sb.VEL.submit({ t: 'Online', remote: true, cids: ['c0', 'c1', 'c2'] }, 2, { s: 1, a: 1, c: 1, r: 'D' }); ok('online chart key is the chart uuid of that difficulty', got.key === 'c2');
  got = null; sb.VEL.submit({ t: 'Online', remote: true, cids: [] }, 0, { s: 1, a: 1, c: 1, r: 'D' }); ok('a chart without an id is never submitted', got === null);
  (async () => {
    sb.VEL.drawer('board'); await tick();
    ok('leaderboard drawer asks for the selected chart', /^builtin:[a-z0-9-]+:\d$/.test(lbKey));
    ok('leaderboard rows show names + scores, and names can not inject HTML', /123,456/.test(el('#lbrows')._h) && /ana/.test(el('#lbrows')._h) && /&lt;b&gt;x&lt;\/b&gt;/.test(el('#lbrows')._h) && !/<b>x<\/b>/.test(el('#lbrows')._h));
    rows = []; sb.VEL.drawer('board'); sb.VEL.drawer('board'); await tick(); ok('empty leaderboard says so', /No scores yet/.test(el('#lbrows')._h));
    sb.VEL.drawer('board');
    sb.VEL.drawer('chat'); await tick();
    const kids = el('#cmsgs').children;
    ok('chat loads recent messages', kids.length === 2 && kids[0].children[0].textContent === 'ana' && kids[0].children[1].textContent.indexOf('hello <script>') > 0);
    onMsg({ id: 3, username: 'cy', body: 'live' }); onMsg({ id: 3, username: 'cy', body: 'live' }); ok('live message appears once (duplicates dropped)', el('#cmsgs').children.length === 3);
    el('#cin').handlers.keydown.call({ value: '  hi there ' }, { key: 'Enter' }); ok('Enter sends the trimmed message', sent[0] === 'hi there');
    played = null; wh.keydown({ key: 'Enter', target: { tagName: 'INPUT', closest: s => (s === '#drawer' ? {} : null) }, preventDefault() {} }); ok('typing in the chat box can not start a song', played === null);
    sb.VEL.drawer('chat'); ok('closing the chat stops listening', stopped === 1);
    /* ---- v1.4: dev tools ---- */
    sb.setTimeout = () => 1;
    const hs = {}, flagCalls = [], statusCalls = [], delCalls = [], subs = [], D = (a, b, c) => [{ id: a, difficulty: 0, stars: 1 }, { id: b, difficulty: 1, stars: 2 }, { id: c, difficulty: 2, stars: 3 }];
    let rowsNow = [{ id: 'S1', title: 'Draft One', artist: 'Me', bpm: 140, length_ms: 120000, source: 'dev', status: 'draft', accent: '#ff4d6d', diffs: D('c0', 'c1', 'c2') }, { id: 'S2', title: 'Live One', artist: 'Me', bpm: 120, length_ms: 100000, source: 'dev', status: 'published', diffs: D('d0', 'd1', 'd2') }], flagVal = false;
    sb.VelCloud = { enabled: true, me: () => ({ id: 'u' }), on: (k, f) => { hs[k] = f; }, start: () => Promise.resolve(), songs: () => Promise.resolve({ ok: true, data: rowsNow }), flags: () => Promise.resolve({ ok: true, data: [{ key: 'show_test_charts', value: flagVal }] }),
      setFlag: (k, v) => { flagCalls.push([k, v]); flagVal = v; return Promise.resolve({ ok: true }); }, setStatus: (id, s) => { statusCalls.push([id, s]); return Promise.resolve({ ok: true }); }, deleteSet: id => { delCalls.push(id); return Promise.resolve({ ok: true }); },
      submitScore: o => { subs.push(o); return Promise.resolve({ ok: true }); }, scheduleSave() {}, setUsername: () => Promise.resolve({ ok: true }) };
    const clickDev = (box, v) => el(box).handlers.click({ target: { closest: () => ({ dataset: { dev: v } }) } }), settle = async () => { for (let i = 0; i < 4; i++) await tick(); };
    sb.VEL.goOnline(); await settle();
    ok('site flag hides the test charts for everyone (online charts stay)', cards().length === 2 && !cards().some(c => /First Motion/.test(c._h)));
    ok('drafts carry a DRAFT tag', /DRAFT/.test(cards()[0]._h) && !/DRAFT/.test(cards()[1]._h));
    ok('players who are not devs get no dev bar and no dev buttons', el('#devseg')._h === '' && !/data-dev/.test(el('#detail')._h));
    hs.dev(true); await settle();
    ok('devs get the test-charts switch', /Test charts: hidden/.test(el('#devseg')._h));
    cards()[0].handlers.click();
    ok('devs get Publish / Delete on online charts', /Publish to everyone/.test(el('#detail')._h) && /Delete chart/.test(el('#detail')._h));
    clickDev('#detail', 'pub'); await settle(); ok('Publish sends the new status', statusCalls[0] && statusCalls[0][0] === 'S1' && statusCalls[0][1] === 'published');
    cards()[1].handlers.click(); ok('a published chart offers Unpublish', /Unpublish/.test(el('#detail')._h)); clickDev('#detail', 'pub'); await settle(); ok('Unpublish makes it a private draft again', statusCalls[1] && statusCalls[1][0] === 'S2' && statusCalls[1][1] === 'draft');
    cards()[0].handlers.click(); clickDev('#detail', 'del'); ok('Delete needs a second click', delCalls.length === 0 && /Click again to delete/.test(el('#detail')._h));
    clickDev('#detail', 'del'); await settle(); ok('second click deletes the chart', delCalls[0] === 'S1');
    clickDev('#devseg', 'tests'); await settle(); ok('dev switch turns the test charts back on', flagCalls[0] && flagCalls[0][0] === 'show_test_charts' && flagCalls[0][1] === true && cards().length === 6);
    rowsNow = []; hs.dev(true); await settle(); clickDev('#devseg', 'tests'); await settle(); ok('test charts can not be hidden while there are no online charts', flagCalls.length === 1 && cards().length === 4);
    sb.VEL.submit({ t: 'Draft One', remote: true, status: 'draft', cids: ['c0', 'c1', 'c2'] }, 1, { s: 1, a: 1, c: 1, r: 'D' }); ok('scores of drafts are never submitted', subs.length === 0);
    /* ---- v1.5: accounts + profile ---- */
    const acC = a => el('#acbox').handlers.click({ target: { closest: q => (q === '[data-ac]' ? { dataset: { ac: a } } : null) } }), inp = () => el('#acbox').handlers.input && el('#acbox').handlers.input({});
    const created = []; let meU = null;
    const R = { username: v => (/^[a-z0-9]{3,16}$/.test(v) ? '' : 'bad user'), displayName: v => (v.length >= 2 ? '' : 'bad name'), email: v => (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? '' : 'That does not look like an email address'), password: v => '', strength: () => ({ score: 80, level: 3, label: 'Good', hint: '' }) };
    sb.VelCloud = { enabled: true, me: () => meU, on() {}, scheduleSave() {}, error: () => '', start: () => Promise.resolve(null), rules: R, emailRequired: false, displayName: () => '', recoveryEmail: () => (meU && meU.m) || '', createAccount: o => { created.push(o); return Promise.resolve({ ok: true }); }, setUsername() { return Promise.resolve({ ok: true }); } };
    meU = { id: 'u1', is_anonymous: true, email: null, created_at: '2026-11-30T10:00:00Z' };
    sb.VEL.go('account'); const h0 = el('#acbox')._h;
    ok('create form has an optional Email box with the right input type', /id="ace"/.test(h0) && /Email \(optional\)/.test(h0) && /type="email"/.test(h0) && /autocomplete="email"/.test(h0));
    ok('email box sits between display name and password', h0.indexOf('id="acd"') < h0.indexOf('id="ace"') && h0.indexOf('id="ace"') < h0.indexOf('id="acp"'));
    ok('the old "no email on file" warning is gone', !/no email on file/i.test(h0));
    el('#acu').value = 'neo1'; el('#acd').value = 'Neo!'; el('#acp').value = 'Blue-Tiger-42'; el('#acc').value = 'Blue-Tiger-42'; el('#ace').value = 'nope'; inp();
    ok('a bad email is flagged live', /does not look like/.test(el('#hace').textContent) && /bad/.test(el('#hace').className));
    el('#ace').value = 'neo@mail.com'; inp(); ok('a good email shows Looks good', el('#hace').textContent === 'Looks good' && !/bad/.test(el('#hace').className));
    acC('create'); await settle(); ok('Create sends the email along with the rest', created.length === 1 && created[0].email === 'neo@mail.com' && created[0].username === 'neo1');
    sb.VEL.go('menu'); meU = { id: 'u1', is_anonymous: true, email: null }; sb.VEL.go('account'); el('#ace').value = ''; inp(); ok('empty email is fine (optional hint, not an error)', /skip/.test(el('#hace').textContent) && !/bad/.test(el('#hace').className));
    el('#ace').value = 'half@typed.co'; inp(); acC('tab-signin'); acC('tab-create'); ok('typed email survives switching tabs', el('#ace').value === 'half@typed.co');
    sb.VelCloud.emailRequired = true; sb.VEL.go('menu'); sb.VEL.go('account'); ok('with emailRequired the label drops "(optional)"', /<label[^>]*>Email<\/label>/.test(el('#acbox')._h)); sb.VelCloud.emailRequired = false;
    meU = { id: 'u2', is_anonymous: false, email: 'neo1@players.velocity.game', created_at: '2026-11-30T10:00:00Z', m: 'neo@mail.com' }; sb.VEL.go('pfpage'); const pg = el('#pfbox')._h;
    ok('profile page shows the recovery email masked', /Recovery email/.test(pg) && /n\*\*\*@mail\.com/.test(pg) && !/neo@mail\.com/.test(pg));
    meU = { id: 'u3', is_anonymous: true, email: null }; sb.VEL.go('pfpage'); ok('guests see no recovery email row', !/Recovery email/.test(el('#pfbox')._h));
    sb.VelCloud = undefined; sb.VEL.go('account'); ok('account screen offline says so', /Offline mode/.test(el('#acbox')._h)); sb.VEL.go('menu');
    sb.VelCloud = undefined; sb.VEL.drawer('chat'); ok('chat offline shows the offline note', /Offline mode/.test(el('#db')._h)); sb.VEL.drawer('chat');
    console.log(out.join('\n')); process.exit(out.some(l => l.startsWith('FAIL')) ? 1 : 0);
  })();
}
