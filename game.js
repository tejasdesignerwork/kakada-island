import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { buildSea, SURFACE, CAUSTIC_FN, U as SEA_U } from "./sea.js";

{
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const mobile = matchMedia("(pointer:coarse)").matches;
const TAU = Math.PI * 2;
const angLerp = (a, b, t) => a + ((((b - a + Math.PI) % TAU) + TAU) % TAU - Math.PI) * t;

// ───────── assets ─────────
const HOSTED = !!window.__kakadaShim;   // GitHub Pages / any host outside Claude
const A = (blob, local) => (HOSTED ? local : blob);
const FILES = {
  island: A("/_blob/4be9a6e636d7c5cdf60d29e90360b377", "assets/scene.glb"),
  krithya: A("/_blob/66d5530d0e82cc0798f4d67dc3f5e791", "assets/krithya.glb"),
  mahek: A("/_blob/693ccb8e26da5534ef21b894d055f232", "assets/mahek.glb"),
  ritika: A("/_blob/a3f42dd3ed336a164355bea34742eabf", "assets/ritika.glb"),
  house_1: A("/_blob/a6a213c15a602a4e05c035855ca2081c", "assets/house_1.glb"),
  house_2: A("/_blob/5d7278ae85777bbb63f251815bd83aa1", "assets/house_2.glb"),
  house_3: A("/_blob/16956d9e586b5f76a1faa55b10e432a4", "assets/house_3.glb"),
};

const S = 60, CRAB_S = 2.6, SEA_LVL = 1.15;
const CRABS = [
  { id: "krithya", name: "Krithya", color: "#ff7a1c", spot: [-0.05, 0.41], pitch: 1.75 },
  { id: "mahek", name: "Mahek", color: "#2f8cff", spot: [0, 0.425], pitch: 2.0 },
  { id: "ritika", name: "Ritika", color: "#e5212b", spot: [0.048, 0.41], pitch: 1.6 },
];
const byId = (id) => CRABS.find((c) => c.id === id);
const LOOT = [
  { id: "shell", icon: "🐚", name: "a shell", w: 40 }, { id: "star", icon: "⭐", name: "a starfish", w: 18 },
  { id: "glass", icon: "💎", name: "sea glass", w: 10 }, { id: "pearl", icon: "🦪", name: "a pearl", w: 7 },
  { id: "coin", icon: "🪙", name: "a gold coin", w: 4 }, { id: null, icon: "🏖️", name: "Just sand!", w: 30 },
];

// ───────── renderer ─────────
const canvas = $("game");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.6 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.2, 2500);
addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

// ───────── island scene (landing + land play) ─────────
const island = new THREE.Scene();
{ const fc = new THREE.Color("#d4eef5"); island.background = fc; island.fog = new THREE.Fog(fc, 140, 900); }
island.add(new THREE.HemisphereLight(0xffffff, 0xc9d8b0, 1.55));
{ const sun = new THREE.DirectionalLight(0xfff3dc, 1.7); sun.position.set(-30, 80, 50); island.add(sun); }
const sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color("#5fb3e6") }, mid: { value: new THREE.Color("#a6dbf2") }, hor: { value: new THREE.Color("#e3f5fa") } },
  vertexShader: "varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
  fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 hor; varying vec3 vD;
    void main(){ float y=vD.y; vec3 c=mix(hor,mid,smoothstep(0.0,0.2,y)); c=mix(c,top,smoothstep(0.2,0.8,y)); c=mix(c,hor,smoothstep(0.0,-0.08,y)); gl_FragColor=vec4(c,1.0);
    #include <colorspace_fragment>
    }`,
}));
island.add(sky);
const seaMat = new THREE.ShaderMaterial({
  fog: true,
  uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uT: { value: 0 }, cNear: { value: new THREE.Color("#45cfc3") }, cMid: { value: new THREE.Color("#22acc0") }, cFar: { value: new THREE.Color("#2a8fb8") } }]),
  vertexShader: `varying vec3 vW;
    #include <fog_pars_vertex>
    void main(){ vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
    }`,
  fragmentShader: `uniform float uT; uniform vec3 cNear; uniform vec3 cMid; uniform vec3 cFar; varying vec3 vW;
    #include <fog_pars_fragment>
    float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
    float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
    void main(){
      float d=length(vec2(vW.x/26.0, vW.z/31.0));
      vec3 c=mix(cNear,cMid,smoothstep(1.0,2.6,d)); c=mix(c,cFar,smoothstep(2.6,8.0,d));
      float w=n(vW.xz*0.06+vec2(uT*0.05,-uT*0.03))*0.6+n(vW.xz*0.18-vec2(uT*0.08,uT*0.05))*0.4;
      c*=0.93+0.12*w; c+=vec3(1.0)*step(0.82,n(vW.xz*0.9+uT*0.6))*step(0.6,w)*0.35;
      c=mix(c,vec3(1.0),smoothstep(1.25,0.95,d)*smoothstep(0.55,0.75,n(vW.xz*0.35+uT*0.2))*0.55);
      gl_FragColor=vec4(c,1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`,
});
{ const m = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), seaMat); m.position.y = SEA_LVL; island.add(m); }

// ───────── loading ─────────
const SIZES = { island: 734492, base: 773871, normal: 288000, ground: 213794, hground: 41537, land: 21617, krithya: 391388, mahek: 299136, ritika: 359320, house_1: 504580, house_2: 568112, house_3: 515496 };
const TOTAL = Object.values(SIZES).reduce((a, b) => a + b, 0);
const got = {};
const progress = (k, n) => { got[k] = n; const s = Object.values(got).reduce((a, b) => a + b, 0); const pc = Math.min(100, (s / TOTAL) * 100); $("bar").firstElementChild.style.width = pc + "%"; $("loadTxt").textContent = `Washing up on the island… ${Math.round(pc)}%`; };
const gl = new GLTFLoader();
{ const dl = new DRACOLoader(); dl.setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/"); gl.setDRACOLoader(dl); }
const loadGLB = (k) => new Promise((res, rej) => gl.load(FILES[k], res, (e) => progress(k, e.loaded), rej));
const loadTex = (url, k) => new Promise((res, rej) => new THREE.TextureLoader().load(url, (t) => { progress(k, SIZES[k]); res(t); }, undefined, rej));
const loadJSON = (url, k) => fetch(url).then((r) => { progress(k, SIZES[k]); return r.json(); });

// island ground map (scanned from the island mesh)
let G, gh, gt, LAND;
const decode = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
function cellH(i, j) { if (i < 0 || j < 0 || i >= G.nx || j >= G.nz) return null; const k = j * G.nx + i; return gt[k] ? gh[k] * G.scale * S : null; }
function landGround(x, z) {
  const u = (x / S - G.x0) / G.cs - 0.5, v = (z / S - G.z0) / G.cs - 0.5;
  const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
  const a = cellH(i, j), b = cellH(i + 1, j), c = cellH(i, j + 1), d = cellH(i + 1, j + 1);
  if (a == null || b == null || c == null || d == null) return cellH(Math.round(u), Math.round(v));
  if (Math.max(a, b, c, d) - Math.min(a, b, c, d) > 1.2) return cellH(Math.round(u), Math.round(v));
  return (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv;
}
function landType(x, z) { const i = Math.round((x / S - G.x0) / G.cs - 0.5), j = Math.round((z / S - G.z0) / G.cs - 0.5); return i < 0 || j < 0 || i >= G.nx || j >= G.nz ? 0 : gt[j * G.nx + i]; }

// ───────── crabs ─────────
const templates = {};
const shadowTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"); const g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, "rgba(10,30,35,.55)"); g.addColorStop(1, "rgba(10,30,35,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
const shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
function crabMaterial(src, u) {
  const m = src.clone(); m.roughness = 0.55; m.metalness = 0;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u); sh.uniforms.uSeaT = SEA_U.uT;
    sh.vertexShader = "uniform float uT; uniform float uWalk; uniform float uSnap; uniform float uPaddle; varying vec3 vCW; varying vec3 vCN;\n" + sh.vertexShader
      .replace("#include <begin_vertex>", `#include <begin_vertex>
      { float r = length(transformed.xz); float w = smoothstep(0.19, 0.44, r); float ang = atan(transformed.z, transformed.x);
        float ph = uT * (15.0 + 8.0 * uPaddle) + ang * 4.0;
        transformed.y += max(0.0, sin(ph)) * (0.05 + 0.05 * uPaddle) * uWalk * w;
        float sw = cos(ph) * (0.09 + 0.06 * uPaddle) * uWalk * w; float cs = cos(sw), sn = sin(sw);
        transformed.xz = vec2(cs * transformed.x - sn * transformed.z, sn * transformed.x + cs * transformed.z);
        transformed.y += sin(uT * 24.0 + sign(transformed.x) * 1.6) * 0.022 * uSnap * smoothstep(0.2, 0.36, transformed.z);
        transformed.y *= 1.0 + 0.035 * sin(uT * 2.4) * (1.0 - w) * (1.0 - uWalk); }`)
      .replace("#include <project_vertex>", `#include <project_vertex>
      { vec4 cw = modelMatrix * vec4(transformed, 1.0); vCW = cw.xyz; vCN = normalize(mat3(modelMatrix) * objectNormal); }`);
    sh.fragmentShader = "uniform float uSeaT; uniform float uCaus; varying vec3 vCW; varying vec3 vCN;\n" + CAUSTIC_FN + sh.fragmentShader.replace("#include <tonemapping_fragment>", `
      gl_FragColor.rgb += vec3(0.7,1.0,0.95) * caustic(vCW.xz * 0.17, uSeaT * 0.55) * uCaus * smoothstep(-0.2, 0.9, vCN.y);
      #include <tonemapping_fragment>`);
  };
  m.customProgramCacheKey = () => "crab-anim-3";
  return m;
}
function makeCrab(id, scene, underwater) {
  const u = { uT: { value: Math.random() * 10 }, uWalk: { value: 0 }, uSnap: { value: 0 }, uPaddle: { value: 0 }, uCaus: { value: underwater ? 0.22 : 0 } };
  const model = templates[id].clone(true);
  model.traverse((o) => { if (o.isMesh) o.material = crabMaterial(o.material, u); });
  model.scale.setScalar(CRAB_S);
  const pivot = new THREE.Group(); pivot.add(model);
  const tilt = new THREE.Group(); tilt.add(pivot);
  const root = new THREE.Group(); root.add(tilt);
  const shadow = new THREE.Mesh(shadowGeo, shadowMat); shadow.renderOrder = 1;
  scene.add(root); scene.add(shadow);
  let walk = 0, act = null, actT = 0;
  const up = new THREE.Vector3(0, 1, 0), qT = new THREE.Quaternion(), qY = new THREE.Quaternion(), nl = new THREE.Vector3();
  const C = {
    id, root, pivot, tilt, shadow, u, scene,
    setScene(sc, under) { C.scene.remove(root); C.scene.remove(shadow); sc.add(root); sc.add(shadow); C.scene = sc; u.uCaus.value = under ? 0.22 : 0; },
    play(a) { act = a; actT = 0; },
    update(dt, { moving = false, normal = null, swim = 0, groundY = null, yaw = 0, sink = 0 } = {}) {
      u.uT.value += dt;
      walk += ((moving || swim > 0.3 ? 1 : 0) - walk) * Math.min(1, dt * 10);
      u.uWalk.value = walk; u.uSnap.value = 0; u.uPaddle.value = Math.min(1, swim);
      const t = u.uT.value;
      if (normal) { qY.setFromAxisAngle(up, -yaw); nl.copy(normal).applyQuaternion(qY).lerp(up, Math.min(1, swim)).normalize(); qT.setFromUnitVectors(up, nl); tilt.quaternion.slerp(qT, Math.min(1, dt * 8)); }
      pivot.position.y = Math.abs(Math.sin(t * 15)) * 0.07 * walk * (1 - swim) + Math.sin(t * 2.2) * 0.03 * (1 - walk) - sink;
      pivot.rotation.set(-swim * 0.18 + Math.sin(t * 3) * 0.05 * swim, 0, Math.sin(t * 15) * 0.03 * walk * (1 - swim));
      if (act) {
        actT += dt;
        if (act === "hop") { const p = Math.min(1, actT / 0.55); pivot.position.y += Math.sin(Math.PI * p) * 1.7; if (p >= 1) act = null; }
        else if (act === "wave") { const k = Math.min(1, actT * 5, (1.6 - actT) * 5); pivot.rotation.z = Math.sin(actT * 11) * 0.28 * k; pivot.position.y += 0.15 * k; u.uSnap.value = k; if (actT > 1.6) act = null; }
        else if (act === "dig") { const k = Math.min(1, actT * 6, (1.4 - actT) * 6); pivot.rotation.x = 0.32 * k + Math.sin(actT * 34) * 0.04 * k; u.uSnap.value = k; u.uWalk.value = 0.6 * k; if (actT > 1.4) act = null; }
        else if (act === "snap") { u.uSnap.value = 1; if (actT > 0.8) act = null; }
        else if (act === "spin") { const p = Math.min(1, actT / 0.7); pivot.rotation.y = p * TAU; pivot.position.y += Math.sin(Math.PI * p) * 0.6; if (p >= 1) { act = null; pivot.rotation.y = 0; } }
      }
      const gy = groundY ?? root.position.y, hgt = Math.max(0, root.position.y - gy);
      shadow.position.set(root.position.x, gy + 0.07, root.position.z);
      shadow.scale.setScalar(CRAB_S * (1.15 + hgt * 0.06)); shadow.visible = root.visible && !sink;
    },
    dispose() { C.scene.remove(root); C.scene.remove(shadow); },
  };
  return C;
}

