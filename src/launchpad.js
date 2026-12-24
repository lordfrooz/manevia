// Preflight for the UI and API. The contract must enforce the same limits.
export const networks = { mainnet: 4663 };
const maxUint = (1n << 256n) - 1n;

function amount(value, field, min = 0n) {
  if (
    typeof value !== 'string' ||
    value.length > 78 ||
    !/^(0|[1-9][0-9]*)$/.test(value)
  )
    throw new Error(field);
  const n = BigInt(value);
  if (n < min || n > maxUint) throw new Error(field);
  return n;
}

export function collectionTerms({ supply, priceWei }) {
  const cap = amount(supply, 'supply', 1n);
  const price = amount(priceWei, 'priceWei');
  if (cap * price > maxUint) throw new Error('total overflow');
  return { supply, priceWei };
}

export function mintQuote(collection, { chainId, quantity }) {
  const { supply, priceWei } = collectionTerms(collection);
  if (
    !Object.values(networks).includes(collection.chainId) ||
    collection.chainId !== chainId
  )
    throw new Error('wrong network');
  if (collection.saleOpen !== true) throw new Error('sale closed');
  const remaining = BigInt(supply) - amount(collection.minted, 'minted');
  const count = amount(quantity, 'quantity', 1n);
  if (count > 20n || count > remaining) throw new Error('insufficient supply');
  return {
    quantity,
    totalWei: String(count * BigInt(priceWei)),
    remainingAfter: String(remaining - count),
  };
}
