// v5 塞尔达风格化：卡通材质 / 反向外扩描边 / 手绘五官（投影到脸上）/ 程序化卡通发型
// 只依赖 three.js，人物仍用 assets/chars/*.glb 的骨架和动捕。
import * as THREE from './vendor/three.module.js';

const V3 = THREE.Vector3;
const lerp = (a, b, k) => a + (b - a) * k;
const rad = d => d * Math.PI / 180;

/* ============ 卡通渐变（3 阶）============ */
export const GRAD = (() => {
  const n = 64, d = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const nl = (i + 0.5) / n * 2 - 1;                       // dot(N, L)
    const v = nl < 0.02 ? 128 : nl < 0.3 ? 200 : 255;
    d.set([v, v, v, 255], i * 4);
  }
  const t = new THREE.DataTexture(d, n, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
})();
// v6：自带贴图的人物（混元生成的小护士）用更柔的 2.5 阶渐变，贴图里的颜色不被压暗
export const GRAD_SOFT = (() => {
  const n = 64, d = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const nl = (i + 0.5) / n * 2 - 1;
    const v = nl < -0.05 ? 178 : nl < 0.22 ? 218 : 255;
    d.set([v, v, v, 255], i * 4);
  }
  const t = new THREE.DataTexture(d, n, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
})();
export const toon = (color, o = {}) => new THREE.MeshToonMaterial({ color, gradientMap: GRAD, ...o });
// 把写实材质参数转成卡通材质（丢掉粗糙度/法线/环境反射那一套）
export function toonFrom(p) {
  const o = {};
  for (const k of ['color', 'map', 'transparent', 'opacity', 'side', 'emissive', 'emissiveIntensity', 'alphaTest', 'depthWrite', 'name']) if (p[k] !== undefined) o[k] = p[k];
  return new THREE.MeshToonMaterial({ gradientMap: GRAD, ...o });
}