// ───────── tags, bubbles, toast ─────────
const tagEls = new Map();
function tagFor(key, crabId, extra = "") {
  let T = tagEls.get(key);
  if (!T) { const el = document.createElement("div"); el.className = "tag"; el.innerHTML = `<div class="bub"></div><div class="nm"></div>`; $("tags").appendChild(el); T = { el, bub: el.firstChild, nm: el.lastChild, timer: 0, text: "" }; tagEls.set(key, T); }
  const d = byId(crabId), txt = d.name + extra;
  if (T.text !== txt) { T.text = txt; T.nm.innerHTML = `${esc(d.name)}${extra ? `<small>${esc(extra)}</small>` : ""}`; T.nm.style.borderColor = d.color; }
  return T;
}
function dropTag(key) { const T = tagEls.get(key); if (T) { T.el.remove(); tagEls.delete(key); } }
function bubble(key, text, radio) {
  const T = tagEls.get(key); if (!T) return;
  T.bub.innerHTML = `<div class="bubble${radio ? " radio" : ""}">${esc(text)}</div>`;
  clearTimeout(T.timer); T.timer = setTimeout(() => (T.bub.innerHTML = ""), 4500 + text.length * 70);
}
const v3 = new THREE.Vector3();
function placeTag(T, obj, lift, show = true) {
  if (!show || !obj.visible) { T.el.style.display = "none"; return; }
  v3.setFromMatrixPosition(obj.matrixWorld); v3.y += lift; v3.project(camera);
  if (v3.z > 1 || Math.abs(v3.x) > 1.15 || Math.abs(v3.y) > 1.15) { T.el.style.display = "none"; return; }
  T.el.style.display = "flex";
  T.el.style.transform = `translate(${(v3.x * 0.5 + 0.5) * innerWidth}px,${(-v3.y * 0.5 + 0.5) * innerHeight}px) translate(-50%,-100%)`;
}
let toastT;
function toast(html, ms = 1800) { const t = $("toast"); t.innerHTML = html; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), ms); }

// ───────── sound: chimes, bonks, walkie-talkie crab voices ─────────
let AC = null;
const audio = () => { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === "suspended") AC.resume(); } catch { AC = null; } return AC; };
addEventListener("pointerdown", () => audio(), { once: true });
function tone(f, d = 0.12, type = "sine", v = 0.15, when = 0) { const a = audio(); if (!a) return; const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + when; o.type = type; o.frequency.setValueAtTime(f, t); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(g).connect(a.destination); o.start(t); o.stop(t + d); }
const chime = () => { tone(880, 0.12, "triangle", 0.12); tone(1320, 0.18, "triangle", 0.1, 0.08); };
const bonk = () => { tone(160, 0.2, "square", 0.12); tone(110, 0.25, "sine", 0.15, 0.05); };
function squelch() {
  const a = audio(); if (!a) return;
  const len = a.sampleRate * 0.16, buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); s.buffer = buf; f.type = "bandpass"; f.frequency.value = 2200; f.Q.value = 0.8; g.gain.value = 0.18;
  s.connect(f).connect(g).connect(a.destination); s.start();
  tone(1450, 0.07, "square", 0.05, 0.17);
}
let voices = [];
const loadVoices = () => { try { voices = speechSynthesis.getVoices(); } catch {} };
try { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; } catch {}
function crabVoice() {
  const en = voices.filter((v) => /^en/i.test(v.lang));
  for (const r of [/female/i, /samantha/i, /victoria/i, /karen/i, /tessa/i, /moira/i, /fiona/i, /zira/i, /veena/i, /aria/i, /jenny/i, /google us english/i, /google uk english female/i]) { const v = en.find((x) => r.test(x.name)); if (v) return v; }
  return en[0] || voices[0] || null;
}
function speakCrab(cid, text) {
  squelch();
  try {
    const u = new SpeechSynthesisUtterance(text);
    const v = crabVoice(); if (v) u.voice = v;
    u.pitch = byId(cid)?.pitch || 1.8; u.rate = 1.12; u.volume = 1;
    setTimeout(() => speechSynthesis.speak(u), 220);
    u.onend = () => tone(1450, 0.07, "square", 0.05);
  } catch {}
}

// ───────── worlds ─────────
let sea = null;          // underwater world
let active = island;     // scene drawn this frame
const zoneScene = (w) => (w === "sea" ? sea.scene : island);
const groundIn = (w, x, z) => (w === "sea" ? sea.groundAt(x, z) : landGround(x, z));

