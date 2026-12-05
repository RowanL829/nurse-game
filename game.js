import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from './vendor/addons/environments/RoomEnvironment.js';
import * as SkeletonUtils from './vendor/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from './vendor/addons/utils/BufferGeometryUtils.js';

/* ============ 基础 ============ */
const $ = id => document.getElementById(id);
const app = $('app'), ui = $('ui'), hintEl = $('hint'), bigEl = $('big');
const V3 = THREE.Vector3, Q4 = THREE.Quaternion;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = k => k * k * (3 - 2 * k);
function lerpAngle(a, b, k) {
  const d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * k;
}
const MOBILE = matchMedia('(pointer:coarse)').matches;

let W = 1, H = 1, rot = false;
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MOBILE ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0d10);
const camera = new THREE.PerspectiveCamera(58, 1, 0.12, 80);

function resize() {
  const pw = window.innerWidth, ph = window.innerHeight;
  rot = ph > pw;                       // 竖屏时把整个画面转 90°，强制横屏
  W = rot ? ph : pw; H = rot ? pw : ph;
  app.style.width = W + 'px'; app.style.height = H + 'px';
  app.style.transform = rot ? 'rotate(90deg) translateY(-100%)' : '';
  renderer.setSize(W, H, false);
  camera.aspect = W / H; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 300));
resize();
const mapPt = e => rot ? { x: e.clientY, y: window.innerWidth - e.clientX } : { x: e.clientX, y: e.clientY };

/* ============ 灯光：环境贴图 + 冷白顶光 ============ */
{
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
}
const hemi = new THREE.HemisphereLight(0xf4f8ff, 0xd6d0c6, 1.35);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xf4f8ff, 1.0);
sun.castShadow = true;
sun.shadow.mapSize.set(MOBILE ? 1024 : 2048, MOBILE ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 20 });
sun.shadow.bias = -0.0015; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);

/* ============ 音效（WebAudio 合成） ============ */
let ac = null, noiseBuf = null, sprayGain = null;
function initAudio() {
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2200;
    sprayGain = ac.createGain(); sprayGain.gain.value = 0;
    src.connect(f).connect(sprayGain).connect(ac.destination); src.start();
  } catch (e) { ac = null; }
}
function noise(type, f0, f1, vol, dur, q = 1) {
  if (!ac) return;
  const t = ac.currentTime, s = ac.createBufferSource(); s.buffer = noiseBuf;
  const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(ac.destination); s.start(t, Math.random() * 0.5, dur + 0.05);
}
function tone(type, f0, f1, vol, dur, delay = 0) {
  if (!ac) return;
  const t = ac.currentTime + delay, o = ac.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
}
const sfx = {
  whoosh: () => noise('bandpass', 500, 1500, 0.06, 0.08),
  // 拳肉闷响：低通噪声 + 低频正弦
  punch: n => { noise('lowpass', 900 + (n % 3) * 120, 220, 0.55, 0.07); tone('sine', 150 + (n % 2) * 25, 60, 0.6, 0.09); },
  // 拍手脆响
  clap: () => { noise('bandpass', 2600, 1800, 1.0, 0.06, 2); noise('highpass', 4000, 3000, 0.5, 0.03); tone('square', 1900, 900, 0.12, 0.04); },
  // 寸劲重低音
  cun: () => { tone('sine', 95, 28, 1.0, 0.7); tone('sine', 190, 40, 0.5, 0.25); noise('lowpass', 700, 80, 0.9, 0.35); },
  slam: () => { noise('lowpass', 900, 100, 1.0, 0.4); tone('sine', 100, 30, 1.0, 0.5); },
  thump: () => { noise('lowpass', 500, 100, 0.5, 0.2); tone('sine', 90, 40, 0.5, 0.2); },
  warn: () => { tone('square', 880, 880, 0.07, 0.08); tone('square', 1175, 1175, 0.07, 0.1, 0.09); },
  ding: () => { tone('sine', 1320, 1320, 0.22, 0.7); tone('sine', 1056, 1056, 0.22, 0.9, 0.28); },
  // 木人桩「笃笃」：短促的木鱼声
  wood: n => { tone('triangle', 620 - (n % 3) * 70, 420, 0.5, 0.05); tone('sine', 310, 250, 0.4, 0.07); noise('bandpass', 1100, 800, 0.5, 0.035, 6); },
  kick: () => { noise('lowpass', 700, 140, 0.8, 0.12); tone('sine', 120, 42, 0.8, 0.14); },
  block: () => { noise('highpass', 3200, 2200, 0.45, 0.05); tone('square', 1400, 700, 0.1, 0.05); tone('sine', 220, 120, 0.4, 0.08); },
  pick: () => { noise('bandpass', 1800, 900, 0.3, 0.08); tone('triangle', 300, 200, 0.2, 0.1); },
  clatter: () => { noise('bandpass', 3000, 1500, 0.3, 0.12, 3); },
  alarm: () => { for (let i = 0; i < 8; i++) tone('square', i % 2 ? 620 : 830, i % 2 ? 620 : 830, 0.09, 0.3, i * 0.32); },
  spray: on => { if (ac && sprayGain) sprayGain.gain.setTargetAtTime(on ? 0.25 : 0, ac.currentTime, 0.04); },
};

/* ============ 贴图 ============ */
const manager = new THREE.LoadingManager();
manager.onProgress = (_u, n, total) => {
  const p = Math.round(n / total * 100);
  $('loadT').textContent = `正在进入医院… ${p}%`; $('loadB').style.width = p + '%';
};
const texLoader = new THREE.TextureLoader(manager);
function loadTex(file, srgb, dir = 'tex', onLoad) {
  const t = texLoader.load(`./assets/${dir}/` + file, onLoad, undefined, () => {});
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
texLoader.load('./assets/tex/plaster_diff.jpg', t => {
  const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d');
  x.drawImage(t.image, 0, 0, 512, 512); x.fillStyle = 'rgba(255,250,240,0.86)'; x.fillRect(0, 0, 512, 512);   // 暖白，别发灰
  const m = new THREE.CanvasTexture(c); m.colorSpace = THREE.SRGBColorSpace; m.wrapS = m.wrapT = THREE.RepeatWrapping; m.anisotropy = 4;
  M.plaster.map = m; M.plaster.needsUpdate = true;
});
const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function textTex(text, o = {}) {
  const w = o.w || 512, h = o.h || 128;
  return canvasTex(w, h, x => {
    x.fillStyle = o.bg || '#2b3138'; x.fillRect(0, 0, w, h);
    if (o.border) { x.strokeStyle = o.border; x.lineWidth = 8; x.strokeRect(4, 4, w - 8, h - 8); }
    x.fillStyle = o.fg || '#fff'; x.font = `${o.weight || 'bold'} ${o.size || Math.round(h * 0.56)}px ${FONT}`;
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, h / 2 + 2);
  });
}

