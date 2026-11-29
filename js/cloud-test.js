/* Tests js/cloud.js against a fake Supabase client (no network). Usage: node tools/cloud-test.js */
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '../js/cloud.js'), 'utf8');
function world(configured, cloudSave) {
  const calls = [], ls = {};
  const builder = (table) => { const b = { _t: table, _ops: [] }; ['select', 'eq', 'order', 'limit', 'insert', 'upsert', 'update'].forEach(m => b[m] = (...a) => { b._ops.push([m, ...a]); return b; });
    b.single = b.maybeSingle = () => { b._ops.push(['single']); return b; };
    b.then = (ok, bad) => { calls.push([table, b._ops]); const data = table === 'user_data' && b._ops.some(o => o[0] === 'select') ? (cloudSave ? { data: cloudSave } : null) : table === 'leaderboard' ? [{ username: 'a', score: 5 }] : table === 'chat_messages' ? [{ id: 1 }, { id: 2 }] : { username: 'player_x' }; return Promise.resolve({ data, error: null }).then(ok, bad); }; return b; };
  const client = { auth: { getSession: async () => ({ data: { session: null } }), signInAnonymously: async () => { calls.push(['anon']); return { data: { user: { id: 'u1', is_anonymous: true } } }; }, onAuthStateChange() {}, updateUser: async (x) => { calls.push(['updateUser', x]); return { error: null }; }, signInWithOtp: async () => ({ error: null }), signOut: async () => ({ error: null }) },
    from: builder, rpc: async (n, a) => { calls.push(['rpc', n, a]); return { data: null, error: null }; }, channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {} };
  const sb = { window: { VEL_CONFIG: configured ? { supabaseUrl: 'https://abc.supabase.co', supabaseAnonKey: 'k' } : {}, supabase: { createClient: () => client } }, localStorage: { getItem: k => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = v; } }, location: { origin: 'https://x.app' }, console, setTimeout, clearTimeout, Promise, JSON, Object, Date, String, Math, RegExp };
  sb.window.localStorage = sb.localStorage; vm.createContext(sb); vm.runInContext(SRC, sb); return { C: sb.window.VelCloud, calls, ls };
}
(async () => {
  const out = [], ok = (n, c) => out.push((c ? 'PASS  ' : 'FAIL  ') + n);
  let w = world(false); ok('no config: disabled, start() resolves null', !w.C.enabled && (await w.C.start()) === null);
  ok('no config: every call fails softly (no throw)', (await w.C.submitScore({})).ok === false && (await w.C.leaderboard('x', 1)).ok === false && (await w.C.chatSend('hi')).ok === false);
  w = world(true); const u = await w.C.start(); ok('signs in anonymously on first visit', u && u.id === 'u1' && w.calls.some(c => c[0] === 'anon'));
  const r = await w.C.submitScore({ song: 'First Motion', diff: 1, score: 1000, accuracy: 95.5, combo: 80, rank: 'A' });
  ok('submitScore calls rpc submit_score with p_ params', r.ok && w.calls.some(c => c[0] === 'rpc' && c[1] === 'submit_score' && c[2].p_song === 'First Motion' && c[2].p_score === 1000 && c[2].p_rank === 'A'));
  const lb = await w.C.leaderboard('First Motion', 1, 10); ok('leaderboard queries the view, best first', lb.ok && lb.data[0].username === 'a' && w.calls.some(c => c[0] === 'leaderboard' && c[1].some(o => o[0] === 'order' && o[2].ascending === false)));
  const ch = await w.C.chatRecent(2); ok('chatRecent returns oldest first', ch.ok && ch.data[0].id === 2);
  ok('chatSend only sends the body (server sets user and name)', (await w.C.chatSend('x'.repeat(300))).ok && w.calls.some(c => c[0] === 'chat_messages' && c[1].some(o => o[0] === 'insert' && Object.keys(o[1]).join() === 'body' && o[1].body.length === 200)));
  ok('bad username rejected before any request', (await w.C.setUsername('a!')).ok === false);
  await w.C.signInEmail('me@x.com'); ok('anonymous player + email = updateUser (keeps scores)', w.calls.some(c => c[0] === 'updateUser'));
  w = world(true, { 'vel-name': '"Cloudy"', 'vel-best': JSON.stringify({ 'A0': { s: 500 }, 'B0': { s: 10 } }) });
  w.ls['vel-best'] = JSON.stringify({ 'A0': { s: 900 }, 'C0': { s: 7 } }); await w.C.start(); await new Promise(r => setTimeout(r, 20));
  const best = JSON.parse(w.ls['vel-best']); ok('save merge: keeps higher score per song, adds missing ones', best.A0.s === 900 && best.B0.s === 10 && best.C0.s === 7);
  ok('save merge: fills missing setting from cloud', w.ls['vel-name'] === '"Cloudy"');
  console.log(out.join('\n')); process.exit(out.some(l => l.startsWith('FAIL')) ? 1 : 0);
})();
