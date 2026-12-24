import Onboard from '@web3-onboard/core';
import injectedModule from '@web3-onboard/injected-wallets';
import coinbase from '@web3-onboard/coinbase';
import fox from '@web3-onboard/injected-wallets/dist/icons/metamask.js';

const install = {
  'Trust Wallet': 'https://trustwallet.com/download',
  'OKX Wallet': 'https://www.okx.com/download',
  'Rabby Wallet': 'https://rabby.io',
};
function unavailable({ label }) {
  const url = encodeURIComponent(location.href);
  const mobile = matchMedia('(pointer: coarse), (max-width: 767px)').matches;
  if (mobile && location.protocol === 'https:') {
    const link =
      label === 'Trust Wallet'
        ? 'https://link.trustwallet.com/open_url?coin_id=60&amp;url=' + url
        : label === 'OKX Wallet'
          ? 'https://www.okx.com/download?deeplink=' +
            encodeURIComponent('okx://wallet/dapp/url?dappUrl=' + url)
          : null;
    if (link)
      return (
        '<a href="' +
        link +
        '">Open Manevia in ' +
        label +
        '</a> and connect from the wallet browser.'
      );
  }
  if (mobile)
    return 'Open the published site in the browser inside your wallet. Localhost only works on this device.';
  return install[label]
    ? '<a href="' +
        install[label] +
        '" target="_blank" rel="noopener">Install ' +
        label +
        '</a> or enable the extension, then reload.'
    : 'Enable your wallet and reload.';
}
export function walletKit(config) {
  const id = '0x' + config.chainId.toString(16);
  const injected = injectedModule();
  const extras = injectedModule({
    disable6963Support: true,
    displayUnavailable: Object.keys(install),
    walletUnavailableMessage: unavailable,
  });
  const sdk = {
    label: 'MetaMask',
    getIcon: async () => fox,
    async getInterface() {
      const { createEVMClient } = await import('@metamask/connect-evm');
      const client = await createEVMClient({
        dapp: {
          name: 'Manevia',
          url: location.origin,
          iconUrl: location.origin + '/m.png',
        },
        api: { supportedNetworks: { [id]: config.publicRpc } },
        analytics: { enabled: false },
        skipAutoAnnounce: true,
        ui: { preferExtension: true, showInstallModal: false },
      });
      const p = client.getProvider();
      return {
        provider: {
          request: (args) =>
            args.method === 'eth_requestAccounts'
              ? client.connect({ chainIds: [id] }).then((r) => r.accounts)
              : p.request(args),
          on: p.on.bind(p),
          removeListener: p.removeListener.bind(p),
          disconnect: () => client.disconnect(),
        },
      };
    },
  };
  const base = coinbase({
    supportedWalletType: 'eoaOnly',
    reloadOnDisconnect: false,
  });
  let restoring = false;
  const localLabels = new Set();
  const all = (helpers) => {
    const list = injected(helpers);
    for (const item of extras(helpers)) {
      if (
        Object.hasOwn(install, item.label) &&
        !list.some((w) => w.label === item.label)
      )
        list.push(item);
    }
    if (!list.some((w) => w.label === 'MetaMask')) list.unshift(sdk);
    if (!list.some((w) => w.label === 'Coinbase Wallet'))
      list.splice(1, 0, base(helpers));
    return list.map((item) => {
      if (item === sdk || item.label === 'Coinbase Wallet') return item;
      localLabels.add(item.label);
      return {
        ...item,
        async getInterface(...args) {
          const api = await item.getInterface(...args);
          if (!restoring) return api;
          const provider = new Proxy(api.provider, {
            get(target, key) {
              if (key === 'request')
                return (args) =>
                  target.request(
                    restoring && args.method === 'eth_requestAccounts'
                      ? { method: 'eth_accounts' }
                      : args,
                  );
              const value = Reflect.get(target, key, target);
              return typeof value === 'function' ? value.bind(target) : value;
            },
          });
          return { ...api, provider };
        },
      };
    });
  };
  const kit = Onboard({
    wallets: [all],
    chains: [
      {
        id,
        token: 'ETH',
        label: 'Robinhood Chain',
        rpcUrl: config.publicRpc,
        blockExplorerUrl: config.explorer,
      },
    ],
    appMetadata: {
      name: 'Manevia',
      description: 'NFT launchpad on Robinhood Chain',
      logo: location.origin + '/m.png',
    },
    theme: {
      '--w3o-background-color': '#101010',
      '--w3o-foreground-color': '#1b1b1b',
      '--w3o-border-color': '#383838',
      '--w3o-action-color': '#cdcdcd',
      '--w3o-text-color': '#f6f6f6',
      '--w3o-font-family': 'Arial, sans-serif',
    },
    disableFontDownload: true,
    accountCenter: { desktop: { enabled: false }, mobile: { enabled: false } },
    connect: {
      showSidebar: false,
      removeWhereIsMyWalletWarning: true,
      removeIDontHaveAWalletInfoLink: true,
    },
    notify: { enabled: false },
  });
  const root = document.querySelector('onboard-v2')?.shadowRoot;
  if (root) {
    const style = document.createElement('style');
    style.textContent =
      '@media(max-width:767px){.wallets-container.wallets-container{flex-wrap:wrap;justify-content:center;max-height:60dvh;overflow-y:auto;padding-bottom:max(16px,env(safe-area-inset-bottom))}}';
    root.append(style);
  }
  return {
    ...kit,
    async restore(label) {
      if (!localLabels.has(label)) return [];
      restoring = true;
      try {
        return await kit.connectWallet({
          autoSelect: { label, disableModals: true },
        });
      } finally {
        restoring = false;
      }
    },
  };
}