/* ============ 场景搭建：合批几何体 ============ */
const std = (color, rough = 0.7, metal = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
const M = {
  plaster: std(0xfff8ec, 0.9, 0, { envMapIntensity: 0.45, emissive: 0xfff0dc, emissiveIntensity: 0.2 }),
  floor: std(0xd8d0c2, 0.45, 0, { map: loadTex('floor.jpg', true, 'gen'), envMapIntensity: 0.9 }),          // v3：GPT 地砖，一张图 4×4 块
  wood: std(0xffffff, 0.55, 0, { map: loadTex('wood_diff.jpg', true) }),
  white: std(0xf4f4f2, 0.35), cream: std(0xe9e2d2, 0.6), rail: std(0xeeeeea, 0.5),
  teal: std(0x2f9c98, 0.45), skirt: std(0x6f7a80, 0.6),
  metal: std(0xc9ced3, 0.3, 0.85), dark: std(0x23262b, 0.5), black: std(0x101114, 0.35),
  seat: std(0x1f5fae, 0.35), sheet: std(0xf7f8fa, 0.9), blanket: std(0xbfd9ea, 0.95), curtain: std(0x66c2c4, 0.9),
  doorLeaf: std(0xe6dcc6, 0.5), glass: std(0x2c3b46, 0.08, 0.2), red: std(0xc8201e, 0.4), green: std(0x3d8a4a, 0.8),
  pot: std(0xb9b2a6, 0.7), paper: std(0xfafafa, 0.9), blueBox: std(0x3a86c8, 0.6), folder: std(0x2a4f8f, 0.6),
  panel: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
  ceiling: new THREE.MeshBasicMaterial({ color: 0xd9dcdc }),
  glow: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }),
};
M.ceiling.map = canvasTex(128, 128, (x, w, h) => {
  x.fillStyle = '#f2f3f1'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(120,125,125,${Math.random() * 0.22})`; x.fillRect(Math.random() * w, Math.random() * h, 2, 1); }
  x.strokeStyle = '#b9bdbd'; x.lineWidth = 3; x.strokeRect(0, 0, w, h);
});
M.ceiling.map.wrapS = M.ceiling.map.wrapT = THREE.RepeatWrapping;
// v3.1：GPT 贴图，存在就用（加载失败保留上面的程序化兜底）
loadTex('ceiling.jpg', true, 'gen', t => { t.repeat.set(0.25, 0.25); M.ceiling.map = t; M.ceiling.color.set(0xe6e8e8); M.ceiling.needsUpdate = true; });   // 一张图 4×4 块矿棉板，每块 0.6 m
loadTex('curtain.jpg', true, 'gen', t => { M.curtain.map = t; M.curtain.color.set(0xeef6f3); M.curtain.needsUpdate = true; });
M.curtain.side = THREE.DoubleSide;
const CLOTH = { uPajOk: { value: 0 }, uPlaidOk: { value: 0 } };                                  // 病号服 / 格子衫：所有角色共用
CLOTH.uPajama = { value: loadTex('pajama.jpg', true, 'gen', () => { CLOTH.uPajOk.value = 1; }) };
CLOTH.uPlaid = { value: loadTex('plaid.jpg', true, 'gen', () => { CLOTH.uPlaidOk.value = 1; }) };
M.glow.map = canvasTex(64, 64, (x, w, h) => {
  const g = x.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
});

const batches = new Map(), COL = [], camBlock = [];
let FR = null;                                   // 当前局部坐标系（家具组）
function addGeo(mat, geo) {
  if (!geo.index) geo.setIndex([...Array(geo.attributes.position.count).keys()]);   // 拉伸体无索引，合批前补上
  if (FR) geo.applyMatrix4(FR);
  if (!batches.has(mat)) batches.set(mat, []);
  batches.get(mat).push(geo);
}
function uvBox(geo, w, h, d, s) {
  const uv = geo.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0] / s, uv.getY(k) * dims[f][1] / s); }
}
function bx(mat, w, h, d, x, y, z, ry = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (mat === M.plaster) uvBox(g, w, h, d, 2.4); else if (mat === M.wood) uvBox(g, w, h, d, 1.2); else if (mat === M.curtain) uvBox(g, w, h, d, 1);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z); addGeo(mat, g);
}
function cy(mat, r1, r2, h, x, y, z, rx = 0, rz = 0, seg = 12) {
  const g = new THREE.CylinderGeometry(r1, r2, h, seg);
  if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz);
  g.translate(x, y, z); addGeo(mat, g);
}
function sp(mat, r, x, y, z, sx = 1, sy = 1, sz = 1) { const g = new THREE.SphereGeometry(r, 10, 8); g.scale(sx, sy, sz); g.translate(x, y, z); addGeo(mat, g); }
function prism(mat, pts, w, x = 0) {             // pts：[z, y] 截面，沿 x 拉伸 w（做倒角台面）
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(-p[0], p[1]))), { depth: w, bevelEnabled: false });
  g.rotateY(Math.PI / 2); g.translate(x - w / 2, 0, 0); addGeo(mat, g);
}
function curtain(x0, z0, x1, z1, folds) {        // 隔帘：正弦褶皱的布面 + 挂钩
  const len = Math.hypot(x1 - x0, z1 - z0), g = new THREE.PlaneGeometry(len, 1.9, folds * 8, 1), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / len + 0.5, top = p.getY(i) > 0;
    p.setZ(i, Math.sin(u * folds * Math.PI * 2) * (top ? 0.03 : 0.055) + Math.sin(u * 7.3) * 0.012);
    uv.setXY(i, u * len * 1.7, top ? 1.9 : 0);
  }
  g.computeVertexNormals(); g.rotateY(-Math.atan2(z1 - z0, x1 - x0)); g.translate((x0 + x1) / 2, 1.33, (z0 + z1) / 2); addGeo(M.curtain, g);
  for (let k = 0; k <= folds; k++) { const t = k / folds; cy(M.metal, 0.005, 0.005, 0.04, lerp(x0, x1, t), 2.285, lerp(z0, z1, t), 0, 0, 6); }
}
function inFrame(x, z, ry, fn) { FR = new THREE.Matrix4().makeRotationY(ry).setPosition(x, 0, z); fn(); FR = null; }
function solid(x1, z1, x2, z2) {
  if (FR) {
    const pts = [[x1, z1], [x2, z1], [x1, z2], [x2, z2]].map(p => new V3(p[0], 0, p[1]).applyMatrix4(FR));
    x1 = Math.min(...pts.map(p => p.x)); x2 = Math.max(...pts.map(p => p.x));
    z1 = Math.min(...pts.map(p => p.z)); z2 = Math.max(...pts.map(p => p.z));
  }
  COL.push([x1, z1, x2, z2]);
}
function plane(tex, w, h, x, y, z, ry, lit = false) {
  const m = lit ? new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: lit === true ? 0xffffff : lit }) : new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  p.position.set(x, y, z); p.rotation.y = ry; scene.add(p); return p;
}

// v3 标识图集（signs.jpg，2×3）：按格子裁 UV；坐标是 1200×800 下量的像素
const SIGN_TEX = loadTex('signs.jpg', true, 'gen'), BOARD_TEX = loadTex('board.jpg', true, 'gen');
SIGN_TEX.anisotropy = BOARD_TEX.anisotropy = 8;
const SIGN_CELL = { nosmoke: [18, 78, 590, 298], station: [610, 78, 1183, 298], ward: [14, 335, 590, 532], exit: [610, 333, 1185, 533], treat: [14, 572, 590, 748], doctor: [610, 572, 1183, 748] };
const SIGN_MAT = [new THREE.MeshBasicMaterial({ map: SIGN_TEX, toneMapped: false, color: 0xd6d6d6 }), new THREE.MeshBasicMaterial({ map: SIGN_TEX, toneMapped: false })];
function sign(cell, w, x, y, z, ry, lit = false) {
  const [x1, y1, x2, y2] = SIGN_CELL[cell], h = w * (y2 - y1) / (x2 - x1), g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, lerp(x1, x2, uv.getX(i)) / 1200, 1 - lerp(y2, y1, uv.getY(i)) / 800);
  const p = new THREE.Mesh(g, SIGN_MAT[lit ? 1 : 0]); p.position.set(x, y, z); p.rotation.y = ry; scene.add(p); return p;
}

// 碰撞：把圆推出所有 AABB（分步，防止高速穿墙）；返回是否被挡
function moveBody(p, dx, dz, r) {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.08));
  let blocked = false;
  for (let s = 0; s < n; s++) {
    p.x += dx / n; p.z += dz / n;
    for (const o of COL) {
      if (p.x > o[0] - r && p.x < o[2] + r && p.z > o[1] - r && p.z < o[3] + r) {
        const a = p.x - (o[0] - r), b = (o[2] + r) - p.x, c = p.z - (o[1] - r), d = (o[3] + r) - p.z, m = Math.min(a, b, c, d);
        if (m === a) p.x = o[0] - r; else if (m === b) p.x = o[2] + r; else if (m === c) p.z = o[1] - r; else p.z = o[3] + r;
        blocked = true;
      }
    }
  }
  return blocked;
}
const freeAt = (x, z, r) => !COL.some(o => x > o[0] - r && x < o[2] + r && z > o[1] - r && z < o[3] + r);

const WH = 2.8, WT = 0.24;                       // 净高 2.8 m，墙厚 0.24 m
const lamps = [], blinkers = [];
const ROOMS = [[-14, -3.5, -2, 5.5], [-2, -2, 26, 2], [12.5, 2.24, 19.5, 9.5]];   // 小地图用
const BED = { x: 18.4, z: [3.7, 5.95, 8.2] };
const CHAIR_HIT = new V3(-7.75, 0.5, -3.02);     // 寸劲把主家属打到这排候诊椅上
const EXT_POS = new V3(5.5, 0, 1.78);

function buildWorld() {
  /* —— 墙：带青绿扶手带 + 踢脚线 —— */
  function wallSeg(ax, c, a, b, sides) {
    const L = b - a, mid = (a + b) / 2;
    if (L <= 0.01) return;
    if (ax === 'x') { bx(M.plaster, L, WH, WT, mid, WH / 2, c); solid(a, c - WT / 2, b, c + WT / 2); }
    else { bx(M.plaster, WT, WH, L, c, WH / 2, mid); solid(c - WT / 2, a, c + WT / 2, b); }
    for (const s of sides) {
      const o = s * (WT / 2);
      const strip = (mat, hh, y, dep) => ax === 'x' ? bx(mat, L, hh, dep, mid, y, c + o + s * dep / 2) : bx(mat, dep, hh, L, c + o + s * dep / 2, y, mid);
      strip(M.rail, 0.24, 0.92, 0.03); strip(M.teal, 0.12, 0.92, 0.045); strip(M.skirt, 0.13, 0.065, 0.02);
    }
  }
  function wallRun(ax, c, a, b, sides, gaps = []) {
    let cur = a;
    for (const [g1, g2] of gaps) {
      wallSeg(ax, c, cur, g1, sides);
      if (ax === 'x') bx(M.plaster, g2 - g1, WH - 2.1, WT, (g1 + g2) / 2, 2.1 + (WH - 2.1) / 2, c);
      cur = g2;
    }
    wallSeg(ax, c, cur, b, sides);
  }
  const h = WT / 2;
  wallRun('z', -14 - h, -3.5 - WT, 5.5 + WT, [1]);                 // 大厅西
  wallRun('x', -3.5 - h, -14 - WT, -2 + WT, [1]);                  // 大厅南（候诊椅靠这面）
  wallRun('x', 5.5 + h, -14 - WT, -2 + WT, [-1]);                  // 大厅北（护士站背墙）
  wallRun('z', -2 + h, -3.5 - WT, -2, [-1]);                       // 大厅东（走廊口两侧）
  wallRun('z', -2 + h, 2, 5.5 + WT, [-1]);
  wallRun('x', -2 - h, -2, 26 + WT, [1]);                          // 走廊南
  wallRun('x', 2 + h, -2, 26 + WT, [-1], [[14.3, 15.7]]);          // 走廊北（病房门洞）
  wallRun('z', 26 + h, -2 - WT, 2 + WT, [-1]);                     // 走廊尽头
  wallRun('z', 12.5 - h, 2.24, 9.5 + WT, [1]);                     // 病房
  wallRun('z', 19.5 + h, 2.24, 9.5 + WT, [-1]);
  wallRun('x', 9.5 + h, 12.5 - WT, 19.5 + WT, [-1]);
  for (const sx of [12.5, 15.7]) bx(M.skirt, sx === 12.5 ? 1.8 : 3.8, 0.13, 0.02, sx === 12.5 ? 13.4 : 17.6, 0.065, 2.24 + 0.01);

  /* —— 地面 / 吊顶 / 灯 —— */
  {
    const g = new THREE.PlaneGeometry(41, 14); g.rotateX(-Math.PI / 2); g.translate(6, 0, 3);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 41 / 2.4, uv.getY(i) * 14 / 2.4);
    addGeo(M.floor, g);
    const c = new THREE.PlaneGeometry(41, 14); c.rotateX(Math.PI / 2); c.translate(6, WH, 3);
    const cu = c.attributes.uv; for (let i = 0; i < cu.count; i++) cu.setXY(i, cu.getX(i) * 41 / 0.6, cu.getY(i) * 14 / 0.6);
    addGeo(M.ceiling, c);
  }
  function light(x, z, alongX = false) {
    const w = alongX ? 1.2 : 0.3, d = alongX ? 0.3 : 1.2;
    bx(M.panel, w, 0.02, d, x, WH - 0.012, z); bx(M.metal, w + 0.06, 0.012, d + 0.06, x, WH - 0.005, z);
    const g = new THREE.PlaneGeometry(w + 2.2, d + 2.2); g.rotateX(-Math.PI / 2); g.translate(x, 0.006, z); addGeo(M.glow, g);
  }
  for (let x = 0; x <= 24; x += 3) light(x, 0);
  for (const x of [-12, -9, -6, -3.6]) for (const z of [-1.9, 1.3]) light(x, z, true);
  for (const x of [-11, -5]) light(x, 4.4, true);
  for (const x of [14.2, 16.8]) for (const z of [4.2, 7.6]) light(x, z);

  /* —— 门：木门套 + 门扇 + 窄条玻璃 + 科室牌 + 红色报警灯 —— */
  function door(x, zFace, s, label, open = false) {
    const zc = zFace - s * h;                                       // 墙中心
    for (const dx of [-0.52, 0.52]) bx(M.wood, 0.1, 2.12, WT + 0.08, x + dx, 1.06, zc);
    bx(M.wood, 1.14, 0.1, WT + 0.08, x, 2.15, zc);
    if (!open) {
      bx(M.doorLeaf, 0.94, 2.08, 0.05, x, 1.04, zFace + s * 0.005);
      bx(M.glass, 0.13, 0.75, 0.06, x + 0.26, 1.5, zFace + s * 0.008);
      const hx = x - 0.38, hz = zFace + s * 0.032;
      bx(M.metal, 0.05, 0.21, 0.012, hx, 1.02, hz);                                                   // 面板
      cy(M.metal, 0.011, 0.011, 0.055, hx, 1.06, hz + s * 0.028, Math.PI / 2);                        // 方轴
      cy(M.metal, 0.011, 0.011, 0.13, hx + 0.055, 1.06, hz + s * 0.055, 0, Math.PI / 2); sp(M.metal, 0.011, hx + 0.12, 1.06, hz + s * 0.055); sp(M.metal, 0.012, hx, 1.06, hz + s * 0.055);   // 执手
      cy(M.dark, 0.009, 0.009, 0.016, hx, 0.955, hz, Math.PI / 2);                                    // 锁芯
      for (const y of [0.28, 1.04, 1.82]) cy(M.metal, 0.011, 0.011, 0.1, x + 0.475, y, zFace + s * 0.04, 0, 0, 8);   // 合页
      bx(M.metal, 0.3, 0.2, 0.012, x, 0.12, zFace + s * 0.032);
    }
    const cell = { '医生办公室': 'doctor', '治疗室': 'treat' }[label];
    if (cell) sign(cell, 0.5, x + 0.9, 1.72, zFace + s * 0.012, s > 0 ? 0 : Math.PI);
    else plane(textTex(label, { w: 256, h: 112, bg: '#e9eef2', fg: '#1d4f8a', size: 46, border: '#1d4f8a' }), 0.42, 0.185, x + 0.86, 1.72, zFace + s * 0.012, s > 0 ? 0 : Math.PI);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), new THREE.MeshStandardMaterial({ color: 0x7a1512, roughness: 0.25, emissive: 0xff1500, emissiveIntensity: 0 }));
    lamp.position.set(x, 2.42, zFace + s * 0.05); scene.add(lamp); lamps.push(lamp);
    bx(M.rail, 0.14, 0.05, 0.06, x, 2.34, zFace + s * 0.03);
  }
  door(1.5, -2, 1, '医生办公室'); door(11, -2, 1, '治疗室'); door(18.5, -2, 1, '处置室'); door(23.6, -2, 1, '库房');
  door(3.2, 2, -1, '开水间'); door(15, 2, -1, '病房 1–3', true); door(22.5, 2, -1, '病房 4–6');
  // 病房门洞稍宽：把门套对到门洞（1.4 m 宽门洞，门扇向内打开）
  bx(M.doorLeaf, 0.05, 2.08, 1.2, 14.36, 1.04, 2.9); bx(M.glass, 0.06, 0.75, 0.13, 14.36, 1.5, 3.2); solid(14.3, 2.3, 14.42, 3.5);
  for (const sx of [-1, 1]) {                                                                         // v3.1：病房门两面的执手
    bx(M.metal, 0.012, 0.21, 0.05, 14.36 + sx * 0.03, 1.02, 3.36); cy(M.metal, 0.011, 0.011, 0.05, 14.36 + sx * 0.055, 1.06, 3.36, 0, Math.PI / 2);
    cy(M.metal, 0.011, 0.011, 0.13, 14.36 + sx * 0.08, 1.06, 3.3, Math.PI / 2); sp(M.metal, 0.012, 14.36 + sx * 0.08, 1.06, 3.36);
  }
  for (const y of [0.28, 1.04, 1.82]) cy(M.metal, 0.011, 0.011, 0.1, 14.36, y, 2.29, 0, 0, 8);
  bx(M.metal, 0.012, 0.2, 0.9, 14.329, 0.13, 2.9);                                                    // 防撞踢板
  cy(M.metal, 0.03, 0.034, 0.012, 14.25, 0.006, 3.38); cy(M.metal, 0.014, 0.014, 0.075, 14.25, 0.045, 3.38);                 // 门吸：地装底座 + 立柱
  cy(M.metal, 0.021, 0.021, 0.05, 14.285, 0.075, 3.38, 0, Math.PI / 2); cy(M.dark, 0.022, 0.022, 0.012, 14.314, 0.075, 3.38, 0, Math.PI / 2);   // 磁吸头
  cy(M.metal, 0.026, 0.026, 0.008, 14.331, 0.075, 3.38, 0, Math.PI / 2);                                                      // 门扇上的吸片
  bx(M.plaster, 0.18, 2.1, WT, 14.39, 1.05, 2.12); bx(M.plaster, 0.18, 2.1, WT, 15.61, 1.05, 2.12);
  solid(14.3, 2, 14.48, 2.24); solid(15.52, 2, 15.7, 2.24);
  // 走廊尽头双开门 + 安全出口
  for (const dz of [-0.47, 0.47]) { bx(M.doorLeaf, 0.05, 2.1, 0.92, 26 - 0.01, 1.05, dz); bx(M.glass, 0.06, 0.6, 0.3, 26 - 0.015, 1.5, dz);
    const hz = dz - Math.sign(dz) * 0.36; cy(M.metal, 0.012, 0.012, 0.42, 25.9, 1.08, hz); for (const y of [0.9, 1.26]) cy(M.metal, 0.009, 0.009, 0.06, 25.93, y, hz, 0, Math.PI / 2);   // 竖拉手
    bx(M.metal, 0.012, 0.22, 0.86, 25.958, 0.14, dz);
    cy(M.metal, 0.03, 0.034, 0.012, 25.1, 0.006, dz * 2.02); cy(M.metal, 0.016, 0.016, 0.06, 25.1, 0.04, dz * 2.02); cy(M.dark, 0.02, 0.02, 0.014, 25.1, 0.076, dz * 2.02); }   // 地装门吸
  bx(M.wood, 0.1, 2.2, 0.1, 25.98, 1.1, -0.98); bx(M.wood, 0.1, 2.2, 0.1, 25.98, 1.1, 0.98); bx(M.wood, 0.1, 0.1, 2.06, 25.98, 2.2, 0);
  sign('exit', 0.66, 25.86, 2.45, 0, -Math.PI / 2, true);
  for (const [x, z, ry] of [[-0.6, -1.975, 0], [8.8, -1.975, 0], [20.5, 1.975, Math.PI], [-13.975, 1.5, Math.PI / 2], [13.2, -1.975, 0]]) {
    bx(M.dark, ry === Math.PI / 2 ? 0.03 : 0.4, 0.17, ry === Math.PI / 2 ? 0.4 : 0.03, x, 0.36, z);
    sign('exit', 0.39, x + (ry === Math.PI / 2 ? 0.02 : 0), 0.36, z + (ry === 0 ? 0.02 : ry === Math.PI ? -0.02 : 0), ry, true);
  }

  /* —— 方柱 + 禁止吸烟 —— */
  for (const s of [-1, 1]) { bx(M.plaster, 0.6, WH, 0.45, 7, WH / 2, s * 1.775); bx(M.skirt, 0.64, 0.13, 0.47, 7, 0.065, s * 1.775); solid(6.7, s > 0 ? 1.55 : -2, 7.3, s > 0 ? 2 : -1.55); }
  sign('nosmoke', 0.52, 7, 1.72, -1.545, 0); sign('nosmoke', 0.4, 7.305, 1.72, -1.78, Math.PI / 2);

  /* —— 吊顶导向牌（深灰底白字） —— */
  function hang(x, z, a, b, wide = 1.02) {
    bx(M.dark, 0.05, 0.38, wide, x, 2.42, z); cy(M.metal, 0.008, 0.008, 0.2, x, 2.7, z - wide / 2 + 0.15); cy(M.metal, 0.008, 0.008, 0.2, x, 2.7, z + wide / 2 - 0.15);
    sign(a, wide - 0.04, x - 0.027, 2.42, z, -Math.PI / 2); sign(b, wide - 0.04, x + 0.027, 2.42, z, Math.PI / 2);
  }
  hang(1.2, 0, 'ward', 'station'); hang(12.6, 0, 'ward', 'station');
  bx(M.dark, 1.3, 0.5, 0.05, -8, 2.4, 3.25);
  sign('station', 1.24, -8, 2.4, 3.222, Math.PI);

  /* —— 护士站：弧形白台面 + 木纹前挡板 —— */
  const C = { x: -8, z: 6.4, R: 3.0 };
  const arcPt = (deg, r = C.R) => { const t = deg * Math.PI / 180; return [C.x + r * Math.sin(t), C.z - r * Math.cos(t), -t]; };
  for (let i = 0; i < 9; i++) {
    const [x, z, ry] = arcPt(-48 + i * 12);
    inFrame(x, z, ry, () => {
      bx(M.dark, 0.66, 0.1, 0.44, 0, 0.05, 0.03); bx(M.white, 0.66, 0.95, 0.5, 0, 0.575, 0);          // 踢脚内收 4 cm
      bx(M.wood, 0.665, 0.72, 0.03, 0, 0.6, -0.262);
      bx(M.metal, 0.668, 0.1, 0.012, 0, 0.17, -0.262); bx(M.metal, 0.668, 0.012, 0.03, 0, 0.115, -0.25);   // 不锈钢踢脚板 + 收口
      bx(M.dark, 0.668, 0.012, 0.012, 0, 0.228, -0.272); bx(M.teal, 0.668, 0.045, 0.014, 0, 0.99, -0.27);   // 阴影缝 + 青色腰线
      bx(M.white, 0.67, 0.03, 0.56, 0, 1.035, 0.01);                                                      // 台面下托
      { const c = 0.016, a = -0.33, b = 0.37, y0 = 1.05, y1 = 1.1;                                        // 台面：四条棱倒角
        prism(M.white, [[a + c, y0], [b - c, y0], [b, y0 + c], [b, y1 - c], [b - c, y1], [a + c, y1], [a, y1 - c], [a, y0 + c]], 0.69); }
      { const c = 0.01; prism(M.white, [[0.23, 0.74], [0.65 - c, 0.74], [0.65, 0.74 + c], [0.65, 0.78 - c], [0.65 - c, 0.78], [0.23, 0.78]], 0.69); }   // 内侧工作台也倒角
      solid(-0.36, -0.3, 0.36, 0.34);
    });
  }
  const onArc = (deg, r, fn) => { const [x, z, ry] = arcPt(deg, r); inFrame(x, z, ry, fn); };
  onArc(22, 3.0, () => {                                            // 抽纸盒
    bx(M.blueBox, 0.24, 0.09, 0.13, 0, 1.145, -0.05); bx(M.paper, 0.1, 0.05, 0.03, 0, 1.2, -0.05);
  });
  onArc(12, 3.02, () => cy(M.paper, 0.055, 0.055, 0.11, 0, 1.155, -0.02, 0, 0, 16));      // 卷纸
  onArc(-4, 2.98, () => { bx(M.folder, 0.31, 0.02, 0.23, 0, 1.11, -0.03, 0.2); bx(M.paper, 0.21, 0.004, 0.29, 0.02, 1.124, -0.03, 0.2); bx(M.metal, 0.1, 0.012, 0.02, 0.02, 1.13, 0.1, 0.2); });
  onArc(-30, 3.0, () => { for (let k = 0; k < 4; k++) bx(k % 2 ? M.folder : M.blueBox, 0.045, 0.3, 0.23, -0.1 + k * 0.055, 1.25, 0); bx(M.metal, 0.26, 0.02, 0.25, -0.02, 1.105, 0); });
  onArc(38, 3.0, () => { bx(M.blueBox, 0.26, 0.12, 0.18, 0, 1.16, 0); bx(M.paper, 0.2, 0.06, 0.12, 0, 1.2, 0); });
  const screenTex = canvasTex(256, 160, (x, w, hh) => {
    x.fillStyle = '#0d2b45'; x.fillRect(0, 0, w, hh); x.fillStyle = '#1c5c8c'; x.fillRect(0, 0, w, 22);
    for (let r = 0; r < 6; r++) for (let c = 0; c < 4; c++) { x.fillStyle = (r * 4 + c) % 5 === 2 ? '#e0574f' : '#3f8fbf'; x.fillRect(8 + c * 62, 30 + r * 21, 54, 15); }
  });
  for (const deg of [-14, 14]) onArc(deg, 2.55, () => {
    bx(M.black, 0.5, 0.31, 0.03, 0, 1.03, 0); bx(M.black, 0.06, 0.12, 0.04, 0, 0.84, 0.02); bx(M.black, 0.2, 0.015, 0.14, 0, 0.785, 0.02);
    bx(M.dark, 0.4, 0.015, 0.13, 0, 0.787, 0.22);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.27), new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false }));
    p.position.set(0, 1.03, 0.017).applyMatrix4(FR); p.rotation.y = -deg * Math.PI / 180; scene.add(p);
  });
  // 转椅、药品柜、呼叫铃面板
  cy(M.dark, 0.25, 0.25, 0.04, -8, 0.05, 4.75); cy(M.metal, 0.025, 0.025, 0.4, -8, 0.25, 4.75); bx(M.dark, 0.46, 0.07, 0.44, -8, 0.48, 4.75); bx(M.dark, 0.42, 0.5, 0.06, -8, 0.8, 4.98);
  solid(-8.25, 4.5, -7.75, 5.0);
  bx(M.white, 1.1, 1.9, 0.4, -11.2, 0.95, 5.28); solid(-11.75, 5.05, -10.65, 5.5);
  for (const dx of [-0.27, 0.27]) bx(M.glass, 0.48, 0.95, 0.02, -11.2 + dx, 1.35, 5.07);
  for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) bx([M.paper, M.blueBox, M.cream, M.red][(r + k) % 4], 0.1, 0.16, 0.08, -11.6 + k * 0.16, 1.0 + r * 0.3, 5.1);
  bx(M.white, 0.9, 0.9, 0.4, -5, 0.45, 5.28); solid(-5.45, 5.05, -4.55, 5.5); bx(M.metal, 0.3, 0.3, 0.3, -5, 1.05, 5.28);
  bx(M.dark, 1.3, 0.72, 0.06, -8, 1.75, 5.46);
  plane(textTex('呼叫系统', { w: 256, h: 64, bg: '#23262b', fg: '#9fd0ff', size: 34 }), 0.6, 0.15, -8, 2.0, 5.425, Math.PI);
  for (let i = 0; i < 12; i++) {
    const on = i === 2 || i === 5 || i === 9;
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.03), new THREE.MeshBasicMaterial({ color: on ? 0xff2a2a : 0x2f5a3a, toneMapped: false }));
    l.position.set(-8.5 + (i % 6) * 0.2, 1.78 - (i >= 6 ? 0.2 : 0), 5.42); scene.add(l); if (on) blinkers.push(l);
  }
  // 宣传栏、绿植
  plane(BOARD_TEX, 1.74, 1.16, -13.985, 1.72, 1.5, Math.PI / 2, 0xdedede);            // v3：健康宣教栏（大厅 + 走廊各一块）
  bx(M.metal, 0.02, 1.2, 1.78, -13.995, 1.72, 1.5);
  plane(BOARD_TEX, 1.86, 1.24, 4.3, 1.82, -1.984, 0, 0xdedede); bx(M.metal, 1.9, 1.28, 0.02, 4.3, 1.82, -1.995);
  function plant(x, z) {
    cy(M.pot, 0.2, 0.15, 0.4, x, 0.2, z); solid(x - 0.2, z - 0.2, x + 0.2, z + 0.2);
    for (let i = 0; i < 9; i++) { const g = new THREE.SphereGeometry(0.2, 6, 5); g.scale(0.5, 1.5, 0.22); g.rotateZ(rand(-0.6, 0.6)); g.rotateY(i * 0.7); g.translate(x + Math.sin(i * 0.7) * 0.1, 0.75 + (i % 3) * 0.12, z + Math.cos(i * 0.7) * 0.1); addGeo(M.green, g); }
  }
  plant(-13.5, -3.0); plant(-2.6, 4.9);

  /* —— 候诊区：蓝色联排椅 —— */
  function chairs(x, z, ry, n) {
    inFrame(x, z, ry, () => {
      const L = n * 0.56;
      for (let i = 0; i < n; i++) {
        const cx = -L / 2 + 0.28 + i * 0.56;
        bx(M.seat, 0.5, 0.05, 0.46, cx, 0.44, 0.02); bx(M.seat, 0.5, 0.4, 0.045, cx, 0.74, -0.22);
        bx(M.metal, 0.04, 0.3, 0.03, cx, 0.52, -0.235);
        cy(M.seat, 0.026, 0.026, 0.5, cx, 0.439, 0.25, 0, Math.PI / 2, 10); cy(M.seat, 0.024, 0.024, 0.5, cx, 0.94, -0.222, 0, Math.PI / 2, 10);   // 座面前沿、靠背上沿卷边
      }
      bx(M.metal, L, 0.05, 0.07, 0, 0.39, 0);
      cy(M.metal, 0.015, 0.015, L - 0.1, 0, 0.12, 0, 0, Math.PI / 2); cy(M.metal, 0.012, 0.012, L - 0.06, 0, 0.6, -0.25, 0, Math.PI / 2);          // 脚间横杆 + 靠背横杆
      for (let i = 0; i <= n; i++) {                                                                       // 每个座位两侧的扶手：钢管 + 黑色软垫
        const ax = clamp(-L / 2 + i * 0.56, -L / 2 + 0.03, L / 2 - 0.03);
        cy(M.metal, 0.013, 0.013, 0.36, ax, 0.635, 0.04, Math.PI / 2); cy(M.metal, 0.013, 0.013, 0.22, ax, 0.525, 0.22); sp(M.metal, 0.013, ax, 0.635, 0.22);
        bx(M.dark, 0.045, 0.02, 0.27, ax, 0.656, 0.03);
      }
      for (const sx of [-L / 2 + 0.05, L / 2 - 0.05]) { bx(M.metal, 0.05, 0.38, 0.05, sx, 0.19, 0); bx(M.metal, 0.06, 0.03, 0.5, sx, 0.02, 0); for (const sz of [-0.24, 0.24]) bx(M.dark, 0.07, 0.036, 0.05, sx, 0.018, sz); }
      solid(-L / 2, -0.28, L / 2, 0.27);
    });
  }
  chairs(-11.6, -3.14, 0, 4); chairs(-8.0, -3.14, 0, 5); chairs(-4.6, -3.14, 0, 3);
  chairs(9.6, 1.66, Math.PI, 4); chairs(21.3, -1.66, 0, 3);

  /* —— 走廊：灭火器箱、治疗车、轮椅 —— */
  bx(M.red, 0.5, 0.75, 0.16, EXT_POS.x + 0.55, 0.5, 1.92);
  plane(textTex('灭火器', { w: 256, h: 96, bg: '#c8201e', fg: '#fff', size: 56 }), 0.4, 0.15, EXT_POS.x + 0.55, 0.62, 1.835, Math.PI);
  plane(textTex('消火栓 119', { w: 256, h: 96, bg: '#fff', fg: '#c8201e', size: 44 }), 0.42, 0.16, EXT_POS.x + 0.55, 1.2, 1.985, Math.PI);
  inFrame(12.9, -1.55, 0, () => {
    for (const y of [0.3, 0.82]) bx(M.metal, 0.75, 0.03, 0.45, 0, y, 0);
    for (const sx of [-0.35, 0.35]) for (const sz of [-0.2, 0.2]) cy(M.metal, 0.015, 0.015, 0.85, sx, 0.43, sz);
    bx(M.white, 0.3, 0.12, 0.2, -0.15, 0.9, 0); cy(M.blueBox, 0.05, 0.05, 0.16, 0.2, 0.92, 0.05); cy(M.paper, 0.04, 0.04, 0.12, 0.3, 0.9, -0.08);
    solid(-0.4, -0.25, 0.4, 0.25);
  });
  function wheelchair(x, z, ry) {
    inFrame(x, z, ry, () => {
      bx(M.dark, 0.46, 0.05, 0.44, 0, 0.5, 0); bx(M.dark, 0.46, 0.45, 0.04, 0, 0.78, -0.22);
      for (const s of [-1, 1]) {
        const t = new THREE.TorusGeometry(0.29, 0.022, 6, 20); t.rotateY(Math.PI / 2); t.translate(s * 0.27, 0.3, -0.1); addGeo(M.dark, t);
        const t2 = new THREE.TorusGeometry(0.09, 0.02, 5, 12); t2.rotateY(Math.PI / 2); t2.translate(s * 0.22, 0.1, 0.32); addGeo(M.dark, t2);
        bx(M.metal, 0.03, 0.03, 0.5, s * 0.24, 0.68, 0); bx(M.metal, 0.03, 0.5, 0.03, s * 0.24, 0.3, 0.22); bx(M.metal, 0.03, 0.9, 0.03, s * 0.24, 0.6, -0.24);
        bx(M.dark, 0.1, 0.02, 0.16, s * 0.14, 0.14, 0.4);
      }
      solid(-0.32, -0.4, 0.32, 0.45);
    });
  }
  wheelchair(24.6, 1.4, -2.2); wheelchair(13.15, 8.7, 2.4);

  /* —— 病房：三张病床 —— */
  function ivPole(x, z) {
    cy(M.metal, 0.014, 0.014, 1.9, x, 0.95, z); for (let i = 0; i < 5; i++) bx(M.metal, 0.5, 0.025, 0.03, x, 0.03, z, i * Math.PI / 5 * 2);
    bx(M.metal, 0.34, 0.012, 0.012, x, 1.88, z);
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.19, 0.035), new THREE.MeshStandardMaterial({ color: 0xdff3ff, transparent: true, opacity: 0.6, roughness: 0.1 }));
    bag.position.set(x + 0.13, 1.76, z); scene.add(bag);
  }
  BED.z.forEach((z, i) => {
    const x = BED.x;
    bx(M.metal, 1.98, 0.07, 0.9, x, 0.41, z); bx(M.sheet, 1.94, 0.15, 0.9, x, 0.52, z);
    sp(M.paper, 0.3, x + 0.74, 0.645, z, 0.62, 0.2, 0.95);                        // 枕头
    bx(M.sheet, 1.96, 0.02, 0.92, x, 0.455, z);                                   // 床垫包边
    if (i !== 1) { bx(M.blanket, 1.25, 0.07, 0.93, x - 0.33, 0.625, z); bx(M.sheet, 0.16, 0.076, 0.935, x + 0.33, 0.627, z); }   // 被头翻出白边
    else bx(M.blanket, 0.4, 0.12, 0.9, x - 0.76, 0.65, z);                       // 中间空床：被子叠在床尾
    for (const [px, top, o] of [[x + 1.0, 1.03, 1], [x - 1.0, 0.81, -1]]) {       // 床头 / 床尾板：钢管框 + 板芯 + 木纹压条
      for (const sz of [-0.46, 0.46]) { cy(M.metal, 0.018, 0.018, top - 0.3, px, (top + 0.3) / 2, z + sz); sp(M.metal, 0.018, px, top, z + sz); }
      cy(M.metal, 0.018, 0.018, 0.92, px, top, z, Math.PI / 2);
      bx(M.cream, 0.03, top - 0.46, 0.88, px, top / 2 + 0.2, z); bx(M.wood, 0.036, 0.07, 0.88, px, top - 0.14, z);
      bx(M.rail, 0.034, 0.012, 0.88, px, top - 0.2, z);
      bx(M.dark, 0.05, 0.04, 0.05, px + o * 0.005, 0.44, z - 0.46); bx(M.dark, 0.05, 0.04, 0.05, px + o * 0.005, 0.44, z + 0.46);   // 插接座
    }
    bx(M.folder, 0.012, 0.3, 0.22, x - 1.028, 0.6, z + 0.2); bx(M.paper, 0.004, 0.26, 0.19, x - 1.036, 0.595, z + 0.2); bx(M.metal, 0.012, 0.03, 0.1, x - 1.038, 0.73, z + 0.2);   // 床尾病历夹
    for (const sz of [-0.4, 0.4]) bx(M.metal, 1.84, 0.03, 0.03, x, 0.3, z + sz);  // 床架纵梁 / 横撑
    for (const sx of [-0.9, 0, 0.9]) bx(M.metal, 0.03, 0.03, 0.8, x + sx, 0.3, z);
    for (const sx of [-0.9, 0.9]) for (const sz of [-0.4, 0.4]) {                 // 万向脚轮：立柱 + 轮叉 + 轮 + 轮毂 + 刹车片
      const wx = x + sx, wz = z + sz;
      cy(M.metal, 0.02, 0.02, 0.26, wx, 0.27, wz); cy(M.metal, 0.03, 0.03, 0.02, wx, 0.135, wz);
      for (const d of [-0.026, 0.026]) bx(M.metal, 0.05, 0.085, 0.006, wx - 0.012, 0.09, wz + d);
      cy(M.dark, 0.056, 0.056, 0.036, wx - 0.02, 0.056, wz, Math.PI / 2, 0, 16); cy(M.metal, 0.022, 0.022, 0.05, wx - 0.02, 0.056, wz, Math.PI / 2, 0, 10);
      bx(sz * sx > 0 ? M.red : M.green, 0.055, 0.01, 0.03, wx + 0.04, 0.128, wz);
    }
    for (const sz of [-0.47, 0.47]) {                                             // 床栏：圆管上下横杆 + 五根立杆 + 弯角 + 锁扣
      for (const y of [0.9, 0.66]) { cy(M.metal, 0.012, 0.012, 0.8, x + 0.35, y, z + sz, 0, Math.PI / 2, 8); for (const ex of [-0.05, 0.75]) sp(M.metal, 0.012, x + ex, y, z + sz); }
      for (let k = 0; k < 5; k++) cy(M.metal, k % 4 ? 0.007 : 0.012, k % 4 ? 0.007 : 0.012, 0.24, x - 0.05 + k * 0.2, 0.78, z + sz, 0, 0, 8);
      for (const k of [0.1, 0.6]) cy(M.metal, 0.01, 0.01, 0.22, x + k, 0.55, z + sz, 0, 0, 8);
      bx(M.dark, 0.06, 0.035, 0.03, x + 0.35, 0.645, z + sz); bx(M.red, 0.02, 0.012, 0.034, x + 0.35, 0.645, z + sz);
    }
    for (const dz of [-0.2, 0.2]) {                                               // 摇柄：座 + 轴 + 曲拐 + 黑色握把
      bx(M.dark, 0.04, 0.06, 0.06, x - 0.99, 0.35, z + dz); cy(M.metal, 0.01, 0.01, 0.16, x - 1.08, 0.35, z + dz, 0, Math.PI / 2, 8);
      bx(M.metal, 0.014, 0.1, 0.014, x - 1.16, 0.305, z + dz); cy(M.dark, 0.015, 0.015, 0.08, x - 1.2, 0.26, z + dz, 0, Math.PI / 2, 10);
    }
    solid(x - 1.05, z - 0.48, x + 1.05, z + 0.48);
    bx(M.cream, 0.42, 0.72, 0.42, x + 0.8, 0.36, z + 0.78); bx(M.metal, 0.3, 0.02, 0.02, x + 0.58, 0.5, z + 0.78, Math.PI / 2); solid(x + 0.58, z + 0.56, x + 1.05, z + 1.0);
    cy(M.blueBox, 0.035, 0.035, 0.14, x + 0.78, 0.79, z + 0.8); cy(M.paper, 0.04, 0.03, 0.09, x + 0.9, 0.765, z + 0.68);
    bx(M.rail, 0.02, 0.1, 1.5, 19.49, 1.35, z); bx(M.dark, 0.03, 0.06, 0.1, 19.47, 1.35, z + 0.3); bx(M.red, 0.03, 0.04, 0.04, 19.465, 1.35, z - 0.2);     // 设备带
    plane(textTex(`${i + 1} 床`, { w: 128, h: 64, bg: '#e9eef2', fg: '#1d4f8a', size: 38 }), 0.2, 0.1, 19.485, 1.62, z, -Math.PI / 2);
  });
  for (const z of [4.82, 7.07]) {                                               // 青色隔帘 + 轨道
    bx(M.metal, 2.6, 0.03, 0.03, 18.2, 2.3, z); for (const x of [17.0, 19.3]) cy(M.metal, 0.008, 0.008, 0.5, x, 2.55, z);
    curtain(19.44, z, 18.5, z, 8);
  }
  bx(M.metal, 0.03, 0.03, 2.2, 16.9, 2.3, 8.3); curtain(16.9, 9.42, 16.9, 8.62, 7);
  ivPole(17.15, 9.05); ivPole(17.2, 4.5);
  // 窗（外面亮天光）
  const sky = canvasTex(256, 128, (x, w, hh) => {
    const g = x.createLinearGradient(0, 0, 0, hh); g.addColorStop(0, '#bfe0ff'); g.addColorStop(0.7, '#eaf5ff'); g.addColorStop(1, '#f6f1df');
    x.fillStyle = g; x.fillRect(0, 0, w, hh); x.fillStyle = 'rgba(180,190,200,.55)';
    for (let i = 0; i < 9; i++) x.fillRect(i * 30, 92 - (i * 37 % 40), 24, 60);
  });
  plane(sky, 3.6, 1.45, 16.4, 1.72, 9.492, Math.PI, true);
  for (const y of [0.97, 2.47]) bx(M.white, 3.76, 0.07, 0.08, 16.4, y, 9.47);
  for (const x of [14.56, 15.78, 17.02, 18.24]) bx(M.white, 0.06, 1.5, 0.08, x, 1.72, 9.47);
  bx(M.white, 3.8, 0.04, 0.2, 16.4, 0.93, 9.41);
  { const g = new THREE.PlaneGeometry(4.2, 3.2); g.rotateX(-Math.PI / 2); g.translate(16.4, 0.007, 8.1); addGeo(M.glow, g); }
  bx(M.white, 0.22, 0.28, 0.95, 12.62, 2.38, 6.2); bx(M.rail, 0.02, 0.05, 0.85, 12.735, 2.28, 6.2);        // 空调挂机
  bx(M.cream, 0.42, 0.44, 0.42, 13.0, 0.22, 4.2); bx(M.cream, 0.42, 0.45, 0.05, 12.8, 0.66, 4.2, Math.PI / 2); solid(12.78, 3.98, 13.22, 4.42);   // 陪护椅

  /* —— 合批 —— */
  for (const [mat, geos] of batches) {
    const mesh = new THREE.Mesh(mergeGeometries(geos, false), mat);
    mesh.receiveShadow = mat !== M.glow && mat !== M.ceiling && mat !== M.panel;
    if (mat === M.glow) mesh.renderOrder = 2;
    scene.add(mesh);
    if (mat === M.plaster || mat === M.ceiling || mat === M.doorLeaf) camBlock.push(mesh);
  }
}

/* ============ 角色：写实骨骼模型 + 程序化上衣/裤子配色 ============ */
const gltfLoader = new GLTFLoader(manager);
const loadGLB = f => new Promise((res, rej) => gltfLoader.load('./assets/' + f, res, undefined, rej));
const BN = { hips: 'Hips', spine: 'Spine', spine1: 'Spine1', spine2: 'Spine2', neck: 'Neck', head: 'Head',
  lArm: 'LeftArm', lFore: 'LeftForeArm', lHand: 'LeftHand', rArm: 'RightArm', rFore: 'RightForeArm', rHand: 'RightHand',
  lUp: 'LeftUpLeg', lLeg: 'LeftLeg', lFoot: 'LeftFoot', lToe: 'LeftToeBase', rUp: 'RightUpLeg', rLeg: 'RightLeg', rFoot: 'RightFoot',
  lEye: 'LeftEye', rEye: 'RightEye', top: 'HeadTop_End' };
function findBones(root) { const b = {}; for (const k in BN) b[k] = root.getObjectByName('mixamorig' + BN[k]); return b; }
const wpos = (o, v = new V3()) => o.getWorldPosition(v);

// v3：两个模型都是「一整张 mesh」，护目镜/丸子头/挂件不是独立节点。
// 按连通块（island）拆开：焊接同位置顶点 → 并查集 → 每块的包围盒，再按特征把不要的三角形从索引里剔掉。
function islands(geo, q) {
  const P = geo.attributes.position, I = geo.index.array, n = P.count, key = new Map(), w = new Int32Array(n), par = new Int32Array(n);
  for (let i = 0; i < n; i++) { const k = Math.round(P.getX(i) * q) + ',' + Math.round(P.getY(i) * q) + ',' + Math.round(P.getZ(i) * q); let r = key.get(k); if (r === undefined) { r = i; key.set(k, i); } w[i] = r; par[i] = i; }
  const fd = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let t = 0; t < I.length; t += 3) { const a = fd(w[I[t]]); par[fd(w[I[t + 1]])] = a; par[fd(w[I[t + 2]])] = a; }
  const comps = new Map();
  for (let t = 0; t < I.length; t += 3) {
    const r = fd(w[I[t]]); let c = comps.get(r); if (!c) comps.set(r, c = { tris: [], min: new V3(1e9, 1e9, 1e9), max: new V3(-1e9, -1e9, -1e9), ax0: 1e9, ax1: 0 });
    c.tris.push(t);
    for (let k = 0; k < 3; k++) { _isl.fromBufferAttribute(P, I[t + k]); c.min.min(_isl); c.max.max(_isl); const ax = Math.abs(_isl.x); c.ax0 = Math.min(c.ax0, ax); c.ax1 = Math.max(c.ax1, ax); }
  }
  return { comps: [...comps.values()], P, I };
}
const _isl = new V3();
function reindex(geo, I, keep) {
  const out = []; for (let t = 0; t < I.length; t += 3) if (keep[t / 3]) out.push(I[t], I[t + 1], I[t + 2]);
  geo.setIndex(out);
}
// 护士（米，Y 朝上）：剔掉护目镜和两侧大丸子；给每个顶点标上 身体0 / 头1 / 头发2 / 眼睛3，着色器按块上色
function stripNurse(scene) {
  scene.traverse(m => {
    if (!m.isSkinnedMesh) return;
    const geo = m.geometry, { comps, P, I } = islands(geo, 1e4), keep = new Uint8Array(I.length / 3).fill(1), isl = new Float32Array(P.count);
    for (const c of comps) {
      const wide = c.max.x - c.min.x; let id = 0, drop = false;
      if (c.min.y > 1.3 && wide > 0.4) id = 2;                                           // 头发（含两侧丸子）
      else if (c.min.y > 1.39 && wide > 0.2) id = 1;                                     // 头
      else if (c.min.y > 1.4 && (c.min.z > 0.08 || c.tris.length <= 40)) drop = true;    // 护目镜：镜片 ×2、鼻梁、镜腿 ×2
      else if (c.min.y > 1.4) id = 3;                                                    // 眼球、睫毛
      for (const t of c.tris) {
        let cut = drop;
        if (id === 2) { const cx = (P.getX(I[t]) + P.getX(I[t + 1]) + P.getX(I[t + 2])) / 3; cut = Math.abs(cx) > HAIR_CUT; }
        if (cut) keep[t / 3] = 0;
        for (let k = 0; k < 3; k++) isl[I[t + k]] = id;
      }
    }
    geo.setAttribute('aIsl', new THREE.BufferAttribute(isl, 1)); reindex(geo, I, keep);
  });
}
const HAIR_CUT = 0.106;
// 男 NPC（厘米，Z 朝上）：腰包、胸挂、背包带、护肩、扣具这些「兵味」零件整块隐藏
function stripSoldier(scene) {
  scene.traverse(m => {
    if (!m.isSkinnedMesh || /visor/i.test(m.name)) return;
    const geo = m.geometry, { comps, I } = islands(geo, 1e2), keep = new Uint8Array(I.length / 3).fill(1);
    for (const c of comps) {
      const n = c.tris.length, h0 = c.min.z * 0.01, h1 = c.max.z * 0.01, a0 = c.ax0 * 0.01, a1 = c.ax1 * 0.01, deep = (c.max.y - c.min.y) * 0.01;
      const pouch = n <= 70 && h0 > 0.9 && h1 < 1.5;                                     // 腰包 / 胸包 / 背包 / 扣具
      const pad = h0 > 1.42 && h1 < 1.63 && a0 > 0.15 && a1 < 0.45 && n < 300;           // 护肩
      const strap = h0 > 1.35 && h1 < 1.7 && a0 > 0.08 && a1 < 0.2 && deep > 0.3;        // 背带
      if (pouch || pad || strap) for (const t of c.tris) keep[t / 3] = 0;
    }
    reindex(geo, I, keep);
  });
}

function prepTemplate(gltf) {
  const s = gltf.scene; s.updateMatrixWorld(true);
  const b = findBones(s);
  const flip = wpos(b.lToe).z < wpos(b.lFoot).z;            // 统一成面朝 +Z
  const clips = {}; for (const a of gltf.animations) clips[a.name.toLowerCase()] = a;
  return { scene: s, flip, hipH: wpos(b.hips).y, height: wpos(b.top).y, clips };
}
// 把 Xbot 的 idle/walk/run 重定向到 Michelle：按世界空间旋转增量逐帧烘焙
function retarget(src, dst, names) {
  const S = SkeletonUtils.clone(src.scene), D = SkeletonUtils.clone(dst.scene);
  const sg = new THREE.Group(), dg = new THREE.Group(); sg.add(S); dg.add(D);
  if (src.flip) sg.rotation.y = Math.PI; if (dst.flip) dg.rotation.y = Math.PI;
  sg.updateMatrixWorld(true); dg.updateMatrixWorld(true);
  const dB = []; D.traverse(o => { if (o.isBone) dB.push(o); });
  const info = dB.map(d => { const s = S.getObjectByName(d.name);
    return { d, s, Rd: d.getWorldQuaternion(new Q4()), RsInv: s ? s.getWorldQuaternion(new Q4()).invert() : null, rest: d.quaternion.clone(), pi: dB.indexOf(d.parent) }; });
  const dH = D.getObjectByName('mixamorigHips'), sH = S.getObjectByName('mixamorigHips');
  const rootQ = dH.parent.getWorldQuaternion(new Q4()), pInv = dH.parent.matrixWorld.clone().invert();
  const sH0 = wpos(sH), dH0 = wpos(dH), ratio = dH0.y / sH0.y;
  const mixer = new THREE.AnimationMixer(S), out = {}, tq = new Q4(), tv = new V3();
  for (const name of names) {
    const clip = src.clips[name], act = mixer.clipAction(clip); act.play();
    const n = Math.max(2, Math.ceil(clip.duration * 30)), times = [], qs = info.map(() => []), ps = [];
    for (let i = 0; i <= n; i++) {
      const t = Math.min(i / n * clip.duration, clip.duration - 1e-4); times.push(i / n * clip.duration);
      mixer.setTime(t); sg.updateMatrixWorld(true);
      const Wq = [];
      info.forEach((f, k) => {
        const pW = f.pi >= 0 ? Wq[f.pi] : rootQ, w = new Q4();
        if (f.s) w.copy(f.s.getWorldQuaternion(tq)).multiply(f.RsInv).multiply(f.Rd); else w.copy(pW).multiply(f.rest);
        Wq[k] = w; tq.copy(pW).invert().multiply(w); qs[k].push(tq.x, tq.y, tq.z, tq.w);
      });
      wpos(sH, tv).sub(sH0).multiplyScalar(ratio).add(dH0).applyMatrix4(pInv); ps.push(tv.x, tv.y, tv.z);
    }
    act.stop(); mixer.uncacheAction(clip);
    const tracks = info.map((f, k) => new THREE.QuaternionKeyframeTrack(f.d.name + '.quaternion', times, qs[k]));
    tracks.push(new THREE.VectorKeyframeTrack(dH.name + '.position', times, ps));
    out[name] = new THREE.AnimationClip(name, clip.duration, tracks);
  }
  return out;
}

const GL_HEAD = 'varying vec3 vBind;\nuniform vec3 uShirt,uPants,uSkin,uShoe,uHair;\nuniform float uStripe,uSleeve,uBald,uWhite;\nvarying vec3 vBN;\nuniform sampler2D uPajama,uPlaid;\nuniform float uPajOk,uPlaidOk,uPlaidOn;\n';
// Soldier.glb：网格是厘米、Z 朝上；按绑定姿势的高度/左右分区上色，保留原贴图明暗当布料细节
const GL_X = `{
  vec3 p = vec3(vBind.x, vBind.z, vBind.y) * 0.01; float ax = abs(p.x);
  vec3 t = diffuseColor.rgb; float sh = 0.5 + 1.1 * dot(t, vec3(0.3, 0.59, 0.11));
  float band = step(0.5, fract((ax > 0.22 && p.y > 1.2 ? p.y : p.x) * 24.0));
  vec3 shirt = mix(uShirt, mix(vec3(0.92), uShirt, band), uStripe), pants = mix(uPants, mix(vec3(0.92), uPants, band), uStripe);
  // v3.1 布料贴图：按绑定姿势的米制坐标投影（正面用 x、侧面用 z；袖子沿手臂方向），条纹宽 2 cm
  vec3 bn = vec3(vBN.x, vBN.z, vBN.y);
  vec2 cu = (ax > 0.22 && p.y > 1.2) ? vec2(abs(bn.y) > 0.7 ? p.z : p.y, p.x) : vec2(abs(bn.x) > 0.7 ? p.z : p.x, p.y);
  vec3 pj = texture2D(uPajama, cu / 0.32).rgb, pl = texture2D(uPlaid, cu / 0.42).rgb * (0.45 + 1.5 * uShirt);
  float kp = uStripe * uPajOk; shirt = mix(shirt, pj * 0.92, kp); pants = mix(pants, pj * 0.92, kp);
  shirt = mix(shirt, pl, uPlaidOn * uPlaidOk);
  vec3 c;
  if (p.y < 0.1) c = uShoe * sh;
  else if (p.y < 1.0 && ax < 0.36) c = pants * sh;
  else if (ax > uSleeve) c = uSkin * (0.75 + 0.5 * dot(t, vec3(0.33)));
  else if (p.y < 1.56 || ax > 0.14) c = shirt * sh;
  else c = HEADCOL;
  diffuseColor.rgb = mix(c, vec3(0.9), uWhite);
}`;
const GL_M = `{
  vec3 p = vBind; float ax = abs(p.x); vec3 t = diffuseColor.rgb; float lum = dot(t, vec3(0.3, 0.59, 0.11));
  bool cloth = (p.y > 0.13 && p.y < 1.345 && ax < 0.2) || (p.y > 1.15 && p.y < 1.42 && ax >= 0.08 && ax < uSleeve);
  bool limb = ax >= uSleeve && p.y > 0.9;
  float sat = max(t.r, max(t.g, t.b)) - min(t.r, min(t.g, t.b));
  vec3 skin = uSkin * clamp(0.25 + lum * 13.0, 0.25, 1.06), hair = uHair * (0.8 + 2.2 * lum);
  vec3 c = t;
  if (vIsl > 2.5) c = t;                                                    // 眼球、睫毛：保留原贴图
  else if (vIsl > 1.5) c = hair;                                            // 头发：统一黑发
  else if (vIsl > 0.5) c = (sat > 0.2 && (ax > 0.085 || p.z < 0.0)) ? hair : skin;   // 头：耳机一圈涂成发色
  else if (p.y < 0.13) c = mix(uShoe, t, 0.25);
  else if (cloth) c = (p.y < 0.93 ? uPants : uShirt) * (0.72 + 0.5 * smoothstep(0.0, 0.6, lum));
  else if (limb) c = uSkin * clamp(0.7 + lum * 4.0, 0.7, 1.08);
  else if (p.y > 1.3) c = uSkin * clamp(0.7 + lum * 4.0, 0.7, 1.08);        // 脖子
  diffuseColor.rgb = mix(c, vec3(0.9), uWhite);
}`;
function dressMat(kind, U, src) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: kind === 'm' ? 0.75 : 0.82, metalness: 0, envMapIntensity: 0.9 });
  if (kind !== 'v') mat.map = src.map; if (kind === 'm') mat.normalMap = src.normalMap;
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    const isl = kind === 'm';
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBind; varying vec3 vBN;' + (isl ? '\nattribute float aIsl; varying float vIsl;' : '')).replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position; vBN = normal;' + (isl ? ' vIsl = aIsl;' : ''));
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GL_HEAD + (isl ? 'varying float vIsl;\n' : '')).replace('#include <map_fragment>', '#include <map_fragment>\n' + (kind === 'm' ? GL_M : kind === 'v' ? GL_V : GL_X.replace('HEADCOL', HEAD_GL)));
  };
  mat.customProgramCacheKey = () => 'dress31-' + kind;
  return mat;
}
const HEAD_GL = 'uHair * (0.6 + 0.9 * sh)';
// Soldier 的头是全盔 + 面罩：头盔当头发/兜帽上色，面罩片画成肤色上半脸 + 浅蓝医用口罩
const GL_V = `{
  vec3 p = vec3(vBind.x, vBind.z, vBind.y) * 0.01; float ax = abs(p.x);
  vec3 c = uSkin;
  if (p.y < 1.676) c = mix(vec3(0.56, 0.76, 0.88), vec3(0.74, 0.88, 0.95), step(0.5, fract(p.y * 90.0)));
  float ex = (ax - 0.027) / 0.011, ey = (p.y - 1.698) / 0.0055; if (ex * ex + ey * ey < 1.0) c = vec3(0.03);
  float by = p.y - (1.722 - (ax - 0.027) * 0.45); if (abs(by) < 0.003 && abs(ax - 0.028) < 0.015) c = uHair * 0.8;
  diffuseColor.rgb = mix(c, vec3(0.9), uWhite);
}`;
const col = h => ({ value: new THREE.Color(h) });

const chars = [];
let TPL = {};
function makeChar(kind, o = {}) {
  const tpl = TPL[kind];
  const g = new THREE.Group(), rig = new THREE.Group(), hold = new THREE.Group(), inner = new THREE.Group();
  const model = SkeletonUtils.clone(tpl.scene);
  inner.add(model); if (tpl.flip) inner.rotation.y = Math.PI;
  const s = (o.height || tpl.height) / tpl.height, wide = o.wide || 1; inner.scale.set(s * wide, s, s * wide);
  const PIV = tpl.hipH * s; rig.position.y = PIV; hold.position.y = -PIV;
  g.add(rig); rig.add(hold); hold.add(inner); scene.add(g);
  const U = { uShirt: col(o.shirt ?? 0x556070), uPants: col(o.pants ?? 0x2c3038), uSkin: col(o.skin ?? 0xd9a888), uShoe: col(o.shoe ?? 0x1c1c1e), uHair: col(o.hair ?? 0x17130f),
    uStripe: { value: o.stripe ? 1 : 0 }, uSleeve: { value: o.sleeve ?? (kind === 'm' ? 0.27 : 0.76) }, uBald: { value: o.bald ? 0.2 : 0 }, uWhite: { value: 0 }, uPlaidOn: { value: o.plaid ? 1 : 0 }, ...CLOTH };
  const mats = [], meshes = [];
  model.traverse(m => { if (m.isSkinnedMesh) { m.material = dressMat(/visor/i.test(m.name) ? 'v' : kind, U, m.material); m.frustumCulled = false; m.castShadow = !!o.shadow; m.receiveShadow = false; mats.push(m.material); meshes.push(m); } });
  const b = findBones(model);
  const mixer = new THREE.AnimationMixer(model), act = {};
  for (const n of ['idle', 'walk', 'run']) { const a = mixer.clipAction(tpl.clips[n]); a.play(); a.setEffectiveWeight(n === 'idle' ? 1 : 0); act[n] = a; }
  mixer.update(rand(0, 2)); g.updateMatrixWorld(true);
  const sh = wpos(b.lArm).y, reach = wpos(b.lArm).distanceTo(wpos(b.lFore)) + wpos(b.lFore).distanceTo(wpos(b.lHand));
  const c = { kind, g, rig, hold, inner, model, b, mixer, act, U, mats, meshes, PIV, s, sh, reach, headH: wpos(b.top).y,
    face: 0, yawOff: 0, kneel: 0, kick: null, moveAmt: 0, lean: 0, bend: 0, knee: 0, twist: 0, flash: 0, t: 0, state: 'idle', knock: new V3(),
    ikL: { p: new V3(0.1, 1.2, 0.3), w: 0, tw: 0, elbow: false }, ikR: { p: new V3(-0.1, 1.2, 0.3), w: 0, tw: 0, elbow: false },
    name: o.name || '', sayT: 0, tag: null, visible: true, savedOk: false };
  c.mb = [b.spine, b.spine1, b.spine2, b.neck, b.lArm, b.lFore, b.rArm, b.rFore, b.lUp, b.lLeg, b.rUp, b.rLeg];
  c.saved = c.mb.map(() => new Q4());
  if (kind === 'm' && o.hat !== false) addNurseCap(c, o);
  if (o.name || o.tag) c.tag = makeTag(c.name);
  chars.push(c); return c;
}
function part(c, bone, geo, mat, x, y, z, rx = 0, rz = 0) {            // 在世界坐标摆好再挂到骨骼上
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); scene.add(m); m.updateMatrixWorld(true);
  bone.attach(m); m.castShadow = false; return m;
}
const FACE_DARK = std(0x1a1512, 0.6), FACE_LIP = std(0x8a4a42, 0.7), CAP_MAT = std(0xfbfbfb, 0.7), BOW_MAT = std(0x1c2a55, 0.7), HAIR_MAT = std(0x15110e, 0.8);
function addFace(c, o) {
  const b = c.b, s = c.s, w = c.inner.scale.x, e = wpos(b.lEye), r = wpos(b.rEye), hz = e.z + 0.052 * w;
  const eye = new THREE.SphereGeometry(0.014 * s, 8, 6); eye.scale(1.5, 0.8, 0.5);
  c.faceParts = [part(c, b.head, eye, FACE_DARK, e.x, e.y, hz), part(c, b.head, eye, FACE_DARK, r.x, r.y, hz)];
  const brow = new THREE.BoxGeometry(0.04 * s, 0.008 * s, 0.01), tilt = o.angry ? 0.35 : 0.05;
  c.faceParts.push(part(c, b.head, brow, FACE_DARK, e.x, e.y + 0.026 * s, hz, 0, -tilt), part(c, b.head, brow, FACE_DARK, r.x, r.y + 0.026 * s, hz, 0, tilt));
  c.faceParts.push(part(c, b.head, new THREE.BoxGeometry(0.045 * s, 0.009 * s, 0.01), FACE_LIP, 0, e.y - 0.078 * s, hz + 0.004 * w));
}
const DUCK_MAT = std(0xffd21e, 0.45), BEAK_MAT = std(0xf08a1c, 0.5);
function addNurseCap(c, o) {
  const b = c.b, top = wpos(b.top), y = top.y, z = top.z;
  // 白色燕尾帽：上宽下窄、前沿翻折（照 ref/nurse_sheet.png）
  const cap = new THREE.CylinderGeometry(0.1, 0.082, 0.085, 18, 1, false); cap.scale(1, 1, 0.8);
  part(c, b.head, cap, CAP_MAT, 0, y + 0.012, z + 0.012, -0.2);
  part(c, b.head, new THREE.BoxGeometry(0.19, 0.045, 0.018), CAP_MAT, 0, y - 0.012, z + 0.088, -0.12);
  // 黑色低发髻 + 藏蓝蝴蝶结发网（顶替原模型两侧的大丸子）
  const bun = new THREE.SphereGeometry(0.058, 14, 10); bun.scale(1.05, 1, 0.85);
  part(c, b.head, bun, HAIR_MAT, 0, y - 0.125, z - 0.118);
  for (const sx of [-1, 1]) { const w = new THREE.BoxGeometry(0.06, 0.05, 0.02); part(c, b.head, w, BOW_MAT, sx * 0.036, y - 0.075, z - 0.15, 0, sx * 0.35); }
  part(c, b.head, new THREE.BoxGeometry(0.026, 0.034, 0.03), BOW_MAT, 0, y - 0.078, z - 0.152);
  // 腰间小黄鸭挂件
  const hp = wpos(b.hips), dx = 0.15 * c.inner.scale.x;
  part(c, b.hips, new THREE.SphereGeometry(0.03, 10, 8), DUCK_MAT, dx, hp.y - 0.03, hp.z + 0.085);
  part(c, b.hips, new THREE.SphereGeometry(0.02, 10, 8), DUCK_MAT, dx, hp.y + 0.005, hp.z + 0.1);
  part(c, b.hips, new THREE.ConeGeometry(0.008, 0.02, 6), BEAK_MAT, dx, hp.y + 0.003, hp.z + 0.122, Math.PI / 2);
}
function makeTag(name) {
  const d = document.createElement('div'); d.className = 'tag';
  d.innerHTML = '<div class="ex">!</div><div class="say"></div><div class="name"></div><div class="hp"><i></i></div>';
  ui.appendChild(d);
  const t = { el: d, ex: d.children[0], say: d.children[1], name: d.children[2], hp: d.children[3], fill: d.children[3].firstChild, shown: false };
  t.name.textContent = name; return t;
}
const subEl = $('sub');
function say(c, text, dur = 2.6) {
  c.sayT = dur;
  if (c === P) { subEl.innerHTML = '<b>小护士：</b>' + text; return; }
  if (c.tag) c.tag.say.textContent = text;
}
const dist = (a, b) => Math.hypot(a.g.position.x - b.g.position.x, a.g.position.z - b.g.position.z);
const faceTo = (a, b) => Math.atan2(b.g.position.x - a.g.position.x, b.g.position.z - a.g.position.z);

/* —— 程序化骨骼：世界空间旋转 + 两段骨 IK —— */
const _q1 = new Q4(), _q2 = new Q4(), _q3 = new Q4(), _qa = new Q4(), _qf = new Q4(), _qt = new Q4();
const _A = new V3(), _B = new V3(), _C = new V3(), _D = new V3(), _E = new V3(), _HT = new V3(), _PP = new V3(), _v1 = new V3(), _v2 = new V3(), _ax = new V3(), _t = new V3(), _pole = new V3();
function worldDelta(bone, q) { bone.parent.getWorldQuaternion(_q1); _q3.copy(_q1).invert().multiply(q).multiply(_q1); bone.quaternion.premultiply(_q3); }
function rotWorld(bone, axis, ang) { if (Math.abs(ang) < 1e-4) return; worldDelta(bone, _q2.setFromAxisAngle(axis, ang)); }
function ikArm(arm, fore, hand, t, pole, w) {
  if (w < 0.01) return;
  _qa.copy(arm.quaternion); _qf.copy(fore.quaternion);
  arm.getWorldPosition(_A); fore.getWorldPosition(_B); hand.getWorldPosition(_C);
  const l1 = _A.distanceTo(_B), l2 = _B.distanceTo(_C);
  _D.subVectors(t, _A); const d = clamp(_D.length(), 0.06, (l1 + l2) * 0.995); _D.normalize();
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
  _PP.copy(pole).addScaledVector(_D, -pole.dot(_D)); if (_PP.lengthSq() < 1e-6) _PP.set(0, -1, 0); _PP.normalize();
  _E.copy(_A).addScaledVector(_D, l1 * cosA).addScaledVector(_PP, l1 * sinA); _HT.copy(_A).addScaledVector(_D, d);
  worldDelta(arm, _q2.setFromUnitVectors(_v1.subVectors(_B, _A).normalize(), _v2.subVectors(_E, _A).normalize()));
  fore.getWorldPosition(_B); hand.getWorldPosition(_C);
  worldDelta(fore, _q2.setFromUnitVectors(_v1.subVectors(_C, _B).normalize(), _v2.subVectors(_HT, _B).normalize()));
  if (w < 0.99) { _qt.copy(arm.quaternion); arm.quaternion.copy(_qa).slerp(_qt, w); _qt.copy(fore.quaternion); fore.quaternion.copy(_qf).slerp(_qt, w); }
}
// 角色局部坐标（x 左、y 上、z 前）→ 世界
function cw(c, x, y, z, out) { const f = c.face, p = c.g.position; return out.set(p.x + x * Math.cos(f) + z * Math.sin(f), p.y + y, p.z - x * Math.sin(f) + z * Math.cos(f)); }
function wl(c, v, out) { const f = c.face, p = c.g.position, dx = v.x - p.x, dz = v.z - p.z; return out.set(dx * Math.cos(f) - dz * Math.sin(f), v.y - p.y, dx * Math.sin(f) + dz * Math.cos(f)); }
function animate(c, dt) {
  const sp = c.moveAmt, wI = clamp(1 - sp, 0, 1), wR = clamp(sp - 1, 0, 1);
  c.act.idle.setEffectiveWeight(wI); c.act.walk.setEffectiveWeight(1 - wI - wR); c.act.run.setEffectiveWeight(wR);
  // mixer 只在数值变化时才写回骨骼，所以先还原上一帧的「纯动画」姿势，再叠加程序化动作
  const mb = c.mb, sv = c.saved;
  if (c.savedOk) for (let i = 0; i < mb.length; i++) mb[i].quaternion.copy(sv[i]);
  c.mixer.update(dt);
  for (let i = 0; i < mb.length; i++) sv[i].copy(mb[i].quaternion);
  c.savedOk = true;
  c.g.rotation.y = c.face + c.yawOff;                              // yawOff：侧撑脚时身体侧过去，腿仍朝 face 方向出
  c.inner.position.y = -c.kneel * 0.4 * c.s;
  _ax.set(Math.cos(c.face), 0, -Math.sin(c.face));
  const pitch = c.bend - c.lean;                                   // 正 = 前倾，负 = 后仰
  if (Math.abs(pitch) > 0.002) { rotWorld(c.b.spine, _ax, pitch * 0.5); rotWorld(c.b.spine2, _ax, pitch * 0.35); rotWorld(c.b.neck, _ax, -c.lean * 0.5); }
  if (c.twist) { _v1.set(0, 1, 0); rotWorld(c.b.spine1, _v1, c.twist); }
  if (c.knee > 0.002) { for (const k of ['l', 'r']) { rotWorld(c.b[k + 'Up'], _ax, -c.knee * 0.95); rotWorld(c.b[k + 'Leg'], _ax, c.knee * 1.7); } }
  if (c.kneel > 0.002) { const k = c.kneel; rotWorld(c.b.lUp, _ax, -1.45 * k); rotWorld(c.b.lLeg, _ax, 1.45 * k); rotWorld(c.b.rUp, _ax, 0.12 * k); rotWorld(c.b.rLeg, _ax, 1.5 * k); }   // 单膝跪
  if (c.kick) {                                                    // 腿法：大腿抬起 → 小腿弹出；低扫再绕竖轴横扫
    const K = c.kick, up = c.b[K.leg + 'Up'], lo = c.b[K.leg + 'Leg'];
    rotWorld(up, _ax, -K.up); rotWorld(lo, _ax, K.knee);
    if (K.sweep) { _v1.set(0, 1, 0); rotWorld(up, _v1, K.sweep); }
  }
  for (const [ik, side, arm, fore, hand] of [[c.ikL, 1, c.b.lArm, c.b.lFore, c.b.lHand], [c.ikR, -1, c.b.rArm, c.b.rFore, c.b.rHand]]) {
    ik.w += (ik.tw - ik.w) * (1 - Math.exp(-16 * dt));
    if (ik.w < 0.01) continue;
    cw(c, ik.p.x, ik.p.y, ik.p.z, _t);
    if (ik.elbow) cw(c, side * 0.4, 0.3, 1, _pole).sub(c.g.position); else cw(c, side * 0.35, -1, -0.25, _pole).sub(c.g.position);   // 肘击：肘尖朝前
    ikArm(arm, fore, hand, _t, _pole, ik.w);
  }
}
function setIK(ik, x, y, z, w = 1, k = 1) { ik.tw = w; if (k >= 1) ik.p.set(x, y, z); else { ik.p.x += (x - ik.p.x) * k; ik.p.y += (y - ik.p.y) * k; ik.p.z += (z - ik.p.z) * k; } }
function sitPose(c, seatY) {
  animate(c, 0); _ax.set(Math.cos(c.face), 0, -Math.sin(c.face));
  for (const k of ['l', 'r']) { rotWorld(c.b[k + 'Up'], _ax, -1.5); rotWorld(c.b[k + 'Leg'], _ax, 1.5); }
  c.g.position.y = seatY - c.PIV + 0.1; c.static = true;
}

/* ============ 粒子（软边精灵）/ 飘字 / 震屏 ============ */
const softTex = M.glow.map, parts = [];
for (let i = 0; i < 90; i++) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, transparent: true, depthWrite: false, opacity: 0 }));
  s.visible = false; scene.add(s); parts.push({ s, v: new V3(), life: 0, max: 1, s0: 0, s1: 0, a: 1, g: 0 });
}
let partI = 0;
function puff(color, x, y, z, vx, vy, vz, life, s0, s1, a = 0.7, grav = 0) {
  const p = parts[partI = (partI + 1) % parts.length];
  p.s.material.color.setHex(color); p.s.position.set(x, y, z); p.v.set(vx, vy, vz);
  p.life = p.max = life; p.s0 = s0; p.s1 = s1; p.a = a; p.g = grav; p.s.visible = true; p.s.scale.setScalar(s0);
}
function dustBurst(x, y, z, n, sp = 2.5) {
  for (let i = 0; i < n; i++) { const a = rand(0, 6.28), s = rand(0.5, 1) * sp; puff(0xcfc8ba, x, y + rand(0, 0.15), z, Math.cos(a) * s, rand(0.2, 1.2), Math.sin(a) * s, rand(0.5, 0.9), 0.25, 1.1, 0.45); }
}
function hitFx(x, y, z) { puff(0xffffff, x, y, z, 0, 0, 0, 0.09, 0.22, 0.5, 0.85); puff(0xd8d2c8, x, y, z, rand(-0.6, 0.6), rand(0.2, 0.8), rand(-0.6, 0.6), 0.3, 0.1, 0.4, 0.4); }
const debris = [], tmpV = new V3();
function toScreen(v) { tmpV.copy(v).project(camera); return { x: (tmpV.x * 0.5 + 0.5) * W, y: (-tmpV.y * 0.5 + 0.5) * H, ok: tmpV.z < 1 && tmpV.z > -1 }; }
function floatText(pos, y, text, cls = '') {
  const s = toScreen(_v1.set(pos.x, y, pos.z)); if (!s.ok) return;
  const d = document.createElement('div'); d.className = 'float ' + cls; d.textContent = text;
  d.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-50%)`;
  ui.appendChild(d); setTimeout(() => d.remove(), 850);
}
function bigText(t) { bigEl.textContent = t; bigEl.classList.remove('on'); void bigEl.offsetWidth; bigEl.classList.add('on'); }
function setHint(t) { if (hintEl.textContent === t) return; hintEl.textContent = t; hintEl.classList.remove('pop'); void hintEl.offsetWidth; hintEl.classList.add('pop'); }
let shake = 0, hitstop = 0, slowT = 0, slowK = 1, camZoom = 0;
let orbT = 0, orbDur = 1, comboZ = 0;
const orbit = d => { orbT = orbDur = d; };       // 慢动作时镜头绕 30°
const addShake = s => { shake = Math.max(shake, s); };
const slow = (k, dur) => { slowK = k; slowT = dur; };

/* ============ 输入 ============ */
const joy = { x: 0, y: 0 }, keys = {};
let yaw = -Math.PI / 2, pitch = 0.2, forceYaw = null, lastLook = -9;
let joyId = null, joy0 = null, lookId = null, lookLast = null;
const joyEl = $('joy'), knob = $('knob'), layer = $('layer');
layer.addEventListener('pointerdown', e => {
  const p = mapPt(e);
  if (e.pointerType !== 'mouse' && p.x < W * 0.45 && joyId === null) {
    joyId = e.pointerId; joy0 = p; joyEl.style.left = (p.x - 56) + 'px'; joyEl.style.top = (p.y - 56) + 'px'; joyEl.style.bottom = 'auto';
  } else if (lookId === null) { lookId = e.pointerId; lookLast = p; }
  try { layer.setPointerCapture(e.pointerId); } catch (_) {}
  e.preventDefault();
});
layer.addEventListener('pointermove', e => {
  const p = mapPt(e);
  if (e.pointerId === joyId) {
    let dx = p.x - joy0.x, dy = p.y - joy0.y; const l = Math.hypot(dx, dy), R = 46;
    if (l > R) { dx *= R / l; dy *= R / l; }
    joy.x = dx / R; joy.y = -dy / R; knob.style.transform = `translate(${dx}px,${dy}px)`;
  } else if (e.pointerId === lookId) {
    yaw -= (p.x - lookLast.x) * 0.006; pitch = clamp(pitch + (p.y - lookLast.y) * 0.004, 0.02, 0.62); lookLast = p; lastLook = time;
  }
});
const pUp = e => {
  if (e.pointerId === joyId) { joyId = null; joy.x = joy.y = 0; knob.style.transform = ''; }
  if (e.pointerId === lookId) lookId = null;
};
layer.addEventListener('pointerup', pUp); layer.addEventListener('pointercancel', pUp);
function bindBtn(el, down, up) {
  el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); el.classList.add('on'); down(); });
  const u = () => { if (!el.classList.contains('on')) return; el.classList.remove('on'); up && up(); };
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => el.addEventListener(n, u));
}
const bPunch = $('bPunch'), bPunchT = $('bPunchT'), bParry = $('bParry'), bUse = $('bUse'), bGrab = $('bGrab'), bUseT = $('bUseT'), bKick = $('bKick');
bindBtn(bKick, () => doKick());
bindBtn(bPunch, () => punchDown(), () => punchUp());
bindBtn(bParry, () => doParry());
bindBtn(bGrab, () => doGrab());
bindBtn(bUse, () => useDown(), () => { useHeld = false; });
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase(); if (e.repeat) return;
  keys[k] = true;
  if (k === 'j') punchDown(); if (k === 'l') doParry(); if (k === 'k') doGrab(); if (k === 'e') useDown(); if (k === 'i') doKick();
});
window.addEventListener('keyup', e => { const k = e.key.toLowerCase(); keys[k] = false; if (k === 'j') punchUp(); if (k === 'e') useHeld = false; });
['contextmenu', 'gesturestart', 'dblclick'].forEach(n => document.addEventListener(n, e => e.preventDefault()));
document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });

