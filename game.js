import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from './vendor/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from './vendor/addons/utils/BufferGeometryUtils.js';
import { toonFrom, addOutline, outlineGroup, toonifyChar, setFace, faceTex, STYLE, healSeams } from './toon.js?v=700';   // v5 卡通渲染；v6 主角换成自带贴图的 nurse_hy.glb
import { L, getLang, setLang } from './i18n.js?v=700';                                                                        // v6.5 中 / 英双语字典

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
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MOBILE ? 1.5 : 2));   // v6.0.1：手机降到 1.5，省显存                 // v4.3：手机也放开到 2
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping;                                        // v5：卡通渲染不压色，粉彩色才干净
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe9f0f2);
scene.fog = new THREE.Fog(0xe9f0f2, 11, 38);                                        // v7：冷白轻雾（原奶油色），远处泛浅蓝灰，空气更通透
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

/* ============ v6.5 按键图标（同一套白色线条图标，48×48，stroke 3）+ 双语 ============ */
const ICONS = {
  atk: '<path d="M11 23a3.5 3.5 0 0 1 7 0 3.5 3.5 0 0 1 7 0 3.5 3.5 0 0 1 7 0 3.5 3.5 0 0 1 7 0v8c0 6.5-4.5 10.5-11 10.5h-5c-5 0-8-3.5-8-8z"/><path d="M18 23v4M25 23v4M32 23v4"/><path d="M11 30h9a3 3 0 0 0 0-6h-4"/>',
  kick: '<circle cx="13" cy="9" r="4.2"/><path d="M14 14l3 13M17 27l-4 15M17 27l22-6M39 21l3-4M15 18l-7 6M16 17l9-4"/><path d="M33 29h9M30 34h8" stroke-width="2.4" opacity=".75"/>',
  flurry: '<circle cx="33" cy="12" r="5"/><circle cx="37" cy="24" r="5"/><circle cx="33" cy="36" r="5"/><path d="M7 12h17M11 24h17M7 36h17"/>',
  throw: '<circle cx="17" cy="24" r="4"/><path d="M17 28v9M17 37l-5 8M17 37l5 8M17 30l-6-9M17 30l8-8"/><circle cx="33" cy="9" r="4"/><path d="M28 10 12 14M12 14 4 9M12 14 5 19"/><path d="M38 16c5 7 4 15-2 21M40 31l-4.5 6.5-2.5-7.5"/>',
  dodge: '<circle cx="29" cy="9" r="4.2"/><path d="M28 14l-4 14M24 28l-6 14M24 28l7 13M27 18l8 5M26 18l-7 3"/><path d="M6 17h9M4 25h10M7 33h8" stroke-width="2.4" opacity=".75"/>',
  go: '<path d="M6 24h30M26 13l11 11-11 11"/>',
  ext: '<rect x="16" y="16" width="14" height="27" rx="5"/><path d="M21 16v-5h5v5M26 11l7-3M29 13c7 0 9 5 9 12"/><path d="M19 26h8"/>',
};
const svgIc = k => `<svg viewBox="0 0 48 48">${ICONS[k]}</svg>`;
for (const el of document.querySelectorAll('[data-ic]')) el.innerHTML = svgIc(el.dataset.ic);
// 提示里的 emoji 按键名 → 换成和按钮同一套的小图标
const HINT_IC = [['👊👊👊', 'flurry'], ['👊', 'atk'], ['🦵', 'kick'], ['💨', 'dodge'], ['🧯', 'ext'], ['🤸', 'throw'], ['👉', 'go']];
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function iconize(s) { let h = esc(s); for (const [e, k] of HINT_IC) h = h.split(e).join(`<i class="ic">${svgIc(k)}</i>`); return h; }
const langHooks = [];
function applyLang() {
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = L(el.dataset.i18n);
  for (const b of document.querySelectorAll('#lang b')) b.classList.toggle('on', b.dataset.l === getLang());
  document.title = getLang() === 'en' ? 'Gentle Nurse' : '温柔护士';
  for (const f of langHooks) f();
}
setLang(getLang()); applyLang();
$('lang').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); setLang(getLang() === 'zh' ? 'en' : 'zh'); applyLang(); });

/* ============ 灯光（v5 卡通）：暖色主光 + 偏蓝紫的环境光（暗部发冷） ============ */
const HEMI_SKY = 0xf2f7fb;
const hemi = new THREE.HemisphereLight(HEMI_SKY, 0xd9e3e4, 1.68);        // v7：冷色医院 —— 天光冷白、地面反光浅青灰（原暖粉）
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff6ec, 1.46);                // v7：主光收成近中性略暖，人物肤色不被冷环境光染灰
sun.castShadow = true;
sun.shadow.mapSize.set(MOBILE ? 1024 : 2048, MOBILE ? 1024 : 2048);   // v6.0.1：触屏设备阴影贴图 1024                                                // v4.3：护士身上的阴影要细，统一 2048
Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 20 });
sun.shadow.bias = -0.0015; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
// v4.3：跟着小护士的轮廓柔光（在她身后上方、镜头对面），只为把头发/肩膀的边勾出来
const rim = new THREE.SpotLight(0xfff0e4, 0, 4.2, 0.5, 1, 1.6);
scene.add(rim, rim.target);

/* ============ 音效（WebAudio 合成） ============ */
let ac = null, noiseBuf = null, sprayGain = null, out = null;
// v6.2 总线：高频搁架（压掉手机外放最刺耳的 4 kHz 以上）→ 压缩器（多个音叠在一起不爆）→ 总音量
function audioBus(ctx) {
  const shelf = ctx.createBiquadFilter(); shelf.type = 'highshelf'; shelf.frequency.value = 4200; shelf.gain.value = -6;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.knee.value = 14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.16;
  const master = ctx.createGain(); master.gain.value = 0.62;
  shelf.connect(comp); comp.connect(master); master.connect(ctx.destination);
  const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = nb.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return { shelf, nb };
}
function initAudio() {
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const bus = audioBus(ac); out = bus.shelf; noiseBuf = bus.nb;
    const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 0.6;
    sprayGain = ac.createGain(); sprayGain.gain.value = 0;
    src.connect(f); f.connect(sprayGain); sprayGain.connect(out); src.start();
    loadSamples();
  } catch (e) { ac = null; }
}
// v6.7：手机切到后台就暂停声音；回来 / 任何一次触摸时把被系统挂起的音频叫醒（iOS 接完电话、切回来常常一直静音）
document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) ac.suspend().catch(() => {}); else if (ac.state !== 'running') ac.resume().catch(() => {}); });
window.addEventListener('pointerdown', () => { if (ac && ac.state !== 'running' && !document.hidden) ac.resume().catch(() => {}); }, { capture: true, passive: true });
function noise(type, f0, f1, vol, dur, q = 1, delay = 0) {
  if (!ac) return;
  const t = ac.currentTime + delay, s = ac.createBufferSource(); s.buffer = noiseBuf;
  const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random() * 0.5, dur + 0.05);
}
function tone(type, f0, f1, vol, dur, delay = 0) {
  if (!ac) return;
  const t = ac.currentTime + delay, o = ac.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
}
// v6.2 人声（非语言）：锯齿波声带 + 两个共振峰带通 = 「呃 / 哎哟 / 啊—— / 哼」这类嗓音；pts 是音高走向 [[时间比例, 音高倍数], ...]
function vox(f0, pts, dur, vol, o = {}) {
  if (!ac) return;
  const t = ac.currentTime + (o.delay || 0), osc = ac.createOscillator(); osc.type = o.wave || 'sawtooth';
  osc.frequency.setValueAtTime(f0 * pts[0][1], t);
  for (let i = 1; i < pts.length; i++) osc.frequency.linearRampToValueAtTime(f0 * pts[i][1], t + dur * pts[i][0]);
  if (o.vib) { const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = o.vibF || 7; lg.gain.value = f0 * o.vib; l.connect(lg); lg.connect(osc.frequency); l.start(t); l.stop(t + dur + 0.05); }
  const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.02, dur * 0.25)); g.gain.setValueAtTime(vol, t + dur * 0.55); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  const F = o.form || [700, 1150], F2 = o.form2;
  for (let i = 0; i < F.length; i++) {
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = o.q || 4; bp.frequency.setValueAtTime(F[i], t); if (F2) bp.frequency.linearRampToValueAtTime(F2[i], t + dur);
    const fg = ac.createGain(); fg.gain.value = i ? 0.55 : 1; osc.connect(bp); bp.connect(fg); fg.connect(g);
  }
  g.connect(out); osc.start(t); osc.stop(t + dur + 0.03);
  if (o.breath) noise('bandpass', F[0] * 1.8, F[0], vol * o.breath, dur * 0.8, 1.2, o.delay || 0);
}
// v6.3 说话 = 打字机逐字出现 + 每个字一声短促的 blip（动森 / 塞尔达那种「乱语」）：每个角色固定音色和音高，柔和的拨弦 / 元音类短音，和打斗声不是一个体系
//   f 基频 · w 波形 · h 二次泛音（越大越亮）· husk 气声（沙哑）· v 音量
const SPEAK = { nurse: { f: 660, w: 'sine', h: 0.3 }, senior: { f: 554, w: 'sine', h: 0.18 }, e1: { f: 784, w: 'triangle', h: 0.5 }, bgf: { f: 622, w: 'sine', h: 0.35 },
  m1: { f: 330, w: 'triangle', h: 0.15 }, m2: { f: 392, w: 'triangle', h: 0.15 }, e2: { f: 262, w: 'triangle', h: 0.1, husk: 0.25 }, e3: { f: 147, w: 'triangle', h: 0.45, v: 1.25 },
  patient: { f: 220, w: 'triangle', h: 0.05, husk: 0.7 }, bgm: { f: 294, w: 'triangle', h: 0.12 } };
const BLIP_STEP = [1, 1, 1.035, 0.966];
function blip(c, ch, loud) {
  if (!ac) return;
  const v = SPEAK[c.kind] || SPEAK.bgm, t = ac.currentTime, f = v.f * (c.pitchK || 1) * BLIP_STEP[ch.charCodeAt(0) & 3];
  const vol = (loud ? 0.21 : 0.15) * (v.v || 1), dur = loud ? 0.09 : 0.06;
  const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.001, t + dur); g.connect(out);
  const o = ac.createOscillator(); o.type = v.w; o.frequency.setValueAtTime(f * (loud ? 1.04 : 1.02), t); o.frequency.exponentialRampToValueAtTime(f, t + 0.02); o.connect(g); o.start(t); o.stop(t + dur + 0.02);
  if (v.h) { const o2 = ac.createOscillator(), g2 = ac.createGain(); o2.type = 'sine'; o2.frequency.value = f * 2; g2.gain.value = v.h * (loud ? 1.3 : 1); o2.connect(g2); g2.connect(g); o2.start(t); o2.stop(t + dur + 0.02); }
  if (v.husk) noise('bandpass', f * 4, f * 3, vol * v.husk, dur, 1.2);
}
// v6.3 采样音效（CC0，见 CREDITS.md）：有采样就播采样，没有（或还没解码完）就回退到合成音
const SMP_FILES = { punch: ['punch0.mp3', 'punch1.mp3', 'punch2.mp3', 'punch3.mp3'], heavy: ['heavy0.mp3', 'heavy1.mp3', 'heavy2.mp3'], kick: ['kick0.mp3', 'kick1.mp3', 'kick2.mp3'], thump: ['thump0.mp3', 'thump1.mp3'],
  slam: ['slam0.mp3', 'slam1.mp3'], wood: ['wood0.mp3', 'wood1.mp3', 'wood2.mp3'], block: ['block0.mp3', 'block1.mp3'], step: ['step0.mp3', 'step1.mp3', 'step2.mp3'], grab: ['grab0.mp3', 'grab1.mp3'] };
const SMP = {};
function loadSamples() {
  for (const k in SMP_FILES) SMP_FILES[k].forEach((f, i) => fetch('./assets/sfx/' + f).then(r => r.arrayBuffer()).then(b => new Promise((res, rej) => ac.decodeAudioData(b, res, rej))).then(buf => { (SMP[k] = SMP[k] || [])[i] = buf; }).catch(() => {}));
}
function smp(name, vol = 1, rate = 1, delay = 0) {
  const L = SMP[name]; if (!ac || !L) return false; const b = L[Math.floor(Math.random() * L.length)]; if (!b) return false;
  const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = vol; s.connect(g); g.connect(out); s.start(ac.currentTime + delay); return true;
}
// 每类人物的嗓音（只用于打斗：受击、发力、被摔飞、倒地）：f = 基频（男低女高、老人偏高发颤、大块头最低），fm = 共振峰倍数（女声 / 小个子声道短 → 更亮）
const VOICE = { nurse: { f: 330, fm: 1.22 }, senior: { f: 262, fm: 1.18 }, e1: { f: 205, fm: 1.12 }, bgf: { f: 235, fm: 1.15 }, m1: { f: 124, fm: 1 }, m2: { f: 160, fm: 1.05 },
  e2: { f: 138, fm: 1 }, e3: { f: 88, fm: 0.9 }, patient: { f: 152, fm: 1.02, old: 1 }, bgm: { f: 116, fm: 0.98 } };
function voice(c, type, delay = 0) {
  if (!ac || !c) return;
  const v = VOICE[c.kind] || VOICE.bgm, now = ac.currentTime;
  if (type === 'grunt') { if (c.voxT && now - c.voxT < 0.2) return; }
  c.voxT = now;
  const f = v.f * (c.pitchK || 1) * rand(0.96, 1.04), k = v.fm, o = { delay, vib: v.old ? 0.03 : 0, vibF: 9 };
  switch (type) {
    case 'grunt': vox(f, [[0, 1.25], [0.3, 1.1], [1, 0.78]], 0.13, 0.36, { ...o, form: [520 * k, 1050 * k], breath: 0.25 }); break;                 // 受击闷哼「呃」
    case 'ouch': vox(f, [[0, 1.15], [1, 1.55]], 0.11, 0.4, { ...o, form: [820 * k, 1500 * k] });                                                   // 「哎·哟」
      vox(f, [[0, 1.5], [1, 0.85]], 0.2, 0.4, { ...o, delay: delay + 0.1, form: [620 * k, 1000 * k], form2: [420 * k, 800 * k] }); break;
    case 'scream': vox(f, [[0, 1.3], [0.25, 2.1], [0.7, 1.9], [1, 1.2]], 0.62, 0.36, { ...o, vib: 0.035, vibF: 11, form: [880 * k, 1450 * k], q: 3 }); break;   // 被摔飞「啊——」
    case 'oof': vox(f, [[0, 1.0], [1, 0.55]], 0.2, 0.4, { ...o, form: [420 * k, 800 * k], breath: 0.5 }); break;                                    // 倒地「呜」
    case 'hah': vox(f, [[0, 1.5], [1, 1.15]], 0.1, 0.34, { ...o, form: [850 * k, 1400 * k], breath: 0.5 }); break;                                    // 发力「哈」
    case 'eh': vox(f, [[0, 1.0], [1, 1.8]], 0.16, 0.36, { ...o, form: [560 * k, 1700 * k] }); break;                                                 // 被抓住「诶？」
    case 'cough': for (const d of [0, 0.16]) { noise('bandpass', 1500 * k, 700 * k, 0.28, 0.07, 1.4, delay + d); vox(f, [[0, 1.4], [1, 0.9]], 0.07, 0.35, { ...o, delay: delay + d, form: [650 * k, 1300 * k] }); } break;
  }
}
const sfx = {
  whoosh: () => noise('bandpass', 500, 1500, 0.7, 0.08),
  // 挥拳破风：普攻短促，重击低而长
  swing: h => noise('bandpass', h ? 380 : 700, h ? 1100 : 1900, h ? 1.2 : 0.8, h ? 0.16 : 0.08, 1.2),
  // 拳肉闷响：低通噪声 + 中频三角波（手机喇叭放不出 100 Hz 以下，所以主体放在 150–350 Hz）+ 一点脆响
  punch: n => { if (smp('punch', 0.55, 0.95 + (n % 3) * 0.05)) { tone('sine', 150, 60, 0.3, 0.09); return; } noise('lowpass', 1100 + (n % 3) * 150, 260, 0.5, 0.07); tone('triangle', 330 + (n % 2) * 40, 150, 0.4, 0.07); tone('sine', 150, 60, 0.45, 0.09); noise('bandpass', 2000, 1400, 0.14, 0.02, 2); },
  heavy: () => { if (smp('heavy', 0.85, rand(0.9, 1.0))) { tone('sine', 110, 40, 0.5, 0.22); return; } noise('lowpass', 1400, 160, 0.75, 0.16); tone('triangle', 260, 90, 0.6, 0.16); tone('sine', 110, 40, 0.7, 0.22); noise('bandpass', 2400, 1200, 0.22, 0.03, 2); },
  // 连环拳：每一拳音高往上爬
  flurry: i => { if (smp('punch', 0.45, 1.05 + i * 0.035)) { tone('triangle', 300 + i * 36, 170 + i * 18, 0.2, 0.05); return; } noise('lowpass', 1200 + i * 130, 300, 0.6, 0.055); tone('triangle', 300 + i * 36, 170 + i * 18, 0.6, 0.06); noise('bandpass', 2200, 1600, 0.3, 0.018, 2); },
  // 破防 / 拍开的脆响
  clap: () => { noise('bandpass', 2200, 1400, 1.4, 0.07, 2); noise('highpass', 3400, 2600, 0.3, 0.03); tone('triangle', 1400, 700, 0.3, 0.05); },
  // 寸劲重低音
  cun: () => { tone('sine', 95, 28, 0.9, 0.7); tone('triangle', 210, 60, 0.6, 0.3); noise('lowpass', 800, 90, 0.85, 0.35); noise('bandpass', 2200, 900, 0.2, 0.05, 2); },
  slam: () => { if (smp('slam', 1.0, 0.8)) { smp('kick', 0.8, 0.7); tone('sine', 100, 30, 0.8, 0.5); noise('lowpass', 500, 90, 0.5, 0.35); return; } noise('lowpass', 900, 100, 0.95, 0.4); tone('sine', 100, 30, 0.9, 0.5); tone('triangle', 230, 70, 0.6, 0.3); noise('bandpass', 2600, 1300, 0.18, 0.1, 3, 0.06); },
  thump: () => { if (smp('thump', 0.9, rand(0.85, 1))) { tone('sine', 90, 40, 0.35, 0.2); return; } noise('lowpass', 600, 110, 0.5, 0.2); tone('triangle', 200, 80, 0.4, 0.18); tone('sine', 90, 40, 0.4, 0.2); },
  warn: () => { tone('triangle', 880, 880, 0.1, 0.08); tone('triangle', 1175, 1175, 0.1, 0.1, 0.09); },
  ding: () => { tone('sine', 1320, 1320, 0.2, 0.7); tone('sine', 1056, 1056, 0.2, 0.9, 0.28); },
  // 木人桩「笃笃」：短促的木鱼声
  wood: n => { if (smp('wood', 0.75, 1.0 + (n % 3) * 0.06)) return; tone('triangle', 620 - (n % 3) * 70, 420, 0.5, 0.05); tone('sine', 310, 250, 0.4, 0.07); noise('bandpass', 1100, 800, 0.5, 0.035, 6); },
  kick: big => { if (smp('kick', big ? 0.9 : 0.7, big ? 0.88 : 1.04)) { tone('sine', 120, 42, big ? 0.6 : 0.4, 0.14); if (big) smp('heavy', 0.5, 0.8); return; } noise('lowpass', big ? 900 : 700, 140, big ? 0.9 : 0.75, big ? 0.16 : 0.12); tone('triangle', big ? 240 : 280, 90, 0.5, 0.13); tone('sine', 120, 42, 0.7, 0.14); noise('bandpass', 1800, 1000, big ? 0.3 : 0.18, 0.03, 2); },
  block: () => { if (smp('block', 0.5, rand(1.05, 1.2))) { tone('sine', 220, 120, 0.3, 0.08); return; } noise('bandpass', 2800, 1900, 0.3, 0.05, 3); tone('triangle', 1250, 640, 0.16, 0.06); tone('sine', 220, 120, 0.4, 0.08); },
  // 过肩摔三段：抓（布料一紧）→ 起（由低到高的风声 + 上扬的劲）→ 落地用 slam
  grab: () => { if (smp('grab', 0.9, 1.1)) { tone('triangle', 220, 150, 0.25, 0.08); return; } noise('bandpass', 1300, 600, 0.7, 0.09, 1); tone('triangle', 220, 150, 0.4, 0.08); },
  lift: () => { noise('bandpass', 300, 1500, 0.9, 0.34, 1.5); tone('triangle', 150, 340, 0.3, 0.32); },
  // 闪避风声：一进一出
  dodge: () => { noise('bandpass', 500, 2000, 0.6, 0.12, 1.3); noise('bandpass', 2000, 700, 0.4, 0.14, 1.3, 0.1); },
  // 完美闪避「叮」
  perfect: () => { tone('sine', 1568, 1568, 0.22, 0.5); tone('sine', 2349, 2349, 0.12, 0.6, 0.05); tone('triangle', 3136, 3136, 0.04, 0.25, 0.02); },
  pick: () => { noise('bandpass', 1800, 900, 0.3, 0.08); tone('triangle', 300, 200, 0.2, 0.1); },
  clatter: () => { noise('bandpass', 2400, 1300, 1.2, 0.12, 3); tone('triangle', 900, 500, 0.12, 0.05); },
  hiss: () => { noise('bandpass', 2800, 1100, 0.9, 0.38, 1.2); },                       // 烟头被喷灭「嗤——」
  alarm: () => { for (let i = 0; i < 8; i++) tone('triangle', i % 2 ? 620 : 830, i % 2 ? 620 : 830, 0.16, 0.3, i * 0.32); },
  // v6.3 结尾过场：人群跑过来的脚步轰隆 / 定格的一声「锵」/ 大回旋踢的破风 / 人飞走变成星星的「叮」
  stampede: () => { if (SMP.step) { for (let i = 0; i < 22; i++) { const d = i * 0.08 + Math.random() * 0.03; smp('step', 0.2 + i * 0.015, rand(0.8, 1.1), d); if (i % 3 === 0) tone('sine', 110, 55, 0.2 + i * 0.012, 0.09, d); } return; } for (let i = 0; i < 16; i++) { const d = i * 0.105 + Math.random() * 0.03, v = 0.2 + i * 0.022; noise('lowpass', 420, 120, v, 0.09, 1, d); tone('sine', 120, 60, v * 0.8, 0.08, d); } },
  sting: () => { noise('bandpass', 3000, 1800, 0.5, 0.05, 2); tone('triangle', 1480, 1480, 0.2, 0.5); tone('triangle', 1976, 1976, 0.12, 0.6, 0.02); tone('sine', 196, 98, 0.5, 0.35); },
  bigswing: () => { noise('bandpass', 260, 1900, 1.3, 0.3, 1.1); noise('bandpass', 1900, 500, 0.7, 0.22, 1.2, 0.24); },
  boom: () => { smp('heavy', 1.0, 0.62); smp('slam', 0.9, 0.6, 0.03); tone('sine', 82, 24, 1.0, 1.1); tone('triangle', 180, 45, 0.7, 0.5); noise('lowpass', 1200, 70, 1.0, 0.7); noise('bandpass', 2600, 900, 0.3, 0.12, 2); noise('lowpass', 500, 90, 0.5, 0.9, 1, 0.25); },
  twinkle: i => { tone('sine', 1760 + i * 180, 1760 + i * 180, 0.1, 0.35); tone('sine', 2637 + i * 180, 2637 + i * 180, 0.05, 0.4, 0.04); },
  stamp: () => { noise('lowpass', 700, 120, 0.7, 0.14); tone('sine', 130, 55, 0.6, 0.16); tone('triangle', 660, 660, 0.12, 0.6, 0.05); tone('triangle', 990, 990, 0.08, 0.7, 0.07); },
  spray: on => { if (ac && sprayGain) sprayGain.gain.setTargetAtTime(on ? 0.2 : 0, ac.currentTime, 0.04); },
};
// 自测用：把某个音效离线渲染出来量峰值 / 均方根 / 高频占比（tools/shots_v62.mjs audio）
async function audioProbe(fn, dur = 1.0) {
  const live = [ac, out, noiseBuf], ctx = new OfflineAudioContext(1, Math.ceil(44100 * dur), 44100), bus = audioBus(ctx);
  ac = ctx; out = bus.shelf; noiseBuf = bus.nb;
  try { fn(); } finally { [ac, out, noiseBuf] = live; }
  const d = (await ctx.startRendering()).getChannelData(0); let pk = 0, sq = 0, hi = 0, prev = 0, n = 0;
  for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > pk) pk = a; if (a > 0.003) { sq += d[i] * d[i]; const h = d[i] - prev; hi += h * h; n++; } prev = d[i]; }
  return { peak: +pk.toFixed(3), rms: +(n ? Math.sqrt(sq / n) : 0).toFixed(3), bright: +(sq ? Math.sqrt(hi / sq) : 0).toFixed(2), ms: Math.round(n / 44.1) };
}

/* ============ 贴图 ============ */
const manager = new THREE.LoadingManager();
manager.onProgress = (_u, n, total) => {
  const p = Math.round(n / total * 100);
  $('loadT').textContent = `${L('正在进入医院…')} ${p}%`; $('loadB').style.width = p + '%';
};
const texLoader = new THREE.TextureLoader(manager);
function loadTex(file, srgb, dir = 'tex', onLoad) {
  const t = texLoader.load(`./assets/${dir}/` + file, onLoad, undefined, () => {});
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// v6.6：场景里的文字贴图跟语言走 —— 每张都记下怎么画，切语言时用同一块画布重画（英文用 o.en，没有就查字典），字太宽自动缩小
const bilTex = [];
function textTex(text, o = {}) {
  const w = o.w || 512, h = o.h || 128;
  const draw = x => {
    const s = getLang() === 'en' ? (o.en || L(text)) : text;
    x.clearRect(0, 0, w, h); x.fillStyle = o.bg || '#2b3138'; x.fillRect(0, 0, w, h);
    if (o.border) { x.strokeStyle = o.border; x.lineWidth = 8; x.strokeRect(4, 4, w - 8, h - 8); }
    let size = o.size || Math.round(h * 0.56);
    const font = () => `${o.weight || 'bold'} ${size}px ${getLang() === 'en' ? '"Helvetica Neue",Arial,' : ''}${FONT}`;
    x.font = font(); while (size > 10 && x.measureText(s).width > w - (o.border ? 28 : 16)) { size -= 2; x.font = font(); }
    x.fillStyle = o.fg || '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(s, w / 2, h / 2 + 2);
  };
  const t = canvasTex(w, h, draw); t._redraw = () => { draw(t.image.getContext('2d')); t.needsUpdate = true; }; bilTex.push(t); return t;
}
langHooks.push(() => { for (const t of bilTex) t._redraw(); });

/* ============ 场景搭建：合批几何体 ============ */
// v5：全部卡通材质（3 阶渐变），粉彩配色；不再用写实照片贴图
const std = (color, _rough = 0.7, _metal = 0, extra = {}) => toonFrom({ color, ...extra });
const coolTex = (f, rep = 1) => { const t = loadTex(f, true, 'gen_toon'); if (rep !== 1) t.repeat.set(rep, rep); return t; };
const WALL_TEX = coolTex('wall_cool.jpg'), WOOD_TEX = coolTex('wood_cool.jpg');
const M = {
  // v7 色板（冷色医院，塞尔达式柔和卡通）：冷白灰泥墙 / 薄荷墙裙 / 青绿扶手带 / 雾蓝门 / 浅白蜡木 / 冷灰蓝地砖；粉色只留在护士和少量点缀
  // 原 v6 暖色板见 _work/night_backup/game.js
  plaster: std(0xf5f9fa, 0, 0, { map: WALL_TEX }), floor: std(0xe4edf0, 0, 0, { map: coolTex('floor_cool.jpg') }),     // 手绘冷灰蓝方砖，一张图 4×4 块
  wood: std(0xf2e6d4, 0, 0, { map: WOOD_TEX }), white: std(0xf7fafa), cream: std(0xe7eeee), rail: std(0xf6f9f9),
  teal: std(0x6cc4b4), skirt: std(0x9db3ba), dado: std(0xd3ebe3, 0, 0, { map: WALL_TEX }),
  metal: std(0xd5dde1), dark: std(0x5d6870), black: std(0x3b4248),
  seat: std(0x7fbfd0), sheet: std(0xfafcfd), blanket: std(0xb8d6ea), curtain: std(0x9fd8cf),
  doorLeaf: std(0xffffff, 0, 0, { map: coolTex('door_cool.jpg') }), glass: std(0xb4dcea), red: std(0xee6f63), green: std(0x8fcf9e),
  pot: std(0xd9d2c4), paper: std(0xfdfefe), blueBox: std(0x93c2e2), folder: std(0xf2a4b8),
  panel: new THREE.MeshBasicMaterial({ color: 0xf6fbff, toneMapped: false, fog: false }),
  ceiling: new THREE.MeshBasicMaterial({ color: 0xf6f9fa }),
  glow: new THREE.MeshBasicMaterial({ color: 0xe8f4ff, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
};
M.ceiling.map = coolTex('ceiling_cool.jpg');                         // v7：手绘矿棉板（斑点 + 倒角亮边），原来是纯色方格
M.curtain.side = THREE.DoubleSide;

M.glow.map = canvasTex(64, 64, (x, w, h) => {
  const g = x.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
});

const batches = new Map(), COL = [], WALL_COL = [], camBlock = [];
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
  if (mat === M.plaster || mat === M.dado) uvBox(g, w, h, d, 3.2); else if (mat === M.wood) uvBox(g, w, h, d, 1.2); else if (mat === M.curtain) uvBox(g, w, h, d, 1);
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
  const m = lit ? new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: lit === true ? 0xffffff : lit }) : toonFrom({ map: tex, roughness: 0.6 });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  p.position.set(x, y, z); p.rotation.y = ry; scene.add(p); return p;
}

// v3 标识图集（signs.jpg，2×3）：按格子裁 UV；坐标是 1200×800 下量的像素
const SIGN_TEX = loadTex('signs.jpg', true, 'gen'), BOARD_TEX = loadTex('board_cartoon.png', true, 'gen');
SIGN_TEX.anisotropy = BOARD_TEX.anisotropy = 8;
const SIGN_CELL = { nosmoke: [18, 78, 590, 298], station: [610, 78, 1183, 298], ward: [14, 335, 590, 532], exit: [610, 333, 1185, 533], treat: [14, 572, 590, 748], doctor: [610, 572, 1183, 748] };
const SIGN_MAT = [new THREE.MeshBasicMaterial({ map: SIGN_TEX, toneMapped: false, color: 0xd6d6d6 }), new THREE.MeshBasicMaterial({ map: SIGN_TEX, toneMapped: false })];
// v6.7.1: Draw complete English surfaces, never leave baked-in Chinese captions.
function englishSigns() {
  return canvasTex(1200, 800, (x) => {
    x.fillStyle = '#f6f6f3'; x.fillRect(0, 0, 1200, 800);
    const labels = { nosmoke: 'NO SMOKING', station: 'NURSE STATION ↑', ward: 'WARDS 1–12 →', exit: 'EXIT →', treat: 'TREATMENT', doctor: 'DOCTORS’ OFFICE' };
    for (const [key, [x1,y1,x2,y2]] of Object.entries(SIGN_CELL)) {
      const w=x2-x1,h=y2-y1;
      x.fillStyle = key==='exit' ? '#087a35' : ['station','ward'].includes(key) ? '#292e34' : '#eef0f1';
      x.fillRect(x1,y1,w,h); x.strokeStyle='#8e969a'; x.lineWidth=5; x.strokeRect(x1+3,y1+3,w-6,h-6);
      let sz=70; x.font=`bold ${sz}px Arial`;
      while(x.measureText(labels[key]).width>w-36) { sz-=2; x.font=`bold ${sz}px Arial`; }
      x.fillStyle=key==='nosmoke'?'#c51b20':['treat','doctor'].includes(key)?'#17212b':'#fff';
      x.textAlign='center';x.textBaseline='middle';x.fillText(labels[key],(x1+x2)/2,(y1+y2)/2);
    }
  });
}
// The education poster is a bilingual scene prop, not translatable UI.
// Keep the authored copy intact in both languages; never substitute generic advice.
function englishBoard() { return BOARD_TEX; }
const boardMats = []; let SIGN_EN = null, BOARD_EN = null;
function sceneLang() {
  const en = getLang() === 'en';
  if (en && !SIGN_EN) SIGN_EN = englishSigns();
  if (en && !BOARD_EN) BOARD_EN = englishBoard();
  for (const m of SIGN_MAT) { m.map = en ? SIGN_EN : SIGN_TEX; m.needsUpdate = true; }
  for (const m of boardMats) { m.map = en ? BOARD_EN : BOARD_TEX; m.needsUpdate = true; }
}
langHooks.push(sceneLang);
// Apply after scene construction too: initial language selection precedes material creation.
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

const WH = 3.3, WT = 0.24;                       // v6.5：净高 2.8 → 3.3 m（镜头不再老顶天花板），墙厚 0.24 m
const WH0 = 2.8;                                 // 旧层高：结尾人群飞出画面变星星的高度阈值沿用它，结尾节奏不变
const lamps = [], blinkers = [];
const ROOMS = [[-14, -3.5, -2, 5.5], [-2, -2, 26, 2], [12.5, 2.24, 19.5, 9.5]];   // 小地图用
const BED = { x: 18.4, z: [3.7, 5.95, 8.2] };
const CHAIR_HIT = new V3(-7.75, 0.5, -3.02);     // 寸劲把主家属打到这排候诊椅上
const EXT_POS = new V3(5.5, 0, 1.78);