/* ============ 描边：反向法线外扩 ============ */
const OUTLINE = new Map();
// push > 0：把描边壳沿视线往后推这么多米 —— 只在轮廓处露出来，不会从衣褶/脸上的凹处戳出来（v6 高面数扫描模型用）
export function outlineMat(thick = 0.004, color = 0x5a3d32, push = 0) {
  const key = thick + '|' + color + '|' + push;
  if (OUTLINE.has(key)) return OUTLINE.get(key);
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = sh => {
    sh.uniforms.uT = { value: thick };
    sh.vertexShader = 'uniform float uT;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>
      { float od = length((modelViewMatrix * vec4(position, 1.0)).xyz);
        transformed += normalize(normal) * uT * clamp(od / 2.6, 0.75, 3.5); }`);
    if (push > 0) sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>',
      `#include <project_vertex>
      mvPosition.xyz += normalize(mvPosition.xyz) * ${push.toFixed(4)}; gl_Position = projectionMatrix * mvPosition;`);
  };
  m.customProgramCacheKey = () => 'outline' + (push > 0 ? push : '');
  OUTLINE.set(key, m); return m;
}
// 同位置的顶点法线取平均，硬边盒子外扩时不会在棱上裂开
function outlineGeo(src) {
  if (src.userData.ol) return src.userData.ol;
  const pos = src.attributes.position, nor = src.attributes.normal, n = pos.count;
  const map = new Map(), id = new Uint32Array(n), acc = [];
  for (let i = 0; i < n; i++) {
    const k = Math.round(pos.getX(i) * 2000) + ',' + Math.round(pos.getY(i) * 2000) + ',' + Math.round(pos.getZ(i) * 2000);
    let j = map.get(k); if (j === undefined) { j = acc.length / 3; map.set(k, j); acc.push(0, 0, 0); }
    id[i] = j; acc[j * 3] += nor.getX(i); acc[j * 3 + 1] += nor.getY(i); acc[j * 3 + 2] += nor.getZ(i);
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const j = id[i] * 3, x = acc[j], y = acc[j + 1], z = acc[j + 2], l = Math.hypot(x, y, z) || 1;
    out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', pos); g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  if (src.index) g.setIndex(src.index);
  for (const k of ['skinIndex', 'skinWeight']) if (src.attributes[k]) g.setAttribute(k, src.attributes[k]);
  g.boundingSphere = src.boundingSphere; g.boundingBox = src.boundingBox;
  src.userData.ol = g; return g;
}
// 脸中间那块（眼窝/鼻孔/嘴里的牙）不要描边：把这块的三角面从描边壳里剔掉
function outlineGeoNoFace(src, h, headOnly) {
  if (src.userData.olFace) return src.userData.olFace;
  const base = outlineGeo(src), p = src.attributes.position, idx = src.index.array, keep = [];
  const inZone = i => { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); return Math.abs(x) < 0.6 * h.u && y > h.eyeY - 0.95 * h.u && y < h.eyeY + 0.32 * h.u && z > h.c.z + 0.25 * h.rz; };
  // 路人的皮肤是整个身体（衣服底下也有），描边壳会从衣服里戳出来：只留头和手
  const body = i => headOnly && p.getY(i) < h.chinY - 0.03 && Math.abs(p.getX(i)) < 0.3;
  for (let i = 0; i < idx.length; i += 3) if (!(inZone(idx[i]) && inZone(idx[i + 1]) && inZone(idx[i + 2])) && !body(idx[i])) keep.push(idx[i], idx[i + 1], idx[i + 2]);
  const g = base.clone(); g.setIndex(keep); src.userData.olFace = g; return g;
}
export function addOutline(mesh, thick = 0.004, color, geo, push = 0) {
  const g = geo || outlineGeo(mesh.geometry), mat = outlineMat(thick, color, push);
  let o;
  if (mesh.isSkinnedMesh) { o = new THREE.SkinnedMesh(g, mat); o.bind(mesh.skeleton, mesh.bindMatrix); }
  else o = new THREE.Mesh(g, mat);
  o.position.copy(mesh.position); o.quaternion.copy(mesh.quaternion); o.scale.copy(mesh.scale);
  o.frustumCulled = mesh.frustumCulled; o.castShadow = o.receiveShadow = false; o.userData.outline = true;
  o.matrixAutoUpdate = mesh.matrixAutoUpdate; if (!o.matrixAutoUpdate) o.matrix.copy(mesh.matrix);
  if (mesh.parent) mesh.parent.add(o);
  return o;
}
export function outlineGroup(root, thick = 0.005, color) {
  const list = [];
  root.traverse(m => { if (m.isMesh && !m.userData.outline && !m.material.transparent && m.material.side !== THREE.DoubleSide && !m.userData.noOutline) list.push(m); });
  return list.map(m => addOutline(m, thick, color));
}

/* ============ 手绘五官 ============ */
// 画布坐标：单位 u = 头顶到眼线的距离；原点在两眼连线中点，x 向右，y 向下。画布覆盖 x∈[-1.1,1.1]，y∈[-0.8,1.4]
const FACE_PX = 512, FACE_SPAN = 2.2, FACE_TOP = 0.8;
const FACE = {
  nurse:   { eye: 'big', ex: 0.39, ey: 0.13, ew: 0.4, eh: 0.43, iris: '#40241a', iris2: '#7a4a2c', brow: { y: -0.27, len: 0.32, tilt: -0.05, w: 0.042, col: '#4a3122' }, mouth: 'smile', blush: 0.4, lash: '#2a1810' },
  senior:  { eye: 'big', ex: 0.36, ey: 0.06, ew: 0.3, eh: 0.27, iris: '#3a2a22', iris2: '#6a4a38', brow: { y: -0.33, len: 0.3, tilt: 0.02, w: 0.034, col: '#2e2320' }, mouth: 'calm', blush: 0.25, lash: '#221612' },
  bgf:     { eye: 'big', ex: 0.36, ey: 0.06, ew: 0.27, eh: 0.24, iris: '#3a2a22', iris2: '#6a4a38', brow: { y: -0.3, len: 0.28, tilt: 0.0, w: 0.03, col: '#4a3428' }, mouth: 'calm', blush: 0.3, lash: '#221612' },
  e1:      { eye: 'small', ex: 0.36, ey: 0.04, ew: 0.17, eh: 0.15, brow: { y: -0.2, len: 0.36, tilt: 0.34, w: 0.085, col: '#2a2220' }, mouth: 'frown', mustache: true, cheek: 0.2, wrinkle: true },
  m1:      { eye: 'slit', ex: 0.35, ey: 0.04, ew: 0.24, eh: 0.07, brow: { y: -0.2, len: 0.32, tilt: 0.22, w: 0.05, col: '#1c1a1c' }, mouth: 'smirk', mole: true },
  m2:      { eye: 'small', ex: 0.38, ey: 0.05, ew: 0.2, eh: 0.2, brow: { y: -0.3, len: 0.3, tilt: -0.2, w: 0.06, col: '#2a2220' }, mouth: 'o', cheek: 0.3, freckle: true },
  e2:      { eye: 'shades', ex: 0.36, ey: 0.04, ew: 0.34, eh: 0.24, brow: { y: -0.27, len: 0.32, tilt: 0.25, w: 0.06, col: '#3a2c20' }, mouth: 'smirk', stubble: 0.25 },
  e3:      { eye: 'small', ex: 0.35, ey: 0.04, ew: 0.15, eh: 0.13, brow: { y: -0.17, len: 0.4, tilt: 0.42, w: 0.11, col: '#1c1816' }, mouth: 'grit', stubble: 0.5, scar: true },
  patient: { eye: 'arc', ex: 0.36, ey: 0.05, ew: 0.22, eh: 0.1, brow: { y: -0.24, len: 0.34, tilt: -0.22, w: 0.07, col: '#f4f4f0' }, mouth: 'smile', wrinkle: true, cheek: 0.25 },
  bgm:     { eye: 'small', ex: 0.36, ey: 0.05, ew: 0.15, eh: 0.15, brow: { y: -0.24, len: 0.32, tilt: 0.05, w: 0.06, col: '#2a2220' }, mouth: 'calm' },
};
function ell(x, cx, cy, rx, ry, fill, rot = 0) { x.beginPath(); x.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2); x.fillStyle = fill; x.fill(); }
function stroke(x, pts, w, col, cap = 'round') {
  x.beginPath(); x.moveTo(pts[0], pts[1]);
  if (pts.length === 6) x.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]); else if (pts.length === 8) x.bezierCurveTo(pts[2], pts[3], pts[4], pts[5], pts[6], pts[7]); else for (let i = 2; i < pts.length; i += 2) x.lineTo(pts[i], pts[i + 1]);
  x.lineWidth = w; x.strokeStyle = col; x.lineCap = cap; x.lineJoin = 'round'; x.stroke();
}
function drawFace(x, st, expr) {
  x.save();
  x.translate(FACE_PX / 2, FACE_PX * FACE_TOP / FACE_SPAN); x.scale(FACE_PX / FACE_SPAN, FACE_PX / FACE_SPAN);
  const { ex, ey, ew, eh } = st, big = st.eye === 'big', ink = st.lash || '#2a1c18';
  // 腮红
  const blush = st.blush || st.cheek || 0;
  if (blush) for (const s of [-1, 1]) {
    const g = x.createRadialGradient(s * 0.5, 0.42, 0.01, s * 0.5, 0.42, 0.22);
    g.addColorStop(0, `rgba(240,120,120,${blush})`); g.addColorStop(1, 'rgba(240,120,120,0)'); x.fillStyle = g; x.fillRect(s * 0.5 - 0.25, 0.17, 0.5, 0.5);
  }
  if (st.stubble) { const g = x.createRadialGradient(0, 0.7, 0.1, 0, 0.62, 0.62); g.addColorStop(0, `rgba(70,70,80,${st.stubble})`); g.addColorStop(1, 'rgba(70,70,80,0)'); x.fillStyle = g; x.fillRect(-0.7, 0.3, 1.4, 0.8); }
  if (st.wrinkle) { for (const s of [-1, 1]) stroke(x, [s * 0.2, 0.36, s * 0.3, 0.5, s * 0.34, 0.66], 0.014, 'rgba(120,70,50,.55)'); for (const yy of [-0.5, -0.42]) stroke(x, [-0.26, yy, 0, yy - 0.025, 0.26, yy], 0.012, 'rgba(120,70,50,.4)'); }
  // —— 眼睛 ——
  const closed = expr === 'blink', hurt = expr === 'hurt', ko = expr === 'ko';
  for (const s of [-1, 1]) {
    const cx = s * ex, cy = ey;
    if (hurt) { const w = Math.max(ew, 0.2) * 0.55; stroke(x, [cx - s * w, cy - w * 0.75, cx + s * w * 0.6, cy, cx - s * w, cy + w * 0.75], 0.045, ink); continue; }      // > <
    if (ko) { const w = Math.max(ew, 0.2) * 0.5; stroke(x, [cx - w, cy - w, cx + w, cy + w], 0.05, ink); stroke(x, [cx - w, cy + w, cx + w, cy - w], 0.05, ink); continue; }   // × ×
    if (st.eye === 'shades') {
      x.fillStyle = '#1a1a22'; x.beginPath(); x.roundRect(cx - ew / 2, cy - eh / 2, ew, eh, 0.06); x.fill();
      stroke(x, [cx - ew * 0.3, cy - eh * 0.25, cx - ew * 0.05, cy - eh * 0.25], 0.03, 'rgba(255,255,255,.75)');
      if (s > 0) { stroke(x, [-ex + ew / 2, cy - eh * 0.2, ex - ew / 2, cy - eh * 0.2], 0.04, '#1a1a22'); }
      continue;
    }
    if (closed || st.eye === 'arc') { const w = ew * 0.55, up = st.eye === 'arc' && !closed ? -1 : 1; stroke(x, [cx - w, cy + 0.02, cx, cy + 0.02 + up * eh * (big ? 0.28 : 0.6), cx + w, cy + 0.02], big ? 0.04 : 0.035, ink); continue; }
    if (st.eye === 'slit') { stroke(x, [cx - ew / 2, cy - s * 0.03, cx, cy + 0.03, cx + ew / 2, cy + s * 0.03], 0.05, ink); ell(x, cx + s * 0.02, cy + 0.012, 0.03, 0.022, '#fff'); ell(x, cx + s * 0.02, cy + 0.012, 0.016, 0.02, '#111'); continue; }
    if (st.eye === 'small') {
      ell(x, cx, cy, ew / 2, eh / 2, '#fff'); x.lineWidth = 0.022; x.strokeStyle = ink; x.stroke();
      ell(x, cx + (expr === 'angry' ? -s * 0.02 : 0), cy + 0.01, ew * 0.3, eh * 0.36, '#1a1412');
      if (expr === 'angry' || st.brow.tilt > 0.2) { x.save(); x.fillStyle = st.lidCol || 'rgba(0,0,0,0)'; x.restore(); stroke(x, [cx - s * ew * 0.6, cy - eh * 0.62, cx + s * ew * 0.62, cy - eh * 0.18], 0.04, ink); }
      continue;
    }
    // big：大眼睛（设定图那种：深棕椭圆瞳 + 上眼线 + 高光）
    const fight = expr === 'fight';
    x.save();
    x.beginPath(); x.ellipse(cx, cy, ew / 2, eh / 2 * (fight ? 0.86 : 1), 0, 0, Math.PI * 2); x.clip();
    x.fillStyle = '#fffaf4'; x.fillRect(cx - ew, cy - eh, ew * 2, eh * 2);
    const g = x.createLinearGradient(0, cy - eh / 2, 0, cy + eh / 2); g.addColorStop(0, st.iris); g.addColorStop(0.55, st.iris); g.addColorStop(1, st.iris2);
    ell(x, cx, cy + eh * 0.03, ew * 0.39, eh * 0.47, g);
    ell(x, cx, cy + eh * 0.02, ew * 0.2, eh * 0.26, '#1c100a');
    x.fillStyle = 'rgba(40,20,10,.35)'; x.fillRect(cx - ew, cy - eh / 2, ew * 2, eh * 0.2);          // 上眼睑投在眼球上的影子
    ell(x, cx - ew * 0.15, cy - eh * 0.17, ew * 0.11, eh * 0.11, '#fff');
    ell(x, cx + ew * 0.16, cy + eh * 0.2, ew * 0.055, eh * 0.055, 'rgba(255,255,255,.85)');
    x.restore();
    const top = cy - eh / 2 * (fight ? 0.86 : 1);
    stroke(x, [cx - s * ew * 0.56, cy - eh * 0.08, cx - s * ew * 0.4, top - eh * 0.07, cx + s * ew * 0.25, top - eh * 0.1, cx + s * ew * 0.62, cy - eh * 0.2], 0.056, ink);   // 上眼线
    stroke(x, [cx + s * ew * 0.62, cy - eh * 0.2, cx + s * ew * 0.7, cy - eh * 0.3], 0.03, ink);                                                                                   // 眼尾
    stroke(x, [cx - s * ew * 0.3, cy + eh * 0.5, cx + s * ew * 0.05, cy + eh * 0.55, cx + s * ew * 0.42, cy + eh * 0.42], 0.014, 'rgba(90,50,30,.7)');                             // 下眼线
    stroke(x, [cx - s * ew * 0.4, top - eh * 0.2, cx + s * ew * 0.1, top - eh * 0.3, cx + s * ew * 0.55, top - eh * 0.14], 0.01, 'rgba(120,70,50,.55)');                           // 双眼皮
  }
  // —— 眉毛 ——
  const b = st.brow;
  if (b) for (const s of [-1, 1]) {
    let tilt = b.tilt + (expr === 'angry' || expr === 'fight' ? 0.16 : hurt || ko ? -0.22 : 0), y = b.y + (hurt ? 0.03 : 0), cx = s * (ex + 0.01);
    const x0 = cx - s * b.len / 2, x1 = cx + s * b.len / 2;        // x0 内侧（靠鼻梁），x1 外侧
    x.beginPath(); x.moveTo(x0, y + tilt * b.len / 2 + b.w * 0.5); x.quadraticCurveTo(cx, y - b.w * 1.2 - 0.02, x1, y - tilt * b.len / 2 + b.w * 0.1);
    x.quadraticCurveTo(cx, y - b.w * 0.2 - 0.02 + b.w * 0.5, x0, y + tilt * b.len / 2 - b.w * 0.5); x.closePath(); x.fillStyle = b.col; x.fill();
    x.lineWidth = 0.012; x.strokeStyle = b.col === '#f4f4f0' ? '#b8b4ac' : b.col; x.lineJoin = 'round'; x.stroke();
  }
  // —— 鼻子：一小笔 ——
  if (big) stroke(x, [0.015, 0.36, 0.035, 0.4, 0.0, 0.41], 0.016, 'rgba(190,110,80,.75)');
  else { stroke(x, [-0.02, 0.2, -0.07, 0.4, 0.04, 0.42], 0.022, 'rgba(140,80,55,.75)'); }
  // —— 嘴 ——
  const my = 0.66, lip = big ? '#a8483c' : '#6a3028';
  const mouth = hurt ? 'ouch' : ko ? 'ko' : expr === 'fight' ? 'firm' : expr === 'angry' && st.mouth !== 'grit' ? 'shout' : st.mouth;
  if (mouth === 'smile') { stroke(x, [-0.15, my - 0.02, 0, my + 0.07, 0.15, my - 0.02], 0.024, lip); for (const s of [-1, 1]) stroke(x, [s * 0.15, my - 0.035, s * 0.17, my - 0.02], 0.02, lip); }
  else if (mouth === 'calm') stroke(x, [-0.11, my, 0, my + 0.03, 0.11, my], 0.024, lip);
  else if (mouth === 'firm') stroke(x, [-0.09, my + 0.01, 0, my - 0.015, 0.09, my + 0.01], 0.026, lip);
  else if (mouth === 'frown') stroke(x, [-0.16, my + 0.05, 0, my - 0.05, 0.16, my + 0.05], 0.034, lip);
  else if (mouth === 'smirk') stroke(x, [-0.13, my + 0.02, 0.05, my + 0.04, 0.17, my - 0.05], 0.03, lip);
  else if (mouth === 'o') { ell(x, 0, my + 0.02, 0.05, 0.06, '#5a2420'); }
  else if (mouth === 'grit' || mouth === 'shout') {
    const w = mouth === 'grit' ? 0.2 : 0.14, h = mouth === 'grit' ? 0.075 : 0.1;
    x.beginPath(); x.roundRect(-w, my - h / 2, w * 2, h * 2, 0.04); x.fillStyle = mouth === 'grit' ? '#fff' : '#5a2420'; x.fill(); x.lineWidth = 0.024; x.strokeStyle = '#3a1c18'; x.stroke();
    if (mouth === 'grit') { for (let i = -2; i <= 2; i++) stroke(x, [i * w / 2.5, my - h / 2, i * w / 2.5, my + h * 1.5], 0.012, '#3a1c18'); stroke(x, [-w, my + h / 2, w, my + h / 2], 0.012, '#3a1c18'); }
    else { x.fillStyle = '#fff'; x.fillRect(-w * 0.7, my - h / 2 + 0.012, w * 1.4, 0.03); }
  }
  else if (mouth === 'ouch') { x.beginPath(); x.ellipse(0, my + 0.03, big ? 0.06 : 0.1, big ? 0.07 : 0.1, 0, 0, Math.PI * 2); x.fillStyle = '#5a2420'; x.fill(); x.lineWidth = 0.02; x.strokeStyle = '#3a1c18'; x.stroke(); }
  else if (mouth === 'ko') { stroke(x, [-0.16, my + 0.03, -0.08, my - 0.03, 0, my + 0.03, 0.08, my - 0.03, 0.16, my + 0.03], 0.028, lip); }
  if (st.mustache) { for (const s of [-1, 1]) { x.beginPath(); x.moveTo(0, 0.5); x.quadraticCurveTo(s * 0.14, 0.47, s * 0.26, 0.6); x.quadraticCurveTo(s * 0.12, 0.57, 0, 0.58); x.closePath(); x.fillStyle = '#2a2220'; x.fill(); } }
  if (st.mole) ell(x, 0.24, 0.6, 0.022, 0.022, '#2a1c18');
  if (st.freckle) for (const [fx, fy] of [[-0.5, 0.3], [-0.42, 0.36], [-0.56, 0.38], [0.5, 0.3], [0.42, 0.36], [0.56, 0.38]]) ell(x, fx, fy, 0.013, 0.013, 'rgba(150,80,50,.7)');
  if (st.scar) { stroke(x, [0.24, -0.3, 0.3, 0.28], 0.02, 'rgba(160,70,60,.85)'); for (const yy of [-0.18, -0.04, 0.1]) stroke(x, [0.22, yy, 0.33, yy + 0.02], 0.014, 'rgba(160,70,60,.85)'); }
  x.restore();
}
const FACE_TEX = new Map();
export function faceTex(kind, expr = 'normal') {
  const key = kind + '|' + expr; let t = FACE_TEX.get(key);
  if (!t) {
    const c = document.createElement('canvas'); c.width = c.height = FACE_PX;
    drawFace(c.getContext('2d'), FACE[kind] || FACE.bgm, expr);
    t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; FACE_TEX.set(key, t);
  }
  return t;
}

/* ============ 头部测量（绑定姿势）============ */
function measureHead(skinGeo, eyeGeo) {
  if (skinGeo.userData.head) return skinGeo.userData.head;
  eyeGeo.computeBoundingBox(); const eb = eyeGeo.boundingBox;
  const eyeY = (eb.min.y + eb.max.y) / 2, eyeZ = eb.max.z, eyeR = (eb.max.y - eb.min.y) / 2, eyeX = eb.max.x - eyeR;
  const p = skinGeo.attributes.position; let top = -9, rx = 0, z0 = 9, z1 = -9;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (y < eyeY + 0.02 || Math.abs(x) > 0.16) continue;
    top = Math.max(top, y); rx = Math.max(rx, Math.abs(x)); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  const u = top - eyeY, cy = eyeY + u * 0.3;
  const h = { eyeY, eyeZ, eyeX, top, u, rx, ry: top - cy, rz: (z1 - z0) / 2, c: new V3(0, cy, (z0 + z1) / 2), chinY: eyeY - u, z0, z1 };
  skinGeo.userData.head = h; return h;
}

/* ============ 皮肤材质：脸部法线球面化（卡通脸不要鼻影唇影）+ 五官投影 ============ */
function skinMat(color, head, faceU, push = 0) {
  const m = toon(color, { emissive: new THREE.Color(color).multiplyScalar(0.16) });
  const S = FACE_SPAN * head.u;
  const uHeadC = { value: head.c.clone() }, uFaceR = { value: new THREE.Vector4(-S / 2, head.eyeY - (FACE_SPAN - FACE_TOP) * head.u, 1 / S, head.chinY) };
  m.onBeforeCompile = sh => {
    sh.uniforms.uFace = faceU; sh.uniforms.uHeadC = uHeadC; sh.uniforms.uFaceR = uFaceR; sh.uniforms.uPush = { value: push };
    sh.vertexShader = 'varying vec3 vBind;\nuniform vec3 uHeadC; uniform vec4 uFaceR; uniform float uPush;\n' + sh.vertexShader
      .replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position.z += uPush / gl_Position.w;')   // 皮肤在深度上往后让几毫米：衣服底下的身体不会从领口/袖口戳出来
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        { float hw = smoothstep(uFaceR.w - 0.012, uFaceR.w + 0.03, position.y) * step(abs(position.x), 0.16);
          vec3 sn = normalize(position - uHeadC); sn = normalize(vec3(sn.x, sn.y * 0.3 + 0.28, sn.z + 0.45 * smoothstep(-0.2, 0.5, sn.z)));
          objectNormal = normalize(mix(objectNormal, sn, hw)); }`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position;');
    sh.fragmentShader = 'varying vec3 vBind;\nuniform sampler2D uFace; uniform vec3 uHeadC; uniform vec4 uFaceR;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        { vec2 fuv = (vBind.xy - uFaceR.xy) * uFaceR.z; vec4 fc = texture2D(uFace, clamp(fuv, 0.0, 1.0));
          float fm = step(uHeadC.z, vBind.z) * step(0.0, fuv.x) * step(fuv.x, 1.0) * step(0.0, fuv.y) * step(fuv.y, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, fc.rgb, fc.a * fm); }`);
  };
  m.customProgramCacheKey = () => 'toonskin';
  return m;
}

/* ============ 护士服：把门襟线、扣子、口袋画上去（正面投影）============ */
const TUNIC = { x0: -0.26, y0: 0.6, w: 0.52, h: 0.66 };
function tunicTex() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 650; const x = c.getContext('2d'), k = 512 / TUNIC.w;
  const X = v => (v - TUNIC.x0) * k, Y = v => (TUNIC.y0 + TUNIC.h - v) * k, line = 'rgba(184,110,128,.9)';
  const L = (pts, w = 2.6, col = line) => { x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(X(p[0]), Y(p[1])) : x.moveTo(X(p[0]), Y(p[1]))); x.lineWidth = w; x.strokeStyle = col; x.lineJoin = x.lineCap = 'round'; x.stroke(); };
  const btn = (bx, by) => { x.beginPath(); x.arc(X(bx), Y(by), 0.0115 * k, 0, 7); x.fillStyle = '#fffaf6'; x.fill(); x.lineWidth = 2.4; x.strokeStyle = '#8a5560'; x.stroke(); };
  L([[0.012, 1.215], [0.045, 1.17], [0.05, 1.0], [0.05, 0.62]]);                                        // 偏襟
  for (const s of [-1, 1]) L([[s * 0.085, 1.16], [s * 0.07, 1.05], [s * 0.062, 0.93]], 1.8, 'rgba(176,96,118,.55)');   // 公主线
  L([[0.075, 1.1], [0.135, 1.1], [0.135, 1.035], [0.075, 1.035], [0.075, 1.1]]); L([[0.075, 1.085], [0.135, 1.085]], 1.8);   // 胸袋
  for (const s of [-1, 1]) { const a = s * 0.07, b = s * 0.165; L([[a, 0.8], [b, 0.8], [b, 0.675], [a, 0.675], [a, 0.8]]); }   // 两个大贴袋
  L([[-0.25, 0.935], [0.25, 0.935]], 2.2); L([[-0.25, 0.878], [0.25, 0.878]], 2.2);                     // 腰带上下沿
  btn(0.047, 1.178); btn(-0.075, 0.906); btn(0.075, 0.906);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
let TUNIC_TEX = null;
function tunicMat(color) {
  const m = toon(color, { side: THREE.DoubleSide });
  const uT = { value: TUNIC_TEX || (TUNIC_TEX = tunicTex()) }, uR = { value: new THREE.Vector4(TUNIC.x0, TUNIC.y0, 1 / TUNIC.w, 1 / TUNIC.h) };
  m.onBeforeCompile = sh => {
    sh.uniforms.uTunic = uT; sh.uniforms.uTR = uR;
    sh.vertexShader = 'varying vec4 vBindT;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBindT = vec4(position, normal.z);');
    sh.fragmentShader = 'varying vec4 vBindT;\nuniform sampler2D uTunic; uniform vec4 uTR;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { vec2 tuv = (vBindT.xy - uTR.xy) * uTR.zw; vec4 tc = texture2D(uTunic, clamp(tuv, 0.0, 1.0));
        float tm = step(0.2, vBindT.w) * step(0.0, tuv.x) * step(tuv.x, 1.0) * step(0.0, tuv.y) * step(tuv.y, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, tc.rgb, tc.a * tm); }`);
  };
  m.customProgramCacheKey = () => 'toontunic';
  return m;
}

