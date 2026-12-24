import { test } from 'node:test';
import assert from 'node:assert/strict';
import { series, purchases, mintHistory } from '../public/market.js';
test('undeployed drop has no data, RPC errors do not become transactions', async () => {
  const active = () => true;
  assert.deepEqual(await mintHistory(null, null, null)(3600, active), []);
  await assert.rejects(
    mintHistory(
      {
        getBlock: async () => {
          throw Error('RPC disconnected');
        },
      },
      {},
      1,
    )(3600, active),
    /disconnected/,
  );
});
test('rolling windows expire old logs, retain free mint counts and discard orphaned entries', async () => {
  let number = 10,
    fork = 'A';
  const provider = {
    getBlock: async (i) => {
      const n = i === 'latest' ? number : i;
      return { number: n, hash: fork + n, timestamp: n * 100 };
    },
  };
  const drop = {
    minted: async () => 1n,
    live: async () => true,
    filters: { Purchase: () => true },
    queryFilter: async (_, start, end) =>
      fork === 'A' && start <= 10 && end >= 10
        ? [{ blockNumber: 10, args: { quantity: 1n, firstId: 1n } }]
        : [],
  };
  const history = mintHistory(provider, drop, 0);
  const read = () => history(3600, () => true);
  const initial = await read();
  assert.equal(initial.at(-1).price, 0);
  assert.equal(initial.at(-1).mints, 1);
  number = 11;
  fork = 'B';
  assert.deepEqual(await read(), []);
  fork = 'A';
  assert.equal((await read()).filter((b) => b.mints).length, 1);
  number = 47;
  assert.deepEqual(await read(), []);
});
test('primary mint series, price range, total ETH and activity by window', () => {
  const values = series(
    [
      { time: 9, qty: 8, price: 4 },
      { time: 10, qty: 2, price: 0.25 },
      { time: 12, qty: 1, price: 0.125 },
      { time: 29, qty: 4, price: 0 },
      { time: 30, qty: 1, price: 0 },
      { time: 31, qty: 1, price: 4 },
    ],
    30,
    20,
    4,
  );
  assert.deepEqual(values[0], {
    time: 10,
    mints: 3,
    volume: 0.625,
    open: 0.25,
    high: 0.25,
    low: 0.125,
    price: 0.125,
  });
  assert.equal(values[1].price, undefined);
  assert.equal(values[3].price, 0);
  assert.equal(values[3].mints, 5);
  assert.equal(values[3].volume, 0);
});
test('purchase scan handles RPC range limits and never fills empty periods with sample prices', async () => {
  const provider = {
    getBlock: async (i) => ({
      number: i === 'latest' ? 500 : i,
      timestamp: i === 'latest' ? 5000 : i * 10,
    }),
  };
  const drop = {
    filters: { Purchase: () => true },
    queryFilter: async (_, a, b) => {
      if (b - a > 200) throw Error('Range too wide');
      return [101, 199, 450, 500]
        .filter((n) => a <= n && b >= n)
        .map((blockNumber) => ({ blockNumber, args: { quantity: 2n } }));
    },
  };
  const data = await purchases(provider, drop, 0.5, 3010, () => true);
  assert.equal(
    data.reduce((s, b) => s + b.mints, 0),
    6,
  );
  assert.equal(data.filter((v) => v.price != null).length, 3);
  assert.equal(data.at(-1).volume, 1);
});
