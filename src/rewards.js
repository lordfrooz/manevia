import { CFG } from './config.js';

// 520 $MANV = $11
export const PER = 520;
export const USD_PER_UNIT = 11;
export const RATE = USD_PER_UNIT / PER;
export const CAP = Math.floor(100 / RATE); // 4,727 $MANV, about $100

export const TASKS = [
  { id: 'follow', title: () => `Follow @${CFG.xHandle}`, desc: 'Follow the official account', reward: 520 },
  { id: 'repost', title: () => 'Repost the announcement', desc: 'Share the pinned post', reward: 260 },
  { id: 'qrt', title: () => 'Quote the post', desc: 'Text is ready, just post it', reward: 520 },
  { id: 'reply', title: () => 'Reply to the post', desc: 'Leave a comment under it', reward: 260 },
  { id: 'notif', title: () => 'Turn on notifications', desc: 'Tap the bell on our profile', reward: 260 },
];
export const TASK_IDS = TASKS.map((t) => t.id);

// Prefilled text for the quote task
export const QRT_TEXT = () =>
  `NFTs that are also tokens. @${CFG.xHandle} is building MNV-20 and early access is live.\n\nClaim up to $100 in $MANV 👇`;

export function taskUrl(id) {
  const h = encodeURIComponent(CFG.xHandle);
  const tw = encodeURIComponent(CFG.tweetId);
  const post = `https://x.com/${CFG.xHandle}/status/${CFG.tweetId}`;
  switch (id) {
    case 'follow': return `https://x.com/intent/follow?screen_name=${h}`;
    case 'repost': return `https://x.com/intent/retweet?tweet_id=${tw}`;
    case 'qrt': return `https://x.com/intent/tweet?text=${encodeURIComponent(QRT_TEXT())}&url=${encodeURIComponent(post)}`;
    case 'reply': return `https://x.com/intent/tweet?in_reply_to=${tw}`;
    case 'notif': return `https://x.com/${h}`;
    default: return `https://x.com/${h}`;
  }
}

export const bonus = (followers) => Math.floor((followers || 0) / 1000) * PER;
export const taskTotal = (tasks) => TASKS.reduce((a, t) => a + (tasks?.[t.id]?.done ? t.reward : 0), 0);
export const allocation = (p) => Math.min(CAP, taskTotal(p.tasks) + bonus(p.followers));
export const usd = (m) => (m >= CAP ? 100 : Math.round(m * RATE * 100) / 100);
