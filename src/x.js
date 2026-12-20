import { CFG } from './config.js';

const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

// Returns { ok, followers, handle } or { ok:false, reason }
export async function lookupFollowers(handle) {
  if (CFG.followerMode === 'off') return { ok: true, followers: 0, handle };
  if (CFG.followerMode === 'mock') return { ok: true, followers: hash(handle.toLowerCase()) % 9600 + 140, handle };
  try {
    const r = await fetch(`https://api.x.com/2/users/by/username/${encodeURIComponent(handle)}?user.fields=public_metrics`, {
      headers: { authorization: `Bearer ${CFG.xBearer}` },
      signal: AbortSignal.timeout(6000),
    });
    if (r.status === 429) return { ok: false, reason: 'busy' };
    const j = await r.json().catch(() => ({}));
    if (!j.data) return { ok: false, reason: r.ok || r.status === 404 || r.status === 400 ? 'not_found' : 'busy' };
    return { ok: true, followers: j.data.public_metrics?.followers_count ?? 0, handle: j.data.username || handle };
  } catch {
    return { ok: false, reason: 'busy' };
  }
}
