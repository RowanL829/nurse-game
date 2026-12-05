import * as THREE from './vendor/three.module.js';

/* ============ 基础 ============ */
const $ = id => document.getElementById(id);
const app = $('app'), ui = $('ui'), hintEl = $('hint'), bigEl = $('big');
const V3 = THREE.Vector3;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function lerpAngle(a, b, k) {
  const d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * k;
}

let W = 1, H = 1, rot = false;
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xffe3ec);
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 120);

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
// 屏幕坐标 -> 游戏坐标（处理竖屏旋转）
const mapPt = e => rot ? { x: e.clientY, y: window.innerWidth - e.clientX } : { x: e.clientX, y: e.clientY };

/* ============ 灯光 ============ */
const hemi = new THREE.HemisphereLight(0xffffff, 0xffd0dc, 2.1);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff4e6, 2.0);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 40 });
sun.shadow.bias = -0.002;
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
    const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1800;
    sprayGain = ac.createGain(); sprayGain.gain.value = 0;
    src.connect(f).connect(sprayGain).connect(ac.destination); src.start();
  } catch (e) { ac = null; }
}
function noise(type, f0, f1, vol, dur) {
  if (!ac) return;
  const t = ac.currentTime, s = ac.createBufferSource(); s.buffer = noiseBuf;
  const f = ac.createBiquadFilter(); f.type = type;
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
  whoosh: () => noise('bandpass', 500, 1800, 0.12, 0.12),
  punch: big => { noise('bandpass', 1400, 500, 0.6, 0.09); tone('sine', big ? 220 : 170, 55, 0.7, 0.13); },
  slam: () => { noise('lowpass', 900, 120, 1.0, 0.35); tone('sine', 110, 32, 1.0, 0.4); },
  thump: () => { noise('lowpass', 500, 100, 0.5, 0.2); tone('sine', 90, 40, 0.5, 0.2); },
  ding: () => { tone('sine', 1320, 1320, 0.25, 0.7); tone('sine', 1056, 1056, 0.25, 0.9, 0.28); },
  dizzy: () => tone('triangle', 900, 180, 0.2, 0.6),
  push: () => tone('square', 200, 120, 0.08, 0.1),
  pick: () => { tone('square', 500, 800, 0.1, 0.1); tone('square', 800, 1100, 0.1, 0.12, 0.09); },
  alarm: () => { for (let i = 0; i < 7; i++) tone('square', i % 2 ? 620 : 830, i % 2 ? 620 : 830, 0.1, 0.3, i * 0.32); },
  spray: on => { if (ac && sprayGain) sprayGain.gain.setTargetAtTime(on ? 0.22 : 0, ac.currentTime, 0.04); },
};

/* ============ 场景搭建 ============ */
const lam = c => new THREE.MeshLambertMaterial({ color: c });
function box(w, h, d, c, x, y, z, parent = scene, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof c === 'number' ? lam(c) : c);
  m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; parent.add(m); return m;
}
function cyl(r1, r2, h, c, x, y, z, parent = scene) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, 14), typeof c === 'number' ? lam(c) : c);
  m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
}
const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
function tex(draw, w = 512, h = 256) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function labelTex(text, bg, fg) {
  return tex((x, w, h) => {
    x.fillStyle = bg; x.fillRect(0, 0, w, h);
    x.fillStyle = fg; x.font = 'bold 120px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(text, w / 2, h / 2 + 6);
  });
}
function signMesh(t, w, h, x, y, z, ry) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t }));
  m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); return m;
}

// 可行走区域（x1,z1,x2,z2）：护士站 / 走廊 / 病房
const RECTS = [[-12, -5, -2, 5], [-3, -2, 11, 2], [10, -5, 22, 5]];
const OBST = [];   // 家具碰撞盒
const BED_X = 14, blinkers = [];   // 靠窗床的 x；呼叫铃闪灯
const inside = (x, z, r) => RECTS.some(q => x >= q[0] + r && x <= q[2] - r && z >= q[1] + r && z <= q[3] - r);
function moveBody(p, dx, dz, r) {
  const ox = p.x, oz = p.z;
  if (inside(p.x + dx, p.z, r)) p.x += dx;
  if (inside(p.x, p.z + dz, r)) p.z += dz;
  for (const o of OBST) {
    if (p.x > o[0] - r && p.x < o[2] + r && p.z > o[1] - r && p.z < o[3] + r) {
      const a = p.x - (o[0] - r), b = (o[2] + r) - p.x, c = p.z - (o[1] - r), d = (o[3] + r) - p.z;
      const m = Math.min(a, b, c, d);
      if (m === a) p.x = o[0] - r; else if (m === b) p.x = o[2] + r; else if (m === c) p.z = o[1] - r; else p.z = o[3] + r;
    }
  }
  if (!inside(p.x, p.z, r - 0.01)) { p.x = ox; p.z = oz; }
}

