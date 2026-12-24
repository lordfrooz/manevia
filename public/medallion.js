// Draw a reeded metal edge and stamp the existing Manevia dot matrix into the face.
const tau = Math.PI * 2;
let cached;
function render(mark) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1440;
  const c = canvas.getContext('2d');
  c.translate(720, 720);
  c.scale(1.34, 1.34);
  c.rotate(-0.28);
  c.scale(0.886, 1);
  c.translate(-22, 0);
  const arc = (r, x = 0, y = 0) => {
    c.beginPath();
    c.arc(x, y, r, 0, tau);
  };
  const disc = (r, fill, x = 0) => {
    c.fillStyle = fill;
    arc(r, x);
    c.fill();
  };
  const line = (r, width, stroke) => {
    c.lineWidth = width;
    c.strokeStyle = stroke;
    arc(r);
    c.stroke();
  };
  function metal(rotation) {
    const g = c.createConicGradient(rotation, 0, 0);
    [
      82, 253, 145, 62, 33, 85, 228, 255, 99, 41, 113, 214, 246, 125, 49, 23,
      81, 200, 246, 141, 62, 29, 49, 82,
    ].forEach((v, i) =>
      g.addColorStop(i / 23, 'rgb(' + v + ',' + v + ',' + v + ')'),
    );
    return g;
  }
  const silver = metal(-1.38),
    shade = metal(0.32);
  disc(494, silver, 47);
  for (let i = 0; i < 300; i++) {
    const a = -Math.PI / 2 + (Math.PI * i) / 299,
      y = Math.sin(a) * 493,
      x = Math.cos(a) * 493;
    const light = Math.floor(
      100 + 65 * Math.cos(a * 7) + 42 * Math.cos(a * 13),
    );
    c.fillStyle = 'rgb(' + light + ',' + light + ',' + light + ')';
    c.fillRect(x, y, 46, 5);
    c.fillStyle = '#090909';
    c.fillRect(x, y, 46, 2);
    c.fillStyle = '#ffffff9e';
    c.fillRect(x, y + 2, 46, 0.9);
  }
  disc(495, '#111');
  disc(493, silver);
  line(491, 2, '#f8f8f8');
  line(484, 4, shade);
  line(476, 6, '#181818');
  line(471, 4, silver);
  const face = c.createLinearGradient(-315, -395, 290, 344);
  ['#111', '#484848', '#191919', '#080808', '#272727', '#111'].forEach((v, i) =>
    face.addColorStop(i / 5, v),
  );
  disc(468, face);
  for (let i = 0; i < 228; i++) {
    c.rotate(tau / 228);
    c.fillStyle = i % 6 ? '#ffffff85' : '#fff';
    c.fillRect(-1, 450, 2, i % 6 ? 8 : 13);
  }
  line(442, 2, silver);
  line(379, 3, shade);
  line(373, 5, '#000');
  line(368, 2, silver);
  function engrave(str, a, span, dir) {
    c.font = 'bold 36px Georgia';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    [...str].forEach((ch, i) => {
      c.save();
      c.rotate(a + dir * span * (i / (str.length - 1) - 0.5));
      c.translate(0, -409);
      if (dir < 0) c.rotate(Math.PI);
      c.fillStyle = 'black';
      c.fillText(ch, 1, 2);
      c.fillStyle = '#eaeaea';
      c.fillText(ch, 0, 0);
      c.restore();
    });
  }
  engrave('MANEVIA', 0, 1.03, 1);
  engrave('FIRST COLLECTION', Math.PI, 1.78, -1);
  for (const sign of [-1, 1]) {
    for (let i = -13; i <= 13; i++) {
      const a = i * 0.042;
      discPoint(
        sign * Math.cos(a) * 409,
        Math.sin(a) * 409,
        i === 0 ? 9 : i % 4 ? 2 : 4,
        silver,
      );
    }
  }
  function discPoint(x, y, r, fill) {
    arc(r, x, y);
    c.fillStyle = fill;
    c.fill();
  }
  let seed = 21;
  for (let i = 0; i < 26000; i++) {
    seed = (seed * 16807) % 2147483647;
    const angle = (seed / 2147483647) * tau;
    seed = (seed * 16807) % 2147483647;
    const r = Math.sqrt(seed / 2147483647) * 464;
    c.fillStyle = i % 2 ? '#ffffff20' : '#00000060';
    c.fillRect(Math.cos(angle) * r, Math.sin(angle) * r, 1, 1);
  }
  for (let i = 0; i < 6; i++) line(351 - i * 4, 1, '#ffffff18');
  c.rotate(0.09);
  const k = 493 / mark.w;
  for (const [x, y, r] of mark.p) {
    const u = (x - mark.w / 2) * k,
      v = (y - mark.h / 2) * k;
    discPoint(u + 1, v + 2, r * k * 1.24, '#050505');
    discPoint(u, v, r * k * 1.08, '#eee');
    discPoint(u - r * 0.17, v - r * 0.19, r * k * 0.57, '#fff');
  }
  return canvas;
}
class ManeviaCoin extends HTMLElement {
  async connectedCallback() {
    const wave = document.createElement('canvas');
    wave.className = 'wave-print';
    wave.width = 1600;
    wave.height = 880;
    this.before(wave);
    const pen = wave.getContext('2d');
    pen.fillStyle = '#fff';
    for (let j = 0; j < 48; j++) {
      const t = j / 48;
      for (let i = 0; i < 205; i++) {
        const x = i * 8;
        const y =
          410 +
          142 * Math.sin(i * 0.044 + t * 2.1) +
          75 * Math.cos(i * 0.065 - t * 3) +
          265 * (t - 0.5);
        pen.globalAlpha =
          0.07 + 0.36 * (1 - t) * (0.55 + 0.45 * Math.cos(i * 0.047));
        pen.beginPath();
        pen.arc(x, y, 1.7 - t * 0.8, 0, tau);
        pen.fill();
      }
    }
    cached ??= fetch('/dots.json')
      .then((r) => r.json())
      .then((data) => render(data.m));
    try {
      const source = await cached,
        canvas = document.createElement('canvas');
      canvas.width = canvas.height = source.width;
      canvas.getContext('2d').drawImage(source, 0, 0);
      this.replaceChildren(canvas);
    } catch {
      this.innerHTML = '<img src="/m.png" alt="Manevia">';
    }
  }
}
customElements.define('manevia-coin', ManeviaCoin);
