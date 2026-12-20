// Per-pass X preview image (1200x630 PNG). Text is drawn as glyph outlines
// (Inter Display, SIL Open Font License) so it renders the same on any server.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const GLYPHS = JSON.parse(readFileSync(join(here, 'glyphs.json'), 'utf8'));
const img = (f) => 'data:image/png;base64,' + readFileSync(join(here, '..', 'public', f)).toString('base64');
const M_PNG = img('m.png');
const WORD_PNG = img('word.png');
const W = 1200, H = 630;

let sharp = null;
try { sharp = (await import('sharp')).default; } catch { console.warn('[og] sharp not installed: pass previews fall back to og.png'); }

const escAttr = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function measure(str, size, w = 'r') {
  const f = GLYPHS[w]; let u = 0;
  for (const ch of str) u += (f.g[ch] || f.g['?'])[0];
  return (u * size) / f.upm;
}
// anchor: 'start' | 'end' | 'middle'
function text(str, x, y, size, w = 'r', fill = '#fff', anchor = 'start') {
  const f = GLYPHS[w], s = size / f.upm, width = measure(str, size, w);
  const x0 = anchor === 'end' ? x - width : anchor === 'middle' ? x - width / 2 : x;
  let u = 0, out = '';
  for (const ch of str) {
    const g = f.g[ch] || f.g['?'];
    if (g[1]) out += `<path transform="translate(${u} 0)" d="${g[1]}"/>`;
    u += g[0];
  }
  return { svg: `<g fill="${fill}" transform="translate(${x0.toFixed(1)} ${y}) scale(${s.toFixed(5)})">${out}</g>`, width };
}

function rng(seed) { let s = (seed * 16807) % 2147483647 || 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

function backdrop(seed) {
  const R = rng(seed + 11);
  let s = `<rect width="${W}" height="${H}" fill="#050505"/>
  <defs>
    <radialGradient id="sp" cx="35%" cy="30%" r="70%"><stop offset="0" stop-color="#7a7a7a" stop-opacity=".28"/><stop offset="1" stop-color="#282828" stop-opacity=".1"/></radialGradient>
    <linearGradient id="cg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1d1d1d"/><stop offset=".55" stop-color="#070707"/><stop offset="1" stop-color="#141414"/></linearGradient>
    <radialGradient id="gl" cx="25%" cy="15%" r="60%"><stop offset="0" stop-color="#fff" stop-opacity=".14"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <pattern id="dp" width="11" height="11" patternUnits="userSpaceOnUse"><circle cx="5.5" cy="5.5" r="1.2" fill="#fff" fill-opacity=".08"/></pattern>
    <clipPath id="cc"><rect x="240" y="48" width="720" height="456" rx="26"/></clipPath>
  </defs>
  <circle cx="1130" cy="40" r="210" fill="url(#sp)"/><circle cx="60" cy="610" r="140" fill="url(#sp)"/><circle cx="760" cy="640" r="60" fill="url(#sp)"/>`;
  let g = '';
  for (let x = 0.5; x < W; x += 60) g += `M${x} 0V${H}`;
  for (let y = 0.5; y < H; y += 60) g += `M0 ${y}H${W}`;
  s += `<path d="${g}" stroke="#fff" stroke-opacity=".045" stroke-width="1" fill="none"/>`;
  // dotted waves
  let d = '';
  const wave = (ox, oy, len, amp, rows, dir, t) => {
    for (let v = 0; v < rows; v++) for (let u = 0; u < 110; u++) {
      const k = u / 109, x = ox + k * len, y = oy + Math.sin(k * 5 + t + v * 0.22) * amp * (1 - Math.abs(k - 0.5)) + v * 5 * dir + Math.sin(k * 2.3 + t * 0.5) * amp * 0.4;
      const r = 0.6 + 0.6 * Math.sin(k * 3.14);
      d += `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(2 * r).toFixed(2)} 0a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-2 * r).toFixed(2)} 0`;
    }
  };
  wave(-40, 90, 560, 34, 9, 1, seed % 7); wave(640, 560, 620, 40, 9, -1, 2 + (seed % 5));
  s += `<path d="${d}" fill="#fff" fill-opacity=".2"/>`;
  // network
  const N = Array.from({ length: 30 }, () => ({ x: R() * W, y: R() * H }));
  let l = '';
  for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) {
    const dd = Math.hypot(N[i].x - N[j].x, N[i].y - N[j].y);
    if (dd < 190) l += `<line x1="${N[i].x.toFixed(1)}" y1="${N[i].y.toFixed(1)}" x2="${N[j].x.toFixed(1)}" y2="${N[j].y.toFixed(1)}" stroke="#fff" stroke-opacity="${(0.16 * (1 - dd / 190)).toFixed(3)}" stroke-width=".8"/>`;
  }
  s += l + N.map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="1.8" fill="#fff" fill-opacity=".5"/>`).join('');
  return s;
}

export async function passImage(p) {
  const amt = p.allocation.toLocaleString('en-US');
  const usd = p.allocation >= 4727 ? '$100' : '$' + (p.allocation * 11 / 520).toFixed(2);
  const no = String(p.pass_no).padStart(4, '0');
  const wallet = p.wallet ? `${p.wallet.slice(0, 6)}…${p.wallet.slice(-4)}` : '';
  const a = text(amt, 280, 300, 92, 'b');
  const parts = [
    backdrop(p.pass_no),
    `<g clip-path="url(#cc)"><rect x="240" y="48" width="720" height="456" fill="url(#cg)"/><rect x="240" y="48" width="720" height="456" fill="url(#dp)"/>
      <image href="${M_PNG}" x="640" y="110" width="400" height="338" opacity=".1"/>
      <rect x="240" y="48" width="720" height="456" fill="url(#gl)"/></g>
     <rect x="240.75" y="48.75" width="718.5" height="454.5" rx="25.5" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="1.5"/>
     <image href="${M_PNG}" x="276" y="80" width="33" height="28"/><image href="${WORD_PNG}" x="318" y="87" width="84" height="14"/>`,
    text(`Early access · #${no}`, 926, 102, 20, 'r', '#a8a8a4', 'end').svg,
    text('Allocation', 280, 196, 19, 'r', '#8e8e8a').svg,
    a.svg,
    text('$MANV', 280 + a.width + 16, 300, 40, 'm', '#bdbdb9').svg,
    text(`≈ ${usd}`, 280, 350, 28, 'r', '#cfcfcb').svg,
    text('Holder', 280, 418, 17, 'r', '#8e8e8a').svg,
    text(`@${p.handle}`, 280, 448, 24, 'b').svg,
    wallet ? text(wallet, 280, 476, 19, 'r', '#a3a3a0').svg : '',
  ];
  const c1 = `@${p.handle}`, c2 = ' secured a Manevia early access pass. Claim yours.';
  const w1 = measure(c1, 22, 'b'), w2 = measure(c2, 22, 'r'), cx = (W - w1 - w2) / 2;
  parts.push(text(c1, cx, 586, 22, 'b').svg, text(c2, cx + w1, 586, 22, 'r', '#9a9a96').svg);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`;
  if (!sharp) return null;
  return sharp(Buffer.from(svg)).png({ compressionLevel: 8 }).toBuffer();
}
export { escAttr };
