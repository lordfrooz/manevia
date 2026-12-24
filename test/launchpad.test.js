import test from 'node:test';
import assert from 'node:assert/strict';
import { collectionTerms, mintQuote } from '../src/launchpad.js';

const sale = {
  supply: '5',
  minted: '3',
  priceWei: '9007199254740993',
  chainId: 4663,
  saleOpen: true,
};
const request = { chainId: 4663, quantity: '2' };

test('last units are quoted exactly beyond JS safe integers', () => {
  assert.deepEqual(mintQuote(sale, request), {
    quantity: '2',
    totalWei: '18014398509481986',
    remainingAfter: '0',
  });
});
test('missing terms never silently enable a free sale', () => {
  assert.throws(() => collectionTerms({ supply: '5' }), /priceWei/);
  assert.throws(() => collectionTerms({ priceWei: '0' }), /supply/);
  assert.equal(mintQuote({ ...sale, priceWei: '0' }, request).totalWei, '0');
});
test('reject invalid quantities and overselling', () => {
  for (const quantity of ['0', '-1', '1.5', '1e2', 1, '']) {
    assert.throws(() => mintQuote(sale, { ...request, quantity }), /quantity/);
  }
  assert.throws(
    () => mintQuote({ ...sale, minted: '4' }, request),
    /insufficient supply/,
  );
});
test('require an open sale on the selected chain', () => {
  assert.throws(
    () => mintQuote({ ...sale, saleOpen: false }, request),
    /sale closed/,
  );
  assert.throws(
    () => mintQuote(sale, { ...request, chainId: 1 }),
    /wrong network/,
  );
});

test('allow more than 20 mints within remaining supply', () => {
  const quote = mintQuote(
    { ...sale, supply: '24' },
    { ...request, quantity: '21' },
  );
  assert.equal(quote.remainingAfter, '0');
});