// dig holes + sand puffs (both worlds)
const fx = { holes: [], sand: [] };
const holeMat = new THREE.MeshBasicMaterial({ color: 0x8a6e46, transparent: true, opacity: 0.8, depthWrite: false });
const moundMat = new THREE.MeshStandardMaterial({ color: 0xe3d2a6, roughness: 1 });
const holeGeo = new THREE.CircleGeometry(0.85, 20).rotateX(-Math.PI / 2);
const moundGeo = new THREE.TorusGeometry(0.95, 0.26, 6, 20).rotateX(Math.PI / 2);
const puffGeo = new THREE.IcosahedronGeometry(0.1, 0);
function addHole(w, x, z, born = Date.now()) {
  const sc = zoneScene(w), y = groundIn(w, x, z); if (y == null) return;
  const g = new THREE.Group();
  const h = new THREE.Mesh(holeGeo, holeMat); h.position.y = 0.06; h.renderOrder = 2; g.add(h);
  const m = new THREE.Mesh(moundGeo, moundMat); m.scale.y = 0.55; m.position.y = 0.06; g.add(m);
  g.position.set(x, y, z); sc.add(g); fx.holes.push({ g, sc, born });
  for (let i = 0; i < 16; i++) { const p = new THREE.Mesh(puffGeo, moundMat); p.position.set(x, y + 0.3, z); sc.add(p); fx.sand.push({ m: p, sc, w, v: new THREE.Vector3((Math.random() - 0.5) * 3, 2 + Math.random() * 3, (Math.random() - 0.5) * 3), life: 1.4 }); }
  if (w === "sea") for (let i = 0; i < 6; i++) sea.bubble(x, y + 0.5, z, 0.12, 0.8);
}
function updateFx(dt) {
  for (let i = fx.sand.length - 1; i >= 0; i--) { const p = fx.sand[i]; p.life -= dt; p.v.y -= (p.w === "sea" ? 3 : 12) * dt; p.v.multiplyScalar(1 - dt * (p.w === "sea" ? 1.5 : 0.2)); p.m.position.addScaledVector(p.v, dt); if (p.life <= 0) { p.sc.remove(p.m); fx.sand.splice(i, 1); } }
  const now = Date.now();
  for (let i = fx.holes.length - 1; i >= 0; i--) { const h = fx.holes[i], age = (now - h.born) / 1000; if (age > 180) { h.sc.remove(h.g); fx.holes.splice(i, 1); } else if (age > 160) h.g.scale.setScalar((180 - age) / 20); }
}

// ───────── shared state ─────────
const net = { room: null, db: null, user: null, uid: null, owner: false, claims: {}, dict: null, best: {} };
const remotes = new Map();
async function connect() {
  const C = window.claude; if (!C?.use) return;
  C.use("user").then(async (u) => { if (!u) return; net.user = u; net.uid = await u.id().catch(() => null); net.owner = (await u.isOwner().catch(() => false)) || false; net.userReady = true; if (net.owner) $("reset").classList.remove("hide"); renderClaims(); tryAuto(); }).catch(() => {});
  C.use("dictation").then((d) => { if (d) { net.dict = d; wireDictation(d); } }).catch(() => {});
  C.use("voice").then((v) => { if (v && micOK()) { net.voice = v; v.on(gotClip); setupTalkButton(); } }).catch(() => {});
  C.use("db").then((db) => {
    if (!db) return; net.db = db;
    db.collection("claims").onSnapshot((s) => { net.claims = {}; s.docs.forEach((d) => (net.claims[d.id] = d.data())); if (!s.metadata?.fromCache) net.claimsReady = true; renderClaims(); tryAuto(); }, () => { net.claimsReady = true; tryAuto(); });
    db.collection("best").onSnapshot((s) => { net.best = {}; s.docs.forEach((d) => (net.best[d.id] = d.data())); }, () => {});
    db.collection("chat").orderBy("t", "desc").limit(40).onSnapshot((s) => {
      $("log").innerHTML = s.docs.slice().reverse().map((d) => { const m = d.data(), c = byId(m.c); return c ? `<div><b style="color:${c.color}">${esc(c.name)}</b> ${m.v ? "📻 " : ""}${esc(m.text)}</div>` : ""; }).join("");
      $("log").scrollTop = 1e6;
    }, () => {});
  }).catch(() => {});
  C.use("room").then((room) => {
    if (!room) return; net.room = room;
    room.onPeers((ch) => { for (const p of ch.left) dropRemote(p.peer); for (const p of ch.peers) if (!p.sameTab) applyPeer(p); renderWho(); }, () => {});
  }).catch(() => {});
}
function applyPeer(p) {
  const pr = p.presence || {};
  const cid = typeof pr.c === "string" && byId(pr.c) ? pr.c : null;
  let R = remotes.get(p.peer);
  if (!cid || !sea || (me && cid === me.id)) { if (R) dropRemote(p.peer); return; }
  if (R && R.cid !== cid) { dropRemote(p.peer); R = null; }
  const w = pr.w === "land" ? "land" : "sea";
  const x = +pr.x || 0, z = +pr.z || 0, gy = groundIn(w, x, z) ?? 0, y = Number.isFinite(+pr.y) ? +pr.y : gy, ry = +pr.ry || 0;
  if (!R) {
    R = { cid, w, crab: makeCrab(cid, zoneScene(w), w === "sea"), x, y, z, ry, cx: x, cy: y, cz: z, cry: ry, as: pr.as | 0, sayId: pr.say?.id, digId: pr.dig?.id };
    remotes.set(p.peer, R); tagFor("r:" + p.peer, cid);
  }
  if (R.w !== w) { R.crab.setScene(zoneScene(w), w === "sea"); R.w = w; R.cx = x; R.cz = z; R.cy = y; }
  Object.assign(R, { x, y, z, ry, m: !!pr.m, s: +pr.s || 0, wade: !!pr.wd });
  if ((pr.as | 0) !== R.as) { R.as = pr.as | 0; if (typeof pr.a === "string" && R.w === P.zone) R.crab.play(pr.a); }
  if (pr.say && pr.say.id !== R.sayId) {
    R.sayId = pr.say.id;
    const text = typeof pr.say.text === "string" ? pr.say.text.slice(0, 140) : "";
    if (text) {
      if (pr.say.v) { speakCrab(cid, text); if (R.w !== P.zone) toast(`📻 ${esc(byId(cid).name)}<small>${esc(text)}</small>`, 3500); }
      bubble("r:" + p.peer, text, !!pr.say.v); if (R.w === P.zone) R.crab.play("snap");
    }
  }
  if (pr.dig && pr.dig.id !== R.digId) { R.digId = pr.dig.id; addHole(pr.dig.w === "land" ? "land" : "sea", +pr.dig.x, +pr.dig.z); }
}
function dropRemote(peer) { const R = remotes.get(peer); if (R) { R.crab.dispose(); remotes.delete(peer); } dropTag("r:" + peer); }
function renderWho() {
  if (!me) return;
  const ids = [me.id, ...[...remotes.values()].map((r) => r.cid)];
  $("who").innerHTML = ids.map((id) => `<span style="border-color:${byId(id).color}">${esc(byId(id).name)}</span>`).join("");
}
let lastPres = "";
function sendPresence(force) {
  if (!net.room) return;
  const st = me ? { c: me.id, w: P.zone, x: +P.x.toFixed(2), y: +P.y.toFixed(2), z: +P.z.toFixed(2), ry: +P.ry.toFixed(2), m: P.moving ? 1 : 0, s: +P.swim.toFixed(2), wd: P.wade ? 1 : 0, a: P.a, as: P.as, say: P.say, dig: P.dig } : { c: null };
  const k = JSON.stringify(st);
  if (k === lastPres && !force) return;
  lastPres = k; net.room.presence(st).catch(() => {});
}

// ───────── landing ─────────
const landCrabs = {};
let me = null;
function claimState(id) { const c = net.claims[id]; if (!c || !c.uid || net.owner) return "free"; return c.uid === net.uid ? "mine" : "taken"; }
function renderClaims() {
  if (me) return;
  for (const d of CRABS) { const st = claimState(d.id), T = tagEls.get("land:" + d.id); if (!T) continue; tagFor("land:" + d.id, d.id, st === "mine" ? "you" : st === "taken" ? "taken" : ""); T.el.classList.toggle("taken", st === "taken"); }
  const mine = CRABS.find((d) => claimState(d.id) === "mine");
  if (HOSTED) { $("landNote").textContent = mine ? `Welcome back, ${mine.name}!` : "Pick your crab — it becomes yours for good."; return; }
  $("landNote").textContent = net.owner ? "You own this island, so you can play any crab without claiming it." : mine ? `Welcome back, ${mine.name}!` : net.db ? "Your first pick becomes your crab for good." : "";
}
function showLanding() {
  active = island;
  $("landing").classList.remove("hide"); $("hud").classList.add("hide");
  for (const d of CRABS) {
    if (!landCrabs[d.id]) landCrabs[d.id] = makeCrab(d.id, island, false);
    const c = landCrabs[d.id], x = d.spot[0] * S, z = d.spot[1] * S;
    c.root.visible = true; c.root.position.set(x, landGround(x, z) ?? 2, z); c.root.rotation.y = -x * 0.04;
    const T = tagFor("land:" + d.id, d.id); T.el.classList.add("pick"); T.el.onclick = () => pick(d.id);
  }
  for (const [, R] of remotes) R.crab.root.visible = false;
  renderClaims();
}
async function pick(id) {
  if (me || busy) return;
  const st = claimState(id);
  if (st === "taken") { toast("That crab belongs to someone else 🦀"); return; }
  goFull(); audio();
  if (st === "free" && net.db && net.uid && !net.owner && !HOSTED) {
    try { const ref = net.db.doc("claims/" + id), snap = await ref.get(); if (snap.exists && snap.data().uid && snap.data().uid !== net.uid) { toast("Someone just claimed that crab!"); return; } if (!snap.exists) await ref.set({ uid: net.uid, t: Date.now() }); } catch {}
  }
  remember(id);
  landCrabs[id].play("hop");
  transition(() => start(id));
}

