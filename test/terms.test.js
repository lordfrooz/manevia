import test from 'node:test';
import assert from 'node:assert/strict';
import { getAddress, parseEther } from 'ethers';
import { allocation, validateTerms } from '../public/terms.js';
const draft = {
  name: ' Example ',
  symbol: 'EX',
  cover: 'https://example.org/1.png',
  metadata: 'ipfs://cid/',
  supply: '15',
  price: '0.012',
  rewardToken: '0x' + '1'.repeat(40),
  rewardSymbol: 'COIN',
  tokensPerNFT: '45',
};
const check = (update) =>
  validateTerms({ ...draft, ...update }, parseEther, getAddress);
test('creator terms preserve exact prices and free mint', () => {
  assert.equal(check({}).price, 12000000000000000n);
  assert.equal(check({ price: '0' }).price, 0n);
  assert.equal(check({}).name, 'Example');
});
test('invalid URLs, zero token, excessive bytes and overflow fail before signing', () => {
  for (const values of [
    { metadata: 'https://example.org/?file=/' },
    { metadata: 'ipfs://cid' },
    { cover: 'javascript:void(0)' },
    { rewardToken: '0x' + '0'.repeat(40) },
    { symbol: '🎨'.repeat(4) },
    { supply: '0' },
    { price: '-1' },
    { price: '1.0000000000000000001' },
    { tokensPerNFT: '9'.repeat(78) },
  ])
    assert.throws(() => check(values));
});
test('allocation separates cumulative purchases, recorded transfers, pending and subsequent mints', () => {
  const rows = [
    { collection: 'a', buyer: 'b', amount: '25', tx: 'paid' },
    { collection: 'a', buyer: 'b', amount: '50' },
    { collection: 'a', buyer: 'z', amount: '1' },
    { collection: 'x', buyer: 'b', amount: '5' },
  ];
  const r = allocation(
    rows,
    { id: 'a', purchased: 4n, tokensPerNFT: 25n },
    'b',
  );
  assert.equal(r.available, 25n);
  assert.equal(r.paid, 25n);
  assert.equal(r.pending.amount, '50');
});
