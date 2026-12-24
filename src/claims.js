import {
  Contract,
  Interface,
  getAddress,
  keccak256,
  verifyMessage,
} from 'ethers';
import { claimMessage } from '../public/claim-message.js';

const schema = `CREATE TABLE IF NOT EXISTS launch_claims (
 factory TEXT NOT NULL, collection TEXT NOT NULL, buyer TEXT NOT NULL,
 creator TEXT NOT NULL, token TEXT NOT NULL, amount TEXT NOT NULL,
 previous TEXT NOT NULL, startblock TEXT NOT NULL, tx TEXT UNIQUE,
 PRIMARY KEY(factory,collection,buyer,previous)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_claim ON launch_claims(factory,collection,buyer) WHERE tx IS NULL;
CREATE INDEX IF NOT EXISTS creator_queue ON launch_claims(factory,creator);
CREATE INDEX IF NOT EXISTS buyer_claims ON launch_claims(factory,buyer);`;
export async function claimStore(pool, file) {
  let run;
  if (pool) {
    await pool.query(schema);
    run = async (sql, args) => {
      let i = 0;
      return (
        await pool.query(
          sql.replaceAll('?', () => '$' + ++i),
          args,
        )
      ).rows;
    };
  } else {
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(file);
    db.exec(schema);
    run = async (sql, args) => db.prepare(sql).all(...args);
  }
  return {
    check: () => run('SELECT 1 FROM launch_claims LIMIT 1', []),
    list: (factory, address) =>
      run(
        'SELECT * FROM launch_claims WHERE factory=? AND (buyer=? OR creator=?)',
        [factory, address, address],
      ),
    history: (factory, collection, buyer) =>
      run(
        'SELECT * FROM launch_claims WHERE factory=? AND collection=? AND buyer=?',
        [factory, collection, buyer],
      ),
    async add(c) {
      const rows = await run(
        'INSERT INTO launch_claims(factory,collection,buyer,creator,token,amount,previous,startblock) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING *',
        [
          c.factory,
          c.collection,
          c.buyer,
          c.creator,
          c.token,
          c.amount,
          c.previous,
          c.startblock,
        ],
      );
      return rows[0];
    },
    async settle(c, tx) {
      try {
        const rows = await run(
          'UPDATE launch_claims SET tx=?,token=? WHERE factory=? AND collection=? AND buyer=? AND previous=? AND tx IS NULL RETURNING *',
          [tx, c.token, c.factory, c.collection, c.buyer, c.previous],
        );
        return rows[0];
      } catch (e) {
        if (e.code === '23505' || e.message.includes('UNIQUE constraint'))
          return null;
        throw e;
      }
    },
  };
}
const transfer = new Interface([
  'event Transfer(address indexed from,address indexed to,uint256 value)',
]);
function check(condition, message) {
  if (!condition) throw new Error(message);
}
function signed(c, signature, expected) {
  let signer;
  try {
    signer = verifyMessage(claimMessage(c), signature);
  } catch {}
  check(signer === expected, 'Invalid wallet signature.');
}
export function claimsService(provider, factory, abi, store, launch = {}) {
  const registry = new Contract(factory, abi.factory, provider);
  async function validate() {
    check((await provider.getNetwork()).chainId === 4663n, 'Wrong network.');
    check(
      [abi.runtimeHash, abi.legacyRuntimeHash].includes(keccak256(await provider.getCode(factory))),
      'Factory mismatch.',
    );
  }
  return async function handle(action, b) {
    if (action === 'list')
      return { rows: await store.list(factory, getAddress(b.address)) };
    check(
      action === 'request' || action === 'payment',
      'Unknown claim operation.',
    );
    const collection = getAddress(b.collection),
      buyer = getAddress(b.buyer);
    const history = await store.history(factory, collection, buyer);
    const pending = history.find((row) => !row.tx);
    if (action === 'request') {
      check(!pending, 'Request already pending.');
      check(
        Number.isSafeInteger(b.index) && b.index >= 0,
        'Invalid collection index.',
      );
      await validate();
      check(
        (await registry.drops(b.index)) === collection,
        'Unregistered collection.',
      );
      const official = (await registry.firstDrop()) === collection;
      const drop = new Contract(
        collection,
        official ? abi.first : abi.drop,
        provider,
      );
      const [terms, creator, count, block] = await Promise.all([
        official
          ? { tokensPerNFT: BigInt(launch.manvPerNFT), rewardToken: 'MANV' }
          : drop.details(),
        drop.creator(),
        drop.purchased(buyer),
        provider.getBlockNumber(),
      ]);
      const previous = history.reduce(
        (sum, row) => sum + BigInt(row.amount),
        0n,
      );
      const amount = count * terms.tokensPerNFT - previous;
      check(amount > 0n, 'No remaining allocation.');
      const c = {
        factory,
        collection,
        buyer,
        creator,
        token: terms.rewardToken,
        previous: String(previous),
        amount: String(amount),
        startblock: String(block),
      };
      signed(c, b.signature, buyer);
      const result = await store.add(c);
      check(result, 'Request already exists.');
      return result;
    }
    check(pending, 'No pending request.');
    check(
      typeof b.tx === 'string' && /^0x[\da-f]{64}$/i.test(b.tx),
      'Invalid transaction hash.',
    );
    const tx = b.tx.toLowerCase();
    const manv = pending.token === 'MANV';
    if (manv) {
      check(
        launch.manv,
        'MANV contract pending. Payment cannot be verified yet.',
      );
      pending.token = launch.manv;
    }
    signed({ ...pending, tx }, b.signature, pending.creator);
    await validate();
    const receipt = await provider.getTransactionReceipt(tx);
    check(
      receipt?.status === 1 && receipt.blockNumber > Number(pending.startblock),
      'A successful payment after the request is required.',
    );
    check((await receipt.confirmations()) >= 2, 'Wait for two confirmations.');
    const token = new Contract(
      pending.token,
      [
        'function decimals() view returns (uint8)',
        'function symbol() view returns (string)',
      ],
      provider,
    );
    const decimals = await token.decimals({ blockTag: receipt.blockNumber });
    if (manv)
      check(
        (await token.symbol({ blockTag: receipt.blockNumber })) === 'MANV',
        'MANV symbol mismatch.',
      );
    const units = BigInt(pending.amount) * 10n ** decimals;
    const matched = receipt.logs.some((log) => {
      if (getAddress(log.address) !== pending.token) return false;
      try {
        const args = transfer.parseLog(log)?.args;
        return (
          args?.from === pending.creator &&
          args.to === buyer &&
          args.value === units
        );
      } catch {
        return false;
      }
    });
    check(
      matched,
      'Token, sender, recipient or payment amount does not match.',
    );
    const result = await store.settle(pending, tx);
    check(result, 'Payment already recorded.');
    return result;
  };
}