// ───────── each friend goes straight to her own crab ─────────
// Send each friend her own link (…#krithya, …#mahek, …#ritika). The first open ties
// that crab to her Claude account; after that she lands straight in her crab every time.
const linkCrab = byId((location.hash || "").slice(1).toLowerCase()) ? (location.hash || "").slice(1).toLowerCase() : null;
const remembered = () => { try { const v = localStorage.getItem("kakada_crab"); return byId(v) ? v : null; } catch { return null; } };
function remember(id) { try { localStorage.setItem("kakada_crab", id); } catch {} }
let autoDone = false, autoTimer = 0;
function ensureClaim(id, tries = 0) {
  if (!net.db || !net.uid || !net.claimsReady) { if (tries < 20) setTimeout(() => ensureClaim(id, tries + 1), 500); return; }
  const c = net.claims[id];
  if (c && c.uid && c.uid !== net.uid && linkCrab !== id) return;   // someone else's (only her link can re-bind it)
  if (!c || c.uid !== net.uid) net.db.doc("claims/" + id).set({ uid: net.uid, t: Date.now() }).catch(() => {});
  for (const d of CRABS) if (d.id !== id && net.claims[d.id]?.uid === net.uid) net.db.doc("claims/" + d.id).delete().catch(() => {});
}
function autoGo(id, claim) {
  autoDone = true;
  $("hint").textContent = `Welcome back, ${byId(id).name}! Diving in…`;
  setTimeout(() => { if (!me && !busy) (claim ? pick(id) : (remember(id), transition(() => start(id)))); }, 1100);
}
function tryAuto() {
  if (autoDone || me || busy || !landReady) return;
  if (HOSTED) {
    if (linkCrab) return autoGo(linkCrab, false);                    // her personal link always works
    if (!net.claimsReady || !net.uid) return;
    const mine = CRABS.find((d) => net.claims[d.id]?.uid === net.uid);
    if (mine) return autoGo(mine.id, false);                          // already hers → straight in
    const r = remembered(); if (r && claimState(r) !== "taken") return autoGo(r, false);
    return;
  }
  if (net.owner) { if (linkCrab) autoGo(linkCrab, false); return; }       // you: links let you test any crab
  if (net.db && net.uid && net.claimsReady) {
    const mine = CRABS.find((d) => net.claims[d.id]?.uid === net.uid);
    if (mine) return autoGo(mine.id, false);
    if (linkCrab) { if (claimState(linkCrab) === "free") return autoGo(linkCrab, true); autoDone = true; toast("That crab already belongs to someone else 🦀"); }
    return;
  }
}
// if the account check never answers (outside viewer, offline), fall back to the link or this device's last crab
function autoFallback() { if (autoDone || me) return; const id = linkCrab || remembered(); if (id && claimState(id) !== "taken") autoGo(id, false); }
$("reset").onclick = async () => { if (!net.db || !net.owner) return; for (const d of CRABS) await net.db.doc("claims/" + d.id).delete().catch(() => {}); toast("Claims cleared — each friend picks again"); };

let busy = false, landReady = false;
function transition(fn) {
  busy = true; const ov = $("dive"); ov.classList.add("on");
  setTimeout(() => { fn(); setTimeout(() => { ov.classList.remove("on"); busy = false; }, 350); }, 800);
}

// ───────── play state ─────────
const P = { zone: "sea", x: 0, z: 0, y: 0, ry: 0, vy: 0, swim: 0, moving: false, wade: false, mode: "walk", t: 0, a: "", as: 0, say: null, dig: null };
let inv = {};
function start(id) {
  for (const d of CRABS) { const T = tagEls.get("land:" + d.id); if (T) { T.el.classList.remove("pick"); T.el.onclick = null; } dropTag("land:" + d.id); landCrabs[d.id].root.visible = false; landCrabs[d.id].shadow.visible = false; }
  const H = sea.houses[id];
  me = { id, crab: makeCrab(id, sea.scene, true) };
  tagFor("me", id);
  enterSea({ emerge: true });
  $("landing").classList.add("hide"); $("hud").classList.remove("hide");
  $("meDot").style.background = byId(id).color; $("meName").textContent = byId(id).name;
  inv = {}; renderInv();
  net.db?.doc("inv/" + id).get().then((s) => { if (s.exists) { inv = { ...s.data() }; renderInv(); } }).catch(() => {});
  sendPresence(true); renderWho();
  if (HOSTED) ensureClaim(id);
  for (const [, R] of remotes) R.crab.root.visible = true;
  setTimeout(() => toast(`Welcome home, ${esc(byId(id).name)}!<small>${mobile ? "Left thumb to walk · hold Swim to float · drag to look" : "WASD to walk · hold Space to swim · drag to look"}</small>`, 3800), 1600);
  void H;
}
function enterSea({ emerge = false } = {}) {
  const H = sea.houses[me.id];
  P.zone = "sea"; active = sea.scene; me.crab.setScene(sea.scene, true);
  if (emerge) {
    Object.assign(P, { x: H.start.x, z: H.start.z, y: sea.terrainAt(H.start.x, H.start.z), ry: Math.atan2(H.out.x - H.start.x, H.out.z - H.start.z), vy: 0, swim: 0, mode: "emerge", t: 0 });
    for (let i = 0; i < 20; i++) sea.bubble(H.door.x, sea.terrainAt(H.door.x, H.door.z) + 1, H.door.z, 0.2, 2.5);
    cam.yaw = P.ry; cam.pitch = 0.32; cam.mode = "fly"; cam.flyT = 0;
    camFrom.set(H.x + Math.sin(P.ry) * 26, H.top + 10, H.z + Math.cos(P.ry) * 26); lookFrom.set(H.x, H.top * 0.5, H.z);
  } else {
    // dropping down from the surface into the clearing
    Object.assign(P, { x: (Math.random() - 0.5) * 6, z: 6 + (Math.random() - 0.5) * 6, vy: -1, swim: 1, mode: "walk" });
    P.y = sea.groundAt(P.x, P.z) + 15;
    cam.mode = "snap"; cam.pitch = 0.35;
  }
  cam.tx = P.x; cam.ty = P.y + 1.4; cam.tz = P.z;
  refreshButtons(); sendPresence(true);
}
function enterLand() {
  P.zone = "land"; active = island; me.crab.setScene(island, false);
  const [lx, lz] = LAND.lagoonIn;
  Object.assign(P, { x: lx + (Math.random() - 0.5) * 3, z: lz + (Math.random() - 0.5) * 3, ry: 0, vy: 0, swim: 0, mode: "arrive", t: 0 });
  P.y = (landGround(P.x, P.z) ?? 2) - 1.8;
  cam.yaw = 0; cam.pitch = 0.4; cam.mode = "snap"; cam.tx = P.x; cam.ty = P.y + 1.4; cam.tz = P.z;
  refreshButtons(); sendPresence(true);
  toast("Kakada Island! 🏝️<small>Walk back into the lagoon to dive down again</small>", 3800);
}
function exitToLanding() {
  if (!me) return;
  me.crab.dispose(); dropTag("me"); me = null;
  P.say = null; P.dig = null; sendPresence(true);
  for (const k of ["chatBar", "log", "talkPrev"]) $(k).classList.add("hide");
  showLanding(); cam.mode = "land";
}
function renderInv() { const s = LOOT.filter((l) => l.id && inv[l.id]).map((l) => `${l.icon}${inv[l.id]}`).join("  "); $("inv").textContent = s || "Dig in the sand for treasure"; }

// context + action buttons per world
let ctxFn = null;
function refreshButtons() {
  if (!me) return;
  const land = P.zone === "land";
  $("bSwim").textContent = land ? "Hop" : "Swim";
  let label = "";
  if (!land) { label = "Swim up to the island"; ctxFn = surface; }
  else if (P.wade) { label = "Dive under"; ctxFn = diveDown; }
  if (P.mode === "emerge" || P.mode === "ascend" || P.mode === "arrive") label = "";
  $("ctx").classList.toggle("hide", !label);
  if ($("ctx").textContent !== label) $("ctx").textContent = label;
}
function surface() {
  if (P.zone !== "sea" || P.mode !== "walk") return;
  P.mode = "ascend"; P.t = 0; refreshButtons();
}
function diveDown() {
  if (P.zone !== "land") return;
  transition(() => enterSea());
}