/* ============ 咏春打斗 ============ */
let P, e1, m1, m2, e2, e3, grandpa, senior, phone, cig, ext;
const enemies = [], crowd = [], walkers = [];
let attacker = null;                           // 同一时间只有一个敌人出手
let extAvailable = false, holding = false, spraying = false, useHeld = false;
let time = 0, started = false, frozen = false, alarmOn = false;
const PD = 0.085;                              // 一拳 85 ms（加上顿帧 ≈ 每秒 9 拳）
const comboEl = $('combo'), comboB = comboEl.querySelector('b'), warnEl = $('warn');
const HITTABLE = { fight: 1, windup: 1, strike: 1, stagger: 1, stun: 1, block: 1, kneel: 1 };
const grounded = e => e.active && !e.ko && (e.state === 'slump' || e.state === 'getup');
const hittable = e => e.active && !e.ko && HITTABLE[e.state];
function nearestEnemy(maxD) {
  let best = null, bd = maxD;
  for (const e of enemies) { if (!hittable(e)) continue; const d = dist(P, e); if (d < bd) { bd = d; best = e; } }
  return best;
}
function showCombo() {
  comboB.textContent = '×' + P.combo; comboEl.classList.toggle('on', P.combo >= 2); comboEl.classList.toggle('x2', P.counterT > 0);
  comboEl.classList.remove('hit'); void comboEl.offsetWidth; comboEl.classList.add('hit');
}
function punchDown() {
  if (!started || frozen) return;
  P.held = true; P.heldT = 0;
  if (P.combo >= 10 && P.state === 'free' && P.stun <= 0) { P.charging = true; return; }   // 金色「寸劲」：按住蓄力
  P.queue = Math.min(P.queue + 1, 2);
}
function punchUp() {
  if (!P.held) return; P.held = false;
  if (P.charging) { P.charging = false; if (P.heldT >= 0.4) doCun(); else P.queue = Math.min(P.queue + 1, 2); }
}
function startPunch() {
  if (holding) dropExt();
  P.queue = Math.max(0, P.queue - 1); P.hitDone = false; P.hand ^= 1; P.fightT = 3;
  const e = nearestEnemy(2.8), dd = dummyD(); if (e) P.face = faceTo(P, e); else if (dd < 2.2) P.face = dummyAng();
  // 连环冲拳里穿插：第 6 拳「标指」，贴身时「肘」
  const n = P.combo + 1, near = e ? dist(P, e) : dd;
  P.punchKind = (e || dd < 2.2) && n % 6 === 0 ? 'biu' : e && near < 0.93 && n % 2 === 0 ? 'elbow' : 'punch';
  P.punchDur = P.punchKind === 'punch' ? PD : 0.17; P.punchT = P.punchDur;
  if (P.hand || P.punchKind !== 'punch') sfx.whoosh();
}
function punchLand() {
  const fx = Math.sin(P.face), fz = Math.cos(P.face), kind = P.punchKind;
  for (const e of enemies) {
    if (!hittable(e)) continue;
    const dx = e.g.position.x - P.g.position.x, dz = e.g.position.z - P.g.position.z, d = Math.hypot(dx, dz);
    if (d < 1.4 && (dx * fx + dz * fz) / (d || 1) > 0.3) { hitEnemy(e, kind === 'punch' ? 1 : 2, kind); return; }
  }
  hitDummy(kind);
}
// —— 腿法：正撑脚 → 连按第二下侧撑脚；对方踉跄/倒地时自动变低扫 ——
function doKick() {
  if (!started || frozen || P.state !== 'free' || P.stun > 0) return;
  if (P.kickT > 0 || P.punchT > 0) { P.kickQ = true; return; }
  startKick();
}
function startKick() {
  if (holding) dropExt();
  P.kickQ = false; P.queue = 0; P.charging = false; P.fightT = 3;
  let e = nearestEnemy(2.6), g = null, gd = 1.9;
  for (const x of enemies) if (grounded(x) && dist(P, x) < gd) { gd = dist(P, x); g = x; }
  let ty = P.kickChainT > 0 && P.lastKick === 'front' ? 'side' : 'front';
  if (e && (e.state === 'stagger' || e.state === 'stun')) ty = 'low';
  else if (g && (!e || gd < dist(P, e))) { ty = 'low'; e = g; }
  if (e) P.face = faceTo(P, e); else if (dummyD() < 2.4) P.face = dummyAng();
  P.kickType = ty; P.lastKick = ty; P.kickDur = ty === 'side' ? 0.44 : ty === 'low' ? 0.42 : 0.36; P.kickT = P.kickDur; P.kickHit = false;
  sfx.whoosh();
}
const KICK_NAME = { front: '正撑脚', side: '侧撑脚', low: '低扫' };
function kickLand() {
  const ty = P.kickType, fx = Math.sin(P.face), fz = Math.cos(P.face), reach = ty === 'side' ? 1.8 : 1.65;
  for (const e of enemies) {
    if (!(hittable(e) || (ty === 'low' && grounded(e)))) continue;
    const dx = e.g.position.x - P.g.position.x, dz = e.g.position.z - P.g.position.z, d = Math.hypot(dx, dz);
    if (d < reach && (dx * fx + dz * fz) / (d || 1) > 0.3) { hitEnemy(e, ty === 'side' ? 3 : 2, ty); return; }
  }
  hitDummy(ty);
}
function sparks(x, y, z, n = 7) { for (let i = 0; i < n; i++) puff(i % 2 ? 0xffe9a0 : 0xffffff, x, y, z, rand(-2.5, 2.5), rand(0.5, 3), rand(-2.5, 2.5), rand(0.18, 0.32), 0.09, 0.02, 1, -12); }
// kind：punch / biu / elbow（上盘）· front / side（中盘）· low（下盘）· 命中部位决定受击反应
function hitEnemy(e, dmg, kind) {
  const dx = e.g.position.x - P.g.position.x, dz = e.g.position.z - P.g.position.z, d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d;
  const isKick = kind === 'front' || kind === 'side' || kind === 'low', down = grounded(e);
  // 格挡：约 20% 概率举手架住（每秒最多判一次），之后的拳脚全被弹开，要先拍手破防
  if (e.state === 'fight' && !e.noBlock && e.blockCd <= 0) { e.blockCd = 0.9; if (Math.random() < 0.2) { e.state = 'block'; e.t = 0; floatText(e.g.position, e.headH + 0.15, '格挡！先【拍手】破防'); } }
  if (e.state === 'block') {
    sparks(e.g.position.x - nx * 0.3, e.sh - 0.02, e.g.position.z - nz * 0.3); sfx.block(); addShake(0.06); hitstop = 0.035;
    P.knock.set(-nx * 3.6, 0, -nz * 3.6); e.flash = 0.05; P.comboT = Math.max(P.comboT, 1.2);
    return;
  }
  const x2 = P.counterT > 0; if (x2) dmg *= 2;
  e.hp -= dmg;
  if (e.finisher && kind !== e.finisher) e.hp = Math.max(e.hp, 1);
  if (e.needParry && P.parries < 1) e.hp = Math.max(e.hp, 6);
  const push = { punch: 1.5, biu: 2.2, elbow: 1.0, front: 4.2, side: 7.5, low: 0.6 }[kind];
  e.knock.x += nx * push; e.knock.z += nz * push; e.hitT = 0.3; e.flash = 0.07; e.twist = (P.hand ? 1 : -1) * 0.25;
  let fy = e.sh - 0.05 + rand(-0.08, 0.1);
  if (kind === 'punch') e.lean = Math.min(e.lean + 0.28, 0.7);                              // 打头/胸：后仰
  else if (kind === 'biu') { e.lean = Math.min(e.lean + 0.55, 0.85); fy = e.headH - 0.2; }
  else if (kind === 'elbow' || kind === 'front') { e.bend = Math.min(e.bend + 0.55, 0.75); e.lean *= 0.3; fy = e.sh - 0.38; }   // 打腹：弯腰
  else if (kind === 'side') { e.bend = Math.min(e.bend + 0.35, 0.6); e.lean = Math.min(e.lean + 0.2, 0.5); fy = e.sh - 0.25; }
  else if (kind === 'low') {                                                                // 踢腿：单膝跪；倒地的再补一脚
    fy = down ? 0.25 : 0.4;
    if (down) { moveBody(e.g.position, nx * 0.25, nz * 0.25, 0.3); if (e.state === 'getup' && !e.swept) { e.swept = true; e.state = 'slump'; e.t = 0.45; } }
    else if (e.hp > 0) { if (attacker === e) attacker = null; e.state = 'kneel'; e.t = 0; }
  }
  P.combo++; P.comboT = 1.6; showCombo();
  hitFx(e.g.position.x - nx * 0.22, fy, e.g.position.z - nz * 0.22);
  if (isKick) { sfx.kick(); addShake(kind === 'side' ? 0.16 : 0.09); hitstop = kind === 'side' ? 0.09 : 0.055; floatText(e.g.position, e.headH + 0.1, KICK_NAME[kind], 'small'); }
  else { sfx.punch(P.combo); addShake(x2 ? 0.07 : 0.04); hitstop = P.combo === 1 ? 0.07 : kind === 'punch' ? 0.028 : 0.06; if (kind !== 'punch') floatText(e.g.position, e.headH + 0.1, kind === 'biu' ? '标指' : '肘击', 'small'); }
  if (x2 && P.combo % 3 === 0) floatText(e.g.position, e.headH + 0.1, '×2', 'small');
  if (e.hp <= 0) { if (down) { e.ko = true; e.state = 'down'; e.t = 0; if (attacker === e) attacker = null; if (markTarget === e.g) setMark(null); } else knockOut(e, nx, nz); return; }
  if (e.state !== 'kneel' && !down && --e.poise <= 0) tryWindup(e);
}
function knockOut(e, nx, nz) {
  e.ko = true; e.state = 'ko'; e.t = 0; e.koSide = Math.random() < 0.5 ? 1 : -1; e.knock.set(nx * 2.5, 0, nz * 2.5);
  if (attacker === e) attacker = null;
  if (markTarget === e.g) setMark(null);
  e.sayT = 0; if (e.tag) e.tag.say.textContent = '';
}
function tryWindup(e) {
  if (attacker || e.state !== 'fight' || P.state !== 'free' || e.noAttack) { e.poise = 3; return; }
  if (!e.atkFixed) e.atk = Math.random() < 0.5 ? 'push' : 'swing';
  attacker = e; e.state = 'windup'; e.wt = e.firstWind || 0.5; e.firstWind = 0; e.struck = false; e.poise = Math.round(rand(9, 13)); sfx.warn();
}
function doParry() {
  if (!started || frozen || P.state !== 'free' || P.pakCd > 0 || P.stun > 0) return;
  if (holding) dropExt();
  P.pakT = 0.28; P.fightT = 3;
  let e = attacker && (attacker.state === 'windup' || (attacker.state === 'strike' && !attacker.struck)) && dist(P, attacker) < 2.8 ? attacker : null, guard = false;
  if (!e) for (const x of enemies) if (x.active && !x.ko && x.state === 'block' && dist(P, x) < 2.4) { e = x; guard = true; break; }   // 拍开格挡的手
  if (!e) { if (pakDummy()) return; P.pakCd = 0.45; sfx.whoosh(); return; }
  if (attacker === e) attacker = null; e.state = 'stagger'; e.t = 0; e.lean = 0.55; P.face = faceTo(P, e);
  P.counterT = 3.5; P.parries++; slow(0.22, 0.32); sfx.clap(); addShake(0.1);
  const m = _v1.copy(e.g.position).lerp(P.g.position, 0.45); hitFx(m.x, P.sh, m.z);
  floatText(e.g.position, e.headH + 0.15, guard ? '破防！' : '拍手！破绽！'); showCombo();
}
function hurtPlayer(e) {
  const a = faceTo(e, P), push = e.atk === 'push', kn = push ? 9 : 5.5;                // 推：伤害小但推得远；挥拳：疼
  P.hp = Math.max(10, P.hp - (push ? 6 : 12)); P.hurtT = 2; P.knock.set(Math.sin(a) * kn, 0, Math.cos(a) * kn); P.stun = push ? 0.3 : 0.38; P.lean = push ? 0.25 : 0.4;
  P.combo = 0; P.queue = 0; P.charging = false; P.kickT = 0; P.kickQ = false; comboEl.classList.remove('on');
  sfx.thump(); addShake(push ? 0.18 : 0.25); floatText(P.g.position, P.headH + 0.1, push ? '被推开！' : '哎哟！', 'small');
}
// —— 寸劲 ——
function doCun() {
  if (P.state !== 'free' || P.stun > 0) return;
  const e = nearestEnemy(2.4);
  P.combo = 0; comboEl.classList.remove('on');
  if (!e) { P.queue = 1; return; }
  P.state = 'cun'; P.cunT = 0; P.cunE = e; P.cunHit = false; P.face = faceTo(P, e); P.fightT = 3;
}
function updateCun(dt) {
  const e = P.cunE; P.cunT += dt;
  if (!P.cunHit) {
    const d = dist(P, e); P.face = faceTo(P, e);
    if (d > 0.72) moveBody(P.g.position, Math.sin(P.face) * 6 * dt, Math.cos(P.face) * 6 * dt, 0.28);
    if (P.cunT >= 0.14) {
      P.cunHit = true;
      const nx = Math.sin(P.face), nz = Math.cos(P.face);
      const fin = e.finisher === 'cun' && e.hp <= e.maxHp * 0.6;
      e.hp = fin ? 0 : Math.max(e.finisher ? 1 : 0, e.hp - 8);
      if (attacker === e) attacker = null;
      e.state = 'fly'; e.t = 0; e.from = e.g.position.clone(); e.flyTo = fin ? e.cunTarget : null; e.flyV = new V3(nx * 13, 0, nz * 13); e.flyD = 0; e.lean = 0.5; e.flash = 0.1;
      if (fin) { e.ko = true; if (markTarget === e.g) setMark(null); }
      slow(0.18, 0.3); orbit(0.5); camZoom = 1; addShake(0.5); hitstop = 0.08; sfx.cun(); bigText('寸劲！');
      hitFx(e.g.position.x - nx * 0.2, e.sh - 0.1, e.g.position.z - nz * 0.2); dustBurst(e.g.position.x, 0.05, e.g.position.z, 6, 1.5);
    }
  }
  if (P.cunT > 0.55) P.state = 'free';
}
// —— 过肩摔 ——
function doGrab() {
  if (!started || frozen || P.state !== 'free' || P.stun > 0) return;
  const e = nearestEnemy(1.9);
  if (!e) { floatText(P.g.position, P.headH, '抓了个空', 'small'); sfx.whoosh(); return; }
  if (e.finisher === 'throw' && e.hp > e.maxHp * 0.4) { floatText(e.g.position, e.headH + 0.1, '他还有劲，先打几拳！', 'small'); return; }
  if (holding) dropExt();
  if (attacker === e) attacker = null;
  P.state = 'throw'; P.throwT = 0; P.throwE = e; P.punchT = 0; P.queue = 0; P.charging = false; P.fightT = 3;
  e.state = 'held'; e.sayT = 0; if (e.tag) e.tag.say.textContent = '';
  if (markTarget === e.g) setMark(null);
  const pp = P.g.position, ep = e.g.position;
  let dx = ep.x - pp.x, dz = ep.z - pp.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
  P.face = Math.atan2(dx, dz); e.from = ep.clone(); e.yaw0 = e.face;
  e.final = e.finisher === 'throw';
  P.shift0 = pp.clone(); P.shift1 = pp.clone();
  if (e.final) { e.land = new V3(BED.x - 0.05, 0.6, BED.z[1]); e.landYaw = -Math.PI / 2; P.throwDur = 1.0; e.arc = 0.75; }
  else {
    // 防穿模：先看身后 2.5 m 有没有墙/家具；被挡就换方向（左右 → 斜前 → 正前），哪边都挤就先往空地挪半步再摔
    const back = Math.atan2(-dx, -dz); let best = null;
    for (const o of [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1, Math.PI]) {
      const a = back + o, sx = Math.sin(a), sz = Math.cos(a), c = clearDist(pp.x, pp.z, sx, sz, 2.5, 0.45);
      if (!best || c > best.c + 0.01) best = { a, sx, sz, c };
      if (c >= 2.5) break;
    }
    if (best.c < 2.0) { moveBody(P.shift1, -best.sx * 0.5, -best.sz * 0.5, 0.28); best.c = clearDist(P.shift1.x, P.shift1.z, best.sx, best.sz, 2.5, 0.45); }
    const L = clamp(best.c - 0.5, 0.75, 1.5);
    e.land = new V3(P.shift1.x + best.sx * L, 0, P.shift1.z + best.sz * L); moveBody(e.land, 0, 0, 0.45);
    e.landYaw = layYaw(e.land.x, e.land.z, best.a + Math.PI); P.throwDur = 0.75; e.arc = 0.55;
  }
  P.face0 = P.face; P.face1 = Math.atan2(e.land.x - P.shift1.x, e.land.z - P.shift1.z);
  slow(0.4, 1.1); orbit(0.9); sfx.whoosh();
}
// 沿某方向能走多远不碰到东西（半径 r 的圆，步长 0.15）
function clearDist(x, z, dx, dz, max, r) { for (let d = 0.15; d <= max + 1e-6; d += 0.15) if (!freeAt(x + dx * d, z + dz * d, r)) return d - 0.15; return max; }
// 躺下以后身体有 1.8 m 长：挑一个头脚都不进墙的朝向
function layYaw(x, z, pref) {
  for (const o of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) { const a = pref + o, sx = Math.sin(a), sz = Math.cos(a); if ([-0.95, -0.5, 0.5, 0.95].every(k => freeAt(x + sx * k, z + sz * k, 0.2))) return a; }
  return pref;
}
function updateThrow(dt) {
  const e = P.throwE, pp = P.g.position, ep = e.g.position; P.throwT += dt;
  const t = Math.min(P.throwT / P.throwDur, 1), shY = P.sh - 0.05;
  if (t < 0.3) { pp.x = lerp(P.shift0.x, P.shift1.x, t / 0.3); pp.z = lerp(P.shift0.z, P.shift1.z, t / 0.3); }
  if (t < 0.3) {
    const k = t / 0.3; ep.lerpVectors(e.from, pp, k * 0.8); ep.y = shY * k * k; e.rig.rotation.x = -k * Math.PI / 2;
  } else {
    const k = (t - 0.3) / 0.7, kk = k * k;
    ep.x = lerp(lerp(e.from.x, pp.x, 0.8), e.land.x, k); ep.z = lerp(lerp(e.from.z, pp.z, 0.8), e.land.z, k);
    ep.y = shY + (e.land.y - shY) * kk + Math.sin(k * Math.PI) * e.arc;
    e.rig.rotation.x = -Math.PI / 2 - ease(k) * Math.PI * 2; e.face = lerpAngle(e.yaw0, e.landYaw, ease(k));
    // 翻转时身体竖起来的那一截不能扎进地板 / 床面
    ep.y = Math.max(ep.y, e.land.y + 0.9 * Math.abs(Math.sin((1 - ease(k)) * Math.PI * 2)) - 0.2);
  }
  if (!e.final) { const y = ep.y; moveBody(ep, 0, 0, 0.3); ep.y = Math.max(y, 0); }   // 全程夹紧：被摔的人不进墙、不进家具
  e.rig.position.y = lerp(e.PIV, 0.2, Math.min(t / 0.3, 1));
  P.face = lerpAngle(P.face0, P.face1, clamp((t - 0.2) / 0.5, 0, 1));
  if (t >= 1) {
    ep.copy(e.land); e.rig.rotation.x = -Math.PI / 2; e.rig.position.y = 0.2; e.face = e.landYaw; e.t = 0;
    if (e.final) { e.hp = 0; e.ko = true; e.state = 'bed'; }
    else { e.hp = Math.max(e.finisher ? 1 : 0, e.hp - 10); if (e.hp <= 0) { e.ko = true; e.state = 'down'; } else e.state = 'slump'; }
    slowT = 0; addShake(0.8); hitstop = 0.11; sfx.slam(); bigText('过肩摔！');
    dustBurst(ep.x, e.land.y + 0.05, ep.z, 16, 3.2);
    // 砸地瞬间：低角度特写
    const a = P.face1 + 2.2; cine.pos.set(ep.x + Math.sin(a) * 2.3, e.land.y + 0.35, ep.z + Math.cos(a) * 2.3); cine.look.set(ep.x, e.land.y + 0.35, ep.z); cine.t = 1.3;
    P.state = 'free'; P.throwE = null; P.combo = 0; comboEl.classList.remove('on');
  }
}
// —— 灭火器 ——
function useDown() {
  if (!started || frozen || P.state !== 'free') return;
  if (holding) { useHeld = true; return; }
  if (extAvailable && P.g.position.distanceTo(EXT_POS) < 1.8) { holding = true; sfx.pick(); floatText(P.g.position, P.headH, '拿起灭火器'); }
}
function dropExt() {
  holding = false; spraying = false; useHeld = false; sfx.spray(false);
  ext.rotation.set(0, 0, 0); ext.position.copy(EXT_POS);
}
function updateSpray(dt) {
  spraying = holding && useHeld && P.state === 'free';
  sfx.spray(spraying);
  if (!spraying) return;
  const pp = P.g.position, tgt = e2.sprayable && dist(P, e2) < 8 ? e2 : null;
  if (tgt) P.face = lerpAngle(P.face, faceTo(P, tgt), 1 - Math.exp(-10 * dt));
  const fx = Math.sin(P.face), fz = Math.cos(P.face);
  for (let i = 0; i < 3; i++)                                    // 干粉白雾：细流喷出后翻卷扩散
    puff(0xf4f6f6, pp.x + fx * 0.6, P.sh - 0.28, pp.z + fz * 0.6, fx * rand(6, 9) + rand(-0.8, 0.8), rand(-0.4, 1.0), fz * rand(6, 9) + rand(-0.8, 0.8), rand(0.7, 1.3), 0.12, rand(1.1, 1.9), 0.55);
  if (tgt) {
    const dx = e2.g.position.x - pp.x, dz = e2.g.position.z - pp.z, d = Math.hypot(dx, dz) || 1;
    if (d < 7 && (dx * fx + dz * fz) / d > 0.8) {
      e2.sprayT += dt; e2.bend = 0.35; e2.U.uWhite.value = clamp(e2.sprayT / 2, 0, 1) * 0.8;
      if (e2.sayT < 0.2) say(e2, e2.sprayT > 1 ? '咳咳咳！别、别喷了！' : '咳咳！你干嘛！', 0.9);
      if (e2.sprayT >= 2) {
        scene.attach(phone); debris.push({ m: phone, v: new V3(rand(-1.5, 1.5), 4.5, rand(0.5, 2)), t: 0 }); cig.visible = false;
        floatText(e2.g.position, e2.headH + 0.2, '手机飞了'); addShake(0.2);
        e2.sprayable = false; e2.state = 'stun'; e2.t = 0; e2.active = true; e2.gesture = null;
      }
    }
  }
}

