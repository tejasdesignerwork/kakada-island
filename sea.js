// Underwater seabed world: sand, seagrass, corals, rocks, the three houses,
// caustics, light shafts, marine snow, bubbles and little fish.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// ───────── noise ─────────
function rngOf(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash2(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function noise2(x, y) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
function fbm(x, y, o = 4) { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < o; i++) { s += a * noise2(x * f, y * f); n += a; a *= 0.5; f *= 2.03; } return s / n; }
const sstep = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const segDist = (px, pz, ax, az, bx, bz) => { const vx = bx - ax, vz = bz - az; const t = Math.min(1, Math.max(0, ((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz))); return Math.hypot(px - ax - vx * t, pz - az - vz * t); };

// ───────── layout ─────────
export const SURFACE = 34;
export const HOUSE_S = 16;
export const HOUSES = {
  krithya: { model: "house_1", x: -34, z: -34 },
  mahek: { model: "house_3", x: 34, z: -34 },
  ritika: { model: "house_2", x: -34, z: 34 },
};
const superR = (x, z) => Math.pow(x ** 4 + z ** 4, 0.25);
export const WALK_R = 60;

export function terrainAt(x, z) {
  let h = (fbm(x * 0.025 + 3, z * 0.025 - 7, 4) - 0.5) * 2.4 + (fbm(x * 0.09, z * 0.09, 2) - 0.5) * 0.5;
  const r = superR(x, z), w = sstep(54, 80, r);
  h += w * w * 28 * (0.65 + 0.7 * fbm(x * 0.05, z * 0.05, 3)) + w * (fbm(x * 0.2, z * 0.2, 2) - 0.5) * 3;
  for (const k in HOUSES) { const H = HOUSES[k]; h += 1.4 * sstep(19, 7, Math.hypot(x - H.x, z - H.z)); }
  h -= 0.7 * sstep(22, 4, Math.hypot(x, z));
  return h;
}

// ───────── caustics shader helper ─────────
export const U = { uT: { value: 0 }, uCrabs: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 2.6, 0)) } };
export const CAUSTIC_FN = `
float caustic(vec2 p, float t){ vec2 q = mod(p, 6.2831853) - 250.0; vec2 i = q; float c = 1.0; float inten = 0.005;
  for(int n=0;n<3;n++){ float tt = t*(1.0-(3.5/float(n+1))); i = q + vec2(cos(tt-i.x)+sin(tt+i.y), sin(tt-i.y)+cos(tt+i.x));
    c += 1.0/length(vec2(q.x/(sin(i.x+tt)/inten), q.y/(cos(i.y+tt)/inten))); }
  c /= 3.0; c = 1.17 - pow(c, 1.4); return clamp(pow(abs(c), 8.0), 0.0, 1.0); }
`;
export const CAUS_VERT = `{ vec4 cw = vec4(transformed,1.0);
  #ifdef USE_INSTANCING
    cw = instanceMatrix * cw;
  #endif
  vCW = (modelMatrix * cw).xyz; vCN = normalize(mat3(modelMatrix) * objectNormal); }`;
export const CAUS_FRAG = `{ float cc = caustic(vCW.xz * 0.17, uT * 0.55) + 0.5 * caustic(vCW.xz * 0.31 + 3.0, uT * 0.4);
  gl_FragColor.rgb += vec3(0.7, 1.0, 0.95) * cc * uCaus * smoothstep(-0.2, 0.9, vCN.y); }`;
export function caustify(mat, strength = 0.35, extraVertex = null) {
  const uC = { value: strength };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uT = U.uT; sh.uniforms.uCaus = uC; sh.uniforms.uCrabs = U.uCrabs;
    sh.vertexShader = "uniform float uT; uniform vec4 uCrabs[4]; varying vec3 vCW; varying vec3 vCN;\n" + sh.vertexShader.replace("#include <project_vertex>", (extraVertex || "#include <project_vertex>") + "\n" + CAUS_VERT);
    sh.fragmentShader = "uniform float uT; uniform float uCaus; varying vec3 vCW; varying vec3 vCN;\n" + CAUSTIC_FN + sh.fragmentShader.replace("#include <tonemapping_fragment>", CAUS_FRAG + "\n#include <tonemapping_fragment>");
  };
  mat.customProgramCacheKey = () => "caus" + (extraVertex ? extraVertex.length : 0);
  return mat;
}

