// The mark uses the same dot coordinates as the early-access site.
const logo = fetch('/dots.json')
  .then((r) => r.json())
  .then((data) => data.m);
class ManeviaField extends HTMLElement {
  connectedCallback() {
    this.setAttribute('aria-hidden', 'true');
    this.canvas = document.createElement('canvas');
    this.replaceChildren(this.canvas);
    this.resize = new ResizeObserver(() => this.draw());
    this.resize.observe(this);
  }
  disconnectedCallback() {
    this.resize.disconnect();
  }
  async draw() {
    const mark = await logo;
    const w = this.clientWidth,
      h = this.clientHeight;
    if (!w || !h) return;
    const scale = Math.min(devicePixelRatio, 2);
    const ctx = this.canvas.getContext('2d');
    this.canvas.width = Math.round(w * scale);
    this.canvas.height = Math.round(h * scale);
    ctx.scale(scale, scale);
    const centered = this.hasAttribute('square') || w < 731;
    const x0 = centered ? w / 2 : w * 0.726,
      y0 = h * 0.49;
    const width = Math.min(h * 0.74, w * (centered ? 0.57 : 0.32));
    const k = width / mark.w;
    let seed = 115;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    function dot(x, y, r, a) {
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fff';
    const glow = ctx.createRadialGradient(x0, y0, 0, x0, y0, h * 0.77);
    glow.addColorStop(0, '#ffffff1b');
    glow.addColorStop(1, '#ffffff00');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fff';
    const points = [];
    const start = centered ? 0 : w * 0.38;
    for (let i = 0; i < ((w - start) * h) / 4300; i++) {
      const x = start + rand() * (w - start),
        y = rand() * h;
      if (Math.abs(x - x0) < width * 0.55 && Math.abs(y - y0) < width * 0.45)
        continue;
      points.push([x, y]);
      dot(x, y, rand() * 2.4 + 0.6, 0.32);
    }
    ctx.strokeStyle = '#ccc';
    ctx.lineWidth = 0.75;
    for (const [x, y] of points)
      for (const [u, v] of points) {
        const dist = Math.hypot(x - u, y - v);
        if (x >= u || dist > 132) continue;
        ctx.globalAlpha = (1 - dist / 132) * 0.36;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(u, v);
        ctx.stroke();
      }
    // Vary the spacing and depth across each ribbon, leaving the letter clear.
    const spacing = h < 340 ? 4.2 : 5.5;
    for (const side of [-1, 1])
      for (let row = 0; row < 22; row++) {
        const t = row / 21;
        for (let x = 0; x < w; x += spacing) {
          const u = (x - x0) / h;
          const edge = Math.exp(-u * u * 3.8);
          const y =
            y0 +
            side *
              h *
              (0.15 +
                0.25 * edge +
                0.12 * Math.sin(5 * u + side + 2 * t) +
                0.16 * (t - 0.5) +
                0.045 * Math.sin(11 * u - t * 3));
          const fade = centered
            ? 1
            : Math.min(1, Math.max(0, (x / w - 0.28) * 4));
          const behind =
            Math.abs(x - x0) < width * 0.53 && Math.abs(y - y0) < width * 0.46;
          if (fade)
            dot(
              x,
              y,
              ((0.56 + 0.75 * t) * spacing) / 5.5,
              fade * (behind ? 0.07 : 0.14 + 0.38 * t),
            );
        }
      }
    ctx.globalAlpha = 1;
    ctx.translate(x0 - width / 2, y0 - (k * mark.h) / 2);
    ctx.scale(k, k);
    ctx.beginPath();
    for (const [x, y, r] of mark.p) {
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
    ctx.fill();
  }
}
customElements.define('manevia-field', ManeviaField);
