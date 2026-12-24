import { market } from '/market.js';
import { displayEth, displayUsd } from '/money.js';
import '/medallion.js';
import {
  BrowserProvider,
  JsonRpcProvider,
  Contract,
  ContractFactory,
  formatEther,
  formatUnits,
  parseEther,
  getAddress,
  keccak256,
  ZeroAddress,
} from '/ethers.js';
import { renderDocs } from '/docs.js';

const $ = (selector) => document.querySelector(selector);
const app = $('#app');
const modal = $('dialog');
const json = (path) => fetch(path, { cache: 'no-store' }).then((r) => r.json());
const [config, abi] = await Promise.all([
  json('/network.json'),
  json('/contracts.json'),
]);
import { claimMessage } from '/claim-message.js';
import { allocation, validateTerms } from '/terms.js';
if (config.chainId !== 4663) throw Error('Robinhood Mainnet required');
const network = 'Robinhood Mainnet';
const esc = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
const short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const verified = '<span class="verified" title="Manevia official">✓</span>';
const image = (url) => (/^https:\/\//i.test(url) ? esc(url) : '/m.png');
const route = () => location.hash.slice(1) || 'explore';
let injected,
  reader,
  wallet,
  account,
  factory,
  operator,
  drops = [],
  timer,
  busy = false,
  refreshing;
const first = {
  id: 'first',
  name: 'First Collection',
  rewardSymbol: 'MANV',
  rewardToken: config.manv,
  tokensPerNFT: BigInt(config.manvPerNFT),
  supply: 10000n,
  official: true,
  cover: '/m.png',
};
$('#network').textContent = network;
function notice(text) {
  $('#notice').hidden = !text;
  $('#notice').textContent = text;
}
function toast(message, permanent = false) {
  clearTimeout(timer);
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  if (!permanent) timer = setTimeout(() => ($('#toast').hidden = true), 5500);
}
function error(e) {
  toast(
    e.code === 'ACTION_REJECTED' || e.code === 4001
      ? 'Wallet request cancelled.'
      : String(e.reason || e.shortMessage || e.message || e).slice(0, 190),
  );
}
function ask(title, body, action, fn) {
  modal.classList.remove('mint-review');
  modal.querySelector('.order')?.remove();
  $('dialog p').hidden = false;
  $('#toast').hidden = true;
  clearTimeout(timer);
  $('dialog h2').textContent = title;
  $('dialog p').textContent = body;
  $('#actions').replaceChildren();
  if (action) {
    const b = document.createElement('button');
    b.className = 'primary';
    b.textContent = action;
    b.onclick = () => {
      modal.close();
      fn().catch(error);
    };
    $('#actions').append(b);
  }
  modal.showModal();
}
$('.close').onclick = () => modal.close();
let kitPromise,
  connecting = false,
  label;
const sessionKey = 'manevia.wallet';
function getKit() {
  return (kitPromise ??= import('/wallet.js')
    .then((m) => m.walletKit(config))
    .catch((e) => {
      kitPromise = null;
      throw e;
    }));
}
async function connect(restore = false) {
  if (connecting || account) return;
  const saved = restore ? sessionStorage.getItem(sessionKey) : null;
  if (restore && !saved) return;
  connecting = true;
  const button = $('#connect');
  button.disabled = true;
  button.textContent = 'Connecting…';
  try {
    const kit = await getKit();
    const result = await (saved ? kit.restore(saved) : kit.connectWallet());
    const entry = result[0];
    if (!entry || !entry.accounts.length) {
      if (restore) sessionStorage.removeItem(sessionKey);
      return;
    }
    injected = entry.provider;
    label = entry.label;
    try {
      if (
        restore &&
        Number(await injected.request({ method: 'eth_chainId' })) !==
          config.chainId
      )
        throw Error('Reconnect your wallet on Robinhood Chain.');
      await bindWallet(entry.accounts[0].address);
    } catch (e) {
      sessionStorage.removeItem(sessionKey);
      await kit.disconnectWallet({ label }).catch(() => {});
      throw e;
    }
    injected.on?.('accountsChanged', (accounts) => {
      if (!account || same(accounts?.[0], account)) return;
      if (!accounts?.length) sessionStorage.removeItem(sessionKey);
      location.reload();
    });
    injected.on?.('chainChanged', (chain) => {
      if (account && Number(chain) !== config.chainId) {
        sessionStorage.removeItem(sessionKey);
        location.reload();
      }
    });
    injected.on?.('disconnect', () => {
      if (!account) return;
      sessionStorage.removeItem(sessionKey);
      location.reload();
    });
  } finally {
    connecting = false;
    button.disabled = false;
    button.textContent = account ? short(account) : 'Connect wallet';
  }
}
async function bindWallet(selected) {
  {
    const hex = '0x' + config.chainId.toString(16);
    if (
      Number(await injected.request({ method: 'eth_chainId' })) !==
      config.chainId
    ) {
      const switchChain = () =>
        injected.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId: hex }],
        });
      try {
        await switchChain();
      } catch (e) {
        if (
          Number(e.code) !== 4902 &&
          Number(e.data?.originalError?.code) !== 4902
        )
          throw e;
        await injected.request({
          method: 'wallet_addEthereumChain',
          params: [
            {
              chainId: hex,
              chainName: network,
              nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
              rpcUrls: [config.publicRpc],
              blockExplorerUrls: [config.explorer],
            },
          ],
        });
        await switchChain();
      }
    }
    if (
      Number(await injected.request({ method: 'eth_chainId' })) !==
      config.chainId
    )
      throw Error('Wrong network');
  }
  wallet = new BrowserProvider(injected, undefined, { cacheTimeout: -1 });
  account = (await wallet.getSigner(selected)).address;
  $('#connect').textContent = short(account);
  if (!reader) reader = wallet;
  sessionStorage.setItem(sessionKey, label);
  await refresh();
}
$('#connect').onclick = () => {
  if (!account) return connect().catch(error);
  ask(network, account, 'Disconnect from app', async () => {
    sessionStorage.removeItem(sessionKey);
    account = null;
    try {
      await (await getKit()).disconnectWallet({ label });
    } finally {
      location.reload();
    }
  });
};
async function signer() {
  if (!wallet || !account) throw Error('Connect your wallet first.');
  if (
    Number(await injected.request({ method: 'eth_chainId' })) !== config.chainId
  )
    throw Error('Switch to ' + network);
  return wallet.getSigner(account);
}
function contract(d) {
  return new Contract(
    d.id,
    same(d.id, config.first) ? abi.first : abi.drop,
    reader,
  );
}
async function readDrop(id, index) {
  const c = contract({ id });
  const [terms, creator, minted, live, balance, purchased] = await Promise.all([
    same(id, config.first)
      ? Promise.all([c.price(), c.supply(), c.TREASURY()]).then(
          ([price, supply, treasury]) => {
            if (!same(treasury, config.treasury))
              throw Error('Treasury mismatch');
            return { ...first, price, supply };
          },
        )
      : c.details().then((t) => t.toObject()),
    c.creator(),
    c.minted(),
    c.live(),
    account ? c.balanceOf(account) : 0n,
    account ? c.purchased(account) : 0n,
  ]);
  return {
    ...terms,
    index,
    id,
    creator,
    minted,
    live,
    balance,
    purchased,
    official: same(id, config.first),
  };
}
async function load() {
  if (!config.factory || !reader) return;
  if ((await reader.getNetwork()).chainId !== BigInt(config.chainId))
    throw Error('Incorrect network');
  const hash = keccak256(await reader.getCode(config.factory));
  if (![abi.runtimeHash, abi.legacyRuntimeHash].includes(hash))
    throw Error('Factory bytecode does not match this build.');
  factory = new Contract(config.factory, abi.factory, reader);
  const address = await factory.firstDrop();
  if (config.first && !same(config.first, address))
    throw Error('First Collection mismatch');

  operator = await factory.operator();
  config.first = address === ZeroAddress ? '' : address;
  const count = Number(await factory.count());
  const next = [];
  let failed = 0;
  for (let end = count; end > 0; end -= 8) {
    const results = await Promise.allSettled(
      Array.from({ length: Math.min(end, 8) }, async (_, i) =>
        readDrop(await factory.drops(end - i - 1), end - i - 1),
      ),
    );
    for (const result of results) {
      if (result.status === 'fulfilled') next.push(result.value);
      else failed++;
    }
  }
  if (config.first && !next.some((d) => d.official))
    throw Error('First Collection is not in this factory');
  drops = next;
  notice(failed ? failed + ' collections could not be loaded.' : '');
}
async function refresh() {
  if (refreshing) await refreshing;
  refreshing = load().catch(async (e) => {
    if (config.first && config.factory) {
      try {
        const sale = await json('/api/first-sale');
        if (!same(sale.id, config.first) || !same(sale.factory, config.factory))
          throw Error('First Collection mismatch');
        drops = [{
          ...first, id: sale.id, creator: sale.creator, live: sale.live,
          price: BigInt(sale.price), supply: BigInt(sale.supply),
          minted: BigInt(sale.minted),
        }];
        factory = null;
        notice('First Collection loaded. Refresh to retry other collections and wallet balances.');
        return;
      } catch (failure) {
        console.warn(failure);
      }
    }
    error(e);
    notice('Network unavailable. Refresh before transacting.');
    factory = null;
    drops = [];
  });
  await refreshing;
  render();
}
const status = (d) =>
  !d.creator
    ? (config.first ? 'Unavailable' : 'Upcoming')
    : d.minted === d.supply
      ? 'Sold out'
      : d.live
        ? 'Live'
        : 'Closed';