(function buildWorld() {
  // 地板
  const floor = (x1, z1, x2, z2, c) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(x2 - x1, z2 - z1), lam(c));
    m.rotation.x = -Math.PI / 2; m.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2); m.receiveShadow = true; scene.add(m);
  };
  floor(-12, -5, -2, 5, 0xf6ead9); floor(-2, -2, 10, 2, 0xdcebf2); floor(10, -5, 22, 5, 0xe3f2df);
  // 墙：单面朝内，镜头在墙外时自动看穿
  const mUp = lam(0xfffaf2), mLow = lam(0xa9dcd3), mLowPink = lam(0xffc4d8);
  const wall = (x1, z1, x2, z2, nx, nz, low = mLow) => {
    const L = Math.hypot(x2 - x1, z2 - z1), ry = Math.atan2(nx, nz);
    const mk = (h, y, m) => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(L, h), m);
      p.position.set((x1 + x2) / 2, y, (z1 + z2) / 2); p.rotation.y = ry; p.receiveShadow = true; scene.add(p);
    };
    mk(1, 0.5, low); mk(2.2, 2.1, mUp);
  };
  // 护士站
  wall(-12, -5, -12, 5, 1, 0, mLowPink); wall(-12, -5, -2, -5, 0, 1, mLowPink); wall(-12, 5, -2, 5, 0, -1, mLowPink);
  wall(-2, -5, -2, -2, -1, 0, mLowPink); wall(-2, 2, -2, 5, -1, 0, mLowPink);
  // 走廊
  wall(-2, -2, 10, -2, 0, 1); wall(-2, 2, 10, 2, 0, -1);
  // 病房
  wall(10, -5, 10, -2, 1, 0); wall(10, 2, 10, 5, 1, 0); wall(22, -5, 22, 5, -1, 0);
  wall(10, -5, 22, -5, 0, 1); wall(10, 5, 22, 5, 0, -1);

  // —— ① 护士站：柜台、电脑、呼叫铃面板
  box(4.2, 1.0, 0.8, 0xffffff, -6, 0.5, -2.6);
  box(4.4, 0.08, 1.0, 0xff9ec4, -6, 1.04, -2.6);
  OBST.push([-8.1, -3.0, -3.9, -2.2]);
  box(0.7, 0.45, 0.05, 0x333a44, -7, 1.45, -2.7);                                   // 显示器
  box(0.62, 0.37, 0.02, new THREE.MeshBasicMaterial({ color: 0x9fe3ff }), -7, 1.45, -2.735);
  box(0.08, 0.2, 0.08, 0x333a44, -7, 1.18, -2.7); box(0.5, 0.03, 0.2, 0xdddddd, -7, 1.1, -2.4);
  box(0.3, 0.25, 0.25, 0xfff2a8, -4.8, 1.2, -2.6);                                  // 病历夹
  signMesh(labelTex('护士站', '#ff7fae', '#ffffff'), 2.4, 1.0, -6, 2.55, -4.98, 0);
  box(1.4, 0.9, 0.08, 0x3b4252, -9.5, 1.9, -4.95);                                  // 呼叫铃面板
  for (let i = 0; i < 8; i++) {
    const on = i === 2 || i === 5;
    const l = box(0.16, 0.16, 0.04, new THREE.MeshBasicMaterial({ color: on ? 0xff3344 : 0x3d6b4a }), -10 + (i % 4) * 0.33, 2.08 - (i >> 2) * 0.36, -4.9, scene, false);
    if (on) blinkers.push(l);
  }

  // —— ② 走廊：候诊椅、禁烟牌、灭火器
  for (let i = 0; i < 3; i++) {
    const x = 6.4 + i * 0.95;
    box(0.85, 0.1, 0.7, 0x3d8fe0, x, 0.5, 1.5); box(0.85, 0.7, 0.1, 0x3d8fe0, x, 0.9, 1.85);
    box(0.08, 0.5, 0.08, 0x9aa3ad, x - 0.3, 0.25, 1.5); box(0.08, 0.5, 0.08, 0x9aa3ad, x + 0.3, 0.25, 1.5);
  }
  OBST.push([5.95, 1.15, 8.75, 2]);
  signMesh(tex((x, w, h) => {
    x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#e02020'; x.lineWidth = 14; x.strokeRect(7, 7, w - 14, h - 14);
    x.fillStyle = '#444'; x.fillRect(72, 114, 88, 20); x.fillStyle = '#e8a030'; x.fillRect(160, 114, 22, 20);
    x.lineWidth = 16; x.beginPath(); x.arc(128, 124, 82, 0, 7); x.stroke();
    x.beginPath(); x.moveTo(70, 66); x.lineTo(186, 182); x.stroke();
    x.fillStyle = '#e02020'; x.font = 'bold 62px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('禁止吸烟', 365, 128);
  }), 1.5, 0.75, 5, 2.0, -1.98, 0);
  signMesh(labelTex('← 护士站', '#5aa9e6', '#ffffff'), 1.3, 0.5, 0.5, 2.5, -1.98, 0);
  signMesh(labelTex('病房 →', '#6cc08b', '#ffffff'), 1.3, 0.5, 8.5, 2.5, -1.98, 0);

  // —— ③ 病房：两张病床、窗户、输液架
  const bed = x => {
    box(1.25, 0.3, 2.4, 0xffffff, x, 0.38, -3.7); box(1.15, 0.14, 2.3, 0xcfe9ff, x, 0.57, -3.7);
    box(0.7, 0.12, 0.42, 0xffffff, x, 0.68, -4.55, scene, false);
    box(1.15, 0.06, 1.0, 0x9fd0f5, x, 0.66, -3.05, scene, false);
    box(1.3, 1.0, 0.08, 0xdfe6ee, x, 0.6, -4.92); box(1.3, 0.6, 0.08, 0xdfe6ee, x, 0.4, -2.48);
    OBST.push([x - 0.65, -5, x + 0.65, -2.45]);
    box(0.5, 0.6, 0.5, 0xf4e3c8, x + 1.05, 0.3, -4.6);                               // 床头柜
    OBST.push([x + 0.8, -5, x + 1.3, -4.35]);
    cyl(0.03, 0.03, 1.9, 0xb8c0c8, x - 0.95, 0.95, -4.5); cyl(0.22, 0.25, 0.05, 0xb8c0c8, x - 0.95, 0.03, -4.5); // 输液架
    box(0.4, 0.03, 0.03, 0xb8c0c8, x - 0.95, 1.88, -4.5, scene, false);
    const bag = box(0.18, 0.28, 0.06, new THREE.MeshLambertMaterial({ color: 0xbff0ff, transparent: true, opacity: 0.75 }), x - 0.8, 1.68, -4.5, scene, false);
    bag.castShadow = false;
  };
  bed(BED_X); bed(19);
  box(2.6, 1.4, 0.02, new THREE.MeshBasicMaterial({ color: 0x9fdcff }), BED_X, 2.0, -4.97, scene, false);   // 窗
  box(2.8, 0.1, 0.08, 0xffffff, BED_X, 2.72, -4.95); box(2.8, 0.1, 0.08, 0xffffff, BED_X, 1.28, -4.95);
  box(0.1, 1.5, 0.08, 0xffffff, BED_X - 1.35, 2.0, -4.95); box(0.1, 1.5, 0.08, 0xffffff, BED_X + 1.35, 2.0, -4.95);
  box(0.06, 1.4, 0.06, 0xffffff, BED_X, 2.0, -4.95);
  box(0.5, 0.3, 0.02, new THREE.MeshBasicMaterial({ color: 0xffffff }), BED_X - 0.6, 2.3, -4.955, scene, false); // 云
  signMesh(labelTex('靠窗床', '#ffd56b', '#8a5a00'), 0.9, 0.38, BED_X + 1.9, 2.3, -4.98, 0);
})();