/* ============ 程序化发型 ============ */
// 分段线性：pts = [[角度, 值], ...]（角度 0–180，离正前方的方位角绝对值）
const pl = (pts, a) => { for (let i = 1; i < pts.length; i++) if (a <= pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], (a - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0])); return pts[pts.length - 1][1]; };
const HAIR = {
  // end/start：发片从头顶往下覆盖到的极角（度，0 = 头顶，90 = 颅中线，>90 往下巴方向）
  nurse:  { color: 0x4d3323, end: [[0, 50], [14, 61], [30, 73], [44, 88], [54, 112], [62, 142], [70, 148], [78, 114], [98, 108], [125, 126], [180, 130]], jag: 2, jagN: 24, bulge: 0.18, part: 0.8 },
  bob:    { color: 0x2e2320, end: [[0, 62], [30, 70], [50, 96], [66, 140], [90, 146], [180, 150]], jag: 3, jagN: 22, bulge: 0.09, part: 0.4 },
  perm:   { color: 0x5a3a2a, end: [[0, 52], [40, 70], [60, 118], [90, 124], [180, 128]], jag: 0, bulge: 0.2, curl: 0.05, part: 0 },
  crop:   { color: 0x1e1c1e, end: [[0, 50], [40, 62], [58, 92], [72, 100], [86, 86], [110, 100], [180, 112]], jag: 5, jagN: 30, bulge: 0.05, part: 0 },
  bowl:   { color: 0x1e1c1e, end: [[0, 74], [50, 80], [70, 92], [180, 98]], jag: 1.5, jagN: 40, bulge: 0.12, part: 0 },
  spiky:  { color: 0xe8c040, end: [[0, 46], [40, 60], [60, 90], [86, 84], [110, 100], [180, 110]], jag: 12, jagN: 18, bulge: 0.1, spike: 0.22, part: 0 },
  ring:   { color: 0x3a3432, start: [[0, 70], [50, 66], [70, 56], [180, 52]], end: [[0, 70], [50, 70], [62, 98], [84, 88], [110, 102], [180, 112]], jag: 3, jagN: 30, bulge: 0.05, part: 0 },
  bald:   null,
};
function hairTex(color, part) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
  const col = new THREE.Color(color), hex = k => '#' + col.clone().multiplyScalar(k).getHexString();
  x.fillStyle = hex(1); x.fillRect(0, 0, 256, 128);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 70; i++) {                                                  // 发丝：顺着发片方向的深浅笔触
    const u = rnd() * 256, w = 1 + rnd() * 3; x.fillStyle = rnd() < 0.5 ? `rgba(0,0,0,${0.05 + rnd() * 0.1})` : `rgba(255,220,180,${0.04 + rnd() * 0.07})`;
    const v0 = 30 + rnd() * 50; x.fillRect(u, v0, w, 40 + rnd() * 60);
  }
  // 一圈高光（天使环），锯齿状
  x.fillStyle = 'rgba(255,225,190,.2)';
  x.beginPath(); x.moveTo(0, 62);
  for (let u = 0; u <= 256; u += 8) x.lineTo(u, 58 + (u / 8 % 2 ? 5 : -4) + rnd() * 3);
  for (let u = 256; u >= 0; u -= 8) x.lineTo(u, 70 + (u / 8 % 2 ? -4 : 4) + rnd() * 3);
  x.closePath(); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}