/* —— 小护士每帧 —— */
function updatePlayer(dt) {
  const pp = P.g.position;
  let ix = joy.x + (keys.d ? 1 : 0) - (keys.a ? 1 : 0), iy = joy.y + (keys.w ? 1 : 0) - (keys.s ? 1 : 0);
  let l = Math.hypot(ix, iy); if (l > 1) { ix /= l; iy /= l; l = 1; }
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;
  P.comboT -= dt; if (P.comboT <= 0 && P.combo > 0 && !P.charging) { P.combo = 0; comboEl.classList.remove('on'); }
  if (P.counterT > 0) { P.counterT -= dt; if (P.counterT <= 0) comboEl.classList.remove('x2'); }
  P.pakCd -= dt; P.pakT -= dt; P.fightT -= dt; P.hurtT -= dt; P.stun -= dt; P.kickChainT -= dt; P.lean *= Math.exp(-6 * dt);
  if (P.hurtT <= 0 && P.hp < 100) P.hp = Math.min(100, P.hp + 9 * dt);
  if (P.held) P.heldT += dt;
  const tgt = nearestEnemy(3.2); P.tgt = tgt; if (tgt) P.fightT = Math.max(P.fightT, 0.5);
  let mx = 0, mz = 0, moving = 0;
  const free = P.state === 'free' && started && P.stun <= 0;
  if (free) {
    if (P.kickT <= 0 && P.punchT <= 0 && P.kickQ) startKick();
    if (P.kickT <= 0 && P.punchT <= 0 && (P.queue > 0 || (P.held && !P.charging))) startPunch();
    const kicking = P.kickT > 0, busy = P.punchT > 0 || P.charging || P.pakT > 0 || kicking;
    const sp = kicking ? 0.2 : spraying ? 1.4 : busy ? 0.9 : 3.3;
    mx = (fx * iy + rx * ix) * sp; mz = (fz * iy + rz * ix) * sp; moving = l * sp / 3.3;
    if (l > 0.1 && !spraying && !busy) P.face = lerpAngle(P.face, Math.atan2(mx, mz), 1 - Math.exp(-12 * dt));
    if (tgt && (busy || P.fightT > 2.4) && l < 0.3) {                 // 连打时自动贴上去，保持一臂距离
      P.face = lerpAngle(P.face, faceTo(P, tgt), 1 - Math.exp(-18 * dt));
      const d = dist(P, tgt); if (d > 1.0 && P.punchT > 0) { mx += Math.sin(P.face) * 2.6; mz += Math.cos(P.face) * 2.6; moving = 0.6; }
    } else if (!tgt && busy && l < 0.3 && dummyD() < 2.3) {             // 打木人桩：同样自动对正、贴到一臂距离
      P.face = lerpAngle(P.face, dummyAng(), 1 - Math.exp(-18 * dt));
      if (dummyD() > 0.98 && P.punchT > 0) { mx += Math.sin(P.face) * 2.6; mz += Math.cos(P.face) * 2.6; moving = 0.6; }
    }
  }
  if (P.punchT > 0) { P.punchT -= dt; if (P.punchT <= P.punchDur * 0.5 && !P.hitDone) { P.hitDone = true; punchLand(); } }
  if (P.kickT > 0) {
    P.kickT -= dt; if (P.kickT <= P.kickDur * 0.52 && !P.kickHit) { P.kickHit = true; kickLand(); }
    if (P.kickT <= 0) P.kickChainT = 0.55;
    if (P.state !== 'free' || P.stun > 0) P.kickT = 0;
  }
  if (P.state === 'cun') updateCun(dt);
  if (P.state === 'throw') updateThrow(dt);
  moveBody(pp, (mx + P.knock.x) * dt, (mz + P.knock.z) * dt, 0.28);
  P.knock.multiplyScalar(Math.exp(-9 * dt));
  for (const e of enemies) {                                           // 不和敌人重叠
    if (!hittable(e)) continue; const d = dist(P, e);
    if (d < 0.62 && d > 0.001) { const k = (0.62 - d) / d * 0.5, dx = (e.g.position.x - pp.x) * k, dz = (e.g.position.z - pp.z) * k; moveBody(e.g.position, dx, dz, 0.3); moveBody(pp, -dx, -dz, 0.28); }
  }
  { const d = dummyD(); if (d < 0.78 && d > 0.001) { const k = (0.78 - d) / d; moveBody(pp, (pp.x - DUMMY.x) * k, (pp.z - DUMMY.z) * k, 0.28); } }   // 不钻进木人桩的手臂里
  P.moveAmt += (clamp(moving * 2, 0, 2) - P.moveAmt) * (1 - Math.exp(-10 * dt));
  updateSpray(dt);

  // —— 上肢姿势（问手/护手 → 日字冲拳沿中线交替）——
  const sh = P.sh, R = P.reach, L_ = P.ikL, R_ = P.ikR, guard = P.fightT > 0 && P.state === 'free' ? 1 : 0, k = 1 - Math.exp(-40 * dt);
  P.bend = 0; P.twist = 0; P.kick = null; P.yawOff = 0; L_.elbow = R_.elbow = false;
  setIK(L_, 0.035, sh - 0.1, R * 0.8, guard, k); setIK(R_, -0.035, sh - 0.2, R * 0.48, guard, k);
  if (P.punchT > 0 || (P.held && !P.charging && P.fightT > 2.5 && P.kickT <= 0)) {
    const p = clamp(1 - P.punchT / (P.punchDur || PD), 0, 1), out = R * (0.5 + 0.6 * Math.sin(p * Math.PI * 0.5)), back = R * (1.05 - 0.6 * p);
    const hit = P.hand ? R_ : L_, oth = P.hand ? L_ : R_, sd = P.hand ? -1 : 1, kind = P.punchT > 0 ? P.punchKind : 'punch', sw = Math.sin(p * Math.PI);
    if (kind === 'biu') { setIK(hit, 0, sh + 0.02 + 0.12 * sw, R * (0.55 + 0.6 * sw), 1, 0.85); setIK(oth, 0, sh - 0.2, R * 0.42, 1, 0.8); P.bend = 0.1 * sw; P.twist = -sd * 0.22 * sw; }   // 标指：指尖直取咽喉
    else if (kind === 'elbow') { hit.elbow = true; setIK(hit, -sd * (0.06 + 0.2 * sw), sh + 0.02 + 0.1 * sw, 0.1 + 0.16 * sw, 1, 0.9); setIK(oth, sd * 0.08, sh - 0.24, R * 0.26, 1, 0.85); P.bend = 0.34 * sw; P.twist = -sd * 1.0 * sw; }   // 肘：转腰送肘
    else { setIK(hit, 0, sh - 0.02, out, 1, 0.8); setIK(oth, 0, sh - 0.17, back, 1, 0.8); P.bend = 0.07; P.twist = (P.hand ? 1 : -1) * 0.06; }
  }
  if (P.kickT > 0) {                                                 // 提膝 → 弹出 → 收腿
    const p = 1 - P.kickT / P.kickDur, ty = P.kickType, ch = ease(clamp(p / 0.3, 0, 1)), ex = ease(clamp((p - 0.26) / 0.2, 0, 1)), live = 1 - ease(clamp((p - 0.7) / 0.3, 0, 1));
    if (ty === 'low') { P.kick = { leg: 'r', up: 0.62 * ch * live, knee: 0.3 * (1 - ex) * ch, sweep: lerp(-1.0, 0.9, ease(clamp((p - 0.15) / 0.45, 0, 1))) * live }; P.bend = -0.12 * live; P.twist = 0.3 * (ex - 0.5) * live; }
    else if (ty === 'side') { P.kick = { leg: 'r', up: 1.42 * ch * live, knee: 1.75 * ch * (1 - ex) * live, sweep: 0 }; P.yawOff = 1.3 * ch * live; P.bend = -0.42 * ch * live; }
    else { P.kick = { leg: 'r', up: 1.32 * ch * live, knee: 1.7 * ch * (1 - ex) * live, sweep: 0 }; P.bend = -0.2 * ch * live; }
    setIK(L_, 0.14, sh - 0.12, R * 0.6, 1, 0.5); setIK(R_, -0.16, sh - 0.22, R * 0.4, 1, 0.5);
  }
  if (P.pakT > 0) { const p = 1 - P.pakT / 0.28; setIK(L_, 0.24 - 0.4 * Math.min(p * 2.2, 1), sh, R * 0.85, 1, 0.9); P.twist = -0.2 * Math.sin(p * Math.PI); }
  if (P.charging) { setIK(R_, rand(-0.006, 0.006), sh - 0.08, R * 0.78, 1, 0.5); setIK(L_, 0.06, sh - 0.12, R * 0.5, 1, 0.5); P.bend = 0.05; }
  if (P.state === 'cun') { const hitK = P.cunHit ? 1 : 0; setIK(R_, 0, sh - 0.06, R * (0.8 + 0.4 * hitK), 1); setIK(L_, 0.06, sh - 0.14, R * 0.4, 1); P.bend = 0.05 + 0.22 * hitK; P.twist = 0.25 * hitK; }
  if (P.state === 'throw') {
    const e = P.throwE, t = clamp(P.throwT / P.throwDur, 0, 1);
    wl(P, _v1.set(e.g.position.x, e.g.position.y + e.rig.position.y, e.g.position.z), _v2);
    setIK(L_, _v2.x + 0.12, _v2.y, _v2.z, 1); setIK(R_, _v2.x - 0.12, _v2.y, _v2.z, 1);
    P.bend = t < 0.3 ? -0.15 : 0.45 * Math.sin((t - 0.3) / 0.7 * Math.PI * 0.9);
  } else if (holding) {
    if (spraying) { setIK(R_, -0.1, sh - 0.3, 0.42, 1, 0.5); setIK(L_, 0.06, sh - 0.3, 0.4, 1, 0.5); }
    else { setIK(R_, -0.2, sh - 0.52, 0.2, 1, 0.5); L_.tw = 0; }
  }
  animate(P, dt);
  if (holding) { wpos(P.b.rHand, _v1); ext.position.set(_v1.x + Math.sin(P.face) * 0.06, _v1.y - 0.34, _v1.z + Math.cos(P.face) * 0.06); ext.rotation.y = P.face; }
}

