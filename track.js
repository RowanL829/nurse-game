// 统计埋点（GoatCounter：免费、不放 cookie、国内也能访问）。GC_CODE 为空时什么都不做。
export const GC_CODE = 'rowanl829';
const T0 = Date.now(); let sent = new Set(), endSent = false;
function hit(path, title) {
  if (!GC_CODE) return;
  const u = `https://${GC_CODE}.goatcounter.com/count?p=${encodeURIComponent(path)}&t=${encodeURIComponent(title || path)}&e=true&r=${encodeURIComponent(document.referrer)}&s=${screen.width},${screen.height}&rnd=${Math.random().toString(36).slice(2)}`;
  try { navigator.sendBeacon ? navigator.sendBeacon(u) : fetch(u, { mode: 'no-cors', keepalive: true }); } catch (e) {}
}
export function track(name, once = true) { if (once && sent.has(name)) return; sent.add(name); hit(name); }
const bucket = s => s < 30 ? '0-30s' : s < 120 ? '30s-2m' : s < 300 ? '2-5m' : s < 600 ? '5-10m' : s < 1200 ? '10-20m' : '20m+';
function stay() { if (endSent) return; endSent = true; hit('stay/' + bucket((Date.now() - T0) / 1000), '停留时长'); }
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') stay(); });
addEventListener('pagehide', stay);
if (GC_CODE) { hit(location.pathname, document.title); }   // 页面访问