// ───────── input ─────────
const keys = new Set();
const typing = () => document.activeElement === $("chatIn");
let swimHold = false;
addEventListener("keyup", (e) => { if (e.code === "KeyT" && net.voice) recStop(); });
addEventListener("keydown", (e) => {
  if (!me) return;
  if (typing()) { if (e.key === "Enter") sendChat(); if (e.key === "Escape") closeChat(); return; }
  keys.add(e.code);
  if (e.code === "Enter") { openChat(false); e.preventDefault(); }
  if (e.code === "Space") { e.preventDefault(); if (P.zone === "land" && !e.repeat) act("hop"); }
  if (e.code === "KeyF") dig();
  if (e.code === "KeyG") act("wave");
  if (e.code === "KeyR") act("spin");
  if (e.code === "KeyE") ctxFn && !$("ctx").classList.contains("hide") && ctxFn();
  if (e.code === "KeyT" && !e.repeat) { if (net.voice) recStart(); else talk(); }
  if (e.code === "KeyM") $("mapBox").click();
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => { keys.clear(); swimHold = false; });

const joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
const drags = new Map(); let pinch = 0;
canvas.addEventListener("pointerdown", (e) => {
  try { canvas.setPointerCapture(e.pointerId); } catch {}
  if (me && e.pointerType !== "mouse" && joy.id === null && e.clientX < innerWidth * 0.42 && e.clientY > innerHeight * 0.3) {
    Object.assign(joy, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 });
    $("joy").style.left = e.clientX + "px"; $("joy").style.top = e.clientY + "px"; $("joy").classList.remove("hide"); $("knob").style.transform = "";
    return;
  }
  drags.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() });
  if (drags.size === 2) { const [a, b] = [...drags.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
});
canvas.addEventListener("pointermove", (e) => {
  if (e.pointerId === joy.id) { let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy; const L = Math.hypot(dx, dy), M = 54; if (L > M) { dx *= M / L; dy *= M / L; } joy.x = dx / M; joy.y = -dy / M; $("knob").style.transform = `translate(${dx}px,${dy}px)`; return; }
  const d = drags.get(e.pointerId); if (!d || !me) return;
  const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY;
  if (drags.size === 2) { const [a, b] = [...drags.values()]; const n = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) cam.dist = THREE.MathUtils.clamp(cam.dist * pinch / n, 6, 30); pinch = n; }
  else { cam.yaw -= dx * 0.006; cam.pitch = THREE.MathUtils.clamp(cam.pitch + dy * 0.004, 0.05, 1.25); }
});
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function endPtr(e) {
  if (e.pointerId === joy.id) { joy.id = null; joy.x = joy.y = 0; $("joy").classList.add("hide"); return; }
  const d = drags.get(e.pointerId);
  if (d && !me && performance.now() - d.t < 350 && Math.hypot(d.x - d.sx, d.y - d.sy) < 10) {
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
    for (const id in landCrabs) if (ray.intersectObject(landCrabs[id].root, true).length) { pick(id); break; }
  }
  drags.delete(e.pointerId); if (drags.size < 2) pinch = 0;
}
canvas.addEventListener("pointerup", endPtr);
canvas.addEventListener("pointercancel", endPtr);
canvas.addEventListener("wheel", (e) => { if (me) cam.dist = THREE.MathUtils.clamp(cam.dist + e.deltaY * 0.01, 6, 30); }, { passive: true });

const btn = (id, f) => $(id).addEventListener("click", (e) => { e.stopPropagation(); f(); });
btn("bDig", () => dig()); btn("bWave", () => act("wave"));
btn("ctx", () => ctxFn && ctxFn());
{ const b = $("bSwim");
  const on = (e) => { e.preventDefault(); if (P.zone === "land") { act("hop"); return; } try { b.setPointerCapture(e.pointerId); } catch {} swimHold = true; b.classList.add("held"); };
  const off = () => { swimHold = false; b.classList.remove("held"); };
  b.addEventListener("pointerdown", on); b.addEventListener("pointerup", off); b.addEventListener("pointercancel", off); b.addEventListener("pointerleave", off); }
btn("bChat", () => ($("chatBar").classList.contains("hide") ? openChat(false) : closeChat()));
btn("bTalk", () => { if (!net.voice) talk(); });
btn("bLog", () => $("log").classList.toggle("hide"));
btn("bFull", () => (document.fullscreenElement ? document.exitFullscreen().catch(() => {}) : goFull()));
btn("bExit", exitToLanding);
btn("chatGo", sendChat);
btn("mapBox", () => $("mapBox").classList.toggle("big"));
function goFull() { if (!mobile) return; document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.("landscape")).catch(() => {}); }
let radioMode = false;
function openChat(radio) {
  radioMode = radio; $("chatBar").classList.toggle("radio", radio);
  $("chatIn").placeholder = radio ? "Walkie-talkie: type it and your crab says it out loud…" : "Say something…";
  $("chatBar").classList.remove("hide"); $("chatIn").focus(); keys.clear();
}
function closeChat() { $("chatIn").blur(); $("chatBar").classList.add("hide"); }
function sendChat() { const t = $("chatIn").value.trim().slice(0, 140); $("chatIn").value = ""; closeChat(); if (t) say(t, radioMode); }
function say(text, voice) {
  if (!me || !text) return;
  P.say = { id: Math.random().toString(36).slice(2, 9), text, v: voice ? 1 : 0 }; sendPresence(true);
  bubble("me", text, voice); me.crab.play("snap");
  if (voice) squelch();
  net.db?.collection("chat").add({ c: me.id, text, v: voice ? 1 : 0, t: Date.now() }).catch(() => {});
  if (!net.db) { const row = document.createElement("div"); row.innerHTML = `<b style="color:${byId(me.id).color}">${esc(byId(me.id).name)}</b> ${voice ? "📻 " : ""}${esc(text)}`; $("log").appendChild(row); }
}

// walkie-talkie: speak (dictation) or type, friends hear it in a crab voice
let talkText = "", talking = false;
function wireDictation(d) {
  d.onPartial(({ text }) => { if (talking) $("talkPrev").textContent = "🎙 " + (talkText + text).trim(); });
  d.onFinal(({ text }) => { talkText += text; $("talkPrev").textContent = "🎙 " + talkText.trim(); });
  d.onState(({ state, reason }) => {
    if (state === "idle") { $("bTalk").classList.remove("on"); $("bTalk").textContent = "Talk"; talking = false; if (reason && !["stopped", "viewer_stopped", "hidden"].includes(reason) && !talkText) { net.dictFail = true; $("talkPrev").classList.add("hide"); openChat(true); } }
  });
}
function talk() {
  if (!me) return;
  audio();
  const d = net.dict;
  if (!d || net.dictFail) { openChat(true); return; }
  if (!talking) {
    talkText = ""; talking = true;
    $("bTalk").classList.add("on"); $("bTalk").textContent = "Send";
    $("talkPrev").textContent = "🎙 Listening… tap Send when you're done"; $("talkPrev").classList.remove("hide");
    d.start().catch((e) => { talking = false; $("bTalk").classList.remove("on"); $("bTalk").textContent = "Talk"; $("talkPrev").classList.add("hide"); if (e?.code !== "stopped") { net.dictFail = e?.code === "not_granted" || e?.code === "unavailable"; openChat(true); } });
  } else {
    d.stop().catch(() => {}).finally(() => { talking = false; $("talkPrev").classList.add("hide"); const t = talkText.trim().slice(0, 140); talkText = ""; if (t) say(t, true); });
  }
}


