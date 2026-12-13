/* Scout Card Builder - team playbook: shared storage in Firebase (Google sign-in + Firestore).
   Off unless js/firebase-config.js sets SB.FIREBASE_CONFIG and the page is opened from its web address.

   Signed in and on the team list: SB.store works on the team cache (localStorage TEAM_KEY).
   Every save is compared, item by item (card, script, Run Book drawing, opponent, scout data),
   with what the cloud last had; only the changed items are sent. Other coaches' changes arrive live.
   The browser's own cards stay untouched under the old key (store.LOCAL_KEY).
   Firestore: one collection per kind, one document per item {j: JSON text, u: time, by: coach};
   'team/config' {admins:[emails], coaches:[emails]}; 'trash' keeps deleted cards for restoring. */
(function (SB) {
  'use strict';
  var TEAM_KEY = 'scoutCardBuilder.team.v1';
  var SYNC_KEY = 'scoutCardBuilder.team.synced';
  var MODE_KEY = 'scoutCardBuilder.mode';
  var SDK = 'https://www.gstatic.com/firebasejs/13.5.0/';
  var LISTS = ['plays', 'scripts', 'runbook', 'opponents', 'formations', 'marks'];
  var SINGLES = ['aliases', 'importMap', 'importDefaults'];
  var KINDS = LISTS.concat(['scout', 'shared']);
  var TRASHED = { plays: 1, scripts: 1, runbook: 1, formations: 1 };

  /* state: off | loading | signedOut | checking | denied | ready | error */
  var cloud = SB.cloud = { state: 'off', user: null, role: null, team: null, pending: 0, failed: 0, backend: null };

  /* ---------------- small helpers ---------------- */
  function hash(s) {   // cyrb53: short fingerprint of an item's JSON
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0, ch; i < s.length; i++) {
      ch = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  function me() { return cloud.user ? (cloud.user.name || cloud.user.email) : ''; }
  cloud.isTeam = function () { return cloud.state === 'ready'; };

  /* local items of a kind, as {id: item} */
  function localItems(kind) {
    var d = SB.store.data, m = {};
    if (LISTS.indexOf(kind) >= 0) (d[kind] || []).forEach(function (x) { if (x && x.id) m[x.id] = x; });
    else if (kind === 'scout') Object.keys(d.scout || {}).forEach(function (k) { if (d.scout[k]) m[k] = d.scout[k]; });
    else SINGLES.forEach(function (k) { if (d[k] != null) m[k] = d[k]; });
    return m;
  }
  function putLocal(kind, id, val) {
    var d = SB.store.data;
    if (LISTS.indexOf(kind) >= 0) {
      var arr = d[kind], i = arr.findIndex(function (x) { return x.id === id; });
      if (i >= 0) arr[i] = val;
      else if (kind === 'plays') arr.unshift(val);
      else arr.push(val);
      if (kind === 'opponents') arr.sort(function (a, b) { return String(a.name).localeCompare(b.name); });
    } else if (kind === 'scout') d.scout[id] = val;
    else d[id] = val;
  }
  function removeLocal(kind, id) {
    var d = SB.store.data;
    if (LISTS.indexOf(kind) >= 0) d[kind] = d[kind].filter(function (x) { return x.id !== id; });
    else if (kind === 'scout') delete d.scout[id];
  }

  /* ---------------- sync state ---------------- */
  var synced = {};   // kind -> id -> hash of what the cloud has
  var mem = {};      // kind -> id -> JSON of what the cloud has (only for trashable kinds; memory only)
  var loaded = {};   // kind -> first full snapshot arrived
  var unsub = [];
  function resetSync() { synced = {}; mem = {}; loaded = {}; KINDS.forEach(function (k) { synced[k] = {}; mem[k] = {}; }); }
  resetSync();
  function loadSynced(project) {
    resetSync();
    try {
      var o = JSON.parse(localStorage.getItem(SYNC_KEY) || 'null');
      if (o && o.project === project) KINDS.forEach(function (k) { synced[k] = o.synced[k] || {}; });
    } catch (e) { /* start fresh */ }
    // what the cache holds and the cloud had at last sync -> remember it for the trash
    KINDS.forEach(function (k) {
      if (!TRASHED[k]) return;
      var m = localItems(k);
      Object.keys(m).forEach(function (id) { var j = JSON.stringify(m[id]); if (synced[k][id] === hash(j)) mem[k][id] = j; });
    });
  }
  var saveSyncT = null;
  function saveSynced() {
    clearTimeout(saveSyncT);
    saveSyncT = setTimeout(function () {
      try { localStorage.setItem(SYNC_KEY, JSON.stringify({ project: cloud.project, synced: synced })); } catch (e) { /* ignore */ }
    }, 300);
  }

  /* ---------------- incoming changes ---------------- */
  var changed = { kinds: {}, plays: {}, by: {} }, refreshT = null;
  function noteChange(kind, id, by) {
    changed.kinds[kind] = 1;
    if (kind === 'plays') changed.plays[id] = 1;
    if (by && by !== me()) changed.by[by] = 1;
    clearTimeout(refreshT);
    refreshT = setTimeout(function () {
      var c = changed; changed = { kinds: {}, plays: {}, by: {} };
      SB.store.save(true);
      if (SB.app && SB.app.refresh) SB.app.refresh(c);
    }, 250);
  }

  /* one listener batch: [{type:'added'|'modified'|'removed', id, data}] ; full = true on the first complete snapshot */
  function applyRemote(kind, changes, full, allIds) {
    var s = synced[kind], local = localItems(kind);
    changes.forEach(function (ch) {
      var id = ch.id, cur = local[id], curH = cur != null ? hash(JSON.stringify(cur)) : null;
      var localEdited = cur != null && curH !== s[id];       // changed here and not sent yet: keep ours
      if (ch.type === 'removed') {
        if (localEdited) return;
        if (cur != null) { removeLocal(kind, id); noteChange(kind, id); }
        delete s[id]; delete mem[kind][id];
        return;
      }
      var j = ch.data && ch.data.j;
      if (typeof j !== 'string') return;
      var h = hash(j);
      if (s[id] === h && !localEdited) return;              // already have it
      if (localEdited && curH !== h) return;
      var val;
      try { val = JSON.parse(j); } catch (e) { return; }
      putLocal(kind, id, val);
      s[id] = h; if (TRASHED[kind]) mem[kind][id] = j;
      noteChange(kind, id, ch.data.by);
    });
    if (full) {
      // deleted by another coach while this browser was away
      Object.keys(s).forEach(function (id) {
        if (allIds[id]) return;
        var cur = local[id];
        if (cur == null || hash(JSON.stringify(cur)) === s[id]) {
          if (cur != null) { removeLocal(kind, id); noteChange(kind, id); }
          delete s[id]; delete mem[kind][id];
        }
      });
      loaded[kind] = true;
    }
    saveSynced();
    if (full && KINDS.every(function (k) { return loaded[k]; })) {
      setState('ready');
      schedulePush(10);
    }
  }

  /* ---------------- outgoing changes ---------------- */
  var pushT = null;
  function schedulePush(ms) {
    if (!cloud.backend || !cloud.user) return;
    clearTimeout(pushT);
    pushT = setTimeout(push, ms == null ? 800 : ms);
    updatePill();
  }
  cloud.flush = function () { clearTimeout(pushT); return push(); };

  function push() {
    pushT = null;
    if (cloud.state !== 'ready') return Promise.resolve();
    var B = cloud.backend, jobs = [], who = me(), now = Date.now(), touched = false;
    KINDS.forEach(function (kind) {
      if (!loaded[kind]) return;
      var m = localItems(kind), s = synced[kind];
      Object.keys(m).forEach(function (id) {
        var it = m[id], j = JSON.stringify(it), h = hash(j);
        if (s[id] === h) return;
        if (TRASHED[kind] && it && typeof it === 'object') {
          it.updatedBy = who;
          if (!it.createdBy) it.createdBy = who;
          j = JSON.stringify(it); h = hash(j); touched = true;
        }
        s[id] = h; if (TRASHED[kind]) mem[kind][id] = j;
        jobs.push(job(B.set(kind, id, { j: j, u: now, by: who }), kind, id));
      });
      Object.keys(s).forEach(function (id) {
        if (m[id] != null || kind === 'shared') return;
        var old = mem[kind][id];
        delete s[id]; delete mem[kind][id];
        if (old) jobs.push(job(B.set('trash', kind + '__' + id, { j: old, kind: kind, u: now, by: who }), 'trash', id));
        jobs.push(job(B.del(kind, id), kind, id, true));
      });
    });
    if (touched) SB.store.save(true);
    if (!jobs.length) { updatePill(); return Promise.resolve(); }
    saveSynced();
    cloud.pending += jobs.length; updatePill();
    return Promise.all(jobs);

    function job(p, kind, id, isDel) {
      return Promise.resolve(p).then(function () {
        cloud.pending--; cloud.failed = 0; updatePill();
      }, function (e) {
        cloud.pending--; cloud.failed++;
        console.warn('Team save failed', kind, id, e);
        if (!isDel && synced[kind]) delete synced[kind][id];   // try again on the next save
        saveSynced(); updatePill();
        if (cloud.failed === 1) SB.toast('Could not save to the team playbook (' + ((e && e.code) || 'no connection') + '). It stays on this computer and will try again.', 6000);
        clearTimeout(retryT); retryT = setTimeout(function () { schedulePush(0); }, 30000);
      });
    }
  }
  var retryT = null;

  /* ---------------- entering / leaving team mode ---------------- */
  function enterTeam() {
    try { localStorage.setItem(MODE_KEY, 'team'); } catch (e) { /* ignore */ }
    SB.store.useKey(TEAM_KEY);
    loadSynced(cloud.project);
    KINDS.forEach(function (kind) {
      var first = true;
      unsub.push(cloud.backend.listen(kind, function (changes, allIds, fromCache) {
        var full = first && !fromCache;
        if (full) first = false;
        applyRemote(kind, changes, full, allIds);
      }, listenError));
    });
    unsub.push(cloud.backend.listenDoc('team', 'config', function (data) {
      cloud.team = data || { admins: [], coaches: [] };
      if (SB.app && SB.app.refresh) SB.app.refresh({ kinds: { team: 1 }, plays: {}, by: {} });
    }, function () { /* coaches can read it; ignore */ }));
    if (SB.app && SB.app.refresh) SB.app.refresh({ kinds: { all: 1 }, plays: {}, by: {}, switched: true });
  }
  function leaveTeam(why) {
    unsub.forEach(function (f) { try { f(); } catch (e) { /* ignore */ } });
    unsub = [];
    clearTimeout(pushT);
    resetSync();
    if (SB.store.key() !== SB.store.LOCAL_KEY) {
      SB.store.useKey(SB.store.LOCAL_KEY);
      if (SB.app && SB.app.refresh) SB.app.refresh({ kinds: { all: 1 }, plays: {}, by: {}, switched: true });
    }
    if (why !== 'denied') try { localStorage.removeItem(MODE_KEY); } catch (e) { /* ignore */ }
  }
  function listenError(e) {
    console.warn('Team playbook listener', e);
    if (e && e.code === 'permission-denied') { leaveTeam('denied'); setState('denied'); }
    else setState('error');
  }

  /* who is this coach on the team list? */
  function checkTeam() {
    setState('checking');
    var B = cloud.backend, email = cloud.user.email;
    return B.getDoc('team', 'config').then(function (cfg) {
      if (!cfg) {
        // first sign-in of the head coach (named in the security rules) creates the team list
        cfg = { admins: [email], coaches: [] };
        return B.setDoc('team', 'config', cfg).then(function () { return cfg; });
      }
      return cfg;
    }).then(function (cfg) {
      cloud.team = cfg;
      cloud.role = (cfg.admins || []).indexOf(email) >= 0 ? 'head' : (cfg.coaches || []).indexOf(email) >= 0 ? 'coach' : 'head';
      setState('loading');
      enterTeam();
    }, function (e) {
      if (e && e.code === 'permission-denied') { leaveTeam('denied'); setState('denied'); }
      else { console.warn(e); leaveTeam('error'); setState('error'); }
    });
  }

  /* ---------------- public actions ---------------- */
  cloud.signIn = function () {
    if (!cloud.backend) return;
    cloud.backend.signIn().catch(function (e) {
      if (e && /popup-closed|cancelled-popup/.test(e.code || '')) return;
      alert('Google sign-in did not finish: ' + ((e && (e.message || e.code)) || e));
    });
  };
  cloud.signOut = function () {
    if (!cloud.backend) return;
    var go = function () { cloud.backend.signOut(); };
    if (cloud.pending) cloud.flush().then(go, go); else go();
  };
  cloud.setTeamList = function (cfg) { return cloud.backend.setDoc('team', 'config', cfg); };
  cloud.trashList = function () { return cloud.backend.listTrash(40); };
  cloud.restore = function (t) {
    var val = JSON.parse(t.j);
    putLocal(t.kind, val.id, val);
    SB.store.save(true);
    return cloud.backend.del('trash', t.id);
  };
  /* copy this browser's own cards (made before signing in) into the team playbook */
  cloud.localCounts = function () {
    var d = SB.store.readKey(SB.store.LOCAL_KEY);
    // only what is not in the team playbook yet
    function missing(kind) {
      if (!d) return 0;
      var have = {}; (SB.store.data[kind] || []).forEach(function (x) { have[x.id] = 1; });
      return d[kind].filter(function (x) { return !have[x.id]; }).length;
    }
    return { plays: missing('plays'), scripts: missing('scripts'), runbook: missing('runbook') };
  };
  cloud.copyLocalToTeam = function () {
    var d = SB.store.readKey(SB.store.LOCAL_KEY);
    if (!d) return 0;
    SB.store.importJSON(JSON.stringify({ data: d }), 'merge');
    // the merge keeps the team's own Hudl matches; add the ones only this browser had
    ['formation', 'play'].forEach(function (k) {
      var t = SB.store.data.aliases[k], mine = d.aliases[k] || {};
      Object.keys(mine).forEach(function (n) { if (!(n in t)) t[n] = mine[n]; });
    });
    if (!SB.store.data.importMap && d.importMap) SB.store.data.importMap = d.importMap;
    SB.store.save(true);
    return SB.store.lastMergeCount || 0;
  };

  /* ---------------- status pill in the top bar ---------------- */
  function setState(s) {
    var was = cloud.state;
    cloud.state = s; updatePill();
    if (was !== s && SB.app && SB.app.refresh && SB.app.play) SB.app.refresh({ kinds: { team: 1 }, plays: {}, by: {} });   // Settings shows the new status
  }
  function updatePill() {
    var b = document.getElementById('cloudBtn');
    if (!b) return;
    var st = cloud.state, txt = '', cls = '';
    if (st === 'off') { b.hidden = true; return; }
    b.hidden = false;
    if (st === 'signedOut') { txt = 'Sign in to team'; cls = 'out'; }
    else if (st === 'denied') { txt = 'Not on team list'; cls = 'bad'; }
    else if (st === 'error') { txt = 'Team: offline'; cls = 'bad'; }
    else if (st !== 'ready') { txt = 'Connecting...'; }
    else if (cloud.failed) { txt = 'Not saved - retrying'; cls = 'bad'; }
    else if (cloud.pending || pushT && SB.store.key() === TEAM_KEY && hasUnsent()) { txt = 'Saving...'; cls = 'busy'; }
    else { txt = 'Team ✓ saved'; cls = 'ok'; }
    b.textContent = txt;
    b.className = 'cloud-pill ' + cls;
    b.title = cloud.user ? 'Signed in as ' + cloud.user.email : 'Share cards with the other coaches';
  }
  function hasUnsent() {
    return KINDS.some(function (kind) {
      if (!loaded[kind]) return false;
      var m = localItems(kind), s = synced[kind];
      return Object.keys(m).some(function (id) { return s[id] !== hash(JSON.stringify(m[id])); }) ||
        (kind !== 'shared' && Object.keys(s).some(function (id) { return m[id] == null; }));
    });
  }
  cloud.updatePill = updatePill;

  /* ---------------- Firebase backend ---------------- */
  function loadScript(src) {
    return new Promise(function (ok, bad) {
      var s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = function () { bad(new Error('Could not load ' + src)); };
      document.head.appendChild(s);
    });
  }
  function firebaseBackend(fb, cfg) {
    var app = fb.initializeApp(cfg), auth = app.auth(), db = app.firestore();
    function col(kind) { return db.collection(kind); }
    return {
      project: cfg.projectId,
      onAuth: function (fn) { return auth.onAuthStateChanged(function (u) { fn(u ? { email: String(u.email || '').toLowerCase(), name: u.displayName || '', uid: u.uid } : null); }); },
      signIn: function () {
        var prov = new fb.auth.GoogleAuthProvider();
        prov.setCustomParameters({ prompt: 'select_account' });
        return auth.signInWithPopup(prov).catch(function (e) {
          if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) return auth.signInWithRedirect(prov);
          throw e;
        });
      },
      signOut: function () { return auth.signOut(); },
      listen: function (kind, fn, err) {
        return col(kind).onSnapshot(function (snap) {
          if (snap.metadata.hasPendingWrites) {
            // our own writes echo back first; only take changes made elsewhere
            var others = snap.docChanges().filter(function (c) { return !c.doc.metadata.hasPendingWrites; });
            if (!others.length) return;
            fn(others.map(conv), null, true);
            return;
          }
          var all = {};
          snap.docs.forEach(function (d) { all[d.id] = 1; });
          fn(snap.docChanges().map(conv), all, snap.metadata.fromCache);
        }, err);
        function conv(c) { return { type: c.type, id: c.doc.id, data: c.doc.data() }; }
      },
      listenDoc: function (kind, id, fn, err) {
        return col(kind).doc(id).onSnapshot(function (d) { fn(d.exists ? d.data() : null); }, err);
      },
      getDoc: function (kind, id) { return col(kind).doc(id).get().then(function (d) { return d.exists ? d.data() : null; }); },
      setDoc: function (kind, id, data) { return col(kind).doc(id).set(data); },
      set: function (kind, id, data) { return col(kind).doc(id).set(data); },
      del: function (kind, id) { return col(kind).doc(id).delete(); },
      listTrash: function (n) {
        return col('trash').orderBy('u', 'desc').limit(n).get().then(function (q) {
          return q.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; });
        });
      }
    };
  }

  /* hook a backend in (the real Firebase one, or a stand-in for testing) */
  cloud.attach = function (backend) {
    cloud.backend = backend;
    cloud.project = backend.project;
    SB.store.onSave = function () { if (cloud.state === 'ready') schedulePush(); };
    backend.onAuth(function (u) {
      if (u && cloud.user && u.uid === cloud.user.uid && cloud.state === 'ready') return;
      if (!u) { cloud.user = null; cloud.role = null; cloud.team = null; leaveTeam('signout'); setState('signedOut'); return; }
      cloud.user = u;
      checkTeam();
    });
  };

  cloud.init = function () {
    var cfg = SB.FIREBASE_CONFIG;
    if (!cfg || !/^https?:$/.test(location.protocol)) { setState('off'); return; }
    // came back signed in last time: start on the team cache so the page doesn't flash this browser's own cards
    try { if (localStorage.getItem(MODE_KEY) === 'team') SB.store.setKey(TEAM_KEY); } catch (e) { /* ignore */ }
    setState('loading');
    loadScript(SDK + 'firebase-app-compat.js')
      .then(function () { return Promise.all([loadScript(SDK + 'firebase-auth-compat.js'), loadScript(SDK + 'firebase-firestore-compat.js')]); })
      .then(function () { cloud.attach(firebaseBackend(window.firebase, cfg)); })
      .catch(function (e) {
        console.warn(e);
        setState('error');
        if (SB.store.key() === TEAM_KEY) SB.toast('Can\'t reach the team playbook - showing the cards saved on this computer. Changes will not be shared until you are back online.', 7000);
      });
  };

  window.addEventListener('beforeunload', function (e) {
    if (cloud.state === 'ready' && (cloud.pending || hasUnsent())) { cloud.flush(); e.preventDefault(); e.returnValue = ''; }
  });
})(window.SB = window.SB || {});