/* —— 敌人 AI —— */
function updateEnemy(e, dt) {
  if (!e.visible) return;
  const ep = e.g.position; e.t += dt;
  if (e.flash > 0) { e.flash -= dt; const v = e.flash > 0 ? 0.16 : 0; for (const m of e.mats) m.emissive.setScalar(v); }
  e.hitT -= dt; e.blockCd -= dt; e.twist *= Math.exp(-10 * dt);
  if (e.state !== 'kneel') e.kneel *= Math.exp(-9 * dt);
  const d = dist(P, e), toP = faceTo(e, P), sh = e.sh, R = e.reach;
  let move = 0;
  e.ikL.tw = 0; e.ikR.tw = 0;
  const walkTo = (ang, sp) => { moveBody(ep, Math.sin(ang) * sp * dt, Math.cos(ang) * sp * dt, 0.3); move = sp / 1.5; };
  const slide = () => { moveBody(ep, e.knock.x * dt, e.knock.z * dt, 0.3); e.knock.multiplyScalar(Math.exp(-8 * dt)); };
  switch (e.state) {
    case 'idle': {
      if (e.lookAtP) e.face = lerpAngle(e.face, toP, 1 - Math.exp(-5 * dt));
      e.lean *= Math.exp(-5 * dt); e.bend *= Math.exp(-3 * dt);
      if (e.gesture === 'scold' && e.sayT > 0) setIK(e.ikR, -0.12, sh + 0.02 + Math.sin(e.t * 13) * 0.05, R * 0.85, 1, 0.3);
      if (e.gesture === 'phone') { setIK(e.ikL, 0.16, sh + 0.12 + Math.sin(e.t * 2) * 0.02, R * 0.72, 1, 0.3); if (e.sayT > 0) setIK(e.ikR, -0.2, sh - 0.1 + Math.sin(e.t * 9) * 0.05, R * 0.6, 1, 0.3); else setIK(e.ikR, -0.06, sh + 0.14, 0.2, 1, 0.2); }
      if (e.gesture === 'tug') { const o = Math.sin(e.t * 7) * 0.08; setIK(e.ikL, 0.14, sh - 0.42, R * 0.8 + o, 1, 0.4); setIK(e.ikR, -0.14, sh - 0.42, R * 0.8 + o, 1, 0.4); e.bend = 0.3 + o; }
      break;
    }
    case 'fight': {
      e.face = lerpAngle(e.face, toP, 1 - Math.exp(-7 * dt)); e.lean *= Math.exp(-4.5 * dt); e.bend *= Math.exp(-4 * dt);
      if (e.hitT <= 0) { if (d > 1.12) walkTo(toP, e.speed); else if (d < 0.75) walkTo(toP + Math.PI, 0.8); }
      slide();
      setIK(e.ikL, 0.16, sh - 0.2, R * 0.55, 0.8, 0.2); setIK(e.ikR, -0.16, sh - 0.25, R * 0.45, 0.8, 0.2);
      if (e.hitT > 0) { setIK(e.ikL, 0.4, sh - 0.1, 0.1, 0.7, 0.4); setIK(e.ikR, -0.4, sh - 0.15, 0.1, 0.7, 0.4); }
      if (e.hitT <= 0 && d < 2.2) e.atkCd -= dt;
      if (e.atkCd <= 0 && d < 1.9) { e.atkCd = 0.4; tryWindup(e); }
      break;
    }
    case 'windup': {
      e.face = lerpAngle(e.face, toP, 1 - Math.exp(-8 * dt)); e.lean *= Math.exp(-4 * dt); e.wt -= dt;
      if (d > 1.25) walkTo(toP, 1.4); slide();
      if (e.atk === 'push') { setIK(e.ikL, 0.2, sh - 0.12, 0.12, 1, 0.3); setIK(e.ikR, -0.2, sh - 0.12, 0.12, 1, 0.3); e.bend = -0.12; }
      else { setIK(e.ikR, -0.42, sh + 0.32, -0.12, 1, 0.3); setIK(e.ikL, 0.15, sh - 0.2, R * 0.5, 0.8, 0.3); e.twist = -0.3; }
      if (e.wt <= 0) { e.state = 'strike'; e.t = 0; sfx.whoosh(); }
      break;
    }
    case 'strike': {
      slide();
      if (e.atk === 'push') { setIK(e.ikL, 0.14, sh - 0.1, R * 1.05, 1, 0.7); setIK(e.ikR, -0.14, sh - 0.1, R * 1.05, 1, 0.7); e.bend = 0.2; }
      else { setIK(e.ikR, 0.02, sh - 0.02, R * 1.05, 1, 0.7); e.twist = 0.35; e.bend = 0.15; }
      if (e.t < 0.12 && d > 0.9) walkTo(toP, 3.5);
      if (e.t >= 0.12 && !e.struck) { e.struck = true; if (d < 1.9 && (P.state === 'free')) hurtPlayer(e); }
      if (e.t > 0.34) { e.state = 'fight'; e.atkCd = rand(2.0, 3.4); if (attacker === e) attacker = null; }
      break;
    }
    case 'block': {                                                 // 举手架住：拳脚打上来冒火花、把人弹开；1.6 s 没被拍开就反击
      e.face = lerpAngle(e.face, toP, 1 - Math.exp(-9 * dt)); slide(); e.lean *= Math.exp(-6 * dt); e.bend = 0.08;
      setIK(e.ikL, 0.1, sh + 0.14, R * 0.5, 1, 0.5); setIK(e.ikR, -0.1, sh + 0.04, R * 0.42, 1, 0.5);
      if (e.t > 1.6) { e.state = 'fight'; e.atkCd = 0.2; }
      break;
    }
    case 'kneel': {                                                 // 被低扫踢中腿：单膝跪地
      slide(); e.kneel = lerp(e.kneel, 1, 1 - Math.exp(-14 * dt)); e.bend = lerp(e.bend, 0.3, 1 - Math.exp(-8 * dt)); e.lean *= Math.exp(-8 * dt);
      if (e.t > 1.15) { e.state = 'fight'; e.atkCd = rand(0.8, 1.5); }
      break;
    }
    case 'stagger': {                                               // 被拍手格开：门户大开
      slide(); e.lean = lerp(e.lean, 0.4, 1 - Math.exp(-6 * dt));
      setIK(e.ikR, -0.6, sh - 0.2, 0.05, 1, 0.3); setIK(e.ikL, 0.5, sh - 0.3, 0.0, 1, 0.3);
      if (e.t > 1.6) { e.state = 'fight'; e.atkCd = rand(1.8, 2.8); }
      break;
    }
    case 'stun': {                                                  // 被干粉呛到
      slide(); e.bend = 0.4 + Math.sin(e.t * 16) * 0.08; e.lean *= Math.exp(-4 * dt);
      setIK(e.ikR, -0.03, sh + 0.12, 0.2, 1, 0.3); setIK(e.ikL, 0.3, sh - 0.3, 0.3, 0.6, 0.3);
      e.U.uWhite.value = Math.max(0.3, e.U.uWhite.value - dt * 0.12);
      if (Math.random() < dt * 6) puff(0xf4f6f6, ep.x, sh + 0.1, ep.z, rand(-0.3, 0.3), 0.5, rand(-0.3, 0.3), 0.8, 0.1, 0.5, 0.35);
      if (e.t > 2.4) { e.state = 'fight'; e.atkCd = 1.2; say(e, '咳咳……你敢喷我？！', 2.2); }
      break;
    }
    case 'fly': {                                                   // 被寸劲打飞
      if (e.flyTo) {
        const k = Math.min(e.t / 0.5, 1); ep.lerpVectors(e.from, e.flyTo, k); ep.y = lerp(0, e.flyTo.y - 0.2, k) + Math.sin(k * Math.PI) * 0.55;
        e.rig.rotation.x = -1.57 * ease(k); e.rig.position.y = lerp(e.PIV, 0.25, k); e.face = lerpAngle(e.face, -Math.PI / 2, k);
        if (k >= 1) { e.state = 'rest'; e.t = 0; ep.y = e.flyTo.y - 0.2; addShake(0.6); sfx.slam(); sfx.clatter(); dustBurst(ep.x, 0.5, ep.z, 12, 2.5); }
      } else {
        const sp = e.flyV.length(), hit = moveBody(ep, e.flyV.x * dt, e.flyV.z * dt, 0.32); e.flyD += sp * dt;
        e.flyV.multiplyScalar(Math.exp(-3.2 * dt));
        const k = clamp(e.flyD / 3.4, 0, 1); ep.y = Math.sin(k * Math.PI) * 0.3; e.rig.rotation.x = -1.2 * k; e.rig.position.y = lerp(e.PIV, 0.45, k);
        if (hit || e.flyD >= 3.5 || sp < 1.2) {
          ep.y = 0; e.t = 0; addShake(hit ? 0.6 : 0.35); sfx.slam(); dustBurst(ep.x, hit ? 0.9 : 0.05, ep.z, hit ? 14 : 8, 2.5);
          if (e.hp <= 0) { e.ko = true; e.state = 'down'; if (markTarget === e.g) setMark(null); } else e.state = 'slump';
        }
      }
      break;
    }
    case 'slump': {                                                 // 躺地 → 爬起来
      e.rig.rotation.x = lerp(e.rig.rotation.x, -Math.PI / 2, 1 - Math.exp(-12 * dt)); e.rig.position.y = lerp(e.rig.position.y, 0.2, 1 - Math.exp(-12 * dt));
      if (e.t > 1.0) { e.state = 'getup'; e.t = 0; }
      break;
    }
    case 'getup': {
      const k = Math.min(e.t / 0.6, 1); e.rig.rotation.x = -Math.PI / 2 * (1 - ease(k)); e.rig.position.y = lerp(0.2, e.PIV, ease(k)); e.lean = 0; e.face = lerpAngle(e.face, toP, 0.1);
      if (k >= 1) { e.rig.rotation.x = 0; e.state = 'fight'; e.atkCd = rand(1, 2); e.swept = false; }
      break;
    }
    case 'ko': {                                                    // 软倒：膝弯 → 侧倒
      slide(); const a = clamp(e.t / 0.4, 0, 1), b = clamp((e.t - 0.3) / 0.5, 0, 1);
      e.knee = a * (1 - b * 0.6); e.bend = 0.25 * a; e.lean *= Math.exp(-6 * dt);
      e.rig.rotation.z = e.koSide * ease(b) * Math.PI / 2; e.rig.position.y = lerp(e.PIV - a * 0.3, 0.2, ease(b));
      setIK(e.ikL, 0.3, sh - 0.6, 0.1, 0.5, 0.2); setIK(e.ikR, -0.3, sh - 0.6, 0.1, 0.5, 0.2);
      if (e.t > 0.8) { e.state = 'down'; e.t = 0; sfx.thump(); addShake(0.15); dustBurst(ep.x, 0.05, ep.z, 6, 1.6); }
      break;
    }
    case 'down': if (e.t > 2.2) { e.state = 'fade'; e.t = 0; for (const m of e.mats) m.transparent = true; } break;
    case 'fade': { const o = Math.max(1 - e.t / 0.8, 0); for (const m of e.mats) m.opacity = o; if (e.faceParts) for (const f of e.faceParts) f.visible = o > 0.5; if (o <= 0) { e.state = 'gone'; e.visible = false; e.g.visible = false; } break; }
  }
  if (e.state === 'held' || e.state === 'bed' || e.state === 'rest' || e.state === 'down' || e.state === 'slump') { e.lean = 0; e.bend = 0; e.knee *= 0.9; }
  e.moveAmt += (clamp(move, 0, 1.6) - e.moveAmt) * (1 - Math.exp(-10 * dt));
  if (e.state !== 'gone') animate(e, e.state === 'down' || e.state === 'bed' || e.state === 'rest' ? 0 : dt);
}