function hairShell(h, st, color) {
  const NA = 96, NP = 16, pos = [], uv = [], idx = [], span = [];
  const lowK = 1.75;                                                             // 颅中线以下把椭球往下拉长，鬓角/后颈才够得着
  for (let ia = 0; ia <= NA; ia++) {
    const a = -Math.PI + Math.PI * 2 * ia / NA, ad = Math.abs(a) * 180 / Math.PI;
    const tri = st.jag ? Math.abs(((ia / NA * st.jagN) % 1) - 0.5) * 2 - 0.5 : 0;
    const ps = st.start ? rad(pl(st.start, ad)) : 0, pe0 = rad(pl(st.end, ad)), pe = pe0 - ps < 0.05 ? ps : pe0 + rad(tri * st.jag);
    span.push(pe - ps);
    for (let ip = 0; ip <= NP; ip++) {
      const v = ip / NP, p = lerp(ps, pe, v);
      let k = 1.045 + st.bulge * Math.sin(Math.PI * Math.pow(v, 0.75)) - 0.035 * Math.pow(v, 6);
      if (st.curl) k += st.curl * Math.sin(a * 9) * Math.sin(p * 7) * Math.min(1, v * 3);
      if (st.spike) k += st.spike * Math.max(0, tri + 0.2) * Math.sin(Math.PI * v) * (ad < 120 ? 1 : 0.4);
      if (st.part && ad < 60) k -= 0.03 * st.part * Math.exp(-ad * ad / 40) * (1 - v);   // 中分的发缝
      const sp = Math.sin(p), cp = Math.cos(p);
      pos.push(h.c.x + h.rx * k * sp * Math.sin(a), h.c.y + h.ry * k * cp * (cp < 0 ? lowK : 1), h.c.z + h.rz * k * sp * Math.cos(a) * (cp < 0 ? 1 - 0.1 * -cp : 1));
      uv.push(ia / NA * 3, 1 - v);
    }
  }
  for (let ia = 0; ia < NA; ia++) for (let ip = 0; ip < NP; ip++) {
    if (span[ia] < 0.02 && span[ia + 1] < 0.02) continue;                         // 秃顶：前额这段没有头发
    const a = ia * (NP + 1) + ip, b = a + NP + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals();
  // 接缝（a = ±180°）两列的法线取平均
  const n = g.attributes.normal;
  for (let ip = 0; ip <= NP; ip++) { const a = ip, b = NA * (NP + 1) + ip; const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l); }
  return new THREE.Mesh(g, toon(0xffffff, { map: hairTex(color, st.part), side: THREE.DoubleSide }));
}
function blob(r, sx, sy, sz, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.SphereGeometry(r, 16, 12); g.scale(sx, sy, sz);
  const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); return m;
}
function frustum(w0, w1, y0, y1, zf0, zb0, zf1, zb1, mat, arch = 1) {                        // 上下两个矩形之间的台体
  const g = new THREE.BoxGeometry(1, 1, 1, 4, 1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5, sx = p.getX(i) * 2, front = p.getZ(i) > 0;
    p.setXYZ(i, sx * lerp(w0, w1, t), lerp(y0, y1, t) + (t > 0.5 ? arch * 0.012 * (0.6 - sx * sx) : 0), front ? lerp(zf0, zf1, t) : lerp(zb0, zb1, t));
  }
  g.computeVertexNormals(); return new THREE.Mesh(g, mat);
}
function netTex() {                                                              // 发髻网兜：藏蓝底 + 菱形网纹
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#2c3862'; x.fillRect(0, 0, 128, 128); x.strokeStyle = 'rgba(150,170,230,.5)'; x.lineWidth = 2;
  for (let i = -128; i < 256; i += 16) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 128, 128); x.stroke(); x.beginPath(); x.moveTo(i + 128, 0); x.lineTo(i, 128); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2); return t;
}
function buildHair(h, kind, st, hairColor) {
  const out = [], style = HAIR[st.hair];
  const color = hairColor !== undefined ? hairColor : (st.hairColor !== undefined ? st.hairColor : style && style.color);
  if (style) out.push(hairShell(h, style, color));
  const C = h.c, u = h.u;
  if (st.hair === 'nurse') {
    // 低发髻（藏蓝网兜）+ 蝴蝶结 + 白色护士帽
    const br = h.rx * 0.64, by = C.y - u * 0.6, bz = C.z - h.rz * 1.0 - br * 0.45;
    out.push(blob(br, 1, 1.08, 0.95, toon(0xffffff, { map: netTex() }), 0, by, bz));
    const navy = toon(0x34437c), ky = by + br * 0.95, kz = bz - br * 0.3;
    for (const s of [-1, 1]) {
      out.push(blob(br * 0.6, 1, 0.62, 0.3, navy, s * br * 0.6, ky + br * 0.14, kz, -0.5, 0, s * 0.5));         // 蝴蝶结两瓣
      const tail = new THREE.Mesh(new THREE.BoxGeometry(br * 0.3, br * 0.95, br * 0.07), navy); tail.position.set(s * br * 0.3, ky - br * 0.45, kz - br * 0.28); tail.rotation.set(0.5, 0, s * 0.3); out.push(tail);
    }
    out.push(blob(br * 0.24, 1, 1, 0.8, navy, 0, ky + br * 0.06, kz));
  }
  if (st.cap) {
    const white = toon(0xfdfbf6);
    const y0 = C.y + h.ry * 0.92, y1 = C.y + h.ry * 1.95, yb = C.y + h.ry * 0.55;
    out.push(frustum(h.rx * 1.36, h.rx * 0.92, y0, y1, C.z + h.rz * 0.28, C.z - h.rz * 0.62, C.z + h.rz * 0.12, C.z - h.rz * 0.66, white, 1));
    out.push(frustum(h.rx * 0.9, h.rx * 1.36, yb, y0, C.z + h.rz * 0.4, C.z - h.rz * 0.5, C.z + h.rz * 0.28, C.z - h.rz * 0.62, white, 0));     // 两侧翻下来的帽翼
    for (const s of [-1, 1]) out.push(blob(h.rx * 0.035, 1, 1, 1, toon(0x6a5a58), s * h.rx * 0.82, lerp(y0, y1, 0.86), C.z + h.rz * 0.15));       // 帽子上的两颗别针
  }
  if (st.hair === 'bob') out.push(blob(h.rx * 0.4, 1, 1.9, 0.9, toon(color), 0, C.y - u * 0.95, C.z - h.rz * 1.0, 0.25));       // 师姐：低马尾
  return out;
}