// ───────── real voice walkie-talkie (GitHub version): hold Talk, let go, everyone hears you ─────────
const micOK = () => !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
const VOICE_RATE = { krithya: 1.2, mahek: 1.28, ritika: 1.15 };   // pitch-up = crab voice
function audioSession(type) { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch {} }
addEventListener("pointerdown", () => { if (!recStream && !recWanted) audioSession("playback"); audio(); });
let rec = null, recChunks = [], recStream = null, recT0 = 0, recTimer = 0, recWanted = false, recHeldAt = 0, recToggle = false;
function pickMime() {
  for (const m of ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"]) { try { if (MediaRecorder.isTypeSupported(m)) return m; } catch {} }
  return "";
}
function setupTalkButton() {
  const b = $("bTalk"); b.textContent = "🎙 Talk";
  b.addEventListener("pointerdown", (e) => {
    e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch {}
    if (rec || recWanted) { recStop(); return; }        // second tap while recording = send
    recHeldAt = performance.now(); recToggle = false; recStart();
  });
  const up = () => { if (!recWanted && !rec) return; if (performance.now() - recHeldAt < 350) { recToggle = true; return; } if (!recToggle) recStop(); };
  b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up);
}
async function recStart() {
  if (!me || rec || recWanted) return;
  recWanted = true; audio();
  const b = $("bTalk"); b.classList.add("on"); b.textContent = "🔴 Send";
  $("talkPrev").textContent = "🎙 Talking… let go (or tap again) to send"; $("talkPrev").classList.remove("hide");
  try {
    audioSession("play-and-record");
    recStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (!recWanted) { endStream(); resetTalkBtn(); toast("Mic is ready 🎙<small>Hold Talk while you speak</small>", 2500); return; }
    const mime = pickMime();
    rec = new MediaRecorder(recStream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32000 });
    recChunks = []; rec.ondataavailable = (e) => e.data && e.data.size && recChunks.push(e.data);
    rec.onstop = () => finishClip(rec.mimeType || mime);
    rec.start(); recT0 = performance.now(); squelch();
    recTimer = setTimeout(recStop, 15000);              // 15 s max per message
  } catch (e) {
    recWanted = false; endStream(); resetTalkBtn();
    toast(e?.name === "NotAllowedError" ? "Allow the microphone to talk 🎙<small>Check your browser's site settings</small>" : "Microphone not available 🎙", 3500);
  }
}
function recStop() {
  recWanted = false; clearTimeout(recTimer);
  if (rec && rec.state === "recording") { try { rec.stop(); } catch { endStream(); resetTalkBtn(); } }
  else { endStream(); resetTalkBtn(); }
}
function endStream() { try { recStream?.getTracks().forEach((t) => t.stop()); } catch {} recStream = null; audioSession("playback"); }
function resetTalkBtn() { const b = $("bTalk"); b.classList.remove("on"); b.textContent = "🎙 Talk"; $("talkPrev").classList.add("hide"); }
async function finishClip(mime) {
  const dur = (performance.now() - recT0) / 1000; rec = null; endStream(); resetTalkBtn();
  if (dur < 0.5 || !recChunks.length || !me) { if (dur < 0.5) toast("Hold Talk while you speak 🎙"); return; }
  const blob = new Blob(recChunks, { type: mime || "audio/mp4" }); recChunks = [];
  if (blob.size > 500000) { toast("That message was too long"); return; }
  const d = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(",")[1] || ""); fr.readAsDataURL(blob); });
  const clip = { id: Math.random().toString(36).slice(2, 10), c: me.id, w: P.zone, mime: blob.type, dur: +dur.toFixed(1), d };
  net.voice.send(clip).then(() => { squelch(); bubble("me", "📻 sent to everyone", true); me.crab.play("snap"); }).catch(() => toast("Couldn't send — check your internet"));
}
const voiceQueue = []; let voiceBusy = false;
const vlog = (m) => { (window.__kv = window.__kv || []).push(`${new Date().toLocaleTimeString()} ${m}`); if (window.__kv.length > 40) window.__kv.shift(); };
// One <audio> element, unlocked by the first tap: plays through the loudspeaker, even with the iPhone's silent switch on.
const voiceEl = new Audio(); voiceEl.playsInline = true; voiceEl.setAttribute("playsinline", ""); voiceEl.preload = "auto";
let voiceUnlocked = false;
const SILENT = (() => { const n = 800, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = (o, str) => [...str].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([b], { type: "audio/wav" })); })();
function unlockVoice() {
  if (voiceUnlocked || voiceBusy) return;
  voiceEl.src = SILENT; voiceEl.volume = 0.01;
  voiceEl.play().then(() => { voiceUnlocked = true; vlog("unlocked"); setTimeout(playQueued, 50); }).catch((e) => vlog("unlock failed " + e.name));
}
["pointerdown", "touchend", "keydown"].forEach((ev) => addEventListener(ev, unlockVoice, { capture: true, passive: true }));
function gotClip(c) {
  if (!c || !byId(c.c) || (me && c.c === me.id) || typeof c.d !== "string") return;
  vlog(`got ${c.c} ${c.mime} ${c.d.length}b`);
  voiceQueue.push(c); if (voiceQueue.length > 4) voiceQueue.shift();
  playQueued();
}
async function playQueued() {
  if (voiceBusy || !voiceQueue.length) return;
  voiceBusy = true;
  const c = voiceQueue[0], who = byId(c.c), rate = VOICE_RATE[c.c] || 1.2;
  let url = "";
  const done = (ok) => { if (url) URL.revokeObjectURL(url); if (ok) { voiceQueue.shift(); tone(1450, 0.07, "square", 0.05); } voiceBusy = false; if (ok) setTimeout(playQueued, 250); };
  try {
    const bin = Uint8Array.from(atob(c.d), (ch) => ch.charCodeAt(0));
    url = URL.createObjectURL(new Blob([bin], { type: (c.mime || "audio/mp4").split(";")[0] }));
    voiceEl.pause(); voiceEl.src = url; voiceEl.volume = 1;
    voiceEl.preservesPitch = false; voiceEl.mozPreservesPitch = false; voiceEl.webkitPreservesPitch = false;
    voiceEl.defaultPlaybackRate = rate; voiceEl.playbackRate = rate;
    voiceEl.onended = () => { vlog("ended"); done(true); };
    voiceEl.onerror = () => { vlog("media error " + (voiceEl.error && voiceEl.error.code)); done(true); };
    squelch();
    await voiceEl.play();
    vlog(`playing ${who.name}`);
    toast(`📻 ${esc(who.name)}`, Math.max(2500, (c.dur / rate) * 1000 + 800));
    const R = [...remotes.entries()].find(([, r]) => r.cid === c.c);
    if (R) { bubble("r:" + R[0], "📻 …", true); if (R[1].w === P.zone) R[1].crab.play("snap"); }
  } catch (e) {
    vlog("play blocked " + (e && e.name));
    voiceBusy = false; if (url) URL.revokeObjectURL(url);
    if (e && e.name === "NotAllowedError") { voiceUnlocked = false; toast(`📻 ${esc(who.name)} is talking<small>Tap the screen to hear</small>`, 6000); }
    else { voiceQueue.shift(); toast(`📻 ${esc(who.name)} sent a voice message<small>but this phone couldn't play it</small>`, 4000); }
  }
}

// ───────── actions ─────────
let cool = 0;
function act(a) { if (!me || cool > 0 || P.mode !== "walk") return false; me.crab.play(a); P.a = a; P.as++; cool = a === "dig" ? 1.4 : 0.6; sendPresence(true); return true; }
function dig() {
  if (!me || P.mode !== "walk") return;
  if (P.swim > 0.2) { toast("Land on the sand first 🦀"); return; }
  const hx = P.x + Math.sin(P.ry) * 1.9, hz = P.z + Math.cos(P.ry) * 1.9;
  const okSpot = P.zone === "sea" ? sea.diggable(hx, hz) : [1, 3].includes(landType(hx, hz));
  if (!okSpot) { toast(P.zone === "land" && landType(hx, hz) === 2 ? "Too wet to dig — find dry sand 🏖️" : "Can't dig here — find open sand 🏖️"); return; }
  if (!act("dig")) return;
  setTimeout(() => {
    addHole(P.zone, hx, hz);
    P.dig = { id: Math.random().toString(36).slice(2, 9), w: P.zone, x: +hx.toFixed(2), z: +hz.toFixed(2) }; sendPresence(true);
    const tot = LOOT.reduce((s, l) => s + l.w, 0); let r = Math.random() * tot, L = LOOT[0];
    for (const l of LOOT) { r -= l.w; if (r <= 0) { L = l; break; } }
    if (L.id) { inv[L.id] = (inv[L.id] || 0) + 1; renderInv(); toast(`<big>${L.icon}</big>You found ${L.name}!`); net.db?.doc("inv/" + me.id).set({ ...inv }).catch(() => {}); }
    else toast(`<big>${L.icon}</big>${L.name}`, 1200);
  }, 700);
}