/* ============ 角色 ============ */
const people = [];
const CEN = 0.85;   // rig 轴心高度（腰），倒地/翻转绕这里转
function makePerson(o) {
  const g = new THREE.Group(), rig = new THREE.Group(), b = new THREE.Group();
  rig.position.y = CEN; b.position.y = -CEN; g.add(rig); rig.add(b);
  const mats = [];
  const M = c => { const m = lam(c); m.userData.c = new THREE.Color(c); mats.push(m); return m; };
  const mShirt = M(o.shirt), mPants = M(o.pants), mSkin = M(o.skin || 0xffd9b8), mDark = M(0x222222), mHair = M(o.hair || 0x2a1a12), mShoe = M(o.shoe || 0x333333);
  const add = (geo, m, x, y, z, p = b) => { const k = new THREE.Mesh(geo, m); k.position.set(x, y, z); k.castShadow = true; p.add(k); return k; };
  const w = o.wide || 1;
  add(new THREE.CapsuleGeometry(0.3 * w, 0.4, 4, 12), mShirt, 0, 0.98, 0);
  add(new THREE.SphereGeometry(0.3, 16, 12), mSkin, 0, 1.56, 0);
  for (const s of [-1, 1]) {
    add(new THREE.SphereGeometry(0.042, 8, 6), mDark, s * 0.11, 1.58, 0.27);
    if (o.angry) add(new THREE.BoxGeometry(0.15, 0.04, 0.02), mDark, s * 0.11, 1.675, 0.275).rotation.z = s * 0.45;
    if (o.blush) add(new THREE.SphereGeometry(0.05, 8, 6), M(0xff8fa3), s * 0.19, 1.5, 0.22).scale.z = 0.4;
  }
  add(new THREE.BoxGeometry(o.angry ? 0.14 : 0.08, 0.035, 0.02), mDark, 0, 1.45, 0.285);
  if (!o.bald) add(new THREE.SphereGeometry(0.315, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), mHair, 0, 1.58, -0.02).rotation.x = -0.3;
  if (o.hat) {
    add(new THREE.SphereGeometry(0.12, 8, 6), mHair, 0, 1.62, -0.31);
    add(new THREE.CylinderGeometry(0.2, 0.24, 0.16, 14), M(0xffffff), 0, 1.89, 0);
    const mr = M(0xff3355);
    add(new THREE.BoxGeometry(0.11, 0.035, 0.02), mr, 0, 1.89, 0.225); add(new THREE.BoxGeometry(0.035, 0.11, 0.02), mr, 0, 1.89, 0.225);
  }
  const limb = (s, arm) => {
    const p = new THREE.Group(); b.add(p);
    if (arm) {
      p.position.set(s * (0.3 * w + 0.1), 1.28, 0); p.rotation.z = s * 0.12;
      add(new THREE.CapsuleGeometry(0.085, 0.36, 4, 8), mShirt, 0, -0.26, 0, p); add(new THREE.SphereGeometry(0.1, 8, 6), mSkin, 0, -0.54, 0, p);
    } else {
      p.position.set(s * 0.15, 0.62, 0);
      add(new THREE.CapsuleGeometry(0.11, 0.34, 4, 8), mPants, 0, -0.28, 0, p); add(new THREE.BoxGeometry(0.2, 0.1, 0.3), mShoe, 0, -0.57, 0.05, p);
    }
    return p;
  };
  const armL = limb(1, true), armR = limb(-1, true), legL = limb(1, false), legR = limb(-1, false);
  // 眩晕星星
  const stars = new THREE.Group(); stars.position.y = 2.05; stars.visible = false; g.add(stars);
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Mesh(STAR_GEO, STAR_MAT); const a = i * Math.PI * 2 / 3;
    s.position.set(Math.cos(a) * 0.38, 0, Math.sin(a) * 0.38); stars.add(s);
  }
  g.scale.setScalar(o.scale || 1);
  const bubble = document.createElement('div'); bubble.className = 'bubble' + (o.me ? ' me' : ''); ui.appendChild(bubble);
  scene.add(g);
  const p = {
    g, rig, b, armL, armR, legL, legR, stars, mats, bubble, bubbleT: 0, h: 2.2 * (o.scale || 1),
    state: 'idle', t: 0, active: false, ko: false, chatter: false, lines: [], lineI: 0, hits: 0, needHits: 0,
    knock: new V3(), lean: 0, flash: 0, pushCd: 2, pushT: 0, sprayT: 0, walk: 0, face: 0, chase: false, minX: -99,
  };
  people.push(p); return p;
}
const STAR_GEO = new THREE.OctahedronGeometry(0.1), STAR_MAT = new THREE.MeshBasicMaterial({ color: 0xffd23a });
function say(p, text, dur = 2.5) { p.bubble.textContent = text; p.bubbleT = dur; }
const dist = (a, b) => Math.hypot(a.g.position.x - b.g.position.x, a.g.position.z - b.g.position.z);

// 主角：粉色护士服 + 白护士帽
const P = makePerson({ shirt: 0xff9ec4, pants: 0xffffff, shoe: 0xffffff, hat: true, blush: true, me: true, hair: 0x4a2c1a });
P.g.position.set(-10.3, 0, 2.6); P.face = Math.PI / 2;
Object.assign(P, { state: 'free', punchT: 0, punchHit: true, combo: -1, queued: false, moveAmt: 0, throwT: 0, throwE: null });

// 三位「贵宾」
const e1 = makePerson({ shirt: 0xf2a03d, pants: 0x4a5568, angry: true, bald: true, scale: 1.08 });
e1.g.position.set(-5.6, 0, -0.9); e1.needHits = 3;
e1.lines = ['喂，前台！我们明天退房，几点前退？', '再给我拿两双拖鞋、一套新床单。', '什么态度？五星级酒店都比你们服务好！我要投诉你，扣你五百！'];
const e2 = makePerson({ shirt: 0x8a63d2, pants: 0x2d3748, angry: true, scale: 1.05 });
e2.g.position.set(5, 0, -1.25); e2.face = 0;
e2.lines = ['家人们看看！这护士凶得很！', '抽根烟怎么了？医院管得着吗？'];
const phone = box(0.15, 0.27, 0.03, 0x1a1a1a, 0, -0.66, 0.06, e2.armL, false);
box(0.12, 0.22, 0.01, new THREE.MeshBasicMaterial({ color: 0x7fe0ff }), 0, 0, -0.02, phone, false);
const cig = cyl(0.015, 0.015, 0.16, 0xffffff, 0.07, 1.45, 0.36, e2.b); cig.rotation.x = Math.PI / 2;
const e3 = makePerson({ shirt: 0x3f9d5a, pants: 0x5a4632, angry: true, wide: 1.25, scale: 1.2, hair: 0x111111 });
e3.g.position.set(17, 0, 1.5); e3.face = -Math.PI / 2; e3.chase = true; e3.minX = 10.8; e3.bed = true;
e3.lines = ['我按了二十次铃了！我要靠窗那张床！', '风水不好我不住！你去跟那个大爷说让他换！'];
const enemies = [e1, e2, e3];
// 师姐（结尾才出现）
const senior = makePerson({ shirt: 0x9ed4ff, pants: 0xffffff, shoe: 0xffffff, hat: true, blush: true });
senior.g.position.set(-6, 0, -3.8); senior.g.visible = false;
const crowd = [];