function buildWorld() {
  /* —— 墙：带青绿扶手带 + 踢脚线 —— */
  function wallSeg(ax, c, a, b, sides, hh = WH) {
    const L = b - a, mid = (a + b) / 2;
    if (L <= 0.01) return;
    if (ax === 'x') { bx(M.plaster, L, hh, WT, mid, hh / 2, c); solid(a, c - WT / 2, b, c + WT / 2); }
    else { bx(M.plaster, WT, hh, L, c, hh / 2, mid); solid(c - WT / 2, a, c + WT / 2, b); }
    WALL_COL.push(COL[COL.length - 1]);
    for (const s of sides) {
      const o = s * (WT / 2);
      const strip = (mat, hh, y, dep) => {
        // Decorative strips must stop at every leaf, including closed doors
        // whose collision wall intentionally remains intact.
        const doors = ax === 'x' && Math.abs(c + 2 + WT / 2) < .01 ? [1.5, 11, 18.5, 23.6] :
          ax === 'x' && Math.abs(c - 2 - WT / 2) < .01 ? [3.2, 15, 22.5] : [];
        let spans = [[a, b]];
        for (const x of doors) spans = spans.flatMap(([lo, hi]) =>
          hi <= x - .58 || lo >= x + .58 ? [[lo, hi]] :
          [[lo, Math.min(hi, x - .58)], [Math.max(lo, x + .58), hi]].filter(([l, r]) => r > l));
        for (const [lo, hi] of spans) {
          const len = hi - lo, center = (lo + hi) / 2;
          if (ax === 'x') bx(mat, len, hh, dep, center, y, c + o + s * dep / 2);
          else bx(mat, dep, hh, len, c + o + s * dep / 2, y, center);
        }
      };
      strip(M.rail, 0.24, 0.92, 0.03); strip(M.teal, 0.12, 0.92, 0.045); strip(M.skirt, 0.13, 0.065, 0.02);
      strip(M.dado, 0.67, 0.465, 0.008);                               // v6：扶手带以下刷一层很淡的薄荷绿墙裙
    }
  }
  function wallRun(ax, c, a, b, sides, gaps = []) {
    let cur = a;
    // v6.5：有门洞的墙，门洞上沿以上做成一整块（原来是门洞两侧的墙 + 门洞上方的补块拼起来，接缝的描边在门上方竖着露出来 = 穿模线）
    const hh = gaps.length ? 2.1 : WH;
    if (gaps.length && ax === 'x') bx(M.plaster, b - a, WH - 2.1, WT, (a + b) / 2, 2.1 + (WH - 2.1) / 2, c);
    for (const [g1, g2] of gaps) { wallSeg(ax, c, cur, g1, sides, hh); cur = g2; }
    wallSeg(ax, c, cur, b, sides, hh);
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
    const hz = new THREE.PlaneGeometry(w + 1.1, d + 1.1); hz.rotateX(Math.PI / 2); hz.translate(x, WH - 0.03, z); addGeo(M.glow, hz);   // v5：灯周围一圈柔光（代替后处理 bloom，手机省电）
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
    else plane(textTex(label, { w: 256, h: 112, bg: '#e9eef2', fg: '#1d4f8a', size: 46, border: '#1d4f8a', en: { '处置室': 'Procedure', '库房': 'Storage', '开水间': 'Hot Water', '病房 1–3': 'Ward 1–3', '病房 4–6': 'Ward 4–6' }[label] }), 0.42, 0.185, x + 0.86, 1.72, zFace + s * 0.012, s > 0 ? 0 : Math.PI);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), toonFrom({ color: 0x7a1512, roughness: 0.25, emissive: 0xff1500, emissiveIntensity: 0 }));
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
    const Y = 2.85;                                                   // v6.5：层高加了，导向牌也挂高（原 2.42 会挡住越肩镜头）
    bx(M.dark, 0.05, 0.38, wide, x, Y, z); for (const o of [-1, 1]) cy(M.metal, 0.008, 0.008, WH - Y - 0.19, x, (WH + Y + 0.19) / 2, z + o * (wide / 2 - 0.15));   // 吊杆一直连到吊顶
    sign(a, wide - 0.04, x - 0.027, Y, z, -Math.PI / 2); sign(b, wide - 0.04, x + 0.027, Y, z, Math.PI / 2);
  }
  hang(1.2, 0, 'ward', 'station'); hang(12.6, 0, 'ward', 'station');
  bx(M.dark, 1.3, 0.5, 0.05, -8, 2.8, 3.25); for (const o of [-0.5, 0.5]) cy(M.metal, 0.01, 0.01, WH - 3.05, -8 + o, (WH + 3.05) / 2, 3.25);   // v6.5：层高加了，吊牌挂高 + 补上吊杆
  sign('station', 1.24, -8, 2.8, 3.222, Math.PI);

  /* —— 护士站：弧形白台面 + 木纹前挡板 —— */
  const C = { x: -8, z: 6.4, R: 3.0 };
  const arcPt = (deg, r = C.R) => { const t = deg * Math.PI / 180; return [C.x + r * Math.sin(t), C.z - r * Math.cos(t), -t]; };
  for (let i = 0; i < 8; i++) {                                  // v6.5：拿掉最东边一段台面，护士站东侧留出 1 m 宽的入口（可以走进台子里面）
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
      for (const sx of [-0.22, 0.22]) solid(sx - 0.14, -0.28, sx + 0.14, 0.3);     // v6.5：碰撞拆成两小块（旋转后的包围盒不再往外鼓，贴着台面走不会被看不见的墙卡住）
    });
  }
  const onArc = (deg, r, fn) => { const [x, z, ry] = arcPt(deg, r); inFrame(x, z, ry, fn); };
  onArc(22, 3.0, () => {                                            // 抽纸盒
    bx(M.blueBox, 0.24, 0.09, 0.13, 0, 1.145, -0.05); bx(M.paper, 0.1, 0.05, 0.03, 0, 1.2, -0.05);
  });
  onArc(12, 3.02, () => cy(M.paper, 0.055, 0.055, 0.11, 0, 1.155, -0.02, 0, 0, 16));      // 卷纸
  onArc(-4, 2.98, () => { bx(M.folder, 0.31, 0.02, 0.23, 0, 1.11, -0.03, 0.2); bx(M.paper, 0.21, 0.004, 0.29, 0.02, 1.124, -0.03, 0.2); bx(M.metal, 0.1, 0.012, 0.02, 0.02, 1.13, 0.1, 0.2); });
  onArc(-30, 3.0, () => { for (let k = 0; k < 4; k++) bx(k % 2 ? M.folder : M.blueBox, 0.045, 0.3, 0.23, -0.1 + k * 0.055, 1.25, 0); bx(M.metal, 0.26, 0.02, 0.25, -0.02, 1.105, 0); });
  onArc(31, 3.0, () => { bx(M.blueBox, 0.26, 0.12, 0.18, 0, 1.16, 0); bx(M.paper, 0.2, 0.06, 0.12, 0, 1.2, 0); });
  const screenTex = canvasTex(512, 320, (x, w, hh) => {             // v7：护士站显示器 —— 原来是一格格色块，改成像样的护理看板（标题栏、床位列表、状态灯、生命体征曲线）
    const g = x.createLinearGradient(0, 0, 0, hh); g.addColorStop(0, '#16364f'); g.addColorStop(1, '#0d2436'); x.fillStyle = g; x.fillRect(0, 0, w, hh);
    x.fillStyle = '#2a7fb8'; x.fillRect(0, 0, w, 34); x.fillStyle = 'rgba(255,255,255,0.85)'; x.fillRect(14, 12, 120, 10); x.fillRect(w - 90, 12, 70, 10);
    for (let r = 0; r < 7; r++) { const y = 46 + r * 34; x.fillStyle = r % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.10)'; x.fillRect(10, y, 300, 28);
      x.fillStyle = ['#58d68d', '#58d68d', '#f5b041', '#58d68d', '#ec7063', '#58d68d', '#5dade2'][r]; x.beginPath(); x.arc(26, y + 14, 7, 0, 7); x.fill();
      x.fillStyle = 'rgba(220,235,245,0.9)'; x.fillRect(42, y + 9, 46 + (r * 23 % 40), 9); x.fillStyle = 'rgba(160,190,210,0.7)'; x.fillRect(150, y + 9, 70 + (r * 37 % 60), 9); }
    x.strokeStyle = 'rgba(255,255,255,0.15)'; x.lineWidth = 2; x.strokeRect(324, 46, 176, 110); x.strokeRect(324, 166, 176, 120);
    x.strokeStyle = '#58d68d'; x.lineWidth = 3; x.beginPath(); for (let i = 0; i <= 160; i += 4) { const t = i / 160, y = 101 + (i % 40 < 6 ? -26 : i % 40 < 10 ? 18 : 0) * (i % 40 < 10 ? 1 : 0); i ? x.lineTo(332 + i, y) : x.moveTo(332, y); } x.stroke();
    x.strokeStyle = '#5dade2'; x.beginPath(); for (let i = 0; i <= 160; i += 4) { const y = 236 + Math.sin(i / 14) * 18; i ? x.lineTo(332 + i, y) : x.moveTo(332, y); } x.stroke();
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
  bx(M.white, 0.9, 0.9, 0.4, -9.75, 0.45, 5.28); solid(-10.2, 5.05, -9.3, 5.5); bx(M.metal, 0.3, 0.3, 0.3, -9.75, 1.05, 5.28);   // v6.5：小柜子从入口挪到里面，不挡路
  bx(M.dark, 1.3, 0.72, 0.06, -8, 1.75, 5.46);
  plane(textTex('呼叫系统', { w: 256, h: 64, bg: '#23262b', fg: '#9fd0ff', size: 34, en: 'NURSE CALL' }), 0.6, 0.15, -8, 2.0, 5.425, Math.PI);
  { const callTex = canvasTex(520, 288, (x, w, hh) => {             // v7：呼叫面板面板 —— 原来是纯黑底板，改成带圆角边框、灯座和床号的面板（床号只用数字，不涉及文案）
      const g = x.createLinearGradient(0, 0, 0, hh); g.addColorStop(0, '#3a4550'); g.addColorStop(1, '#262e36'); x.fillStyle = g; x.fillRect(0, 0, w, hh);
      x.strokeStyle = '#8fa3b0'; x.lineWidth = 6; x.beginPath(); x.roundRect(6, 6, w - 12, hh - 12, 18); x.stroke();
      x.font = 'bold 20px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle';
      for (let i = 0; i < 12; i++) { const xw = -8.5 + (i % 6) * 0.2, yw = 1.78 - (i >= 6 ? 0.2 : 0), u = (-(xw + 8) + 0.65) / 1.3, v = (2.11 - yw) / 0.72;
        x.fillStyle = '#1b2228'; x.beginPath(); x.roundRect(u * w - 30, v * hh - 30, 60, 60, 10); x.fill(); x.strokeStyle = 'rgba(160,185,200,0.6)'; x.lineWidth = 2; x.stroke();
        x.fillStyle = '#cfe3ef'; x.fillText(String(i + 1), u * w, v * hh + 42); }
    });
    plane(callTex, 1.3, 0.72, -8, 1.75, 5.4285, Math.PI); }
  for (let i = 0; i < 12; i++) {
    const on = i === 2 || i === 5 || i === 9;
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.03), new THREE.MeshBasicMaterial({ color: on ? 0xff2a2a : 0x2f5a3a, toneMapped: false }));
    l.position.set(-8.5 + (i % 6) * 0.2, 1.78 - (i >= 6 ? 0.2 : 0), 5.42); scene.add(l); if (on) blinkers.push(l);
  }
  // 宣传栏、绿植
  // v4.1：宣教栏贴图面原来和金属底框的正面共面（大厅那块完全重合）→ 深度打架出黑白格；贴图面前移 8 mm + polygonOffset
  for (const p of [plane(BOARD_TEX, 1.74, 1.16, -13.977, 1.72, 1.5, Math.PI / 2, 0xdedede), plane(BOARD_TEX, 1.86, 1.24, 4.3, 1.82, -1.977, 0, 0xdedede)]) { boardMats.push(p.material); p.material.polygonOffset = true; p.material.polygonOffsetFactor = -2; p.material.polygonOffsetUnits = -8; }
  bx(M.metal, 0.02, 1.2, 1.78, -13.995, 1.72, 1.5);
  bx(M.metal, 1.9, 1.28, 0.02, 4.3, 1.82, -1.995);
  function plant(x, z) {
    cy(M.pot, 0.2, 0.15, 0.4, x, 0.2, z); solid(x - 0.2, z - 0.2, x + 0.2, z + 0.2);
    for (let i = 0; i < 9; i++) { const g = new THREE.SphereGeometry(0.2, 6, 5); g.scale(0.5, 1.5, 0.22); g.rotateZ(rand(-0.6, 0.6)); g.rotateY(i * 0.7); g.translate(x + Math.sin(i * 0.7) * 0.1, 0.75 + (i % 3) * 0.12, z + Math.cos(i * 0.7) * 0.1); addGeo(M.green, g); }
  }
  plant(-13.5, -3.0);                                              // v6.5：木人桩后面那盆拿掉了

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
  plane(textTex('灭火器', { w: 256, h: 96, bg: '#c8201e', fg: '#fff', size: 56, en: 'EXTINGUISHER' }), 0.4, 0.15, EXT_POS.x + 0.55, 0.62, 1.835, Math.PI);
  plane(textTex('消火栓 119', { w: 256, h: 96, bg: '#fff', fg: '#c8201e', size: 44, en: 'FIRE HOSE 119' }), 0.42, 0.16, EXT_POS.x + 0.55, 1.2, 1.985, Math.PI);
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
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.19, 0.035), toonFrom({ color: 0xdff3ff, transparent: true, opacity: 0.6, roughness: 0.1 }));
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
    plane(textTex(`${i + 1} 床`, { w: 128, h: 64, bg: '#e9eef2', fg: '#1d4f8a', size: 38, en: `Bed ${i + 1}` }), 0.2, 0.1, 19.485, 1.62, z, -Math.PI / 2);
  });
  for (const z of [4.82, 7.07]) {                                               // 青色隔帘 + 轨道
    bx(M.metal, 2.6, 0.03, 0.03, 18.2, 2.3, z); for (const x of [17.0, 19.3]) cy(M.metal, 0.008, 0.008, WH - 2.3, x, (WH + 2.3) / 2, z);
    curtain(19.44, z, 18.5, z, 8);
  }
  bx(M.metal, 0.03, 0.03, 2.2, 16.9, 2.3, 8.3); curtain(16.9, 9.42, 16.9, 8.62, 7);
  ivPole(17.15, 9.05); ivPole(17.2, 4.5);
  // 窗（外面亮天光）
  const sky = canvasTex(512, 256, (x, w, hh) => {                   // v7：手绘天空（原来是渐变 + 灰色方块楼）：柔和蓝天、卷积云、远处淡蓝的楼和树冠
    let sd = 7; const R = () => (sd = sd * 16807 % 2147483647) / 2147483647;
    const g = x.createLinearGradient(0, 0, 0, hh); g.addColorStop(0, '#8fc3ec'); g.addColorStop(0.55, '#c9e4f6'); g.addColorStop(1, '#eef6fa');
    x.fillStyle = g; x.fillRect(0, 0, w, hh);
    for (let i = 0; i < 7; i++) { const cx = R() * w, cy = 30 + R() * 70, s0 = 18 + R() * 22;            // 云：几团叠圆 + 底部压平
      x.fillStyle = 'rgba(255,255,255,0.92)'; for (let k = 0; k < 6; k++) { x.beginPath(); x.arc(cx + (k - 2.5) * s0 * 0.7, cy - Math.sin(k / 5 * Math.PI) * s0 * 0.55, s0 * (0.55 + 0.35 * Math.sin(k / 5 * Math.PI)), 0, 7); x.fill(); }
      x.fillStyle = 'rgba(205,225,240,0.8)'; x.fillRect(cx - s0 * 2.2, cy + s0 * 0.25, s0 * 4.4, 3); }
    for (let i = 0; i < 11; i++) { const bw = 26 + R() * 40, bh = 40 + R() * 70, bx0 = i * 48 - 10 + R() * 12;  // 远处的楼：浅雾蓝，带窗格
      x.fillStyle = i % 2 ? '#b9d0de' : '#c6d9e4'; x.fillRect(bx0, hh - 40 - bh, bw, bh + 40);
      x.fillStyle = 'rgba(255,255,255,0.45)'; for (let wy = hh - 32 - bh; wy < hh - 46; wy += 11) for (let wx = bx0 + 5; wx < bx0 + bw - 6; wx += 9) x.fillRect(wx, wy, 5, 6);
      x.strokeStyle = 'rgba(120,150,170,0.45)'; x.lineWidth = 2; x.strokeRect(bx0, hh - 40 - bh, bw, bh + 40); }
    for (let i = 0; i < 26; i++) { const tx = i * 21 + R() * 10, ty = hh - 18 - R() * 14, r = 12 + R() * 10;   // 近处树冠：薄荷绿两色
      x.fillStyle = i % 3 ? '#8ccfab' : '#76bf98'; x.beginPath(); x.arc(tx, ty, r, 0, 7); x.fill(); }
    x.fillStyle = '#6fb48f'; x.fillRect(0, hh - 12, w, 12);
  });
  plane(sky, 3.6, 1.45, 16.4, 1.72, 9.492, Math.PI, true);
  for (const y of [0.97, 2.47]) bx(M.white, 3.76, 0.07, 0.08, 16.4, y, 9.47);
  for (const x of [14.56, 15.78, 17.02, 18.24]) bx(M.white, 0.06, 1.5, 0.08, x, 1.72, 9.47);
  bx(M.white, 3.8, 0.04, 0.2, 16.4, 0.93, 9.41);
  { const g = new THREE.PlaneGeometry(4.2, 3.2); g.rotateX(-Math.PI / 2); g.translate(16.4, 0.007, 8.1); addGeo(M.glow, g); }
  bx(M.white, 0.22, 0.28, 0.95, 12.62, 2.38, 6.2); bx(M.rail, 0.02, 0.05, 0.85, 12.735, 2.28, 6.2);        // 空调挂机
  bx(M.cream, 0.42, 0.44, 0.42, 13.0, 0.22, 4.2); bx(M.cream, 0.42, 0.45, 0.05, 12.8, 0.66, 4.2, Math.PI / 2); solid(12.78, 3.98, 13.22, 4.42);   // 陪护椅

  sceneLang();

  /* —— 合批 —— */
  for (const [mat, geos] of batches) {
    const mesh = new THREE.Mesh(mergeGeometries(geos, false), mat);
    mesh.receiveShadow = mat !== M.glow && mat !== M.ceiling && mat !== M.panel;
    if (mat === M.glow) mesh.renderOrder = 2;
    scene.add(mesh);
    if (mat === M.plaster || mat === M.ceiling || mat === M.doorLeaf || mat === M.wood || mat === M.dark) camBlock.push(mesh);   // v6.7：门框 / 深色柜体也挡镜头（以前镜头会穿进门框，半屏是木板）
    if (![M.glow, M.ceiling, M.panel, M.floor, M.curtain].includes(mat)) addOutline(mesh, 0.0046);          // v5：描边；v7：0.0055 → 0.0046，和人物描边同色、屏幕上同粗
  }
}

/* ============ 角色（v4）：MPFB/MakeHuman 写实人物 glb + CMU 动捕剪辑 ============ */
// 人物由 tools/build_chars.py 在 Blender 里生成（assets/chars/*.glb，mixamo 命名骨架）；
// 动作由 tools/build_anims.py 把 CMU 动捕重定向后烘焙进 assets/chars/anims.glb，所有角色共用。
const gltfLoader = new GLTFLoader(manager);
// v6.7：同一个 glb 只下载一次（师姐和主角共用 nurse_hy_v2.glb），每个角色各自 parse 一份（prepTemplate 会改几何体）
const glbBuf = {};
const glbFile = new THREE.FileLoader(manager).setResponseType('arraybuffer');
const loadGLB = f => (glbBuf[f] ||= glbFile.loadAsync('./assets/chars/' + f))
  .then(b => new Promise((res, rej) => gltfLoader.parse(b.slice(0), './assets/chars/', res, rej)));