/* ============ 人物风格表 ============ */
export const STYLE = {
  nurse:   { skin: 0xf7cda8, head: 1.14, headY: 0.97, headW: 0.94, wide: 0.87, hair: 'nurse', cap: true, cloth: { fabric: 0xeab2bf, trim: 0xfbf3f0, shoes: 0xfaf8f4, duck: 0xffcf33, beak: 0xf28c28, dark: 0x2a2424 }, limb: 0.94, ol: 0.0027 },
  senior:  { skin: 0xf6ceb0, head: 1.14, hair: 'bob', cap: true, limb: 0.95 },
  e1:      { skin: 0xe8b890, head: 1.22, hair: 'ring', wide: 1.22, limb: 1.0 },
  m1:      { skin: 0xdcb088, head: 1.1, hair: 'crop', wide: 0.92, limb: 0.9, long: 1.08 },
  m2:      { skin: 0xf0c8a0, head: 1.3, hair: 'bowl', wide: 1.08, limb: 0.95 },
  e2:      { skin: 0xe8be98, head: 1.14, hair: 'spiky', limb: 0.92 },
  e3:      { skin: 0xd8a078, head: 1.04, hair: 'bald', wide: 1.2, limb: 1.12 },
  patient: { skin: 0xf0cdb0, head: 1.2, hair: 'ring', hairColor: 0xf0f0ec, limb: 0.9 },
  bgf:     { skin: 0xf6d2b6, head: 1.18, hair: 'perm', limb: 0.94 },
  bgm:     { skin: 0xe6bc98, head: 1.15, hair: 'crop', limb: 0.95 },
};

