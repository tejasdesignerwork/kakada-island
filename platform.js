// Off Claude (GitHub Pages / any web host) this file stands in for Claude's
// built-in sharing: live crabs ("room"), saved chat & treasures ("db"),
// who you are ("user") and speech-to-text ("dictation").
// With FIREBASE_CONFIG set it uses Firebase; without it, a same-browser demo.
import { FIREBASE_CONFIG } from "./config.js";

const ON_CLAUDE = /claude/i.test(location.hostname);
if (!ON_CLAUDE) {
  window.__kakadaShim = true;
  const rand = () => Math.random().toString(36).slice(2, 11);
  const ls = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  const deviceId = ls.get("kakada_uid") || (ls.set("kakada_uid", "d_" + rand()), ls.get("kakada_uid"));
  const PEER = rand();

  const snapOf = (id, data) => ({ id, exists: data != null, data: () => (data == null ? undefined : data), metadata: { fromCache: false, hasPendingWrites: false } });
  const querySnap = (docs) => ({ docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: { fromCache: false, hasPendingWrites: false } });

  // ───────── backend: Firebase Realtime Database ─────────
  let fbP = null;
  function firebase() {
    if (fbP) return fbP;
    const V = "10.12.2";
    fbP = Promise.all([
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-database.js`),
    ]).then(async ([app, auth, db]) => {
      const a = app.initializeApp(FIREBASE_CONFIG);
      await auth.signInAnonymously(auth.getAuth(a));
      return { D: db, db: db.getDatabase(a) };
    });
    fbP.catch((e) => { console.warn("Firebase:", e); fbP = null; });
    return fbP;
  }

  // ───────── room (live presence) ─────────
  function makeRoom() {
    let mine = {}; const handlers = []; let peers = new Map();
    const deliver = (joined = [], left = []) => {
      const list = [...peers.values(), { peer: PEER, by: deviceId, isMe: true, sameTab: true, kind: "viewer", guest: false, presence: mine, updatedAt: Date.now() }];
      handlers.forEach((h) => h({ peers: list, joined, left, updated: [] }));
    };
    const asPeer = (id, presence) => ({ peer: id, by: null, isMe: false, sameTab: false, kind: "viewer", guest: false, presence: presence || {}, updatedAt: Date.now() });
    let send = () => {};
    if (FIREBASE_CONFIG) {
      // One slot per crab (presence/<crab>), so reloads overwrite instead of leaving ghosts.
      const CRAB_IDS = ["krithya", "mahek", "ritika"], STALE = 15000;
      let fbx = null, slot = null, offset = 0, raw = {};
      const myCrab = () => (typeof mine.c === "string" && CRAB_IDS.includes(mine.c) ? mine.c : null);
      const recompute = () => {
        const now = Date.now() + offset, next = new Map(), joined = [], left = [];
        for (const id of CRAB_IDS) {
          const v = raw[id];
          if (!v || v.c !== id || id === myCrab() || !(now - (+v.t || 0) < STALE)) continue;
          const p = asPeer(id, v); next.set(id, p); if (!peers.has(id)) joined.push(p);
        }
        for (const [id, p] of peers) if (!next.has(id)) left.push(p);
        peers = next; deliver(joined, left);
      };
      const write = () => {
        if (!fbx) return;
        const { D, db } = fbx, c = myCrab();
        if (slot && slot !== c) { const old = D.ref(db, "presence/" + slot); D.onDisconnect(old).cancel().catch(() => {}); D.remove(old).catch(() => {}); slot = null; }
        if (!c) return;
        const ref = D.ref(db, "presence/" + c);
        if (slot !== c) { D.onDisconnect(ref).remove().catch(() => {}); slot = c; }
        D.set(ref, { ...JSON.parse(JSON.stringify(mine)), t: D.serverTimestamp() }).catch(() => {});
      };
      let lastSend = 0, pending = 0;
      send = () => { const now = Date.now(); if (now - lastSend > 90) { lastSend = now; write(); } else if (!pending) pending = setTimeout(() => { pending = 0; lastSend = Date.now(); write(); }, 100); };
      firebase().then((x) => {
        fbx = x; const { D, db } = x;
        D.onValue(D.ref(db, ".info/serverTimeOffset"), (s) => { offset = +s.val() || 0; });
        D.onValue(D.ref(db, ".info/connected"), (s) => { if (s.val() === true) { slot = null; write(); } });
        D.onValue(D.ref(db, "presence"), (s) => { raw = s.val() || {}; recompute(); });
        // tidy up old-style random-key entries left by earlier versions
        D.get(D.ref(db, "presence")).then((s) => { const v = s.val() || {}; for (const k in v) if (!CRAB_IDS.includes(k)) D.remove(D.ref(db, "presence/" + k)).catch(() => {}); }).catch(() => {});
        write();
      }).catch((e) => console.warn("Firebase:", e));
      setInterval(() => { write(); recompute(); }, 2000);
      addEventListener("pagehide", () => { if (fbx && slot) D_remove(); });
      const D_remove = () => { try { fbx.D.remove(fbx.D.ref(fbx.db, "presence/" + slot)); } catch {} };
    } else {
      const bc = new BroadcastChannel("kakada-demo"), seen = new Map();
      bc.onmessage = (e) => { const m = e.data; if (!m || m.peer === PEER) return; if (m.bye) { const p = peers.get(m.peer); if (p) { peers.delete(m.peer); deliver([], [p]); } return; } const isNew = !peers.has(m.peer); const p = asPeer(m.peer, m.presence); peers.set(m.peer, p); seen.set(m.peer, Date.now()); deliver(isNew ? [p] : [], []); };
      send = () => bc.postMessage({ peer: PEER, presence: mine });
      setInterval(() => { send(); const now = Date.now(); for (const [id, t] of seen) if (now - t > 4000) { const p = peers.get(id); seen.delete(id); peers.delete(id); if (p) deliver([], [p]); } }, 1000);
      addEventListener("pagehide", () => bc.postMessage({ peer: PEER, bye: true }));
    }
    return {
      presence(patch) { mine = { ...mine, ...patch }; for (const k in mine) if (mine[k] === null) delete mine[k]; send(); return Promise.resolve(); },
      onPeers(h) { handlers.push(h); setTimeout(() => deliver([], []), 0); return () => {}; },
      peers() { return [...peers.values()]; },
      emit() { return Promise.resolve(); }, on() { return () => {}; },
      connected: () => true, onConnection(h) { setTimeout(() => h(true), 0); return () => {}; },
    };
  }

  // ───────── db (chat history + treasures) ─────────
  function makeDb() {
    const local = !FIREBASE_CONFIG;
    const bc = local ? new BroadcastChannel("kakada-db") : null;
    const chatSubs = [];
    const chatList = () => (ls.get("kakada_chat") || []);
    const pushChat = () => { const docs = chatList().slice().sort((a, b) => b.t - a.t).slice(0, 40).map((m) => snapOf(m.id, m)); chatSubs.forEach((f) => f(querySnap(docs))); };
    if (bc) bc.onmessage = () => pushChat();
    const empty = { onSnapshot(f) { setTimeout(() => f(querySnap([])), 0); return () => {}; }, get: () => Promise.resolve(querySnap([])) };
    const chat = {
      orderBy() { return this; }, limit() { return this; },
      onSnapshot(f) {
        if (local) { chatSubs.push(f); setTimeout(pushChat, 0); return () => {}; }
        firebase().then(({ D, db }) => D.onValue(D.query(D.ref(db, "chat"), D.limitToLast(40)), (s) => { const v = s.val() || {}; const docs = Object.entries(v).map(([k, m]) => snapOf(k, m)).sort((a, b) => b.data().t - a.data().t); f(querySnap(docs)); })).catch(() => {});
        return () => {};
      },
      add(m) {
        if (local) { const l = chatList().concat({ ...m, id: rand() }).slice(-60); ls.set("kakada_chat", l); pushChat(); bc.postMessage(1); return Promise.resolve(); }
        return firebase().then(({ D, db }) => D.push(D.ref(db, "chat"), m));
      },
    };
    const doc = (path) => ({
      get() { if (local) return Promise.resolve(snapOf(path, ls.get("kakada_" + path))); return firebase().then(({ D, db }) => D.get(D.ref(db, path)).then((s) => snapOf(path, s.val()))); },
      set(v) { if (local) { ls.set("kakada_" + path, v); return Promise.resolve(); } return firebase().then(({ D, db }) => D.set(D.ref(db, path), v)); },
      delete() { return Promise.resolve(); },
      onSnapshot(f) { this.get().then(f); return () => {}; },
    });
    const claims = {
      onSnapshot(f) {
        if (local) { setTimeout(() => f(querySnap(Object.entries(ls.get("kakada_claimsdb") || {}).map(([k, v]) => snapOf(k, v)))), 0); return () => {}; }
        firebase().then(({ D, db }) => D.onValue(D.ref(db, "claims"), (s) => { const v = s.val() || {}; f(querySnap(Object.entries(v).map(([k, m]) => snapOf(k, m)))); }, () => f(querySnap([]))))
          .catch(() => f(querySnap([])));
        return () => {};
      },
    };
    const claimDoc = (path) => {
      const id = path.split("/")[1];
      return {
        get() { if (local) return Promise.resolve(snapOf(id, (ls.get("kakada_claimsdb") || {})[id])); return firebase().then(({ D, db }) => D.get(D.ref(db, path)).then((s) => snapOf(id, s.val()))); },
        set(v) { if (local) { const all = ls.get("kakada_claimsdb") || {}; all[id] = v; ls.set("kakada_claimsdb", all); return Promise.resolve(); } return firebase().then(({ D, db }) => D.set(D.ref(db, path), v)); },
        delete() { if (local) { const all = ls.get("kakada_claimsdb") || {}; delete all[id]; ls.set("kakada_claimsdb", all); return Promise.resolve(); } return firebase().then(({ D, db }) => D.remove(D.ref(db, path))); },
      };
    };
    return {
      collection(name) { return name === "chat" ? chat : name === "claims" ? claims : empty; },
      doc(path) { return path.startsWith("inv/") ? doc(path) : path.startsWith("claims/") ? claimDoc(path) : { get: () => Promise.resolve(snapOf(path, null)), set: () => Promise.resolve(), delete: () => Promise.resolve() }; },
    };
  }

  // ───────── user ─────────
  const user = {
    id: () => Promise.resolve(deviceId), isOwner: () => Promise.resolve(false), canEdit: () => Promise.resolve(false), can: () => Promise.resolve(null),
    me: () => Promise.resolve({ id: deviceId, name: "", avatarUrl: "", color: "#1fb7b0", email: null, isOwner: false, canEdit: false }),
    profiles: (ids) => Promise.resolve(Object.fromEntries([].concat(ids).map((i) => [i, { id: i, name: "", avatarUrl: "", color: "#1fb7b0", email: null, isMe: i === deviceId, guest: false, roles: null }]))),
    search: () => Promise.resolve([]),
  };

  // ───────── dictation via the browser's own speech recognition ─────────
  function makeDictation() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    let rec = null, stopRes = null; const P = [], F = [], S = [];
    const emit = (list, v) => list.forEach((f) => f(v));
    return {
      start() {
        return new Promise((res, rej) => {
          try {
            rec = new SR(); rec.lang = navigator.language || "en-US"; rec.interimResults = true; rec.continuous = true;
            rec.onstart = () => { emit(S, { state: "listening" }); res(); };
            rec.onresult = (e) => { let interim = ""; for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) emit(F, { text: " " + r[0].transcript.trim() }); else interim += r[0].transcript; } emit(P, { text: interim }); };
            rec.onerror = (e) => { const code = e.error === "not-allowed" || e.error === "service-not-allowed" ? "not_granted" : e.error === "no-speech" || e.error === "aborted" ? "stopped" : "upstream_error"; rej({ code }); };
            rec.onend = () => { emit(S, { state: "idle", reason: "stopped" }); rec = null; if (stopRes) { stopRes(); stopRes = null; } };
            emit(S, { state: "starting" }); rec.start();
          } catch (e) { rej({ code: "upstream_error" }); }
        });
      },
      stop() { return new Promise((r) => { if (!rec) return r(); stopRes = r; try { rec.stop(); } catch { r(); } }); },
      active: () => !!rec,
      onPartial(f) { P.push(f); return () => {}; }, onFinal(f) { F.push(f); return () => {}; }, onState(f) { S.push(f); return () => {}; },
    };
  }

  // ───────── voice: real walkie-talkie clips, one latest clip per crab ─────────
  // (stored under inv/_voice/<crab>, which the existing database rules already allow)
  function makeVoice() {
    if (!FIREBASE_CONFIG) {
      const bc = new BroadcastChannel("kakada-voice"), hs = [];
      bc.onmessage = (e) => hs.forEach((h) => h(e.data));
      return { send(clip) { bc.postMessage(clip); return Promise.resolve(); }, on(h) { hs.push(h); return () => {}; } };
    }
    const hs = []; let started = false;
    const listen = () => {
      if (started) return; started = true;
      firebase().then(({ D, db }) => {
        const seen = new Set(); let first = true;
        D.onValue(D.ref(db, "inv/_voice"), (s) => {
          const v = s.val() || {};
          for (const k in v) {
            const c = v[k]; if (!c || !c.id || seen.has(c.id)) continue;
            seen.add(c.id); if (!first) hs.forEach((h) => h(c));   // skip clips that were already there when we joined
          }
          first = false;
        });
      }).catch(() => {});
    };
    return {
      send(clip) { return firebase().then(({ D, db }) => D.set(D.ref(db, "inv/_voice/" + clip.c), { ...clip, t: D.serverTimestamp() })); },
      on(h) { hs.push(h); listen(); return () => {}; },
    };
  }

  const caps = { room: makeRoom(), db: makeDb(), user, dictation: makeDictation(), voice: makeVoice() };
  window.claude = { use: (name) => Promise.resolve(caps[name] ?? null) };
}
