import { parseUnits } from 'ethers';

export function firstQuote({ price, time }, now = Date.now()) {
  const at = Date.parse(time);
  if (
    !Number.isFinite(at) ||
    at > now + 5000 ||
    now - at > 60000 ||
    typeof price !== 'string' ||
    !/^\d{1,10}(\.\d{1,8})?$/.test(price)
  )
    throw Error('Invalid or stale trade');
  const usd = parseUnits(price, 8);
  if (usd <= 0n) throw Error('Invalid ETH price');
  const wei = (80000000n * 10n ** 18n + usd / 2n) / usd;
  return {
    price,
    time,
    wei: String(wei),
    deadline: Math.floor(at / 1000) + 120,
  };
}

export async function fetchFirstQuote() {
  const r = await fetch(
    'https://api.exchange.coinbase.com/products/ETH-USD/ticker',
    {
      signal: AbortSignal.timeout(5500),
      cache: 'no-store',
    },
  );
  if (!r.ok) throw Error('Ticker unavailable');
  return firstQuote(await r.json());
}