// sway for grass/kelp: bends with height, pushed aside by crabs
const SWAY_VERT = `
  vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  vec4 wp4 = instanceMatrix * vec4(transformed, 1.0);
  float hk = clamp(position.y, 0.0, 1.0); float kk = hk * hk;
  float hgt = length(vec3(instanceMatrix[1][0], instanceMatrix[1][1], instanceMatrix[1][2]));
  vec2 sw = vec2(sin(uT * 1.2 + ip.x * 0.23 + ip.z * 0.17), cos(uT * 0.9 + ip.z * 0.21)) * 0.16 + vec2(sin(uT * 2.3 + ip.x * 0.7), 0.0) * 0.05;
  vec2 push = vec2(0.0);
  for (int c = 0; c < 4; c++) { vec2 d = ip.xz - uCrabs[c].xy; float L = length(d) + 1e-3; float f = (1.0 - smoothstep(0.0, uCrabs[c].z, L)) * uCrabs[c].w; push += d / L * f * 0.9; }
  wp4.xz += (sw * hgt * 0.35 + push * min(hgt, 2.0)) * kk;
  wp4.y -= length(push) * kk * min(hgt, 2.0) * 0.45;
  vec4 mvPosition = viewMatrix * modelMatrix * wp4;
  gl_Position = projectionMatrix * mvPosition;`;

// ───────── textures ─────────
function sandTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 256; const x = c.getContext("2d");
  const img = x.createImageData(256, 256);
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
    const rip = Math.sin((i + Math.sin(j * 0.049) * 9 + Math.sin(j * 0.11 + i * 0.02) * 5) * 0.098) * 0.5 + 0.5;
    const v = 226 + (Math.random() - 0.5) * 30 + rip * 9;
    const k = (j * 256 + i) * 4; img.data[k] = v; img.data[k + 1] = v * 0.98; img.data[k + 2] = v * 0.93; img.data[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(45, 45); t.anisotropy = 4;
  return t;
}
function softTex(inner = "rgba(255,255,255,1)", outer = "rgba(255,255,255,0)") {
  const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d");
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, inner); g.addColorStop(1, outer);
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}
function rayTex() {
  const c = document.createElement("canvas"); c.width = 64; c.height = 256; const x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, "rgba(220,255,250,0.55)"); g.addColorStop(1, "rgba(220,255,250,0)");
  x.fillStyle = g; x.fillRect(0, 0, 64, 256);
  x.globalCompositeOperation = "destination-in";
  const h = x.createLinearGradient(0, 0, 64, 0); h.addColorStop(0, "rgba(0,0,0,0)"); h.addColorStop(0.5, "rgba(0,0,0,1)"); h.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = h; x.fillRect(0, 0, 64, 256);
  return new THREE.CanvasTexture(c);
}
function fanTex() {
  const c = document.createElement("canvas"); c.width = c.height = 256; const x = c.getContext("2d");
  x.strokeStyle = "#fff"; x.lineCap = "round";
  const rec = (px, py, a, len, w, d) => {
    const ex = px + Math.cos(a) * len, ey = py - Math.sin(a) * len;
    x.lineWidth = w; x.beginPath(); x.moveTo(px, py); x.lineTo(ex, ey); x.stroke();
    if (d < 6) { rec(ex, ey, a + 0.32, len * 0.78, w * 0.72, d + 1); rec(ex, ey, a - 0.32, len * 0.78, w * 0.72, d + 1); }
  };
  rec(128, 250, Math.PI / 2, 60, 9, 0);
  x.lineWidth = 1.6; for (let r = 40; r < 240; r += 14) { x.beginPath(); x.arc(128, 250, r, Math.PI * 1.08, Math.PI * 1.92); x.stroke(); }
  return new THREE.CanvasTexture(c);
}

// ───────── builders ─────────
const V3 = THREE.Vector3;
function colorGeo(g, fn) { const p = g.attributes.position, c = new Float32Array(p.count * 3), col = new THREE.Color(); for (let i = 0; i < p.count; i++) { fn(col, p.getX(i), p.getY(i), p.getZ(i), i); c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; } g.setAttribute("color", new THREE.BufferAttribute(c, 3)); return g; }
function stripUV(g) { g.deleteAttribute("uv"); return g; }

