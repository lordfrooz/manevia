import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ganache from 'ganache';
import {
  BrowserProvider,
  Contract,
  ContractFactory,
  Wallet,
  parseEther,
} from 'ethers';
import { firstQuote } from '../src/first.js';
import { claimStore, claimsService } from '../src/claims.js';
import { claimMessage } from '../public/claim-message.js';
import { launchNetwork } from '../src/network.js';
import pg from 'pg';

test('first price rounds in wei and rejects stale or invalid exchange trades', () => {
  const time = new Date().toISOString();
  assert.equal(firstQuote({ time, price: '2000.00' }).wei, '400000000000000');
  for (const price of ['0', '-1', 'NaN', ''])
    assert.throws(() => firstQuote({ time, price }));
  assert.throws(() => firstQuote({ time, price: '2000' }, Date.now() + 70000));
});

test('First Collection treasury, holdings, pre-token requests and later manual settlement', async (t) => {
  const chain = ganache.provider({
    chain: { chainId: 4663 },
    logging: { quiet: true },
  });
  t.after(() => chain.disconnect());
  const p = new BrowserProvider(chain, undefined, { cacheTimeout: -1 });
  const owner = await p.getSigner(),
    buyer = await p.getSigner(1);
  const abi = JSON.parse(readFileSync('public/contracts.json'));
  const launch = launchNetwork({}, false);
  const factory = await (
    await new ContractFactory(abi.factory, abi.bytecode, owner).deploy()
  ).waitForDeployment();
  const args = [
    'https://example.org/metadata/first/',
    400000000000000n,
    Math.floor(Date.now() / 1000) + 120,
  ];
  await assert.rejects(factory.connect(buyer).createFirst(...args));
  await assert.rejects(factory.createFirst(args[0], args[1], 1));
  await (await factory.createFirst(...args)).wait();
  await assert.rejects(factory.createFirst(...args));
  const collection = await factory.firstDrop();
  const d = new Contract(collection, abi.first, owner);
  assert.equal(await d.TREASURY(), launch.treasury);
  assert.equal(await d.supply(), 10000n);
  assert.equal(await d.price(), args[1]);
  assert.equal(await d.live(), false);
  await (await d.setLive(true)).wait();
  await assert.rejects(d.connect(buyer).mint(2, { value: 1 }));
  await (await d.connect(buyer).mint(2, { value: args[1] * 2n })).wait();
  assert.equal(await p.getBalance(launch.treasury), args[1] * 2n);
  assert.equal(await p.getBalance(collection), 0n);
  assert.equal(await d.tokenURI(1), args[0] + '1');
  assert.equal(await d.contractURI(), args[0] + 'collection');
  await assert.rejects(d.tokenURI(3));
  await (
    await d.connect(buyer).transferFrom(buyer.address, owner.address, 1)
  ).wait();
  assert.equal(await d.tokenOfOwnerByIndex(buyer.address, 0), 2n);
  assert.equal(await d.purchased(buyer.address), 2n);
  assert.equal(await d.purchased(owner.address), 0n);
  let client;
  if (process.env.TEST_DATABASE_URL) {
    client = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
    await client.connect();
    t.after(async () => {
      await client.query('ROLLBACK');
      await client.end();
    });
    await client.query(
      'BEGIN; CREATE SCHEMA qa_' +
        process.pid +
        '; SET LOCAL search_path TO qa_' +
        process.pid,
    );
  }
  const store = await claimStore(client, ':memory:');
  await store.check();
  const api = claimsService(p, factory.target, abi, store, launch);
  const sign = async (s, row) => ({
    ...row,
    signature: await new Wallet(
      chain.getInitialAccounts()[s.address.toLowerCase()].secretKey,
    ).signMessage(claimMessage(row)),
  });
  const req = {
    factory: factory.target,
    collection,
    creator: owner.address,
    buyer: buyer.address,
    token: 'MANV',
    index: 0,
    amount: '2000',
    previous: '0',
  };
  await assert.rejects(
    api('request', await sign(buyer, { ...req, amount: '3000' })),
  );
  const pending = await api('request', await sign(buyer, req));
  assert.equal(pending.amount, '2000');
  await assert.rejects(api('request', await sign(buyer, req)), /pending/);
  await assert.rejects(
    api('payment', { ...pending, tx: '0x' + '1'.repeat(64) }),
    /MANV contract pending/,
  );
  const token = await (
    await new ContractFactory(
      ['function transfer(address,uint256) returns(bool)'],
      readFileSync('test/reward.bytecode', 'utf8'),
      owner,
    ).deploy()
  ).waitForDeployment();
  launch.manv = token.target;
  const receipt = await (
    await token.transfer(buyer.address, parseEther('2000'))
  ).wait();
  const data = await sign(owner, {
    ...pending,
    token: launch.manv,
    tx: receipt.hash,
  });
  await assert.rejects(api('payment', data), /two confirmations/);
  await chain.request({ method: 'evm_mine', params: [] });
  await api('payment', data);
  assert.equal(
    (await api('list', { address: buyer.address })).rows[0].tx,
    receipt.hash,
  );
  await assert.rejects(api('payment', data), /No pending/);
  await chain.request({
    method: 'evm_setAccountCode',
    params: [launch.treasury, '0x60006000fd'],
  });
  await assert.rejects(d.mint(1, { value: args[1] }));
  assert.equal(await d.minted(), 2n);
});