/* ============ 把一个克隆出来的 glb 人物卡通化 ============ */
// model：SkeletonUtils.clone 出来的场景；bones：{ head, lArm, rArm, lUp, rUp ... }；o：{ cloth, hair, shadow }
export function toonifyChar(model, kind, bones, o = {}) {
  const st = STYLE[kind] || STYLE.bgm, mats = [], meshes = [], hidden = [];
  const sk = []; model.traverse(m => { if (m.isSkinnedMesh) sk.push(m); });
  const byName = re => sk.find(m => re.test(m.material.name || ''));
  const skinMesh = byName(/_skin$/), eyeMesh = byName(/_eye$/);
  if (!skinMesh) return toonifyBaked(sk, o);                                 // v6：自带贴图的模型，不画五官/发型/换色
  const head = measureHead(skinMesh.geometry, eyeMesh.geometry);
  const faceU = { value: faceTex(kind, 'normal') };
  const skin = skinMat(st.skin, head, faceU, kind === 'nurse' ? 0 : 2 * 0.12 * 0.009);
  for (const m of sk) {
    const src = m.material, n = src.name || '';
    let mat = null;
    if (/_(skin|eye)$/.test(n)) mat = skin;
    else if (/_(brow|lash|hair|bun|bow|cap|trim)$/.test(n)) mat = null;      // 写实毛发/旧帽子：隐藏，换程序化卡通件
    else if (n === 'cap_white') mat = null;
    else if (/_cl\d$/.test(n)) mat = toon(o.cloth !== undefined ? o.cloth : 0xffffff, { map: o.cloth !== undefined ? null : src.map });
    else if (n === 'nurse_fabric') mat = tunicMat(st.cloth.fabric);
    else if (kind === 'nurse') { const key = n.replace('nurse_', ''); mat = toon(st.cloth[key] !== undefined ? st.cloth[key] : 0xffffff); }
    else if (/_shoes$/.test(n)) mat = toon(0x4a4250);
    else mat = toonFrom(src);
    if (!mat) { m.visible = false; hidden.push(m); continue; }
    if (!mat.userData.base) { mat.userData.base = mat.color.clone(); mat.userData.em = mat.emissive.clone(); mats.push(mat); }
    m.material = mat; m.frustumCulled = false; m.castShadow = !!o.shadow; m.receiveShadow = false; meshes.push(m);
  }
  for (const m of hidden) m.parent.remove(m);
  // —— 发型 / 帽子：建在绑定姿势空间，挂到头骨上 ——
  const skel = skinMesh.skeleton, hi = skel.bones.indexOf(bones.head);
  const H = new THREE.Group(); H.matrixAutoUpdate = false; H.matrix.copy(skel.boneInverses[hi]); bones.head.add(H);
  const hairParts = buildHair(head, kind, st, o.hair);
  for (const p of hairParts) { H.add(p); p.castShadow = !!o.shadow; if (!p.material.userData.base) { p.material.userData.base = p.material.color.clone(); p.material.userData.em = p.material.emissive.clone(); mats.push(p.material); } }
  // —— 比例：头放大，四肢略细 ——
  const hw = st.head / Math.min(1, st.wide || 1) * (st.headW || 1);                              // 身体收窄的角色，头的宽度补回来
  bones.head.scale.set(hw, st.head * (st.headY || 1) * (st.long || 1), hw);
  const lk = st.limb || 1;
  if (lk !== 1) for (const b of [bones.lArm, bones.rArm, bones.lUp, bones.rUp]) if (b) b.scale.set(lk, 1, lk);
  // —— 描边 ——
  const ol = st.ol || 0.004;
  const outlines = [];
  for (const m of meshes) if (m.material !== skin || m === skinMesh) outlines.push(addOutline(m, ol, undefined, m === skinMesh ? outlineGeoNoFace(m.geometry, head, kind !== 'nurse') : null));
  for (const p of hairParts) { outlines.push(addOutline(p, ol / st.head)); meshes.push(p); }
  return { mats, meshes, outlines, faceU, head, style: st, kind, expr: 'normal', H };
}
// v6：模型自带脸、头发、帽子和衣服贴图 → 只换成卡通光照（保留贴图）+ 轻描边；不做手绘五官、程序化发型、换色、头身比调整
export const BAKED_TINT = 0xf1f5ff;                                     // v6.1：暖光下肤色偏橙 → 主角材质略往冷色收一点
function toonifyBaked(sk, o = {}) {
  const mats = [], meshes = [], outlines = [];
  for (const m of sk) {
    const src = m.material;
    if (src.map && src.map.generateMipmaps) { const x = src.map; x.generateMipmaps = false; x.minFilter = THREE.LinearFilter; x.anisotropy = 1; x.needsUpdate = true; }   // UV 岛很碎：mipmap 会把岛外的底色渗进接缝（脸上出现裂纹），关掉
    const mat = new THREE.MeshToonMaterial({ color: BAKED_TINT, map: src.map || null, gradientMap: GRAD_SOFT, side: THREE.DoubleSide });   // 减面后有零星翻面的三角形，双面画才不会露出描边壳
    mat.userData.base = mat.color.clone(); mat.userData.em = mat.emissive.clone(); mats.push(mat);
    m.material = mat; m.frustumCulled = false; m.castShadow = !!o.shadow; m.receiveShadow = false; meshes.push(m);
    outlines.push(addOutline(m, o.outline || 0.0034, 0x6a4034, null, 0.022));
  }
  return { mats, meshes, outlines, faceU: null, head: null, style: { wide: 1 }, kind: 'baked', expr: 'normal', H: null, baked: true };
}
export function setFace(c, expr) { if (!c.toon.faceU || c.toon.expr === expr) return; c.toon.expr = expr; c.toon.faceU.value = faceTex(c.toon.kind, expr); }

