const max = (1n << 256n) - 1n;
export function validateTerms(raw, parseEther, getAddress) {
  const t = Object.fromEntries(
    Object.entries(raw).map(([k, v]) => [k, v.trim()]),
  );
  for (const [key, label, limit] of [
    ['name', 'Collection name', 80],
    ['symbol', 'NFT symbol', 12],
    ['rewardSymbol', 'Token symbol', 12],
    ['cover', 'Cover', 512],
    ['metadata', 'Metadata URI', 512],
  ]) {
    if (!t[key] || new TextEncoder().encode(t[key]).length > limit)
      throw Error(label + ' must contain 1–' + limit + ' bytes.');
  }
  for (const [key, protocols] of [
    ['cover', ['https:']],
    ['metadata', ['ipfs:', 'https:']],
  ]) {
    let url;
    try {
      url = new URL(t[key]);
    } catch {
      throw Error('Invalid ' + key + ' URL.');
    }
    if (
      !protocols.includes(url.protocol) ||
      !url.hostname ||
      url.username ||
      url.password ||
      /\s/.test(t[key])
    )
      throw Error('Use a valid ' + key + ' URL.');
    if (key === 'metadata' && (!t[key].endsWith('/') || /[?#]/.test(t[key])))
      throw Error('Use a metadata directory ending in /.');
  }
  try {
    t.rewardToken = getAddress(t.rewardToken);
  } catch {
    throw Error('Enter a valid token contract address.');
  }
  if (/^0x0{40}$/i.test(t.rewardToken))
    throw Error('The zero address is not a token.');
  for (const key of ['supply', 'tokensPerNFT'])
    if (!/^[1-9]\d{0,77}$/.test(t[key]))
      throw Error('Supply and allocation must be positive whole numbers.');
  if (!/^\d{1,78}(\.\d{1,18})?$/.test(t.price))
    throw Error('Enter an ETH price with up to 18 decimal places.');
  t.price = parseEther(t.price);
  if (
    BigInt(t.supply) * BigInt(t.tokensPerNFT) > max ||
    BigInt(t.supply) * t.price > max
  )
    throw Error('Total exceeds contract capacity.');
  return t;
}
export function allocation(rows, d, buyer) {
  const matching = rows.filter(
    (c) => c.collection === d.id && c.buyer === buyer,
  );
  const paid = matching.reduce((n, c) => (c.tx ? n + BigInt(c.amount) : n), 0n);
  const pending = matching.find((c) => !c.tx);
  const total = d.purchased * d.tokensPerNFT;
  return {
    total,
    paid,
    pending,
    available: total - paid - BigInt(pending?.amount || 0),
  };
}