/* ============ 演员表 ============ */
const SEAT_Y = 0.47;
function setShadow(c, on) { for (const m of c.meshes) m.castShadow = on; }
function makeEnemy(o) {
  const e = makeChar('x', { ...o, angry: true, tag: true });
  Object.assign(e, { hp: o.hp, maxHp: o.hp, active: false, ko: false, atkCd: 1.6, poise: 10, hitT: 0, blockCd: 0, swept: false, speed: o.speed || 1.7, atk: o.atk || 'swing', finisher: o.finisher || null, sprayT: 0 });
  enemies.push(e); return e;
}
function engage(e, line) { e.active = true; e.state = 'fight'; e.gesture = null; e.lookAtP = true; setShadow(e, true); if (line) say(e, line, 2.2); setMark(e.g, e.headH + 0.55); }
function buildCast() {
  P = makeChar('m', { shirt: 0xf2a3bb, pants: 0xf2a3bb, shoe: 0xf4f4f4, skin: 0xedc3a6, shadow: true });
  P.g.position.set(-4.4, 0, 3.0); P.face = -Math.PI / 2;
  Object.assign(P, { hp: 100, combo: 0, comboT: 0, counterT: 0, parries: 0, held: false, heldT: 0, charging: false, queue: 0, punchT: 0, hitDone: true, hand: 0,
    pakT: 0, pakCd: 0, fightT: 0, hurtT: 0, stun: 0, state: 'free', tgt: null,
    punchKind: 'punch', punchDur: PD, kickT: 0, kickDur: 0.36, kickType: 'front', lastKick: '', kickChainT: 0, kickQ: false, kickHit: true, shift0: new V3(), shift1: new V3() });

  e1 = makeEnemy({ name: '把医院当酒店的家属', hp: 30, finisher: 'cun', wide: 1.16, height: 1.71, shirt: 0xa8a294, pants: 0x3a3d44, hair: 0x1a1612, bald: true, atk: 'swing', plaid: true });
  e1.g.position.set(-8, 0, 2.55); e1.face = 0; e1.cunTarget = CHAIR_HIT; e1.gesture = 'scold';
  m1 = makeEnemy({ name: '跟班亲戚', hp: 22, height: 1.74, shirt: 0x4d5f55, pants: 0x2b2f38, atk: 'push' });
  m1.g.position.set(-9.15, 0, 2.2); m1.face = 0.3; m1.noAttack = true; m1.noBlock = true;
  m2 = makeEnemy({ name: '跟班亲戚', hp: 22, height: 1.68, shirt: 0x7b4f43, pants: 0x4a4f58, hair: 0x2a221c, atk: 'push', plaid: true });
  m2.g.position.set(-6.9, 0, 2.15); m2.face = -0.3; m2.needParry = true; m2.firstWind = 1.3; m2.atk = 'push';
  e2 = makeEnemy({ name: '禁烟牌下直播的家属', hp: 26, height: 1.76, shirt: 0x39466a, pants: 0x23262c, sleeve: 0.46, plaid: true });
  e2.g.position.set(8.0, 0, -1.05); e2.face = 0.5; e2.gesture = 'phone';
  e3 = makeEnemy({ name: '凌晨按铃二十次的大哥', hp: 36, finisher: 'throw', wide: 1.1, height: 1.82, stripe: true, shirt: 0x4f7fb5, pants: 0x4f7fb5, shoe: 0x6b4a33, atk: 'push', speed: 1.5 });
  e3.g.position.set(17.15, 0, 7.5); e3.face = 1.0; e3.gesture = 'tug';
  scene.updateMatrixWorld(true);
  for (const e of enemies) animate(e, 0);
  // 手机 + 香烟
  animate(e2, 0.5); e2.g.updateMatrixWorld(true);
  { const h = wpos(e2.b.lHand); phone = part(e2, e2.b.lHand, new THREE.BoxGeometry(0.075, 0.15, 0.012), M.black, h.x, h.y + 0.06, h.z + 0.04);
    const r = wpos(e2.b.rHand); cig = part(e2, e2.b.rHand, new THREE.CylinderGeometry(0.005, 0.005, 0.08, 6), M.paper, r.x, r.y + 0.02, r.z + 0.06, 1.2); }

  grandpa = makeChar('x', { name: '靠窗的大爷', stripe: true, shirt: 0x4f7fb5, pants: 0x4f7fb5, hair: 0xb9b9b9, height: 1.66 });
  grandpa.face = -Math.PI / 2; grandpa.g.position.set(BED.x + 0.1, 0.5, BED.z[2]); grandpa.rig.rotation.x = -Math.PI / 2; grandpa.rig.position.y = 0.2; animate(grandpa, 0); grandpa.static = true;

  senior = makeChar('m', { name: '师姐', shirt: 0x9fc6e8, pants: 0x9fc6e8, shoe: 0xf4f4f4, skin: 0xedc3a6 });
  senior.g.position.set(-6.9, 0, 4.25); senior.face = Math.PI; senior.g.visible = false; senior.visible = false;

  // 背景：候诊区坐着的人、走廊散步的病号
  const sitters = [[-12.44, -3.12, 0, { stripe: true, shirt: 0x4f7fb5, pants: 0x4f7fb5, hair: 0x8e8e8e }], [-11.32, -3.12, 0, { shirt: 0x6a7480, pants: 0x30343c }],
    [-4.6, -3.12, 0, { shirt: 0x8a6f5a, pants: 0x3b3f47, bald: true }], [9.88, 1.64, Math.PI, { stripe: true, shirt: 0x4f7fb5, pants: 0x4f7fb5 }], [21.3, -1.64, 0, { shirt: 0x556b4f, pants: 0x2b2f38, hair: 0x777777 }]];
  for (const [x, z, f, o] of sitters) { const c = makeChar('x', { ...o, height: rand(1.62, 1.75) }); c.g.position.set(x, 0, z); c.face = f; sitPose(c, SEAT_Y); }
  for (const [x, z, dir] of [[18, 0.9, 1], [22.5, -0.8, -1]]) {
    const c = makeChar('x', { stripe: true, shirt: 0x4f7fb5, pants: 0x4f7fb5, height: 1.68, hair: dir > 0 ? 0x999999 : 0x17130f });
    c.g.position.set(x, 0, z); c.dir = dir; c.face = dir * Math.PI / 2; c.moveAmt = 0.75; walkers.push(c);
  }
  // 灭火器
  ext = new THREE.Group();
  const add = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; ext.add(m); return m; };
  add(new THREE.CylinderGeometry(0.075, 0.075, 0.42, 14), M.red, 0, 0.21, 0); add(new THREE.SphereGeometry(0.075, 12, 8), M.red, 0, 0.42, 0);
  add(new THREE.CylinderGeometry(0.025, 0.03, 0.08, 8), M.metal, 0, 0.52, 0); add(new THREE.BoxGeometry(0.03, 0.025, 0.14), M.black, 0, 0.57, 0.04);
  add(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6), M.black, 0.05, 0.42, 0.08, 0.5); add(new THREE.BoxGeometry(0.1, 0.12, 0.005), M.paper, 0, 0.24, 0.074);
  ext.position.copy(EXT_POS); scene.add(ext);
}

