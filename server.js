// Manevia early access server: static site + JSON API + per-pass X previews.
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname, normalize, sep } from 'node:path';
import { CFG } from './src/config.js';
import { launchNetwork } from './src/network.js';
import { fetchFirstQuote } from './src/first.js';
import { firstMetadata, checkMetadata } from './src/metadata.js';
import { Contract, JsonRpcProvider, keccak256 } from 'ethers';
import { claimStore, claimsService } from './src/claims.js';
import { makeStore, Conflict } from './src/db.js';
import { lookupFollowers } from './src/x.js';
import { TASKS, TASK_IDS, PER, USD_PER_UNIT, CAP, taskUrl, bonus, allocation, taskTotal, usd } from './src/rewards.js';
import { passImage, escAttr } from './src/og.js';

const here = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(here, 'public');
const launch = launchNetwork(process.env, CFG.production);
const db = await makeStore();
if (launch.factory && CFG.production && !db.pool) throw Error('Set DATABASE_URL for claim records before launch.');
const records = await claimStore(db.pool,join(here,'manevia-claims.sqlite'));
const provider = launch.factory
  ? new JsonRpcProvider(launch.rpc, undefined, { batchMaxCount: 1 })
  : null;
const abi = provider && JSON.parse(await readFile(join(PUBLIC, 'contracts.json'), 'utf8'));
const claims = provider && claimsService(provider, launch.factory, abi, records, launch);

async function readFirstSale() {
  const registry = new Contract(launch.factory, abi.factory, provider);
  const drop = new Contract(launch.first, abi.first, provider);
  const [network, code, address, treasury] = await Promise.all([
    provider.getNetwork(), provider.getCode(launch.factory),
    registry.firstDrop(), drop.TREASURY(),
  ]);
  if (network.chainId !== BigInt(launch.chainId) ||
      ![abi.runtimeHash, abi.legacyRuntimeHash].includes(keccak256(code)) ||
      address !== launch.first || treasury.toLowerCase() !== launch.treasury.toLowerCase())
    throw Error('First Collection verification failed');
  const [creator, price, supply, minted, live] = await Promise.all([
    drop.creator(), drop.price(), drop.supply(), drop.minted(), drop.live(),
  ]);
  return {
    factory: launch.factory, id: address, creator, live,
    price: String(price), supply: String(supply), minted: String(minted),
  };
}

let firstSale;
const COOKIE = 'mnv_s';
const HANDLE_RE = /^[A-Za-z0-9_]{1,15}$/;
const WALLET_RE = /^0x[a-fA-F0-9]{40}$/;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!CFG.tweetId) console.warn('[config] TWEET_ID is empty: repost, quote and reply links will not work');
if (!CFG.siteUrl) console.warn('[config] SITE_URL is empty: X previews need an absolute URL');
if (CFG.followerMode === 'mock') console.warn('[config] FOLLOWER_MODE=mock: follower counts are made up. Use x_api or off before launch');
if (CFG.followerMode === 'x_api' && !CFG.xBearer) console.warn('[config] FOLLOWER_MODE=x_api needs X_BEARER_TOKEN');

/* ---------- helpers ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };
const SECURITY = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-frame-options': 'DENY' };

function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...SECURITY, ...headers });
  res.end(body);
}
const json = (res, status, obj, headers = {}) => send(res, status, JSON.stringify(obj), { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers });
const fail = (res, status, error) => json(res, status, { error });

function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
const setCookie = (token, maxAge = 60 * 60 * 24 * 180) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${CFG.production ? '; Secure' : ''}`;

function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '';
}

async function body(req) {
  let data = '';
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 10_000) throw Object.assign(new Error('too large'), { status: 413 });
  }
  try { return data ? JSON.parse(data) : {}; } catch { throw Object.assign(new Error('bad json'), { status: 400 }); }
}

// Simple fixed-window limiter per IP and bucket
const hits = new Map();
function limited(ip, bucket, max, windowMs = 60_000) {
  const key = bucket + ':' + ip, now = Date.now();
  let h = hits.get(key);
  if (!h || now > h.reset) { h = { n: 0, reset: now + windowMs }; hits.set(key, h); }
  return ++h.n > max;
}
setInterval(() => { const now = Date.now(); for (const [k, h] of hits) if (now > h.reset) hits.delete(k); }, 60_000).unref();

function view(p) {
  if (!p) return null;
  const tasks = {};
  for (const id of TASK_IDS) tasks[id] = { opened: !!p.tasks?.[id]?.opened, done: !!p.tasks?.[id]?.done };
  const earned = p.pass_no ? p.allocation : allocation(p);
  return {
    handle: p.handle,
    followers: p.followers,
    bonus: bonus(p.followers),
    tasks,
    taskTotal: taskTotal(p.tasks),
    earned,
    potential: Math.min(CAP, taskTotal(Object.fromEntries(TASK_IDS.map((id) => [id, { done: true }]))) + bonus(p.followers)),
    completed: !!p.pass_no,
    passNo: p.pass_no || null,
    wallet: p.wallet || null,
    shareUrl: p.pass_no ? `${CFG.siteUrl}/p/${p.pass_no}` : null,
  };
}

async function me(req) {
  const t = cookies(req)[COOKIE];
  return t && /^[a-f0-9]{48}$/.test(t) ? db.byToken(t) : null;
}

/* ---------- static ---------- */
let indexHtml = '';
async function loadIndex() {
  const raw = await readFile(join(PUBLIC, 'index.html'), 'utf8');
  indexHtml = raw.replaceAll('{{SITE_URL}}', CFG.siteUrl).replaceAll('{{X_HANDLE}}', CFG.xHandle);
}
await loadIndex();

