import { test } from 'node:test';
import assert from 'node:assert/strict';
import ganache from 'ganache';
import { BrowserProvider, Contract, ContractFactory } from 'ethers';
import fs from 'node:fs';
import { Wallet } from 'ethers';
import { claimsService, claimStore } from '../src/claims.js';
import { claimMessage } from '../public/claim-message.js';
import { mintHistory } from '../public/market.js';
const abi = JSON.parse(fs.readFileSync('public/contracts.json'));

test('two independent drops, mint, transfer, allocation and proceeds', async (t) => {
  const evm = ganache.provider({
    chain: { chainId: 4663 },
    logging: { quiet: true },
  });
  t.after(() => evm.disconnect());
  const p = new BrowserProvider(
    evm,
    { chainId: 4663, name: 'isolated' },
    { cacheTimeout: -1 },
  );
  const owner = await p.getSigner(),
    other = await p.getSigner(1);
  const deploy = async (a, b) =>
    (await new ContractFactory(a, b, owner).deploy()).waitForDeployment();
  const token = await deploy(
    ['function transfer(address,uint256) returns(bool)'],
    fs.readFileSync('test/sample.bytecode', 'utf8'),
  );
  const factory = await deploy(abi.factory, abi.bytecode);
  const terms = [
    'First',
    'NFT',
    'https://example.org/image',
    'ipfs://example/',
    3,
    7,
    'DEMO',
    token.target,
    25,
  ];
  await assert.rejects(
    factory.create([...terms.slice(0, 6), 'WRONG', token.target, 25]),
  );
  await (await factory.create(terms)).wait();
  await (await factory.connect(other).create(terms)).wait();
  const d = new Contract(await factory.drops(0), abi.drop, owner);
  const readHistory = mintHistory(p, d, 7e-18);
  const countMints = async () =>
    (await readHistory(3600, () => true)).reduce((sum, b) => sum + b.mints, 0);
  assert.deepEqual(await readHistory(3600, () => true), []);
  const second = new Contract(await factory.drops(1), abi.drop, other);
  assert.equal(await second.creator(), other.address);
  await assert.rejects(d.mint(1, { value: 7 }));
  await assert.rejects(d.connect(other).setLive(true));
  await (await d.setLive(true)).wait();
  assert.deepEqual(await readHistory(3600, () => true), []);
  await assert.rejects(d.mint(2, { value: 7 }));
  await (await d.mint(2, { value: 14 })).wait();
  assert.equal(await countMints(), 2);
  assert.equal(await countMints(), 2);
  await (await d.transferFrom(owner.address, other.address, 1)).wait();
  assert.equal(await countMints(), 2);
  assert.equal(await d.originalBuyer(1), owner.address);
  assert.equal(await d.purchased(other.address), 0n);
  assert.equal(await d.balanceOf(other.address), 1n);
  await (await d.connect(other).mint(1, { value: 7 })).wait();
  assert.equal(await countMints(), 3);
  await assert.rejects(d.mint(1, { value: 7 }));
  assert.equal(
    (await d.purchased(owner.address)) * (await d.details()).tokensPerNFT,
    50n,
  );
  assert.equal(await second.minted(), 0n);
  assert.equal(await p.getBalance(d.target), 21n);
  await assert.rejects(d.connect(other).withdraw());
  await (await d.withdraw()).wait();
  assert.equal(await p.getBalance(d.target), 0n);
  const store = await claimStore(null, ':memory:');
  const api = claimsService(p, factory.target, abi, store);
  const sign = (signer, c) =>
    new Wallet(
      evm.getInitialAccounts()[signer.address.toLowerCase()].secretKey,
    ).signMessage(claimMessage(c));
  const req = {
    factory: factory.target,
    creator: owner.address,
    token: token.target,
    buyer: other.address,
    collection: d.target,
    index: 0,
    previous: '0',
    amount: '25',
  };
  await assert.rejects(
    api('request', { ...req, signature: await sign(owner, req) }),
    /Invalid wallet/,
  );
  const signed = { ...req, signature: await sign(other, req) };
  const first = await api('request', signed);
  assert.equal(first.amount, '25');
  await assert.rejects(api('request', signed), /pending/);
  async function payment(amount) {
    const receipt = await (
      await token.transfer(other.address, BigInt(amount) * 10n ** 18n)
    ).wait();
    await evm.request({ method: 'evm_mine', params: [] });
    const data = { ...first, tx: receipt.hash };
    return api('payment', { ...data, signature: await sign(owner, data) });
  }
  await assert.rejects(payment(1), /does not match/);
  const paid = await payment(25);
  assert.ok(paid.tx);
  assert.equal((await api('list', { address: other.address })).rows.length, 1);
  await assert.rejects(api('request', signed), /No remaining/);
});