// ───────── movement ─────────
const nrm = new THREE.Vector3();
function groundNormal(w, x, z) {
  const e = 1.1, g = (a, b) => groundIn(w, a, b) ?? groundIn(w, x, z) ?? 0;
  nrm.set(-(g(x + e, z) - g(x - e, z)), 2 * e, -(g(x, z + e) - g(x, z - e))).normalize();
  if (nrm.y < 0.55) nrm.set(0, 1, 0).lerp(nrm, 0.55 / Math.max(0.2, 1 - nrm.y)).normalize();
  return nrm;
}
function readInput() {
  let ix = 0, iy = 0;
  if (!typing()) {
    if (keys.has("KeyA") || keys.has("ArrowLeft")) ix -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) ix += 1;
    if (keys.has("KeyW") || keys.has("ArrowUp")) iy += 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) iy -= 1;
  }
  ix += joy.x; iy += joy.y;
  return [ix, iy, Math.min(1, Math.hypot(ix, iy))];
}
function steer(ix, iy, mag, step, ok) {
  const n = Math.hypot(ix, iy); ix /= n; iy /= n;
  const mx = Math.cos(cam.yaw) * ix - Math.sin(cam.yaw) * iy, mz = -Math.sin(cam.yaw) * ix - Math.cos(cam.yaw) * iy;
  const base = Math.atan2(mx, mz);
  for (const off of [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35]) {
    const a = base + off, f = off ? Math.cos(off) : 1, nx = P.x + Math.sin(a) * step * f, nz = P.z + Math.cos(a) * step * f;
    if (ok(nx, nz)) { P.x = nx; P.z = nz; P.moving = true; break; }
  }
  P.ry = angLerp(P.ry, base, Math.min(1, cam.dt * 10));
}
let bubT = 0, ringT = 0;
function updatePlayer(dt) {
  const c = me.crab; P.moving = false;
  if (P.zone === "sea") {
    if (P.mode === "emerge") {
      const H = sea.houses[me.id];
      P.t += dt; const k = Math.min(1, P.t / 2.2), e = k * k * (3 - 2 * k);
      P.x = H.start.x + (H.out.x - H.start.x) * e; P.z = H.start.z + (H.out.z - H.start.z) * e; P.y = sea.terrainAt(P.x, P.z); P.moving = true;
      c.root.scale.setScalar(0.35 + 0.65 * Math.min(1, k * 1.6));
      if (Math.random() < dt * 10) sea.bubble(P.x, P.y + 1, P.z, 0.14, 1.5);
      if (k >= 1) { P.mode = "walk"; c.root.scale.setScalar(1); refreshButtons(); }
    } else if (P.mode === "ascend") {
      P.t += dt; P.vy += (9 - P.vy) * Math.min(1, dt * 2); P.y += P.vy * dt; P.swim = 1;
      if (Math.random() < dt * 12) sea.bubble(P.x, P.y, P.z, 0.12, 1);
      if ((P.y > SURFACE - 6 || P.t > 3.2) && !busy) { transition(() => enterLand()); P.mode = "wait"; }
    } else if (P.mode === "walk") {
      const [ix, iy, mag] = readInput();
      const ground = sea.groundAt(P.x, P.z);
      if (swimHold || keys.has("Space")) P.vy += (4.2 - P.vy) * Math.min(1, dt * 3); else P.vy += (-2.6 - P.vy) * Math.min(1, dt * 1.6);
      P.y += P.vy * dt;
      const ceil = Math.min(SURFACE - 3, ground + 16);
      if (P.y > ceil) { P.y = ceil; P.vy = Math.min(P.vy, 0); }
      if (P.y <= ground) { P.y += (ground - P.y) * Math.min(1, dt * 16); if (P.vy < 0) P.vy = 0; }
      P.swim += ((P.y - ground > 0.6 ? 1 : 0) - P.swim) * Math.min(1, dt * 4);
      if (mag > 0.12) {
        const step = (P.swim > 0.5 ? 7 : 5.5) * mag * dt;
        steer(ix, iy, mag, step, (nx, nz) => {
          if (sea.superR(nx, nz) > sea.WALK_R + 8) return false;
          const g2 = sea.groundAt(nx, nz);
          if (P.y - g2 > 0.35) return g2 < P.y - 0.2;
          return g2 - P.y < step * 1.15 + 0.18;
        });
      }
      const g2 = sea.groundAt(P.x, P.z); if (P.y < g2) P.y += (g2 - P.y) * Math.min(1, dt * 18);
      bubT -= dt; if (P.swim > 0.5 && bubT < 0) { sea.bubble(P.x, P.y + 1, P.z, 0.1, 0.6); bubT = 0.25; }
    }
    c.root.position.set(P.x, P.y, P.z); c.root.rotation.y = P.ry;
    c.update(dt, { moving: P.moving, normal: groundNormal("sea", P.x, P.z), swim: P.swim, groundY: sea.groundAt(P.x, P.z), yaw: P.ry });
  } else {
    const g0 = landGround(P.x, P.z) ?? P.y;
    if (P.mode === "arrive") {
      P.t += dt; P.y += (g0 - P.y) * Math.min(1, dt * 3);
      ringT -= dt; if (ringT < 0) { addRing(P.x, g0, P.z); ringT = 0.3; }
      if (P.t > 1.2) { P.mode = "walk"; refreshButtons(); }
    } else if (P.mode === "walk") {
      const [ix, iy, mag] = readInput();
      if (mag > 0.12) {
        const step = 6 * mag * dt;
        steer(ix, iy, mag, step, (nx, nz) => { const h = landGround(nx, nz); return h != null && h - P.y < step * 1.3 + 0.12; });
      }
      const g = landGround(P.x, P.z) ?? P.y;
      P.y += (g - P.y) * Math.min(1, dt * (g < P.y ? 9 : 16));
    }
    const wade = landType(P.x, P.z) === 2;
    if (wade !== P.wade) { P.wade = wade; refreshButtons(); }
    ringT -= dt; if (wade && P.moving && ringT < 0) { addRing(P.x, landGround(P.x, P.z) ?? P.y, P.z); ringT = 0.35; }
    c.root.position.set(P.x, P.y, P.z); c.root.rotation.y = P.ry;
    c.update(dt, { moving: P.moving, normal: groundNormal("land", P.x, P.z), groundY: landGround(P.x, P.z), yaw: P.ry, sink: wade || P.mode === "arrive" ? 0.3 : 0 });
  }
}
// ripple rings in the lagoon
const ringTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"); x.strokeStyle = "rgba(255,255,255,.9)"; x.lineWidth = 5; x.beginPath(); x.arc(32, 32, 26, 0, TAU); x.stroke(); return new THREE.CanvasTexture(c); })();
const ringGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), rings = [];
function addRing(x, y, z) { const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, depthWrite: false })); m.position.set(x, y + 0.1, z); island.add(m); rings.push({ m, t: 0 }); }
function updateRings(dt) { for (let i = rings.length - 1; i >= 0; i--) { const r = rings[i]; r.t += dt; r.m.scale.setScalar(0.8 + r.t * 3.5); r.m.material.opacity = Math.max(0, 0.8 - r.t * 0.9); if (r.t > 0.9) { island.remove(r.m); r.m.material.dispose(); rings.splice(i, 1); } } }

// ───────── camera ─────────
const cam = { mode: "land", yaw: 0, pitch: 0.4, dist: 13, tx: 0, ty: 0, tz: 0, flyT: 0, dt: 0.016 };
const camFrom = new THREE.Vector3(), lookFrom = new THREE.Vector3(), tmpP = new THREE.Vector3(), tmpL = new THREE.Vector3(), tmpT = new THREE.Vector3();
function landingCam(t) {
  const a = Math.sin(t * 0.08) * 0.18, tz = 0.405 * S;
  camera.position.set(Math.sin(a) * 13, 8.5 + Math.sin(t * 0.13) * 0.5, tz + 2 + Math.cos(a) * 13);
  camera.lookAt(0, 5.2, tz - 14);
}
function followCam(dt) {
  const k = 1 - Math.exp(-dt * 7), w = P.zone;
  cam.tx += (P.x - cam.tx) * k; cam.ty += (P.y + 1.4 - cam.ty) * k; cam.tz += (P.z - cam.tz) * k;
  let d = cam.dist, x, y, z;
  const clear = (x, y, z) => { // nothing solid between the crab and the camera?
    for (let i = 1; i <= 6; i++) { const f = i / 6, px = cam.tx + (x - cam.tx) * f, pz = cam.tz + (z - cam.tz) * f, py = cam.ty + (y - cam.ty) * f; const g = groundIn(w, px, pz); if (g != null && g > py - (i === 6 ? 1.2 : 0.4)) return false; }
    return true;
  };
  for (; d >= 3; d -= 0.75) {
    x = cam.tx + Math.sin(cam.yaw) * Math.cos(cam.pitch) * d; z = cam.tz + Math.cos(cam.yaw) * Math.cos(cam.pitch) * d; y = cam.ty + Math.sin(cam.pitch) * d;
    if (clear(x, y, z)) break;
  }
  const g = groundIn(w, x, z); if (g != null) y = Math.max(y, g + 1.2);
  if (w === "sea") y = Math.min(y, SURFACE - 1); else y = Math.max(y, SEA_LVL + 1);
  tmpP.set(x, y, z); tmpT.set(cam.tx, cam.ty, cam.tz);
  if (cam.mode === "fly") {
    cam.flyT = Math.min(1, cam.flyT + dt / 2.6);
    const e = cam.flyT < 0.5 ? 2 * cam.flyT * cam.flyT : 1 - (-2 * cam.flyT + 2) ** 2 / 2;
    camera.position.lerpVectors(camFrom, tmpP, e); camera.lookAt(tmpL.copy(lookFrom).lerp(tmpT, e));
    if (cam.flyT >= 1) cam.mode = "follow";
  } else if (cam.mode === "snap") { camera.position.copy(tmpP); camera.lookAt(tmpT); cam.mode = "follow"; }
  else { camera.position.lerp(tmpP, 1 - Math.exp(-dt * 10)); camera.lookAt(tmpT); }
}

