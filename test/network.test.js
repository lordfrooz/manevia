import { test } from 'node:test';
import assert from 'node:assert/strict';
import { launchNetwork } from '../src/network.js';
test('default mainnet has no invented deployment or debug controls', () => {
  const n = launchNetwork({}, true);
  assert.equal(n.chainId, 4663);
  assert.equal(n.factory, '');
  assert.equal(n.rpc, 'https://rpc.mainnet.chain.robinhood.com');
  assert.equal(n.setup, false);
  assert.equal('sandbox' in n, false);
});
test('setup only on explicit local server and testnet is rejected', () => {
  const env = {
    BIND_HOST: '127.0.0.1',
    LOCAL_SETUP: '1',
    LAUNCH_CHAIN: '4663',
  };
  assert.equal(launchNetwork(env, false).setup, true);
  assert.throws(() => launchNetwork({ ...env, LAUNCH_CHAIN: '46630' }, false));
  assert.equal(launchNetwork(env, true).setup, false);
});
test('fail on invalid network or addresses', () => {
  for (const env of [
    { LAUNCH_CHAIN: '1' },
    { LAUNCH_FACTORY: 'invalid' },
    { FIRST_DROP: '0x' + '1'.repeat(40) },
  ])
    assert.throws(() => launchNetwork(env, false));
});