async function serveStatic(req, res, path) {
  const metadata = firstMetadata(path, launch.metadata);
  if (metadata) return json(res,200,metadata,{'access-control-allow-origin':'*'});
  if (path === '/early-access' || path === '/index.html') return send(res, 200, indexHtml, { 'content-type': TYPES['.html'], 'cache-control': 'no-cache' });
  if (path === '/') path = '/launch.html';
  if (path === '/network.json') return json(res,200,launch);
  if (path === '/ethers.js') {
    const lib = 'ethers/dist/ethers.min.js';
    return send(res,200,await readFile(join(here,'node_modules',lib)),{'content-type':TYPES['.js']});
  }
  const file = normalize(join(PUBLIC, decodeURIComponent(path)));
  if (!file.startsWith(PUBLIC + sep)) return send(res, 404, 'Not found');
  try {
    const s = await stat(file);
    if (!s.isFile()) throw new Error();
    const buf = await readFile(file);
    return send(res, 200, buf, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
  } catch {
    return send(res, 404, 'Not found', { 'content-type': 'text/plain' });
  }
}

/* ---------- share page + preview image ---------- */
const ogCache = new Map();
async function passPng(no) {
  if (ogCache.has(no)) return ogCache.get(no);
  const p = await db.byPass(no);
  if (!p) return null;
  const png = await passImage(p);
  if (png) {
    ogCache.set(no, png);
    if (ogCache.size > 500) ogCache.delete(ogCache.keys().next().value);
  }
  return png;
}

function sharePage(p) {
  const no = String(p.pass_no).padStart(4, '0');
  const title = `Manevia early access pass #${no}`;
  const desc = `@${p.handle} secured ${p.allocation.toLocaleString('en-US')} $MANV. Claim your pass: up to $100 in $MANV.`;
  const img = `${CFG.siteUrl}/og/pass/${p.pass_no}.png`;
  const url = `${CFG.siteUrl}/p/${p.pass_no}`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escAttr(title)}</title>
<meta name="description" content="${escAttr(desc)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Manevia">
<meta property="og:url" content="${escAttr(url)}">
<meta property="og:title" content="${escAttr(title)}"><meta property="og:description" content="${escAttr(desc)}">
<meta property="og:image" content="${escAttr(img)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:site" content="@${escAttr(CFG.xHandle)}">
<meta name="twitter:title" content="${escAttr(title)}"><meta name="twitter:description" content="${escAttr(desc)}"><meta name="twitter:image" content="${escAttr(img)}">
<meta http-equiv="refresh" content="0; url=/early-access#claim">
<style>body{background:#050505;color:#f3f3f1;font:16px system-ui;display:grid;place-items:center;min-height:100vh;margin:0}a{color:#fff}</style>
</head><body><a href="/early-access#claim">Continue to Manevia early access</a></body></html>`;
}

/* ---------- API ---------- */
let rateRequest, rateExpires = 0;
async function api(req, res, path) {
  const ip = clientIp(req);
  const method = req.method;
  if (method === 'GET' && path === '/api/first-sale') {
    if (!launch.first) return fail(res, 404, 'First Collection unavailable');
    if (!firstSale) {
      firstSale = readFirstSale().finally(() => {
        setTimeout(() => { firstSale = null; }, 3000);
      });
    }
    try {
      return json(res, 200, await firstSale);
    } catch {
      return fail(res, 503, 'Could not verify First Collection');
    }
  }
  if (method === 'GET' && path === '/api/eth-usd') {
    if (Date.now() >= rateExpires) {
      rateExpires = Date.now() + 15000;
      rateRequest = fetchFirstQuote().catch(() => null);
    }
    const trade = await rateRequest;
    if (!trade || Date.now() - Date.parse(trade.time) > 60000)
      return fail(res,503,'USD price unavailable');
    return json(res,200,{price:trade.price,time:trade.time});
  }
  if (method === 'GET' && path === '/api/first-quote') {
    if (limited(ip, 'quote', 10)) return fail(res,429,'Try again in a minute.');
    try { await checkMetadata(launch.metadata); }
    catch { return fail(res,503,'Publish and verify the collection metadata and artwork at manevia.xyz before creating First Collection.'); }
    try { return json(res,200,await fetchFirstQuote()); }
    catch { return fail(res,503,'Fresh ETH/USD quote unavailable. Try again.'); }
  }

  if (method === 'GET' && path === '/api/config') {
    return json(res, 200, {
      xHandle: CFG.xHandle, tweetId: CFG.tweetId, siteUrl: CFG.siteUrl, verifySeconds: CFG.verifySeconds,
      per: PER, usdPerUnit: USD_PER_UNIT, cap: CAP,
      tasks: TASKS.map((t) => ({ id: t.id, title: t.title(), desc: t.desc, reward: t.reward, url: taskUrl(t.id) })),
      passes: await db.count(),
    });
  }
  if (method === 'GET' && path === '/api/me') return json(res, 200, { participant: view(await me(req)) });
  if (method === 'GET' && path === '/api/stats') return json(res, 200, { passes: await db.count() });

  if (method === 'GET' && path === '/api/admin/export.csv') {
    const key = new URL(req.url, 'http://x').searchParams.get('key');
    if (!CFG.adminKey || key !== CFG.adminKey) return fail(res, 401, 'Unauthorized');
    const rows = await db.all();
    const cell = (v) => { const s = v == null ? '' : String(v instanceof Date ? v.toISOString() : v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const head = ['pass_no', 'handle', 'followers', 'follower_bonus', 'task_total', 'allocation', 'usd', 'wallet', 'tasks_done', 'created_at', 'completed_at'];
    const lines = rows.map((p) => [p.pass_no, p.handle, p.followers, bonus(p.followers), taskTotal(p.tasks), p.allocation ?? '', p.allocation ? usd(p.allocation) : '', p.wallet, TASK_IDS.filter((id) => p.tasks?.[id]?.done).join(' '), p.created_at, p.completed_at].map(cell).join(','));
    return send(res, 200, [head.join(','), ...lines].join('\n'), { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="manevia-early-access.csv"', 'cache-control': 'no-store' });
  }

  if (method !== 'POST') return fail(res, 404, 'Not found');
  if (limited(ip, 'post', 60)) return fail(res, 429, 'Too many requests. Wait a minute and try again.');
  const b = await body(req);
  if (path.startsWith('/api/claims/')) {
    if(!claims)return fail(res,503,'Claim service awaits factory deployment.');
    try {return json(res,200,await claims(path.slice('/api/claims/'.length),b));}
    catch(e){
      const safe=/^(MANV|Invalid wallet|Invalid collection|Request already|Invalid transaction|Wrong network|Factory mismatch|Unregistered collection|No pending|No remaining|A successful payment|Wait for two|Token, sender|Payment already)/;
      return fail(res,400,safe.test(e.message)?e.message:'Could not verify the request. Refresh and try again.');
    }
  }

  if (path === '/api/session') {
    if (limited(ip, 'session', 12)) return fail(res, 429, 'Too many attempts. Wait a minute and try again.');
    const handle = String(b.handle || '').trim().replace(/^@/, '');
    if (!HANDLE_RE.test(handle)) return fail(res, 400, 'Use 1 to 15 letters, numbers or underscores.');
    const lc = handle.toLowerCase();
    const current = await me(req);
    if (current && current.handle_lc === lc) return json(res, 200, { participant: view(current) });
    const existing = await db.byHandle(lc);
    if (existing) {
      if (existing.pass_no) return fail(res, 409, 'This X account already has a pass.');
      return json(res, 200, { participant: view(existing) }, { 'set-cookie': setCookie(existing.token) });
    }
    const x = await lookupFollowers(handle);
    if (!x.ok) return fail(res, x.reason === 'not_found' ? 404 : 503, x.reason === 'not_found' ? 'We could not find that X account.' : 'X is busy right now. Try again in a minute.');
    const token = randomBytes(24).toString('hex');
    const p = await db.create({ handle: x.handle, handle_lc: lc, followers: x.followers, token, ip });
    return json(res, 200, { participant: view(p) }, { 'set-cookie': setCookie(p.token) });
  }

  const p = await me(req);
  if (path === '/api/logout') {
    if (p?.pass_no) return fail(res, 400, 'Your pass is already secured.');
    return json(res, 200, { participant: null }, { 'set-cookie': setCookie('', 0) });
  }
  if (!p) return fail(res, 401, 'Connect your X username first.');

  const tm = path.match(/^\/api\/tasks\/([a-z]+)\/(open|verify)$/);
  if (tm) {
    const [, id, action] = tm;
    const idx = TASK_IDS.indexOf(id);
    if (idx < 0) return fail(res, 404, 'Unknown task.');
    if (p.pass_no) return json(res, 200, { participant: view(p) });
    if (idx > 0 && !p.tasks?.[TASK_IDS[idx - 1]]?.done) return fail(res, 400, 'Finish the task above first.');
    const tasks = { ...(p.tasks || {}) };
    if (action === 'open') {
      tasks[id] = { ...(tasks[id] || {}), opened: tasks[id]?.opened || new Date().toISOString() };
      return json(res, 200, { participant: view(await db.saveTasks(p.id, tasks)) });
    }
    if (!tasks[id]?.opened) return fail(res, 400, 'Open the task on X first.');
    if (tasks[id]?.done) return json(res, 200, { participant: view(p) });
    await sleep(CFG.verifySeconds * 1000); // simulated check
    const fresh = await db.byToken(p.token);
    const t2 = { ...(fresh.tasks || {}) };
    t2[id] = { ...(t2[id] || {}), done: new Date().toISOString() };
    return json(res, 200, { participant: view(await db.saveTasks(p.id, t2)) });
  }

  if (path === '/api/wallet') {
    if (p.pass_no) return json(res, 200, { participant: view(p) });
    if (!TASK_IDS.every((id) => p.tasks?.[id]?.done)) return fail(res, 400, 'Finish all tasks first.');
    const wallet = String(b.address || '').trim();
    if (!WALLET_RE.test(wallet)) return fail(res, 400, 'Enter a valid EVM address: 0x followed by 40 hex characters.');
    try {
      const done = await db.complete(p.id, wallet.toLowerCase(), allocation(p));
      return json(res, 200, { participant: view(done) });
    } catch (e) {
      if (e instanceof Conflict) return fail(res, 409, 'This wallet already holds a pass. Use another address.');
      throw e;
    }
  }
  return fail(res, 404, 'Not found');
}

/* ---------- router ---------- */
const server = http.createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  try {
    if (path === '/health') {
      try { await records.check(); }
      catch { return fail(res,503,'Claim storage unavailable'); }
      return send(res, 200, 'ok', { 'content-type': 'text/plain' });
    }
    if (path.startsWith('/api/')) return await api(req, res, path);
    let m = path.match(/^\/p\/(\d{1,7})\/?$/);
    if (m) {
      const p = await db.byPass(Number(m[1]));
      if (!p) return send(res, 302, '', { location: '/' });
      return send(res, 200, sharePage(p), { 'content-type': TYPES['.html'], 'cache-control': 'public, max-age=300' });
    }
    m = path.match(/^\/og\/pass\/(\d{1,7})\.png$/);
    if (m) {
      const png = await passPng(Number(m[1]));
      if (!png) return serveStatic(req, res, '/og.png');
      return send(res, 200, png, { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    return await serveStatic(req, res, path);
  } catch (e) {
    if (e.status) return fail(res, e.status, e.status === 413 ? 'Request too large.' : 'Bad request.');
    console.error(e);
    return fail(res, 500, 'Something went wrong. Try again.');
  }
});

server.listen(CFG.port, process.env.BIND_HOST, () => console.log(`[manevia] listening on :${CFG.port} (${db.kind} store, followers: ${CFG.followerMode})`));
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => server.close(() => process.exit(0)));
