/* Smoke test for js/main.js (menus + song select) using a fake DOM. Usage: node tools/ui-smoke.js */
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '../js/main.js'), 'utf8');
const store = {}, made = [], els = {}, wh = {};
function mk(tag) {
  const cls = new Set(), e = { tag, children: [], handlers: {}, dataset: {}, value: '', textContent: '', innerHTML: '', className: '', width: 0, height: 0,
    style: { props: {}, setProperty(k, v) { this.props[k] = v; } }, classList: { add: x => cls.add(x), remove: x => cls.delete(x), toggle(x, f) { (f === undefined ? !cls.has(x) : f) ? cls.add(x) : cls.delete(x); }, contains: x => cls.has(x) },
    addEventListener(t, f) { this.handlers[t] = f; }, appendChild(c) { this.children.push(c); }, insertAdjacentHTML() {}, setAttribute() {}, scrollIntoView() {}, click() { (this.handlers.click || (() => {}))(); },
    getContext: () => new Proxy({}, { get: () => () => 0, set: () => true }), getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }), closest: () => null,
    querySelector(s) { return el('~' + s); }, querySelectorAll() { return []; } };
  Object.defineProperty(e, 'className', { get() { return [...cls].join(' '); }, set(v) { cls.clear(); String(v).split(' ').filter(Boolean).forEach(x => cls.add(x)); } });
  Object.defineProperty(e, 'innerHTML', { get() { return e._h || ''; }, set(v) { e._h = v; if (e.tag === 'list') e.children = []; } });
  return e;
}
const el = s => els[s] || (els[s] = mk(s === '#list' ? 'list' : s));
const doc = { querySelector: el, querySelectorAll: s => (s === '.sc' ? el('#list').children : []), createElement: t => { const e = mk(t); made.push(e); return e; }, body: { dataset: { s: 'songs' } }, documentElement: { style: { setProperty() {} } }, addEventListener() {} };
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

console.log(out.join('\n')); process.exit(out.some(l => l.startsWith('FAIL')) ? 1 : 0);
