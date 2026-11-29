/* VELOCITY cloud layer (Supabase): accounts, leaderboard, global chat, cloud save.
   Optional by design: with no config (or if Supabase is down) the game runs offline exactly as before. */
(function () {
  var C = window.VEL_CONFIG || {}, enabled = !!(C.supabaseUrl && C.supabaseAnonKey && C.supabaseUrl.indexOf('YOUR-') < 0 && window.supabase);
  var sb = enabled ? window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey) : null, me = null, subs = {}, saveT = 0;
  var KEYS = ['vel-skin', 'vel-vol', 'vel-off', 'vel-feel', 'vel-name', 'vel-best'];

  function on(k, f) { (subs[k] = subs[k] || []).push(f); }
  function emit(k, v) { (subs[k] || []).forEach(function (f) { try { f(v); } catch (e) {} }); }
  function res(r) { return r && r.error ? { ok: false, error: r.error.message || String(r.error), data: null } : { ok: true, error: null, data: r ? r.data : null }; }
  function safe(p) { return Promise.resolve(p).then(res, function (e) { return { ok: false, error: e && e.message || String(e), data: null }; }); }
  function off() { return Promise.resolve({ ok: false, error: 'cloud is not configured', data: null }); }

  /* session: sign in anonymously so every player has an account instantly, then they can attach an email later */
  function start() {
    if (!enabled) return Promise.resolve(null);
    return sb.auth.getSession().then(function (r) { return r.data && r.data.session ? r.data.session.user : sb.auth.signInAnonymously().then(function (a) { return a.data && a.data.user; }); })
      .then(function (u) { me = u || null; sb.auth.onAuthStateChange(function (_e, s) { me = s ? s.user : null; emit('auth', me); }); return me ? profile().then(function (p) { emit('auth', me); pullSave(); return me; }) : null; })
      .catch(function (e) { console.warn('[cloud]', e && e.message || e); return null; });
  }
  function profile() { return enabled && me ? safe(sb.from('profiles').select('username').eq('id', me.id).single()) : off(); }
  function setUsername(name) {
    if (!enabled || !me) return off();
    if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) return Promise.resolve({ ok: false, error: '3-16 letters, numbers or _', data: null });
    return safe(sb.from('profiles').update({ username: name }).eq('id', me.id)).then(function (r) { if (!r.ok && /duplicate|unique/i.test(r.error)) r.error = 'That name is taken'; return r; });
  }
  function signInEmail(email) {   // anonymous players keep their scores: the email gets attached to the same account
    if (!enabled) return off();
    return safe(me && me.is_anonymous ? sb.auth.updateUser({ email: email }) : sb.auth.signInWithOtp({ email: email, options: { emailRedirectTo: location.origin } }));
  }
  function signOut() { return enabled ? safe(sb.auth.signOut()) : off(); }

  function submitScore(o) {
    if (!enabled || !me) return off();
    return safe(sb.rpc('submit_score', { p_song: o.song, p_diff: o.diff, p_score: o.score, p_accuracy: o.accuracy, p_combo: o.combo, p_rank: o.rank }));
  }
  function leaderboard(song, diff, limit) {
    if (!enabled) return off();
    return safe(sb.from('leaderboard').select('username,score,accuracy,max_combo,rank').eq('song', song).eq('diff', diff).order('score', { ascending: false }).limit(limit || 20));
  }

  function chatRecent(n) { return enabled ? safe(sb.from('chat_messages').select('id,username,body,created_at').order('created_at', { ascending: false }).limit(n || 50)).then(function (r) { if (r.ok) r.data = (r.data || []).reverse(); return r; }) : off(); }
  function chatSend(text) { return enabled && me ? safe(sb.from('chat_messages').insert({ body: String(text).slice(0, 200) })) : off(); }
  function chatListen(cb) {   // returns a function that stops listening
    if (!enabled) return function () {};
    var ch = sb.channel('velocity-chat').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages' }, function (p) { cb(p.new); }).subscribe();
    return function () { sb.removeChannel(ch); };
  }

  /* cloud save: fills in anything missing on this device, keeps the higher score per song, never overwrites local settings */
  function local() { var o = {}; KEYS.forEach(function (k) { try { var v = localStorage.getItem(k); if (v !== null) o[k] = v; } catch (e) {} }); return o; }
  function pushSave() { return enabled && me ? safe(sb.from('user_data').upsert({ user_id: me.id, data: local(), updated_at: new Date().toISOString() })) : off(); }
  function scheduleSave() { if (!enabled) return; clearTimeout(saveT); saveT = setTimeout(pushSave, 2000); }
  function pullSave() {
    if (!enabled || !me) return off();
    return safe(sb.from('user_data').select('data').eq('user_id', me.id).maybeSingle()).then(function (r) {
      var cloud = r.ok && r.data && r.data.data || {}, changed = false;
      KEYS.forEach(function (k) {
        try {
          var mine = localStorage.getItem(k);
          if (cloud[k] === undefined) return;
          if (mine === null) { localStorage.setItem(k, cloud[k]); changed = true; }
          else if (k === 'vel-best') {
            var a = JSON.parse(mine) || {}, b = JSON.parse(cloud[k]) || {}, merged = Object.assign({}, b);
            Object.keys(a).forEach(function (s) { if (!merged[s] || a[s].s > merged[s].s) merged[s] = a[s]; });
            if (JSON.stringify(merged) !== mine) { localStorage.setItem(k, JSON.stringify(merged)); changed = true; }
          }
        } catch (e) {}
      });
      if (changed) emit('save-pulled', true);
      return pushSave().then(function () { return r; });
    });
  }

  window.VelCloud = { enabled: enabled, start: start, on: on, me: function () { return me; }, profile: profile, setUsername: setUsername, signInEmail: signInEmail, signOut: signOut,
    submitScore: submitScore, leaderboard: leaderboard, chatRecent: chatRecent, chatSend: chatSend, chatListen: chatListen, pushSave: pushSave, pullSave: pullSave, scheduleSave: scheduleSave };
})();
