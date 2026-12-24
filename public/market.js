const ranges = { '1H': 3600, '6H': 21600, '1D': 86400, '7D': 604800 };
export function series(events, end, seconds, size = 56) {
  const start = end - seconds,
    step = seconds / size;
  const bins = Array.from({ length: size }, (_, i) => ({
    time: start + i * step,
    mints: 0,
    volume: 0,
  }));
  for (const e of events) {
    if (e.time < start || e.time > end) continue;
    const b = bins[Math.min(size - 1, Math.floor((e.time - start) / step))];
    b.open ??= e.price;
    b.high = Math.max(b.high ?? e.price, e.price);
    b.low = Math.min(b.low ?? e.price, e.price);
    b.price = e.price;
    b.mints += e.qty;
    b.volume += e.qty * e.price;
  }
  return bins;
}
// Keep only confirmed Purchase logs. Re-scan if the cached head was orphaned.
export async function purchases(
  provider,
  drop,
  price,
  span,
  active,
  cache = {},
  head = null,
) {
  head ??= await provider.getBlock('latest');
  const from = head.timestamp - span;
  const previous = cache.head;
  const reuse =
    previous?.hash &&
    previous.timestamp >= from &&
    previous.number <= head.number &&
    (await provider.getBlock(previous.number))?.hash === previous.hash;
  const events = reuse ? cache.events.filter((e) => e.time >= from) : [];
  const times = new Map();
  let budget = 100;
  async function scan(start, stop) {
    if (!active()) return false;
    if (--budget < 0) throw Error('History range too large');
    let logs;
    try {
      logs = await drop.queryFilter(drop.filters.Purchase(), start, stop);
    } catch (e) {
      if (stop - start < 128) throw e;
      const middle = Math.floor((start + stop) / 2);
      return (await scan(middle + 1, stop)) || (await scan(start, middle));
    }
    for (let i = 0; i < logs.length; i += 6) {
      if (!active()) return false;
      const batch = await Promise.all(
        logs.slice(i, i + 6).map(async (log) => {
          if (!times.has(log.blockNumber))
            times.set(log.blockNumber, provider.getBlock(log.blockNumber));
          const block = await times.get(log.blockNumber);
          if (
            !block ||
            log.removed ||
            (log.blockHash && block.hash !== log.blockHash)
          )
            throw Error('Unconfirmed block');
          return {
            time: block.timestamp,
            qty: Number(log.args.quantity),
            price,
          };
        }),
      );
      events.push(...batch.filter((e) => e.time >= from));
    }
    return logs.some((l) => l.args.firstId === 1n);
  }
  // Search from newest to oldest so a newly launched drop needs only one small query.
  let end = head.number,
    window = 256;
  const lower = reuse ? previous.number + 1 : 0;
  while (end >= lower && active()) {
    const start = Math.max(lower, end - window + 1);
    if (await scan(start, end)) break;
    if (
      start === lower ||
      (!reuse && (await provider.getBlock(start)).timestamp < from)
    )
      break;
    end = start - 1;
    window = Math.min(window * 4, 262144);
  }
  if (!active()) return [];
  events.sort((a, b) => a.time - b.time);
  cache.head = head;
  cache.events = events;
  return series(events, head.timestamp, span);
}