// v6.7 师姐 = 主角模型换蓝衣服（参照 ref/npc_group_B_lineup.png 最左）：贴图里粉色像素（色相 315°–15°）按亮度换成浅蓝，脸那一块（嘴唇 / 腮红）不动；帽子、鞋、皮肤、头发不是粉色，自然保留
const SENIOR_BLUE = [150, 178, 226];
function blueUniform(tex) {
  const img = tex.image, w = img.width, h = img.height, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const x = cv.getContext('2d', { willReadFrequently: true }); if (tex.flipY) { x.translate(0, h); x.scale(1, -1); } x.drawImage(img, 0, 0); x.setTransform(1, 0, 0, 1, 0, 0);
  const d = x.getImageData(0, 0, w, h), p = d.data, fx0 = 0.09 * w, fx1 = 0.37 * w, fy0 = (tex.flipY ? 1 - 0.56 : 0.32) * h, fy1 = (tex.flipY ? 1 - 0.32 : 0.56) * h;
  for (let y = 0, i = 0; y < h; y++) for (let xx = 0; xx < w; xx++, i += 4) {
    const r = p[i], g = p[i + 1], b = p[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = mx ? (mx - mn) / mx : 0;
    if (mx < 70 || r !== mx) continue;
    if (xx > fx0 && xx < fx1 && y > fy0 && y < fy1) continue;
    if (s < 0.17 && mx > 175) { const l = Math.min(255, (0.3 * r + 0.59 * g + 0.11 * b) * 1.05); p[i] = l * 0.985; p[i + 1] = l * 0.99; p[i + 2] = l; continue; }   // 暖白的帽子 / 鞋 → 白
    if (b < g - 4) continue;                                                                               // 粉色：红最大、蓝 ≥ 绿（皮肤是 红 > 绿 > 蓝）
    if (s < 0.1) { if (mx > 150) { const l = Math.min(255, (0.3 * r + 0.59 * g + 0.11 * b) * 1.04); p[i] = l * 0.985; p[i + 1] = l * 0.99; p[i + 2] = l; } continue; }   // 淡粉的帽子 / 鞋 → 白
    const k = Math.min((0.3 * r + 0.59 * g + 0.11 * b) / 182, 1.25), m = Math.min(1, (s - 0.1) / 0.1);
    for (let c = 0; c < 3; c++) p[i + c] = p[i + c] * (1 - m) + Math.min(255, SENIOR_BLUE[c] * k) * m;
  }
  x.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = tex.colorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.wrapS = tex.wrapS; t.wrapT = tex.wrapT; return t;
}
// Filled only from the final model handoff; in-progress assets are never selected automatically.
const HEAD_ASSETS = Object.fromEntries(['e1','m1','m2','e2','e3','patient','bgm','bgf'].map(id => [id, { glb: `${id}_hy5`, hurt: `${id}_hy5_hurt.jpg`, ko: `${id}_hy5_ko.jpg` }]));
async function loadHeadExpressions() {
  const out = {};
  await Promise.all(Object.entries(HEAD_ASSETS).map(async ([id,a]) => {
    const get = async file => { const t = await texLoader.loadAsync('./assets/chars/' + file); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t; };
    const [hurt,ko] = await Promise.all([get(a.hurt), get(a.ko)]); out[id] = {hurt,ko};
  })); return out;
}
const CHAR_FILES = ['nurse', 'senior', 'e1', 'm1', 'm2', 'e2', 'e3', 'patient', 'bgf', 'bgm'];
const CHAR_GLB = {
  nurse: 'nurse_hy_v2', senior: 'nurse_hy_v2',   // v6.7：师姐直接用主角模型，衣服在 blueUniform() 里换蓝
                                                     // v6：主角换成混元生成 + 重新绑骨的 nurse_hy.glb（旧 nurse.glb 不再加载）
  e1: 'e1_hy5', m1: 'm1_hy5', m2: 'm2_hy5', e2: 'e2_hy5', e3: 'e3_hy5',
  patient: 'patient_hy5', bgm: 'bgm_hy5', bgf: 'bgf_hy5',
};
const BN = { hips: 'Hips', spine: 'Spine', spine1: 'Spine1', spine2: 'Spine2', neck: 'Neck', head: 'Head',
  lArm: 'LeftArm', lFore: 'LeftForeArm', lHand: 'LeftHand', rArm: 'RightArm', rFore: 'RightForeArm', rHand: 'RightHand',
  lUp: 'LeftUpLeg', lLeg: 'LeftLeg', lFoot: 'LeftFoot', lToe: 'LeftToeBase', rToe: 'RightToeBase', rUp: 'RightUpLeg', rLeg: 'RightLeg', rFoot: 'RightFoot' };
function findBones(root) { const b = {}; for (const k in BN) b[k] = root.getObjectByName('mixamorig' + BN[k]); return b; }
const wpos = (o, v = new V3()) => o.getWorldPosition(v);

let TPL = {}, ANIM = { meta: {}, clips: [], hip: 0.77 };
const LOOPS = { idle: 1, fidle: 1, walk: 1, run: 1, scold: 1, phone: 1, sit: 1 };
function prepTemplate(gltf) {
  // Blender-authored replacements use mixamorig: names; retarget clips use canonical mixamorig names.
  gltf.scene.traverse(n => { if (n.name.startsWith('mixamorig:')) n.name = n.name.replace('mixamorig:', 'mixamorig'); });
  const s = gltf.scene; s.updateMatrixWorld(true);
  const b = findBones(s); let top = 0, baked = true;
  s.traverse(m => { if (m.isSkinnedMesh) { m.geometry.computeBoundingBox(); top = Math.max(top, m.geometry.boundingBox.max.y); if (/_skin$/.test(m.material.name || '')) baked = false; } });
  // 动捕剪辑只留旋转轨 + 胯的位移轨；位移按这个人的胯高缩放（腿长不同也不会陷地/悬空）
  const k = b.hips.position.y / ANIM.hip, clips = {};
  for (const src of ANIM.clips) {
    const tracks = [];
    for (const t of src.tracks) {
      if (t.name.endsWith('.quaternion')) tracks.push(t);
      else if (t.name === 'mixamorigHips.position') { const c = t.clone(); for (let i = 0; i < c.values.length; i++) c.values[i] *= k; tracks.push(c); }
    }
    clips[src.name] = new THREE.AnimationClip(src.name, src.duration, tracks);
  }
  // v6.1：接缝缝合已离线烘焙进 nurse_hy.glb（asset.extras.healed，见 tools/bake_heal.mjs），手机上不用再花几百毫秒现算；没烘焙过的 glb 仍在运行时缝
  let heal = gltf.asset && gltf.asset.extras && gltf.asset.extras.healed ? { prebaked: true } : null; if (baked && !heal) s.traverse(m => { if (m.isSkinnedMesh) { heal = healSeams(m.geometry); heal.pass2 = healSeams(m.geometry, 0.005, 0.009).boundaryMid; } });      // v6：缝上减面留下的接缝裂纹
  // v6.1：贴地校正用的鞋底采样点（静止姿态下最低 9% 身高的顶点，最多约 600 个）
  let footIdx = null;
  if (baked) s.traverse(m => { if (m.isSkinnedMesh && !footIdx) { const p = m.geometry.attributes.position; m.geometry.computeBoundingBox(); const bb = m.geometry.boundingBox, lim = bb.min.y + (bb.max.y - bb.min.y) * 0.09, all = [];
    for (let i = 0; i < p.count; i++) if (p.getY(i) < lim) all.push(i);
    const st = Math.max(1, Math.floor(all.length / 600)); footIdx = all.filter((_, i) => i % st === 0); } });
  return { scene: s, hipH: wpos(b.hips).y, height: top, clips, k, baked, heal, footIdx };
}

const chars = [], WHITE = new THREE.Color(0xf2f2f2);
function makeChar(kind, o = {}) {
  const tpl = TPL[kind];
  const g = new THREE.Group(), rig = new THREE.Group(), hold = new THREE.Group(), inner = new THREE.Group();
  const model = SkeletonUtils.clone(tpl.scene);
  inner.add(model);
  const s = (o.height || tpl.height) / tpl.height, wide = o.wide || (!tpl.baked && STYLE[kind] && STYLE[kind].wide) || 1; inner.scale.set(s * wide, s, s * wide);
  const PIV = tpl.hipH * s; rig.position.y = PIV; hold.position.y = -PIV;
  if (tpl.baked) inner.position.y = 0;                                    // （鞋底抬高在 animate() 里和下蹲一起算）
  g.add(rig); rig.add(hold); hold.add(inner); scene.add(g);
  const b = findBones(model);
  const tn = toonifyChar(model, kind, b, { ...o, expressionMaps: tpl.expressionMaps }), mats = tn.mats, meshes = tn.meshes;          // v5：卡通材质 + 手绘五官 + 程序化发型 + 描边
  const mixer = new THREE.AnimationMixer(model);
  g.updateMatrixWorld(true);
  const sh = wpos(b.lArm).y, reach = wpos(b.lArm).distanceTo(wpos(b.lFore)) + wpos(b.lFore).distanceTo(wpos(b.lHand));
  const c = { kind, tpl, g, rig, hold, inner, model, b, mixer, acts: {}, bw: { idle: 1 }, ow: {}, one: null, pose: null, guard: false, spd: 0, lastP: g.position.clone(),
    U: { uWhite: { value: 0 } }, white: 0, mats, meshes, PIV, s, sh, reach, headH: tpl.height * s, hipK: PIV / ANIM.hip,
    face: 0, yawOff: 0, kneel: 0, moveAmt: 0, lean: 0, bend: 0, twist: 0, flash: 0, t: 0, state: 'idle', knock: new V3(),
    ikL: { p: new V3(0.1, 1.2, 0.3), w: 0, tw: 0, elbow: false }, ikR: { p: new V3(-0.1, 1.2, 0.3), w: 0, tw: 0, elbow: false },
    name: o.name || '', sayT: 0, tag: null, visible: true, savedOk: false, toon: tn, blinkT: rand(1, 4), ph: rand(0, 6.28), lookY: 0, pitchK: o.pitchK || 1 };
  c.mb = [b.spine, b.spine1, b.spine2, b.neck, b.lArm, b.lFore, b.rArm, b.rFore, b.lUp, b.lLeg, b.rUp, b.rLeg, b.lHand, b.rHand, b.lFoot, b.rFoot];
  c.saved = c.mb.map(() => new Q4());
  act(c, 'idle').time = rand(0, 1.5);
  if (o.name || o.tag) c.tag = makeTag(c.name);
  chars.push(c); return c;
}
function part(c, bone, geo, mat, x, y, z, rx = 0, rz = 0) {            // 在世界坐标摆好再挂到骨骼上
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); scene.add(m); m.updateMatrixWorld(true);
  bone.attach(m); m.castShadow = false; return m;
}
function makeTag(name) {
  const d = document.createElement('div'); d.className = 'tag';
  d.innerHTML = '<div class="ex">!</div><div class="say"></div><div class="name"></div><div class="hp"><i></i></div>';
  ui.appendChild(d);
  const t = { el: d, ex: d.children[0], say: d.children[1], name: d.children[2], hp: d.children[3], fill: d.children[3].firstChild, shown: false };
  t.nameKey = name; t.name.textContent = L(name); langHooks.push(() => { t.name.textContent = L(t.nameKey); t.key = null; }); return t;
}
const subEl = $('sub');
// v6.2：台词 = 头顶的漫画对白框（白底黑粗边、尖角指向说话人），带感叹号的用「喊」的框
// v6.3：字一个一个打出来，每个字一声 blip（见 SPEAK）；喊话 = 字更大、出得更快、音更重。tone 传 null = 不出声（咳嗽之类另有音效）
const PUNCT = /[\s，。！？!?…、～~—「」：:·.,（）()]/;
function say(c, text, dur = 2.2, tone = 'talk') {
  c.sayT = dur; text = L(text);
  // Ellipsis-only beats convey silence without exposing an empty speech balloon.
  if (/^[…\s.·。]+$/.test(text)) { c.sayT = 0; c.typ = null; if (c.tag) c.tag.say.textContent = ''; return; }
  if (!c.tag) return;
  const el = c.tag.say, shout = /[！!]/.test(text);
  el.className = 'say' + (c === P ? ' me' : '') + (shout ? ' shout' : '') + (/^[…\s.·。]+$/.test(text) ? ' dots' : '');      // v6.4：整句都是省略号的对白框把点放大加粗，不会看成一个空框
  el.innerHTML = '<span></span><span class="un"></span>'; el.lastChild.textContent = text;         // 没出的字先占位（透明），对白框大小不跳
  c.typ = { text, i: 0, t: 1, cps: (shout ? 32 : 19) * (getLang() === 'en' ? 2.2 : 1), shout, snd: tone !== null };   // v6.5：英文字母多，打字速度 ×2.2，一句话的时长和中文差不多
  { let i0 = 0; while (i0 < text.length && PUNCT.test(text[i0])) i0++;                               // v6.4：开头的标点连同第一个字当场显示（全是省略号的整句直接显示），对白框不会空着弹出来
    if (i0 < text.length) { i0++; if (tone !== null) blip(c, text[i0 - 1], shout); }
    c.typ.i = i0; c.typ.t = 0; el.firstChild.textContent = text.slice(0, i0); el.lastChild.textContent = text.slice(i0); if (i0 >= text.length) c.typ = null; }
  void el.offsetWidth; el.classList.add('pop');
}
function typeTick(c, dt) {
  const y = c.typ, el = c.tag.say; if (!el.firstChild || el.childNodes.length < 2) { c.typ = null; return; }
  y.t += dt * y.cps; let n = 0; const i0 = y.i;
  while (y.i < y.text.length && y.t >= 1) { y.t -= 1; const ch = y.text[y.i++]; if (PUNCT.test(ch)) { y.run = 0; y.t -= /[，。！？!?…]/.test(ch) ? 1.5 : 0; } else { const lat = /[a-z0-9']/i.test(ch); y.run = lat ? (y.run || 0) + 1 : 0; if (y.snd && (!lat || y.run % 3 === 1) && n++ < 1) blip(c, ch, y.shout); } }   // v6.6：英文每个单词的首字母响一下，长单词每 3 个字母再响一下（中文仍是一字一声）
  if (y.i !== i0) { el.firstChild.textContent = y.text.slice(0, y.i); el.lastChild.textContent = y.text.slice(y.i); }
  if (y.i >= y.text.length) c.typ = null;
}
const dist = (a, b) => Math.hypot(a.g.position.x - b.g.position.x, a.g.position.z - b.g.position.z);
const faceTo = (a, b) => Math.atan2(b.g.position.x - a.g.position.x, b.g.position.z - a.g.position.z);

/* —— 动捕剪辑播放：循环层（站/架势/走/跑/手势）按权重混合 + 一次性动作（拳/踢/倒地…）盖在上面，全部 0.15 s 左右交叉淡入淡出 —— */
function act(c, name) {
  let a = c.acts[name];
  if (!a) {
    a = c.acts[name] = c.mixer.clipAction(c.tpl.clips[name]);
    a.setEffectiveWeight(0); a.play();
    if (!LOOPS[name]) a.paused = true;                     // 一次性动作的时间由 animate() 手动推进，好对命中帧
  }
  return a;
}
// o.dur：整段压到多少秒播完；o.ts：直接给倍速；o.hold：播完停在最后一帧；o.at：从 0–1 的哪个位置开始；o.states：角色离开这些状态就自动收掉
function playOne(c, name, o = {}) {
  const m = ANIM.meta[name], ts = o.ts || (o.dur ? m.dur / o.dur : 1);
  c.one = { name, t: (o.at || 0) * m.dur, ts, dur: m.dur, hold: !!o.hold, fi: o.fadeIn ?? 0.07, fo: o.fadeOut ?? 0.14, states: o.states || null };
  act(c, name).time = c.one.t;
  if (o.snap) { for (const k in c.ow) c.ow[k] = 0; c.ow[name] = 1; }
  return m;
}
function stopOne(c) { c.one = null; }
const hitFrac = name => ANIM.meta[name].hit / ANIM.meta[name].dur;
// 躺倒：直接摆成「倒地」剪辑的最后一帧（仰面，头朝身后）
function layDown(c) { c.layStatic = false; c.layCacheKey = c.wallPoseKey = null; c.rig.rotation.set(0, 0, 0); c.rig.position.y = c.PIV; c.lean = c.bend = 0; playOne(c, 'fall', { at: 1, hold: true, snap: true }); }

/* —— 程序化骨骼：只做小幅修正（受击后仰/弯腰、咏春中线手、抓人时手跟着对方）—— */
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
const BASE = ['idle', 'fidle', 'walk', 'run', 'scold', 'phone', 'sit'], _bt = {}, _gv = new V3();
function animate(c, dt, snap = false) {
  // Settled KO poses are immutable: do not repeatedly reapply world-space bone corrections.
  if (c.layStatic && c.one?.name === 'fall' && c.one.hold && ['rest','down','bed'].includes(c.state)) { c.g.updateMatrixWorld(true); return; }
  c.layStatic = false;
  // —— 实际位移速度 → 走/跑的混合和播放倍速（脚不打滑）——
  const gp = c.g.position;
  if (dt > 0) { const v = Math.min(Math.hypot(gp.x - c.lastP.x, gp.z - c.lastP.z) / dt, 6); c.spd += ((c.moveAmt > 0.05 ? v : 0) - c.spd) * (1 - Math.exp(-10 * dt)); }
  c.lastP.copy(gp);
  const M = ANIM.meta, vW = M.walk.speed * c.hipK, vR = M.run.speed * c.hipK, spd = c.spd;
  const mv = clamp(spd / (vW * 0.45), 0, 1), wr = clamp((spd - vW * 1.35) / (vR * 0.9 - vW * 1.35), 0, 1);
  const rest = c.pose || (c.guard ? 'fidle' : 'idle');
  for (const n of BASE) _bt[n] = 0;
  _bt[rest] = 1 - mv; _bt.walk = mv * (1 - wr); _bt.run = mv * wr;
  // —— 一次性动作：推进时间、淡入淡出 ——
  let one = c.one;
  if (one && one.states && !one.states.includes(c.state)) one = c.one = null;
  if (one) {
    one.t += dt * one.ts;
    if (one.t >= one.dur) { if (one.hold) one.t = one.dur - 1e-3; else one = c.one = null; }
  }
  let sumO = 0;
  for (const n in c.ow) {
    const on = one && one.name === n && (one.hold || (one.dur - one.t) / one.ts > one.fo * 0.6);
    let w = c.ow[n]; w = on ? Math.min(1, w + dt / one.fi) : Math.max(0, w - dt / 0.14); c.ow[n] = w; sumO += w;
  }
  if (one) { if (c.ow[one.name] === undefined) { c.ow[one.name] = snap ? 1 : Math.min(1, dt / one.fi); sumO += c.ow[one.name]; } act(c, one.name).time = one.t; }
  const kO = sumO > 1 ? 1 / sumO : 1, baseK = 1 - Math.min(sumO, 1), kb = snap ? 1 : 1 - Math.exp(-dt / 0.06);
  for (const n in c.ow) act(c, n).setEffectiveWeight(c.ow[n] * kO);
  for (const n of BASE) {
    let w = c.bw[n] || 0; const tgt = _bt[n];
    if (w === 0 && tgt === 0) continue;
    w += (tgt - w) * kb; if (w < 0.002 && tgt === 0) w = 0; c.bw[n] = w;
    act(c, n).setEffectiveWeight(w * baseK);
  }
  if (c.bw.walk) c.acts.walk.timeScale = clamp(spd / vW, 0.55, 1.7);
  if (c.bw.run) c.acts.run.timeScale = clamp(spd / vR, 0.7, 1.5);
  // mixer 只在数值变化时才写回骨骼，所以先还原上一帧的「纯动画」姿势，再叠加程序化修正
  const mb = c.mb, sv = c.saved;
  if (c.savedOk) for (let i = 0; i < mb.length; i++) mb[i].quaternion.copy(sv[i]);
  c.mixer.update(dt);
  for (let i = 0; i < mb.length; i++) sv[i].copy(mb[i].quaternion);
  c.savedOk = true;
  c.g.rotation.y = c.face + c.yawOff;
  const gfixOn = !!c.tpl.footIdx && !c.noGround && !(c.lay > 0.1);                    // v6.1：新主角按当前帧的鞋底最低点实时贴地（见本函数末尾），不再用固定抬高
  c.inner.position.y = -c.kneel * 0.4 * c.s + (gfixOn ? (c.gfix || 0) : (c.tpl.baked ? 0.03 : 0));
  _ax.set(Math.cos(c.face), 0, -Math.sin(c.face));
  const live = c !== P && c.state === 'idle' && !c.lying;          // v6.2：站着 / 坐着没事干的人不再是木头人
  const pitch = c.bend - c.lean + (live ? Math.sin(time * 1.6 + c.ph) * 0.016 : 0);                   // 正 = 前倾，负 = 后仰（+ 呼吸）
  if (Math.abs(pitch) > 0.002) { rotWorld(c.b.spine, _ax, pitch * 0.5); rotWorld(c.b.spine2, _ax, pitch * 0.35); rotWorld(c.b.neck, _ax, -c.lean * 0.5); }
  if (c.twist) { _v1.set(0, 1, 0); rotWorld(c.b.spine1, _v1, c.twist); }
  if (live) {
    let ty = 0;
    if (P && c.gesture !== 'tug') { const dx = P.g.position.x - gp.x, dz = P.g.position.z - gp.z, d = Math.hypot(dx, dz);
      if (d < 6 && d > 0.4) { const a = lerpAngle(0, Math.atan2(dx, dz) - c.face, 1); if (Math.abs(a) < 1.7) ty = clamp(a, -0.75, 0.75) * (c.moveAmt > 0.3 ? 0.5 : 1); } }
    c.lookY += (ty - c.lookY) * (1 - Math.exp(-3 * dt));
    const sway = Math.sin(time * 0.7 + c.ph * 1.7) * 0.03;
    _v1.set(0, 1, 0); rotWorld(c.b.spine1, _v1, sway + c.lookY * 0.2); rotWorld(c.b.neck, _v1, c.lookY * 0.65 - sway * 0.5);
    rotWorld(c.b.neck, _ax, Math.sin(time * 0.9 + c.ph * 2.3) * 0.03);
  }
  if (c.tuck > 0.002) { const k = c.tuck; rotWorld(c.b.lUp, _ax, -0.95 * k); rotWorld(c.b.lLeg, _ax, 1.65 * k); rotWorld(c.b.rUp, _ax, -0.55 * k); rotWorld(c.b.rLeg, _ax, 1.25 * k); rotWorld(c.b.neck, _ax, 0.25 * k); }
  if (c.armUp > 0.002) { const k = c.armUp; rotWorld(c.b.lArm, _ax, -2.3 * k); rotWorld(c.b.rArm, _ax, -1.7 * k); rotWorld(c.b.lFore, _ax, -0.5 * k); }                     // 手臂甩过头顶（被摔在空中）   // v6.3 腾空蜷身：收大腿、屈膝、低头（两腿不对称）
  { const lyingNow = c !== P && c.one && c.one.name === 'fall' && c.one.hold && c.one.t > c.one.dur * 0.78 && !c.flail;   // v6.6：躺平以后四肢放松
    c.lay = c.lay || 0; c.lay += ((lyingNow ? 1 : 0) - c.lay) * (snap ? 1 : 1 - Math.exp(-5 * dt)); if (!lyingNow && c.lay < 0.01) c.lay = 0; }
  if (c.lay > 0.1) c.ikL.w = c.ikR.w = c.ikL.tw = c.ikR.tw = 0;
  if (c.flail > 0.002) flailPose(c);                                                                  // v6.4 结尾：被回旋踢踹飞
  if (c.kneel > 0.002) { const k = c.kneel; rotWorld(c.b.lUp, _ax, -1.45 * k); rotWorld(c.b.lLeg, _ax, 1.45 * k); rotWorld(c.b.rUp, _ax, 0.12 * k); rotWorld(c.b.rLeg, _ax, 1.5 * k); }   // 单膝跪
  for (const [ik, side, arm, fore, hand] of [[c.ikL, 1, c.b.lArm, c.b.lFore, c.b.lHand], [c.ikR, -1, c.b.rArm, c.b.rFore, c.b.rHand]]) {
    ik.w += (ik.tw - ik.w) * (1 - Math.exp(-16 * dt));
    if (ik.w < 0.01) continue;
    cw(c, ik.p.x, ik.p.y, ik.p.z, _t);
    if (ik.elbow) cw(c, side * 0.4, 0.3, 1, _pole).sub(c.g.position); else cw(c, side * 0.35, -1, -0.25, _pole).sub(c.g.position);
    ikArm(arm, fore, hand, _t, _pole, ik.w);
  }
  c.rig.scale.set(1, 1, c.state === 'wall' ? 0.58 : 1);
  if (c.state === 'wall') wallImpactPose(c);
  if (c.state !== 'wall' && c.lay > 0.002) layPose(c);
  if (gfixOn && c.state !== 'wall' && !(c.lay > 0.002)) {                                                     // v6.1 贴地：蒙皮后的鞋底采样点最低处 = 地面（不陷、不飘）
    c.g.updateMatrixWorld(true);
    const m = c.meshes[0], idx = c.tpl.footIdx, e = m.matrixWorld.elements; let lo = 1e9;
    for (let i = 0; i < idx.length; i++) { m.getVertexPosition(idx[i], _gv); const y = e[1] * _gv.x + e[5] * _gv.y + e[9] * _gv.z + e[13]; if (y < lo) lo = y; }
    if (lo < 1e8) { const d = c.g.position.y + 0.003 - lo; c.gfix = clamp((c.gfix || 0) + d, -0.2, 0.3); c.inner.position.y += d; }
  }
  if (c.sitFeet && c.state !== 'wall' && !(c.lay > 0.002)) sitFeet(c);                                     // v7：坐着的人脚踩到地上（原来悬空 14–19 cm）
  // 喷到干粉发白 / 受击闪白
  const wv = c.U.uWhite.value;
  if (wv !== c.white) { c.white = wv; for (const m of c.mats) m.color.copy(m.userData.base).lerp(WHITE, wv); }
  // v5：表情（手绘五官贴图切换）
  c.blinkT -= dt; if (c.blinkT < -0.12) c.blinkT = rand(2, 5);
  const st = c.state; let ex = 'normal';
  if (c.ko || st === 'ko' || st === 'down' || st === 'slump' || st === 'fly' || st === 'rest' || st === 'bed' || st === 'wall' || st === 'fade') ex = 'ko';
  else if (c.hitT > 0.05 || c.flash > 0 || st === 'kneel' || st === 'stun' || st === 'stagger' || (c === P && (P.stun > 0 || P.hurtT > 1.5))) ex = 'hurt';
  else if (c.blinkT < 0) ex = 'blink';
  else if (c === P) ex = P.fightT > 0 ? 'fight' : 'normal';
  else if (c.active) ex = 'angry';
  setFace(c, ex);
  if (c.lay > 0.995 && c.one?.name === 'fall' && c.one.hold && ['rest','down','bed'].includes(c.state)) c.layStatic = true;
}
// v6.6 躺在地上的人：动捕最后一帧手臂是僵直地摊开 / 举着的，这里按身体自己的轴（头脚方向 U、左右 S、胸口朝向 N）把四肢摆成松弛的样子：
//   上臂斜着落到身体两侧、肘部弯一点搭向肚子，一条腿屈膝立起、另一条微屈，头歪向一边；每个人按 c.ph 有点不同
const _LU = new V3(), _LS = new V3(), _LN = new V3(), _LA = new V3(), _LB = new V3(), _LD = new V3(), _LQ = new Q4();
function aimBone(bone, child, dir, k) {
  wpos(bone, _LA); wpos(child, _LB); _LB.sub(_LA).normalize(); _LD.copy(_LB).lerp(dir, k).normalize();
  if (_LB.dot(_LD) > 0.9999) return; worldDelta(bone, _LQ.setFromUnitVectors(_LB, _LD));
}
const _WR = new V3(), _WU = new V3(0, 1, 0), _WF = new V3(), _WD = new V3();
function wallImpactPose(c) {
  const b=c.b, right=_WR.set(Math.cos(c.face),0,-Math.sin(c.face)), up=_WU, front=_WF.set(Math.sin(c.face),0,Math.cos(c.face)), d=_WD;     // v7：每帧不再 new 向量
  c.rig.scale.z=0.24; // impact silhouette is compressed into the wall plane
  c.rig.rotation.set(0,0,(c.wallIndex%2?1:-1)*0.48); c.rig.position.y=c.PIV; c.inner.position.y=0;c.g.updateMatrixWorld(true);
  // Undo the airborne folded spine before pinning the silhouette to the wall.
  for(const [p,q] of [[b.hips,b.spine],[b.spine,b.spine1],[b.spine1,b.spine2],[b.spine2,b.neck],[b.neck,b.head]]) if(p&&q) aimBone(p,q,up,1);
  for(const [sg,a,f,h,u,l,foot] of [[1,b.lArm,b.lFore,b.lHand,b.lUp,b.lLeg,b.lFoot],[-1,b.rArm,b.rFore,b.rHand,b.rUp,b.rLeg,b.rFoot]]) {
    d.copy(right).multiplyScalar(sg*(sg===1?.91:.63)).addScaledVector(up,sg===1?-.12:-.48).normalize();aimBone(a,f,d,1);
    d.copy(right).multiplyScalar(sg*(sg===1?.52:.77)).addScaledVector(up,sg===1?-.52:-.18).normalize();aimBone(f,h,d,1);
    d.copy(right).multiplyScalar(sg*.32).addScaledVector(up,-.94).normalize();aimBone(u,l,d,1);
    d.copy(up).multiplyScalar(-.88).addScaledVector(right,-sg*.24).normalize();aimBone(l,foot,d,1);
  }
  c.g.updateMatrixWorld(true);
  for(const mesh of c.meshes) if(mesh.isSkinnedMesh) mesh.skeleton.update();
  // Re-anchor after posing every frame: animation resets the rig before this pass.
  const plane=c.wallIndex<3?front.z*5.5:c.wallIndex<5?front.x*-2:front.z*-3.5;
  let gap=Infinity, low=Infinity;
  for(const mesh of c.meshes)if(mesh.isSkinnedMesh)for(let i=0;i<mesh.geometry.attributes.position.count;i++){
    mesh.getVertexPosition(i,_gv);_gv.applyMatrix4(mesh.matrixWorld);gap=Math.min(gap,_gv.dot(front)-plane);low=Math.min(low,_gv.y);
  }
  // Move the actor root in world space; refresh bone matrices after translation.
  // Moving inner alone leaves attached-mode bind inverses and cached bone matrices
  // in different frames until the render pass, invalidating the contact measurement.
  if(Number.isFinite(gap))c.g.position.addScaledVector(front,0.012-gap);
  if(Number.isFinite(low))c.g.position.y += 0.025-low;
  c.g.updateMatrixWorld(true);
  for(const mesh of c.meshes) if(mesh.isSkinnedMesh) mesh.skeleton.update();
}
function layPose(c) {
  const b = c.b, k = c.lay, style = c.layStyle ?? (c.layStyle = chars.indexOf(c) % 5);
  // back, left side, prone, right side and curled side; never accumulate rig rolls.
  c.rig.rotation.set(0, 0, 0); c.rig.position.y = c.PIV; c.inner.position.y = 0; c.g.updateMatrixWorld(true);
  wpos(b.neck, _LU).sub(wpos(b.hips, _LA)).normalize();
  const bedPose = c.state === 'bed' || c.bedRest || (c.lying && c.static);    /* v7.0.3：病床上的人单独用自然平躺，不套地上的倒地姿势 */
  const roll = bedPose ? 0 : [0, Math.PI / 2, Math.PI, -Math.PI / 2, Math.PI / 2][style];
  rotWorld(c.rig, _LU, roll * k); c.g.updateMatrixWorld(true);
  if (bedPose) {   /* v7.0.5：病床用「站立静止姿势平放」—— 骨骼回到绑定姿势（身体笔直），整个人向后放倒成仰面 */
    for (const m of c.meshes) if (m.isSkinnedMesh && m.skeleton) { m.skeleton.pose(); break; }
    c.rig.rotation.set(-Math.PI / 2 * k, 0, 0); c.g.updateMatrixWorld(true);
  }
  if (bedPose) {   /* 头一律朝床头（靠墙 +X 那端，枕头在那） */
    wpos(b.neck, _LU).sub(wpos(b.hips, _LA)); _LU.y = 0; _LU.normalize();
    const th = Math.atan2(1, 0) - Math.atan2(_LU.x, _LU.z);
    rotWorld(c.rig, new V3(0, 1, 0), th * k); c.g.updateMatrixWorld(true);
  }
  if (bedPose) {   /* 胸口朝下就翻成仰面：前向 = (左肩-右肩) × (脖子-胯) */
    /* 胸口朝向用胯骨本地 +Z（Mixamo 骨架统一），比左右肩叉乘可靠 */
    const fwd = new V3(0, 0, 1).applyQuaternion(b.hips.getWorldQuaternion(new Q4()));
    if (fwd.y < 0) { rotWorld(c.rig, _LU, Math.PI * k); c.g.updateMatrixWorld(true); }
  }
  wpos(b.neck, _LU).sub(wpos(b.hips, _LA)); _LU.y = 0; _LU.normalize();
  _LS.set(_LU.z, 0, -_LU.x); _LN.set(0,1,0);
  const D = new V3(), curled = style === 4, side = style === 1 || style === 3 || curled;
  if (bedPose) {   /* 放平以后重新算身体方向（之前算的是站着时的，水平分量几乎为 0，手臂方向会乱） */
    c.g.updateMatrixWorld(true);
    wpos(b.neck, _LU).sub(wpos(b.hips, _LA)); _LU.y = 0; _LU.normalize(); _LS.set(_LU.z, 0, -_LU.x); _LN.set(0, 1, 0);
    /* 左右：让 _LS 指向左手那侧 */
    const lx = wpos(b.lArm, new V3()).sub(wpos(b.rArm, new V3())); if (lx.dot(_LS) < 0) _LS.multiplyScalar(-1);
  }
  if (bedPose) {   /* 仰面平躺：手臂顺着身体放在两侧，腿伸直、微微分开，贴床面 */
    const v = (c.bedVar ??= chars.indexOf(c) % 3);
    for (const [sg,arm,fore,hand] of [[1,b.lArm,b.lFore,b.lHand],[-1,b.rArm,b.rFore,b.rHand]]) {
      const onBelly = v === 2 && sg === 1;
      D.copy(_LU).multiplyScalar(-1).addScaledVector(_LS, sg*(v === 1 ? 0.22 : 0.16)).addScaledVector(_LN, 0.02).normalize(); aimBone(arm,fore,D,k);
      if (onBelly) D.copy(_LS).multiplyScalar(-sg*0.9).addScaledVector(_LU, 0.15).addScaledVector(_LN, 0.25).normalize();
      else D.copy(_LU).multiplyScalar(-1).addScaledVector(_LS, sg*0.12).addScaledVector(_LN, -0.04).normalize();
      aimBone(fore,hand,D,k);
      const finger = hand.children.find(n=>n.isBone); if (finger) { aimBone(hand,finger,D,k); }
    }
    for (const [sg,up,leg,foot] of [[1,b.lUp,b.lLeg,b.lFoot],[-1,b.rUp,b.rLeg,b.rFoot]]) {
      const knee = v === 1 && sg === 1 ? 0.12 : 0.03;
      D.copy(_LU).multiplyScalar(-1).addScaledVector(_LS, sg*0.07).addScaledVector(_LN, knee).normalize(); aimBone(up,leg,D,k);
      D.copy(_LU).multiplyScalar(-1).addScaledVector(_LS, sg*0.05).addScaledVector(_LN, -knee*0.6).normalize(); aimBone(leg,foot,D,k);
      D.copy(_LN).multiplyScalar(0.9).addScaledVector(_LU, -0.3).addScaledVector(_LS, sg*0.15).normalize(); { const toe = sg === 1 ? b.lToe : b.rToe; if (toe) aimBone(foot, toe, D, k); }
    }
  }
  else for (const [sg,arm,fore,hand] of [[1,b.lArm,b.lFore,b.lHand],[-1,b.rArm,b.rFore,b.rHand]]) {
    const drop = side && wpos(arm,_LA).y > wpos(b.hips,_LB).y + 0.05 ? -0.8 : 0;
    D.copy(_LU).multiplyScalar(curled ? 0.45 : style === 2 ? 0.15 : -0.55).addScaledVector(_LS,side ? (style===3?-0.45:0.45) : sg*0.65).addScaledVector(_LN,drop).normalize(); aimBone(arm,fore,D,k);
    D.copy(_LU).multiplyScalar(curled ? 0.7 : 0.25).addScaledVector(_LS,side ? (style===3?-0.28:0.28) : -sg*0.5).addScaledVector(_LN,0).normalize(); aimBone(fore,hand,D,k);
    const finger = hand.children.find(n=>n.isBone); if (finger) { D.y = -0.04; D.normalize(); aimBone(hand,finger,D,k); }
  }
  if (!bedPose) for (const [sg,up,leg,foot] of [[1,b.lUp,b.lLeg,b.lFoot],[-1,b.rUp,b.rLeg,b.rFoot]]) {
    const bend = curled ? 0.72 : side ? 0.28 + (sg===1 ? 0.12 : 0) : sg===1 ? 0.66 : 0.38;
    D.copy(_LU).multiplyScalar(-1).addScaledVector(_LS,curled ? 1.1 : side ? (style===3?-0.85:0.85) : sg*0.3).addScaledVector(_LN,side ? 0 : bend).normalize(); aimBone(up,leg,D,k);
    D.copy(_LU).multiplyScalar(-1).addScaledVector(_LS,curled ? -0.7 : side ? (style===3?0.65:-0.65) : -sg*0.18).addScaledVector(_LN,side ? 0 : -bend*0.7).normalize(); aimBone(leg,foot,D,k);
    const toe = sg === 1 ? b.lToe : b.rToe; if (toe) { D.y = 0; D.normalize(); aimBone(foot,toe,D,k); }
  }
  if (!bedPose) rotWorld(b.neck,_LN,(style%2 ? 1 : -1)*0.12*k);
  // All skinned vertices, not just foot/head joints: cache the lift once the pose settles.
  const cacheKey = `${bedPose ? 'bed' : style}:${k > 0.994 ? 'settled' : k.toFixed(3)}`;
  if (c.layCacheKey !== cacheKey) {
    c.inner.position.y = 0; c.g.updateMatrixWorld(true); let lo = Infinity;
    for (const mesh of c.meshes) if (mesh.isSkinnedMesh) {
      const count=mesh.geometry.attributes.position.count, stride=k>0.994 ? 1 : 8;
      for(let i=0;i<count;i+=stride){mesh.getVertexPosition(i,_gv);_gv.applyMatrix4(mesh.matrixWorld);lo=Math.min(lo,_gv.y-c.g.position.y);}
    }
    c.layLift = Number.isFinite(lo) ? 0.008-lo : 0; c.layCacheKey = cacheKey;
    if (bedPose) {   /* 整个人摆到床的正中间，不斜着、不伸出床外 */
      c.rig.position.x = 0; c.rig.position.z = 0; c.g.updateMatrixWorld(true);
      const bx = new THREE.Box3(), vv = new V3();
      for (const mesh of c.meshes) if (mesh.isSkinnedMesh) { const n = mesh.geometry.attributes.position.count; for (let i = 0; i < n; i += 4) { mesh.getVertexPosition(i, vv); bx.expandByPoint(vv.applyMatrix4(mesh.matrixWorld)); } }
      const mid = bx.getCenter(vv), bz = BED.z.reduce((a, z) => Math.abs(z - mid.z) < Math.abs(a - mid.z) ? z : a, BED.z[0]);
      const tgt = new V3(BED.x - 0.05 + mid.x - mid.x, 0, bz), wd = new V3(BED.x - 0.05 - mid.x, 0, bz - mid.z);
      const p0 = c.rig.parent.worldToLocal(c.rig.getWorldPosition(new V3())), p1 = c.rig.parent.worldToLocal(c.rig.getWorldPosition(new V3()).add(wd));
      c.rig.position.x += p1.x - p0.x; c.rig.position.z += p1.z - p0.z; c.bedShift = [c.rig.position.x, c.rig.position.z];
    }
  }
  c.inner.position.y = 0; c.rig.position.y = c.PIV + (c.layLift || 0) - c.g.position.y + (Number.isFinite(c.laySurface) ? c.laySurface : c.state === 'bed' ? (c.land?.y || 0.6) : c.state === 'rest' && c.flyTo ? c.flyTo.y - 0.05 : 0); c.g.updateMatrixWorld(true);
  if (c.groundSlide && c.wallPoseKey !== cacheKey) {
    // A side/curl pose is wider than the wall-pin pose: keep its changing silhouette in the room.
    const normal=new V3(Math.sin(c.face),0,Math.cos(c.face)), plane=c.wallIndex<3?-5.5:c.wallIndex<5?2:-3.5; let gap=Infinity;for(const mesh of c.meshes)if(mesh.isSkinnedMesh)for(let i=0;i<mesh.geometry.attributes.position.count;i++){mesh.getVertexPosition(i,_gv);_gv.applyMatrix4(mesh.matrixWorld);gap=Math.min(gap,_gv.dot(normal)-plane);}
    c.g.position.addScaledVector(normal,Math.max(0,0.025-gap)); c.wallPoseKey=cacheKey; c.g.updateMatrixWorld(true);
  }
  let lo=9;for(const bn of [b.lHand,b.rHand,b.lFoot,b.rFoot,b.head])lo=Math.min(lo,wpos(bn,_LA).y-c.g.position.y);c.layLo=lo;
}
// v6.4 被踹飞的人：身体弓起（后仰成弓 / 被踢得对折）、四肢甩开并各自来回甩。转轴取身体自己的左右 / 前后轴，所以翻着跟头也是同一个姿势
function flailPose(c) {
  const k = c.flail, f = c.fl, q = c.rig.getWorldQuaternion(_qf), w = Math.sin(f.t * f.w + f.p), w2 = Math.sin(f.t * f.w * 1.37 + f.p * 2.1), b = c.b;
  _A.set(1, 0, 0).applyQuaternion(q); _B.set(0, 0, 1).applyQuaternion(q);                              // _A 身体左右轴（绕它 + = 前屈）、_B 身体前后轴（绕它 + = 往左倒）
  const arch = f.arch * k * (0.8 + 0.2 * w2);
  rotWorld(b.spine, _A, arch * 0.42); rotWorld(b.spine1, _A, arch * 0.42); rotWorld(b.spine2, _A, arch * 0.4); rotWorld(b.neck, _A, arch * 0.55 + 0.2 * w * k);
  rotWorld(b.spine1, _B, f.side * 0.4 * k); rotWorld(b.neck, _B, f.side * 0.35 * k);
  rotWorld(b.lArm, _B, (1.25 + 0.45 * w) * f.al * k); rotWorld(b.rArm, _B, -(1.15 - 0.45 * w) * f.ar * k);                       // 两臂向外甩开
  rotWorld(b.lArm, _A, (-0.5 + 0.7 * w2) * k); rotWorld(b.rArm, _A, (-0.3 - 0.7 * w2) * k);
  rotWorld(b.lFore, _A, -(0.5 + 0.4 * w2) * k); rotWorld(b.rFore, _A, -(0.5 - 0.4 * w) * k);
  rotWorld(b.lUp, _B, (0.55 + 0.2 * w2) * k); rotWorld(b.rUp, _B, -(0.5 - 0.2 * w2) * k);                                          // 两腿岔开
  rotWorld(b.lUp, _A, (-0.85 * f.lf + 0.5 * w) * k); rotWorld(b.rUp, _A, (0.45 * f.lf - 0.5 * w) * k);                           // 一前一后
  rotWorld(b.lLeg, _A, (0.75 + 0.45 * w2) * k); rotWorld(b.rLeg, _A, (0.6 - 0.45 * w) * k);
}
function setIK(ik, x, y, z, w = 1, k = 1) { ik.tw = w; if (k >= 1) ik.p.set(x, y, z); else { ik.p.x += (x - ik.p.x) * k; ik.p.y += (y - ik.p.y) * k; ik.p.z += (z - ik.p.z) * k; } }
// v7：坐姿腿部 IK —— 动捕坐姿的小腿往前伸，配上 0.465 m 的椅面脚是悬空的。等贴地修正稳定几帧后，按每只脚自己的最低点量一次要往下放多少，
// 之后每帧用两段 IK 把脚踝放到那个点（膝盖朝前上方），脚掌保持原来的世界朝向。人坐着不动，目标点只算一次。
const _SF = new V3(), _SQ = new Q4(), _SQ2 = new Q4();
function sitFeet(c) {
  c.sitN = (c.sitN || 0) + 1; if (c.sitN < 8) return;
  c.g.updateMatrixWorld(true);
  if (!c.sitT) {
    const m = c.meshes[0], idx = c.tpl.footIdx, lo = [9, 9], fp = [c.b.lFoot.getWorldPosition(new V3()), c.b.rFoot.getWorldPosition(new V3())];
    for (let i = 0; i < idx.length; i++) { m.getVertexPosition(idx[i], _gv); _gv.applyMatrix4(m.matrixWorld); const k = _gv.distanceToSquared(fp[0]) < _gv.distanceToSquared(fp[1]) ? 0 : 1; if (_gv.y < lo[k]) lo[k] = _gv.y; }
    // 脚踝目标：水平位置不变，竖直落到鞋底贴地（试过「膝盖正下方」会把腿撑成八字，不用）
    c.sitT = fp.map((p, k) => {
      if (!(lo[k] > 0.006 && lo[k] < 1.0)) return null;
      const hip = wpos(k ? c.b.rUp : c.b.lUp), knee = wpos(k ? c.b.rLeg : c.b.lLeg);
      const reach = hip.distanceTo(knee) + knee.distanceTo(p), t = p.clone().setY(p.y - (lo[k] - 0.004));
      // Bring ankles under knees rather than requesting an unreachable forward/down target.
      const dy = hip.y - t.y, maxXZ = Math.sqrt(Math.max(0, reach * reach * .96 - dy * dy));
      const dx = t.x - hip.x, dz = t.z - hip.z, xz = Math.hypot(dx, dz);
      if (xz > maxXZ) { t.x = hip.x + dx * maxXZ / xz; t.z = hip.z + dz * maxXZ / xz; }
      return t;
    });
    c.sitDrop = lo.map(v => +v.toFixed(3));
  }
  // Re-measure the skinned soles after IK, not the ankle joints: shoe rotation changes sole clearance.
  for (let pass = 0; pass < 4; pass++) {
  _SF.set(Math.sin(c.face), 0.35, Math.cos(c.face));
  for (const [u, l, f, t] of [[c.b.lUp, c.b.lLeg, c.b.lFoot, c.sitT[0]], [c.b.rUp, c.b.rLeg, c.b.rFoot, c.sitT[1]]]) {
    if (!t) continue;
    f.getWorldQuaternion(_SQ); ikArm(u, l, f, t, _SF, 1); l.updateMatrixWorld(true); f.parent.getWorldQuaternion(_SQ2); f.quaternion.copy(_SQ2.invert().multiply(_SQ));
  }
  c.g.updateMatrixWorld(true);
  const soles=[Infinity,Infinity], feet=[wpos(c.b.lFoot),wpos(c.b.rFoot)], m=c.meshes[0];
  for(const i of c.tpl.footIdx){m.getVertexPosition(i,_gv);_gv.applyMatrix4(m.matrixWorld);const k=_gv.distanceToSquared(feet[0])<_gv.distanceToSquared(feet[1])?0:1;soles[k]=Math.min(soles[k],_gv.y);}
  for(let k=0;k<2;k++)if(c.sitT[k]&&Number.isFinite(soles[k])){const t=c.sitT[k];t.y+=0.004-soles[k];const h=wpos(k?c.b.rUp:c.b.lUp),n=wpos(k?c.b.rLeg:c.b.lLeg),r=h.distanceTo(n)+n.distanceTo(feet[k]),dy=h.y-t.y,max=Math.sqrt(Math.max(0,r*r*.98-dy*dy)),dx=t.x-h.x,dz=t.z-h.z,len=Math.hypot(dx,dz);if(len>max){t.x=h.x+dx*max/len;t.z=h.z+dz*max/len;}}
  }
}
function sitPose(c, seatY) {                                          // 坐姿用动捕里坐着的那几帧；把胯摆到椅面高度
  c.pose = 'sit'; c.g.position.y = 0; animate(c, 0, true); c.g.updateMatrixWorld(true);
  c.g.position.y = seatY + 0.08 - wpos(c.b.hips).y; c.static = true; c.sitFeet = true; c.acts.sit.timeScale = 0; sitters.push(c);   // v6.2：坐姿定在这一帧，但呼吸 / 转头照常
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
// v5 漫画式打击反馈：冲击波环 + 拟声字 + 速度线
const rings = [];
for (let i = 0; i < 8; i++) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.78, 1, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, depthTest: false, side: THREE.DoubleSide, toneMapped: false, fog: false }));
  m.visible = false; m.renderOrder = 5; scene.add(m); rings.push({ m, life: 0, max: 1, s1: 1 });
}
let ringI = 0;
function ringFx(x, y, z, size = 0.55, color = 0xfff1b8, life = 0.22) {
  const r = rings[ringI = (ringI + 1) % rings.length];
  r.m.material.color.setHex(color); r.m.position.set(x, y, z); r.life = r.max = life; r.s1 = size; r.m.visible = true; r.m.scale.setScalar(0.05);
}
// v6.3 拟声字：全部中文（咚！啪！砰！咔！唰！轰！），重击带爆炸框
const WORDS = { punch: ['啪！', '砰！', '咚！', '哒！'], heavy: ['咚！！', '嘭！', '轰！'], kick: ['嘭！', '咔！', '砰！！'], block: ['铛！', '锵！'], dodge: ['唰！', '嗖！'],
  slam: ['轰！！', '咚——！'], hurt: ['哎哟！', '疼！'], wood: ['笃！', '咚！'], hiss: ['嗤——', '滋！'] };
