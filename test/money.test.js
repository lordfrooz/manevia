import test from 'node:test';
import assert from 'node:assert/strict';
import { displayEth, displayUsd } from '../public/money.js';
const unit = 505580343036263n;
const trade = { price: '1582.35', time: '2026-01-01T00:00:00Z' };
const now = Date.parse(trade.time);
test('short ETH prices and USD use original wei, including fees', () => {
  assert.equal(displayEth(unit), '0.0005056');
  assert.equal(displayEth(4222178512000n), '0.000004222');
  assert.equal(displayEth(1n), '0.000000000000000001');
  assert.equal(displayUsd(unit, trade, now), '≈ $0.80');
  assert.equal(displayUsd(2n * unit, trade, now), '≈ $1.60');
  assert.equal(displayUsd(4222178512000n, trade, now), '< $0.01');
  assert.equal(displayUsd(unit + 4222178512000n, trade, now), '≈ $0.81');
});
test('missing or stale rates are hidden and free mint stays zero', () => {
  assert.equal(displayUsd(unit, null), '');
  assert.equal(displayUsd(unit, trade, now + 61000), '');
  assert.equal(displayUsd(0n, null), '$0.00');
});