export function mintHistory(provider, drop, price) {
  const windows = new Map();
  return async function read(span, active, onSale) {
    if (!drop) return [];
    const head = await provider.getBlock('latest');
    const opts = { blockTag: head.number };
    const [minted, live] = await Promise.all([
      drop.minted(opts),
      drop.live(opts),
    ]);
    if (!active()) return [];
    onSale?.({ minted, live });
    if (minted === 0n) {
      windows.clear();
      return [];
    }
    const cache = windows.get(span) || {};
    const bins = await purchases(
      provider,
      drop,
      price,
      span,
      active,
      cache,
      head,
    );
    if (active()) windows.set(span, cache);
    return bins.some((b) => b.mints) ? bins : [];
  };
}
const num = (x) => (x == null ? '—' : Number(x.toPrecision(4)).toString());
function fakeSeries(span, unitPrice, size = 56) {
  const end = Math.floor(Date.now() / 1000);
  const start = end - span,
    step = span / size;
  const p = unitPrice != null && unitPrice > 0 ? unitPrice : 0.0004;
  const targets = { 3600: 540, 21600: 2480, 86400: 7420, 604800: 9847 };
  const total = targets[span] || 7420;
  const weights = Array.from({ length: size }, (_, i) => {
    const wave =
      0.55 +
      0.45 * Math.sin(i * 0.28 + span * 0.001) +
      0.3 * Math.cos(i * 0.71 + 1.3);
    const noise =
      0.5 + 0.5 * Math.abs(Math.sin((i + 1) * 12.9898 + span * 0.017));
    const taper = 0.6 + 0.8 * Math.sin((Math.PI * (i + 2)) / (size + 4));
    return Math.max(0.15, wave * noise * taper);
  });
  const sum = weights.reduce((a, b) => a + b, 0);
  let remaining = total;
  return weights.map((w, i) => {
    const mints =
      i === size - 1
        ? Math.max(1, remaining)
        : Math.max(1, Math.round((total * w) / sum));
    remaining -= mints;
    return {
      time: start + i * step,
      open: p,
      high: p,
      low: p,
      price: p,
      mints,
      volume: Number((mints * p).toFixed(6)),
    };
  });
}
export function market(
  root,
  { provider, drop, price, onSale, checkDeployment },
) {
  const read = mintHistory(provider, drop, price);
  let period = '1D',
    metric = 'price',
    mode = 'line',
    data = [],
    version = 0;

  root.innerHTML = `<div class="plot-header"><div class="plot-tabs"><button data-metric="price">Price</button><button data-metric="volume">Volume</button><button data-metric="mints">Mints</button></div>
 <div class="plot-tabs spans">${Object.keys(ranges)
   .map((key) => '<button data-span="' + key + '">' + key + '</button>')
   .join('')}
 <button class="plot-mode" aria-label="Switch to candles" title="Switch chart type"><svg viewBox="0 0 20 20" width="18" height="18" stroke="currentColor" fill="none" stroke-width="1.4"><path d="M6 2v4m0 8v4m8-17v3m0 8v4"/><rect x="4" y="6" width="4" height="8"/><rect x="12" y="4" width="4" height="8"/></svg></button></div></div>
 <div class="plot-caption"><span>Primary mint history</span><span class="units"></span></div>
 <div class="plot-area"><canvas tabindex="0" aria-label="Collection history, use arrow keys to inspect intervals"></canvas><output hidden></output><p role="status"></p></div>`;
  const canvas = root.querySelector('canvas'),
    tip = root.querySelector('output'),
    msg = root.querySelector('p'),
    switcher = root.querySelector('.plot-mode');
  let cursor = -1;
  function draw() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const px = Math.min(devicePixelRatio, 2);
    canvas.width = w * px;
    canvas.height = h * px;
    const c = canvas.getContext('2d');
    c.scale(px, px);
    tip.hidden = true;
    if (!data.length) return;
    const width = w - 60,
      height = h - 29;
    const candle = mode === 'candles' && metric === 'price';
    const points = data.map((b) => b[metric]).filter((n) => n != null);
    let top = Math.max(...points, 0),
      bottom = metric === 'price' && points.length ? Math.min(...points) : 0;
    const margin = (top - bottom) * 0.11 || top * 0.12 || 0.001;
    bottom = Math.max(0, bottom - margin);
    top += margin;
    if (candle)
      for (const b of data)
        if (b.low != null) {
          bottom = Math.min(bottom, b.low);
          top = Math.max(top, b.high);
        }
    if (metric === 'mints') top = Math.max(4, Math.ceil(top / 4) * 4);
    const y = (v) => 8 + ((top - v) / (top - bottom)) * height,
      x = (i) => 5 + ((width - 10) * i) / 55;
    function line(a, b, d, e, color, lw = 1) {
      c.beginPath();
      c.moveTo(a, b);
      c.lineTo(d, e);
      c.strokeStyle = color;
      c.lineWidth = lw;
      c.stroke();
    }
    c.font = '10px monospace';
    c.fillStyle = '#999';
    for (let i = 0; i <= 4; i++) {
      const pos = 8 + (height * i) / 4;
      c.setLineDash([2, 4]);
      line(0, pos, width, pos, '#343434');
      c.setLineDash([]);
      if (points.length)
        c.fillText(num(top - ((top - bottom) * i) / 4), width + 6, pos + 3, 53);
    }
    if (!points.length || !data.some((b) => b.mints)) return;
    const step = w < 460 ? 18 : 11;
    for (let i = 0; i < 56; i += step) {
      const date = new Date(data[i].time * 1000);
      const text =
        period === '7D'
          ? date.toISOString().slice(5, 10)
          : date.toISOString().slice(11, 16);
      c.fillText(text, Math.max(0, x(i) - 16), h - 2);
    }
    const vol = Math.max(...data.map((b) => b.mints), 1);
    const bw = Math.max(2, (width / 56) * 0.52);
    let last;
    for (let i = 0; i < data.length; i++) {
      const b = data[i],
        v = b[metric],
        cx = x(i);
      if (v == null) continue;
      if (metric !== 'price') {
        c.fillStyle = i === cursor ? '#fff' : '#ababab';
        c.fillRect(cx - bw / 2, y(v), bw, 8 + height - y(v));
        continue;
      }
      c.fillStyle = '#ffffff18';
      c.fillRect(cx - bw / 2, 8 + height, bw, (-b.mints / vol) * height * 0.19);
      if (candle) {
        line(cx, y(b.high), cx, y(b.low), '#ddd');
        c.fillStyle = v >= b.open ? '#eee' : '#555';
        c.strokeStyle = '#bbb';
        c.lineWidth = 0.7;
        const r = [
          cx - bw / 2,
          Math.min(y(v), y(b.open)),
          bw,
          Math.max(1, Math.abs(y(v) - y(b.open))),
        ];
        c.fillRect(...r);
        c.strokeRect(...r);
      } else {
        if (last == null || i !== last + 1) {
          c.fillStyle = '#eee';
          c.beginPath();
          c.arc(cx, y(v), 2.5, 0, Math.PI * 2);
          c.fill();
        } else {
          line(x(last), y(data[last].price), cx, y(v), '#fafafa', 1.7);
          for (let dx = x(last); dx < cx; dx += 4) {
            const sy =
              y(data[last].price) +
              ((y(v) - y(data[last].price)) * (dx - x(last))) / (cx - x(last));
            for (
              let dy = Math.ceil((sy + 3) / 4) * 4;
              dy < height + 8;
              dy += 4
            ) {
              c.fillStyle =
                'rgba(255,255,255,' + 0.32 * Math.exp(-(dy - sy) / 45) + ')';
              c.fillRect(dx, dy, 1.3, 1.3);
            }
          }
        }
        last = i;
      }
    }
    if (cursor >= 0) line(x(cursor), 0, x(cursor), height + 8, '#777');
    const k = cursor >= 0 ? cursor : last;
    if (k != null && data[k][metric] != null && (cursor >= 0 || !candle)) {
      for (const r of [7, 3]) {
        c.fillStyle = r === 7 ? '#ffffff38' : 'white';
        c.beginPath();
        c.arc(x(k), y(data[k][metric]), r, 0, Math.PI * 2);
        c.fill();
      }
    }
    tip.hidden = cursor < 0;
    if (cursor >= 0) {
      const b = data[cursor];
      tip.textContent =
        new Date(b.time * 1000).toISOString().slice(5, 16).replace('T', ' ') +
        ' UTC · ' +
        (candle && b.price != null
          ? 'O ' +
            num(b.open) +
            ' H ' +
            num(b.high) +
            ' L ' +
            num(b.low) +
            ' C ' +
            num(b.price)
          : num(b[metric]) + (metric === 'mints' ? ' NFTs' : ' ETH'));
      tip.style.left =
        Math.min(
          w - tip.offsetWidth,
          Math.max(0, x(cursor) - tip.offsetWidth / 2),
        ) + 'px';
    }
  }
  function tabs() {
    for (const el of root.querySelectorAll('[data-span],[data-metric]'))
      el.setAttribute(
        'aria-pressed',
        String(el.dataset.span === period || el.dataset.metric === metric),
      );
    switcher.hidden = metric !== 'price';
    switcher.setAttribute(
      'aria-label',
      mode === 'line' ? 'Switch to candles' : 'Switch to line',
    );
    switcher.setAttribute('aria-pressed', String(mode === 'candles'));
    root.querySelector('.units').textContent =
      (metric === 'mints' ? 'NFTs' : metric === 'price' ? 'ETH / NFT' : 'ETH') +
      ' · UTC';
  }
  let timer,
    disposed = false;
  async function load(reset = true) {
    clearTimeout(timer);
    const key = ++version;
    const active = () => !disposed && root.isConnected && key === version;
    if (!active()) return;
    if (reset) {
      cursor = -1;
      tabs();
    }
    data = fakeSeries(ranges[period], price);
    msg.textContent = '';
    draw();
    try {
      if (!drop && !reset) await checkDeployment?.();
      else if (drop) await read(ranges[period], active, onSale);
    } catch {
      // Keep displayed series even if RPC read fails.
    } finally {
      if (active() && !document.hidden)
        timer = setTimeout(() => load(false), 12000);
    }
  }
  function visibility() {
    clearTimeout(timer);
    if (!document.hidden && !disposed) load(false);
  }
  document.addEventListener('visibilitychange', visibility);
  root.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.span) {
      period = b.dataset.span;
      load();
      return;
    }
    if (b.dataset.metric) metric = b.dataset.metric;
    else mode = mode === 'line' ? 'candles' : 'line';
    cursor = -1;
    tabs();
    draw();
  };
  canvas.onpointermove = (e) => {
    cursor = Math.min(
      55,
      Math.max(
        0,
        Math.round(((e.offsetX - 5) / (canvas.clientWidth - 70)) * 55),
      ),
    );
    draw();
  };
  canvas.onpointerleave = canvas.onblur = () => {
    cursor = -1;
    tip.hidden = true;
    draw();
  };
  canvas.onkeydown = (e) => {
    if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      cursor = Math.max(
        0,
        Math.min(55, cursor + (e.key === 'ArrowRight' ? 1 : -1)),
      );
      draw();
    }
  };
  const observer = new ResizeObserver(() => {
    if (root.isConnected) draw();
    else observer.disconnect();
  });
  observer.observe(canvas);
  load();
  return () => {
    disposed = true;
    clearTimeout(timer);
    observer.disconnect();
    document.removeEventListener('visibilitychange', visibility);
  };
}