function staghorn(rng, base, tip) {
  const parts = [], cb = new THREE.Color(base), ct = new THREE.Color(tip);
  const grow = (p, dir, len, rad, depth) => {
    const end = p.clone().addScaledVector(dir, len);
    const g = new THREE.CylinderGeometry(rad * 0.72, rad, len, 7, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), dir));
    const mid = p.clone().addScaledVector(dir, len / 2); g.translate(mid.x, mid.y, mid.z);
    const k0 = depth / 4, k1 = (depth + 1) / 4;
    colorGeo(stripUV(g), (c, x, y, z) => { const t = ((y - p.y) / Math.max(0.01, end.y - p.y)); c.copy(cb).lerp(ct, Math.min(1, k0 + (k1 - k0) * t)); });
    parts.push(g);
    if (depth >= 3) { const s = new THREE.SphereGeometry(rad * 0.85, 7, 5); s.translate(end.x, end.y, end.z); colorGeo(stripUV(s), (c) => c.copy(ct).offsetHSL(0, 0, 0.08)); parts.push(s); return; }
    const n = 2 + (rng() < 0.45 ? 1 : 0);
    for (let k = 0; k < n; k++) grow(end, dir.clone().add(new V3((rng() - 0.5) * 1.3, 0.25 + rng() * 0.3, (rng() - 0.5) * 1.3)).normalize(), len * (0.72 + rng() * 0.15), rad * 0.72, depth + 1);
  };
  for (let k = 0; k < 5; k++) grow(new V3((rng() - 0.5) * 0.5, -0.05, (rng() - 0.5) * 0.5), new V3((rng() - 0.5) * 0.9, 1, (rng() - 0.5) * 0.9).normalize(), 0.75 + rng() * 0.3, 0.13, 0);
  const g = mergeGeometries(parts); g.computeVertexNormals(); return g;
}
function brainCoral(base, ridge) {
  const g = new THREE.SphereGeometry(1, 56, 28, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const p = g.attributes.position, v = new V3(); const rr = [];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = noise2(v.x * 2.4 + 5, v.z * 2.4) * 6 + noise2(v.y * 3, v.x * 3) * 3;
    const r = Math.abs(Math.sin((v.x * 4 + v.z * 3 + n) * 2.2));
    rr.push(r); v.multiplyScalar(1 + 0.06 * (1 - r)); p.setXYZ(i, v.x, v.y * 0.72, v.z);
  }
  g.computeVertexNormals();
  const cb = new THREE.Color(base), cr = new THREE.Color(ridge);
  return colorGeo(stripUV(g), (c, x, y, z, i) => c.copy(cr).lerp(cb, rr[i]));
}
function rockGeo(seed) {
  const g = new THREE.DodecahedronGeometry(1, 2); const p = g.attributes.position, v = new V3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = fbm(v.x * 1.3 + seed, v.z * 1.3 + v.y * 1.1, 3); v.multiplyScalar(0.75 + n * 0.55); v.y = v.y * 0.7; p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  const n = g.attributes.normal, a = new THREE.Color("#71798c"), b = new THREE.Color("#8d7aa3"), m = new THREE.Color("#5e8a5a");
  return colorGeo(stripUV(g), (c, x, y, z, i) => c.copy(a).lerp(b, noise2(x * 3 + seed, z * 3)).lerp(m, sstep(0.55, 0.9, n.getY(i)) * 0.7));
}
function anemone(rng, col, tipCol) {
  const parts = [];
  for (let k = 0; k < 9; k++) {
    const h = 0.6 + rng() * 0.9, a = rng() * Math.PI * 2, r = rng() * 0.35;
    const g = new THREE.CylinderGeometry(0.09, 0.12, h, 7, 3, true);
    g.translate(Math.cos(a) * r, h / 2, Math.sin(a) * r);
    colorGeo(stripUV(g), (c, x, y) => c.set(col).lerp(new THREE.Color(tipCol), sstep(h * 0.6, h, y)));
    parts.push(g);
  }
  const g = mergeGeometries(parts); g.computeVertexNormals(); return g;
}
function starGeo() {
  const s = new THREE.Shape();
  for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI * 2, r = i % 2 ? 0.16 : 0.42; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 });
  g.rotateX(-Math.PI / 2); return stripUV(g);
}
function fishGeo() {
  const body = new THREE.SphereGeometry(0.2, 10, 8); body.scale(0.55, 0.8, 1.6);
  const tail = new THREE.ConeGeometry(0.16, 0.28, 4); tail.rotateX(-Math.PI / 2); tail.translate(0, 0, -0.42);
  const g = mergeGeometries([stripUV(body), stripUV(tail)]); g.computeVertexNormals(); return g;
}