/* ============ 木人桩（护士站旁空地） ============ */
const DUMMY = { x: -3.0, z: 4.35, face: -Math.PI * 0.75 };       // 桩手朝西南：正对开场站位
let dummy = null;
const dummyD = () => Math.hypot(P.g.position.x - DUMMY.x, P.g.position.z - DUMMY.z);
const dummyAng = () => Math.atan2(DUMMY.x - P.g.position.x, DUMMY.z - P.g.position.z);
function buildDummy() {
  const g = new THREE.Group(), body = new THREE.Group(); g.position.set(DUMMY.x, 0, DUMMY.z); g.rotation.y = DUMMY.face; g.add(body); scene.add(g);
  // v3.1 木纹：竖向年轮纹 + 几处木节（程序化，绕桩身一圈无缝）
  const grain = canvasTex(256, 512, (x, w, h) => {
    x.fillStyle = '#9a6238'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x0 = Math.random() * w, a = rand(2, 7), f = rand(0.006, 0.02), ph = rand(0, 6), dk = Math.random() < 0.7;
      x.strokeStyle = dk ? `rgba(58,30,12,${rand(0.08, 0.3)})` : `rgba(214,160,104,${rand(0.06, 0.2)})`; x.lineWidth = rand(0.6, 2.4);
      for (const off of [-w, 0, w]) { x.beginPath(); for (let y = 0; y <= h; y += 8) { const px = x0 + off + Math.sin(y * f + ph) * a; y ? x.lineTo(px, y) : x.moveTo(px, y); } x.stroke(); }
    }
    for (const [kx, ky] of [[60, 130], [190, 330], [110, 440]]) for (let r = 13; r > 1; r -= 2.5) { x.strokeStyle = `rgba(48,24,10,${0.5 - r * 0.028})`; x.lineWidth = 1.3; x.beginPath(); x.ellipse(kx, ky, r * 0.55, r, 0, 0, 7); x.stroke(); }
  });
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  const rings = canvasTex(128, 128, (x, w, h) => {                                                       // 桩顶端面：年轮
    x.fillStyle = '#a56c40'; x.fillRect(0, 0, w, h);
    for (let r = 4; r < 64; r += rand(3, 6)) { x.strokeStyle = `rgba(60,32,14,${rand(0.25, 0.55)})`; x.lineWidth = rand(0.8, 2); x.beginPath(); x.ellipse(60, 66, r, r * 0.94, 0.3, 0, 7); x.stroke(); }
    x.strokeStyle = 'rgba(40,20,8,.6)'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(60, 66); x.lineTo(104, 40); x.stroke();
  });
  const wood = new THREE.MeshStandardMaterial({ color: 0xf2e2d0, roughness: 0.5, map: grain }), dark = std(0x3a2314, 0.6);
  const endMat = new THREE.MeshStandardMaterial({ color: 0xe8d6c2, roughness: 0.6, map: rings }), hole = std(0x1c0f07, 0.9);
  const add = (par, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; par.add(m); return m; };
  add(g, new THREE.BoxGeometry(0.86, 0.07, 0.62), dark, 0, 0.035, -0.04);                               // 底座
  for (const sx of [-0.36, 0.36]) add(g, new THREE.BoxGeometry(0.075, 1.5, 0.075), dark, sx, 0.8, -0.2);   // 后架两根立柱 + 两道横梁
  for (const y of [0.5, 1.34]) add(g, new THREE.BoxGeometry(0.8, 0.06, 0.045), dark, 0, y, -0.17);
  add(body, new THREE.CylinderGeometry(0.105, 0.105, 1.44, 20), wood, 0, 0.88, 0);                       // 桩身
  add(body, new THREE.CylinderGeometry(0.109, 0.109, 0.035, 20), dark, 0, 1.6, 0);
  add(body, new THREE.CylinderGeometry(0.09, 0.105, 0.03, 20), wood, 0, 1.632, 0);                       // 桩顶倒角 + 年轮端面
  { const cap = add(body, new THREE.CircleGeometry(0.09, 20), endMat, 0, 1.648, 0); cap.rotation.x = -Math.PI / 2; }
  add(body, new THREE.CylinderGeometry(0.108, 0.108, 0.03, 20), dark, 0, 0.175, 0);
  // 榫眼：方孔框（正面进、背面出），榫头从背面穿出，再打一根木销
  const mortise = (x, y, sz = 0.07) => {
    add(body, new THREE.BoxGeometry(sz, sz, 0.03), hole, x, y, Math.sqrt(0.105 * 0.105 - x * x) - 0.011);
    add(body, new THREE.BoxGeometry(sz * 0.86, sz * 0.86, 0.03), hole, -x, y, -Math.sqrt(0.105 * 0.105 - x * x) + 0.011);
    add(body, new THREE.BoxGeometry(sz * 0.62, sz * 0.62, 0.07), wood, -x, y, -0.125);
    const pin = add(body, new THREE.CylinderGeometry(0.007, 0.009, sz * 1.25, 6), dark, -x, y, -0.14); pin.rotation.z = 0.12;
  };
  mortise(0.045, 1.33); mortise(-0.045, 1.27); mortise(0, 0.98); mortise(0, 0.6, 0.085);
  for (const y of [0.5, 1.34]) for (const sx of [-0.36, 0.36]) {                                         // 后架：横梁穿过立柱的榫头 + 销
    add(g, new THREE.BoxGeometry(0.05, 0.045, 0.03), wood, sx + Math.sign(sx) * 0.05, y, -0.17);
    add(g, new THREE.BoxGeometry(0.012, 0.075, 0.012), dark, sx + Math.sign(sx) * 0.058, y, -0.17);
  }
  body.position.y = 0.0;
  function arm(y, x, yaw, len) {                                                                        // 桩手：根粗梢细，带弹簧晃动
    const pv = new THREE.Group(); pv.position.set(x, y, 0.07); pv.rotation.y = yaw; body.add(pv);
    const geo = new THREE.CylinderGeometry(0.02, 0.033, len, 10); geo.rotateX(Math.PI / 2); geo.translate(0, 0, len / 2); add(pv, geo, wood, 0, 0, 0);
    add(pv, new THREE.BoxGeometry(0.05, 0.05, 0.09), wood, 0, 0, 0.055);                                  // 桩手根部的方榫
    return { pv, yaw0: yaw, a: 0, v: 0, yo: 0, yt: 0 };
  }
  const arms = [arm(1.33, 0.045, 0.3, 0.48), arm(1.27, -0.045, -0.3, 0.48), arm(0.98, 0, 0, 0.42)];     // 上两手 + 中一手
  const leg = new THREE.Group(); leg.position.set(0, 0.6, 0.07); leg.rotation.x = 0.32; body.add(leg);   // 下一条曲腿
  { const g1 = new THREE.CylinderGeometry(0.036, 0.04, 0.36, 10); g1.rotateX(Math.PI / 2); g1.translate(0, 0, 0.18); add(leg, g1, wood, 0, 0, 0);
    const knee = new THREE.Group(); knee.position.set(0, 0, 0.35); knee.rotation.x = 0.95; leg.add(knee); add(knee, new THREE.SphereGeometry(0.04, 10, 8), wood, 0, 0, 0);
    const g2 = new THREE.CylinderGeometry(0.03, 0.036, 0.4, 10); g2.rotateX(Math.PI / 2); g2.translate(0, 0, 0.2); add(knee, g2, wood, 0, 0, 0); }
  COL.push([DUMMY.x - 0.2, DUMMY.z - 0.2, DUMMY.x + 0.2, DUMMY.z + 0.2]);
  dummy = { g, body, arms, leg, wob: 0, wobV: 0, punches: 0, kicks: 0, paks: 0, sw: null, teach: false, swCd: 3, tag: makeTag('🪵 木人桩') };
}
// 拳/脚打到木人桩：桩手乱晃 + 「笃笃」
function hitDummy(kind) {
  const d = dummyD(), isKick = kind === 'front' || kind === 'side' || kind === 'low';
  if (d > (isKick ? 1.8 : 1.45)) return false;
  const pp = P.g.position, dx = DUMMY.x - pp.x, dz = DUMMY.z - pp.z;
  if ((dx * Math.sin(P.face) + dz * Math.cos(P.face)) / (d || 1) < 0.3) return false;
  const nx = dx / d, nz = dz / d, y = kind === 'low' ? 0.42 : isKick ? 0.95 : kind === 'biu' ? 1.45 : P.sh - 0.05 + rand(-0.06, 0.06);
  for (const a of dummy.arms) a.v += rand(5, 10) * (Math.random() < 0.5 ? -1 : 1) * (isKick ? 1.5 : 1);
  dummy.wobV += isKick ? (kind === 'side' ? 4.5 : 3) : 1.1;
  if (isKick) { dummy.kicks++; sfx.wood(0); sfx.kick(); addShake(0.08); hitstop = 0.05; floatText(dummy.g.position, 1.7, KICK_NAME[kind], 'small'); }
  else { dummy.punches++; sfx.wood(dummy.punches); addShake(0.03); hitstop = kind === 'punch' ? 0.02 : 0.05; if (kind !== 'punch') floatText(dummy.g.position, 1.7, kind === 'biu' ? '标指' : '肘击', 'small'); }
  hitFx(DUMMY.x - nx * 0.3, y, DUMMY.z - nz * 0.3);
  P.combo++; P.comboT = 1.6; showCombo();
  return true;
}
// 桩手转过来 → 按【拍手】拍开
function pakDummy() {
  if (!dummy.sw || dummy.sw.t > 1.5 || dummyD() > 2.5) return false;
  dummy.sw = null; dummy.paks++; dummy.swCd = rand(3.5, 6); dummy.arms[0].yt = 0.25; dummy.arms[0].v += 14; dummy.wobV += 1.5;
  P.face = dummyAng(); sfx.clap(); sfx.wood(1); addShake(0.08); slow(0.3, 0.2);
  hitFx(lerp(P.g.position.x, DUMMY.x, 0.6), P.sh, lerp(P.g.position.z, DUMMY.z, 0.6)); floatText(dummy.g.position, 1.75, '拍手！');
  return true;
}
function updateDummy(dt) {
  const D = dummy, near = dummyD() < 2.3;
  D.wobV += (-D.wob * 260 - D.wobV * 7) * dt; D.wob += D.wobV * dt; D.body.rotation.x = -D.wob * 0.03;   // 桩身在架子上前后弹
  D.swCd -= dt;
  if (!D.sw && near && D.swCd <= 0 && (D.teach || (P.fightT > 0 && !nearestEnemy(4)))) { D.sw = { t: 0 }; sfx.warn(); }
  if (D.sw) { D.sw.t += dt; D.arms[0].yt = -0.85; if (D.sw.t > 1.8 || !near) { D.sw = null; D.swCd = D.teach ? 1.4 : rand(3.5, 6); } }
  for (const a of D.arms) {
    if (!D.sw || a !== D.arms[0]) a.yt *= Math.exp(-5 * dt);
    a.yo += (a.yt - a.yo) * (1 - Math.exp(-11 * dt));
    a.v += (-a.a * 420 - a.v * 8) * dt; a.a += a.v * dt;
    a.pv.rotation.x = a.a * 0.035; a.pv.rotation.y = a.yaw0 + a.yo + a.a * 0.02;
  }
  D.leg.rotation.x = 0.32 + D.wob * 0.02;
}

// 目标指示
const marker = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 4), new THREE.MeshBasicMaterial({ color: 0xffd23a, toneMapped: false }));
marker.rotation.x = Math.PI; marker.visible = false; scene.add(marker);
let markTarget = null, markH = 2.3;
function setMark(obj, h = 2.3) { markTarget = obj; markH = h; }