/* ============ v6：缝合扫描/生成模型的接缝裂纹 ============ */
// nurse_hy.glb 减面时 UV 接缝两侧的顶点各自漂移了 0.4–4 mm，脸和衣服上会出现发丝一样的裂缝（能看到模型里面）。
// 加载时在绑定姿势下做一次：① 把相距 < tolA 且不相邻的边界顶点并成一点（位置取平均、蒙皮权重统一，动起来也不会再裂开）；
// ② 剩下落单的边界顶点吸附到最近的边界边上（T 形接缝）。不改 glb 文件本身。
export function healSeams(geo, tolA = 0.003, tolB = 0.0065) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, idx = geo.index.array, n = pos.count;
  const wm = new Map(), wid = new Uint32Array(n), mem = [], P = [];
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), k = Math.round(x * 1e5) + ',' + Math.round(y * 1e5) + ',' + Math.round(z * 1e5);
    let id = wm.get(k); if (id === undefined) { id = mem.length; wm.set(k, id); mem.push([]); P.push(x, y, z); }
    wid[i] = id; mem[id].push(i);
  }
  const W = mem.length, nb = Array.from({ length: W }, () => new Set());
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = wid[idx[t + e]], c = wid[idx[t + (e + 1) % 3]]; if (a !== c) { nb[a].add(c); nb[c].add(a); } }
  const par = new Uint32Array(W), grp = []; for (let i = 0; i < W; i++) { par[i] = i; grp.push([i]); }
  const find = x => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; };
  const boundary = () => {                                                 // 按当前分组统计只被一个三角形用到的边
    const ec = new Map();
    for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = find(wid[idx[t + e]]), c = find(wid[idx[t + (e + 1) % 3]]); if (a === c) continue; const k = a < c ? a * W + c : c * W + a; ec.set(k, (ec.get(k) || 0) + 1); }
    const E = []; for (const [k, v] of ec) if (v === 1) E.push([Math.floor(k / W), k % W]); return E;
  };
  const d2 = (a, b) => { const x = P[a * 3] - P[b * 3], y = P[a * 3 + 1] - P[b * 3 + 1], z = P[a * 3 + 2] - P[b * 3 + 2]; return x * x + y * y + z * z; };
  const adjacent = (ga, gb) => { for (const a of ga) for (const b of gb) if (nb[a].has(b)) return true; return false; };
  const E0 = boundary(), isB = new Uint8Array(W); for (const [a, c] of E0) isB[a] = isB[c] = 1;
  // —— ① 近邻边界顶点两两合并（由近到远；合并后的组不能包含相邻顶点，免得把三角形压扁）——
  const cell = tolA, grid = new Map(), ck = (x, y, z) => Math.floor(x / cell) + '_' + Math.floor(y / cell) + '_' + Math.floor(z / cell);
  for (let i = 0; i < W; i++) if (isB[i]) { const k = ck(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(i); }
  const pairs = [], tA2 = tolA * tolA;
  for (let i = 0; i < W; i++) {
    if (!isB[i]) continue; const cx = Math.floor(P[i * 3] / cell), cy = Math.floor(P[i * 3 + 1] / cell), cz = Math.floor(P[i * 3 + 2] / cell);
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (let e = -1; e <= 1; e++) { const l = grid.get((cx + a) + '_' + (cy + c) + '_' + (cz + e)); if (!l) continue; for (const u of l) { if (u <= i || nb[i].has(u)) continue; const d = d2(i, u); if (d < tA2) pairs.push([d, i, u]); } }
  }
  pairs.sort((a, b) => a[0] - b[0]);
  let merged = 0;
  for (const [, a, b] of pairs) { const x = find(a), y = find(b); if (x === y) continue; const gx = grp[x], gy = grp[y]; if (gx.length + gy.length > 6 || adjacent(gx, gy)) continue; par[y] = x; grp[x] = gx.concat(gy); grp[y] = null; merged++; }
  const apply = r => {                                                     // 组内：位置/法线取平均，蒙皮跟第一个顶点
    const g = grp[r]; if (g.length < 2) return; let x = 0, y = 0, z = 0, nx = 0, ny = 0, nz = 0, cnt = 0; const first = mem[g[0]][0];
    for (const w of g) { x += P[w * 3]; y += P[w * 3 + 1]; z += P[w * 3 + 2]; for (const i of mem[w]) { nx += nor.getX(i); ny += nor.getY(i); nz += nor.getZ(i); cnt++; } }
    x /= g.length; y /= g.length; z /= g.length; const nl = Math.hypot(nx, ny, nz) || 1;
    for (const w of g) { P[w * 3] = x; P[w * 3 + 1] = y; P[w * 3 + 2] = z; for (const i of mem[w]) { pos.setXYZ(i, x, y, z); nor.setXYZ(i, nx / nl, ny / nl, nz / nl);
      if (si && i !== first) { si.setXYZW(i, si.getX(first), si.getY(first), si.getZ(first), si.getW(first)); sw.setXYZW(i, sw.getX(first), sw.getY(first), sw.getZ(first), sw.getW(first)); } } }
  };
  for (let i = 0; i < W; i++) if (par[i] === i) apply(i);
  // —— ② 落单的边界顶点吸到最近的边界边上 ——
  const E1 = boundary(), c2 = 0.02, eg = new Map(), k2 = (x, y, z) => Math.floor(x / c2) + '_' + Math.floor(y / c2) + '_' + Math.floor(z / c2), still = new Set();
  for (const [a, c] of E1) { still.add(a); still.add(c); const k = k2((P[a * 3] + P[c * 3]) / 2, (P[a * 3 + 1] + P[c * 3 + 1]) / 2, (P[a * 3 + 2] + P[c * 3 + 2]) / 2); let l = eg.get(k); if (!l) eg.set(k, l = []); l.push([a, c]); }
  let snapped = 0; const tB2 = tolB * tolB;
  for (const v of still) {
    const g = grp[v], vx = P[v * 3], vy = P[v * 3 + 1], vz = P[v * 3 + 2], cx = Math.floor(vx / c2), cy = Math.floor(vy / c2), cz = Math.floor(vz / c2);
    let best = tB2, bx = 0, by = 0, bz = 0, be = -1;
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (let e = -1; e <= 1; e++) { const l = eg.get((cx + a) + '_' + (cy + c) + '_' + (cz + e)); if (!l) continue;
      for (const [p, q] of l) {
        if (p === v || q === v || adjacent(g, grp[p]) || adjacent(g, grp[q])) continue;
        const ex = P[q * 3] - P[p * 3], ey = P[q * 3 + 1] - P[p * 3 + 1], ez = P[q * 3 + 2] - P[p * 3 + 2], L = ex * ex + ey * ey + ez * ez; if (L < 1e-12) continue;
        const t = Math.max(0, Math.min(1, ((vx - P[p * 3]) * ex + (vy - P[p * 3 + 1]) * ey + (vz - P[p * 3 + 2]) * ez) / L));
        const x = P[p * 3] + ex * t, y = P[p * 3 + 1] + ey * t, z = P[p * 3 + 2] + ez * t, d = (x - vx) ** 2 + (y - vy) ** 2 + (z - vz) ** 2;
        if (d < best) { best = d; bx = x; by = y; bz = z; be = t < 0.5 ? p : q; }
      } }
    if (be < 0) continue;
    const src = mem[grp[be][0]][0]; snapped++;
    for (const w of g) { P[w * 3] = bx; P[w * 3 + 1] = by; P[w * 3 + 2] = bz; for (const i of mem[w]) { pos.setXYZ(i, bx, by, bz);
      if (si) { si.setXYZW(i, si.getX(src), si.getY(src), si.getZ(src), si.getW(src)); sw.setXYZW(i, sw.getX(src), sw.getY(src), sw.getZ(src), sw.getW(src)); } } }
  }
  pos.needsUpdate = nor.needsUpdate = true; if (si) si.needsUpdate = sw.needsUpdate = true;
  delete geo.userData.ol;
  return { verts: W, boundaryBefore: E0.length, merged, boundaryMid: E1.length, snapped, boundaryAfter: boundary().length };
}
