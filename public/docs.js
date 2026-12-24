const pages = {
  overview: [
    'Overview',
    'How Manevia works',
    `
    <p>Manevia lets creators publish NFT collections with a separate token allocation. Anyone with a compatible wallet can create a collection.</p>
    <h2>What you receive</h2>
    <p>A confirmed mint sends an ERC-721 NFT to your wallet. The collection also records how many NFTs you originally minted. That count determines the token allocation.</p>
    <h2>What MNV-20 means here</h2>
    <p>MNV-20 is Manevia’s name for this model. The creator distributes the tokens separately. The NFT does not automatically convert to tokens, and the contract provides no trading pool or liquidity guarantee.</p>
    <h2>First Collection</h2><p>The 10,000 NFTs have a $0.80 launch target. The creator reviews a Coinbase ETH/USD quote at creation and fixes the ETH price for the sale. The USD equivalent can change. Each payment goes to the First Collection treasury. Each original mint earns a right to request 1,000 MANV through this site. The creator pays manually after issuance. The NFT contract does not hold or distribute MANV. Community collections may have similar names. Compare contract addresses before minting.</p>
    <a class="btn" href="#explore">Explore collections ↗</a>`,
  ],
  mint: [
    'Mint an NFT',
    'Mint an NFT',
    `
    <p>Connect a compatible EVM wallet. Choose a wallet in Web3 Onboard. On mobile, use the wallet app or its built-in browser. Your wallet must support Robinhood Chain. On mainnet, mint payments and network fees use real ETH.</p>
    <p>First Collection uses a shared silver medallion image with a unique serial number in each NFT name. The site hosts the image, collection metadata and individual token records. Marketplace indexing may take time after minting.</p>
    <ol><li>Connect your wallet and check the network shown in the header.</li>
    <li>Open a live collection. Check the creator, NFT contract, token address, price and allocation per NFT.</li>
    <li>Choose up to 20 NFTs per transaction, subject to remaining supply. Review the total and your wallet’s fee estimate.</li>
    <li>Confirm in your wallet. Check the transaction receipt before retrying. Open Portfolio to see current ownership and original purchases.</li></ol>
    <h2>Reading the mint chart</h2><p>The chart counts Purchase events on Robinhood Chain. Price shows the primary ETH price per NFT. Volume counts ETH spent on mints before gas. Mints counts NFTs, including free mints. Secondary trades and token prices are excluded. With no purchases the chart stays empty. Visible tabs check for updates every 12 seconds.</p>
    <h2>Why is minting unavailable?</h2><p>Upcoming collections have no open sale. Creators can pause a sale, and sold-out collections cannot mint more. A failed transaction can still incur a network fee.</p>`,
  ],
  create: [
    'Create a collection',
    'Publish a collection',
    `
    <p>Connect the wallet that will manage the sale and receive its ETH. The creator address and collection terms are fixed at deployment.</p>
    <h2>Prepare the assets</h2><p>Provide a name, NFT symbol, HTTPS cover and a metadata directory ending in a slash. The contract appends each token ID starting at 1. For example, <code>ipfs://CID/1</code> must resolve to the first metadata file.</p>
    <h2>Define your token</h2><p>Enter an existing token contract on this network, its exact symbol and a whole-token amount per NFT. The factory checks the symbol. It does not issue or fund your token.</p>
    <h2>Start the sale</h2><p>Set supply and ETH price, review and publish. Sales start closed. Open the collection from Portfolio to start or pause minting, export allocations or withdraw proceeds. Only the creator can change the sale state or withdraw ETH. Manevia charges no platform fee in this version.</p>
    <a href="#create" class="btn">Create collection ↗</a>`,
  ],
  distribution: [
    'Token distribution',
    'Token distribution',
    `
    <p>The original minting wallet keeps its allocation after an NFT transfer. A secondary buyer receives the NFT. Its original allocation stays with the minter.</p>
    <h2>Example</h2><p>If you mint three NFTs with 80 tokens each, your recorded allocation is 240 tokens. Selling one NFT leaves two NFTs in your wallet and the same original allocation.</p>
    <h2>Creator checklist</h2><ol><li>Review the creator payment queue on Claim. Export the cumulative CSV from your collection for reconciliation. Check the chain, collection address and token contract.</li><li>Reconcile earlier payments by wallet. CSV quantities are whole tokens. Account for token decimals when sending base units.</li><li>Send the exact requested amount, retain the receipt and register its hash under Claim. Do not resend an earlier payment to clear a pending request. The CSV does not subtract previous transfers.</li></ol>
    <p>Portfolio shows original mints and the payment status recorded by Manevia. First Collection accepts requests before MANV issuance. Payments can be verified once the token address is registered. Open Claim and sign a request with the original mint wallet. This message does not authorize spending. Only one request may be pending per wallet and collection. The creator pays manually from the creator address after the request, then signs a message linking the transaction hash. Manevia checks the token, sender, buyer, amount and two confirmations. Each payment needs its own transaction. A verified transfer appears in Payment history. Delivery depends on the creator.</p>`,
  ],
  network: ['Network & contracts', 'Network & contracts', ''],
};
export function renderDocs(app, { config, network, ready, topic }) {
  const current = Object.hasOwn(pages, topic) ? topic : 'overview';
  const [, title, body] = pages[current];
  const address = (a) =>
    a
      ? '<a target="_blank" rel="noopener" href="' +
        config.explorer +
        '/address/' +
        a +
        '">' +
        a +
        ' ↗</a>'
      : 'Pending';
  const networkInfo = `<dl><dt>Network</dt><dd>${network}</dd><dt>Chain ID</dt><dd>${config.chainId}</dd>
    <dt>Gas token</dt><dd>ETH</dd><dt>Public RPC</dt><dd>${config.publicRpc}</dd>
    <dt>Factory</dt><dd>${address(config.factory)}</dd><dt>First Collection</dt><dd>${address(config.first)}</dd>
    <dt>Factory status</dt><dd>${!config.factory ? 'Deployment pending' : ready ? 'Bytecode matched' : 'Unavailable'}</dd></dl>
    <p>A matching build does not imply an independent audit. Only sign a transaction after checking the network and contract.</p>
    <a href="${config.explorer}" target="_blank" rel="noopener">Block explorer ↗</a> ·
    <a href="https://docs.robinhood.com/chain/deploy-smart-contracts/" target="_blank" rel="noopener">Robinhood Chain docs ↗</a>`;
  app.innerHTML = `<section class="wrap page docs"><div class="topics"><span class="eyebrow">Manevia Docs</span>
    ${Object.entries(pages)
      .map(
        ([key, [name]]) =>
          '<a href="#docs/' +
          key +
          '" ' +
          (key === current ? 'aria-current="page"' : '') +
          '>' +
          name +
          '</a>',
      )
      .join('')}</div>
    <article><h1>${title}</h1>${body || networkInfo}</article></section>`;
}