// v6.6：英文版拟声字换成美漫那套（中文版不变）
const WORDS_EN = { punch: ['POW!', 'BAM!', 'SMACK!', 'WHAP!'], heavy: ['KA-POW!!', 'WHAM!', 'BOOM!'], kick: ['THWACK!', 'KRAK!', 'WHAM!!'], block: ['CLANG!', 'TING!'], dodge: ['WHOOSH!', 'SWISH!'],
  slam: ['KA-BOOM!!', 'THUD!'], hurt: ['OUCH!', 'OW!'], wood: ['THOK!', 'TOK!'], hiss: ['PSSHH…', 'FZZT!'] };
const BURST = (() => { let d = ''; const n = 14; for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * Math.PI * 2, r = i % 2 ? 30 + (i * 7 % 5) : 47 + (i * 5 % 4); d += (i ? 'L' : 'M') + (50 + Math.cos(a) * r * 1.02).toFixed(1) + ' ' + (50 + Math.sin(a) * r * 0.8).toFixed(1); }
  return `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="${d}Z" fill="#fff" stroke="#111" stroke-width="2.6" stroke-linejoin="miter"/></svg>`; })();
let bamN = 0;
function bamText(x, y, z, big = false, word = 'punch', cls = '') {
  if (bamN >= (cls === 'cutk' ? 12 : big ? 7 : 4)) return;
  const s = toScreen(_v2.set(x, y, z)); if (!s.ok) return;
  const d = document.createElement('div'); d.className = 'bam' + (big ? ' big' : '') + (cls ? ' ' + cls : '');
  const w = (getLang() === 'en' ? WORDS_EN : WORDS)[word]; d.innerHTML = (big ? BURST : '') + '<span></span>'; d.lastChild.textContent = w ? w[Math.floor(Math.random() * w.length)] : L(word);   // v6.6：拟声字和招式名（破防！完美闪避！）都跟语言
  if (getLang() === 'en') d.classList.add('en');
  d.style.left = clamp(s.x + rand(-30, 30), 70, W - 70) + 'px'; d.style.top = clamp(s.y - rand(24, 60), 60, H - 60) + 'px'; d.style.setProperty('--r', rand(-16, 16).toFixed(0) + 'deg');
  if (!big && document.querySelector('.tag[style*="flex"]')) d.style.top = (H - 100) + 'px';
  ui.appendChild(d); bamN++; setTimeout(() => { d.remove(); bamN--; }, big ? 760 : 560);
  if (cls !== 'cutk') {                                                                              // v6.6：拟声字不压名牌 / 血条 / 对白框 / 提示：撞上了就往旁边挪
    const bw = d.offsetWidth || 80, bh = d.offsetHeight || 40; let bx = parseFloat(d.style.left), by = parseFloat(d.style.top);
    const hitR = (x, y) => tagRects.find(r => x - bw / 2 < r.x1 && x + bw / 2 > r.x0 && y - bh / 2 < r.y1 && y + bh / 2 > r.y0);
    for (let n = 0; n < 4; n++) { const r = hitR(bx, by); if (!r) break; const l = r.x0 - bw / 2 - 4, rr = r.x1 + bw / 2 + 4; bx = (Math.abs(l - bx) < Math.abs(rr - bx) && l > 60) || rr > W - 60 ? l : rr; }
    d.style.left = clamp(bx, 50, W - 50) + 'px';
  }
}
const speedEl = $('speed');
function speedLines(dur = 0.32) { speedEl.classList.remove('on'); void speedEl.offsetWidth; speedEl.style.animationDuration = dur + 's'; speedEl.classList.add('on'); }
const debris = [], tmpV = new V3();
function toScreen(v) { tmpV.copy(v).project(camera); return { x: (tmpV.x * 0.5 + 0.5) * W, y: (-tmpV.y * 0.5 + 0.5) * H, ok: tmpV.z < 1 && tmpV.z > -1 }; }
function floatText(pos, y, text, cls = '') {
  const s = toScreen(_v1.set(pos.x, y, pos.z)); if (!s.ok) return;
  const d = document.createElement('div'); d.className = 'float ' + cls; d.innerHTML = iconize(L(text));   // v6.6：飘字里的按键名也换成线条图标
  d.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-50%)`;
  ui.appendChild(d); setTimeout(() => d.remove(), 850);
}
function bigText(t) { bigEl.textContent = L(t); bigEl.classList.remove('on'); void bigEl.offsetWidth; bigEl.classList.add('on'); }
// v6.2：提示只在新目标出现时弹出几秒，之后淡出；玩家 8 秒没进展（没打中东西、目标没变）才再出现一次。任务名同理，显示几秒后淡出
const missionEl = $('mission');
let hintObj = '', hintT = 0, stuckT = 0, missionT = 0;
function showHint(d) { hintT = d; hintEl.classList.toggle('on', d > 0 && !!hintObj); if (d > 0) { hintEl.classList.remove('pop'); void hintEl.offsetWidth; hintEl.classList.add('pop'); } }
// v6.5：提示 / 任务名存中文 key，显示时查字典（切语言当场刷新）；提示里的按键 emoji 换成按钮同款小图标
let hintSuffix = '', missionKey = '';
function renderHint() { hintEl.innerHTML = hintObj ? iconize(L(hintObj) + (hintSuffix ? L(hintSuffix) : '')) : ''; }
function setHint(t) { if (hintObj === t) return; hintObj = t; hintSuffix = ''; renderHint(); stuckT = 0; showHint(t ? 5 : 0); }
function setMission(t) { missionKey = t; missionEl.textContent = L(t); missionT = 3.6; missionEl.classList.add('on'); }
langHooks.push(() => { renderHint(); if (missionKey) missionEl.textContent = L(missionKey); });
const progress = () => { stuckT = 0; };
function uiTick(rdt) {
  if (!started || frozen || cutOn || cutOn) return;
  if (missionT > 0) { missionT -= rdt; if (missionT <= 0) missionEl.classList.remove('on'); }
  if (hintT > 0) { hintT -= rdt; if (hintT <= 0) { hintEl.classList.remove('on'); if (hintSuffix) { hintSuffix = ''; renderHint(); } } }
  else if (hintObj) { stuckT += rdt; if (stuckT > 8) {                       // v6.3：卡住 8 秒再提示一次；目标还远就加一句怎么找
    stuckT = 0; const far = markTarget && P && Math.hypot(markTarget.position.x - P.g.position.x, markTarget.position.z - P.g.position.z) > 5;
    hintSuffix = '';   /* v7.0.2：不再提黄色箭头 */ renderHint(); showHint(4); } }
}
let shake = 0, hitstop = 0, slowT = 0, slowK = 1, camZoom = 0;
let orbT = 0, orbDur = 1, comboZ = 0;
const orbit = d => { orbT = orbDur = d; };       // 慢动作时镜头绕 30°
const addShake = s => { shake = Math.max(shake, s); };
const slow = (k, dur) => { slowK = k; slowT = dur; };

/* ============ 输入 ============ */
const joy = { x: 0, y: 0 }, keys = {};
let yaw = -Math.PI / 2, pitch = 0.26, forceYaw = null, lastLook = -9;
let joyId = null, joy0 = null, lookId = null, lookLast = null;
const joyEl = $('joy'), knob = $('knob'), layer = $('layer');
layer.addEventListener('pointerdown', e => {
  const p = mapPt(e);
  if (e.pointerType !== 'mouse' && p.x < W * 0.45 && joyId === null) {
    joyId = e.pointerId; joy0 = p; joyEl.style.left = (p.x - 56) + 'px'; joyEl.style.top = (p.y - 56) + 'px'; joyEl.style.bottom = 'auto'; joyEl.classList.add('on');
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
  if (e.pointerId === joyId) { joyId = null; joy.x = joy.y = 0; knob.style.transform = ''; joyEl.style.left = joyEl.style.top = joyEl.style.bottom = ''; joyEl.classList.remove('on'); }
  if (e.pointerId === lookId) lookId = null;
};
layer.addEventListener('pointerup', pUp); layer.addEventListener('pointercancel', pUp);
function bindBtn(el, down, up) {
  el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); try { el.setPointerCapture(e.pointerId); } catch (_) {} el.classList.add('on'); down(); });
  const u = () => { if (!el.classList.contains('on')) return; el.classList.remove('on'); up && up(); };
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => el.addEventListener(n, u));
}
// v6 手游布局：右下大【普攻】+ 弧形 3 技能 + 【闪避】；电脑 WASD 移动 · J 普攻 · U/I/O 技能 · 空格闪避 · E 灭火器
const bAtk = $('bAtk'), bS1 = $('bS1'), bS2 = $('bS2'), bS3 = $('bS3'), bDodge = $('bDodge'), bUse = $('bUse'), appEl = app;
const CD = { s1: 0, s2: 0, s3: 0, dodge: 0 }, CDM = { s1: 2.2, s2: 6, s3: 8, dodge: 1.1 };      // 剩余冷却 / 本次冷却总长（秒）
const setCd = (k, v) => { CD[k] = v; CDM[k] = v; };
for (const [el, k] of [[bS1, 's1'], [bS2, 's2'], [bS3, 's3'], [bDodge, 'dodge']]) { el._k = k; el._cd = el.querySelector('.cd'); el._t = el.querySelector('.cd b'); }
bindBtn(bAtk, () => punchDown(), () => punchUp());
bindBtn(bS1, () => kickDown(), () => kickUp());
bindBtn(bS2, () => doFlurry());
bindBtn(bS3, () => doGrab());
bindBtn(bDodge, () => doDodge());
bindBtn(bUse, () => useDown(), () => { useHeld = false; });
const KEYBTN = { j: bAtk, u: bS1, i: bS2, o: bS3, ' ': bDodge, e: bUse };
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase(); if (k === ' ') e.preventDefault(); if (e.repeat) return;
  keys[k] = true; if (KEYBTN[k]) KEYBTN[k].classList.add('on');
  if (k === 'j') punchDown(); else if (k === 'u') kickDown(); else if (k === 'i') doFlurry(); else if (k === 'o') doGrab(); else if (k === ' ') doDodge(); else if (k === 'e') useDown();
});
window.addEventListener('keyup', e => {
  const k = e.key.toLowerCase(); keys[k] = false; if (KEYBTN[k]) KEYBTN[k].classList.remove('on');
  if (k === 'j') punchUp(); else if (k === 'u') kickUp(); else if (k === 'e') useHeld = false;
});
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; punchUp(); if (P) P.kHold = false; useHeld = false; });
['contextmenu', 'gesturestart', 'dblclick'].forEach(n => document.addEventListener(n, e => e.preventDefault()));
document.addEventListener('touchmove', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });   // v7：滚动中的 touchmove 不可取消，硬取消会刷控制台报错

/* ============ 咏春打斗 ============ */
let P, e1, m1, m2, e2, e3, grandpa, senior, cig, ext;
const enemies = [], crowd = [], walkers = [], sitters = [];
let attacker = null;                           // 同一时间只有一个敌人出手
let extAvailable = false, holding = false, spraying = false, useHeld = false;
let time = 0, started = false, frozen = false, alarmOn = false, cutOn = false, cutPhase = '', rtime = 0;   // cutOn：结尾过场，玩家不再可操作
const PD = 0.26;                               // 一拳 0.26 s（动捕原速）；连到第 3 拳以后提速到 0.19 s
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
  comboB.textContent = '×' + P.combo; comboEl.classList.toggle('on', P.combo >= 3); comboEl.classList.toggle('x2', P.counterT > 0);
  comboEl.classList.remove('hit'); void comboEl.offsetWidth; comboEl.classList.add('hit');
}
// 普攻：连点（或按住）打 4 段连招，第 4 段是重击；停手 0.55 s 连招段数归零
function punchDown() {
  if (!started || frozen || cutOn) return;
  P.held = true; P.heldT = 0; P.queue = Math.min(P.queue + 1, 2);
}
function punchUp() { if (P) P.held = false; }
function startPunch() {
  if (holding) dropExt();
  P.queue = Math.max(0, P.queue - 1); P.hitDone = false; P.hand ^= 1; P.fightT = 3;
  const e = nearestEnemy(2.8), dd = dummyD(); if (e) P.face = faceTo(P, e); else if (dd < 2.2) P.face = dummyAng();   // 自动锁敌：出手就转向最近的敌人
  let heavy = false, dur;
  P.isFlurry = P.flurryN > 0;
  if (P.flurryN > 0) { P.flurryN--; dur = 0.13; }                          // 技能 2【连环拳】：0.13 s 一拳
  else { if (P.chainT <= 0) P.chain = 0; P.chain = P.chain % 4 + 1; heavy = P.chain === 4; dur = heavy ? 0.42 : P.chain === 3 ? 0.2 : PD; }
  P.punchKind = heavy ? 'biu' : 'punch'; P.punchDur = dur; P.punchT = dur; P.chainT = dur + 0.55;
  const clip = heavy ? 'heavy' : (P.hand ? 'punchR' : 'punchL');           // 动捕：拳击直拳 / 重拳
  playOne(P, clip, { dur, fadeIn: 0.04, fadeOut: 0.08 }); P.hitFrac = hitFrac(clip);
  sfx.swing(heavy); if (heavy) voice(P, 'hah');                           // v6.2：每一拳都有破风声，重击低而长 + 一声「哈」
}
function punchLand() {
  const fx = Math.sin(P.face), fz = Math.cos(P.face), kind = P.punchKind;
  for (const e of enemies) {
    if (!hittable(e)) continue;
    const dx = e.g.position.x - P.g.position.x, dz = e.g.position.z - P.g.position.z, d = Math.hypot(dx, dz);
    if (d < 1.4 && (dx * fx + dz * fz) / (d || 1) > 0.3) { hitEnemy(e, kind === 'punch' ? 1 : 3, kind); return; }
  }
  if (hitWalker(kind, 1.4)) return;
  hitDummy(kind);
}
// —— 技能 1【踢】：点一下 = 前蹬；按住 0.3 s = 回旋踢（伤害高、踢得远）；对倒地的人自动变补踢 ——
// v6.5：踢 = 点一下单踢（前蹬，冷却 0.9 s）；按住 0.25 s 起变成连续侧踢，按多久踢多久（最多 5 脚，每脚 0.42 s），松手后冷却 1.2 s
// v6.6：按住 0.16 s 就起第一脚，连踢每脚 0.32 s，上一脚收腿的最后 0.06 s 就接下一脚（第二脚约在按下后 0.42 s 出）
//   理由：单点保持节奏快、能穿插在普攻连招里；长按给「压着对手连踹」的爽感，又不用再记一个按键；侧踢单脚伤害 / 击退比原来的回旋踢小，不会一脚把人踹出连段距离
function kickDown() { if (!started || frozen || cutOn || CD.s1 > 0 || P.flurry) return; P.kHold = true; P.kHoldT = 0; P.kChain = 0; }   // v6.1：连环拳期间不收【踢】的输入，免得把收尾寸劲打断
function kickUp() { if (!P || !P.kHold) return; P.kHold = false; if (P.kChain > 0) { setCd('s1', 1.2); P.kChain = 0; } else doKick(false); }
function doKick(round = false) {
  if (!started || frozen || cutOn || P.state !== 'free' || P.stun > 0 || CD.s1 > 0 || P.dodgeT > 0 || P.flurry) return false;
  setCd('s1', round ? 1.2 : 0.9);
  const ty = round ? 'side' : 'front';
  if (P.kickT > 0 || P.punchT > 0) { P.kickQ = ty; return true; }
  startKick(ty); return true;
}
function startKick(ty) {
  if (holding) dropExt();
  P.kickQ = null; P.queue = 0; P.flurry = false; P.flurryN = 0; P.fightT = 3; P.chainT = 0;
  let e = nearestEnemy(2.6), g = null, gd = 1.9;
  for (const x of enemies) if (grounded(x) && dist(P, x) < gd) { gd = dist(P, x); g = x; }
  if (g && (!e || gd < dist(P, e))) { ty = 'low'; e = g; }
  if (e) P.face = faceTo(P, e); else if (dummyD() < 2.4) P.face = dummyAng();
  P.kickType = ty; P.lastKick = ty; P.kickDur = ty === 'front' ? 0.45 : P.kChain > 0 ? 0.32 : 0.55; P.kickT = P.kickDur; P.kickHit = false;
  const clip = { front: 'kickF', side: 'kickR', low: 'kickR' }[ty];                          // 动捕：空手道前踢 / 回旋踢
  playOne(P, clip, { dur: P.kickDur, fadeIn: 0.05, fadeOut: 0.12 }); P.kickFrac = hitFrac(clip);
  sfx.swing(true); if (ty === 'side' && (P.kChain || 0) % 2 === 1) voice(P, 'hah');
}
const KICK_NAME = { front: '前蹬', side: '侧踢', low: '补踢' };
function kickLand() {
  const ty = P.kickType, fx = Math.sin(P.face), fz = Math.cos(P.face), reach = ty === 'side' ? 1.8 : 1.65;
  for (const e of enemies) {
    if (!(hittable(e) || (ty === 'low' && grounded(e)))) continue;
    const dx = e.g.position.x - P.g.position.x, dz = e.g.position.z - P.g.position.z, d = Math.hypot(dx, dz);
    if (d < reach && (dx * fx + dz * fz) / (d || 1) > 0.3) { hitEnemy(e, ty === 'side' ? (P.kChain > 0 ? 2 : 3) : 2, ty); return; }
  }
  if (hitWalker(ty === 'side' ? 'side' : 'front', reach)) return;
  hitDummy(ty);
}
// v6.5：走廊里散步的路人也能打 —— 只有受击反应（踉跄、后仰 / 弯腰、喊一句、停下来看你），不扣血、不算任务进度，打完继续散步
const WALKER_LINES = ['哎哟！干嘛打我！', '护士你没事吧？', '我就路过……', '别打别打！'];
function hitWalker(kind, reach) {
  const fx = Math.sin(P.face), fz = Math.cos(P.face), pp = P.g.position;
  // v6.6：坐着的人（候诊椅 / 病床边）也能打中：反馈和路人一样（闪白、冲击、拟声字、喊一句），只是人不离开椅子 —— 上身往后仰 / 被踢得弯腰，缓一会儿坐回去
  let pick = null, pd = 9;                                                        // 打离得最近的那一个
  for (const c of walkers.concat(sitters)) {
    if (!c.visible || !c.g.visible) continue;
    const hp = c.pose === 'sit' ? wpos(c.b.spine2, _v2) : c.g.position, dx = hp.x - pp.x, dz = hp.z - pp.z, d = Math.hypot(dx, dz);
    if (d <= reach + (c.pose === 'sit' ? 0.15 : 0) && (dx * fx + dz * fz) / (d || 1) >= 0.3 && d < pd) { pd = d; pick = c; }
  }
  for (const c of pick ? [pick] : []) {
    const seat = c.pose === 'sit', hp = seat ? wpos(c.b.spine2, _v2) : c.g.position;
    const dx = hp.x - pp.x, dz = hp.z - pp.z, d = Math.hypot(dx, dz);
    const nx = dx / (d || 1), nz = dz / (d || 1), isKick = kind === 'front' || kind === 'side' || kind === 'low';
    c.hurtT = 1.8; c.twist = (P.hand ? 1 : -1) * 0.25; c.hits = (c.hits || 0) + 1; c.flash = 0.12;
    if (seat) { c.lean = Math.min((c.lean || 0) + (isKick ? 0.45 : 0.35), 0.7); c.bend = isKick ? 0.25 : 0; c.lookP = 2.5; }
    else {
      c.knock.set(nx * (isKick ? 3.2 : 1.5), 0, nz * (isKick ? 3.2 : 1.5)); c.moveAmt = 0;
      if (isKick) { c.bend = Math.min(c.bend + 0.5, 0.7); c.lean *= 0.3; } else c.lean = Math.min(c.lean + 0.32, 0.6);
    }
    const sh = seat ? wpos(c.b.lArm, _v1).y : c.sh, hx = hp.x - nx * 0.22, hy = sh - (isKick ? 0.3 : 0.05), hz = hp.z - nz * 0.22;
    hitFx(hx, hy, hz); ringFx(hx, hy, hz, 0.45, 0xfff6d8, 0.18); bamText(hx, hy + 0.25, hz, false, isKick ? 'kick' : 'punch');
    if (isKick) sfx.kick(false); else sfx.punch(1); addShake(0.04); hitstop = 0.03;
    voice(c, c.hits % 2 ? 'ouch' : 'grunt');
    if (c.sayT <= 0.4) say(c, WALKER_LINES[(c.hits - 1) % WALKER_LINES.length], 1.8);
    return true;
  }
  return false;
}
function sparks(x, y, z, n = 7) { for (let i = 0; i < n; i++) puff(i % 2 ? 0xffe9a0 : 0xffffff, x, y, z, rand(-2.5, 2.5), rand(0.5, 3), rand(-2.5, 2.5), rand(0.18, 0.32), 0.09, 0.02, 1, -12); }
// kind：punch / biu / elbow（上盘）· front / side（中盘）· low（下盘）· 命中部位决定受击反应
function hitEnemy(e, dmg, kind) {
  const dx = e.g.position.x - P.g.position.x, dz = e.g.position.z - P.g.position.z, d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d;
  const isKick = kind === 'front' || kind === 'side' || kind === 'low', down = grounded(e);
  // 格挡：约 20% 概率举手架住（每秒最多判一次），之后的拳脚全被弹开，要先拍手破防
  if (e.state === 'fight' && !e.noBlock && e.blockCd <= 0) { e.blockCd = 0.9; if (Math.random() < 0.2) { e.state = 'block'; e.t = 0; if (!P.blockTip) { P.blockTip = true; floatText(e.g.position, e.headH + 0.15, '格挡 → 🦵 踢破防'); } } }
  if (e.state === 'block' && (isKick || kind === 'biu')) {                                  // v6：踢和第 4 段重击能破防
    e.state = 'stagger'; e.t = 0; e.lean = 0.5; sfx.clap(); P.counterT = Math.max(P.counterT, 2.5); bamText(e.g.position.x, e.headH + 0.2, e.g.position.z, true, '破防！');
  }
  if (e.state === 'block') {
    sparks(e.g.position.x - nx * 0.3, e.sh - 0.02, e.g.position.z - nz * 0.3); sfx.block(); addShake(0.06); hitstop = 0.035; bamText(e.g.position.x - nx * 0.3, e.sh + 0.2, e.g.position.z - nz * 0.3, false, 'block', 'cool');
    P.knock.set(-nx * 3.6, 0, -nz * 3.6); e.flash = 0.05; P.comboT = Math.max(P.comboT, 1.2);
    return;
  }
  const x2 = P.counterT > 0; if (x2) dmg *= 2;
  e.hp -= dmg;
  if (e.finisher && kind !== e.finisher) e.hp = Math.max(e.hp, 1);
  if (e.needParry && P.parries < 1) e.hp = Math.max(e.hp, 6);
  const push = { punch: 1.5, biu: 3.4, elbow: 1.0, front: 4.2, side: 7.5, low: 0.6 }[kind] * (kind === 'side' && P.kChain > 0 ? 0.4 : 1);   // v6.5：连续侧踢每脚只踹退一点，能一直踢中
  e.knock.x += nx * push; e.knock.z += nz * push; e.hitT = 0.3; e.flash = 0.07; e.twist = (P.hand ? 1 : -1) * 0.25;
  let fy = e.sh - 0.05 + rand(-0.08, 0.1);
  if (kind === 'punch') e.lean = Math.min(e.lean + 0.28, 0.7);                              // 打头/胸：后仰
  else if (kind === 'biu') { e.lean = Math.min(e.lean + 0.55, 0.85); fy = e.headH - 0.2; }
  else if (kind === 'elbow' || kind === 'front') { e.bend = Math.min(e.bend + 0.55, 0.75); e.lean *= 0.3; fy = e.sh - 0.38; }   // 打腹：弯腰
  else if (kind === 'side') { e.bend = Math.min(e.bend + 0.35, 0.6); e.lean = Math.min(e.lean + 0.2, 0.5); fy = e.sh - 0.25; }
  else if (kind === 'low') {                                                                // 踢腿：单膝跪；倒地的再补一脚
    fy = down ? 0.25 : 0.4;
    if (down) { moveBody(e.g.position, nx * 0.25, nz * 0.25, 0.3); if (e.state === 'getup' && !e.swept) { e.swept = true; e.state = 'slump'; e.t = 0.45; layDown(e); } }
    else if (e.hp > 0) { if (attacker === e) attacker = null; e.state = 'kneel'; e.t = 0; }
  }
  P.combo++; P.comboT = 1.6; showCombo(); progress();
  hitFx(e.g.position.x - nx * 0.22, fy, e.g.position.z - nz * 0.22);
  { const hx = e.g.position.x - nx * 0.22, hz = e.g.position.z - nz * 0.22, heavy = isKick || kind !== 'punch';              // v5：冲击波环 + 漫画字 + 速度线
    ringFx(hx, fy, hz, heavy ? 0.85 : 0.45, heavy ? 0xffe27a : 0xfff6d8, heavy ? 0.26 : 0.18);
    const bigHit = kind === 'side' || kind === 'biu' || e.hp <= 0, fl = P.isFlurry && kind === 'punch';                     // v6.2：重击 = 大字 + 爆炸框 + 集中线 + 顿帧
    if (!fl || P.flurryN % 2 === 0) bamText(hx, fy + 0.25, hz, bigHit, isKick ? 'kick' : kind === 'punch' ? 'punch' : 'heavy');
    if (bigHit) speedLines(e.hp <= 0 ? 0.42 : 0.3);
    if (isKick) { sfx.kick(kind === 'side'); addShake(kind === 'side' ? 0.16 : 0.09); hitstop = kind === 'side' ? 0.1 : 0.055; }
    else if (fl) { sfx.flurry(6 - P.flurryN); addShake(0.04); hitstop = 0.022; }
    else if (kind === 'punch') { sfx.punch(P.combo); addShake(x2 ? 0.07 : 0.04); hitstop = P.combo === 1 ? 0.07 : 0.028; }
    else { sfx.heavy(); addShake(0.12); hitstop = 0.085; }
    if (e.hp <= 0) hitstop = Math.max(hitstop, 0.11);
    // 受击嗓音：打倒 = 「哎哟」，重击 / 隔一拳 = 闷哼（男女老少音高不同，见 VOICE）
    if (e.hp <= 0) voice(e, 'ouch'); else if (heavy || P.combo % 2 === 1) voice(e, 'grunt'); }
  if (e.hp <= 0) { if (down) { e.ko = true; e.state = 'down'; e.t = 0; if (attacker === e) attacker = null; if (markTarget === e.g) setMark(null); } else knockOut(e, nx, nz); return; }
  if (e.state !== 'kneel' && !down && --e.poise <= 0) tryWindup(e);
}
function knockOut(e, nx, nz) {
  e.ko = true; e.state = 'ko'; e.t = 0; e.knock.set(nx * 4.2, 0, nz * 4.2); e.spinDir = Math.random() < 0.5 ? 1 : -1; playOne(e, 'fall', { dur: 0.95, hold: true, fadeIn: 0.1 });   // 动捕：仰面摔倒
  if (attacker === e) attacker = null;
  if (markTarget === e.g) setMark(null);
  e.sayT = 0; if (e.tag) e.tag.say.textContent = '';
}
function tryWindup(e) {
  if (attacker || e.state !== 'fight' || P.state !== 'free' || e.noAttack) { e.poise = 3; return; }
  if (!e.atkFixed) e.atk = Math.random() < 0.5 ? 'push' : 'swing';
  attacker = e; e.state = 'windup'; e.wt = e.firstWind || 0.5; e.firstWind = 0; e.struck = false;
  { const cl = e.atk === 'push' ? 'push' : 'swing'; playOne(e, cl, { ts: ANIM.meta[cl].hit / (e.wt + 0.12), states: ['windup', 'strike'], fadeIn: 0.12 }); }   // 动捕：推 / 抡拳，命中帧对到判定时刻
  e.poise = Math.round(rand(9, 13)); sfx.warn();
}
// —— 【闪避】：向摇杆方向滑步（不推摇杆就向后撤），0.42 s 无敌；对方出手前摇时闪 = 完美闪避，对方露破绽、伤害 ×2 ——
function doDodge() {
  if (!started || frozen || cutOn || P.state !== 'free' || P.stun > 0 || CD.dodge > 0) return false;
  if (holding) dropExt();
  setCd('dodge', 1.1);
  refundFlurry();
  // v6.5：不再向后滑步 —— 原地侧身闪：脚下只横移半步（约 0.35 m），上身拧转 + 侧倾让开拳路；
  //       左右由摇杆 / A·D 决定，没推就左右轮流。无敌 0.42 s、完美闪避判定不变
  const pp = P.g.position;
  const ix = joy.x + (keys.d ? 1 : 0) - (keys.a ? 1 : 0);
  const side = Math.abs(ix) > 0.25 ? Math.sign(ix) : (P.dodgeSide = -(P.dodgeSide || -1));   // +1 = 往右闪（镜头视角）
  const e0 = nearestEnemy(3.2); if (e0) P.face = faceTo(P, e0);
  const rx = Math.cos(P.face), rz = -Math.sin(P.face);                         // 她自己的右手方向
  const fyx = -Math.cos(yaw), fyz = Math.sin(yaw), s2 = (rx * fyx + rz * fyz) >= 0 ? side : -side;   // 把镜头的「右」换算到她的左右
  P.dodgeT = 0.26; P.dodgeV.set(rx * s2 * 1.35, 0, rz * s2 * 1.35); P.inv = 0.42; P.dodgeBack = false; P.dodgeS = s2; P.dodgeT0 = 0.26;
  P.punchT = 0; P.kickT = 0; P.queue = 0; P.kickQ = null; P.flurry = false; P.flurryN = 0; P.kHold = false; P.chainT = 0; stopOne(P); P.fightT = Math.max(P.fightT, 1.5);
  sfx.dodge(); dustBurst(pp.x, 0.05, pp.z, 6, 1.4);
  const e = attacker && (attacker.state === 'windup' || (attacker.state === 'strike' && !attacker.struck)) && dist(P, attacker) < 3 ? attacker : null;
  if (e) {
    attacker = null; e.state = 'stagger'; e.t = 0; e.lean = 0.55;
    P.counterT = 3.5; P.parries++; slow(0.25, 0.4); sfx.perfect(); addShake(0.08); speedLines(0.4); progress();
    bamText(pp.x, P.headH + 0.25, pp.z, true, '完美闪避！', 'cool'); showCombo();
  } else pakDummy();
  return true;
}
function hurtPlayer(e) {
  if (P.inv > 0) { bamText(P.g.position.x, P.headH + 0.1, P.g.position.z, false, 'dodge', 'cool'); return; }                    // 闪避无敌帧
  const a = faceTo(e, P), push = e.atk === 'push', kn = push ? 9 : 5.5;                // 推：伤害小但推得远；挥拳：疼
  P.hp = Math.max(10, P.hp - (push ? 6 : 12)); P.hurtT = 2; P.knock.set(Math.sin(a) * kn, 0, Math.cos(a) * kn); P.stun = push ? 0.3 : 0.38; P.lean = push ? 0.25 : 0.4;
  refundFlurry();
  P.combo = 0; P.queue = 0; P.charging = false; P.kickT = 0; P.kickQ = null; P.flurry = false; P.flurryN = 0; P.kHold = false; P.chainT = 0; comboEl.classList.remove('on'); stopOne(P);
  sfx.thump(); voice(P, 'ouch'); addShake(push ? 0.18 : 0.25); bamText(P.g.position.x, P.headH + 0.1, P.g.position.z, false, 'hurt', 'pink');
}
// v6.1：连环拳没打完就被闪避 / 挨打 / 过肩摔打断 → 退还大部分冷却（只留 1.5 s），不白白丢掉收尾寸劲
function refundFlurry() { if (P.flurry && CD.s2 > 1.5) setCd('s2', 1.5); }
// —— 技能 2【连环拳】：1 秒内 7 下快拳，最后接一记寸劲把人打飞 ——
function doFlurry() {
  if (!started || frozen || cutOn || P.state !== 'free' || P.stun > 0 || CD.s2 > 0 || P.dodgeT > 0) return false;
  if (holding) dropExt();
  setCd('s2', 6); P.flurry = true; P.flurryN = 7; P.flurryUsed = (P.flurryUsed || 0) + 1; P.fightT = 3; P.kickQ = null; P.queue = 0;
  voice(P, 'hah');
  return true;
}
// —— 寸劲（连环拳的收尾）——
function doCun() {
  if (P.state !== 'free' || P.stun > 0) return;
  const e = nearestEnemy(2.4);
  P.combo = 0; comboEl.classList.remove('on');
  if (!e) { P.chain = 3; P.chainT = 1; P.queue = 1; return; }                 // 没有敌人（打木人桩）：收尾换成一记重击
  P.state = 'cun'; P.cunT = 0; P.cunE = e; P.cunHit = false; P.face = faceTo(P, e); P.fightT = 3;
  playOne(P, 'heavy', { ts: ANIM.meta.heavy.hit / 0.14, fadeIn: 0.04 });
}
function updateCun(dt) {
  const e = P.cunE; P.cunT += dt;
  if (!P.cunHit) {
    const d = dist(P, e); P.face = faceTo(P, e);
    if (d > BODY_PE + 0.1) moveBody(P.g.position, Math.sin(P.face) * 6 * dt, Math.cos(P.face) * 6 * dt, 0.28);   // v6.1：前冲停在身体外
    if (P.cunT >= 0.14) {
      P.cunHit = true;
      const nx = Math.sin(P.face), nz = Math.cos(P.face);
      const fin = e.finisher === 'cun' && e.hp <= e.maxHp * 0.6;
      e.hp = fin ? 0 : Math.max(e.finisher ? 1 : 0, e.hp - 8);
      if (attacker === e) attacker = null;
      e.state = 'fly'; e.t = 0; e.from = e.g.position.clone(); e.flyTo = fin ? e.cunTarget : null; e.flyV = new V3(nx * 13, 0, nz * 13); e.flyD = 0; e.lean = 0.5; e.flash = 0.1;
      if (fin) { e.ko = true; if (markTarget === e.g) setMark(null); }
      slow(0.18, 0.3); orbit(0.5); camZoom = 1; addShake(0.5); hitstop = 0.1; sfx.cun(); voice(P, 'hah'); voice(e, 'scream', 0.05); bigText('寸劲！'); progress();
      ringFx(e.g.position.x - nx * 0.2, e.sh - 0.1, e.g.position.z - nz * 0.2, 1.5, 0xffd84a, 0.4); bamText(e.g.position.x, e.sh + 0.3, e.g.position.z, true, 'heavy'); speedLines(0.5);
      hitFx(e.g.position.x - nx * 0.2, e.sh - 0.1, e.g.position.z - nz * 0.2); dustBurst(e.g.position.x, 0.05, e.g.position.z, 6, 1.5);
    }
  }
  if (P.cunT > 0.55) P.state = 'free';
}
// —— 过肩摔 ——
function doGrab() {
  if (!started || frozen || cutOn || P.state !== 'free' || P.stun > 0 || CD.s3 > 0 || P.dodgeT > 0) return;
  const e = nearestEnemy(1.9);
  if (!e) { floatText(P.g.position, P.headH, '贴近才能摔', 'small'); return; }
  if (e.finisher === 'throw' && e.hp > e.maxHp * 0.4) { floatText(e.g.position, e.headH + 0.1, '还摔不动！', 'small'); return; }
  if (holding) dropExt();
  if (attacker === e) attacker = null;
  refundFlurry(); setCd('s3', 8); P.flurry = false; P.flurryN = 0; P.kickQ = null; P.kHold = false;
  P.state = 'throw'; P.throwT = 0; P.throwE = e; P.punchT = 0; P.queue = 0; P.charging = false; P.fightT = 3;
  e.state = 'held'; e.sayT = 0; if (e.tag) e.tag.say.textContent = '';
  if (markTarget === e.g) setMark(null);
  const pp = P.g.position, ep = e.g.position;
  let dx = ep.x - pp.x, dz = ep.z - pp.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
  P.face = Math.atan2(dx, dz); e.from = ep.clone(); e.yaw0 = e.face;
  e.final = e.finisher === 'throw';
  P.shift0 = pp.clone(); P.shift1 = pp.clone();
  e.thR = 0.55 + (e.s > 1.08 ? 0.05 : 0); e.thHip = e.thHip || new V3(); e.thPin = 0; e.tuck = 0;       // v6.3：背对背站定时两人中心距 0.55–0.6 m，躯干之间留缝
  e.ang0 = Math.atan2(-dx, -dz) + Math.PI; e.r0 = Math.max(d, e.thR);                           // v6.1：对方相对主角的方位 / 距离（抓住后绕到她背后）
  if (e.final) { e.land = new V3(BED.x - 0.05, 0.6, BED.z[1]); e.landYaw = -Math.PI / 2; P.throwDur = 1.15; e.arc = 0.45; }
  else {
    // 防穿模：先看身后 2.5 m 有没有墙/家具；被挡就换方向（左右 → 斜前 → 正前），哪边都挤就先往空地挪半步再摔
    const back = Math.atan2(-dx, -dz); let best = null;
    for (const o of [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1, Math.PI]) {
      const a = back + o, sx = Math.sin(a), sz = Math.cos(a), c = clearDist(pp.x, pp.z, sx, sz, 2.5, 0.45);
      if (!best || c > best.c + 0.01) best = { a, sx, sz, c };
      if (c >= 2.5) break;
    }
    if (best.c < 2.0) { moveBody(P.shift1, -best.sx * 0.5, -best.sz * 0.5, 0.28); best.c = clearDist(P.shift1.x, P.shift1.z, best.sx, best.sz, 2.5, 0.45); }
    // v6.1：落点（胯）离主角 1.25–1.5 m —— 人躺下后头朝主角、脚朝外（真实过肩摔的落法），头离她的脚还有 30 cm 以上，不压在她身上
    const L = clamp(best.c - 0.55, 1.25, 1.5);
    e.land = new V3(P.shift1.x + best.sx * L, 0, P.shift1.z + best.sz * L); moveBody(e.land, 0, 0, 0.45);
    const lu = Math.atan2(e.land.x - P.shift1.x, e.land.z - P.shift1.z), ll = Math.hypot(e.land.x - P.shift1.x, e.land.z - P.shift1.z);
    e.landYaw = layYaw(e.land.x, e.land.z, ll < 1.15 ? lu + Math.PI / 2 : lu); P.throwDur = 1.0; e.arc = 0.1;      // 落点被挤到身边：横着躺
  }
  P.face0 = P.face; P.face1 = Math.atan2(e.land.x - P.shift1.x, e.land.z - P.shift1.z);
  { const o = e.lieHip || _v1.set(0, 0.12, 0), f = e.landYaw;                                     // v6.3：落地那一刻胯骨该在的位置 = 躺姿（倒地剪辑最后一帧）的胯骨位置 → 落地不用再切姿势
    e.landHip = new V3(e.land.x + o.x * Math.cos(f) + o.z * Math.sin(f), e.land.y + (e.land.y > 0 ? 0.08 : 0) + o.y, e.land.z - o.x * Math.sin(f) + o.z * Math.cos(f)); }
  slow(0.4, 1.1); orbit(0.9); sfx.grab(); voice(e, 'eh'); e.thLift = false; progress();
}
// 沿某方向能走多远不碰到东西（半径 r 的圆，步长 0.15）
function clearDist(x, z, dx, dz, max, r) { for (let d = 0.15; d <= max + 1e-6; d += 0.15) if (!freeAt(x + dx * d, z + dz * d, r)) return d - 0.15; return max; }
// 躺下以后身体有 1.8 m 长：挑一个头脚都不进墙的朝向
function layYaw(x, z, pref) {
  for (const o of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) { const a = pref + o, sx = Math.sin(a), sz = Math.cos(a); if ([-0.95, -0.5, 0.5, 0.95].every(k => freeAt(x + sx * k, z + sz * k, 0.2))) return a; }
  return pref;
}
// v6.1 重做：三段式过肩摔，全程两人身体不重叠
//   ① 抓住（0–TA）：主角转身背对对方，对方沿圆弧被拉到她背后（两人中心距 0.55，躯干之间留缝），不从她身体里穿过去
//   ② 背起（TA–TB）：对方的胯沿她的背升到头顶上方，身体前翻到接近水平横在她肩上；她弯腰顶起
//   ③ 摔出（TB–1）：胯沿抛物线越过她落到身前 1.25 m 以外，继续前翻到仰面着地（头朝她、脚朝外）
// v6.3 姿势过渡：被摔的人不再是「站姿整体转」——
//   背起时收腿、屈膝、含胸（蜷）；过肩那一下身体水平、蜷着搭在她肩上；下落前半程腿甩直、挺腰（弓），
//   同时把动捕「倒地」最后一帧（仰躺）按权重混进来，rig 的整体转角相应补偿（总朝向 = rig 转角 − 躺姿自带的 90°），
//   到落地前躺姿权重 = 1、rig 转满一圈 = 0 → 和落地后的躺姿完全是同一个姿势，没有瞬切。
// 位置按「胯骨」来钉：每帧动画算完后把胯骨对到轨迹点上（throwPin），混入躺姿、蜷身都不会让人偏离轨迹
const TH_A = 0.3, TH_B = 0.56, THROW_LOW = ['head', 'spine2', 'hips', 'lLeg', 'rLeg', 'lFoot', 'rFoot', 'lHand', 'rHand'];
function updateThrow(dt) {
  const e = P.throwE, pp = P.g.position, ep = e.g.position; P.throwT += dt;
  const t = Math.min(P.throwT / P.throwDur, 1), kA = ease(clamp(t / TH_A, 0, 1));
  pp.x = lerp(P.shift0.x, P.shift1.x, kA); pp.z = lerp(P.shift0.z, P.shift1.z, kA);
  P.face = lerpAngle(P.face0, P.face1, kA);
  if (t >= TH_A && !e.thLift) { e.thLift = true; sfx.lift(); voice(P, 'hah'); voice(e, 'scream', 0.08); }      // v6.2：背起的一瞬间
  const ux = Math.sin(P.face1), uz = Math.cos(P.face1), hip0 = e.PIV, backR = e.thR, H = e.thHip;
  // 过顶高度：胯骨比主角的头高 0.58 m，胸口和头从她头上掠过
  const top = wpos(P.b.head, _v2).y + 0.58;
  let pitch, yaw, w = 0, tuck = 0, bend = 0, arch = 0, pin = 0, clear = 0, arm = 0;
  if (t < TH_A) {
    const a = lerpAngle(e.ang0, P.face1 + Math.PI, kA), r = lerp(e.r0, backR, kA);
    ep.set(pp.x + Math.sin(a) * r, 0, pp.z + Math.cos(a) * r); pitch = 0.1 * kA; yaw = lerpAngle(e.yaw0, P.face1, kA); bend = 0.1 * kA;
    e.thY0 = wpos(e.b.hips, _v2).y;
  } else if (t < TH_B) {
    const k = (t - TH_A) / (TH_B - TH_A), off = lerp(-backR, -0.1, k * k * k);
    H.set(pp.x + ux * off, lerp(e.thY0, top, Math.sin(k * Math.PI / 2)), pp.z + uz * off);
    pitch = lerp(0.1, 1.62, k * k); yaw = P.face1; pin = clamp(k / 0.25, 0, 1);
    tuck = ease(clamp((k - 0.3) / 0.7, 0, 1)); bend = lerp(0.1, 0.36, ease(k));                               // 离地就开始收腿、含胸
    if (!e.final) { _v1.set(H.x, 0, H.z); moveBody(_v1, 0, 0, 0.3); H.x = _v1.x; H.z = _v1.z; }
  } else {
    const k = (t - TH_B) / (1 - TH_B), kh = 1 - (1 - k) * (1 - k), sx = pp.x - ux * 0.1, sz = pp.z - uz * 0.1, L = e.landHip;      // 水平先快后慢：先越过她的头，再往下掉
    H.set(lerp(sx, L.x, kh), top + (L.y - top) * (e.final ? k * k * k : k * k) + Math.sin(k * Math.PI) * e.arc, lerp(sz, L.z, kh));
    w = ease(clamp((k - 0.25) / 0.6, 0, 1));                                                        // 躺姿权重：下落 25% 起混入，85% 时已是完整的仰躺
    pitch = lerp(1.62, Math.PI * 1.5, 1 - Math.pow(1 - k, 1.6)) + w * Math.PI / 2;       // 翻转先快后慢：离开她肩膀时已经在转，下落过半背已朝下；                         // rig 转角补上躺姿自带的后仰
    tuck = 1 - ease(clamp(k / 0.85, 0, 1)); bend = 0.36 * (1 - ease(clamp(k / 0.4, 0, 1))); arm = Math.sin(clamp(k / 0.85, 0, 1) * Math.PI) * 0.8;          // 过肩后腿甩直
    arch = Math.sin(clamp((k - 0.15) / 0.65, 0, 1) * Math.PI) * 0.32;                               // 中段挺腰（弓），落地前收平
    yaw = lerpAngle(P.face1, e.landYaw, ease(k)); pin = 1; clear = 1 - ease(clamp((k - 0.7) / 0.3, 0, 1));
    if (!e.final && clear > 0) { _v1.set(H.x, 0, H.z); moveBody(_v1, 0, 0, 0.3); H.x = lerp(H.x, _v1.x, clear); H.z = lerp(H.z, _v1.z, clear); }      // 夹紧：被摔的人不进墙、不进家具
    if (!e.one || e.one.name !== 'fall') playOne(e, 'fall', { at: 1, hold: true, fadeIn: 1e6 });
    e.ow.fall = w;
  }
  e.thPin = pin; e.thClear = clear; e.thFloor = e.land.y > 0 && t > 0.8 ? e.land.y : 0;
  if (pin > 0) { ep.x = H.x; ep.z = H.z; }                                                          // 先摆个大概，动画算完后 throwPin 再把胯骨对准
  e.rig.position.y = hip0; e.rig.rotation.x = pitch; e.face = yaw; e.yawOff = 0; e.lean = arch; e.bend = bend; e.tuck = tuck; e.armUp = arm;
  if (t >= 1) {
    e.thPin = 0; e.tuck = 0; e.armUp = 0;
    ep.copy(e.land); layDown(e); ep.y = e.land.y + (e.land.y > 0 ? 0.08 : 0) + (e.lieLift || 0); e.face = e.landYaw; e.t = 0;      // v6.4：落地帧按最低骨骼抬起（和 landHip 用的是同一个量，不会跳）
    if (e.final) { e.hp = 0; e.ko = true; e.state = 'bed'; }
    else { e.hp = Math.max(e.finisher ? 1 : 0, e.hp - 10); if (e.hp <= 0) { e.ko = true; e.state = 'down'; } else e.state = 'slump'; }
    slowT = 0; addShake(0.8); hitstop = 0.12; sfx.slam(); voice(e, 'oof', 0.06); bigText('过肩摔！'); bamText(ep.x, e.land.y + 0.7, ep.z, true, 'slam'); speedLines(0.45);
    dustBurst(ep.x, e.land.y + 0.05, ep.z, 16, 3.2);
    // 砸地瞬间：低角度特写
    const a = P.face1 + 2.2; cine.pos.set(ep.x + Math.sin(a) * 2.3, e.land.y + 0.35, ep.z + Math.cos(a) * 2.3); cine.look.set(ep.x, e.land.y + 0.35, ep.z); cine.t = 1.3;
    P.state = 'free'; P.throwE = null; P.combo = 0; comboEl.classList.remove('on');
  }
}
// 动画算完后：把被摔的人的胯骨对到轨迹点上；下落时最低的骨骼不低于地面 / 床面
function throwPin(e) {
  const ep = e.g.position, k = e.thPin; e.g.updateMatrixWorld(true); wpos(e.b.hips, _v1);
  ep.x += (e.thHip.x - _v1.x) * k; ep.y += (e.thHip.y - _v1.y) * k; ep.z += (e.thHip.z - _v1.z) * k;
  if (e.thClear > 0) {
    e.g.updateMatrixWorld(true); let low = 9;
    for (const bn of THROW_LOW) { const y = wpos(e.b[bn], _v2).y; if (y < low) low = y; }
    const up = (e.thFloor + 0.07 - low) * e.thClear + (e.thFloor + 0.03 * e.s - low) * (1 - e.thClear); if (up > 0) ep.y += up;      // v6.4：快落地时也不让最低的骨骼低于鞋底厚度
  }
  e.g.updateMatrixWorld(true);
}
// 量一下这个人躺平（倒地剪辑最后一帧）时胯骨相对脚下原点的位置（面朝 0 时的局部坐标）
function measureLie(e) {
  const sp = e.g.position.clone(), sf = e.face, rq = e.rig.quaternion.clone(), ry = e.rig.position.y, gf = e.gfix;
  e.g.position.set(0, 0, 0); e.face = 0; layDown(e); animate(e, 0, true); e.g.updateMatrixWorld(true); e.lieHip = wpos(e.b.hips).clone();
  { let low = 9; for (const bn of THROW_LOW) { const y = wpos(e.b[bn], _v2).y; if (y < low) low = y; } e.lieLift = clamp(0.035 * e.s - low, 0, 0.12); e.lieHip.y += e.lieLift; }   // v6.4：躺姿里最低的骨骼（脚踝）抬到离地 3.5 cm（骨骼在脚踝中心，鞋底正好贴地），大块头不再脚陷进地里
  e.one = null; e.ow.fall = 0; act(e, 'fall').setEffectiveWeight(0); e.g.position.copy(sp); e.face = sf; e.rig.quaternion.copy(rq); e.rig.position.y = ry; e.gfix = gf; e.lay = 0; e.layStatic = false; e.layCacheKey = null; animate(e, 0, true);
}
// —— 灭火器 ——
function useDown() {
  if (!started || frozen || cutOn || P.state !== 'free') return;
  if (holding) { useHeld = true; return; }
  if (extAvailable && extDist() < 1.8) { holding = true; extDown = false; sfx.pick(); progress(); }
}
// v6.5：灭火器不再「瞬移回墙上」—— 松手就放在她脚边：没喷完的立着放（还能再捡），喷空了的横倒在地上，一直留在场上
let extDown = false;
const extDist = () => Math.hypot(P.g.position.x - ext.position.x, P.g.position.z - ext.position.z);
function dropExt() {
  holding = false; spraying = false; useHeld = false; sfx.spray(false);
  const f = P.face, empty = !e2.sprayable || e2.ko, p = new V3(P.g.position.x + Math.sin(f + 1.2) * 0.42, 0, P.g.position.z + Math.cos(f + 1.2) * 0.42);
  moveBody(p, 0, 0, 0.12);
  ext.position.copy(p); extDown = true;
  if (empty) { ext.rotation.set(0, f + 0.6, Math.PI / 2); ext.position.y = 0.075; } else ext.rotation.set(0, f, 0);
  sfx.clatter();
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
      e2.sprayT += dt; e2.bend = 0.35; e2.U.uWhite.value = clamp(e2.sprayT / 2, 0, 1) * 0.8; progress();
      // v6.2：干粉把烟吹散（烟雾粒子顺着喷射方向被卷走、很快变淡），喷 0.7 秒烟头熄灭
      blowT = 0.3; blowV.set(fx * 7, 0.6, fz * 7);
      cigLit = Math.max(0, 1 - e2.sprayT / 0.7);
      if (cigLit <= 0 && !cigOut) { cigOut = true; sfx.hiss(); bamText(cigTip.x, cigTip.y + 0.15, cigTip.z, false, 'hiss', 'cool'); for (let i = 0; i < 5; i++) puff(0xbdb8b2, cigTip.x, cigTip.y, cigTip.z, fx * rand(1, 3) + rand(-0.5, 0.5), rand(0.3, 1), fz * rand(1, 3) + rand(-0.5, 0.5), rand(0.5, 0.9), 0.06, 0.5, 0.5); }
      if (e2.sayT < 0.2) { say(e2, e2.sprayT > 1 ? '别、别喷了！' : '咳咳！', 0.9, null); voice(e2, 'cough'); }
      if (e2.sprayT >= 2) {
        cig.dropped = true; debris.push({ m: cig, v: new V3(rand(-1.5, 1.5), 3.2, rand(0.5, 2)), t: 0 }); addShake(0.2);
        e2.sprayable = false; e2.state = 'stun'; e2.t = 0; e2.active = true; e2.gesture = null;
      }
    }
  }
}

/* —— v6.2 香烟：放大的烟（远处看得清）+ 发光的烟头 + 持续上升、扩散、变淡的烟雾粒子 ——
   v6.3：烟雾换成不规则的柔边贴图（每粒随机朝向、慢慢转）；烟跟着手的动作飘（继承烟头速度）；吸的时候烟头明显变亮变大、侧流烟变少；
        吐烟是嘴边连着喷出的一团；头顶常驻一片很淡的烟霭 + 远处粒子略放大 → 走廊另一头也看得出在抽烟。粒子池：手机 18 / 电脑 40 */
const SMOKE_N = MOBILE ? 18 : 40, smokes = [], cigTip = new V3(), cigPrev = new V3(), cigVel = new V3(), cigDir = new V3(), blowV = new V3(), _Y = new V3(0, 1, 0), CIG_LEN = 0.178;
let cigEmber = null, cigGlow = null, cigHaze = null, smokeTex = null, cigLit = 1, cigOut = false, smokeAcc = 0, smokeI = 0, blowT = 0, dragS = 0, exN = 0, exAcc = 0, cigInit = false;
function buildCig() {
  smokeTex = canvasTex(128, 128, (x, w, h) => {                                                      // 几团错开的软圆叠成一小朵不规则的烟
    for (const [cx, cy, r, a] of [[64, 66, 50, 0.7], [44, 52, 32, 0.56], [84, 56, 30, 0.54], [58, 86, 32, 0.5], [80, 82, 26, 0.44], [40, 78, 22, 0.38], [70, 40, 22, 0.34]]) {
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(0.5, `rgba(255,255,255,${a * 0.5})`); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, w, h); }
  });
  cig = new THREE.Group();
  const add = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; cig.add(m); return m; };
  add(new THREE.CylinderGeometry(0.0115, 0.0115, 0.045, 8), std(0xe8a860), 0.0225);                    // 滤嘴
  add(new THREE.CylinderGeometry(0.011, 0.011, 0.125, 8), M.paper, 0.1075);                            // 烟身（比真烟粗长一倍，卡通夸张）
  cigEmber = add(new THREE.SphereGeometry(0.017, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff5a1e, toneMapped: false, fog: false }), CIG_LEN - 0.006); cigEmber.userData.noOutline = true;
  outlineGroup(cig, 0.0026);
  cigGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0xff5a14, transparent: true, depthWrite: false, opacity: 0.85, fog: false }));   // 普通混合：浅色墙前也是橙红色（叠加混合会发白）
  cigGlow.position.y = CIG_LEN - 0.006; cigGlow.renderOrder = 4; cig.add(cigGlow); scene.add(cig);
  cigHaze = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, color: 0xa7b1c6, transparent: true, depthWrite: false, opacity: 0 })); cigHaze.visible = false; scene.add(cigHaze);
  for (let i = 0; i < SMOKE_N; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, color: 0xa9b3c8, transparent: true, depthWrite: false, opacity: 0 }));   // 偏蓝灰：奶油色的墙前也看得出是烟
    sp.visible = false; scene.add(sp); smokes.push({ s: sp, v: new V3(), life: 0, max: 1, s0: 0.05, s1: 0.5, a: 0.5, ph: 0, rot: 0 });
  }
}
function emitSmoke(x, y, z, vx, vy, vz, life, s0, s1, a) {
  const p = smokes[smokeI = (smokeI + 1) % SMOKE_N];
  p.s.position.set(x, y, z); p.v.set(vx, vy, vz); p.life = p.max = life; p.s0 = s0; p.s1 = s1; p.a = a; p.ph = rand(0, 6.28); p.rot = rand(-0.5, 0.5); p.s.material.rotation = rand(0, 6.28); p.s.visible = true; p.s.scale.setScalar(s0);
}
function updateCig(dt) {
  if (blowT > 0) blowT -= dt;
  let hazeT = 0, far = 0;
  if (cig && !cig.dropped && e2.visible) {
    // 夹在右手指间：手腕往指尖方向 8 cm，烟头朝前上方
    wpos(e2.b.rFore, _v1); wpos(e2.b.rHand, _v2); _t.subVectors(_v2, _v1).normalize();
    const f = e2.face, up = e2.ikR.p.y > e2.sh - 0.2 ? 1 : 0; e2.cigUp = (e2.cigUp || 0) + (up - (e2.cigUp || 0)) * (1 - Math.exp(-8 * dt));
    const lx = lerp(-0.3, -0.42, e2.cigUp), lz = lerp(0.7, 0.9, e2.cigUp); cigDir.set(lx * Math.cos(f) + lz * Math.sin(f), lerp(0.62, 0.12, e2.cigUp), -lx * Math.sin(f) + lz * Math.cos(f)).normalize();   // 放下时烟头朝上，凑到嘴边时放平
    cig.position.copy(_v2).addScaledVector(_t, 0.075).addScaledVector(cigDir, -0.035); cig.quaternion.setFromUnitVectors(_Y, cigDir);
    cigTip.copy(cig.position).addScaledVector(cigDir, CIG_LEN);
    if (cigInit && dt > 1e-4) { _v1.subVectors(cigTip, cigPrev).divideScalar(dt); if (_v1.lengthSq() > 9) _v1.setLength(3); cigVel.lerp(_v1, 1 - Math.exp(-12 * dt)); }      // 烟头的速度：抬手 / 放手时烟被带着走
    cigPrev.copy(cigTip); cigInit = true;
    // 烟头：一明一暗地烧；吸的时候明显变亮变大（橙红 → 亮黄）；被喷到就暗下去直到熄灭（变成灰黑色）
    dragS += ((e2.dragK || 0) - dragS) * (1 - Math.exp(-(e2.dragK ? 5 : 2.5) * dt));
    const drag = dragS, fl = 0.7 + 0.18 * Math.sin(time * 7) + 0.07 * Math.sin(time * 23) + drag * 0.6, dc = camera.position.distanceTo(cigTip);
    far = clamp((dc - 4) / 9, 0, 1);
    cigEmber.material.color.setRGB(lerp(0.3, 1, cigLit), lerp(0.28, 0.3 + drag * 0.55, cigLit), lerp(0.27, 0.08 + drag * 0.3, cigLit)); cigEmber.scale.setScalar(1 + drag * 0.7 * cigLit);
    cigGlow.material.color.setRGB(1, 0.35 + drag * 0.38, 0.08 + drag * 0.2);
    cigGlow.material.opacity = cigLit * clamp(fl, 0, 1) * 0.9; cigGlow.scale.setScalar((0.085 + drag * 0.12) * clamp(dc / 2.2, 1, 3.4)); cigGlow.visible = cigLit > 0.02;   // 离得远光晕放大，走廊另一头也能看见一点红
    if (cigLit > 0.02 && e2.state === 'idle') {
      hazeT = 1;
      smokeAcc += dt * (MOBILE ? 3.6 : 11) * cigLit * (1 - drag * 0.6);                                // 侧流烟：细细一缕往上，吸的时候变少
      while (smokeAcc >= 1) { smokeAcc -= 1; emitSmoke(cigTip.x, cigTip.y + 0.012, cigTip.z, cigVel.x * 0.4 + rand(-0.04, 0.04), rand(0.3, 0.42) + Math.max(cigVel.y, 0) * 0.25, cigVel.z * 0.4 + rand(-0.04, 0.04), rand(2.3, 3.1), 0.04, rand(0.4, 0.68), 0.85); }
      if (e2.exhale > 0) { e2.exhale -= dt; if (e2.exhale <= 0) { exN = MOBILE ? 4 : 8; exAcc = 1; } }
      if (exN > 0) {                                                                               // 吸完一口：嘴边连着吐出一团，往前涌、散开
        exAcc += dt * 20; wpos(e2.b.head, _v1); const sx = Math.sin(f), sz = Math.cos(f);
        while (exAcc >= 1 && exN > 0) { exAcc -= 1; exN--; const sp = rand(0.9, 1.5);
          emitSmoke(_v1.x + sx * 0.13 + rand(-0.02, 0.02), _v1.y + 0.03 + rand(-0.02, 0.02), _v1.z + sz * 0.13 + rand(-0.02, 0.02), sx * sp + rand(-0.18, 0.18), rand(-0.02, 0.22), sz * sp + rand(-0.18, 0.18), rand(1.8, 2.5), 0.09, rand(0.6, 0.95), 0.8); }
      }
    }
  }
  // 头顶的烟霭：一大片很淡的烟，慢慢晃；被干粉一吹就散
  if (cigHaze) {
    const blownH = blowT > 0, m = cigHaze.material; m.opacity += ((hazeT && !blownH ? 0.4 + far * 0.2 : 0) - m.opacity) * (1 - Math.exp(-(blownH ? 6 : 0.8) * dt)); cigHaze.visible = m.opacity > 0.005;
    if (cigHaze.visible) { wpos(e2.b.head, _v1); cigHaze.position.set(_v1.x + Math.sin(time * 0.31) * 0.12 + Math.sin(e2.face) * 0.2, Math.min(_v1.y + 0.5 + Math.sin(time * 0.47) * 0.05, WH - 0.5), _v1.z + Math.cos(time * 0.27) * 0.12 + Math.cos(e2.face) * 0.2);
      const sc = 1.25 + Math.sin(time * 0.6) * 0.1 + far * 0.35; cigHaze.scale.set(sc * 1.25, sc * 0.8, 1); m.rotation = Math.sin(time * 0.2) * 0.3; }
  }
  for (const p of smokes) {
    if (p.life <= 0) continue;
    const pos = p.s.position, blown = blowT > 0 && Math.hypot(pos.x - e2.g.position.x, pos.z - e2.g.position.z) < 2.6;
    p.life -= dt * (blown ? 3.2 : 1); if (p.life <= 0) { p.s.visible = false; continue; }
    if (blown) p.v.addScaledVector(blowV, 2.2 * dt);                                                // 被干粉气流卷走
    else { p.v.x += (Math.sin(time * 1.3 + p.ph) * 0.07 - p.v.x) * 1.3 * dt; p.v.z += (Math.cos(time * 1.1 + p.ph * 1.7) * 0.07 - p.v.z) * 1.3 * dt; p.v.y += (0.16 - p.v.y) * 0.9 * dt; }   // 上升渐慢，随气流飘
    pos.addScaledVector(p.v, dt); if (pos.y > WH - 0.12) { pos.y = WH - 0.12; p.v.y = 0; }
    const k = 1 - p.life / p.max; p.s.material.rotation += p.rot * dt;
    p.s.scale.setScalar((p.s0 + (p.s1 - p.s0) * Math.pow(k, 0.75)) * (1 + far * 0.6)); p.s.material.opacity = Math.min(p.a * Math.pow(1 - k, 1.4) * Math.min(k * 7, 1) * (1 + far * 0.5), 0.95);   // 慢慢变大、渐隐
  }
}

/* —— v6.1 防穿模：站着的角色当成竖直胶囊，两两保持最小间距；被墙挡住推不动的那一方，余量由另一方让出 —— */
const BODY_PE = 0.84, BODY_EE = 0.76, BODY_NPC = 0.62;
const SOLID = { idle: 1, fight: 1, windup: 1, strike: 1, stagger: 1, stun: 1, block: 1, kneel: 1 };
const isSolid = e => e.visible && !e.ko && !e.static && SOLID[e.state];
function pushApart(a, b, minD, wa) {                                   // wa：a 承担的比例（1 = 只推 a，0 = 只推 b）
  const pa = a.g.position, pb = b.g.position; let dx = pb.x - pa.x, dz = pb.z - pa.z, d = Math.hypot(dx, dz);
  if (d >= minD) return;
  if (d < 1e-3) { dx = Math.sin(a.face); dz = Math.cos(a.face); d = 1; }
  dx /= d; dz /= d; const ov = minD - d;
  if (wa > 0) moveBody(pa, -dx * ov * wa, -dz * ov * wa, 0.28);
  if (wa < 1) moveBody(pb, dx * ov * (1 - wa), dz * ov * (1 - wa), 0.3);
  const r = minD - Math.hypot(pb.x - pa.x, pb.z - pa.z);
  if (r > 0.01) {
    if (wa > 0) moveBody(pa, -dx * r, -dz * r, 0.28); else moveBody(pb, dx * r, dz * r, 0.3);
    const r2 = minD - Math.hypot(pb.x - pa.x, pb.z - pa.z);              // 该让的那方被墙顶住了：剩下的由另一方让
    if (r2 > 0.01) { if (wa > 0) moveBody(pb, dx * r2, dz * r2, 0.3); else moveBody(pa, -dx * r2, -dz * r2, 0.28); }
  }
}
function separateBodies() {
  const pOk = P.state !== 'throw';                                     // 过肩摔时主角位置由动作脚本控制
  for (let i = 0; i < enemies.length; i++) {
    const a = enemies[i]; if (!isSolid(a)) continue;
    for (let j = i + 1; j < enemies.length; j++) { const b = enemies[j]; if (!isSolid(b) || (!a.active && !b.active)) continue; pushApart(a, b, BODY_EE, !a.active ? 1 : !b.active ? 0 : 0.5); }   // 还没动手的同伙给冲上来的人让路（不然会被堵在后面过不来）
  }
  for (const e of enemies) { if (!isSolid(e)) continue; pushApart(P, e, BODY_PE, !pOk ? 0 : (!e.active || P.dodgeT > 0 || P.state === 'cun') ? 1 : 0.5); }
  if (pOk) for (const c of chars) { if (c === P || c.maxHp || c.static || !c.visible || !c.g.visible || c.stop !== undefined) continue; pushApart(P, c, BODY_NPC, 1); }   // 师姐、散步的病号：只推主角
}

/* —— 小护士每帧 —— */
function updatePlayer(dt) {
  const pp = P.g.position;
  let ix = joy.x + (keys.d ? 1 : 0) - (keys.a ? 1 : 0), iy = joy.y + (keys.w ? 1 : 0) - (keys.s ? 1 : 0);
  if (cutOn) ix = iy = 0;
  let l = Math.hypot(ix, iy); if (l > 1) { ix /= l; iy /= l; l = 1; }
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;
  P.comboT -= dt; if (P.comboT <= 0 && P.combo > 0 && !P.charging) { P.combo = 0; comboEl.classList.remove('on'); }
  if (P.counterT > 0) { P.counterT -= dt; if (P.counterT <= 0) comboEl.classList.remove('x2'); }
  P.pakCd -= dt; P.pakT -= dt; P.fightT -= dt; P.hurtT -= dt; P.stun -= dt; P.kickChainT -= dt; P.lean *= Math.exp(-6 * dt);
  P.chainT -= dt; P.inv -= dt; for (const k in CD) CD[k] = Math.max(0, CD[k] - dt);
  if (P.kHold) {                                                                                     // v6.5：长按【踢】→ 连续侧踢
    P.kHoldT += dt;
    if (P.kHoldT >= 0.16 && P.kickT <= (P.kChain > 0 ? 0.06 : 0) && P.punchT <= 0 && P.state === 'free' && P.stun <= 0 && P.dodgeT <= 0 && !P.flurry) {
      if (P.kChain >= 5) { P.kHold = false; P.kChain = 0; setCd('s1', 1.6); } else { P.kChain++; startKick('side'); }
    }
  }
  P.lock = nearestEnemy(5.5);                                                                        // 自动锁定最近的敌人（脚下红圈）
  if (P.hurtT <= 0 && P.hp < 100) P.hp = Math.min(100, P.hp + 9 * dt);
  if (P.held) P.heldT += dt;
  const tgt = nearestEnemy(3.2); P.tgt = tgt; if (tgt) P.fightT = Math.max(P.fightT, 0.5);
  let mx = 0, mz = 0, moving = 0;
  const free = P.state === 'free' && started && P.stun <= 0;
  if (free && P.dodgeT > 0) {                                           // 闪避滑步中：只按闪避方向走
    P.dodgeT -= dt; mx = P.dodgeV.x; mz = P.dodgeV.z; moving = 0.25;
    if (tgt) P.face = lerpAngle(P.face, faceTo(P, tgt), 1 - Math.exp(-14 * dt));
    if (Math.random() < dt * 40) puff(0xfff4e2, pp.x, 0.12, pp.z, rand(-0.3, 0.3), rand(0.2, 0.6), rand(-0.3, 0.3), 0.3, 0.12, 0.42, 0.5);
  } else if (free) {
    if (P.kickT <= 0 && P.punchT <= 0 && P.kickQ) startKick(P.kickQ);
    if (P.flurry && P.flurryN <= 0 && P.punchT <= 0) { P.flurry = false; doCun(); }                  // 连环拳打完 → 寸劲收尾
    if (P.state === 'free' && P.kickT <= 0 && P.punchT <= 0 && (P.queue > 0 || P.held || P.flurryN > 0)) startPunch();
    const kicking = P.kickT > 0, busy = P.punchT > 0 || P.charging || P.pakT > 0 || kicking;
    const sp = kicking ? 0.2 : spraying ? 1.4 : busy ? 0.9 : 3.3;
    mx = (fx * iy + rx * ix) * sp; mz = (fz * iy + rz * ix) * sp; moving = l * sp / 3.3;
    if (l > 0.1 && !spraying && !busy) P.face = lerpAngle(P.face, Math.atan2(mx, mz), 1 - Math.exp(-12 * dt));
    if (tgt && (busy || P.fightT > 2.4) && l < 0.3) {                 // 连打时自动贴上去，保持一臂距离
      P.face = lerpAngle(P.face, faceTo(P, tgt), 1 - Math.exp(-18 * dt));
      const d = dist(P, tgt);
      if (kicking) { if (d < 1.12 && !P.kickHit) { mx -= Math.sin(P.face) * 2.4; mz -= Math.cos(P.face) * 2.4; } }   // v6.1：贴太近起脚先撤半步，腿不捅进对方身体
      else if (d > 1.02 && P.punchT > 0) { const v = Math.min(2.6, (d - 1.0) / Math.max(dt, 1e-3)); mx += Math.sin(P.face) * v; mz += Math.cos(P.face) * v; moving = 0.6; }   // 贴到一臂距离就停，不冲过头
    } else if (!tgt && busy && l < 0.3 && dummyD() < 2.3) {             // 打木人桩：同样自动对正、贴到一臂距离
      P.face = lerpAngle(P.face, dummyAng(), 1 - Math.exp(-18 * dt));
      if (dummyD() > 0.98 && P.punchT > 0) { mx += Math.sin(P.face) * 2.6; mz += Math.cos(P.face) * 2.6; moving = 0.6; }
    }
  }
  if (P.punchT > 0) { P.punchT -= dt; if (P.punchT <= P.punchDur * (1 - P.hitFrac) && !P.hitDone) { P.hitDone = true; punchLand(); } }
  if (P.kickT > 0) {
    P.kickT -= dt; if (P.kickT <= P.kickDur * (1 - P.kickFrac) && !P.kickHit) { P.kickHit = true; kickLand(); }
    if (P.kickT <= 0) P.kickChainT = 0.55;
    if (P.state !== 'free' || P.stun > 0) { P.kickT = 0; stopOne(P); }
  }
  if (P.state === 'cun') updateCun(dt);
  if (P.state === 'throw') updateThrow(dt);
  moveBody(pp, (mx + P.knock.x) * dt, (mz + P.knock.z) * dt, 0.28);
  P.knock.multiplyScalar(Math.exp(-9 * dt));
  separateBodies();                                                    // v6.1：角色之间的最小间距（胶囊分离）
  { const d = dummyD(); if (d < 0.78 && d > 0.001) { const k = (0.78 - d) / d; moveBody(pp, (pp.x - DUMMY.x) * k, (pp.z - DUMMY.z) * k, 0.28); } }   // 不钻进木人桩的手臂里
  P.moveAmt += (clamp(moving * 2, 0, 2) - P.moveAmt) * (1 - Math.exp(-10 * dt));
  updateSpray(dt);

  // —— 上肢：动捕剪辑为主；咏春特征（问手/护手、日字冲拳走中线）用小权重 IK 叠在上面 ——
  const sh = P.sh, R = P.reach, L_ = P.ikL, R_ = P.ikR, guard = P.fightT > 0 && P.state === 'free', k = 1 - Math.exp(-40 * dt);
  P.guard = P.fightT > 0 || P.state !== 'free';
  P.bend = 0; P.twist = 0; L_.elbow = R_.elbow = false; L_.tw = 0; R_.tw = 0;
  if (guard) { setIK(L_, 0.035, sh - 0.1, R * 0.8, 0.5, k); setIK(R_, -0.035, sh - 0.2, R * 0.48, 0.5, k); }
  if (P.punchT > 0) {
    if (P.punchKind === 'punch') {                                   // 日字冲拳：拳头收到中线上
      const p = clamp(1 - P.punchT / P.punchDur, 0, 1), sw = Math.sin(p * Math.PI), hit = P.hand ? R_ : L_, oth = P.hand ? L_ : R_;
      setIK(hit, 0, sh - 0.02, R * (0.55 + 0.5 * sw), 0.6, 0.8); setIK(oth, 0, sh - 0.17, R * 0.5, 0.45, 0.8);
    } else { L_.tw = 0; R_.tw = 0; }
  }
  if (P.kickT > 0) { L_.tw *= 0.4; R_.tw *= 0.4; }
  if (P.pakT > 0) { const p = 1 - P.pakT / 0.28; setIK(L_, 0.24 - 0.4 * Math.min(p * 2.2, 1), sh, R * 0.85, 1, 0.9); P.twist = -0.2 * Math.sin(p * Math.PI); }
  if (P.charging) { setIK(R_, rand(-0.006, 0.006), sh - 0.08, R * 0.78, 1, 0.5); setIK(L_, 0.06, sh - 0.12, R * 0.5, 1, 0.5); P.bend = 0.05; }
  if (P.state === 'cun') { L_.tw = 0; R_.tw = 0; P.bend = P.cunHit ? 0.15 : 0.03; }
  if (P.dodgeT > 0) {                                                                               // v6.5 原地侧身：上身拧开 + 微微压低，前半段拧过去、后半段回正
    const k = Math.sin(clamp(1 - P.dodgeT / P.dodgeT0, 0, 1) * Math.PI);
    setIK(L_, 0.12, sh - 0.05, R * 0.55, 0.7, 0.6); setIK(R_, -0.06, sh - 0.1, R * 0.45, 0.7, 0.6);
    P.twist = -P.dodgeS * 0.75 * k; P.bend = 0.16 * k; P.yawOff = -P.dodgeS * 0.35 * k;
  } else if (P.yawOff && !cutOn) P.yawOff = 0;
  if (P.state === 'throw') {
    const e = P.throwE, t = clamp(P.throwT / P.throwDur, 0, 1);
    // v6.1：双手抓对方右前臂，从自己右肩上方拉过去；摔出后半段松手
    const w = t < TH_B ? 1 : 1 - clamp((t - TH_B) / (1 - TH_B) / 0.55, 0, 1);
    if (t < TH_B) { setIK(R_, -0.2, sh + 0.08, 0.2, w, 0.6); setIK(L_, -0.06, sh + 0.02, 0.26, w, 0.6); }
    else { wl(P, wpos(e.b.rFore, _v1), _v2); setIK(R_, _v2.x - 0.04, _v2.y, _v2.z, w, 0.7); setIK(L_, _v2.x + 0.06, _v2.y, _v2.z, w, 0.7); }
    R_.elbow = L_.elbow = false;
    P.bend = t < TH_A ? -0.08 * Math.sin(t / TH_A * Math.PI) : t < TH_B ? 0.7 * ease((t - TH_A) / (TH_B - TH_A)) : lerp(0.7, 0.12, ease(clamp((t - TH_B) / (1 - TH_B) / 0.6, 0, 1)));
  } else if (holding) {
    if (spraying) { setIK(R_, -0.1, sh - 0.3, 0.42, 1, 0.5); setIK(L_, 0.06, sh - 0.3, 0.4, 1, 0.5); }
    else { setIK(R_, -0.2, sh - 0.52, 0.2, 1, 0.5); L_.tw = 0; }
  }
  animate(P, dt);
  if (holding) { wpos(P.b.rHand, _v1); ext.position.set(_v1.x + Math.sin(P.face) * 0.06, _v1.y - 0.34, _v1.z + Math.cos(P.face) * 0.06); ext.rotation.set(0, P.face, 0); }
}

/* —— 敌人 AI —— */
function updateEnemy(e, dt) {
  if (!e.visible) return;
  const ep = e.g.position; e.t += dt;
  if (e.flash > 0) { e.flash -= dt; const v = e.flash > 0 ? 0.16 : 0; for (const m of e.mats) m.emissive.copy(m.userData.em).addScalar(v); }
  e.hitT -= dt; e.blockCd -= dt; e.twist *= Math.exp(-10 * dt);
  if (e.state !== 'kneel') e.kneel *= Math.exp(-9 * dt);
  const d = dist(P, e), toP = faceTo(e, P), sh = e.sh, R = e.reach;
  let move = 0;
  e.ikL.tw = 0; e.ikR.tw = 0; e.guard = e.active && !e.ko; e.pose = null;
  const walkTo = (ang, sp) => { moveBody(ep, Math.sin(ang) * sp * dt, Math.cos(ang) * sp * dt, 0.3); move = sp / 1.5; };
  const slide = () => { moveBody(ep, e.knock.x * dt, e.knock.z * dt, 0.3); e.knock.multiplyScalar(Math.exp(-8 * dt)); };
  switch (e.state) {
    case 'idle': {
      if (e.lookAtP) e.face = lerpAngle(e.face, toP, 1 - Math.exp(-5 * dt));
      e.lean *= Math.exp(-5 * dt); e.bend *= Math.exp(-3 * dt);
      if (e.gesture === 'scold') e.pose = e.sayT > 0 ? 'scold' : null;        // 动捕：吵架手势
      if (e.gesture === 'smoke') {                                            // v6.2：抽烟 —— 每 5 秒抬手吸一口（烟头变亮），放下后吐一团烟
        const ph = e.t % 5.2, up = ph < 1.7;
        if (up) setIK(e.ikR, -0.07, sh - 0.01, 0.23, 1, 0.14); else setIK(e.ikR, -0.25, sh - 0.33, 0.25, 1, 0.1);     // 手腕到下巴右前方，烟嘴正好凑到嘴边
        setIK(e.ikL, 0.2, sh - 0.52, 0.07, 0.85, 0.2);                                              // 左手插在腰上
        e.dragK = up && ph > 0.7 ? 1 : 0; if (!up && e.wasUp) e.exhale = 0.4; e.wasUp = up;
      }
      if (e.gesture === 'tug') { const o = Math.sin(e.t * 7) * 0.08; setIK(e.ikL, 0.14, sh - 0.42, R * 0.8 + o, 1, 0.4); setIK(e.ikR, -0.14, sh - 0.42, R * 0.8 + o, 1, 0.4); e.bend = 0.3 + o; }
      break;
    }
    case 'fight': {
      e.face = lerpAngle(e.face, toP, 1 - Math.exp(-7 * dt)); e.lean *= Math.exp(-4.5 * dt); e.bend *= Math.exp(-4 * dt);
      if (e.hitT <= 0) { if (d > 1.12) walkTo(toP, e.speed); else if (d < 0.94) walkTo(toP + Math.PI, 0.9); }
      slide();
      if (e.hitT > 0) { setIK(e.ikL, 0.4, sh - 0.1, 0.1, 0.5, 0.4); setIK(e.ikR, -0.4, sh - 0.15, 0.1, 0.5, 0.4); }
      if (e.hitT <= 0 && d < 2.2) e.atkCd -= dt;
      if (e.atkCd <= 0 && d < 1.9) { e.atkCd = 0.4; tryWindup(e); }
      break;
    }
    case 'windup': {
      e.face = lerpAngle(e.face, toP, 1 - Math.exp(-8 * dt)); e.lean *= Math.exp(-4 * dt); e.wt -= dt;
      if (d > 1.25) walkTo(toP, 1.4); slide();


      if (e.wt <= 0) { e.state = 'strike'; e.t = 0; sfx.swing(true); voice(e, 'hah'); }
      break;
    }
    case 'strike': {
      slide();


      if (e.t < 0.12 && d > 1.0) walkTo(toP, 3.5);
      if (e.t >= 0.12 && !e.struck) { e.struck = true; if (d < 1.9 && (P.state === 'free')) hurtPlayer(e); }
      if (e.t > 0.34) { e.state = 'fight'; e.atkCd = rand(2.0, 3.4); if (attacker === e) attacker = null; }
      break;
    }
    case 'held': {                                                  // v6.1 被过肩摔抓住：右臂被主角拉到她右肩前
      const t = P.throwE === e ? P.throwT / P.throwDur : 1;
      if (t < TH_B + 0.12) { cw(P, -0.16, P.sh + 0.06, 0.24, _v1); wl(e, _v1, _v2); setIK(e.ikR, _v2.x, _v2.y, _v2.z, 1, 0.6); }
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
      if (Math.random() < dt * 0.9) voice(e, 'cough');
      if (Math.random() < dt * 6) puff(0xf4f6f6, ep.x, sh + 0.1, ep.z, rand(-0.3, 0.3), 0.5, rand(-0.3, 0.3), 0.8, 0.1, 0.5, 0.35);
      if (e.t > 2.4) { e.state = 'fight'; e.atkCd = 1.2; say(e, '你敢喷我？！', 2.0); }
      break;
    }
    case 'fly': {                                                   // 被寸劲打飞
      if (e.flyTo) {
        const k = Math.min(e.t / 0.5, 1); ep.lerpVectors(e.from, e.flyTo, k); ep.y = lerp(0, e.flyTo.y - 0.2, k) + Math.sin(k * Math.PI) * 0.55;
        e.rig.rotation.x = -1.57 * ease(k); e.rig.position.y = lerp(e.PIV, 0.25, k); e.face = lerpAngle(e.face, -Math.PI / 2, k);
        e.yawOff = k < 1 ? Math.PI * 2 * ease(k) : 0;                                   // v5：旋转着飞出去
        if (k >= 1) { e.state = 'rest'; e.t = 0; e.visible = e.g.visible = true; e.flyTo.z += 1.0; e.flyTo.y = 0; e.laySurface = 0; e.layStyle = 4; layDown(e); ep.copy(e.flyTo); addShake(0.6); sfx.slam(); sfx.clatter(); voice(e, 'oof', 0.05); bamText(ep.x, 1.2, ep.z, true, 'slam'); dustBurst(ep.x, 0.5, ep.z, 12, 2.5); }
      } else {
        const sp = e.flyV.length(), hit = moveBody(ep, e.flyV.x * dt, e.flyV.z * dt, 0.32); e.flyD += sp * dt;
        e.flyV.multiplyScalar(Math.exp(-3.2 * dt));
        const k = clamp(e.flyD / 3.4, 0, 1); ep.y = Math.sin(k * Math.PI) * 0.3; e.rig.rotation.x = -1.2 * k; e.rig.position.y = lerp(e.PIV, 0.45, k);
        e.yawOff = Math.PI * 4 * ease(k);
        if (hit || e.flyD >= 3.5 || sp < 1.2) {
          ep.y = 0; e.t = 0; e.yawOff = 0; layDown(e); addShake(hit ? 0.6 : 0.35); sfx.slam(); voice(e, 'oof', 0.05); dustBurst(ep.x, hit ? 0.9 : 0.05, ep.z, hit ? 14 : 8, 2.5);
          if (e.hp <= 0) { e.ko = true; e.state = 'down'; if (markTarget === e.g) setMark(null); } else e.state = 'slump';
        }
      }
      break;
    }
    case 'slump': {                                                 // 躺地 → 爬起来

      if (e.t > 1.0) { e.state = 'getup'; e.t = 0; playOne(e, 'getup', { dur: 1.15, fadeIn: 0.1, fadeOut: 0.2 }); }   // 动捕：从仰卧爬起来
      break;
    }
    case 'getup': {
      const k = Math.min(e.t / 1.1, 1); e.lean = 0; e.face = lerpAngle(e.face, toP, 0.1); if (ep.y > 0 && ep.y < 0.13) ep.y = Math.max(0, ep.y - dt * 0.15);      // v6.4：爬起来时把躺着垫高的那 3 cm 放回去
      if (k >= 1) { e.state = 'fight'; e.atkCd = rand(1, 2); e.swept = false; }
      break;
    }
    case 'ko': {                                                    // 软倒：膝弯 → 侧倒
      slide(); e.lean *= Math.exp(-6 * dt); e.bend *= Math.exp(-6 * dt);
      e.yawOff = e.spinDir * Math.PI * 2 * ease(Math.min(e.t / 0.7, 1));                 // v5：被打飞时转着圈倒下
      if (e.t > 0.8) { e.yawOff = 0; e.state = 'down'; e.t = 0; sfx.thump(); voice(e, 'oof'); addShake(0.15); dustBurst(ep.x, 0.05, ep.z, 6, 1.6); }
      break;
    }
    case 'down': if (e.t > 3 && e.t % 9 < 0.02 && Math.random() < 0.5) voice(e, 'oof'); break;      // v6.5：打倒的人一直躺在原地（不再淡出消失），偶尔哼一声
    case 'fade': { const o = Math.max(1 - e.t / 0.8, 0); for (const m of e.mats) m.opacity = o; if (o <= 0) { e.state = 'gone'; e.visible = false; e.g.visible = false; } break; }
  }
  if (e.state === 'bed' || e.state === 'rest' || e.state === 'down' || e.state === 'slump') { e.lean = 0; e.bend = 0; }
  e.moveAmt += (clamp(move, 0, 1.6) - e.moveAmt) * (1 - Math.exp(-10 * dt));
  if (e.state !== 'gone') animate(e, dt);
  if (e.state === 'held' && e.thPin > 0) throwPin(e);
  if (['held','fly','ko','down','rest','bed','slump'].includes(e.state)) containActor(e); else { e.wallPrev ||= e.g.position.clone(); e.wallPrev.copy(e.g.position); }
}

// Enforce the actual posed silhouette against walls (furniture is not a wall).
const _CB = new THREE.Box3(), _CV = new V3();
function containActor(c) {
  if (!c.wallPrev) c.wallPrev = c.g.position.clone();
  const p=c.g.position, old=c.wallPrev;
  // v7 性能：倒地定格（layStatic）且位置没动过的人，上次已经量过不穿墙 → 不再每帧遍历全身蒙皮顶点（任务后场上躺 4–5 个人，手机每帧白算几万个顶点）
  if (c.layStatic && c.containOk && p.x === old.x && p.z === old.z) return;
  const n=Math.max(1,Math.ceil(Math.hypot(p.x-old.x,p.z-old.z)/0.06)), dx=(p.x-old.x)/n,dz=(p.z-old.z)/n;
  let x=old.x,z=old.z;
  for(let j=0;j<n;j++){let nx=x+dx,nz=z+dz;for(const w of WALL_COL){if(nx>w[0]-.12&&nx<w[2]+.12&&nz>w[1]-.12&&nz<w[3]+.12){if(x<=w[0])nx=w[0]-.12;else if(x>=w[2])nx=w[2]+.12;else if(z<=w[1])nz=w[1]-.12;else nz=w[3]+.12;}}x=nx;z=nz;}
  p.x=x;p.z=z;c.g.updateMatrixWorld(true);
  const box=_CB.makeEmpty(),v=_CV;
  for(const m of c.meshes)if(m.isSkinnedMesh)for(let i=0;i<m.geometry.attributes.position.count;i+=4){m.getVertexPosition(i,v);v.applyMatrix4(m.matrixWorld);box.expandByPoint(v);}
  for(const w of WALL_COL){if(box.max.x<=w[0]||box.min.x>=w[2]||box.max.z<=w[1]||box.min.z>=w[3])continue;
    let sx=0,sz=0;if(w[2]-w[0]<w[3]-w[1])sx=old.x<(w[0]+w[2])/2?w[0]-.015-box.max.x:w[2]+.015-box.min.x;else sz=old.z<(w[1]+w[3])/2?w[1]-.015-box.max.z:w[3]+.015-box.min.z;
    p.x+=sx;p.z+=sz;box.translate(v.set(sx,0,sz));}
  old.copy(p);c.g.updateMatrixWorld(true); c.containOk = !!c.layStatic;
}

/* ============ 演员表 ============ */
const SEAT_Y = 0.47;
function setShadow(c, on) { for (const m of c.meshes) m.castShadow = on; }
function makeEnemy(o) {
  const e = makeChar(o.kind, { ...o, tag: true });
  Object.assign(e, { hp: o.hp, maxHp: o.hp, active: false, ko: false, atkCd: 1.6, poise: 10, hitT: 0, blockCd: 0, swept: false, speed: o.speed || 1.7, atk: o.atk || 'swing', finisher: o.finisher || null, sprayT: 0 });
  enemies.push(e); return e;
}
function engage(e, line) { e.active = true; e.state = 'fight'; e.gesture = null; e.lookAtP = true; setShadow(e, true); if (line) say(e, line, 2.0); setMark(e.g, e.headH + 0.55); }
function buildCast() {
  P = makeChar('nurse', { height: 1.62, shadow: true, tag: true });
  P.g.position.set(-4.4, 0, 3.0); P.face = -Math.PI / 2;
  Object.assign(P, { hp: 100, combo: 0, comboT: 0, counterT: 0, parries: 0, held: false, heldT: 0, charging: false, queue: 0, punchT: 0, hitDone: true, hand: 0,
    pakT: 0, pakCd: 0, fightT: 0, hurtT: 0, stun: 0, state: 'free', tgt: null,
    punchKind: 'punch', punchDur: PD, kickT: 0, kickDur: 0.36, kickType: 'front', lastKick: '', kickChainT: 0, kickQ: null, kickHit: true, hitFrac: 0.5, kickFrac: 0.5, shift0: new V3(), shift1: new V3(),
    chain: 0, chainT: 0, flurry: false, flurryN: 0, flurryUsed: 0, kHold: false, kHoldT: 0, dodgeT: 0, dodgeV: new V3(), dodgeBack: false, inv: 0, lock: null });

  e1 = makeEnemy({ kind: 'e1', name: '把医院当酒店的家属', hp: 30, finisher: 'cun', height: 1.7, atk: 'swing' });
  e1.g.position.set(-8, 0, 2.55); e1.face = 0; e1.cunTarget = CHAIR_HIT; e1.gesture = 'scold';
  m1 = makeEnemy({ kind: 'm1', name: '跟班亲戚', hp: 22, height: 1.76, atk: 'push' });
  m1.g.position.set(-9.15, 0, 2.2); m1.face = 0.3; m1.noAttack = true; m1.noBlock = true;
  m2 = makeEnemy({ kind: 'm2', name: '跟班亲戚', hp: 22, height: 1.66, atk: 'push' });
  m2.g.position.set(-6.9, 0, 2.15); m2.face = -0.3; m2.needParry = true; m2.firstWind = 1.3; m2.atk = 'push';
  e2 = makeEnemy({ kind: 'e2', name: '禁烟牌下抽烟的家属', hp: 26, height: 1.76 });
  e2.g.position.set(8.0, 0, -1.05); e2.face = 0.5; e2.gesture = 'smoke';
  e3 = makeEnemy({ kind: 'e3', name: '凌晨按铃二十次的大哥', hp: 36, finisher: 'throw', height: 1.84, atk: 'push', speed: 1.5 });
  e3.g.position.set(17.15, 0, 7.5); e3.face = 1.0; e3.gesture = 'tug';
  scene.updateMatrixWorld(true);
  for (const e of enemies) { animate(e, 0); measureLie(e); }
  buildCig();                                                    // v6.2：任务 2 只是在禁烟牌下抽烟（右手夹着一根大号香烟）

  grandpa = makeChar('patient', { name: '靠窗的大爷', height: 1.66 });
  grandpa.face = -Math.PI / 2; grandpa.g.position.set(BED.x + 0.1, 0.62, BED.z[2]); grandpa.laySurface = 0.62; grandpa.layStyle = 0; grandpa.bedRest = true; layDown(grandpa); animate(grandpa, 0, true);
  // A fall clip's root is not its lying silhouette centre: place this stationary patient on the mattress.
  { const box = new THREE.Box3(), v = new V3(); grandpa.g.updateMatrixWorld(true); for (const m of grandpa.meshes) if (m.isSkinnedMesh) for (let i=0;i<m.geometry.attributes.position.count;i++) { m.getVertexPosition(i,v); box.expandByPoint(v.applyMatrix4(m.matrixWorld)); } const mid=box.getCenter(v); grandpa.g.position.x += BED.x-mid.x; grandpa.g.position.z += BED.z[2]-mid.z; grandpa.g.updateMatrixWorld(true); }
  // Skinned rest-pose bounds do not contain the mattress pose; cullChars handles actor visibility.
  grandpa.g.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
  grandpa.static = true; grandpa.lying = true; grandpa.pitchK = 1.08;

  senior = makeChar('senior', { name: '师姐', height: 1.65 });
  { const cache = new Map(); for (const m of senior.mats) if (m.map) { if (!cache.has(m.map)) cache.set(m.map, blueUniform(m.map)); m.map = cache.get(m.map); m.needsUpdate = true; } }   // v6.7：蓝色护士服
  senior.g.position.set(-9.4, 0, 4.75); senior.face = Math.PI * 0.6;                       // v6.5：师姐在护士站台子里面 senior.g.visible = false; senior.visible = false;

  // 背景：候诊区坐着的人、走廊散步的病号
  const sitters = [[-12.44, -3.12, 0, { kind: 'patient' }], [-11.32, -3.12, 0, { kind: 'bgm', height: 1.72 }],
    [-4.6, -3.12, 0, { kind: 'bgf', height: 1.58 }], [9.88, 1.64, Math.PI, { kind: 'patient', hair: 0x555555 }], [21.3, -1.64, 0, { kind: 'bgm', cloth: 0xc8b090, height: 1.68 }]];
  for (const [x, z, f, o] of sitters) { const c = makeChar(o.kind, { height: 1.66, tag: true, ...o }); c.g.position.set(x, 0, z); c.face = f; sitPose(c, SEAT_Y); }   // v6.6：带对白框（被打会喊）
  for (const [x, z, dir] of [[18, 0.9, 1], [22.5, -0.8, -1]]) {
    const c = makeChar('patient', { height: dir > 0 ? 1.68 : 1.63, hair: dir > 0 ? 0xffffff : 0x4a4a4a, pitchK: dir > 0 ? 1 : 0.9, tag: true });   // v6.5：带对白框（被打会喊）
    c.g.position.set(x, 0, z); c.dir = dir; c.z0 = z; c.hurtT = 0; c.face = dir * Math.PI / 2; c.moveAmt = 0.75; walkers.push(c);
  }
  // 灭火器
  ext = new THREE.Group();
  const add = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; ext.add(m); return m; };
  add(new THREE.CylinderGeometry(0.075, 0.075, 0.42, 14), M.red, 0, 0.21, 0); add(new THREE.SphereGeometry(0.075, 12, 8), M.red, 0, 0.42, 0);
  add(new THREE.CylinderGeometry(0.025, 0.03, 0.08, 8), M.metal, 0, 0.52, 0); add(new THREE.BoxGeometry(0.03, 0.025, 0.14), M.black, 0, 0.57, 0.04);
  add(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6), M.black, 0.05, 0.42, 0.08, 0.5); add(new THREE.BoxGeometry(0.1, 0.12, 0.005), M.paper, 0, 0.24, 0.074);
  ext.position.copy(EXT_POS); scene.add(ext); outlineGroup(ext, 0.004);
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
  const wood = toonFrom({ color: 0xf2e2d0, roughness: 0.5, map: grain }), dark = std(0x3a2314, 0.6);
  const endMat = toonFrom({ color: 0xe8d6c2, roughness: 0.6, map: rings }), hole = std(0x1c0f07, 0.9);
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
  outlineGroup(g, 0.0045);
  dummy = { g, body, arms, leg, wob: 0, wobV: 0, punches: 0, kicks: 0, paks: 0, sw: null, teach: false, swCd: 3, tag: makeTag('木人桩') };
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
  if (isKick) { dummy.kicks++; sfx.wood(0); sfx.kick(kind === 'side'); addShake(0.08); hitstop = 0.05; }
  else { dummy.punches++; sfx.wood(dummy.punches); addShake(kind === 'punch' ? 0.03 : 0.08); hitstop = kind === 'punch' ? 0.02 : 0.07; }
  progress();
  hitFx(DUMMY.x - nx * 0.3, y, DUMMY.z - nz * 0.3); ringFx(DUMMY.x - nx * 0.3, y, DUMMY.z - nz * 0.3, isKick ? 0.7 : 0.38, 0xfff1b8, isKick ? 0.24 : 0.16);
  if (isKick || kind !== 'punch' || dummy.punches % 2 === 0) bamText(DUMMY.x, y + 0.3, DUMMY.z, kind === 'side' || kind === 'biu', 'wood');
  if (kind === 'side' || kind === 'biu') speedLines(0.28);
  P.combo++; P.comboT = 1.6; showCombo();
  return true;
}
// 桩手转过来 → 按【拍手】拍开
function pakDummy() {
  if (!dummy.sw || dummy.sw.t > 1.5 || dummyD() > 2.5) return false;
  dummy.sw = null; dummy.paks++; dummy.swCd = rand(3.5, 6); dummy.arms[0].yt = 0.25; dummy.arms[0].v += 14; dummy.wobV += 1.5;
  P.face = dummyAng(); sfx.perfect(); sfx.wood(1); addShake(0.08); slow(0.3, 0.2); progress();
  hitFx(lerp(P.g.position.x, DUMMY.x, 0.6), P.sh, lerp(P.g.position.z, DUMMY.z, 0.6)); bamText(P.g.position.x, P.headH + 0.2, P.g.position.z, false, 'dodge', 'cool');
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
// v7.0.1: readable floor navigation, independent of overhead dialogue marker.
const navShape = new THREE.Shape();
navShape.moveTo(-.18,-.45); navShape.lineTo(.18,-.45); navShape.lineTo(.18,.08); navShape.lineTo(.42,.08); navShape.lineTo(0,.62); navShape.lineTo(-.42,.08); navShape.lineTo(-.18,.08); navShape.closePath();
const floorNav = new THREE.Mesh(new THREE.ShapeGeometry(navShape),new THREE.MeshBasicMaterial({color:0xffd52b,side:THREE.DoubleSide,depthWrite:false,depthTest:false,toneMapped:false}));
floorNav.renderOrder=12; floorNav.rotation.x=-Math.PI/2; floorNav.visible=false;   /* v7.0.2：Rowan 不要地面箭头 */

let markTarget = null, markH = 2.3;
// v6：自动锁定的敌人脚下一个转动的红圈
const lockRing = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.5, 40, 1, 0, Math.PI * 1.7), new THREE.MeshBasicMaterial({ color: 0xff5c7c, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }));
lockRing.rotation.x = -Math.PI / 2; lockRing.visible = false; lockRing.renderOrder = 3; scene.add(lockRing);
function setMark(obj, h = 2.3) { markTarget = obj; markH = h; }

/* ============ 相机：越肩第三人称 + 射线防穿墙 ============ */
const camHead = new V3(), cine = { pos: new V3(), look: new V3(), t: 0 }, ray = new THREE.Raycaster(), _o = new V3(), _o2 = new V3(), _n = new V3(), _lk = new V3();
let camLen = 3, camLift = 0, camSq = 0, camSlide = 0;
const _rd = new V3();
function updateRim() {                              // 用上一帧的镜头位置算「镜头对面」
  const pp = P.g.position; _rd.set(pp.x - camera.position.x, 0, pp.z - camera.position.z);
  if (_rd.lengthSq() < 1e-4) _rd.set(0, 0, 1); _rd.normalize();
  rim.position.set(pp.x + _rd.x * 1.25 - _rd.z * 0.55, 2.25, pp.z + _rd.z * 1.25 + _rd.x * 0.55);
  rim.target.position.set(pp.x, 1.3, pp.z); rim.intensity = 0;                                   // v5：卡通渲染不用轮廓光，靠描边
}
function updateCamera(rdt) {
  updateRim();
  if (cutShot) { const s = cutShot; s.t = Math.min(s.t + rdt, s.dur); const k = s.dur > 0 ? ease(s.t / s.dur) : 1; cine.pos.lerpVectors(s.p0, s.p1, k); cine.look.lerpVectors(s.l0, s.l1, k); cine.t = 1; }   // v6.3 过场机位
  const pp = P.g.position;
  if (forceYaw !== null) yaw = lerpAngle(yaw, forceYaw, 1 - Math.exp(-3 * rdt));
  else if (P.tgt && time - lastLook > 1.2 && lookId === null && started) yaw = lerpAngle(yaw, faceTo(P, P.tgt), 1 - Math.exp(-1.6 * rdt));
  const k = 1 - Math.exp(-12 * rdt);
  camHead.x += (pp.x - camHead.x) * k; camHead.z += (pp.z - camHead.z) * k; camHead.y = 1.5;        // v6.5：镜头整体抬高 8 cm
  camZoom *= Math.exp(-2.4 * rdt); shake *= Math.exp(-9 * rdt);
  if (orbT > 0) { const st = Math.min(orbT, rdt); orbT -= rdt; yaw += Math.PI / 6 * st / orbDur; lastLook = time - 0.6; }      // 寸劲 / 过肩摔：环绕 30°
  comboZ += ((P.comboT > 0 && P.combo >= 2 ? Math.min(P.combo, 12) / 12 * 0.3 : 0) - comboZ) * (1 - Math.exp(-4 * rdt));   // 连击越高镜头越近
  const zoom = Math.max(camZoom, comboZ);
  const sx = (Math.random() - 0.5) * shake, sy = (Math.random() - 0.5) * shake;
  camera.fov = cutPhase === 'eyes' ? 26 : 58 - zoom * 10; camera.updateProjectionMatrix();
  if (cine.t > 0) {
    cine.t -= rdt;
    _n.subVectors(cine.pos, cine.look); const len = _n.length(); _n.divideScalar(len);
    ray.set(cine.look, _n); ray.far = len + 0.3; const hit = ray.intersectObjects(camBlock, false);
    const L = hit.length ? Math.max(0.5, hit[0].distance - 0.3) : len;
    camera.position.copy(cine.look).addScaledVector(_n, L); camera.position.x += sx; camera.position.y += sy;
    camera.lookAt(cine.look); return;
  }
  const full = 3.25 - zoom * 1.0;
  let len = 1;
  const cast = (p, yw = yaw) => {                                         // 沿俯仰角 p、朝向 yw 的越肩方向能拉多远（被墙/吊顶挡住就短）
    const c = Math.cos(p), s = Math.sin(p), fx = Math.sin(yw), fz = Math.cos(yw), rx = -fz, rz = fx;
    _o.set(rx * 0.42 - fx * c * full, s * full + 0.14, rz * 0.42 - fz * c * full);
    len = _o.length(); _n.copy(_o).divideScalar(len);
    ray.set(camHead, _n); ray.far = len + 0.35;
    const hits = ray.intersectObjects(camBlock, false);
    let L = hits.length ? Math.max(0.3, hits[0].distance - 0.3) : len;
    for (const off of [0.28, -0.28]) {                                    // v6.7：身体左右两侧也各测一条，门洞边的墙端不再挡住半个主角
      _o2.set(camHead.x + rx * off, camHead.y - 0.25, camHead.z + rz * off); ray.set(_o2, _n); ray.far = L + 0.3;
      const h2 = ray.intersectObjects(camBlock, false); if (h2.length) L = Math.max(0.3, Math.min(L, h2[0].distance - 0.3));
    }
    if (_n.y > 0 && camHead.y + _n.y * L > WH - 0.22) L = (WH - 0.22 - camHead.y) / _n.y;
    return L;
  };
  // v6.1：贴墙时不再只是沿原方向压近（主角会掉到画面底部、甚至被镜头吃掉）：
  //   镜头被挤得越近 → 贴着墙往上升到接近吊顶、视角放宽、改成从后上方俯看，主角落在画面中下部，前方的人也还看得见
  // v6.6：背靠墙 / 墙角时先让镜头沿着墙往空的一边绕（玩家没在拖视角时），绕开了就不用再抬到吊顶俯视；实在绕不开（三面是墙）才走下面的抬高方案
  if (!cutOn && started && time - lastLook > 0.5 && forceYaw === null) {
    const L0 = cast(pitch), r0 = L0 / len;
    if (r0 < 0.82) {
      let best = 0, bl = L0;
      for (const d of [0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4, 1.75, -1.75, 2.1, -2.1, 2.5, -2.5]) { const l = cast(pitch, yaw + d), cx = camHead.x + _n.x * l, cz = camHead.z + _n.z * l; if (l > bl + 0.25 && l / len > 0.85 && cast(pitch, yaw + d + 0.3) / len > 0.55 && cast(pitch, yaw + d - 0.3) / len > 0.55 && !COL.some(o => cx > o[0] - 0.15 && cx < o[2] + 0.15 && cz > o[1] - 0.15 && cz < o[3] + 0.15)) { bl = l; best = d; break; } }   // 镜头不落到柜子 / 台面正上方
      // v6.7：三面墙的死角上面找不到 → 门槛放宽再扫一圈（到背后 180°），挑能拉得最远的方向；墙角总有一条朝外的对角线是空的，转过去就不用抬到呀顶俯看
      if (!best && r0 < 0.55) for (const d of [0.5, -0.5, 0.9, -0.9, 1.3, -1.3, 1.7, -1.7, 2.1, -2.1, 2.5, -2.5, 2.85, -2.85, Math.PI]) { const l = cast(pitch, yaw + d), cx = camHead.x + _n.x * l, cz = camHead.z + _n.z * l; if (l > bl + 0.5 && l / len > 0.55 && Math.max(cast(pitch, yaw + d + 0.3), cast(pitch, yaw + d - 0.3)) / len > 0.4 && !COL.some(o => cx > o[0] - 0.15 && cx < o[2] + 0.15 && cz > o[1] - 0.15 && cz < o[3] + 0.15)) { bl = l; best = d; } }
      if (best) { yaw += best * (r0 < 0.55 ? 1 : (1 - Math.exp(-2.6 * rdt))); camSlide = Math.sign(best); }
    } else camSlide = 0;
  }
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx, cp = Math.cos(pitch), sp = Math.sin(pitch);
  const L = cast(pitch);
  camLen = L < camLen ? L : camLen + (L - camLen) * (1 - Math.exp(-5 * rdt));
  const sqT = clamp((0.8 - camLen / len) / 0.45, 0, 1);
  camSq += (sqT - camSq) * (1 - Math.exp(-(sqT > camSq ? 9 : 4) * rdt)); camLift = camSq;
  const sq = ease(camSq);
  camera.position.copy(camHead).addScaledVector(_n, camLen);
  camera.position.y = lerp(camera.position.y, WH0 - 0.27, sq);
  camera.position.x += rx * sx; camera.position.z += rz * sx; camera.position.y += sy;
  if (sq > 0.001) { camera.fov += sq * 17; camera.updateProjectionMatrix(); }
  const fwd = lerp(4, 1.05, sq), side = lerp(0.42, 0.12, sq);
  _lk.set(camHead.x + rx * side + fx * cp * fwd, lerp(camHead.y + 0.14 - sp * 2.2, 0.6, sq), camHead.z + rz * side + fz * cp * fwd);
  camera.lookAt(_lk);
  P.g.visible = camLen > 0.8 || camSq > 0.6;                         // v6.2：镜头被墙挤到 0.8 m 以内就先不画主角，不出现贴脸的大特写
  sun.position.set(camHead.x - 2.2, 6.2, camHead.z + 2.8); sun.target.position.set(camHead.x, 0, camHead.z);
}

/* ============ HUD ============ */
const miniCtx = $('mini').getContext('2d'), hpFill = $('hpfill');
function drawMini() {
  const x = miniCtx, S = 9, pp = P.g.position, cy_ = Math.cos(yaw), sy_ = Math.sin(yaw);
  const tr = (wx, wz) => { const dx = wx - pp.x, dz = wz - pp.z; return [104 + (-dx * cy_ + dz * sy_) * S, 104 - (dx * sy_ + dz * cy_) * S]; };
  x.clearRect(0, 0, 208, 208); x.save(); x.beginPath(); x.arc(104, 104, 102, 0, 7); x.clip();
  x.fillStyle = 'rgba(236,200,176,.92)';
  for (const r of ROOMS) { x.beginPath(); [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]].forEach((p, i) => { const q = tr(p[0], p[1]); i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); }); x.fill(); }
  if (markTarget) { let [mx, my] = tr(markTarget.position.x, markTarget.position.z); const dx = mx - 104, dy = my - 104, d = Math.hypot(dx, dy); if (d > 94) { mx = 104 + dx / d * 94; my = 104 + dy / d * 94; }
    x.fillStyle = '#ffc928'; x.beginPath(); x.arc(mx, my, 7, 0, 7); x.fill(); x.strokeStyle = '#000'; x.lineWidth = 2; x.stroke(); }
  for (const e of enemies) if (hittable(e)) { const [ex, ey] = tr(e.g.position.x, e.g.position.z); x.fillStyle = '#e5483f'; x.beginPath(); x.arc(ex, ey, 5, 0, 7); x.fill(); }
  x.translate(104, 104); x.rotate(yaw - P.face); x.fillStyle = '#fff'; x.strokeStyle = '#222'; x.lineWidth = 2;
  x.beginPath(); x.moveTo(0, -11); x.lineTo(8, 8); x.lineTo(0, 4); x.lineTo(-8, 8); x.closePath(); x.fill(); x.stroke();
  x.restore();
}
// v6.1：头顶标签屏幕空间避让 —— ① 名字只给锁定目标、任务目标、正在说话的人和离主角最近的 2 个；② 按优先级依次摆放，和已摆好的标签重叠就往上错开
const tagItems = [], tagRects = [];
function setDisp(el, v) { if (el._d !== v) { el._d = v; el.style.display = v; } }
const padEls = [...document.querySelectorAll('.btn'), $('joy')];
function layoutTags() {
  tagItems.sort((a, b) => a.pri - b.pri); tagRects.length = 0;
  // v6.5：顶部的提示框 / 任务名 / 「闪避！」先占位，对白框和名牌撞上就往下错开（不再压在提示上）
  // v6.6：连击数、招式大字也占位；名牌找位置改成「试几个候选位置挑离原位最近且谁都不压的」（上 / 下 / 左右平移），找不到时普通名牌收起
  for (const el of [hintEl, missionEl, warnEl, comboEl, bigEl]) {
    const on = el === warnEl ? el.style.display === 'block' : el === comboEl ? el.classList.contains('on') && el.textContent : el.textContent && +getComputedStyle(el).opacity > 0.05;   // 提示 / 任务名淡出的那半秒也算占位
    if (!on || cutOn) continue;
    let w = el.offsetWidth, h = el.offsetHeight; const ctr = el === comboEl || el === bigEl;
    if (el === bigEl) { const m = /matrix\(([-\d.e]+)/.exec(getComputedStyle(el).transform); const sc = m ? Math.max(1, +m[1]) : 1; w *= sc; h *= sc; }   // v6.6：大字弹出时放大到 2.4 倍，占位按当前实际大小算
    const x0 = el === comboEl ? el.offsetLeft - 8 : el.offsetLeft - w / 2 - 8, y0 = el === comboEl ? el.offsetTop - 4 : el.offsetTop - (ctr ? h / 2 : 0) - 4;   // v6.7：连击数改成靠右对齐（不再居中）
    tagRects.push({ x0, x1: x0 + w + 16, y0, y1: y0 + h + 12, fixed: el.id });
  }
  if (!cutOn) tagRects.push({ x0: 0, x1: 110, y0: 0, y1: 154, fixed: 'hud' });
  if (!cutOn && started && app.classList.contains('play')) for (const el of padEls) if (el.offsetWidth) tagRects.push({ x0: el.offsetLeft - 4, x1: el.offsetLeft + el.offsetWidth + 4, y0: el.offsetTop - 4, y1: el.offsetTop + el.offsetHeight + 4, fixed: 'pad' });   // v6.7：对白框 / 名牌不压按钮和摇杆                     // v6.6：左上角 语言 / 小地图 / 血条 这一列也不让名牌盖住
  const free = (x0, x1, y, h, fixedOnly) => { if (y - h < 4 || y > H - 4 || x0 < 2 || x1 > W - 2) return false; for (const r of tagRects) if ((!fixedOnly || r.fixed) && x0 < r.x1 && x1 > r.x0 && y - h < r.y1 && y > r.y0) return false; return true; };
  for (const it of tagItems) {
    const t = it.t, key = t.say.textContent + '|' + t.name._d + t.hp._d + t.ex._d + W;
    if (key !== t.key || !t.w) { t.key = key; t.w = t.el.offsetWidth; t.h = t.el.offsetHeight; }
    const hw = t.w / 2 + 20, h = t.h + 20; let x = it.x, y = it.y;
    if (!free(x - hw, x + hw, y, h)) {
      const cand = [];
      for (const r of tagRects) {
        cand.push([x, r.y0 - 3], [x, r.y1 + h + 3]);                                                      // 压在它上面 / 下面
        if (it.y - h < r.y1 && it.y > r.y0) cand.push([r.x0 - hw - 3, it.y], [r.x1 + hw + 3, it.y]);        // 同一高度往左 / 右让
      }
      let best = null, bc = 1e9;
      for (const [cx, cy] of cand) { const cost = Math.abs(cy - it.y) * (cy > it.y ? 1.4 : 1) + Math.abs(cx - it.x) * 1.2; if (cost < bc && free(cx - hw, cx + hw, cy, h)) { bc = cost; best = [cx, cy]; } }
      if (!best) for (const [cx, cy] of cand) for (const r2 of tagRects) for (const cy2 of [r2.y0 - 3, r2.y1 + h + 3]) { const cost = Math.abs(cy2 - it.y) + Math.abs(cx - it.x) * 1.2 + 40; if (cost < bc && free(cx - hw, cx + hw, cy2, h)) { bc = cost; best = [cx, cy2]; } }
      if (!best && false) for (const [cx, cy] of cand) { const cost = Math.abs(cy - it.y) + Math.abs(cx - it.x) * 1.2 + 200; if (cost < bc && free(cx - hw, cx + hw, cy, h, true)) { bc = cost; best = [cx, cy]; } }   // 实在没空位：至少别压提示 / 任务名 / 左上角
      if (best) { x = best[0]; y = best[1]; } else { x = it.x; y = it.y; t.blocked = true; }
    }
    // 普通名牌（没在说话、不是锁定/任务目标）被挤开或无处可放就先收起，不去挤别人的台词气泡；关键标签才挪位置
    const hide = t.blocked || (it.pri >= 10 && (y !== it.y || x !== it.x));
    t.blocked = false;
    if (hide !== t.hid) { t.hid = hide; t.el.style.opacity = hide ? '0' : ''; }
    if (hide) continue;
    tagRects.push({ x0: x - hw, x1: x + hw, y0: y - h, y1: y, c: 1 });
    t.oy = y - it.y;
    t.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
    const tx = it.sx === undefined ? 0 : Math.round(clamp(it.sx - x, -t.w / 2 + 20, t.w / 2 - 20)); if (tx !== t.tx) { t.tx = tx; t.el.style.setProperty('--tx', tx + 'px'); }   // 对白框的尖角始终指向说话人
  }
}
function updateHUD() {
  tagItems.length = 0;
  const pp0 = P.g.position, named = [];
  for (const c of chars) {
    const t = c.tag; if (!t) continue;
    let show = false, s = null, cd = 0;
    if (c.visible && started && (c.name || c.sayT > 0) && (!cutOn || c === P || c.cutShow)) {             // v6.4：过场里只留主角和涌上来的人的对白框
      wpos(c.b.head, _v1); _v1.y += 0.34 * c.s; cd = _v1.distanceTo(camera.position);
      if (cd < 13) { s = toScreen(_v1); if (s.ok && s.x > -60 && s.x < W + 60 && s.y > -160 && s.y < H + 80) show = true; }   // v6.4：人在画面上 / 下方很远时不再把对白框硬贴到屏幕边角
    }
    if (c.sayT <= 0 && t.say.textContent) t.say.textContent = '';
    const talking = !!t.say.textContent, koHide = c.ko && c.state !== 'bed' && c.state !== 'rest';
    t._show = show; t._s = s; t._nameOff = koHide || c !== P.lock;         // v6.2：名字标签只在锁定目标时显示
    t._pri = c === P.lock ? 0 : c.state === 'windup' ? 1 : talking ? 2 : c.g === markTarget ? 3 : 10 + cd;
    t._c = c;
  }
  for (const c of chars) {
    const t = c.tag; if (!t) continue;
    const hp = !!(c.maxHp && c.active && !c.ko);
    let show = t._show; if (show && t._nameOff && !t.say.textContent && !hp) show = false;
    if (show !== t.shown) { t.shown = show; t.el.style.display = show ? 'flex' : 'none'; }
    if (!show) continue;
    setDisp(t.hp, hp ? 'block' : 'none'); if (hp) t.fill.style.width = clamp(c.hp / c.maxHp * 100, 0, 100) + '%';
    setDisp(t.ex, c.state === 'windup' ? 'block' : 'none');
    setDisp(t.name, t._nameOff ? 'none' : '');
    tagItems.push({ t, x: clamp(t._s.x, 90, W - 90), y: Math.max(t._s.y, 78), pri: t._pri, sx: t._s.x });
  }
  if (P.sayT <= 0 && subEl.innerHTML) subEl.innerHTML = '';
  warnEl.style.display = (attacker && attacker.state === 'windup') || (dummy.sw && dummy.sw.t < 1.5 && dummyD() < 2.6) ? 'block' : 'none';
  { // 木人桩名牌 + 【练功】提示
    const t = dummy.tag, near = dummyD() < 2.3 && !nearestEnemy(3.2); let show = false;
    let s = null;
    if (started && near && !cutOn) { s = toScreen(_v1.set(DUMMY.x, 1.86, DUMMY.z)); if (s.ok && s.x > -60 && s.x < W + 60) show = true; }
    if (show !== t.shown) { t.shown = show; t.el.style.display = show ? 'flex' : 'none'; }
    if (show) { setDisp(t.hp, 'none'); setDisp(t.ex, 'none'); setDisp(t.name, ''); tagItems.push({ t, x: clamp(s.x, 70, W - 70), y: Math.max(s.y, 78), pri: 5 }); }
  }
  layoutTags();
  // v6：技能冷却圈 + 秒数；过肩摔贴近才亮；灭火器键只在用得上时出现
  for (const el of [bS1, bS2, bS3, bDodge]) {
    const v = CD[el._k], on = v > 0.04;
    if (on !== el._on) { el._on = on; el.classList.toggle('cool', on); }
    if (on) { el._cd.style.setProperty('--p', (v / CDM[el._k] * 100).toFixed(1) + '%'); const s = v >= 3 ? String(Math.ceil(v)) : v.toFixed(1); if (el._t.textContent !== s) el._t.textContent = s; }
  }
  const canThrow = CD.s3 <= 0 && P.state === 'free' && !!nearestEnemy(1.9);
  bS3.classList.toggle('ready', canThrow); bS3.classList.toggle('dim', !canThrow && CD.s3 <= 0);
  bS1.classList.toggle('charge', P.kHold && P.kHoldT > 0.1);
  bAtk.dataset.n = P.chainT > 0 && P.chain ? P.chain : '';
  const nearExt = extAvailable && !holding && extDist() < 1.8;
  bUse.classList.toggle('hide', !(extAvailable || holding)); bUse.classList.toggle('dim', !(nearExt || holding));
  hpFill.style.width = P.hp + '%';
  drawMini();
}

/* ============ 每帧 ============ */
function updateExtras(dt) {
  for (const c of walkers) {
    const p = c.g.position; if (c.flash > 0) c.flash -= dt;
    c.lean *= Math.exp(-4 * dt); c.bend *= Math.exp(-3 * dt); c.twist *= Math.exp(-8 * dt);
    if (c.hurtT > 0) {                                            // v6.5：挨了一下 → 踉跄后退，转过来看着主角，缓一会儿再走
      c.hurtT -= dt; moveBody(p, c.knock.x * dt, c.knock.z * dt, 0.3); c.knock.multiplyScalar(Math.exp(-7 * dt));
      c.face = lerpAngle(c.face, faceTo(c, P), 1 - Math.exp(-6 * dt)); c.moveAmt += (0 - c.moveAmt) * (1 - Math.exp(-10 * dt));
      animate(c, dt); continue;
    }
    c.moveAmt += (0.75 - c.moveAmt) * (1 - Math.exp(-4 * dt));
    if (Math.abs(p.z - c.z0) > 0.05) p.z += (c.z0 - p.z) * (1 - Math.exp(-1.5 * dt));     // 被打偏了慢慢走回原来那条线
    p.x += c.dir * 0.85 * dt;
    if (p.x > 24.6) c.dir = -1; if (p.x < 16.8) c.dir = 1;
    c.face = lerpAngle(c.face, c.dir * Math.PI / 2, 1 - Math.exp(-4 * dt)); animate(c, dt);
  }
  if (senior.visible) {
    senior.t += dt;
    senior.ikL.tw = senior.ikR.tw = 0; senior.lean = 0; // v6.8: relaxed idle, no overhead IK stretch
    if (alarmOn) { senior.ikL.tw = senior.ikR.tw = 0; senior.lean = 0; senior.face = lerpAngle(senior.face, Math.PI / 2, 0.1); }
    animate(senior, dt);
  }
  for (const c of sitters) {                                       // v6.2：坐着的人也会呼吸、转头看主角
    if (c.lean || c.bend || c.twist) { c.lean *= Math.exp(-3.5 * dt); c.bend *= Math.exp(-3 * dt); c.twist *= Math.exp(-6 * dt); if (Math.abs(c.lean) + Math.abs(c.bend) + Math.abs(c.twist) < 0.003) c.lean = c.bend = c.twist = 0; }   // v6.6：挨打后仰 / 弯腰慢慢回正
    if (c.hurtT > 0) c.hurtT -= dt; if (c.flash > 0) c.flash -= dt;
    animate(c, dt);
  }
  for (const c of crowd) {
    if (c.gone) continue;
    const cp = c.g.position;
    if (c.blast) {                                                // 被大回旋踢踹飞：身体弓起、四肢甩开，边翻边转往外飞（每人方向 / 高度 / 转法都不一样），撞墙 / 撞天花板 / 飞远了就变成一颗星
      const b = c.blast, f = c.fl; b.t += dt; f.t += dt;
      const u = clamp(b.t / 1.15, 0, 1), e = 1 - (1 - u) ** 2;
      cp.lerpVectors(b.start, b.target, e); cp.y += Math.sin(Math.PI * u) * 0.35;
      c.flail = Math.min(1, b.t / 0.05); c.rig.rotation.x += b.sx * dt; c.rig.rotation.z += b.sz * dt; c.yawOff += b.sy * dt; c.moveAmt = 0;
      if (u >= 1) {
        c.wallAt = rtime; c.wallIndex = b.i; c.wallY = b.target.y; c.wallBase = b.target.clone(); c.layStyle = b.i % 5; c.landed = true; c.state = 'wall'; cp.copy(b.target);
        c.face = b.wallFace; c.yawOff = 0; c.rig.rotation.set(0, 0, (b.i % 2 ? 1 : -1) * 0.16);
        c.flail = 0; c.ikL.tw = c.ikR.tw = c.ikL.w = c.ikR.w = 0; c.blast = null; dustBurst(cp.x, cp.y + 0.8, cp.z, 8, 2); addShake(0.12); sfx.thump();
        animate(c, 0);
        // Place the actual skinned silhouette flush against its wall, never inside it.
        const normal = new V3(Math.sin(c.face),0,Math.cos(c.face));
        const wallPoint = b.i < 3 ? new V3(0,0,5.5) : b.i < 5 ? new V3(-2,0,0) : new V3(0,0,-3.5);
        let gap=Infinity; const v=new V3(); c.g.updateMatrixWorld(true);
        for(const mesh of c.meshes)if(mesh.isSkinnedMesh)for(let j=0;j<mesh.geometry.attributes.position.count;j++){mesh.getVertexPosition(j,v);v.applyMatrix4(mesh.matrixWorld);gap=Math.min(gap,v.sub(wallPoint).dot(normal));}
        cp.addScaledVector(normal,0.025-gap); c.wallGap=0.025; c.g.updateMatrixWorld(true);
        continue;
      }
      animate(c, dt); continue;
    }
    if (c.state === 'wall') {
      if (Number.isInteger(c.wallIndex)) {
        const slideDelay = 0.05 + (c.wallIndex % 3) * 0.025, slideDuration = 1.0 + (c.wallIndex % 5) * 0.18;
        const u = clamp((rtime - c.wallAt - slideDelay) / slideDuration, 0, 1);
        cp.y = lerp(c.wallY, 0.10, ease(u));
        if (u >= 1) {
          cp.y = 0; c.state = 'rest'; c.flail = 0; c.groundSlide = true;
          // Move the lying body's centre clear of the wall before rolling down.
          cp.x += Math.sin(c.face) * 1.25; cp.z += Math.cos(c.face) * 1.25; if(c.wallIndex === 4) cp.z += 0.4;
          c.ikL.tw = c.ikR.tw = c.ikL.w = c.ikR.w = 0; layDown(c);
        }
      }
      animate(c, c.state === 'rest' ? dt : 0); continue;
    }
    if (c.state === 'rest') { animate(c, dt); continue; }
    if (c.delay > 0) { c.delay -= dt; animate(c, dt); continue; }
    const a = cutF + c.arc, tx = cutC.x + Math.sin(a) * c.stop, tz = cutC.z + Math.cos(a) * c.stop, dx = tx - cp.x, dz = tz - cp.z, d = Math.hypot(dx, dz) || 1;   // v6.4：围成半圆紧贴着她（半径 = 回旋踢脚扫过的弧）
    if (d > 0.04) { const sp = Math.min(c.speed, d / Math.max(dt, 1e-3)); moveBody(cp, dx / d * sp * dt, dz / d * sp * dt, 0.2); c.moveAmt = d > 0.25 ? 2 : 0; } else { c.moveAmt = 0; c.arrived = true; }
    c.face = lerpAngle(c.face, Math.atan2(cutC.x - cp.x, cutC.z - cp.z), 1 - Math.exp(-10 * dt));
    setIK(c.ikR, -0.15, c.sh + 0.3 + Math.sin(time * 14 + c.stop * 9 + c.arc * 5) * 0.08, 0.3, 1, 0.3); c.lean = -0.1; animate(c, dt);
  }
  if (cutOn) { P.face = lerpAngle(P.face, cutF, 1 - Math.exp(-7 * dt)); if (P.spin) updateCutKick(dt); }
  for (const b of blinkers) b.visible = alarmOn ? (time * 6 % 1) < 0.5 : (time * 2.2 % 1) < 0.6;
  if (alarmOn) { const k = (Math.sin(time * 14) + 1) / 2; for (const l of lamps) l.material.emissiveIntensity = k * 4; hemi.color.setRGB(1, 1 - k * 0.45, 1 - k * 0.45); }
}
const waiters = [];
function pumpWaiters() { for (let i = waiters.length - 1; i >= 0; i--) if (waiters[i].fn()) { waiters[i].r(); waiters.splice(i, 1); } }
const until = fn => new Promise(r => waiters.push({ fn, r }));
const wait = s => { const t = time + s; return until(() => time >= t); };
function update(dt) {
  time += dt;
  updatePlayer(dt);
  for (const e of enemies) updateEnemy(e, dt);
  separateBodies();                                 // v6.1：敌人走位 / 被击退之后再分离一次
  updateDummy(dt);
  updateExtras(dt);
  for (const c of chars) if (c.sayT > 0) c.sayT -= dt;
  for (const p of parts) {
    if (p.life <= 0) continue;
    p.life -= dt; if (p.life <= 0) { p.s.visible = false; continue; }
    p.v.y += p.g * dt; p.v.multiplyScalar(1 - Math.min(2.8 * dt, 1)); p.s.position.addScaledVector(p.v, dt);
    const k = 1 - p.life / p.max; p.s.scale.setScalar(p.s0 + (p.s1 - p.s0) * Math.sqrt(k)); p.s.material.opacity = p.a * (1 - k) * Math.min(k * 8, 1);
  }
  for (const r of rings) {
    if (r.life <= 0) continue;
    r.life -= dt; if (r.life <= 0) { r.m.visible = false; continue; }
    const k = 1 - r.life / r.max; r.m.scale.setScalar(lerp(0.08, r.s1, Math.sqrt(k))); r.m.material.opacity = (1 - k) * 0.95; r.m.quaternion.copy(camera.quaternion);
  }
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i]; d.t += dt; d.v.y -= 12 * dt; d.m.position.addScaledVector(d.v, dt); d.m.rotation.x += 12 * dt; d.m.rotation.z += 8 * dt;
    if (d.m.position.y < 0.02 && d.v.y < 0) { d.m.position.y = 0.012; d.m.rotation.set(Math.PI / 2, 0, 0.5); debris.splice(i, 1); sfx.clatter(); }
  }
  updateCig(dt);
  marker.visible = !!markTarget && started && !chars.some(c => c.g === markTarget && c.tag && c.tag.shown && (c.tag.say.textContent || c.state === 'windup'));   // v6.1：目标头顶有台词气泡时先收起黄箭头，不压字
  { const e = P.lock; lockRing.visible = !!e && started; if (e) { lockRing.position.set(e.g.position.x, 0.03, e.g.position.z); lockRing.rotation.z = time * 2.2; lockRing.scale.setScalar(1 + Math.sin(time * 6) * 0.05); } }
  floorNav.visible = false;   /* v7.0.2：去掉地面箭头 */
  if (markTarget) { const dx=markTarget.position.x-P.g.position.x,dz=markTarget.position.z-P.g.position.z,dist=Math.hypot(dx,dz)||1;
    floorNav.position.set(P.g.position.x+dx/dist*Math.min(1.5,dist),.045+Math.sin(time*4)*.012,P.g.position.z+dz/dist*Math.min(1.5,dist));
    floorNav.rotation.set(-Math.PI/2,0,Math.atan2(dx,-dz)); }
  if (markTarget) { marker.position.set(markTarget.position.x, markH + Math.sin(time * 4) * 0.06, markTarget.position.z); marker.rotation.y = time * 2.5; }
  pumpWaiters();
}
let last = performance.now(), turbo = 0, dbgRate = 1;      // dbgRate：自测时把整个游戏（含过场的真实时间轴）按比例放慢，好逐帧截图
function step(rdt) {
  if (frozen) return;
  if (hitstop > 0) { hitstop -= rdt; return; }
  let dt = rdt; if (slowT > 0) { slowT -= rdt; dt *= slowK; }
  update(dt);
}
// v6.7 手机性能：角色网格关了 frustumCulled（蒸皮动画包围盒不准），以前画面外的人也照画。这里按人的包围球自己做一次视锥剔除
//   只切 inner.visible（渲染用），g.visible 还是游戏逻辑的「在不在场」；包围球放大到 2.2 m，躺地 / 踢飞 / 影子都不会被提前切掉
const _frus = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sph = new THREE.Sphere();
function cullChars() {
  camera.updateMatrixWorld(); _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); _frus.setFromProjectionMatrix(_pm);
  for (const c of chars) { _sph.center.set(c.g.position.x, c.g.position.y + 0.9, c.g.position.z); _sph.radius = 2.2; const v = _frus.intersectsSphere(_sph); if (c.inner.visible !== v) c.inner.visible = v;
    if (v && c.toon && c.toon.outlines) { const ol = _sph.center.distanceToSquared(camera.position) < 100 || cutOn; if (c.olOn !== ol) { c.olOn = ol; for (const o of c.toon.outlines) if (o) o.visible = ol; } } }   // 离镜头 10 m 以外不画描边壳（远处只有 1 像素，省一半三角形）
}
function frame(now) {
  requestAnimationFrame(frame);
  const wdt = Math.min((now - last) / 1000, 1) * dbgRate, rdt = Math.min(wdt, 0.05); last = now;
  if (turbo) for (let i = 0; i < turbo; i++) { step(1 / 30); updateCamera(1 / 30); } else { step(rdt); updateCamera(frozen ? 0 : rdt); }
  { const tdt = turbo ? turbo / 30 : wdt; rtime += tdt; if (!frozen) for (const c of chars) if (c.typ) typeTick(c, tdt); pumpWaiters(); }   // v6.3：打字机对白 / 过场时间轴走真实时间（慢动作、顿帧时照常）
  uiTick(rdt);
  cullChars();
  renderer.render(scene, camera);
  updateHUD();
}

/* ============ 剧情 ============ */
async function talk(c, lines, dur = 2.1, tone = 'talk') { for (const l of lines) { say(c, l, dur, tone); await wait(dur + 0.2); } }
// v6.5：护士站里面 = 弧形台面内侧（圆心 (-8, 6.4)、内半径约 2.7 m）且在背墙前面
const inStation = () => { const p = P.g.position; return Math.hypot(p.x + 8, p.z - 6.4) < 2.65 && p.z > 3.9 && p.z < 5.5 && p.x > -10.6 && p.x < -5.4; };
const SKIP_TUT = /[?&]skiptut/.test(location.search);      // 调试用：index.html?skiptut 跳过木人桩教学
// v6.2：台词全部改成短句对白框；提示缩成一行（新目标出现时弹几秒，卡住 8 秒再出现）；任务名只在开场闪一下
async function story() {
  await until(() => started);
  // —— 热身 · 木人桩教学（普攻 4 连 → 闪避 → 踢 → 连环拳），教完才进任务 1；之后随时可以回来打
  if (!SKIP_TUT) {
  setMission('热身 · 木人桩');
  setHint('👉 去打木人桩热热身'); setMark(dummy.g, 1.95);
  await until(() => dummyD() < 1.6);
  setMark(null);
  { const n0 = dummy.punches; setHint('① 连点 👊 打满 8 下（第 4 下是重击）'); await until(() => dummy.punches - n0 >= 8); }
  await wait(0.5);
  { const n0 = dummy.paks; dummy.teach = true; dummy.swCd = 0.6; setHint('② 出现「闪避！」就点 💨'); await until(() => dummy.paks > n0); dummy.teach = false; }
  await wait(0.6);
  { const n0 = dummy.kicks; setHint('③ 点 🦵 = 前蹬 · 按住 = 连环侧踢'); await until(() => dummy.kicks - n0 >= 2); }
  await wait(0.5);
  { const n0 = P.flurryUsed; setHint('④ 点 👊👊👊 = 连环拳'); await until(() => P.flurryUsed > n0 && !P.flurry && P.punchT <= 0 && P.queue === 0); }
  await wait(0.5);
  say(P, '热身完毕，上班！', 2.0); setHint(''); await wait(2.0);
  }
  // —— 任务 1 · 护士站
  setMission('任务 1 · 把医院当酒店');
  setHint('去护士站：有人找「前台」'); setMark(e1.g, e1.headH + 0.55);
  await until(() => dist(P, e1) < 3.6);
  for (const e of [e1, m1, m2]) { e.lookAtP = true; setShadow(e, true); }
  setHint('');
  await talk(e1, ['喂，前台！', '明天几点退房？'], 1.7);
  await talk(e1, ['再拿两双拖鞋！', '什么态度？投诉你！'], 1.8);
  say(P, '这里是医院。', 1.9); await wait(2.0);
  engage(m1, '怎么跟我姐说话的！');
  setHint('连点 👊 · 再补 🦵');
  await until(() => m1.ko);
  engage(m2, '还敢动手？！'); m2.atkCd = 0.7;
  setHint('他头顶冒「!」就点 💨 闪开');
  await until(() => m2.ko || P.parries > 0);
  if (!m2.ko) { setHint('破绽！快连打（伤害 ×2）'); await until(() => m2.ko); }
  engage(e1, '反了你了！'); e1.atkCd = 1.5;
  setHint('先消耗她，👊👊👊 留着收尾');
  await until(() => e1.ko || e1.hp <= e1.maxHp * 0.6);
  if (!e1.ko) { setHint('就是现在！贴近点 👊👊👊'); await until(() => e1.ko); }
  setMark(null); setHint(''); await wait(1.4);
  say(P, '退房这边请～', 2.2); await wait(2.6);

  // —— 任务 2 · 走廊：禁烟牌下抽烟的家属
  setMission('任务 2 · 禁烟牌下');
  setHint('去走廊：有人在禁烟牌下抽烟'); setMark(e2.g, e2.headH + 0.55);
  await until(() => dist(P, e2) < 4.5);
  e2.lookAtP = true; setShadow(e2, true); setHint('');
  say(P, '这里禁烟。', 1.6); await wait(1.8);
  await talk(e2, ['抽根烟怎么了？', '你管得着吗？'], 1.8);
  extAvailable = true; e2.sprayable = true; setMark(ext, 1.0);
  setHint('去对面墙边，点 🧯 拿灭火器');
  await until(() => holding || e2.ko);
  setMark(e2.g, e2.headH + 0.55); setHint('按住 🧯 对准他喷');
  while (e2.sprayable) {                                          // v6.5：灭火器中途放下了（会留在地上）→ 提示捡回来
    if (!holding) { setHint('点 🧯 把灭火器捡回来'); setMark(ext, 1.0); await until(() => holding || !e2.sprayable); setMark(e2.g, e2.headH + 0.55); setHint('按住 🧯 对准他喷'); }
    else await until(() => !holding || !e2.sprayable);
  }
  setHint('烟灭了！他冲过来了 → 👊');
  await until(() => e2.state === 'fight' || e2.ko);
  if (!e2.ko) { engage(e2); await until(() => e2.ko); }
  if (holding) dropExt(); extAvailable = false;                 // v6.5：用完的灭火器留在地上
  setMark(null); setHint(''); await wait(1.3);
  say(P, '禁烟，谢谢配合～', 2.2); await wait(2.6);

  // —— 任务 3 · 病房
  setMission('任务 3 · 靠窗那张床');
  setHint('去病房 1–3：呼叫铃又响了'); setMark(e3.g, e3.headH + 0.55);
  await until(() => P.g.position.z > 2.7 && P.g.position.x > 12.5);
  setShadow(e3, true); setHint('');
  say(e3, '我要靠窗那张床！', 2.0); await wait(2.0);
  say(grandpa, '哎哟……别拽……', 1.9); await wait(1.4);
  say(e3, '让那个大爷换！', 2.0); await wait(2.1);
  engage(e3, '你来得正好！'); e3.atkCd = 1.0;
  setHint('消耗他，等 🤸 亮起来');
  await until(() => e3.ko || e3.hp <= e3.maxHp * 0.4);
  if (!e3.ko) { setHint('就是现在！贴近点 🤸 过肩摔'); await until(() => e3.ko); }
  setMark(null); setHint(''); await wait(1.8);
  say(P, '床位安排好了～', 2.3); await wait(1.7);
  say(grandpa, '谢谢护士……', 2.0); await wait(1.6);

  // —— 结尾
  setMission('下班？');
  senior.g.visible = true; senior.visible = true; senior.t = 0; setMark(senior.g, senior.headH + 0.55); setHint('走进护士站里面看看');
  await until(() => inStation());                                  // v6.5：要从东侧入口走进护士站台子里面才触发结尾
  setMark(null); setHint('');
  senior.stretch = false; senior.ikL.tw = senior.ikR.tw = 0; senior.t = 0; say(senior, '今天真清静啊～', 2.4);
  await wait(2.7);
  await ending();
}
/* —— v6.3 结尾：漫画式过场（约 11 秒，全程自动播放，玩家不再操作）——
   报警 → ① 镜头拉近小护士 → ② 众人涌上来 → ③ 定格分镜（黑白 + 集中线）→ ④ 大回旋踢（慢动作 + 爆炸框大字 + 震屏）→ ⑤ 人飞出画面变成星星 → ⑥ 最后一格大字 → 结束卡片
   v6.4：过场一开始清掉所有旧对白框 / 名牌和不相干的人，只留涌上来的人群；人群围成半圆紧贴着她（半径 = 回旋踢时脚扫过的弧），
   她以支撑脚为轴转身，伸直的腿沿半圆依次扫中每个人（间隔 50 ms，每人命中时一小团冲击 + 一个拟声字），最后一个人被扫中时才是白闪 +「轰！！」+ 慢动作 + 强震屏；
   被踢的人身体弓起、四肢甩开，边翻边转往不同方向、不同高度飞出去 */
const cutEl = $('cut'), cutWord = $('cutWord'), cutPanel = $('cutPanel'), cutFlash = $('cutFlash');
let cutShot = null, cutF = Math.PI / 2;
const endingAudit = {};
const cutC = new V3(), kickLog = [];                                              // cutC：她站的位置 = 半圆的圆心 = 回旋踢时支撑脚的落点
const CUT_ARC = [-1.74, -1.16, -0.58, 0, 0.58, 1.16, 1.74], CUT_R = 0.86;         // 7 个人在她面前 ±100° 的半圆上（相对 cutF 的方位角），肩挨着肩
const CUT_WORDS = ['啪！', '砰！', '咚！', '嘭！', '咔！', '哒！', '梆！'], CUT_WORDS_EN = ['POW!', 'BAM!', 'WHAM!', 'BOOM!', 'KRAK!', 'SMACK!', 'BONK!'];
const KICK = { W: (Math.PI * 2 - 3.90) / 9, GAP: 0.58 / 9, PHI: 0.08, HOLD: 0.47 };                        // W pre-contact rotation at full speed; GAP simulation contact spacing; PHI foot offset; HOLD extended kick frame.
// 每个人被踢飞的样子（按命中顺序）：[沿半径往外, 沿脚扫的方向, 向上的速度, 前后翻 rad/s, 侧翻 rad/s, 自转 rad/s, 弓身（负 = 后仰成弓 / 正 = 对折）, 侧弯]
const CUT_FLY = [[0.75, 0.65, 2.6, -3, 11, 5, -0.9, 0.5], [0.9, 0.4, 4.3, -6, 8, -7, -1.0, -0.3], [0.6, 0.8, 1.6, 2.5, 13, 4, 0.9, 0.6], [1.0, 0.25, 4.6, -8, 6, 6, -1.1, 0.2],
  [0.7, 0.7, 2.2, -4, 12, -5, -0.8, -0.6], [0.85, 0.5, 3.9, 5, 9, 8, 0.8, 0.4], [0.55, 0.85, 3.2, -6, 10, -6, -1.0, 0.5]];
const rwait = s => { const t = rtime + s; return until(() => rtime >= t); };       // 真实时间（不受慢动作影响）
// 过场机位：p / l = 以小护士为原点、面朝人群方向的局部坐标 [左右, 高, 前后]；dur = 0 硬切，否则从当前机位推过去
function camShot(p, l, dur = 0) {
  const f = cutF, pp = cutC, W3 = a => new V3(pp.x + a[0] * Math.cos(f) + a[2] * Math.sin(f), a[1], pp.z - a[0] * Math.sin(f) + a[2] * Math.cos(f)), p1 = W3(p), l1 = W3(l), mv = dur > 0 && cutShot;
  cutShot = { p0: mv ? cine.pos.clone() : p1.clone(), l0: mv ? cine.look.clone() : l1.clone(), p1, l1, t: 0, dur };
  if (!mv) { cine.pos.copy(p1); cine.look.copy(l1); } cine.t = 1;
}
function twinkle(x, y, z, i = 0) {
  const s = toScreen(_v2.set(x, y, z)), d = document.createElement('div'); d.className = 'twk'; d.textContent = '✦';
  d.style.left = clamp(s.x, 40, W - 40) + 'px'; d.style.top = clamp(s.y, 50, H - 70) + 'px'; cutEl.appendChild(d); setTimeout(() => d.remove(), 900); sfx.twinkle(i);
}
// v6.8: two constant-speed turns on simulation time; only contact hit-stop pauses the spin.
function updateCutKick(dt) {
  const sp = P.spin, K = KICK, m = ANIM.meta.kickR, pp = P.g.position, om = (CUT_ARC[1] - CUT_ARC[0]) / K.GAP, A0 = CUT_ARC[0] - 0.3, A1 = CUT_ARC[CUT_ARC.length - 1] + 0.12, Ts = (A1 - A0) / om, t = sp.elapsed = (sp.elapsed || 0) + dt;
  if (!sp.done) {
    if (t < K.W) { P.yawOff = A1 - K.PHI + om * t; if (P.one) P.one.t = m.dur * K.HOLD * Math.min(t / 0.18, 1); } // both turns at 15 rad/s, no easing or slow motion
    else {                                                                                                // 扫腿：匀速，但脚不会越过「下一个还没被踢中的人」—— 掉帧时脚停在他身上等这一下打出来，不会扫过去了人才飞
      sp.ts = Math.min(sp.sweep ? sp.ts + dt : t - K.W, Ts); const nx = sp.order[sp.n]; if (nx) sp.ts = Math.min(sp.ts, (nx.arc + 0.05 - A0) / om);
      const ts = sp.ts; P.yawOff = A0 - K.PHI + Math.PI * 2 + om * ts; if (P.one) P.one.t = m.dur * (K.HOLD + 0.03 * ts / Ts); sp.sweep = true; }
    sp.lastT = rtime;
  } else { P.yawOff += sp.vel * dt; sp.vel *= Math.exp(-dt / 0.09); }                                    // 收势：跟着慢动作一起慢下来
  // 支撑脚钉在圆心：整个人绕着支撑脚转，而不是绕着脚下原点甩
  P.g.rotation.y = P.face + P.yawOff; P.g.updateMatrixWorld(true); wpos(P.b.lFoot, _v1);
  { const pw = clamp(t / 0.15, 0, 1); pp.y = sp.done ? Math.max(0, pp.y - dt * 1.8) : 0.24 * Math.sin(Math.PI * Math.min(t / (K.W + Ts), 1)); pp.x += (cutC.x - _v1.x) * pw; pp.z += (cutC.z - _v1.z) * pw; P.g.updateMatrixWorld(true); }
  if (!sp.sweep || sp.done) return;
  // 脚扫到谁跟前就踢中谁：按脚的实际位置算方位角，一帧最多中一个，相邻两下至少隔 0.8 × GAP
  wpos(P.b.rFoot, _D); wpos(P.b.rToe, _E); _E.add(_D).multiplyScalar(0.5);
  const ang = lerpAngle(0, Math.atan2(_E.x - cutC.x, _E.z - cutC.z) - cutF, 1), late = sp.ts >= Ts;
  const c = sp.order[sp.n];
  if (c && (ang >= c.arc - 0.16 || late) && rtime - sp.lastHit >= K.GAP * 0.8) { sp.lastHit = rtime; cutHit(c, sp.n++, _E, ang, t); }
  if (sp.n >= sp.order.length && sp.ts >= Ts) { sp.done = true; sp.vel = 0; endingAudit.degrees = (P.yawOff - (A1 - K.PHI)) * 180 / Math.PI; endingAudit.spinElapsed = t; if (P.one) P.one.ts = m.dur / 1.0; }
}
function cutHit(c, n, K, ang, t) {
  const cp = c.g.position, a = cutF + c.arc, rx = Math.sin(a), rz = Math.cos(a), tx = Math.cos(a), tz = -Math.sin(a), V = CUT_FLY[n % CUT_FLY.length], spd = rand(10.5, 13);
  c.g.updateMatrixWorld(true);
  const hd = wpos(c.b.head, _A), ch = wpos(c.b.spine2, _B);
  kickLog.push({ n, slot: +c.arc.toFixed(2), ms: Math.round((rtime - P.spin.t0) * 1000), spinTime: +t.toFixed(3), footAng: +ang.toFixed(2), footY: +K.y.toFixed(2), toAxis: +Math.hypot(K.x - cp.x, K.z - cp.z).toFixed(2), toHead: +K.distanceTo(hd).toFixed(2), toChest: +K.distanceTo(ch).toFixed(2) });
  c.blast = { t: 0, i: n, v: new V3((rx * V[0] + tx * V[1]) * spd, V[2], (rz * V[0] + tz * V[1]) * spd), sx: V[3], sz: V[4], sy: V[5], max: rand(0.62, 0.85) };
  // Explicit clear wall slots: never pin a body to a chair, counter or another victim.
  const wallSlots = [[-7.5,4.72],[-5.7,4.72],[-3.8,4.72],[-2.78,2.85],[-2.78,-2.85],[-4.8,-2.72],[-7.0,-2.72]], slot = wallSlots[n];
  Object.assign(c.blast, { start: cp.clone(), target: new V3(slot[0], 0.95, slot[1]), wallFace: n < 3 ? Math.PI : n < 5 ? -Math.PI / 2 : 0 });
  c.fl = { t: 0, w: rand(13, 19), p: rand(0, 6.28), arch: V[6], side: V[7], al: rand(0.8, 1.1), ar: rand(0.8, 1.1), lf: n % 2 ? 1 : -1 };
  c.state = 'fly'; c.ikR.tw = 0; c.lean = 0; c.sayT = 0; if (c.tag) c.tag.say.textContent = '';
  // 每人一小团冲击 + 一个拟声字，落在脚和他之间
  const ix = (K.x + cp.x) / 2, iz = (K.z + cp.z) / 2;
  hitFx(ix, K.y, iz); ringFx(ix, K.y, iz, 0.42, 0xffffff, 0.09); puff(0xfff3c4, ix, K.y, iz, rx * 2, 0.6, rz * 2, 0.22, 0.12, 0.6, 0.8);
  bamText(ix + rx * 0.2, K.y + 0.12, iz + rz * 0.2, false, (getLang() === 'en' ? CUT_WORDS_EN : CUT_WORDS)[n % CUT_WORDS.length], 'cutk');
  sfx.kick(false); sfx.punch(n); addShake(0.25); if (n % 2 === 0) voice(c, 'scream', 0.02);
  if (n === 0) slow(0.22, 0.45);
  hitstop = 0.025; // impact pause, then recover normal speed

}
async function ending() {
  const pp = P.g.position, lampEI = lamps.length ? lamps[0].material.emissiveIntensity : 1;
  // 报警：从这一刻起玩家不再操作，操作 HUD 收起，上下拉黑边
  cutOn = true; cutPhase = 'alarm'; P.held = false; P.queue = 0; P.kHold = false; useHeld = false; if (holding) dropExt(); joy.x = joy.y = 0;
  appEl.classList.remove('play'); appEl.classList.add('cut'); cutEl.classList.add('on'); setTimeout(() => cutEl.classList.add('bars'), 30);
  setHint(''); missionEl.classList.remove('on'); setMark(null); P.g.visible = true; forceYaw = null; comboEl.classList.remove('on');
  // v6.4 清场：所有旧对白框 / 名牌 / 拟声字收掉；前面任务里的人（倒在地上的、还站着的）全部退场，画面里只留她、师姐和马上涌上来的人群
  for (const c of chars) { c.sayT = 0; c.typ = null; c.cutShow = false; if (c.tag) c.tag.say.textContent = ''; }
  // v6.6：前面打倒的人不清场，继续躺着；离她站的空地太近的（会挡人群 / 镜头）借第一个硬切镜头往外挪一点；还站着的才退场
  for (const e of enemies) { e.active = false; if (!e.ko) { e.visible = false; e.g.visible = false; } }
  attacker = null; P.lock = null; for (const el of ui.querySelectorAll('.bam,.float')) el.remove();
  senior.stretch = false; senior.cutShow = true; alarmOn = true; $('alarm').classList.add('on'); sfx.alarm(); sfx.ding(); addShake(0.35);
  pp.set(CUT_SPOT[0], 0, CUT_SPOT[1]); moveBody(pp, 0, 0, 0.3); cutC.set(pp.x, 0, pp.z);
  for (const e of enemies) if (e.ko && e.visible) { const ep = e.g.position, dx = ep.x - cutC.x, dz = ep.z - cutC.z, d = Math.hypot(dx, dz) || 1; if (d < 3.6) { ep.x = cutC.x + dx / d * 3.6; ep.z = cutC.z + dz / d * 3.6; moveBody(ep, 0, 0, 0.3); } } camHead.set(pp.x, 1.42, pp.z); P.knock.set(0, 0, 0); stopOne(P); P.yawOff = 0;   // 借第一个硬切镜头把她挪到大厅中间的空地（四周没有柜台 / 木人桩挡镜头）
  cutF = Math.atan2(0.5 - pp.x, -pp.z); P.face = cutF + 0.5;       // 人群从走廊口涌进大厅的方向
  // ① 镜头拉近
  camShot([0.8, 1.5, 3.0], [0, 1.38, 0]); camShot([0.5, 1.46, 1.8], [0, 1.38, 0], 1.5);
  say(senior, '……啊。', 1.4);
  await rwait(0.7);
  say(P, '…………', 1.3);
  const yells = ['护士！！', '我先按的！', '换床！', '拖鞋呢？'], slot = [3, 1, 5, 0, 6, 2, 4];
  for (let i = 0; i < 7; i++) {
    const c = makeChar(['bgm', 'bgf', 'm1', 'e2', 'm2', 'bgm', 'patient'][i], { cloth: [0xffffff, 0xffd8d8, 0xd8c8a8, 0xc8f0c8, 0xffffff, 0xd0d0ff, 0xffffff][i], height: rand(1.6, 1.78), tag: i < 4, pitchK: [1, 1.1, 0.9, 1.15, 1, 0.85, 1.05][i] });
    c.g.position.set(0.5 + i * 0.55, 0, rand(-1.3, 1.3)); c.face = -Math.PI / 2; c.state = 'run'; c.delay = 0.15 + i * 0.07; c.cutShow = true;
    c.arc = CUT_ARC[slot[i]]; c.stop = CUT_R;                         // v6.4：半圆上一人一个位置
    { const a = cutF + c.arc, d = Math.hypot(cutC.x + Math.sin(a) * CUT_R - c.g.position.x, cutC.z + Math.cos(a) * CUT_R - c.g.position.z); c.speed = clamp(d / (1.6 - c.delay + i * 0.03), 5.5, 8.5); }   // 跑得远的跑快点：定格前所有人都已经挤到位
    crowd.push(c);
    try { if (c.toon.faceU) renderer.initTexture(faceTex(c.toon.kind, 'ko')); } catch (e) {}      // v6.4：先把「被踢晕」的表情贴图传上显卡，免得第一下命中时卡一帧
  }
  await rwait(0.8);
  // ② 众人涌上来
  cutPhase = 'rush'; senior.cutShow = false; senior.sayT = 0; camShot([-1.0, 1.55, -2.6], [0.3, 1.1, 2.5]); camShot([-0.8, 1.6, -1.9], [0.3, 1.1, 2.5], 1.9); sfx.stampede();
  for (let i = 0; i < 4; i++) { say(crowd[i], yells[i], 6); await rwait(0.33); }
  { const t1 = rtime + 1.5; await until(() => crowd.every(c => c.arrived) || rtime > t1); }             // v6.4：等所有人都挤到她身边（半圆站满）再定格
  await rwait(0.3);
  // ③ 定格分镜：黑白 + 集中线（从人堆里低角度仰拍她的脸，两边是挤上来的人和举着的手）
  cutPhase = 'freeze'; P.fightT = 6; camShot(CAMS.freeze[0], CAMS.freeze[1]); slow(0.03, 1.1); appEl.classList.add('mono'); cutEl.classList.add('lines'); sfx.sting(); addShake(0.2);
  for (const c of crowd) { c.sayT = 0; if (c.tag) c.tag.say.textContent = ''; }
  say(P, '谁让你说的！！', 3);
  await rwait(1.1);
  // v6.8: final manga eye insert, actual nurse mesh, no replacement face assets.
  for (const c of crowd) c.g.visible = false; // insert camera sits inside the encircling crowd
  cutPhase = 'eyes'; P.sayT = 0; P.face = cutF; animate(P, 0, true); P.g.updateMatrixWorld(true);
  { /* v7.0.5：眼神特写按头骨真实朝向对焦，两眼居中、只框眼睛一条 */
    const hq = P.b.head.getWorldQuaternion(new Q4()), hp = wpos(P.b.head, new V3());
    const up = new V3(0, 1, 0), fw = new V3(Math.sin(cutF), 0, Math.cos(cutF));   /* 头骨本地轴不可靠，用角色朝向 */
    let eyeW = hp.clone().addScaledVector(up, 0.095).addScaledVector(fw, 0.07);
    { /* 用网格顶点找鼻尖（头部范围内最靠前的点），眼睛 = 鼻尖上方一点，保证左右居中 */
      const cen = hp.clone().addScaledVector(up, 0.1), v = new V3(), pts = [];
      for (const m of P.meshes) if (m.isSkinnedMesh) { const n = m.geometry.attributes.position.count; for (let i = 0; i < n; i += 2) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); if (v.distanceTo(cen) < 0.16 && v.y < hp.y + 0.13) pts.push([v.clone().sub(cen).dot(fw), v.clone()]); } }
      if (pts.length > 50) { pts.sort((a, b) => b[0] - a[0]); const top = pts.slice(0, Math.max(8, pts.length * 0.015 | 0)), nose = new V3(); for (const t of top) nose.add(t[1]); nose.multiplyScalar(1 / top.length);
        eyeW = nose.addScaledVector(new V3(0, 1, 0), -0.055).addScaledVector(fw, -0.02); }
    }
    const toL = w => { const dx = w.x - cutC.x, dz = w.z - cutC.z; return [dx * Math.cos(cutF) - dz * Math.sin(cutF), w.y, dx * Math.sin(cutF) + dz * Math.cos(cutF)]; };
    const L0 = toL(eyeW), C0 = toL(eyeW.clone().addScaledVector(fw, 0.6)), C1 = toL(eyeW.clone().addScaledVector(fw, 0.36));
    camera.fov = 26; camera.updateProjectionMatrix();
    camShot(C0, L0); camShot(C1, L0, 0.42); P.eyeShot = { eye: eyeW.toArray(), fw: fw.toArray() };
  }
  cutEl.classList.add('eyes', 'lines'); speedLines(0.65);
  cutFlash.classList.remove('on'); void cutFlash.offsetWidth; cutFlash.classList.add('on');
  endingAudit.eyeAt = rtime; await rwait(0.8);
  cutEl.classList.remove('eyes', 'lines');
  for (const c of crowd) c.g.visible = true;
  // ④ 大回旋踢：转身一圈，伸直的腿沿半圆依次扫中每个人
  cutPhase = 'kick'; appEl.classList.remove('mono'); cutEl.classList.remove('lines'); slowT = 0; hitstop = 0; P.sayT = 0; kickLog.length = 0;
  camShot(CAMS.kick[0], CAMS.kick[1]);
  for (const c of crowd) if (!c.arrived) { const a = cutF + c.arc; c.g.position.set(cutC.x + Math.sin(a) * c.stop, 0, cutC.z + Math.cos(a) * c.stop); c.face = a + Math.PI; c.arrived = true; }   // 保险：谁还没到位就直接摆到位（借这个硬切镜头）
  playOne(P, 'kickR', { ts: 1e-9, fadeIn: 0.06, fadeOut: 0.25 }); P.fightT = 6; sfx.bigswing(); voice(P, 'hah');
  P.yawOff = CUT_ARC[CUT_ARC.length - 1] + 0.12 - KICK.PHI;
  P.spin = { t0: rtime, n: 0, lastHit: -9, sweep: false, done: false, vel: 0, ts: 0, lastT: rtime, order: crowd.slice().sort((a, b) => a.arc - b.arc) };
  await until(() => P.spin.done);
  P.spin = null; P.yawOff = 0; stopOne(P); P.fightT = 0; pp.set(cutC.x, 0, cutC.z);
  // Final contact: flash, burst word, short hit-stop and shake; no sustained slow motion.
  cutPhase = 'boom';
  cutFlash.classList.remove('on'); void cutFlash.offsetWidth; cutFlash.classList.add('on');
  cutWord.innerHTML = BURST + '<span></span>'; cutWord.lastChild.textContent = getLang() === 'en' ? 'KA-BOOM!!' : '轰！！'; cutWord.classList.toggle('en', getLang() === 'en'); cutWord.classList.add('on');
  slow(0.18, 0.65); addShake(1.0); hitstop = 0.04; sfx.boom(); sfx.kick(true); sfx.slam(); speedLines(0.7);                              // v6.8: only a brief final impact beat.
  alarmOn = false; $('alarm').classList.remove('on'); hemi.color.setHex(HEMI_SKY); for (const l of lamps) l.material.emissiveIntensity = lampEI;
  ringFx(cutC.x, 1.15, cutC.z, 1.7, 0xfff1b8, 0.05); dustBurst(cutC.x, 0.05, cutC.z, 18, 4.5);
  camShot([0, 2.4, -6.3], [0, 1.4, 1.0], 1.8);
  await rwait(1.9);
  // ⑤ 众人飞出去、摔在地上（慢动作里飞，落地一个接一个）
  cutPhase = 'fly';
  { const t1 = rtime + 7; await until(() => crowd.every(c => c.landed) || rtime > t1); }
  endingAudit.wallStart = rtime;
  await rwait(3.4);

  // ⑥ v6.6：收尾机位升高、往后拉，她站在中间，四周躺了一圈人（不再清场）
  cutPhase = 'calm'; P.spin = null; P.yawOff = 0; stopOne(P); pp.set(cutC.x, 0, cutC.z); camShot([0, 2.4, -6.3], [0, 1.4, 1.0]); P.fightT = 0;
  say(P, '呼……', 1.1);
  await rwait(1.6);
  endingAudit.wallEnd = rtime;
  renderer.domElement.style.transition = 'opacity 800ms ease'; renderer.domElement.style.opacity = '0'; cutEl.classList.remove('eyes', 'lines'); await rwait(0.85);
  camera.fov = 58; camera.updateProjectionMatrix();
  cutPhase = 'panel'; $('cutL1').textContent = L('今天，真清静。'); $('cutL2').textContent = L('—— 下班！'); cutPanel.classList.add('on'); sfx.stamp();
  await rwait(2.6);
  cutPhase = 'end'; frozen = true; ui.style.display = 'none'; $('end').classList.add('on');
}
const CUT_SPOT = [-6.0, 1.2];
const CAMS = { freeze: [[0.2, 1.2, 0.66], [0, 1.47, 0]], kick: [[0.5, 2.4, -2.4], [0, 1.0, 0.3]], boom: [[0.8, 2.5, -3.6], [0, 1.1, 0.6]] };

/* ============ 启动 ============ */
const intro = $('intro');
intro.addEventListener('pointerdown', e => {
  e.preventDefault(); if (started) return;
  initAudio(); sfx.ding(); setTimeout(() => sfx.ding(), 700);
  started = true; intro.classList.add('off'); appEl.classList.add('play');                // v6.3：进入游戏后操作按钮才淡入
});
$('again').addEventListener('pointerdown', () => location.reload());
window.addEventListener('error', e => { const el = $('loadT'); if (el && $('load').style.display !== 'none') el.textContent = L('出错了：') + (e.message || e); });
window.addEventListener('unhandledrejection', e => { const el = $('loadT'); if (el && $('load').style.display !== 'none') el.textContent = L('出错了：') + (e.reason && e.reason.message || e.reason); });
renderer.domElement.addEventListener('webglcontextlost', () => { const el = $('loadT'); if (el) el.textContent = L('手机显存不够，画面被系统关掉了，请关掉其他 App 后重开'); $('load').style.display = ''; });
(async function boot() {
  try {
    const stage = async t => { $('loadT').textContent = t; await new Promise(r => setTimeout(r, 30)); };   // v6.0.1：分阶段让出主线程，手机上不会卡死在 100%
    const [ag, meta, expressions, ...gs] = await Promise.all([loadGLB('anims.glb'), fetch('./assets/chars/anims.json').then(r => r.json()), loadHeadExpressions(), ...CHAR_FILES.map(f => loadGLB((HEAD_ASSETS[f]?.glb || CHAR_GLB[f] || f) + '.glb'))]);
    for (const id of Object.keys(HEAD_ASSETS)) if (!CHAR_FILES.includes(id) || !VOICE[id] || !STYLE[id]) throw new Error('Missing character registry: ' + id);
    ANIM = { meta, clips: ag.animations, hip: meta._hip };
    await stage(L('正在准备人物…'));
    const tPrep = performance.now();
    CHAR_FILES.forEach((f, i) => { TPL[f] = prepTemplate(gs[i]); TPL[f].expressionMaps = expressions[f] || null; });
    for (const [id,maps] of Object.entries(expressions)) {
      let normal; TPL[id].scene.traverse(m => { if (m.isSkinnedMesh && m.material.map) normal = m.material.map; });
      for (const t of Object.values(maps)) { t.wrapS = normal.wrapS; t.wrapT = normal.wrapT; t.magFilter = normal.magFilter; t.anisotropy = 1; t.needsUpdate = true; renderer.initTexture(t); }
    }
    window.__prepMs = performance.now() - tPrep;
    await stage(L('正在布置医院…'));
    buildWorld(); buildDummy(); buildCast();
    camHead.set(P.g.position.x, 1.42, P.g.position.z);
    await stage(L('正在准备画面…'));
    renderer.compile(scene, camera);
    $('load').style.display = 'none'; intro.classList.add('show');
    window.__dbg = { HEAD_ASSETS, CHAR_GLB, CHAR_FILES, VOICE, STYLE, TPL, makeChar, setFace, endingAudit, layDown, THREE, ANIM, camBlock, renderer, playOne, animate, scene, camera, P, enemies, chars, joy, keys, punchDown, punchUp, doDodge, doFlurry, doGrab, doKick, kickDown, kickUp, CD, resetCd: () => { for (const k in CD) CD[k] = 0; }, dummy, DUMMY, COL, freeAt, useDown, sfx, voice, audioProbe, say, bamText, speedLines, blip, SPEAK, SMP, crowd, ending, senior, MOBILE, smokes, cigState: () => ({ lit: +cigLit.toFixed(2), out: cigOut, dropped: !!cig.dropped, smoke: smokes.filter(p => p.life > 0).length, pool: SMOKE_N, tip: cigTip.toArray().map(v => +v.toFixed(2)) }), useUp: () => { useHeld = false; },
      step: dt => { update(dt); updateCamera(dt); }, TH: [TH_A, TH_B], get cam() { return { camLen, camLift, camSq, yaw, pitch, camSlide }; }, get tagRects() { return tagRects.map(r => ({ ...r })); }, get s() { return { time, started, frozen, holding, extAvailable, attacker: attacker && attacker.state, yaw, hint: hintObj, hintOn: hintEl.classList.contains('on'), hintText: hintEl.textContent, cut: cutPhase, rtime, play: appEl.classList.contains('play'), missionOn: missionEl.classList.contains('on'), ended: $('end').classList.contains('on'), mark: markTarget && [markTarget.position.x, markTarget.position.z] }; },
      set turbo(v) { turbo = v; }, set rate(v) { dbgRate = v; }, CAMS, CUT_SPOT, COL, get kickLog() { return kickLog; }, get cutC() { return cutC; }, get cutF() { return cutF; }, set frozen(v) { frozen = v; }, setCam: (y, p) => { yaw = y; pitch = p; lastLook = time + 999; }, freeCam: () => { lastLook = -9; }, sceneTex: () => ({ sign: !!SIGN_EN, board: !!BOARD_EN, n: boardMats.length, on: boardMats.map(m => m.map === BOARD_EN), img: BOARD_TEX.image && (BOARD_TEX.image.width + 'x' + BOARD_TEX.image.height) }), sitters, get lay() { return chars.filter(c => c.lay > 0.5).length; }, tp: (x, z) => { P.g.position.set(x, 0, z); camHead.set(x, 1.42, z); }, EXT_POS, inStation, walkers, ext, get extDown() { return extDown; }, setLang: v => { setLang(v); applyLang(); }, cine: (a,b,c,d,e,f,t=99)=>{cine.pos.set(a,b,c);cine.look.set(d,e,f);cine.t=t;} };
    story(); requestAnimationFrame(frame);
  } catch (err) { $('loadT').textContent = L('加载失败：') + err.message; console.error(err); }
})();