// ───────── minimap ─────────
const mapCv = $("map"), mx = mapCv.getContext("2d");
const maps = {};
function buildMaps() {
  // underwater: terrain shading + houses
  { const N = 150, span = 150, c = document.createElement("canvas"); c.width = c.height = N; const x = c.getContext("2d"), img = x.createImageData(N, N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const wx = (i / N - 0.5) * span, wz = (j / N - 0.5) * span, h = sea.terrainAt(wx, wz), k = (j * N + i) * 4;
      const wall = Math.min(1, Math.max(0, h / 10));
      img.data[k] = 225 - wall * 150 + h * 4; img.data[k + 1] = 214 - wall * 120 + h * 3; img.data[k + 2] = 172 - wall * 40; img.data[k + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    x.fillStyle = "rgba(20,110,135,.28)"; x.fillRect(0, 0, N, N);
    maps.sea = { c, cx: 0, cz: 0, span, houses: true };
  }
  // island: from the scanned ground map
  { const span = 64, N = 160, c = document.createElement("canvas"); c.width = c.height = N; const x = c.getContext("2d"), img = x.createImageData(N, N);
    const pal = { 0: [62, 175, 190], 1: [240, 226, 186], 2: [72, 205, 196], 3: [118, 170, 84], 4: [170, 166, 156] };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const wx = (i / N - 0.5) * span, wz = (j / N - 0.5) * span, t = landType(wx, wz), h = t ? landGround(wx, wz) ?? 0 : 0, k = (j * N + i) * 4, p = pal[t] || pal[0];
      const sh = t ? Math.min(1.25, 0.82 + h / 40) : 1;
      img.data[k] = p[0] * sh; img.data[k + 1] = p[1] * sh; img.data[k + 2] = p[2] * sh; img.data[k + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    maps.land = { c, cx: 0, cz: 0, span };
  }
}
let mapT = 0;
function drawMap(dt) {
  mapT -= dt; if (mapT > 0 || !me) return; mapT = 0.1;
  const M = maps[P.zone], W = mapCv.width, s = W / M.span;
  const to = (x, z) => [(x - M.cx) * s + W / 2, (z - M.cz) * s + W / 2];
  mx.imageSmoothingEnabled = true; mx.drawImage(M.c, 0, 0, W, W);
  if (M.houses) for (const id in sea.houses) { const h = sea.houses[id], [u, v] = to(h.x, h.z); mx.fillStyle = byId(id).color; mx.globalAlpha = 0.35; mx.beginPath(); mx.arc(u, v, 16, 0, TAU); mx.fill(); mx.globalAlpha = 1; mx.font = "22px 'First Order', serif"; mx.textAlign = "center"; mx.textBaseline = "middle"; mx.fillStyle = "#183238"; mx.fillText("⌂", u, v); }
  if (P.zone === "land") {
    const [u, v] = to(LAND.lagoon[0], LAND.lagoon[1]); mx.font = "16px 'Tencele', sans-serif"; mx.fillStyle = "#0d6f86"; mx.textAlign = "center"; mx.fillText("dive", u, v - 14);
  }
  const dot = (x, z, col, ry, mine) => {
    const [u, v] = to(x, z); mx.save(); mx.translate(u, v);
    if (mine) { mx.rotate(-ry + Math.PI); mx.fillStyle = col; mx.strokeStyle = "#fff"; mx.lineWidth = 3; mx.beginPath(); mx.moveTo(0, -13); mx.lineTo(9, 9); mx.lineTo(0, 4); mx.lineTo(-9, 9); mx.closePath(); mx.fill(); mx.stroke(); }
    else { mx.fillStyle = col; mx.strokeStyle = "#fff"; mx.lineWidth = 3; mx.beginPath(); mx.arc(0, 0, 8, 0, TAU); mx.fill(); mx.stroke(); }
    mx.restore();
  };
  const elsewhere = [];
  for (const [, R] of remotes) { if (R.w === P.zone) dot(R.cx, R.cz, byId(R.cid).color, R.cry, false); else elsewhere.push(`${byId(R.cid).name} is ${R.w === "sea" ? "underwater" : "on the island"}`); }
  dot(P.x, P.z, byId(me.id).color, P.ry, true);
  const note = elsewhere.join(" · ");
  if ($("mapNote").textContent !== note) $("mapNote").textContent = note;
}

// ───────── loop ─────────
const clock = new THREE.Clock();
let T = 0, sendT = 0;
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05); T += dt; cool -= dt; cam.dt = dt;
  seaMat.uniforms.uT.value = T; sky.position.copy(camera.position);
  if (!me) {
    landingCam(T);
    for (const id in landCrabs) landCrabs[id].update(dt, { groundY: landCrabs[id].root.position.y });
    if (Math.random() < dt * 0.35) { const ids = Object.keys(landCrabs); landCrabs[ids[(Math.random() * ids.length) | 0]].play(["wave", "hop", "spin", "snap"][(Math.random() * 4) | 0]); }
    for (const id in landCrabs) { const Tg = tagEls.get("land:" + id); if (Tg) placeTag(Tg, landCrabs[id].root, 1.15); }
    if (sea) sea.update(T, dt, camera, []);
  } else {
    if (P.mode !== "wait") updatePlayer(dt);
    followCam(dt);
    const k = 1 - Math.exp(-dt * 10), near = [{ x: P.x, z: P.z, on: P.zone === "sea" && P.y - sea.groundAt(P.x, P.z) < 1.5 }];
    for (const [peer, R] of remotes) {
      R.cx += (R.x - R.cx) * k; R.cz += (R.z - R.cz) * k; R.cry = angLerp(R.cry, R.ry, k);
      const g = groundIn(R.w, R.cx, R.cz) ?? R.y; R.cy += (Math.max(g, R.y) - R.cy) * k;
      R.crab.root.position.set(R.cx, R.w === "land" ? Math.max(g, R.cy) : Math.max(g, R.cy), R.cz); R.crab.root.rotation.y = R.cry;
      R.crab.root.visible = true;
      R.crab.update(dt, { moving: R.m || Math.hypot(R.x - R.cx, R.z - R.cz) > 0.25, normal: groundNormal(R.w, R.cx, R.cz), swim: R.w === "sea" ? R.s : 0, groundY: g, yaw: R.cry, sink: R.wade ? 0.3 : 0 });
      if (R.w === "sea") near.push({ x: R.cx, z: R.cz, on: R.cy - g < 1.5 });
      const Tg = tagEls.get("r:" + peer); if (Tg) placeTag(Tg, R.crab.root, 1.2, R.w === P.zone);
    }
    sea.update(T, dt, camera, P.zone === "sea" ? near : []);
    updateFx(dt); updateRings(dt); drawMap(dt);
    const Tm = tagEls.get("me"); if (Tm) placeTag(Tm, me.crab.root, 1.2);
    sendT -= dt; if (sendT <= 0) { sendPresence(false); sendT = 0.1; }
  }
  renderer.toneMappingExposure = active === island ? 1.0 : 1.08;
  renderer.render(active, camera);
}

// ───────── boot ─────────
(async function boot() {
  try {
    const [gj, hg, land, base, normal, isl, ...models] = await Promise.all([
      loadJSON("assets/ground.json", "ground"), loadJSON("assets/houses_ground.json", "hground"), loadJSON("assets/land.json", "land"),
      loadTex("assets/scene_base.jpg", "base"), loadTex("assets/scene_normal.jpg", "normal"),
      loadGLB("island"), loadGLB("krithya"), loadGLB("mahek"), loadGLB("ritika"), loadGLB("house_1"), loadGLB("house_2"), loadGLB("house_3"),
    ]);
    G = gj; gh = new Int16Array(decode(G.h).buffer); gt = decode(G.t); LAND = land;
    base.colorSpace = THREE.SRGBColorSpace; base.flipY = false; base.anisotropy = renderer.capabilities.getMaxAnisotropy(); normal.flipY = false;
    isl.scene.traverse((o) => { if (!o.isMesh) return; o.geometry.computeVertexNormals(); o.material = new THREE.MeshStandardMaterial({ map: base, normalMap: normal, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.9, metalness: 0 }); });
    isl.scene.scale.setScalar(S); island.add(isl.scene);
    templates.krithya = models[0].scene; templates.mahek = models[1].scene; templates.ritika = models[2].scene;
    sea = buildSea({ mobile, houseModels: { house_1: models[3].scene, house_2: models[4].scene, house_3: models[5].scene }, houseGrids: hg });
    camera.position.set(0, 10, 30); camera.lookAt(0, 0, 0); renderer.compile(sea.scene, camera);
    buildMaps();
    loop();
    showLanding(); landReady = true; tryAuto();
    setTimeout(autoFallback, 7000);
    $("load").style.opacity = 0; setTimeout(() => $("load").classList.add("hide"), 650);
    connect();
    const hot = window.claude?.hot;
    hot?.snapshot?.(() => (me ? { crab: me.id } : {}));
    const resume = (data) => { if (data?.crab && byId(data.crab)) start(data.crab); };
    if (hot?.ready) hot.ready(resume); else resume(hot?.data);
  } catch (err) {
    console.error(err);
    $("loadTxt").textContent = "The island didn't load — refresh to try again.";
  }
})();

window.__cove = { P, cam, net, remotes, landCrabs, start, surface, diveDown, say, get sea() { return sea; }, get me() { return me; }, setSwim(v) { swimHold = v; } };
}