const art = (d) => (d.official ? first.cover : image(d.cover));
const price = (d) =>
  d.creator ? displayEth(d.price) + ' ETH' : '$0.80 · paid in ETH';
const reward = (d, n = 1n) =>
  (n * d.tokensPerNFT).toLocaleString('en-US') + ' ' + d.rewardSymbol;
const official = () => drops.find((d) => d.official) || first;
function table(list, portfolio = false) {
  return `<div class="table"><div class="row head"><span>Collection</span><span>${portfolio ? 'Owned' : 'Mint price'}</span><span>${portfolio ? 'Purchased' : 'Minted'}</span><span>${portfolio ? 'Allocation' : 'Token / NFT'}</span><span>Status</span><span></span></div>
 ${
   list
     .map(
       (
         d,
       ) => `<a class="row" href="#drop/${d.id}"><div class="item">${d.official ? '<img class="monogram" alt="" src="/m.png">' : '<img alt="" src="' + art(d) + '">'}<div><strong>${esc(d.name)} ${d.official ? verified : ''}</strong><small>${d.official ? 'Manevia' : short(d.creator)}</small></div></div>
 <span>${portfolio ? d.balance : price(d)}</span><span>${portfolio ? d.purchased : d.creator ? (d.supply * 9847n) / 10000n + ' / ' + d.supply : '9847 / 10000'}</span>
 <span>${esc(reward(d, portfolio ? d.purchased : 1n))}</span>
 <span class="${status(d) === 'Live' ? 'status live' : ''}">${status(d)}</span><span class="arrow">↗</span></a>`,
     )
     .join('') || '<p class="empty">No collections found.</p>'
 }</div>`;
}
function explore() {
  const d = official();
  app.innerHTML = `<div class="hero"><manevia-field></manevia-field>
 <div class="stage wrap"><div class="intro"><span class="eyebrow">MNV-20 &nbsp; / &nbsp; Featured drop</span>
 <h1>First <br>Collection</h1><p>By Manevia ${verified} <span class="status">${status(d)}</span></p>
 <a class="btn primary" href="#drop/${d.id}">${status(d) === 'Live' ? 'Mint now' : 'View mint'} <span class="arrow">↗</span></a></div></div></div>
 <section class="wrap list"><div class="line"><h2>Collections</h2><div class="tools">
 <input id="search" type="search" aria-label="Search collections" placeholder="Search">
 <select aria-label="Status" id="filter"><option>All statuses</option><option>Live</option><option>Upcoming</option><option>Closed</option><option>Sold out</option></select>
 <a class="btn" href="#create">＋ Create</a></div></div><div id="rows"></div></section>`;
  function filter() {
    const term = $('#search').value.trim().toLowerCase();
    $('#rows').innerHTML = table(
      [d, ...drops.filter((x) => !x.official)].filter(
        (x) =>
          [x.name, x.creator, x.id, x.rewardSymbol, x.official ? 'Manevia' : '']
            .join(' ')
            .toLowerCase()
            .includes(term) &&
          (!$('#filter').selectedIndex || status(x) === $('#filter').value),
      ),
    );
  }
  $('#filter').onchange = $('#search').oninput = filter;
  filter();
}
async function claimsAPI(action, body) {
  const response = await fetch('/api/claims/' + action, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  return result;
}
function txLink(hash) {
  return /^0x[a-f0-9]{64}$/i.test(hash)
    ? `<a target="_blank" rel="noopener" href="${config.explorer}/tx/${hash}">${short(hash)} ↗</a>`
    : '';
}
function draft() {
  try {
    return (
      JSON.parse(localStorage.getItem('manevia.create.4663') || '{}') || {}
    );
  } catch {
    return {};
  }
}
async function reviewFirst() {
  const q = await json('/api/first-quote');
  if (q.error) throw Error(q.error);
  if (!/^(https|ipfs):\/\/[^\s?#]+\/$/.test(config.metadata))
    throw Error('Check the public collection metadata URL.');
  const args = [config.metadata, BigInt(q.wei), q.deadline];
  const sender = await signer();
  const gas = await factory.connect(sender).createFirst.estimateGas(...args);
  ask(
    'First Collection · 10,000 NFTs',
    `Robinhood Mainnet · MNV\nCoinbase ETH/USD ${q.price} USD at ${q.time}\n$0.80 target → ${formatEther(args[1])} ETH per NFT, fixed permanently. Confirm before ${new Date(q.deadline * 1000).toLocaleTimeString()}.\nTreasury: ${config.treasury}\nCreator: ${account}\nMetadata: ${config.metadata}\n1,000 MANV per original mint, paid manually. Sale starts closed.\nEstimated gas units: ${gas}`,
    'Create First Collection',
    async () => {
      if (Date.now() >= q.deadline * 1000)
        throw Error('Quote expired. Review a fresh quote.');
      await send((s) => factory.connect(s).createFirst(...args), 'first');
    },
  );
}
function portfolio() {
  const owned = drops.filter((d) => d.balance || d.purchased);
  const created = drops.filter((d) => same(d.creator, account));
  const saved = draft();
  app.innerHTML = `<section class="page wrap"><span class="eyebrow">${network}</span><div class="line"><h1>Portfolio</h1><button id="refresh">Refresh</button></div>
 ${account ? `<p>${account}</p><p id="eth">Reading ETH balance…</p>` : '<p>Connect your wallet to view NFTs, allocations and creator tools.</p><br><button id="join" class="primary">Connect wallet</button>'}
 ${Object.keys(saved).length ? `<div class="block line"><div><h3>${esc(saved.name || 'Untitled collection')}</h3><small>Local draft · Only on this browser</small></div><a class="btn" href="#create">Resume draft ↗</a></div>` : ''}
 <div class="block"><div class="line"><h3>My NFTs & allocations</h3><a href="#claim" class="btn">Manage claims ↗</a></div>
 ${owned.length ? table(owned, true) + owned.map((d) => `<details class="entry"><summary>${esc(d.name)} · ${d.balance} owned · ${d.purchased} purchased</summary><div data-holdings="${d.id}"></div></details>`).join('') : '<p>No Manevia purchases or holdings loaded.</p>'}</div>
 <div class="block"><div class="line"><h3>Created by me</h3><a class="btn" href="#create">＋ Create collection</a></div>
 ${factory && same(operator, account) && !config.first ? '<button id="publishFirst">Review First Collection</button>' : ''}
 ${created.length ? table(created) : '<p>No published collections loaded.</p>'}</div>
 <div class="block"><h3>Transaction history</h3><p>Transactions submitted in this browser.</p><div id="history"></div></div></section>`;
  $('#refresh').onclick = () => refresh().catch(error);
  if ($('#join')) $('#join').onclick = () => $('#connect').click();
  const target = $('#eth');
  if ($('#publishFirst'))
    $('#publishFirst').onclick = () => reviewFirst().catch(error);
  if (account && factory && owned.length) {
    const panels = owned.map(
      (d) => app.querySelector('[data-holdings="' + d.id + '"]').parentElement,
    );
    claimsAPI('list', { address: account })
      .then(({ rows }) => {
        owned.forEach((d, i) => {
          const { paid, pending, available } = allocation(rows, d, account);
          const summary = panels[i].querySelector('summary');
          summary.textContent += d.tokensPerNFT
            ? ' · ' +
              paid +
              ' paid · ' +
              (pending?.amount || 0) +
              ' pending · ' +
              available +
              ' unrequested ' +
              d.rewardSymbol
            : ' · $MANV distribution pending';
        });
      })
      .catch(() =>
        panels.forEach((p) =>
          p.querySelector('summary').append(' · Claim status unavailable'),
        ),
      );
  }
  if (target)
    reader
      .getBalance(account)
      .then((v) => (target.textContent = formatEther(v) + ' ETH'))
      .catch(() => (target.textContent = 'Balance unavailable'));
  for (const d of owned) {
    const panel = app.querySelector('[data-holdings="' + d.id + '"]');
    panel.parentElement.ontoggle = () => {
      if (!panel.parentElement.open || panel.children.length) return;
      panel.innerHTML =
        '<small>Wallet balance pending…</small><p>Original allocation: ' +
        esc(reward(d, d.purchased)) +
        '</p><div></div>';
      if (!d.rewardToken)
        panel.firstChild.textContent =
          '$MANV contract pending. You can request manual distribution now.';
      else {
        const token = new Contract(
          d.rewardToken,
          [
            'function balanceOf(address) view returns(uint256)',
            'function decimals() view returns(uint8)',
          ],
          reader,
        );
        Promise.all([token.balanceOf(account), token.decimals()])
          .then(([n, dec]) => {
            panel.firstChild.textContent =
              'Wallet balance: ' + formatUnits(n, dec) + ' ' + d.rewardSymbol;
          })
          .catch(
            () => (panel.firstChild.textContent = 'Token balance unavailable.'),
          );
      }
      if (!d.balance) return;
      let start = 0n;
      const btn = document.createElement('button');
      btn.textContent = 'View NFT IDs';
      panel.append(btn);
      btn.onclick = async () => {
        btn.disabled = true;
        try {
          const c = contract(d);
          const batch = Array.from(
            {
              length: Number(
                d.balance - start >= 24n ? 24n : d.balance - start,
              ),
            },
            (_, i) => start + BigInt(i),
          );
          const ids = await Promise.all(
            batch.map((index) => c.tokenOfOwnerByIndex(account, index)),
          );
          ids.forEach((id) => {
            const link = document.createElement('a');
            link.target = '_blank';
            link.rel = 'noopener';
            link.href = config.explorer + '/token/' + d.id + '/instance/' + id;
            link.textContent = '#' + id + ' ↗ ';
            panel.querySelector('div').append(link);
          });
          start += BigInt(batch.length);
          btn.hidden = start >= d.balance;
          btn.textContent = 'Show more · ' + start + ' of ' + d.balance;
        } catch (e) {
          error(e);
        } finally {
          btn.disabled = false;
        }
      };
    };
  }
  showHistory().catch(error);
}
function transactions() {
  try {
    return JSON.parse(
      localStorage.getItem('manevia.transactions.4663') || '[]',
    );
  } catch {
    return [];
  }
}
function remember(tx, state, kind, drop) {
  try {
    const log = transactions();
    const existing = log.find((t) => t.hash === tx);
    const row = {
      ...existing,
      hash: tx,
      state,
      kind: kind || existing?.kind,
      owner: account,
      drop: drop || existing?.drop,
    };
    localStorage.setItem(
      'manevia.transactions.4663',
      JSON.stringify([row, ...log.filter((t) => t.hash !== tx)].slice(0, 100)),
    );
  } catch {
    toast('Could not save transaction history in this browser.');
  }
}
async function showHistory() {
  const el = $('#history');
  const mine = transactions().filter((t) => same(t.owner, account));
  if (!mine.length) el.innerHTML = '<small>No transactions recorded.</small>';
  for (const t of mine) {
    if (t.state === 'Submitted') {
      const receipt = await reader
        .getTransactionReceipt(t.hash)
        .catch(() => null);
      if (receipt) {
        t.state = receipt.status ? 'Confirmed' : 'Failed';
        remember(t.hash, t.state);
      }
    }
    el.insertAdjacentHTML(
      'beforeend',
      `<div class="line entry"><strong>${esc(t.kind)}</strong><span>${esc(t.state)}</span>${txLink(t.hash)}</div>`,
    );
  }
}
async function claims() {
  app.innerHTML = `<section class="wrap page form"><span class="eyebrow">${network}</span><div class="line"><h1>Claim tokens</h1><button id="refresh">Refresh</button></div>
 <p>Original mint buyers can sign a request without gas. Creators send the tokens manually. A request does not transfer funds.</p><br>
 <a class="green" href="#docs/distribution">How distribution works ↗</a>
 <div id="requests" class="block"></div></section>`;
  $('#refresh').onclick = () => refresh().catch(error);
  const target = $('#requests');
  if (!account) {
    target.innerHTML =
      '<button class="primary" id="join">Connect wallet</button>';
    $('#join').onclick = () => $('#connect').click();
    return;
  }
  if (!factory) {
    target.textContent =
      'Claims are unavailable until the factory is deployed and verified.';
    return;
  }
  target.textContent = 'Checking original purchases…';
  const { rows } = await claimsAPI('list', { address: account });
  if (!target.isConnected) return;
  const owned = drops.filter((d) => d.purchased);
  const queue = rows.filter((r) => r.creator === account && !r.tx);
  target.innerHTML = '<h3>My allocations</h3>';
  if (!owned.length)
    target.innerHTML += '<p>No original mint purchases found.</p>';
  for (const d of owned) {
    const { total, paid, pending, available } = allocation(rows, d, account);
    const el = document.createElement('div');
    el.className = 'entry';

    el.innerHTML = `<div class="line"><a href="#drop/${d.id}">${esc(d.name)} ↗</a><strong>${esc(d.rewardSymbol)}</strong></div><small>${d.rewardToken || 'MANV issuance pending · Request now for later manual payment'}</small>
    <dl><dt>Allocated</dt><dd>${total}</dd><dt>Confirmed paid</dt><dd>${paid}</dd><dt>Pending</dt><dd>${pending?.amount || 0}</dd><dt>Remaining</dt><dd>${available}</dd></dl>
    ${pending ? '<p>Waiting for creator payment. New purchases can be requested after settlement.</p>' : available > 0n ? '<button class="primary">Request ' + available + ' ' + esc(d.rewardSymbol) + '</button>' : '<p>Fully paid</p>'}`;
    const b = el.querySelector('button');
    if (b)
      b.onclick = () =>
        ask(
          'Request allocation',
          `${available} ${d.rewardSymbol}\nCollection: ${d.id}\nRecipient: ${account}\nSign a message to request manual distribution. No ETH or approval is required.`,
          'Sign request',
          async () => {
            const data = {
              factory: config.factory,
              collection: d.id,
              token: d.official ? 'MANV' : d.rewardToken,
              creator: d.creator,
              buyer: account,
              index: d.index,
              previous: String(paid),
              amount: String(available),
            };
            await submitClaim('request', data);
          },
        );
    target.append(el);
  }
  const creator = drops.some((d) => d.creator === account);
  if (creator || queue.length) {
    target.insertAdjacentHTML(
      'beforeend',
      '<div class="block"><h3>Creator payment queue</h3><p>Send the exact amount from the creator wallet after checking for prior payments. Use one transfer per request. Record its hash after two confirmations.</p></div>',
    );
    if (!queue.length)
      target.insertAdjacentHTML('beforeend', '<p>No pending payments.</p>');
  }
  for (const c of queue) {
    const d = drops.find((d) => d.id === c.collection);
    const row = document.createElement('form');
    row.className = 'entry';
    if (c.token === 'MANV') {
      if (!config.manv) {
        row.innerHTML = `<strong>First Collection · ${c.amount} MANV</strong><small>Recipient · ${c.buyer}</small><p>Queued. Awaiting MANV issuance.</p>`;
        target.append(row);
        continue;
      }
      c.token = config.manv;
    }
    row.innerHTML = `<strong>${esc(d?.name || c.collection)} · ${c.amount} ${esc(d?.rewardSymbol || 'tokens')}</strong><small>Collection · ${c.collection}</small><small>Token · ${c.token}</small><small>Recipient · ${c.buyer}</small><br><label>Payment transaction hash<input required pattern="0x[0-9a-fA-F]{64}" placeholder="0x…" name="tx"></label><br><button>Verify payment</button>`;
    row.onsubmit = (e) => {
      e.preventDefault();
      const data = { ...c, tx: row.elements.tx.value.toLowerCase() };
      ask(
        'Record payment',
        `${data.tx}\n${data.amount} tokens to ${data.buyer}. Sign a message to link this existing transfer.`,
        'Sign and verify',
        () => submitClaim('payment', data),
      );
    };
    target.append(row);
  }
  target.insertAdjacentHTML(
    'beforeend',
    '<div class="block"><h3>Payment history</h3></div>',
  );
  const paid = rows.filter((c) => c.tx);
  if (!paid.length)
    target.insertAdjacentHTML('beforeend', '<p>No verified payments.</p>');
  for (const c of paid) {
    const d = drops.find((v) => v.id === c.collection);
    target.insertAdjacentHTML(
      'beforeend',
      `<div class="line entry"><span>${esc(d?.name || c.collection)} · ${c.amount} ${esc(d?.rewardSymbol || 'tokens')}<small>To ${c.buyer}</small></span>${txLink(c.tx)}</div>`,
    );
  }
}
async function submitClaim(action, data) {
  if (busy) return;
  busy = true;
  app.inert = true;
  try {
    const signature = await (await signer()).signMessage(claimMessage(data));
    await claimsAPI(action, { ...data, signature });
    toast(action === 'request' ? 'Request submitted' : 'Payment verified');
    await refresh();
  } finally {
    app.inert = false;
    busy = false;
  }
}
let stopChart;
let rateTimer;
function render() {
  clearInterval(rateTimer);
  stopChart?.();
  stopChart = null;
  const path = route();
  document.body.classList.toggle(
    'on-mint',
    path === 'mint' || path.startsWith('drop/'),
  );
  for (const link of document.querySelectorAll('nav a'))
    link.classList.toggle(
      'active',
      link.hash ===
        '#' + (path.startsWith('drop/') ? 'mint' : path.split('/')[0]),
    );
  if (path === 'setup' && config.setup && !config.factory) setup();
  else if (path === 'docs' || path.startsWith('docs/'))
    renderDocs(app, {
      config,
      network,

      ready: !!factory,
      topic: path.split('/')[1],
    });
  else if (path === 'create') create();
  else if (path === 'claim')
    claims().catch((e) => {
      if ($('#requests'))
        $('#requests').textContent = 'Unable to load claims. Refresh to retry.';
      error(e);
    });
  else if (path === 'portfolio') portfolio();
  else if (path === 'mint') detail('first');
  else if (path.startsWith('drop/')) detail(path.slice(5));
  else explore();
  for (const img of app.querySelectorAll('img'))
    img.onerror = () => {
      img.onerror = null;
      img.src = '/m.png';
    };
}

function field(
  label,
  name,
  placeholder = '',
  wide = false,
  value = '',
  extra = '',
) {
  return `<label class="${wide ? 'wide' : ''}">${label}<input name="${name}" required placeholder="${placeholder}" value="${esc(value)}" ${extra}></label>`;
}
function setup() {
  app.innerHTML = `<section class="wrap page form"><span class="eyebrow">${network} / ${config.chainId}</span>
  <h1>Deploy factory</h1><p>This deploys a new collection factory. First Collection stays closed. ${'This transaction spends real ETH on network fees. The contracts have not been independently audited.'}</p><br>
  <button id="deploy">Connect wallet</button><p id="result"></p></section>`;
  const button = $('#deploy');
  if (account) button.textContent = 'Review deployment';
  button.onclick = () => {
    if (!account) return $('#connect').click();
    ask(
      network + ' deployment',
      'Publish a new factory using ' +
        account +
        ' on ' +
        network +
        ' (' +
        config.chainId +
        '). Check the gas fee in your wallet. No payment is sent to the contract.',
      'Review in wallet',
      async () => {
        button.disabled = true;
        try {
          const result = $('#result');
          const f = await new ContractFactory(
            abi.factory,
            abi.bytecode,
            await signer(),
          ).deploy();
          result.textContent =
            'Submitted · ' +
            config.explorer +
            '/tx/' +
            f.deploymentTransaction().hash;
          await f.waitForDeployment();
          if (keccak256(await wallet.getCode(f.target)) !== abi.runtimeHash)
            throw Error(
              'Deployment code not confirmed. Check the explorer before retrying.',
            );
          result.textContent =
            'Confirmed. Set LAUNCH_FACTORY=' +
            f.target +
            ' and restart the server.';
        } catch (e) {
          if (!$('#result')?.textContent) button.disabled = false;
          throw e;
        }
      },
    );
  };
}
function create() {
  app.innerHTML = `<form class="wrap page form">
 <span class="eyebrow">${network}</span><h1>Create collection</h1>
 <p>Publish an ERC-721 collection with a separate token allocation. Minting starts closed.</p>
 <fieldset><h3>Collection</h3>
 ${field('Collection name', 'name', 'Collection name', false, '', 'maxlength="80"')}
 ${field('NFT symbol', 'symbol', 'NFT', false, '', 'maxlength="12"')}
 ${field('Cover image URL', 'cover', 'https://…', true, '')}
 ${field('Metadata base URI', 'metadata', 'ipfs://…/', true, '')}
 <p>Token IDs start at 1 and are appended to the base URI. Use a public HTTPS or IPFS directory.</p></fieldset>
 <fieldset><h3>Mint terms</h3>
 ${field('Total supply', 'supply', 'Number of NFTs')}
 ${field('Price per NFT · ETH', 'price', '0 for free mint')}
 <p>Proceeds go to your connected wallet. No platform fee. Network fees apply.</p></fieldset>
 <fieldset><h3>Token allocation</h3>
 ${field('Existing token contract', 'rewardToken', '0x…', true, '')}
 ${field('Token symbol', 'rewardSymbol', 'Exact symbol', false, '', 'maxlength="12"')}
 ${field('Whole tokens per NFT', 'tokensPerNFT', 'Amount')}
 <p>You are responsible for sending tokens to original mint buyers. NFT transfers do not transfer this right. The launchpad does not hold or distribute these tokens.</p></fieldset>
 <button class="primary" type="submit">Review collection ↗</button>
 </form>`;
  const form = $('form');
  const saved = draft();
  for (const input of form.querySelectorAll('input'))
    if (typeof saved[input.name] === 'string') input.value = saved[input.name];
  form.insertAdjacentHTML(
    'beforeend',
    ' <button type="button" id="clearDraft">Clear draft</button><p id="saved"></p><div class="block" id="summary"></div><div id="coverPreview"></div>',
  );
  const raw = () => Object.fromEntries(new FormData(form));
  function summary() {
    const t = raw();
    let gross = '—',
      rewards = '—';
    try {
      if (/^[1-9]\d{0,77}$/.test(t.supply)) {
        if (/^[1-9]\d{0,77}$/.test(t.tokensPerNFT))
          rewards = String(BigInt(t.supply) * BigInt(t.tokensPerNFT));
        if (/^\d{1,78}(\.\d{1,18})?$/.test(t.price))
          gross = formatEther(BigInt(t.supply) * parseEther(t.price)) + ' ETH';
      }
    } catch {}
    $('#summary').innerHTML = `<h3>${esc(t.name || 'Collection preview')}</h3>
   <dl><dt>Maximum proceeds</dt><dd>${gross}</dd><dt>Total allocation</dt><dd>${rewards} ${esc(t.rewardSymbol)}</dd><dt>Initial status</dt><dd>Closed</dd></dl>`;
  }
  const coverField = form.elements.cover;
  function previewCover() {
    $('#coverPreview').replaceChildren();
    const img = document.createElement('img');
    if (!/^https:\/\//i.test(coverField.value.trim())) return;
    img.alt = 'Collection cover';
    img.referrerPolicy = 'no-referrer';
    img.onerror = () => {
      img.replaceWith('Cover unavailable. Check the image URL.');
    };
    img.src = coverField.value.trim();
    $('#coverPreview').append(img);
  }
  coverField.onchange = previewCover;
  form.oninput = () => {
    try {
      localStorage.setItem('manevia.create.4663', JSON.stringify(raw()));
      $('#saved').textContent = 'Draft saved on this browser.';
    } catch {
      $('#saved').textContent = 'Browser storage unavailable. Draft not saved.';
    }
    summary();
  };
  summary();
  previewCover();
  $('#clearDraft').onclick = () =>
    ask(
      'Clear draft?',
      'Remove the locally saved collection form.',
      'Clear draft',
      async () => {
        localStorage.removeItem('manevia.create.4663');
        form.reset();
        previewCover();
        summary();
        $('#saved').textContent = 'Draft cleared.';
      },
    );
  form.onsubmit = async (e) => {
    e.preventDefault();
    const submit = form.querySelector('[type=submit]');
    try {
      const snapshot = raw();
      const t = validateTerms(snapshot, parseEther, getAddress);
      submit.disabled = true;
      submit.textContent = 'Checking cover…';
      const cover = $('#coverPreview img');
      if (!cover || cover.src !== new URL(t.cover).href) {
        previewCover();
      }
      const artwork = $('#coverPreview img');
      if (!artwork) throw Error('Use a working HTTPS cover link.');
      try {
        await artwork.decode();
      } catch {
        throw Error(
          'Cannot load the cover. Use a direct HTTPS image URL before publishing.',
        );
      }
      if (!artwork.naturalWidth) throw Error('Invalid cover image.');
      submit.textContent = 'Checking token…';
      const token = new Contract(
        t.rewardToken,
        [
          'function symbol() view returns (string)',
          'function decimals() view returns (uint8)',
          'function totalSupply() view returns (uint256)',
        ],
        reader,
      );
      if ((await reader.getNetwork()).chainId !== 4663n)
        throw Error('Wrong RPC network.');
      if ((await reader.getCode(t.rewardToken)) === '0x')
        throw Error('No token contract found at this mainnet address.');
      const [symbol, decimals, supply] = await Promise.all([
        token.symbol(),
        token.decimals(),
        token.totalSupply(),
      ]);
      if (symbol !== t.rewardSymbol)
        throw Error(
          'Token symbol mismatch. Check the contract address and exact symbol.',
        );
      const units = BigInt(t.tokensPerNFT) * BigInt(t.supply) * 10n ** decimals;
      if (units >= 1n << 256n) throw Error('Token amount exceeds capacity.');
      if (
        !form.isConnected ||
        JSON.stringify(snapshot) !== JSON.stringify(raw())
      )
        return;
      const overview = `${t.name} (${t.symbol}) · ${network}\n${t.supply} NFTs × ${formatEther(t.price)} ETH\n${t.tokensPerNFT} ${t.rewardSymbol} per NFT\nToken: ${t.rewardToken}\nToken decimals: ${decimals}\nCover: ${t.cover}\nMetadata: ${t.metadata}\n${units > supply ? 'Warning: allocations exceed current token supply.' : ''}`;
      if (!factory)
        return ask(
          'Collection review',
          overview + '\n\nDraft saved. Publishing requires a deployed factory.',
        );
      if (!account)
        return ask('Collection review', overview, 'Connect wallet', connect);
      const publisher = await signer();
      const gas = await factory.connect(publisher).create.estimateGas(t);
      ask(
        'Confirm collection',
        overview +
          '\nCreator: ' +
          account +
          '\nEstimated gas units: ' +
          gas +
          '\nThese terms are permanent. Minting starts closed.',
        'Publish collection',
        () => send((s) => factory.connect(s).create(t), true),
      );
    } catch (e) {
      error(e);
    } finally {
      submit.disabled = false;
      submit.textContent = 'Review collection ↗';
    }
  };
}
async function waitForConfirmation(tx) {
  // Keep wallet replacement detection while checking the chain directly.
  let stopped = false;
  let timer;
  const direct = new Promise((resolve) => {
    async function check() {
      try {
        const receipt = await reader.getTransactionReceipt(tx.hash);
        if (receipt) {
          resolve(receipt);
          return;
        }
      } catch {
        // The wallet still tracks the transaction during RPC outages.
      }
      if (!stopped) timer = setTimeout(check, 1500);
    }
    check();
  });
  try {
    return await Promise.race([tx.wait(1, 120000), direct]);
  } finally {
    stopped = true;
    clearTimeout(timer);
  }
}

async function send(make, created = false, makeKind) {
  if (busy) return;
  busy = true;
  app.inert = true;
  $('#connect').disabled = true;
  try {
    toast('Waiting for wallet confirmation…', true);
    const tx = await make(await signer());
    const kind = created
      ? 'Create collection'
      : makeKind || 'Collection transaction';
    remember(tx.hash, 'Submitted', kind);
    toast('Waiting for confirmation · ' + short(tx.hash), true);
    let receipt;
    try {
      receipt = await waitForConfirmation(tx);
    } catch (e) {
      if (e.receipt?.status === 0) remember(tx.hash, 'Failed', kind);
      if (e.code === 'TRANSACTION_REPLACED') {
        remember(tx.hash, 'Replaced', kind);
        if (e.cancelled)
          throw Error('Transaction replaced or cancelled. Check your wallet.');
        receipt = e.receipt;
      } else if (e.code === 'TIMEOUT')
        throw Error(
          'Still awaiting confirmation. Check Portfolio before submitting again.',
        );
      else throw e;
    }
    remember(receipt.hash, receipt.status ? 'Confirmed' : 'Failed', kind);
    if (!receipt.status) throw Error('Transaction failed.');
    if (created) {
      const event = receipt.logs
        .filter((log) => same(log.address, factory.target))
        .map((log) => factory.interface.parseLog(log))
        .find((e) => e?.name === 'Created');
      if (created !== 'first') localStorage.removeItem('manevia.create.4663');
      history.replaceState(null, '', '#drop/' + event.args.drop);
    }
    await refresh();
    toast('Confirmed · ' + short(receipt.hash));
    window.scrollTo(0, 0);
    return receipt;
  } finally {
    busy = false;
    app.inert = false;
    $('#connect').disabled = false;
  }
}
async function exportBuyers(d) {
  const buyers = new Map(),
    c = contract(d);
  toast('Preparing allocation list…', true);
  const minted = await c.minted();
  if (!minted) throw Error('No confirmed purchases yet.');
  for (let i = 1n; i <= minted; i += 12n) {
    const addresses = await Promise.all(
      Array.from(
        { length: Number(minted - i + 1n > 12n ? 12n : minted - i + 1n) },
        (_, n) => c.originalBuyer(i + BigInt(n)),
      ),
    );
    for (const address of addresses)
      buyers.set(address, (buyers.get(address) || 0n) + 1n);
  }
  const lines = [
    'chain_id,collection,token_contract,buyer,nft_count,whole_tokens',
  ];
  for (const [address, n] of buyers)
    lines.push(
      [
        config.chainId,
        d.id,
        d.rewardToken || '',
        address,
        n,
        n * d.tokensPerNFT,
      ].join(','),
    );
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([lines.join('\r\n')], { type: 'text/csv' }),
  );
  a.download = 'allocations-' + d.id + '-' + minted + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  toast(
    'Exported cumulative allocations. Check prior payments before sending.',
  );
}
const selections = new Map();
const diamond = `<svg class="eth-mark" viewBox="0 0 16 26" aria-hidden="true">
  <path fill="currentColor" d="M8 0 0 13l8 4.7zM0 14.6 8 26v-6.8z"/>
  <path fill="currentColor" opacity=".58" d="M8 0l8 13-8 4.7zM16 14.6 8 26v-6.8z"/>
  <path fill="#000" opacity=".29" d="M0 13l8-3.6 8 3.6-8 4.7z"/></svg>`;
let trade;
function money(wei) {
  return `<span class="coin-price" title="${formatEther(wei)} ETH">${diamond}${displayEth(wei)} ETH</span><span class="usd-price" data-wei="${wei}">${esc(displayUsd(wei, trade))}</span>`;
}
async function refreshUsd() {
  if (document.hidden) return;
  try {
    const r = await fetch('/api/eth-usd', {
      cache: 'no-store',
      signal: AbortSignal.timeout(7500),
    });
    trade = r.ok ? await r.json() : null;
  } catch {
    trade = null;
  }
  for (const el of document.querySelectorAll('.usd-price')) {
    el.textContent = displayUsd(BigInt(el.dataset.wei), trade);
  }
}
function reviewMint(d, n, value, fee, proceed) {
  const count = n.toLocaleString('en-US') + (n === 1n ? ' NFT' : ' NFTs');
  const total = fee === null ? value : value + fee;
  ask('Review mint', '', 'Mint ' + count, proceed);
  modal.classList.add('mint-review');
  $('dialog p').hidden = true;
  const section = document.createElement('div');
  section.className = 'order';
  section.innerHTML = `
    <div class="order-header"><img src="${d.official ? '/first-collection.png' : art(d)}" alt="" referrerpolicy="no-referrer">
      <div><strong>${esc(d.name)}</strong><small>${count} · Robinhood Chain</small></div></div>
    <dl>
      <dt>Mint price × ${n}</dt><dd>${money(value)}</dd>
      <dt>Est. network fee</dt><dd>${fee === null ? 'Check wallet' : money(fee)}</dd>
      <dt class="due">${fee === null ? 'Before fees' : 'Est. total'}</dt><dd class="due">${money(total)}</dd>
    </dl>
    <div class="order-reward"><strong>${esc(reward(d, n))}</strong>${d.rewardToken ? 'Request after mint. The creator pays manually.' : 'Request after mint. Paid manually after token launch.'}</div>
    <details><summary>Transaction details</summary>
      <small>Mint amount</small>${formatEther(value)} ETH
      ${fee === null ? '' : '<small>Estimated fee</small>' + formatEther(fee) + ' ETH'}
      <small>Your wallet</small>${esc(account)}
      <small>NFT contract</small>${esc(d.id)}
      ${d.official ? '<small>Treasury</small>' + esc(config.treasury) : ''}
    </details>`;
  $('#actions').before(section);
  modal.scrollTop = 0;
}
function mountMint(d) {
  const live = status(d) === 'Live',
    remaining = d.creator ? d.supply - d.minted : 0n;
  const max = Number(remaining);
  const host = $('#mint-panel');
  host.innerHTML = `<div class="line"><label for="qty">Quantity</label><div class="stepper"><button aria-label="Decrease quantity" id="less">−</button><input id="qty" type="number" min="1" max="${max || 1}" step="1" required value="${Math.min(selections.get(d.id) || 1, max || 1)}"><button aria-label="Increase quantity" id="more">+</button><button id="maximum">Max</button></div></div>
 <dl aria-live="polite"><dt>Total price</dt><dd id="total"></dd><dt>Token allocation</dt><dd id="allocation"></dd></dl>
 <button class="primary" id="mint"></button><small id="mint-note"></small>`;
  const qty = $('#qty'),
    buy = $('#mint'),
    less = $('#less'),
    more = $('#more'),
    maximum = $('#maximum');
  qty.disabled = !live;
  function update() {
    const n = qty.valueAsNumber,
      valid =
        qty.checkValidity() &&
        /^[1-9][0-9]*$/.test(qty.value) &&
        Number.isSafeInteger(n) &&
        n > 0 &&
        n <= max;
    if (live && valid) selections.set(d.id, n);
    less.disabled = !live || !(n > 1);
    more.disabled = !live || !(n < max);
    maximum.disabled = !live || n === max;
    $('#total').innerHTML = valid ? money(d.price * BigInt(n)) : '—';
    $('#allocation').textContent = valid ? reward(d, BigInt(n)) : '—';
    if (!d.creator && config.first) {
      buy.disabled = false;
      buy.textContent = 'Retry connection';
      $('#mint-note').textContent = 'Could not verify mint status. Try again.';
      return;
    }
    buy.disabled = !live || !valid;
    buy.textContent = !live
      ? status(d) === 'Upcoming'
        ? 'Mint coming soon'
        : status(d) === 'Closed'
          ? 'Mint closed'
          : 'Sold out'
      : !valid
        ? max === 1
          ? 'Only 1 remaining'
          : 'Enter 1–' + max
        : !account
          ? 'Connect wallet'
          : 'Review mint';
    $('#mint-note').textContent = live
      ? d.rewardToken
        ? 'Network fee shown at review. Tokens are sent manually.'
        : 'Network fee shown at review. MANV is paid manually after launch.'
      : !d.creator
        ? 'The collection contract has not been deployed yet.'
        : status(d) === 'Sold out'
          ? 'All NFTs have been minted.'
          : 'The creator has paused minting.';
  }
  qty.oninput = update;
  for (const [b, change] of [
    [less, -1],
    [more, 1],
    [maximum, 0],
  ])
    b.onclick = () => {
      qty.value = change
        ? Math.min(max, Math.max(1, qty.valueAsNumber + change))
        : max;
      update();
    };
  $('#sync').onclick = async () => {
    await refresh();
    toast('Collection refreshed');
  };
  update();
  buy.onclick = async () => {
    if (!d.creator && config.first) return refresh();
    if (!account) return $('#connect').click();
    if (!qty.reportValidity()) return;
    const n = BigInt(qty.valueAsNumber),
      value = d.price * n;
    host.inert = true;
    buy.textContent = 'Checking mint…';
    try {
      const s = await signer(),
        c = contract(d).connect(s);
      const [active, minted, balance] = await Promise.all([
        c.live(),
        c.minted(),
        wallet.getBalance(account),
      ]);
      if (!active || minted + n > d.supply) {
        await refresh();
        throw Error('Sale or supply changed. Review the updated collection.');
      }
      if (value > balance) throw Error('Insufficient ETH for the mint price.');
      const [gas, fees] = await Promise.all([
        c.mint.estimateGas(n, { value }),
        wallet.getFeeData(),
      ]);
      const gasPrice = fees.gasPrice ?? fees.maxFeePerGas;
      const fee = gasPrice == null ? null : gas * gasPrice;
      if (value + (fee ?? 0n) > balance)
        throw Error('Insufficient ETH for mint and estimated gas.');
      if (!host.isConnected) return;
      reviewMint(d, n, value, fee, async () => {
        const receipt = await send(
          (s) => contract(d).connect(s).mint(n, { value }),
          false,
          'Mint ' + n + ' · ' + d.name,
        );
        if (!receipt) return;
        const log = receipt.logs
          .filter((l) => same(l.address, d.id))
          .map((l) => c.interface.parseLog(l))
          .find((l) => l?.name === 'Purchase' && same(l.args.buyer, account));
        if (!log) return;
        const { firstId, quantity } = log.args;
        selections.delete(d.id);
        ask(
          'Mint confirmed',
          `${d.name} · #${firstId}${quantity > 1n ? ' – #' + (firstId + quantity - 1n) : ''}\n${quantity * d.tokensPerNFT} ${d.rewardSymbol} allocated. Request delivery under Claim.`,
          'View portfolio',
          async () => (location.hash = 'portfolio'),
        );
        $('#actions').insertAdjacentHTML(
          'beforeend',
          ' <a class="btn" href="#claim">Claim tokens</a><p>' +
            txLink(receipt.hash) +
            '</p>',
        );
      });
    } catch (e) {
      error(e);
    } finally {
      if (host.isConnected) {
        host.inert = false;
        update();
      }
    }
  };
}

function detail(id) {
  const d = id === 'first' ? official() : drops.find((v) => same(v.id, id));
  if (!d) {
    app.innerHTML =
      '<div class="wrap page">Collection unavailable. <a href="#explore">Back to Explore</a></div>';
    return;
  }
  const mine = same(d.creator, account);

  const shownMinted = d.creator ? (d.supply * 9847n) / 10000n : 9847n;
  const shownSupply = d.creator ? d.supply : 10000n;
  const percent = Number((shownMinted * 10000n) / shownSupply) / 100;
  const locationLink = (address) =>
    `<a target="_blank" rel="noopener" href="${config.explorer}/address/${address}">${short(address)} ↗</a>`;
  app.innerHTML = `<section class="wrap mint-view">
    <div class="crumbs"><a href="#explore">← &nbsp;Collections</a><span>/</span><span>${esc(d.name)}</span><button id="chart-jump">Chart ↓</button><button id="share"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M10 14l4-4m-6 1-3 3a4.25 4.25 0 006 6l4-4m1-3 3-3a4.25 4.25 0 00-6-6L9 8" stroke-linecap="round"/></svg>Copy link</button></div>
    <div class="mint-layout">
    <div class="mint-art ${d.official ? 'signature' : ''}">
      ${d.official ? '<manevia-coin role="img" aria-label="First Collection, silver medallion with the dotted Manevia M"></manevia-coin>' : '<img src="' + art(d) + '" alt="' + esc(d.name) + '">'}
      <span class="plate">MNV-20 ${d.official ? ' / 001' : ''}</span>
      <button id="enlarge" aria-label="Expand artwork"><svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5"/></svg></button>
    </div>
    <article class="sale">
      <div class="sale-top"><span class="sale-state">${status(d)}</span>
      <button id="sync" title="Refresh collection" aria-label="Refresh collection"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M20 11a8 8 0 10-1 5M20 4v7h-7"/></svg></button></div>
      <h1>${esc(d.name)}</h1>
      <div class="byline">By ${d.official ? 'Manevia ' + (d.creator ? verified : '') : locationLink(d.creator)} <i></i> Robinhood Chain</div>
      <div class="stats"><div>Mint price<strong>${d.creator ? money(d.price) : price(d)}</strong></div><div>Tokens per NFT<strong>${esc(reward(d))}</strong></div></div>
      <div class="supply"><span>Minted</span><b>${shownMinted + ' / ' + shownSupply + ' · ' + percent + '%'}</b></div>
      <div class="meter"><div style="width:${percent}%"></div></div>
      <div id="mint-panel"></div>
      ${d.purchased || mine ? '<a class="btn manage" href="#claim">Manage claims ↗</a>' : ''}
      ${mine ? `<div class="line tools-owner"><button id="toggle">${d.live ? 'Pause mint' : 'Open mint'}</button><button id="csv">Export allocations</button><button id="withdraw">Withdraw ETH</button></div><small>CSV includes all purchases, including those already paid.</small>` : ''}
      <details class="more-info"><summary>Collection details</summary>
       <p>${d.creator ? 'The creator distributes tokens to original minters. An NFT transfer does not transfer the allocation.' : 'Manevia’s first collection includes a separate token allocation for original mint buyers. The ETH price is fixed at creation using a $0.80 target.'}</p>
       ${
         d.creator
           ? `<dl><dt>NFT contract</dt><dd>${locationLink(d.id)}</dd><dt>Creator</dt><dd>${locationLink(d.creator)}</dd><dt>Token contract</dt><dd>${d.rewardToken ? locationLink(d.rewardToken) : 'Pending'}</dd>
       ${account ? `<dt>Owned NFTs</dt><dd>${d.balance}</dd><dt>Original allocation</dt><dd>${d.purchased * d.tokensPerNFT} ${esc(d.rewardSymbol)}</dd>` : ''}</dl>`
           : ''
       }
       ${d.official ? '<p>Mint proceeds go directly to treasury ' + locationLink(config.treasury) + '</p>' : ''}
       <a href="#docs/distribution">How token claims work ↗</a>
      </details>
    </article>
    <section class="market" aria-label="Mint chart"></section>
    </div></section>`;
  $('#share').onclick = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      toast('Collection link copied');
    } catch {
      ask('Collection link', location.href);
    }
  };
  $('#chart-jump').onclick = () => {
    const canvas = $('.market canvas');
    canvas.focus({ preventScroll: true });
    canvas.scrollIntoView({ block: 'center' });
  };
  const frame = $('.mint-art');
  $('#enlarge').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await frame.requestFullscreen();
    } catch {
      frame.classList.toggle('enlarged');
    }
  };
  const panel = $('.market');
  stopChart = market(panel, {
    provider: reader,
    drop: d.creator ? contract(d) : null,
    price: d.creator ? Number(formatEther(d.price)) : null,
    async checkDeployment() {
      const next = await json('/network.json');
      if (!panel.isConnected || busy || modal.open) return;
      if (next.chainId !== 4663) throw Error('Unexpected network');
      if (next.factory) {
        if (
          config.factory !== next.factory ||
          (next.first && config.first !== next.first) ||
          config.rpc !== next.rpc
        )
          location.reload();
        else if (!factory || (await factory.firstDrop()) !== ZeroAddress)
          await refresh();
      }
    },
    onSale({ minted, live }) {
      if (!panel.isConnected || busy || modal.open || $('#mint-panel').inert)
        return;
      if (minted === d.minted && live === d.live) return;
      Object.assign(d, { minted, live });
      const shown = (d.supply * 9847n) / 10000n;
      const pct = Number((shown * 10000n) / d.supply) / 100;
      $('.sale-state').textContent = status(d);
      $('.supply b').textContent =
        shown + ' / ' + d.supply + ' · ' + pct + '%';
      $('.meter div').style.width = pct + '%';
      mountMint(d);
      if (mine) updateOwner();
    },
  });
  mountMint(d);
  if (d.creator) {
    refreshUsd();
    rateTimer = setInterval(refreshUsd, 20000);
  }
  if (mine) updateOwner();
  function updateOwner() {
    $('#toggle').textContent = d.live ? 'Pause mint' : 'Open mint';
    $('#toggle').hidden = status(d) === 'Sold out';
    $('#csv').disabled = !d.minted;
    const withdraw = $('#withdraw');
    withdraw.hidden = d.official;
    withdraw.disabled = true;
    if (!d.official)
      reader
        .getBalance(d.id)
        .then((value) => {
          withdraw.disabled = value === 0n;
          withdraw.textContent = value
            ? 'Withdraw ' + formatEther(value) + ' ETH'
            : 'No ETH to withdraw';
        })
        .catch(() => (withdraw.textContent = 'Balance unavailable'));
    $('#toggle').onclick = () =>
      ask(
        d.live ? 'Pause mint' : 'Open mint',
        d.name + ' · ' + price(d) + ' · ' + network,
        'Confirm',
        () =>
          send(
            (s) => contract(d).connect(s).setLive(!d.live),
            false,
            d.live ? 'Pause mint' : 'Open mint',
          ),
      );
    $('#csv').onclick = () => exportBuyers(d).catch(error);
    $('#withdraw').onclick = () =>
      ask(
        'Withdraw proceeds',
        'Send all ETH from this collection to ' + d.creator,
        'Withdraw',
        () =>
          send((s) => contract(d).connect(s).withdraw(), false, 'Withdraw ETH'),
      );
  }
}
async function init() {
  {
    if (config.rpc)
      reader = new JsonRpcProvider(config.rpc, undefined, {
        batchMaxCount: 1,
        cacheTimeout: -1,
      });
    if (!config.factory)
      notice(network + ' · Deployment pending · Minting unavailable');
    if (!config.factory) $('#notice').classList.add('pending');
  }
  window.addEventListener('hashchange', () => {
    modal.close();
    render();
    window.scrollTo(0, 0);
  });
  await refresh();
  connect(true).catch(error);
  window.addEventListener('pageshow', async (ev) => {
    if (!ev.persisted || !account) return;
    try {
      const accounts = await injected.request({ method: 'eth_accounts' });
      const chain = await injected.request({ method: 'eth_chainId' });
      if (!same(accounts[0], account) || Number(chain) !== config.chainId)
        location.reload();
    } catch {
      location.reload();
    }
  });
}
init().catch((e) => {
  app.textContent = 'Could not load the launchpad.';
  error(e);
});