// 灭火器
const ext = new THREE.Group();
cyl(0.13, 0.13, 0.5, 0xe02626, 0, 0.25, 0, ext); cyl(0.06, 0.08, 0.12, 0x222222, 0, 0.56, 0, ext);
box(0.05, 0.05, 0.26, 0x222222, 0, 0.58, 0.14, ext, false); box(0.2, 0.12, 0.01, 0xffffff, 0, 0.3, 0.131, ext, false);
const EXT_POS = new V3(2.5, 0, 1.72);
ext.position.copy(EXT_POS); scene.add(ext);
let extAvailable = false, holding = false, spraying = false, useHeld = false;

// 目标指示箭头
const marker = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 4), new THREE.MeshBasicMaterial({ color: 0xffc928 }));
marker.rotation.x = Math.PI; marker.visible = false; scene.add(marker);
let markTarget = null, markH = 2.6;
const setMark = (obj, h = 2.6) => { markTarget = obj; markH = h; };

/* ============ 粒子 / 飘字 / 震屏 ============ */
const PGEO = new THREE.SphereGeometry(0.5, 6, 5);
const PMAT = {
  fog: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false }),
  dust: new THREE.MeshBasicMaterial({ color: 0xd9c8a5, transparent: true, opacity: 0.85, depthWrite: false }),
  spark: new THREE.MeshBasicMaterial({ color: 0xffe14a }),
};
const parts = [];
for (let i = 0; i < 110; i++) { const m = new THREE.Mesh(PGEO, PMAT.fog); m.visible = false; scene.add(m); parts.push({ m, v: new V3(), life: 0, max: 1, s0: 0, s1: 0, g: 0 }); }
let partI = 0;
function spawn(kind, x, y, z, vx, vy, vz, life, s0, s1, grav = 0) {
  const p = parts[partI = (partI + 1) % parts.length];
  p.m.material = PMAT[kind]; p.m.position.set(x, y, z); p.v.set(vx, vy, vz);
  p.life = p.max = life; p.s0 = s0; p.s1 = s1; p.g = grav; p.m.visible = true; p.m.scale.setScalar(s0);
}
function dustBurst(x, z, n, y = 0.15) {
  for (let i = 0; i < n; i++) { const a = rand(0, 6.28), s = rand(2, 5); spawn('dust', x, y, z, Math.cos(a) * s, rand(0.5, 2), Math.sin(a) * s, rand(0.4, 0.7), 0.25, 0.8); }
}
function sparkBurst(x, y, z, n) {
  for (let i = 0; i < n; i++) spawn('spark', x, y, z, rand(-4, 4), rand(1, 5), rand(-4, 4), 0.35, 0.16, 0.04, -12);
}
const debris = [];
const tmpV = new V3();
function toScreen(x, y, z) {
  tmpV.set(x, y, z).project(camera);
  return { x: (tmpV.x * 0.5 + 0.5) * W, y: (-tmpV.y * 0.5 + 0.5) * H, ok: tmpV.z < 1 };
}
function floatText(pos, y, text, cls = '') {
  const s = toScreen(pos.x + rand(-0.2, 0.2), y, pos.z);
  if (!s.ok) return;
  const d = document.createElement('div'); d.className = 'float ' + cls; d.textContent = text;
  d.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-50%) rotate(${rand(-10, 10)}deg)`;
  ui.appendChild(d); setTimeout(() => d.remove(), 850);
}
function bigText(t) { bigEl.textContent = t; bigEl.classList.remove('on'); void bigEl.offsetWidth; bigEl.classList.add('on'); }
function setHint(t) { if (hintEl.textContent === t) return; hintEl.textContent = t; hintEl.classList.remove('pop'); void hintEl.offsetWidth; hintEl.classList.add('pop'); }
let shake = 0, hitstop = 0;
const addShake = s => { shake = Math.max(shake, s); };

/* ============ 输入 ============ */
const joy = { x: 0, y: 0 }, keys = {};
let yaw = Math.PI / 2, pitch = 0.3, forceYaw = null;
let joyId = null, joy0 = null, lookId = null, lookLast = null;
const joyEl = $('joy'), knob = $('knob'), layer = $('layer');
layer.addEventListener('pointerdown', e => {
  const p = mapPt(e);
  if (e.pointerType !== 'mouse' && p.x < W * 0.45 && joyId === null) {
    joyId = e.pointerId; joy0 = p;
    joyEl.style.left = (p.x - 58) + 'px'; joyEl.style.top = (p.y - 58) + 'px'; joyEl.style.bottom = 'auto';
  } else if (lookId === null) { lookId = e.pointerId; lookLast = p; }
  try { layer.setPointerCapture(e.pointerId); } catch (_) {}
  e.preventDefault();
});
layer.addEventListener('pointermove', e => {
  const p = mapPt(e);
  if (e.pointerId === joyId) {
    let dx = p.x - joy0.x, dy = p.y - joy0.y; const l = Math.hypot(dx, dy), R = 48;
    if (l > R) { dx *= R / l; dy *= R / l; }
    joy.x = dx / R; joy.y = -dy / R; knob.style.transform = `translate(${dx}px,${dy}px)`;
  } else if (e.pointerId === lookId) {
    yaw -= (p.x - lookLast.x) * 0.007; pitch = clamp(pitch + (p.y - lookLast.y) * 0.004, 0.08, 0.9); lookLast = p;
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
const bUse = $('bUse'), bGrab = $('bGrab'), bUseT = $('bUseT');
bindBtn($('bPunch'), () => doPunch());
bindBtn(bGrab, () => doGrab());
bindBtn(bUse, () => useDown(), () => { useHeld = false; });
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase(); if (e.repeat) return;
  keys[k] = true;
  if (k === 'j') doPunch(); if (k === 'k') doGrab(); if (k === 'e') useDown();
});
window.addEventListener('keyup', e => { const k = e.key.toLowerCase(); keys[k] = false; if (k === 'e') useHeld = false; });
['contextmenu', 'gesturestart', 'dblclick'].forEach(n => document.addEventListener(n, e => e.preventDefault()));
document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });

/* ============ 战斗 ============ */
const HIT_WORDS = ['啪！', '咚！', '温柔一拳～'];
const hittable = e => e.active && !e.ko && e.state === 'idle';
function nearestEnemy(maxD) {
  let best = null, bd = maxD;
  for (const e of enemies) { if (!hittable(e)) continue; const d = dist(P, e); if (d < bd) { bd = d; best = e; } }
  return best;
}
const faceTo = (a, b) => Math.atan2(b.g.position.x - a.g.position.x, b.g.position.z - a.g.position.z);

function doPunch() {
  if (!started || P.state !== 'free' || spraying) return;
  if (P.punchT > 0.07) { P.queued = true; return; }
  P.combo = (P.combo + 1) % 3; P.punchT = 0.26; P.punchHit = false; P.queued = false;
  const e = nearestEnemy(2.8);
  if (e) P.face = faceTo(P, e);
  P.knock.x += Math.sin(P.face) * 2.2; P.knock.z += Math.cos(P.face) * 2.2;   // 小垫步
  sfx.whoosh();
}
function punchLand() {
  const fx = Math.sin(P.face), fz = Math.cos(P.face);
  let hit = null;
  for (const e of enemies) {
    if (!hittable(e)) continue;
    const dx = e.g.position.x - P.g.position.x, dz = e.g.position.z - P.g.position.z, d = Math.hypot(dx, dz);
    if (d < 1.85 && (dx * fx + dz * fz) / (d || 1) > 0.25) { hit = e; break; }
  }
  if (!hit) return;
  const big = P.combo === 2, e = hit;
  e.flash = 0.1; e.lean = big ? 0.75 : 0.5;
  e.knock.set(fx, 0, fz).multiplyScalar(big ? 5.5 : 3.5);
  addShake(big ? 0.22 : 0.13); hitstop = big ? 0.075 : 0.045;
  sfx.punch(big);
  const ep = e.g.position;
  sparkBurst(ep.x - fx * 0.3, 1.4, ep.z - fz * 0.3, big ? 9 : 5);
  floatText(ep, 2.1, HIT_WORDS[P.combo]);
  if (e.needHits) {
    e.hits++;
    if (e.hits >= e.needHits) knockOut(e);
    else setHint(`👊 再来！连按【出拳】还差 ${e.needHits - e.hits} 下`);
  }
}
function knockOut(e) {
  e.ko = true; e.state = 'dizzy'; e.t = 0; e.chatter = false; say(e, '@_@', 1.0);
  if (markTarget === e.g) setMark(null);
  sfx.dizzy();
}
function doGrab() {
  if (!started || P.state !== 'free' || spraying || P.punchT > 0) return;
  const e = nearestEnemy(2.3);
  if (!e) { floatText(P.g.position, 2.2, '抓了个空～', 'small'); sfx.whoosh(); return; }
  if (e === e2) { floatText(e.g.position, 2.2, '滑不溜手！用灭火器！', 'small'); sfx.whoosh(); return; }
  // 开始过肩摔
  P.state = 'throw'; P.throwT = 0; P.throwE = e; P.punchT = 0;
  e.state = 'held'; e.chatter = false; e.bubbleT = 0; e.stars.visible = false;
  if (markTarget === e.g) setMark(null);
  const pp = P.g.position, ep = e.g.position;
  let dx = ep.x - pp.x, dz = ep.z - pp.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
  P.face = Math.atan2(dx, dz);
  e.from = ep.clone();
  if (e.bed) { e.land = new V3(BED_X, 0.64, -3.65); P.throwDur = 0.95; e.arc = 2.6; }
  else {
    e.land = new V3(pp.x - dx * 1.7, 0, pp.z - dz * 1.7);
    if (!inside(e.land.x, e.land.z, 0.4)) e.land.set(pp.x + dx * 1.7, 0, pp.z + dz * 1.7);
    P.throwDur = 0.6; e.arc = 0.9;
  }
  P.face0 = P.face; P.face1 = Math.atan2(e.land.x - pp.x, e.land.z - pp.z);
  floatText(pp, 2.3, '嘿——！'); sfx.whoosh();
}
function updateThrow(dt) {
  const e = P.throwE, pp = P.g.position; P.throwT += dt;
  const t = Math.min(P.throwT / P.throwDur, 1), ep = e.g.position;
  const sh = 1.35;   // 肩膀高度
  if (t < 0.3) {
    const k = t / 0.3;
    ep.lerpVectors(e.from, pp, k * 0.85); ep.y = sh * k * k;
    e.rig.rotation.x = -k * Math.PI / 2;
  } else {
    const k = (t - 0.3) / 0.7, kk = k * k * (3 - 2 * k);
    ep.x = pp.x + (e.land.x - pp.x) * k; ep.z = pp.z + (e.land.z - pp.z) * k;
    ep.y = sh + (e.land.y - sh) * kk + Math.sin(k * Math.PI) * e.arc;
    e.rig.rotation.x = -Math.PI / 2 - k * Math.PI * 2;
    if (e.bed) e.g.rotation.y = lerpAngle(e.g.rotation.y, 0, k);
  }
  e.rig.position.y = CEN + (0.3 - CEN) * Math.min(t / 0.3, 1);
  P.face = lerpAngle(P.face0, P.face1, clamp((t - 0.15) / 0.5, 0, 1));
  if (t >= 1) {
    ep.copy(e.land); e.rig.rotation.x = -Math.PI / 2; e.rig.position.y = 0.3;
    if (e.bed) e.g.rotation.y = 0;
    e.ko = true; e.t = 0; e.state = e.bed ? 'bed' : 'down';
    say(e, '已安静 💤', e.bed ? 6 : 1.8);
    addShake(0.7); hitstop = 0.12; sfx.slam(); bigText('过肩摔！');
    dustBurst(ep.x, ep.z, 16, e.land.y + 0.15); sparkBurst(ep.x, e.land.y + 0.6, ep.z, 8);
    P.state = 'free'; P.throwE = null;
  }
}
function useDown() {
  if (!started || P.state !== 'free') return;
  if (holding) { useHeld = true; return; }
  if (extAvailable && P.g.position.distanceTo(EXT_POS) < 1.7) {
    holding = true; P.armR.add(ext); ext.position.set(0, -0.56, 0.1); ext.rotation.set(Math.PI / 2, 0, 0);
    sfx.pick(); floatText(P.g.position, 2.3, '灭火器 GET！');
  }
}
function dropExt() {
  holding = false; spraying = false; useHeld = false; extAvailable = false; sfx.spray(false);
  scene.add(ext); ext.rotation.set(0, 0, 0); ext.position.copy(EXT_POS);
}
function updateSpray(dt) {
  spraying = holding && useHeld && P.state === 'free';
  sfx.spray(spraying);
  if (!spraying) return;
  const pp = P.g.position;
  const target = (!e2.ko && e2.active && dist(P, e2) < 8) ? e2 : null;
  if (target) P.face = lerpAngle(P.face, faceTo(P, target), 1 - Math.exp(-10 * dt));   // 轻微辅助瞄准
  const fx = Math.sin(P.face), fz = Math.cos(P.face);
  for (let i = 0; i < 2; i++)
    spawn('fog', pp.x + fx * 0.9, 1.2, pp.z + fz * 0.9, fx * 8 + rand(-1.3, 1.3), rand(-0.8, 1.2), fz * 8 + rand(-1.3, 1.3), rand(0.45, 0.7), 0.15, 0.9);
  if (target) {
    const dx = e2.g.position.x - pp.x, dz = e2.g.position.z - pp.z, d = Math.hypot(dx, dz) || 1;
    if (d < 7 && (dx * fx + dz * fz) / d > 0.8) {
      e2.sprayT += dt; e2.lean = 0.35;
      moveBody(e2.g.position, fx * 0.9 * dt, fz * 0.9 * dt, 0.4);
      const k = clamp(e2.sprayT / 2, 0, 1);
      for (const m of e2.mats) m.color.copy(m.userData.c).lerp(WHITE, k * 0.92);
      if (e2.bubbleT < 0.2 || e2.bubble.textContent[0] !== '咳') say(e2, e2.sprayT > 1 ? '咳咳咳！别、别喷了！' : '咳咳！你干嘛！', 0.8);
      if (e2.sprayT >= 2) {
        scene.attach(phone); debris.push({ m: phone, v: new V3(rand(-2, 2), 7, rand(1, 3)), t: 0 });
        cig.visible = false; floatText(e2.g.position, 2.4, '手机飞了～'); addShake(0.25);
        knockOut(e2);
      }
    }
  }
}
const WHITE = new THREE.Color(0xffffff);

/* ============ 每帧更新 ============ */
let time = 0, started = false, frozen = false, camExtra = 11, alarmOn = false;
function updatePlayer(dt) {
  const pp = P.g.position;
  let ix = joy.x + (keys.d ? 1 : 0) - (keys.a ? 1 : 0), iy = joy.y + (keys.w ? 1 : 0) - (keys.s ? 1 : 0);
  let l = Math.hypot(ix, iy); if (l > 1) { ix /= l; iy /= l; l = 1; }
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;
  let mx = 0, mz = 0;
  if (P.state === 'free' && started) {
    const sp = (spraying ? 2.2 : 4.4) * (P.punchT > 0 ? 0.3 : 1);
    mx = (fx * iy + rx * ix) * sp; mz = (fz * iy + rz * ix) * sp;
    if (l > 0.1 && !spraying && P.punchT <= 0) P.face = lerpAngle(P.face, Math.atan2(mx, mz), 1 - Math.exp(-14 * dt));
  } else l = 0;
  moveBody(pp, (mx + P.knock.x) * dt, (mz + P.knock.z) * dt, 0.4);
  P.knock.multiplyScalar(Math.exp(-9 * dt));
  P.moveAmt += (l - P.moveAmt) * (1 - Math.exp(-12 * dt));
  P.walk += dt * 11 * Math.max(l, 0.3);
  const sw = Math.sin(P.walk) * 0.85 * P.moveAmt;
  P.legL.rotation.x = sw; P.legR.rotation.x = -sw;
  let aL = -sw * 0.9, aR = sw * 0.9, hop = Math.abs(Math.sin(P.walk)) * 0.06 * P.moveAmt, twist = 0, leanF = P.moveAmt * 0.12;
  if (holding) { aR = spraying ? -1.5 : -1.1; if (spraying) aL = -1.3; }
  if (P.punchT > 0) {
    P.punchT -= dt;
    const el = 0.26 - P.punchT, k = Math.sin(Math.PI * clamp(el / 0.26, 0, 1));
    if (P.combo === 0) { aL = -1.65 * k; aR = -0.5 * k; twist = -0.45 * k; }
    else if (P.combo === 1) { aR = -1.65 * k; aL = -0.5 * k; twist = 0.45 * k; }
    else { aR = -2.7 * k; aL = -0.4 * k; hop += 0.28 * k; twist = 0.3 * k; }
    leanF = 0.2 * k;
    if (el >= 0.09 && !P.punchHit) { P.punchHit = true; punchLand(); }
    if (P.punchT <= 0 && P.queued) { P.punchT = 0; doPunch(); }
  }
  if (P.state === 'throw') {
    updateThrow(dt);
    const t = clamp(P.throwT / (P.throwDur || 0.6), 0, 1);
    aL = aR = t < 0.3 ? -2.9 * (t / 0.3) : -2.9 + 2.2 * ((t - 0.3) / 0.7);
    leanF = t < 0.3 ? -0.25 : 0.45; hop += Math.sin(t * Math.PI) * 0.15;
  }
  P.armL.rotation.x = aL; P.armR.rotation.x = aR;
  P.b.position.y = -CEN + hop; P.b.rotation.y = twist; P.rig.rotation.x = leanF;
  P.g.rotation.y = P.face;
  updateSpray(dt);
}
function updateEnemy(e, dt) {
  const ep = e.g.position; e.t += dt;
  if (e.flash > 0) { e.flash -= dt; const v = e.flash > 0 ? 0.9 : 0; for (const m of e.mats) m.emissive.setScalar(v); }
  if (e.state === 'idle') {
    if (!e.g.visible) return;
    const d = dist(P, e), toP = faceTo(e, P);
    if (e.active) e.face = lerpAngle(e.face, toP, 1 - Math.exp(-6 * dt));
    e.g.rotation.y = e.face;
    let mvx = e.knock.x, mvz = e.knock.z, walking = 0;
    if (e.chase && e.chatter && d > 1.45 && e.lean < 0.1) { mvx += Math.sin(toP) * 1.9; mvz += Math.cos(toP) * 1.9; walking = 1; }
    moveBody(ep, mvx * dt, mvz * dt, 0.42);
    if (ep.x < e.minX) ep.x = e.minX;
    e.knock.multiplyScalar(Math.exp(-7 * dt)); e.lean *= Math.exp(-5 * dt);
    e.rig.rotation.x = -e.lean;
    e.walk += dt * 9 * walking; const sw = Math.sin(e.walk) * 0.7 * walking;
    e.legL.rotation.x = sw; e.legR.rotation.x = -sw;
    e.b.position.y = -CEN + Math.abs(Math.sin(e.t * 5)) * 0.04;
    // 骂人挥拳 / 轻推
    let aR = 0, aL = 0;
    if (e.chatter || e.bubbleT > 0) aR = -2.3 + Math.sin(e.t * 12) * 0.35;
    if (e === e2) aL = -1.9 + Math.sin(e.t * 3) * 0.08;
    if (e.pushT > 0) { e.pushT -= dt; aL = aR = -1.5; }
    e.armR.rotation.x = aR; e.armL.rotation.x = aL;
    e.pushCd -= dt;
    if (e.chatter && d < 1.6 && e.pushCd <= 0 && P.state === 'free' && e.lean < 0.1) {
      e.pushCd = e.chase ? rand(1.6, 2.4) : rand(2.6, 4); e.pushT = 0.3;
      P.knock.set(Math.sin(toP), 0, Math.cos(toP)).multiplyScalar(6.5);
      floatText(P.g.position, 2.2, '哎哟', 'small'); sfx.push();
    }
    if (e.chatter && e.bubbleT <= 0 && e.lines.length) { e.lineI = (e.lineI + 1) % e.lines.length; say(e, e.lines[e.lineI], 2.6); }
    if (e === e2 && cig.visible && Math.random() < dt * 5) spawn('fog', ep.x + Math.sin(e.face) * 0.5, 1.75, ep.z + Math.cos(e.face) * 0.5, rand(-0.2, 0.2), 0.9, rand(-0.2, 0.2), 1.0, 0.05, 0.22);
  } else if (e.state === 'dizzy') {
    e.g.rotation.y += 17 * dt; e.stars.visible = true; e.stars.rotation.y -= 25 * dt;
    e.rig.rotation.x = -0.25; e.armL.rotation.x = e.armR.rotation.x = -2.6;
    moveBody(ep, e.knock.x * dt, e.knock.z * dt, 0.42); e.knock.multiplyScalar(Math.exp(-7 * dt));
    if (e.t > 0.75) { e.state = 'fall'; e.t = 0; }
  } else if (e.state === 'fall') {
    const k = Math.min(e.t / 0.3, 1), kk = k * k;
    e.rig.rotation.x = -0.25 - (Math.PI / 2 - 0.25) * kk; e.rig.position.y = CEN + (0.3 - CEN) * kk;
    if (k >= 1) {
      e.state = 'down'; e.t = 0; addShake(0.3); sfx.thump(); dustBurst(ep.x, ep.z, 9); say(e, '已安静 💤', 1.8);
    }
  } else if (e.state === 'down') {
    e.stars.rotation.y -= 6 * dt; e.armL.rotation.x = e.armR.rotation.x = -0.3;
    if (e.t > 1.9) { e.state = 'fade'; e.t = 0; e.stars.visible = false; for (const m of e.mats) m.transparent = true; }
  } else if (e.state === 'fade') {
    const o = Math.max(1 - e.t / 0.8, 0); for (const m of e.mats) m.opacity = o;
    if (o <= 0) { e.state = 'gone'; e.g.visible = false; e.bubbleT = 0; }
  } else if (e.state === 'bed') {
    e.armL.rotation.x = e.armR.rotation.x = -0.2;
  }
}
function updateExtras(dt) {
  if (senior.g.visible) {
    senior.t += dt;
    if (senior.stretch) {
      const k = Math.min(senior.t / 0.5, 1);
      senior.armL.rotation.x = senior.armR.rotation.x = -2.9 * k; senior.armL.rotation.z = 0.5 * k; senior.armR.rotation.z = -0.5 * k;
      senior.rig.rotation.x = -0.18 * k + Math.sin(senior.t * 3) * 0.03;
    }
    if (alarmOn) senior.g.rotation.y = lerpAngle(senior.g.rotation.y, Math.PI / 2, 0.1);
  }
  for (const c of crowd) {
    const cp = c.g.position, dx = P.g.position.x - cp.x, dz = P.g.position.z - cp.z, d = Math.hypot(dx, dz) || 1;
    c.walk += dt * 16;
    if (d > c.stop) { moveBody(cp, dx / d * c.speed * dt, dz / d * c.speed * dt, 0.3); }
    c.g.rotation.y = Math.atan2(dx, dz);
    const sw = Math.sin(c.walk) * 0.9; c.legL.rotation.x = sw; c.legR.rotation.x = -sw;
    c.armL.rotation.x = -2.6 + Math.sin(c.walk) * 0.4; c.armR.rotation.x = -2.6 - Math.sin(c.walk) * 0.4;
    c.b.position.y = -CEN + Math.abs(Math.sin(c.walk)) * 0.12;
  }
}
const waiters = [];
const until = fn => new Promise(r => waiters.push({ fn, r }));
const wait = s => { const t = time + s; return until(() => time >= t); };

function update(dt) {
  time += dt;
  updatePlayer(dt);
  for (const e of enemies) updateEnemy(e, dt);
  updateExtras(dt);
  for (const p of people) if (p.bubbleT > 0) p.bubbleT -= dt;
  for (const p of parts) {
    if (p.life <= 0) continue;
    p.life -= dt; if (p.life <= 0) { p.m.visible = false; continue; }
    p.v.y += p.g * dt; p.v.multiplyScalar(1 - Math.min(2.5 * dt, 1)); p.m.position.addScaledVector(p.v, dt);
    const k = 1 - p.life / p.max; p.m.scale.setScalar((p.s0 + (p.s1 - p.s0) * k) * (k > 0.7 ? (1 - k) / 0.3 : 1) + 0.001);
  }
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i]; d.t += dt; d.v.y -= 18 * dt; d.m.position.addScaledVector(d.v, dt);
    d.m.rotation.x += 14 * dt; d.m.rotation.z += 9 * dt;
    if (d.m.position.y < 0.05 && d.v.y < 0) { d.m.position.y = 0.03; d.m.rotation.set(Math.PI / 2, 0, 0.5); debris.splice(i, 1); }
  }
  for (const b of blinkers) b.visible = (time * 2.5 % 1) < 0.6;
  // 按钮状态
  const nearExt = extAvailable && !holding && P.g.position.distanceTo(EXT_POS) < 1.7;
  bUse.classList.toggle('dim', !(nearExt || holding));
  bUseT.textContent = holding ? '使用' : '拿起';
  bGrab.classList.toggle('dim', !nearestEnemy(2.3));
  // 目标箭头
  marker.visible = !!markTarget && started;
  if (markTarget) { marker.position.copy(markTarget.position); marker.position.y = markH + Math.sin(time * 5) * 0.15; marker.rotation.y = time * 3; }
  if (alarmOn) { const k = (Math.sin(time * 14) + 1) / 2; hemi.color.setRGB(1, 1 - k * 0.6, 1 - k * 0.6); }
  for (let i = waiters.length - 1; i >= 0; i--) if (waiters[i].fn()) { waiters[i].r(); waiters.splice(i, 1); }
}
const camT = new V3(P.g.position.x, 1.3, P.g.position.z);
function updateCamera(dt) {
  if (forceYaw !== null) yaw = lerpAngle(yaw, forceYaw, 1 - Math.exp(-3 * dt));
  if (started) camExtra *= Math.exp(-2.2 * dt);
  const pp = P.g.position;
  camT.x += (pp.x - camT.x) * (1 - Math.exp(-10 * dt)); camT.z += (pp.z - camT.z) * (1 - Math.exp(-10 * dt));
  const d = 5.4 + camExtra, pt = pitch + camExtra * 0.05;
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx, cp = Math.cos(pt);
  shake *= Math.exp(-9 * dt);
  const sx = (Math.random() - 0.5) * shake, sy = (Math.random() - 0.5) * shake;
  camera.position.set(camT.x - fx * cp * d + rx * (0.55 + sx), camT.y + Math.sin(pt) * d + sy, camT.z - fz * cp * d + rz * (0.55 + sx));
  camera.lookAt(camT.x + rx * (0.55 + sx), camT.y + 0.25 + sy, camT.z + rz * (0.55 + sx));
  sun.position.set(camT.x + 4, 12, camT.z + 6); sun.target.position.set(camT.x, 0, camT.z);
}
function updateBubbles() {
  for (const p of people) {
    const el = p.bubble;
    if (p.bubbleT > 0 && p.g.visible) {
      const lying = p.state === 'down' || p.state === 'bed' || p.state === 'fade';
      const s = toScreen(p.g.position.x, p.g.position.y + (lying ? 1.1 : p.h), p.g.position.z);
      if (s.ok) {
        el.style.display = 'block';
        el.style.transform = `translate(${clamp(s.x, 90, W - 90)}px,${Math.max(s.y, 60)}px) translate(-50%,-100%)`;
        continue;
      }
    }
    if (el.style.display !== 'none') el.style.display = 'none';
  }
}
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.05); last = now;
  if (!frozen) { if (hitstop > 0) hitstop -= dt; else update(dt); }
  updateCamera(frozen ? 0 : dt);
  renderer.render(scene, camera);
  updateBubbles();
}

/* ============ 剧情 ============ */
async function talk(e, lines, abort = () => false, dur = 2.7) {
  for (const l of lines) {
    if (abort()) return;
    say(e, l, dur);
    const t = time + dur; await until(() => time >= t || abort());
  }
}
async function story() {
  await until(() => started);
  // —— 任务 1 · 护士站
  setHint('👉 用摇杆在医院里走走，去护士站看看'); setMark(e1.g);
  await until(() => dist(P, e1) < 4.6);
  e1.active = true; const ko1 = () => e1.ko;
  setHint('👂 有位家属找「前台」……');
  await talk(e1, e1.lines, ko1);
  if (!e1.ko) { say(P, '……这里是医院，不是酒店。', 2.2); const t = time + 2.2; await until(() => time >= t || e1.ko); }
  if (!e1.ko) { e1.chatter = true; e1.lineI = 1; setHint('👊 走到他面前，连按【出拳】打 3 下'); }
  await until(ko1);
  setHint('✨ 安静了'); await wait(1.3);
  say(P, '退房请往这边走～', 2.4); await wait(2.6);

  // —— 任务 2 · 走廊
  setHint('👉 去走廊看看，好像有人在直播'); setMark(e2.g);
  await until(() => dist(P, e2) < 5);
  e2.active = true; setHint('👂 禁烟牌下面有人在抽烟直播……');
  await talk(e2, e2.lines);
  e2.chatter = true; extAvailable = true; setMark(ext, 1.4);
  setHint('🧯 去墙边拿起灭火器（【拿起】）');
  await until(() => holding);
  setMark(e2.g); setHint('🧯 按住【使用】对他喷！');
  await until(() => e2.ko);
  setHint('✨ 空气清新了'); await wait(1.2);
  dropExt(); say(P, '烟雾报警解除。', 2.4); await wait(2.6);

  // —— 任务 3 · 病房
  setHint('👉 去病房看看，铃又响了'); setMark(e3.g, 3.0);
  await until(() => P.g.position.x > 11);
  e3.active = true; e3.chatter = true; e3.lineI = -1; e3.pushCd = 2.5;
  setHint('👂 大哥凌晨按铃 20 次，只为抢靠窗床位……');
  await wait(5.4);
  if (!e3.ko) setHint('🤼 靠近他，按【抓/摔】来个过肩摔！');
  await until(() => e3.ko);
  setMark(null); setHint('✨ 床位安排好了'); await wait(1.4);
  say(P, '靠窗床位，给您安排上了。', 2.6); await wait(2.8);

  // —— 结尾彩蛋
  senior.g.visible = true; setMark(senior.g); setHint('👉 回护士站看看');
  await until(() => dist(P, senior) < 4.6);
  setMark(null); setHint('😌 师姐伸了个懒腰……');
  senior.stretch = true; senior.t = 0; say(senior, '今天真清静啊～', 2.6);
  await wait(2.6);
  alarmOn = true; $('alarm').classList.add('on'); sfx.alarm(); sfx.ding(); setHint('🚨 呼叫铃：全！部！响！了！');
  forceYaw = Math.PI / 2; addShake(0.4);
  const cols = [0xf2a03d, 0x8a63d2, 0x3f9d5a, 0xe86a6a, 0x4aa3df, 0xd9b44a, 0x7bc8a4, 0xc77dd6, 0x8892a0, 0xff8c5a];
  const yells = ['护士！！', '我先按的铃！', '换床！', '拖鞋呢？'];
  for (let i = 0; i < 10; i++) {
    const c = makePerson({ shirt: cols[i], pants: 0x4a5568, angry: true, bald: i % 3 === 0, scale: rand(0.95, 1.15) });
    c.g.position.set(3 + i * 0.75, 0, rand(-1.5, 1.5)); c.speed = rand(5.5, 7); c.stop = 1.4 + i * 0.22; c.walk = rand(0, 6);
    crowd.push(c); if (i < 4) say(c, yells[i], 9);
  }
  await wait(0.9);
  say(P, '谁让你说的！！', 9);
  await wait(1.3);
  frozen = true;   // 画面定格
  $('fade').classList.add('on');
  setTimeout(() => { $('end').classList.add('on'); hintEl.textContent = ''; ui.style.display = 'none'; $('alarm').classList.remove('on'); }, 1300);
}

/* ============ 启动 ============ */
const intro = $('intro');
intro.addEventListener('pointerdown', e => {
  e.preventDefault(); if (started) return;
  initAudio(); sfx.ding(); setTimeout(() => sfx.ding(), 700);
  started = true; intro.classList.add('off');
});
$('again').addEventListener('pointerdown', () => location.reload());
window.__dbg = { P, e1, e2, e3, tp: (x, z) => P.g.position.set(x, 0, z) };
story();
requestAnimationFrame(frame);
