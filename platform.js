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
  let fb = null;
  async function firebase() {
    if (fb) return fb;
    const V = "10.12.2";
    const [app, auth, db] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-database.js`),
    ]);
    const a = app.initializeApp(FIREBASE_CONFIG);
    await auth.signInAnonymously(auth.getAuth(a));
    fb = { D: db, db: db.getDatabase(a) };
    return fb;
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
      firebase().then(({ D, db }) => {
        const me = D.ref(db, "presence/" + PEER);
        D.onDisconnect(me).remove();
        send = () => D.set(me, JSON.parse(JSON.stringify(mine))).catch(() => {});
        send();
        D.onValue(D.ref(db, "presence"), (s) => {
          const v = s.val() || {}, next = new Map(), joined = [], left = [];
          for (const id in v) if (id !== PEER) { const p = asPeer(id, v[id]); next.set(id, p); if (!peers.has(id)) joined.push(p); }
          for (const [id, p] of peers) if (!next.has(id)) left.push(p);
          peers = next; deliver(joined, left);
        });
      }).catch((e) => console.warn("Firebase:", e));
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
    return {
      collection(name) { return name === "chat" ? chat : empty; },
      doc(path) { return path.startsWith("inv/") ? doc(path) : { get: () => Promise.resolve(snapOf(path, null)), set: () => Promise.resolve(), delete: () => Promise.resolve() }; },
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

  const caps = { room: makeRoom(), db: makeDb(), user, dictation: makeDictation() };
  window.claude = { use: (name) => Promise.resolve(caps[name] ?? null) };
}