// ───────── world ─────────
export function buildSea({ mobile, houseModels, houseGrids }) {
  const scene = new THREE.Scene();
  const rng = rngOf(77);
  const fogCol = new THREE.Color("#1a7489");
  scene.fog = new THREE.FogExp2(fogCol, 0.0165);
  scene.background = fogCol;
  scene.add(new THREE.HemisphereLight(0xc8fbff, 0x2c5d58, 1.5));
  const sun = new THREE.DirectionalLight(0xe8fdff, 1.5); sun.position.set(-10, 60, 20); scene.add(sun);

  // gradient backdrop (lighter towards the surface)
  const back = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color("#5fc9cf") }, mid: { value: fogCol }, bot: { value: new THREE.Color("#0c4255") } },
    vertexShader: "varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec3 vD;
      void main(){ vec3 c = mix(mid, top, smoothstep(0.05, 0.85, vD.y)); c = mix(c, bot, smoothstep(0.0, -0.6, vD.y)); gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
      }`,
  }));
  back.renderOrder = -1; scene.add(back);

  // ── obstacles (scanned into the walkable ground) ──
  const obstacles = []; // {x,z,r,h,b,dome}
  const grid = new Map(); const GC = 8;
  const addObs = (o) => { obstacles.push(o); const x0 = Math.floor((o.x - o.r) / GC), x1 = Math.floor((o.x + o.r) / GC), z0 = Math.floor((o.z - o.r) / GC), z1 = Math.floor((o.z + o.r) / GC); for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const k = i + "," + j; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(o); } };

  // ── houses ──
  const houses = {};
  for (const id in HOUSES) {
    const H = HOUSES[id], g = houseGrids[H.model];
    const m = houseModels[H.model].clone(true);
    m.traverse((o) => { if (o.isMesh) { o.material = caustify(o.material.clone(), 0.28); o.material.roughness = 0.75; o.material.metalness = 0; } });
    const ry = Math.atan2(-H.x, -H.z);
    const base = terrainAt(H.x, H.z) - 0.35;
    m.scale.setScalar(HOUSE_S); m.rotation.y = ry; m.position.set(H.x, base, H.z);
    scene.add(m);
    const hh = new Int16Array(Uint8Array.from(atob(g.h), (c) => c.charCodeAt(0)).buffer);
    const zf = g.z0 + g.nz * g.cs; // front edge (local, normalised)
    const cos = Math.cos(ry), sin = Math.sin(ry);
    const toWorld = (lx, lz) => ({ x: H.x + (lx * cos + lz * sin) * HOUSE_S, z: H.z + (-lx * sin + lz * cos) * HOUSE_S });
    const box = new THREE.Box3().setFromObject(m);
    houses[id] = {
      ...H, ry, base, g, hh, cos, sin, model: m, top: box.max.y,
      start: toWorld(0, zf * 0.35), door: toWorld(0, zf + 0.04), out: toWorld(0, zf + 0.42),
      sample(x, z) {
        const dx = (x - H.x) / HOUSE_S, dz = (z - H.z) / HOUSE_S;
        const lx = dx * cos - dz * sin, lz = dx * sin + dz * cos;
        const i = Math.floor((lx - g.x0) / g.cs), j = Math.floor((lz - g.z0) / g.cs);
        if (i < 0 || j < 0 || i >= g.nx || j >= g.nz) return -1e9;
        const v = hh[j * g.nx + i]; return v === -32768 ? -1e9 : base + v * g.scale * HOUSE_S;
      },
      chimney: new V3(H.x, box.max.y - 1, H.z),
    };
  }
  const nearHouse = (x, z, pad) => Object.values(houses).some((h) => Math.hypot(x - h.x, z - h.z) < pad);
  const onPath = (x, z, w) => Object.values(houses).some((h) => segDist(x, z, h.x, h.z, 0, 0) < w);

  // ── seabed terrain ──
  const SZ = 200, SEG = mobile ? 200 : 280;
  const tg = new THREE.PlaneGeometry(SZ, SZ, SEG, SEG); tg.rotateX(-Math.PI / 2);
  const tp = tg.attributes.position, tc = new Float32Array(tp.count * 3);
  const sand = new THREE.Color("#ead9ae"), sandD = new THREE.Color("#c7b98f"), moss = new THREE.Color("#8fa86a"), rockA = new THREE.Color("#6b7a8a"), rockB = new THREE.Color("#85709e"), col = new THREE.Color();
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i), z = tp.getZ(i), h = terrainAt(x, z); tp.setY(i, h);
    const w = sstep(52, 66, superR(x, z));
    col.copy(sand).lerp(sandD, sstep(0.2, -1.2, h) * 0.6 + (fbm(x * 0.07, z * 0.07, 3) - 0.5) * 0.5);
    col.lerp(moss, grassMask(x, z) * 0.55);
    col.lerp(rockA, w).lerp(rockB, w * fbm(x * 0.08 + 9, z * 0.08, 3) * 0.8);
    tc[i * 3] = col.r; tc[i * 3 + 1] = col.g; tc[i * 3 + 2] = col.b;
  }
  tg.setAttribute("color", new THREE.BufferAttribute(tc, 3)); tg.computeVertexNormals();
  const terrain = new THREE.Mesh(tg, caustify(new THREE.MeshStandardMaterial({ map: sandTexture(), vertexColors: true, roughness: 1 }), 0.55));
  scene.add(terrain);

  function grassMask(x, z) {
    let m = sstep(0.5, 0.6, fbm(x * 0.045 + 11, z * 0.045 - 4, 3)) * (1 - sstep(48, 56, superR(x, z)));
    m *= sstep(8, 12, Math.hypot(x, z));
    return m;
  }

  // ── seagrass + kelp (instanced, swaying, parted by crabs) ──
  const swayMat = (color) => caustify(new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.85 }), 0.15, SWAY_VERT);
  const blade = new THREE.PlaneGeometry(0.14, 1, 1, 4); blade.translate(0, 0.5, 0);
  { const p = blade.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - p.getY(i) * 0.85)); }
  const NG = mobile ? 4200 : 7500, dummy = new THREE.Object3D();
  const grass = new THREE.InstancedMesh(blade, swayMat(0xffffff), NG);
  let n = 0, tries = 0;
  while (n < NG && tries < NG * 40) {
    tries++;
    const x = (rng() - 0.5) * 110, z = (rng() - 0.5) * 110;
    if (rng() > grassMask(x, z) || nearHouse(x, z, 10) || onPath(x, z, 2.2)) continue;
    dummy.position.set(x, terrainAt(x, z) - 0.05, z); dummy.rotation.set((rng() - 0.5) * 0.3, rng() * 6.28, (rng() - 0.5) * 0.3);
    dummy.scale.set(1 + rng() * 0.8, 1.1 + rng() * 1.8, 1); dummy.updateMatrix();
    grass.setMatrixAt(n, dummy.matrix); grass.setColorAt(n, new THREE.Color().setHSL(0.22 + rng() * 0.09, 0.55, 0.3 + rng() * 0.16)); n++;
  }
  grass.count = n; grass.frustumCulled = false; scene.add(grass);
  const kelpBlade = new THREE.PlaneGeometry(0.7, 1, 1, 8); kelpBlade.translate(0, 0.5, 0);
  { const p = kelpBlade.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (0.4 + Math.sin(y * Math.PI) * 0.9)); } }
  const NK = mobile ? 260 : 420, kelp = new THREE.InstancedMesh(kelpBlade, swayMat(0xffffff), NK);
  for (let i = 0; i < NK; i++) {
    let x, z, r; do { const a = rng() * Math.PI * 2, d = 50 + rng() * 22; x = Math.cos(a) * d * 1.08; z = Math.sin(a) * d * 1.08; r = superR(x, z); } while (r < 52 || r > 74);
    dummy.position.set(x, terrainAt(x, z) - 0.3, z); dummy.rotation.set(0, rng() * 6.28, 0); dummy.scale.set(1, 7 + rng() * 12, 1); dummy.updateMatrix();
    kelp.setMatrixAt(i, dummy.matrix); kelp.setColorAt(i, new THREE.Color().setHSL(0.15 + rng() * 0.08, 0.5, 0.26 + rng() * 0.1));
  }
  kelp.frustumCulled = false; scene.add(kelp);

  // ── corals, rocks, anemones, fans, starfish ──
  const place = (minR, maxR, pad, avoidPath = 3) => {
    for (let t = 0; t < 400; t++) {
      const x = (rng() - 0.5) * 2 * maxR, z = (rng() - 0.5) * 2 * maxR, r = superR(x, z);
      if (r < minR || r > maxR || nearHouse(x, z, 11 + pad) || onPath(x, z, avoidPath + pad) || Math.hypot(x, z) < 9 + pad) continue;
      if (obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + pad + 0.8)) continue;
      return { x, z };
    }
    return null;
  };
  const instance = (geo, mat, list) => { const im = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((s, i) => { dummy.position.set(s.x, s.y, s.z); dummy.rotation.set(0, s.ry || 0, 0); dummy.scale.set(s.sx || s.s, s.sy || s.s, s.sz || s.s); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); }); scene.add(im); return im; };

  // rocks (domes you can climb when small)
  const rockGeos = [rockGeo(1), rockGeo(7), rockGeo(13)], rockMat = caustify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), 0.45);
  const rockLists = [[], [], []];
  const addRock = (x, z, s) => { const y = terrainAt(x, z) - s * 0.15; rockLists[(rng() * 3) | 0].push({ x, y, z, s, sy: s * (0.8 + rng() * 0.5), ry: rng() * 6.28 }); addObs({ x, z, r: s * 0.9, h: s * 0.65, b: y, dome: true }); };
  for (let i = 0; i < 16; i++) { const p = place(14, 50, 3); if (p) addRock(p.x, p.z, 2 + rng() * 3.5); }
  for (let i = 0; i < 8; i++) { const a = Math.PI / 4 + (rng() - 0.5) * 0.6, d = 38 + rng() * 10; addRock(Math.cos(a) * d, Math.sin(a) * d, 3 + rng() * 4); } // SE corner garden
  rockLists.forEach((l, i) => l.length && instance(rockGeos[i], rockMat, l));

  // staghorn corals
  const stagPal = [["#c94f7c", "#ffc2d9"], ["#d9622b", "#ffd28a"], ["#6f4fc9", "#d9c2ff"], ["#2b9fa3", "#b8fff2"]];
  stagPal.forEach(([a, b], i) => {
    const geo = staghorn(rng, a, b), list = [];
    for (let k = 0; k < (mobile ? 9 : 13); k++) {
      const p = place(10, 52, 1.2, 2.5); if (!p) continue;
      const s = 1.6 + rng() * 1.8, y = terrainAt(p.x, p.z) - 0.1;
      list.push({ x: p.x, y, z: p.z, s, ry: rng() * 6.28 }); addObs({ x: p.x, z: p.z, r: s * 0.55, h: s * 1.7, b: y, dome: false });
    }
    if (list.length) instance(geo, caustify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }), 0.3), list);
  });
  // brain corals (low domes, climbable)
  [["#d8d56a", "#8e9a3c"], ["#e7a3c8", "#9c5a86"], ["#7fd0c6", "#2f7f86"]].forEach(([a, b]) => {
    const geo = brainCoral(a, b), list = [];
    for (let k = 0; k < 7; k++) { const p = place(10, 52, 0.8, 2); if (!p) continue; const s = 0.9 + rng() * 1.5, y = terrainAt(p.x, p.z) - 0.15; list.push({ x: p.x, y, z: p.z, s, ry: rng() * 6.28 }); addObs({ x: p.x, z: p.z, r: s * 0.98, h: s * 0.72, b: y, dome: true }); }
    if (list.length) instance(geo, caustify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), 0.35), list);
  });
  // glowing anemone clusters (match the glowing houses)
  [["#3b7cc9", "#9ff7ff"], ["#a33b8e", "#ffb3f0"], ["#d97a2b", "#fff09a"]].forEach(([a, b]) => {
    const geo = anemone(rng, a, b), list = [];
    for (let k = 0; k < 7; k++) { const p = place(8, 52, 0.6, 2); if (!p) continue; const s = 1 + rng() * 0.9, y = terrainAt(p.x, p.z) - 0.05; list.push({ x: p.x, y, z: p.z, s, ry: rng() * 6.28 }); addObs({ x: p.x, z: p.z, r: s * 0.45, h: s * 1.4, b: y, dome: false }); }
    if (list.length) instance(geo, caustify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, emissive: new THREE.Color(b), emissiveIntensity: 0.18 }), 0.2), list);
  });
  // sea fans
  const fanMap = fanTex(); const fans = [];
  ["#e2455f", "#9b5de5", "#ff8c42", "#e2455f", "#f15bb5"].forEach((c) => {
    for (let k = 0; k < (mobile ? 3 : 4); k++) {
      const p = place(12, 52, 1, 2.5); if (!p) continue;
      const s = 2 + rng() * 2.2, m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), caustify(new THREE.MeshStandardMaterial({ color: c, map: fanMap, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.8 }), 0.2));
      m.scale.set(s * 1.1, s, 1); m.position.set(p.x, terrainAt(p.x, p.z) - 0.1, p.z); m.rotation.y = rng() * 6.28; m.userData.ph = rng() * 6;
      scene.add(m); fans.push(m); addObs({ x: p.x, z: p.z, r: 0.5, h: s, b: m.position.y, dome: false });
    }
  });
  // starfish & shells scattered on the sand (decor, no collision)
  const stars = [];
  for (let i = 0; i < 70; i++) { const p = place(6, 50, 0, 0.5); if (!p) continue; stars.push({ x: p.x, y: terrainAt(p.x, p.z) + 0.02, z: p.z, s: 0.6 + rng() * 0.6, ry: rng() * 6.28 }); }
  const starIm = instance(starGeo(), caustify(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), 0.3), stars);
  const starCols = ["#ff7b54", "#ffb4a2", "#f9c74f", "#e5383b", "#c77dff"];
  stars.forEach((s, i) => starIm.setColorAt(i, new THREE.Color(starCols[i % starCols.length])));

  // ── light shafts, surface, marine snow, bubbles, fish ──
  const rays = [];
  const rmat = new THREE.MeshBasicMaterial({ map: rayTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
  for (let i = 0; i < 9; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0), rmat.clone());
    const a = rng() * 6.28, d = 8 + rng() * 40; m.position.set(Math.cos(a) * d, SURFACE, Math.sin(a) * d);
    m.scale.set(4 + rng() * 6, 40, 1); m.rotation.set(0, rng() * 3.14, 0.22); m.userData.ph = rng() * 6; m.renderOrder = 3;
    scene.add(m); rays.push(m);
  }
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, uniforms: { uT: U.uT },
    vertexShader: "varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }",
    fragmentShader: `uniform float uT; varying vec3 vW;` + CAUSTIC_FN + `
      void main(){ float c = caustic(vW.xz*0.05, uT*0.3); float d = length(vW.xz)/200.0;
      vec3 col = mix(vec3(0.75,1.0,0.98), vec3(0.3,0.75,0.8), d) + c*0.4;
      gl_FragColor = vec4(col, (0.85 - d*0.6));
      #include <colorspace_fragment>
      }`,
  }));
  surface.position.y = SURFACE; scene.add(surface);

  const NS = mobile ? 700 : 1400, snowPos = new Float32Array(NS * 3);
  for (let i = 0; i < NS; i++) { snowPos[i * 3] = (rng() - 0.5) * 60; snowPos[i * 3 + 1] = rng() * 30; snowPos[i * 3 + 2] = (rng() - 0.5) * 60; }
  const snowGeo = new THREE.BufferGeometry(); snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
  const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ map: softTex(), size: 0.22, transparent: true, opacity: 0.6, depthWrite: false, color: 0xd8fff8 }));
  snow.frustumCulled = false; scene.add(snow);

  const bubMat = new THREE.MeshStandardMaterial({ color: 0xdffcff, transparent: true, opacity: 0.55, roughness: 0.1, emissive: 0x2a6f7a, emissiveIntensity: 0.4 });
  const bubGeo = new THREE.SphereGeometry(1, 10, 8);
  const NB = 160, bubbles = new THREE.InstancedMesh(bubGeo, bubMat, NB), bubs = [];
  for (let i = 0; i < NB; i++) { bubs.push({ p: new V3(0, -999, 0), v: 0, s: 0, life: 0 }); dummy.position.set(0, -999, 0); dummy.updateMatrix(); bubbles.setMatrixAt(i, dummy.matrix); }
  bubbles.frustumCulled = false; scene.add(bubbles);
  let bi = 0;
  const bubble = (x, y, z, size = 0.12, spread = 0.3) => { const b = bubs[bi]; bi = (bi + 1) % NB; b.p.set(x + (Math.random() - 0.5) * spread, y, z + (Math.random() - 0.5) * spread); b.v = 1.5 + Math.random() * 1.5; b.s = size * (0.6 + Math.random() * 0.8); b.life = 9; b.ph = Math.random() * 6; };

  const schools = [];
  [["#ffb703", 22, 0, 0, 18, 7], ["#4cc9f0", 18, 20, 10, 12, 10], ["#f15bb5", 14, -16, 14, 10, 5]].forEach(([c, count, cx, cz, R, Y]) => {
    const im = new THREE.InstancedMesh(fishGeo(), caustify(new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, emissive: c, emissiveIntensity: 0.12 }), 0.2), count);
    im.frustumCulled = false; scene.add(im);
    schools.push({ im, count, cx, cz, R, Y, off: [...Array(count)].map(() => new V3((rng() - 0.5) * 4, (rng() - 0.5) * 2, (rng() - 0.5) * 4)), sp: 0.12 + rng() * 0.08, ph: rng() * 6 });
  });

  // ── ground query (terrain + houses + obstacles) ──
  function groundAt(x, z) {
    let h = terrainAt(x, z);
    for (const id in houses) { const H = houses[id]; if (Math.abs(x - H.x) < 14 && Math.abs(z - H.z) < 14) h = Math.max(h, H.sample(x, z)); }
    const cell = grid.get(Math.floor(x / GC) + "," + Math.floor(z / GC));
    if (cell) for (const o of cell) {
      const d = Math.hypot(x - o.x, z - o.z); if (d >= o.r) continue;
      h = Math.max(h, o.dome ? o.b + o.h * Math.sqrt(1 - (d / o.r) ** 2) : o.b + o.h);
    }
    return h;
  }
  function diggable(x, z) {
    if (superR(x, z) > 50) return false;
    return groundAt(x, z) - terrainAt(x, z) < 0.05;
  }

  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new V3(), tmpP = new V3(), tmpE = new THREE.Euler();
  let bubbleT = 0;
  function update(t, dt, camera, crabs) {
    U.uT.value = t;
    back.position.copy(camera.position);
    crabs.slice(0, 4).forEach((c, i) => U.uCrabs.value[i].set(c.x, c.z, 2.6, c.on ? 1 : 0));
    for (let i = crabs.length; i < 4; i++) U.uCrabs.value[i].w = 0;
    rays.forEach((r) => { r.material.opacity = 0.35 + Math.sin(t * 0.4 + r.userData.ph) * 0.25; r.rotation.z = 0.22 + Math.sin(t * 0.15 + r.userData.ph) * 0.06; });
    fans.forEach((f) => (f.rotation.x = Math.sin(t * 1.1 + f.userData.ph) * 0.08));
    // marine snow follows the camera
    const sp = snow.geometry.attributes.position;
    for (let i = 0; i < NS; i++) {
      let x = sp.getX(i), y = sp.getY(i) - dt * 0.25, z = sp.getZ(i) + Math.sin(t * 0.3 + i) * dt * 0.1;
      const dx = x - camera.position.x, dz = z - camera.position.z;
      if (dx > 30) x -= 60; else if (dx < -30) x += 60;
      if (dz > 30) z -= 60; else if (dz < -30) z += 60;
      if (y < -2) y += 30;
      sp.setXYZ(i, x, y, z);
    }
    sp.needsUpdate = true;
    // house chimney bubbles
    bubbleT -= dt;
    if (bubbleT < 0) { bubbleT = 0.18; for (const id in houses) { const c = houses[id].chimney; bubble(c.x, c.y, c.z, 0.14, 1.2); } }
    for (let i = 0; i < NB; i++) {
      const b = bubs[i];
      if (b.life > 0) { b.life -= dt; b.p.y += b.v * dt; b.p.x += Math.sin(t * 3 + b.ph) * dt * 0.3; if (b.p.y > SURFACE) b.life = 0; }
      dummy.position.copy(b.life > 0 ? b.p : tmpP.set(0, -999, 0)); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(b.life > 0 ? b.s : 0.001); dummy.updateMatrix();
      bubbles.setMatrixAt(i, dummy.matrix);
    }
    bubbles.instanceMatrix.needsUpdate = true;
    // fish
    for (const S of schools) {
      const a = t * S.sp + S.ph;
      const cx = S.cx + Math.cos(a) * S.R, cz = S.cz + Math.sin(a * 1.3) * S.R * 0.7, cy = terrainAt(cx, cz) + S.Y + Math.sin(a * 2) * 1.5;
      const dir = new V3(-Math.sin(a) * S.R, 0, Math.cos(a * 1.3) * S.R * 0.91).normalize();
      for (let i = 0; i < S.count; i++) {
        const o = S.off[i];
        dummy.position.set(cx + o.x + Math.sin(t * 2 + i) * 0.3, cy + o.y, cz + o.z);
        dummy.rotation.set(0, Math.atan2(dir.x, dir.z) + Math.sin(t * 9 + i) * 0.15, 0); dummy.scale.setScalar(1); dummy.updateMatrix();
        S.im.setMatrixAt(i, dummy.matrix);
      }
      S.im.instanceMatrix.needsUpdate = true;
    }
  }
  return { scene, groundAt, terrainAt, diggable, houses, update, bubble, WALK_R, superR };
}
