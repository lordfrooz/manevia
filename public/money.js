const eth = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4 });
const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
});

// Presentation only. Wallet requests keep the original bigint in wei.
export function displayEth(wei) {
  return eth.format(Number(wei) / 1e18);
}
export function displayUsd(wei, trade, now = Date.now()) {
  if (wei === 0n) return '$0.00';
  const age = now - Date.parse(trade?.time);
  const rate = Number(trade?.price);
  if (
    !Number.isFinite(age) ||
    age < -5000 ||
    age > 60000 ||
    !Number.isFinite(rate) ||
    rate <= 0
  )
    return '';
  const amount = (Number(wei) / 1e18) * rate;
  return amount < 0.01 ? '< $0.01' : '≈ ' + usd.format(amount);
}
