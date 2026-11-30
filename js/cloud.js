/* VELOCITY cloud layer (Supabase): accounts (username + password), leaderboard, global chat, cloud save.
   Optional by design: with no config (or if Supabase is down) the game runs offline exactly as before. */
(function () {
  var C = window.VEL_CONFIG || {}, enabled = !!(C.supabaseUrl && C.supabaseAnonKey && C.supabaseUrl.indexOf('YOUR-') < 0 && window.supabase);
  var sb = enabled ? window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey) : null, me = null, myName = '', isdev = false, lastErr = '', listening = false, subs = {}, saveT = 0;
  var KEYS = ['vel-skin', 'vel-vol', 'vel-off', 'vel-feel', 'vel-name', 'vel-best'];

  function on(k, f) { (subs[k] = subs[k] || []).push(f); }
  function emit(k, v) { (subs[k] || []).forEach(function (f) { try { f(v); } catch (e) {} }); }
  function res(r) { return r && r.error ? { ok: false, error: r.error.message || String(r.error), data: null } : { ok: true, error: null, data: r ? r.data : null }; }
  function safe(p) { return Promise.resolve(p).then(res, function (e) { return { ok: false, error: e && e.message || String(e), data: null }; }); }
  function off() { return Promise.resolve({ ok: false, error: 'cloud is not configured', data: null }); }

  /* session: sign in anonymously so every player has an account instantly, then they can attach an email later */
  function start() {
    if (!enabled) return Promise.resolve(null);
    lastErr = '';
    return sb.auth.getSession().then(function (r) {
      if (r.data && r.data.session) return r.data.session.user;
      return sb.auth.signInAnonymously().then(function (a) {   // supabase-js RESOLVES with {error} here instead of throwing, so it must be checked
        if (a && a.error) { lastErr = a.error.message || String(a.error); console.warn('[cloud] guest sign-in failed:', lastErr); }
        return a && a.data && a.data.user;
      });
    })
      .then(function (u) { me = u || null; if (!listening) { listening = true; sb.auth.onAuthStateChange(function (_e, s) { me = s ? s.user : null; emit('auth', me); }); } return me ? afterAuth().then(function () { return me; }) : null; })
      .catch(function (e) { lastErr = e && e.message || String(e); console.warn('[cloud]', lastErr); return null; });
  }
  function error() {   // why there is no account right now (empty when all is fine)
    if (!lastErr) return '';
    return /anonymous/i.test(lastErr) && /disabled|not allowed/i.test(lastErr) ? 'Guest sign-ins are turned off in Supabase (Authentication > Sign In / Providers > Allow anonymous sign-ins)' : lastErr;
  }
  function afterAuth() {   // runs whenever a (new) account becomes the active one: name, dev check, cloud save
    return profile().then(function (p) { if (p.ok && p.data && p.data.username) { myName = p.data.username; emit('profile', myName); } emit('auth', me); pullSave(); checkDev(); });
  }
  /* devs (rows of public.devs) can see drafts, publish, delete charts and flip site flags; everyone else never sees any of it */
  function checkDev() { return (enabled && me ? safe(sb.from('devs').select('user_id').eq('user_id', me.id).maybeSingle()) : off()).then(function (r) { isdev = !!(r.ok && r.data); emit('dev', isdev); return isdev; }); }
  function changed(p) { return p.then(function (r) { if (r.ok && Array.isArray(r.data) && !r.data.length) return { ok: false, error: 'not allowed', data: null }; return r; }); }   // row security hides a denied write as "0 rows changed"
  function setStatus(setId, status) { return enabled && me ? changed(safe(sb.from('chart_sets').update({ status: status }).eq('id', setId).select('id'))) : off(); }
  function deleteSet(setId) { return enabled && me ? changed(safe(sb.from('chart_sets').delete().eq('id', setId).select('id'))) : off(); }
  function flags() { return enabled ? safe(sb.from('app_flags').select('key,value')) : off(); }
  function setFlag(key, value) { return enabled && me ? changed(safe(sb.from('app_flags').upsert({ key: key, value: value }).select('key'))) : off(); }
  function profile() { return enabled && me ? safe(sb.from('profiles').select('username').eq('id', me.id).single()) : off(); }
  function setUsername(name) {
    if (!enabled || !me) return off();
    if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) return Promise.resolve({ ok: false, error: '3-16 letters, numbers or _', data: null });
    return safe(sb.from('profiles').update({ username: name }).eq('id', me.id)).then(function (r) { if (!r.ok && /duplicate|unique/i.test(r.error)) r.error = 'That name is taken'; if (r.ok) { myName = name; emit('profile', myName); } return r; });
  }
  /* accounts: username + display name + password (no real email needed).
     Supabase wants an email, so the username becomes a private login address: <username>@<authDomain>. Nothing is ever sent to it,
     so "Confirm email" must be OFF in Supabase (Authentication > Providers > Email). A guest who creates an account keeps their scores
     (updateUser on the SAME account); signing into an existing account from a guest session does not merge the guest's online scores. */
  var DOMAIN = C.authDomain || 'players.velocity.game';
  var EMAIL_REQUIRED = false;   // true = the sign-up form refuses to continue without an email
  var COMMON = ['password', 'password1', '12345678', '123456789', '1234567890', 'qwerty123', 'qwertyui', 'iloveyou', 'admin123', 'letmein1', 'welcome1', 'abc12345', '11111111', '00000000', 'football', 'baseball', 'sunshine', 'princess', 'dragon12', 'monkey12', 'master12', 'passw0rd', 'velocity', 'velocity1', 'velocity123'];
  var rules = {
    username: function (v) {   // small lowercase letters + numbers only, 3-16
      v = String(v || '');
      if (v.length < 3) return 'At least 3 characters';
      if (v.length > 16) return 'At most 16 characters';
      if (!/^[a-z0-9]+$/.test(v)) return 'Only lowercase letters and numbers (no symbols or spaces)';
      return '';
    },
    displayName: function (v) {   // capitals and common symbols are fine; no emoji, accents, control characters or < > " \ /
      v = String(v || '');
      if (v.length < 2) return 'At least 2 characters';
      if (v.length > 20) return 'At most 20 characters';
      if (v !== v.trim() || /\s{2,}/.test(v)) return 'No extra spaces at the start, end or in a row';
      if (!/^[A-Za-z0-9 _\-.!?*~+&#$%^=()'@:,]+$/.test(v)) return 'Letters, numbers, spaces and simple symbols only (no emoji or special characters)';
      return '';
    },
    email: function (v) {   // a real, reachable-looking address (the login address is a private one made from the username)
      v = String(v || '').trim();
      if (!v) return 'Enter your email';
      if (v.length > 254) return 'That email is too long';
      if (!/^[^\s@<>"',;:\\]+@[^\s@<>"',;:\\]+\.[^\s@<>"',;:\\.]{2,}$/.test(v) || /\.\./.test(v)) return 'That does not look like an email address';
      if (v.toLowerCase().slice(-DOMAIN.length - 1) === '@' + DOMAIN.toLowerCase()) return 'Use your real email address';
      return '';
    },
    password: function (v) { v = String(v || ''); return v.length < 8 ? 'At least 8 characters' : v.length > 72 ? 'At most 72 characters' : ''; },
    /* strength: score 0-100 + level 0 bad / 1 mid / 2 good / 3 excellent (the bar and the word on the sign-up screen) */
    strength: function (pw, username) {
      pw = String(pw || ''); var L = pw.length, low = pw.toLowerCase(), pts = 0, why = [];
      if (!L) return { score: 0, level: 0, label: '', hint: 'Type a password' };
      pts += Math.min(L, 20) * 3;   // length is the main thing (max 60)
      var cls = (/[a-z]/.test(pw) ? 1 : 0) + (/[A-Z]/.test(pw) ? 1 : 0) + (/[0-9]/.test(pw) ? 1 : 0) + (/[^A-Za-z0-9]/.test(pw) ? 1 : 0);
      pts += (cls - 1) * 10;   // variety (max 30)
      var uniq = {}; for (var i = 0; i < L; i++) uniq[pw[i]] = 1;
      pts += Math.min(Object.keys(uniq).length, 10);   // distinct characters (max 10)
      if (/(.)\1{2,}/.test(pw)) { pts -= 12; why.push('Avoid repeating the same character'); }
      if (/(0123|1234|2345|3456|4567|5678|6789|abcd|bcde|cdef|qwer|wert|erty|asdf|sdfg|zxcv)/.test(low)) { pts -= 12; why.push('Avoid simple runs like 1234 or qwer'); }
      if (username && username.length >= 3 && low.indexOf(String(username).toLowerCase()) >= 0) { pts -= 25; why.push('Do not use your username in your password'); }
      var common = COMMON.indexOf(low) >= 0 || (L <= 12 && COMMON.some(function (c) { return low.indexOf(c) === 0; }));
      if (common) { pts = Math.min(pts, 15); why.push('That is a very common password'); }
      if (cls === 1) pts = Math.min(pts, 45);   // one kind of character can never be "good"
      if (L < 8) pts = Math.min(pts, 30);
      pts = Math.max(0, Math.min(100, Math.round(pts)));
      var level = pts < 40 ? 0 : pts < 60 ? 1 : pts < 80 ? 2 : 3;
      if (!why.length) why.push(level === 3 ? 'Strong password' : cls < 3 ? 'Mix uppercase, numbers and symbols, or make it longer' : 'Make it a bit longer to be safer');
      return { score: pts, level: level, label: ['Bad', 'Mid', 'Good', 'Excellent'][level], hint: why[0] };
    }
  };
  function isGuest() { return !!(me && me.is_anonymous); }
  function emailFor(username) { return String(username || '').trim().toLowerCase() + '@' + DOMAIN; }
  function recoveryEmail() { var m = me && me.user_metadata; return m && m.recovery_email || ''; }
  function displayName() { var m = me && me.user_metadata; return m && m.display_name || ''; }
  function refreshMe(fallback) { return sb.auth.getUser().then(function (g) { return g && g.data && g.data.user || fallback; }, function () { return fallback; }); }
  function usernameFree(name) {   // best effort: if profiles can not be read, the unique login address still protects against duplicates
    return safe(sb.from('profiles').select('id').eq('username', name).limit(1)).then(function (r) { return !(r.ok && Array.isArray(r.data) && r.data.length); });
  }
  function createAccount(o) {
    if (!enabled) return off();
    o = o || {}; var u = String(o.username || '').trim(), d = String(o.display || '').trim(), pw = String(o.password || ''), em = String(o.email || '').trim().toLowerCase(), bad;
    bad = rules.username(u) || rules.displayName(d) || (em || EMAIL_REQUIRED ? rules.email(em) : '') || rules.password(pw);
    if (bad) return Promise.resolve({ ok: false, error: bad, data: null });
    if (pw !== String(o.confirm === undefined ? pw : o.confirm)) return Promise.resolve({ ok: false, error: 'The passwords do not match', data: null });
    if (rules.strength(pw, u).level === 0) return Promise.resolve({ ok: false, error: 'That password is too weak. Make it longer or mix in numbers and symbols.', data: null });
    var taken = { ok: false, taken: true, error: 'That username is taken', data: null }, conf = { ok: false, error: 'Account creation needs "Confirm email" turned OFF in Supabase (Authentication > Providers > Email)', data: null };
    return usernameFree(u).then(function (free) {
      if (!free) return taken;
      var data = { display_name: d }; if (em) data.recovery_email = em;   // kept in the account's metadata; the login address stays the private one
      var call = isGuest() ? safe(sb.auth.updateUser({ email: emailFor(u), password: pw, data: data })) : safe(sb.auth.signUp({ email: emailFor(u), password: pw, options: { data: data } }));
      return call.then(function (r) {
        if (!r.ok) { if (/rate limit|too many requests|over_email/i.test(r.error)) r.error = 'Supabase hit its email sending limit. Wait about an hour and try again, or turn OFF "Confirm email" in Supabase (Authentication > Providers > Email) so no email is sent at all'; return /already|registered|exists/i.test(r.error) ? taken : r; }
        return refreshMe(r.data && (r.data.user || (r.data.session && r.data.session.user)) || me).then(function (fresh) {
          if (!fresh || fresh.is_anonymous || !fresh.email) return conf;   // the email change is still waiting for a confirmation that will never come
          me = fresh;
          return safe(sb.from('profiles').update({ username: u }).eq('id', me.id)).then(function (p) {
            if (p.ok) { myName = u; emit('profile', myName); }
            afterAuth(); emit('auth', me);
            return { ok: true, error: null, data: { user: me } };
          });
        });
      });
    });
  }
  function signIn(username, password) {
    if (!enabled) return off();
    var u = String(username || '').trim().toLowerCase();
    if (rules.username(u)) return Promise.resolve({ ok: false, error: 'Enter your username (lowercase letters and numbers)', data: null });
    if (!password) return Promise.resolve({ ok: false, error: 'Enter your password', data: null });
    return safe(sb.auth.signInWithPassword({ email: emailFor(u), password: String(password) })).then(function (r) {
      if (!r.ok) { if (/invalid|credentials|not found/i.test(r.error)) r.error = 'Wrong username or password'; return r; }
      return refreshMe(r.data && (r.data.user || (r.data.session && r.data.session.user)) || me).then(function (fresh) { me = fresh; afterAuth(); return { ok: true, error: null, data: { user: me } }; });
    });
  }
  function setDisplayName(name) {
    if (!enabled || !me) return off();
    name = String(name || '').trim(); var bad = rules.displayName(name);
    if (bad) return Promise.resolve({ ok: false, error: bad, data: null });
    return safe(sb.auth.updateUser({ data: { display_name: name } })).then(function (r) { if (r.ok) { return refreshMe(me).then(function (f) { me = f; emit('auth', me); return r; }); } return r; });
  }
  function signOut() {   // saves first, forgets this account's data on this device, then starts a fresh guest
    if (!enabled) return off();
    clearTimeout(saveT);
    return pushSave().then(function () { return safe(sb.auth.signOut()); }).then(function (r) {
      ['vel-best', 'vel-name'].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
      me = null; myName = ''; isdev = false; emit('dev', false); emit('signed-out', true);
      return sb.auth.signInAnonymously().then(function (a) { me = a.data && a.data.user || null; if (me) afterAuth(); return r; }, function () { return r; });
    });
  }

  /* a chart key is 'builtin:<slug>:<difficulty>' for the built-in test charts, or the chart's uuid for online charts */
  function submitScore(o) {
    if (!enabled || !me) return off();
    return safe(sb.rpc('submit_score', { p_key: o.key, p_score: o.score, p_accuracy: o.accuracy, p_combo: o.combo, p_rank: o.rank }));
  }
  function leaderboard(key, limit) {
    if (!enabled) return off();
    return safe(sb.from('leaderboard').select('username,score,accuracy,max_combo,rank').eq('chart_key', key).order('score', { ascending: false }).limit(limit || 20));
  }
  function songs() {   // official + community chart sets, shaped for VEL.setSongs()
    if (!enabled) return off();
    return safe(sb.from('chart_set_cards').select('*').order('created_at', { ascending: false }).limit(200));
  }

  /* charts + audio (devs write; everyone reads published ones). The chart JSON is checked with VelChart BEFORE it is sent. */
  var AUDIO_MAX = 25 * 1024 * 1024, MIME = { mp3: 'audio/mpeg', m4a: 'audio/mp4' };
  function audioExt(file) { var m = /\.(mp3|m4a)$/i.exec(file && file.name || ''); return m ? m[1].toLowerCase() : ''; }
  function createSet(o) {   // a new private draft; o = { title, artist, bpm, length_ms, accent, source }
    if (!enabled || !me) return off();
    var row = { title: String(o.title || '').trim(), artist: String(o.artist || '').trim(), bpm: o.bpm, length_ms: o.length_ms, source: o.source === 'custom' ? 'custom' : 'dev', author_id: me.id, status: 'draft' };
    if (o.accent) row.accent = o.accent;
    if (!row.title) return Promise.resolve({ ok: false, error: 'The song needs a title', data: null });
    return safe(sb.from('chart_sets').insert(row).select('id').single());
  }
  function saveChart(o) {   // o = { setId, difficulty (0-2), stars, data }  one chart per difficulty; saving again replaces it
    if (!enabled || !me) return off();
    var V = window.VelChart, v = V ? V.validate(o.data) : { ok: true };
    if (!v.ok) return Promise.resolve({ ok: false, error: 'The chart has problems: ' + v.errors.slice(0, 3).join('; '), data: null });
    if (!(o.difficulty >= 0 && o.difficulty <= 2)) return Promise.resolve({ ok: false, error: 'Difficulty must be Easy, Normal or Hard', data: null });
    return safe(sb.from('charts').upsert({ set_id: o.setId, difficulty: o.difficulty, stars: o.stars || 1, data: o.data }, { onConflict: 'set_id,difficulty' }).select('id').single());
  }
  function loadChart(chartId) { return enabled ? safe(sb.from('charts').select('id,set_id,difficulty,stars,note_count,data').eq('id', chartId).single()) : off(); }
  function uploadAudio(setId, file) {   // MP3 or M4A, at most 25 MB (the bucket enforces the same limits)
    if (!enabled || !me) return off();
    var ext = audioExt(file);
    if (!ext) return Promise.resolve({ ok: false, error: 'Only MP3 or M4A files', data: null });
    if (!file.size || file.size > AUDIO_MAX) return Promise.resolve({ ok: false, error: file.size ? 'The file is over 25 MB' : 'The file is empty', data: null });
    var path = setId + '/audio.' + ext;
    return safe(sb.storage.from('chart-audio').upload(path, file, { upsert: true, contentType: MIME[ext] })).then(function (r) {
      if (!r.ok) return r;
      return changed(safe(sb.from('chart_sets').update({ audio_path: path }).eq('id', setId).select('id'))).then(function (u) { return u.ok ? { ok: true, error: null, data: { path: path } } : u; });
    });
  }
  function downloadAudio(path) { return enabled && path ? safe(sb.storage.from('chart-audio').download(path)) : off(); }   // data = a Blob (decode it with Web Audio)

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

  window.VelCloud = { enabled: enabled, start: start, on: on, me: function () { return me; }, name: function () { return myName; }, dev: function () { return isdev; }, checkDev: checkDev, setStatus: setStatus, deleteSet: deleteSet, flags: flags, setFlag: setFlag, profile: profile, songs: songs, setUsername: setUsername, error: error, isGuest: isGuest, createAccount: createAccount, signIn: signIn, setDisplayName: setDisplayName, displayName: displayName, recoveryEmail: recoveryEmail, emailRequired: EMAIL_REQUIRED, rules: rules, signOut: signOut,
    createSet: createSet, saveChart: saveChart, loadChart: loadChart, uploadAudio: uploadAudio, downloadAudio: downloadAudio,
    submitScore: submitScore, leaderboard: leaderboard, chatRecent: chatRecent, chatSend: chatSend, chatListen: chatListen, pushSave: pushSave, pullSave: pullSave, scheduleSave: scheduleSave };
})();