/* ============ 相机：越肩第三人称 + 射线防穿墙 ============ */
const camHead = new V3(), cine = { pos: new V3(), look: new V3(), t: 0 }, ray = new THREE.Raycaster(), _o = new V3(), _n = new V3(), _lk = new V3();
let camLen = 3;
function updateCamera(rdt) {
  const pp = P.g.position;
  if (forceYaw !== null) yaw = lerpAngle(yaw, forceYaw, 1 - Math.exp(-3 * rdt));
  else if (P.tgt && time - lastLook > 1.2 && lookId === null && started) yaw = lerpAngle(yaw, faceTo(P, P.tgt), 1 - Math.exp(-1.6 * rdt));
  const k = 1 - Math.exp(-12 * rdt);
  camHead.x += (pp.x - camHead.x) * k; camHead.z += (pp.z - camHead.z) * k; camHead.y = 1.42;
  camZoom *= Math.exp(-2.4 * rdt); shake *= Math.exp(-9 * rdt);
  if (orbT > 0) { const st = Math.min(orbT, rdt); orbT -= rdt; yaw += Math.PI / 6 * st / orbDur; lastLook = time - 0.6; }      // 寸劲 / 过肩摔：环绕 30°
  comboZ += ((P.comboT > 0 && P.combo >= 2 ? Math.min(P.combo, 12) / 12 * 0.4 : 0) - comboZ) * (1 - Math.exp(-4 * rdt));   // 连击越高镜头越近
  const zoom = Math.max(camZoom, comboZ);
  const sx = (Math.random() - 0.5) * shake, sy = (Math.random() - 0.5) * shake;
  camera.fov = 58 - zoom * 12; camera.updateProjectionMatrix();
  if (cine.t > 0) {
    cine.t -= rdt;
    _n.subVectors(cine.pos, cine.look); const len = _n.length(); _n.divideScalar(len);
    ray.set(cine.look, _n); ray.far = len + 0.3; const hit = ray.intersectObjects(camBlock, false);
    const L = hit.length ? Math.max(0.5, hit[0].distance - 0.3) : len;
    camera.position.copy(cine.look).addScaledVector(_n, L); camera.position.x += sx; camera.position.y += sy;
    camera.lookAt(cine.look); return;
  }
  const full = 3.0 - zoom * 1.3, fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx, cp = Math.cos(pitch), sp = Math.sin(pitch);
  _o.set(rx * 0.42 - fx * cp * full, sp * full + 0.14, rz * 0.42 - fz * cp * full);
  const len = _o.length(); _n.copy(_o).divideScalar(len);
  ray.set(camHead, _n); ray.far = len + 0.35;
  const hits = ray.intersectObjects(camBlock, false);
  let L = hits.length ? Math.max(0.3, hits[0].distance - 0.3) : len;      // 被墙/吊顶挡住就拉近
  if (camHead.y + _n.y * L > WH - 0.2) L = (WH - 0.2 - camHead.y) / _n.y;
  camLen = L < camLen ? L : camLen + (L - camLen) * (1 - Math.exp(-5 * rdt));
  camera.position.copy(camHead).addScaledVector(_n, camLen); camera.position.x += rx * sx; camera.position.z += rz * sx; camera.position.y += sy;
  _lk.set(camHead.x + rx * 0.42 + fx * cp * 4, camHead.y + 0.14 - sp * 2.2, camHead.z + rz * 0.42 + fz * cp * 4);
  camera.lookAt(_lk);
  P.g.visible = camLen > 0.55;
  sun.position.set(camHead.x + 0.5, 6.5, camHead.z + 0.3); sun.target.position.set(camHead.x, 0, camHead.z);
}

/* ============ HUD ============ */
const miniCtx = $('mini').getContext('2d'), hpFill = $('hpfill');
function drawMini() {
  const x = miniCtx, S = 9, pp = P.g.position, cy_ = Math.cos(yaw), sy_ = Math.sin(yaw);
  const tr = (wx, wz) => { const dx = wx - pp.x, dz = wz - pp.z; return [104 + (-dx * cy_ + dz * sy_) * S, 104 - (dx * sy_ + dz * cy_) * S]; };
  x.clearRect(0, 0, 208, 208); x.save(); x.beginPath(); x.arc(104, 104, 102, 0, 7); x.clip();
  x.fillStyle = 'rgba(210,214,218,.82)';
  for (const r of ROOMS) { x.beginPath(); [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]].forEach((p, i) => { const q = tr(p[0], p[1]); i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); }); x.fill(); }
  if (markTarget) { let [mx, my] = tr(markTarget.position.x, markTarget.position.z); const dx = mx - 104, dy = my - 104, d = Math.hypot(dx, dy); if (d > 94) { mx = 104 + dx / d * 94; my = 104 + dy / d * 94; }
    x.fillStyle = '#ffc928'; x.beginPath(); x.arc(mx, my, 7, 0, 7); x.fill(); x.strokeStyle = '#000'; x.lineWidth = 2; x.stroke(); }
  for (const e of enemies) if (hittable(e)) { const [ex, ey] = tr(e.g.position.x, e.g.position.z); x.fillStyle = '#e5483f'; x.beginPath(); x.arc(ex, ey, 5, 0, 7); x.fill(); }
  x.translate(104, 104); x.rotate(yaw - P.face); x.fillStyle = '#fff'; x.strokeStyle = '#222'; x.lineWidth = 2;
  x.beginPath(); x.moveTo(0, -11); x.lineTo(8, 8); x.lineTo(0, 4); x.lineTo(-8, 8); x.closePath(); x.fill(); x.stroke();
  x.restore();
}
function updateHUD() {
  for (const c of chars) {
    const t = c.tag; if (!t) continue;
    let show = false;
    if (c.visible && started && (c.name || c.sayT > 0)) {
      wpos(c.b.head, _v1); _v1.y += 0.34 * c.s;
      if (_v1.distanceTo(camera.position) < 13) {
        const s = toScreen(_v1);
        if (s.ok && s.x > -60 && s.x < W + 60) { show = true; t.el.style.transform = `translate(${clamp(s.x, 70, W - 70)}px,${Math.max(s.y, 78)}px) translate(-50%,-100%)`; }
      }
    }
    if (show !== t.shown) { t.shown = show; t.el.style.display = show ? 'flex' : 'none'; }
    if (!show) continue;
    const hp = c.maxHp && c.active && !c.ko;
    t.hp.style.display = hp ? 'block' : 'none'; if (hp) t.fill.style.width = clamp(c.hp / c.maxHp * 100, 0, 100) + '%';
    t.ex.style.display = c.state === 'windup' ? 'block' : 'none';
    t.name.style.display = c.ko && c.state !== 'bed' && c.state !== 'rest' ? 'none' : '';
    if (c.sayT <= 0 && t.say.textContent) t.say.textContent = '';
  }
  if (P.sayT <= 0 && subEl.innerHTML) subEl.innerHTML = '';
  warnEl.style.display = (attacker && attacker.state === 'windup') || (dummy.sw && dummy.sw.t < 1.5 && dummyD() < 2.6) || enemies.some(e => e.state === 'block' && e.active && dist(P, e) < 2.4) ? 'block' : 'none';
  { // 木人桩名牌 + 【练功】提示
    const t = dummy.tag, near = dummyD() < 2.3 && !nearestEnemy(3.2); let show = false;
    if (started && camera.position.distanceTo(dummy.g.position) < 11) { const s = toScreen(_v1.set(DUMMY.x, 1.86, DUMMY.z)); if (s.ok && s.x > -60 && s.x < W + 60) { show = true; t.el.style.transform = `translate(${clamp(s.x, 70, W - 70)}px,${Math.max(s.y, 78)}px) translate(-50%,-100%)`; } }
    if (show !== t.shown) { t.shown = show; t.el.style.display = show ? 'flex' : 'none'; }
    const txt = near ? '【练功】出拳 · 拍手 · 踢' : ''; if (t.say.textContent !== txt) t.say.textContent = txt;
  }
  const gold = P.combo >= 10;
  bPunch.classList.toggle('gold', gold); bPunch.classList.toggle('charge', P.charging && P.heldT >= 0.4); bPunchT.textContent = gold ? '寸劲' : '出拳';
  const nearExt = extAvailable && !holding && P.g.position.distanceTo(EXT_POS) < 1.8;
  bUse.classList.toggle('dim', !(nearExt || holding)); bUseT.textContent = holding ? '使用' : '拿起';
  const dNear = dummyD() < 2.3;
  bGrab.classList.toggle('dim', !nearestEnemy(1.9)); bParry.classList.toggle('dim', !nearestEnemy(3.2) && !dNear); bKick.classList.toggle('dim', !nearestEnemy(2.6) && !dNear && !enemies.some(e => grounded(e) && dist(P, e) < 1.9));
  hpFill.style.width = P.hp + '%';
  drawMini();
}

/* ============ 每帧 ============ */
function updateExtras(dt) {
  for (const c of walkers) {
    const p = c.g.position; p.x += c.dir * 0.85 * dt;
    if (p.x > 24.6) c.dir = -1; if (p.x < 16.8) c.dir = 1;
    c.face = lerpAngle(c.face, c.dir * Math.PI / 2, 1 - Math.exp(-4 * dt)); animate(c, dt);
  }
  if (senior.visible) {
    senior.t += dt;
    if (senior.stretch) { const k = Math.min(senior.t / 0.6, 1), sh = senior.sh; setIK(senior.ikL, 0.22, sh + 0.55 * k, 0.02, k); setIK(senior.ikR, -0.22, sh + 0.55 * k, 0.02, k); senior.lean = 0.14 * k; }
    if (alarmOn) { senior.ikL.tw = senior.ikR.tw = 0; senior.lean = 0; senior.face = lerpAngle(senior.face, Math.PI / 2, 0.1); }
    animate(senior, dt);
  }
  for (const c of crowd) {
    const cp = c.g.position, dx = P.g.position.x - cp.x, dz = P.g.position.z - cp.z, d = Math.hypot(dx, dz) || 1;
    if (d > c.stop) { moveBody(cp, dx / d * c.speed * dt, dz / d * c.speed * dt, 0.25); c.moveAmt = 2; } else c.moveAmt = 0;
    c.face = Math.atan2(dx, dz); setIK(c.ikR, -0.15, c.sh + 0.3 + Math.sin(time * 14 + c.stop * 9) * 0.08, 0.3, 1, 0.3); animate(c, dt);
  }
  for (const b of blinkers) b.visible = alarmOn ? (time * 6 % 1) < 0.5 : (time * 2.2 % 1) < 0.6;
  if (alarmOn) { const k = (Math.sin(time * 14) + 1) / 2; for (const l of lamps) l.material.emissiveIntensity = k * 4; hemi.color.setRGB(1, 1 - k * 0.45, 1 - k * 0.45); }
}
const waiters = [];
const until = fn => new Promise(r => waiters.push({ fn, r }));
const wait = s => { const t = time + s; return until(() => time >= t); };
function update(dt) {
  time += dt;
  updatePlayer(dt);
  for (const e of enemies) updateEnemy(e, dt);
  updateDummy(dt);
  updateExtras(dt);
  for (const c of chars) if (c.sayT > 0) c.sayT -= dt;
  for (const p of parts) {
    if (p.life <= 0) continue;
    p.life -= dt; if (p.life <= 0) { p.s.visible = false; continue; }
    p.v.y += p.g * dt; p.v.multiplyScalar(1 - Math.min(2.8 * dt, 1)); p.s.position.addScaledVector(p.v, dt);
    const k = 1 - p.life / p.max; p.s.scale.setScalar(p.s0 + (p.s1 - p.s0) * Math.sqrt(k)); p.s.material.opacity = p.a * (1 - k) * Math.min(k * 8, 1);
  }
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i]; d.t += dt; d.v.y -= 12 * dt; d.m.position.addScaledVector(d.v, dt); d.m.rotation.x += 12 * dt; d.m.rotation.z += 8 * dt;
    if (d.m.position.y < 0.02 && d.v.y < 0) { d.m.position.y = 0.012; d.m.rotation.set(Math.PI / 2, 0, 0.5); debris.splice(i, 1); sfx.clatter(); }
  }
  if (e2 && cig.visible && e2.state === 'idle' && Math.random() < dt * 4) { wpos(e2.b.rHand, _v1); puff(0xd8d8d8, _v1.x, _v1.y + 0.08, _v1.z, rand(-0.05, 0.05), 0.35, rand(-0.05, 0.05), 1.6, 0.04, 0.3, 0.3); }
  marker.visible = !!markTarget && started;
  if (markTarget) { marker.position.set(markTarget.position.x, markH + Math.sin(time * 4) * 0.06, markTarget.position.z); marker.rotation.y = time * 2.5; }
  for (let i = waiters.length - 1; i >= 0; i--) if (waiters[i].fn()) { waiters[i].r(); waiters.splice(i, 1); }
}
let last = performance.now(), turbo = 0;
function step(rdt) {
  if (frozen) return;
  if (hitstop > 0) { hitstop -= rdt; return; }
  let dt = rdt; if (slowT > 0) { slowT -= rdt; dt *= slowK; }
  update(dt);
}
function frame(now) {
  requestAnimationFrame(frame);
  const rdt = Math.min((now - last) / 1000, 0.05); last = now;
  if (turbo) for (let i = 0; i < turbo; i++) { step(1 / 30); updateCamera(1 / 30); } else { step(rdt); updateCamera(frozen ? 0 : rdt); }
  renderer.render(scene, camera);
  updateHUD();
}

/* ============ 剧情 ============ */
async function talk(c, lines, dur = 2.7) { for (const l of lines) { say(c, l, dur); await wait(dur + 0.15); } }
const SKIP_TUT = /[?&]skiptut/.test(location.search);      // 调试用：index.html?skiptut 跳过木人桩教学
async function story() {
  await until(() => started);
  // —— 热身 · 木人桩教学（连环冲拳 → 拍手 → 正撑脚），教完才进任务 1；之后随时可以回来打
  if (!SKIP_TUT) {
  setHint('👉 先去护士站打几下木人桩热热身'); setMark(dummy.g, 1.95);
  await until(() => dummyD() < 1.6);
  setMark(null);
  { const n0 = dummy.punches; setHint('① 👊 连点或按住【出拳】：连环冲拳，打满 8 拳'); await until(() => dummy.punches - n0 >= 8); }
  await wait(0.5);
  { const n0 = dummy.paks; dummy.teach = true; dummy.swCd = 0.6; setHint('② 🖐 桩手转过来（出现「拍手！」）时按【拍手】'); await until(() => dummy.paks > n0); dummy.teach = false; }
  await wait(0.6);
  { const n0 = dummy.kicks; setHint('③ 🦶 按【踢】：正撑脚；紧接着再按一下 → 侧撑脚'); await until(() => dummy.kicks - n0 >= 2); }
  await wait(0.5);
  bigText('热身完毕'); say(P, '热身完毕，上班。', 2.2); setHint(''); await wait(2.0);
  }
  // —— 任务 1 · 护士站
  setHint('去护士站：有家属在找「前台」'); setMark(e1.g, e1.headH + 0.55);
  await until(() => dist(P, e1) < 3.6);
  for (const e of [e1, m1, m2]) { e.lookAtP = true; setShadow(e, true); }
  setHint('');
  await talk(e1, ['喂，前台！明天几点退房？', '再拿两双拖鞋、一套新床单。', '什么态度？五星级酒店都比你们强！我要投诉你，扣你五百！']);
  say(P, '这里是医院，不是酒店。', 2.3); await wait(2.4);
  engage(m1, '你怎么跟我姐说话的！');
  setHint('👊 连环冲拳（第 6 拳标指、贴身出肘），🦶【踢】把他蹬开');
  await until(() => m1.ko);
  engage(m2, '还敢动手？！'); m2.atkCd = 0.7;
  setHint('🖐 他头顶出现「!」或举手格挡时按【拍手】，破防后伤害翻倍');
  await until(() => m2.ko || P.parries > 0);
  if (!m2.ko) { setHint('破绽！趁现在连环冲拳（伤害 ×2）'); await until(() => m2.ko); }
  engage(e1, '反了你了！我要投诉！'); e1.atkCd = 1.5;
  setHint('连击满 10 → 按钮变金 → 按住【寸劲】0.4 秒再松开');
  await until(() => e1.ko || e1.hp <= e1.maxHp * 0.6);
  if (!e1.ko) { setHint('就是现在！连击满 10 后按住【寸劲】松开，送他去候诊椅'); await until(() => e1.ko); }
  setMark(null); setHint(''); await wait(1.4);
  say(P, '退房请往这边走～', 2.5); await wait(2.8);

  // —— 任务 2 · 走廊
  setHint('去走廊：禁烟牌下有人边抽烟边直播'); setMark(e2.g, e2.headH + 0.55);
  await until(() => dist(P, e2) < 4.5);
  e2.lookAtP = true; setShadow(e2, true); setHint('');
  await talk(e2, ['家人们看看！这护士凶得很！', '抽根烟怎么了？医院管得着吗？']);
  extAvailable = true; e2.sprayable = true; setMark(ext, 1.0);
  setHint('🧯 去对面墙边【拿起】灭火器');
  await until(() => holding || e2.ko);
  setMark(e2.g, e2.headH + 0.55); setHint('🧯 按住【使用】对准他喷');
  await until(() => !e2.sprayable);
  setHint('手机飞了！他要冲过来 —— 冲拳 + 拍手');
  await until(() => e2.state === 'fight' || e2.ko);
  if (!e2.ko) { engage(e2); await until(() => e2.ko); }
  if (holding) dropExt(); extAvailable = false;
  setMark(null); setHint(''); await wait(1.3);
  say(P, '烟雾报警解除。', 2.4); await wait(2.7);

  // —— 任务 3 · 病房
  setHint('去病房 1–3：呼叫铃又响了'); setMark(e3.g, e3.headH + 0.55);
  await until(() => P.g.position.z > 2.7 && P.g.position.x > 12.5);
  setShadow(e3, true); setHint('');
  say(e3, '我按了二十次铃！我要靠窗那张床！', 2.7); await wait(2.2);
  say(grandpa, '哎哟……别拽我……', 2.4); await wait(1.0);
  say(e3, '风水不好我不住，你让那个大爷换！', 2.7); await wait(2.6);
  engage(e3, '你来得正好，让他换！'); e3.atkCd = 1.0;
  setHint('冲拳 + 拍手消耗他，再用【抓/摔】');
  await until(() => e3.ko || e3.hp <= e3.maxHp * 0.4);
  if (!e3.ko) { setHint('🤼 就是现在！【抓/摔】过肩摔 —— 摔到中间那张空床上'); await until(() => e3.ko); }
  setMark(null); setHint(''); await wait(1.8);
  say(P, '床位给您安排上了，靠窗的大爷别动～', 2.8); await wait(1.6);
  say(grandpa, '谢谢护士……', 2.2); await wait(1.6);

  // —— 结尾
  senior.g.visible = true; senior.visible = true; senior.t = 0; setMark(senior.g, senior.headH + 0.55); setHint('回护士站看看');
  await until(() => dist(P, senior) < 4.2);
  setMark(null); setHint('');
  senior.stretch = true; senior.t = 0; say(senior, '今天真清静啊～', 2.6);
  await wait(2.7);
  senior.stretch = false; alarmOn = true; $('alarm').classList.add('on'); sfx.alarm(); sfx.ding(); setHint('呼叫铃：全 部 响 了');
  forceYaw = Math.PI / 2; pitch = 0.12; addShake(0.3); P.face = Math.PI / 2;
  const cols = [0x8a6f5a, 0x4d5f55, 0x39466a, 0x7b4f43, 0x6a7480, 0x556b4f, 0x4f7fb5];
  const yells = ['护士！！', '我先按的铃！', '换床！', '拖鞋呢？'];
  for (let i = 0; i < 7; i++) {
    const c = makeChar('x', { shirt: cols[i], pants: i === 6 ? 0x4f7fb5 : 0x2b2f38, stripe: i === 6, height: rand(1.62, 1.8), bald: i % 3 === 0, angry: true, tag: i < 4 });
    c.g.position.set(5 + i * 1.1, 0, rand(-1.4, 1.4)); c.speed = rand(4.2, 5.2); c.stop = 1.3 + i * 0.3; c.face = -Math.PI / 2;
    crowd.push(c); if (i < 4) say(c, yells[i], 9);
  }
  await wait(1.5);
  say(P, '谁让你说的！！', 9);
  await wait(1.5);
  frozen = true;                                                  // 定格
  $('fade').classList.add('on');
  setTimeout(() => { $('end').classList.add('on'); hintEl.textContent = ''; ui.style.display = 'none'; subEl.innerHTML = ''; $('alarm').classList.remove('on'); }, 1300);
}

/* ============ 启动 ============ */
const intro = $('intro');
intro.addEventListener('pointerdown', e => {
  e.preventDefault(); if (started) return;
  initAudio(); sfx.ding(); setTimeout(() => sfx.ding(), 700);
  started = true; intro.classList.add('off');
});
$('again').addEventListener('pointerdown', () => location.reload());
(async function boot() {
  try {
    const [mg, xg] = await Promise.all([loadGLB('Michelle.glb'), loadGLB('Soldier.glb')]);
    stripNurse(mg.scene); stripSoldier(xg.scene);
    TPL.x = prepTemplate(xg); TPL.m = prepTemplate(mg);
    TPL.m.clips = retarget(TPL.x, TPL.m, ['idle', 'walk', 'run']);
    buildWorld(); buildDummy(); buildCast();
    camHead.set(P.g.position.x, 1.42, P.g.position.z);
    renderer.compile(scene, camera);
    $('load').style.display = 'none'; intro.classList.add('show');
    window.__dbg = { THREE, scene, camera, P, enemies, chars, joy, keys, punchDown, punchUp, doParry, doGrab, doKick, dummy, DUMMY, COL, freeAt, useDown, useUp: () => { useHeld = false; },
      get s() { return { time, started, frozen, holding, extAvailable, attacker: attacker && attacker.state, yaw, hint: hintEl.textContent, ended: $('end').classList.contains('on'), mark: markTarget && [markTarget.position.x, markTarget.position.z] }; },
      set turbo(v) { turbo = v; }, set frozen(v) { frozen = v; }, setCam: (y, p) => { yaw = y; pitch = p; lastLook = time + 999; }, tp: (x, z) => { P.g.position.set(x, 0, z); camHead.set(x, 1.42, z); }, EXT_POS, cine: (a,b,c,d,e,f,t=99)=>{cine.pos.set(a,b,c);cine.look.set(d,e,f);cine.t=t;} };
    story(); requestAnimationFrame(frame);
  } catch (err) { $('loadT').textContent = '加载失败：' + err.message; console.error(err); }
})();
