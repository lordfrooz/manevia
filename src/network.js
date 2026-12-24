import { getAddress, ZeroAddress } from 'ethers';

function address(value) {
  if (!value) return '';
  const a = getAddress(value);
  if (a === ZeroAddress) throw Error('Invalid launch address');
  return a;
}

export function launchNetwork(env, production) {
  const chainId = Number(env.LAUNCH_CHAIN || '4663');
  if (chainId !== 4663)
    throw Error('Only Robinhood Mainnet (4663) is supported.');
  const local = !production && env.BIND_HOST === '127.0.0.1';
  const factory = address(env.LAUNCH_FACTORY);
  const first = address(env.FIRST_DROP);
  if (first && !factory) throw Error('FIRST_DROP requires LAUNCH_FACTORY');
  const publicRpc = 'https://rpc.mainnet.chain.robinhood.com';
  const rpc = env.PUBLIC_RPC_URL || publicRpc;
  if (new URL(rpc).protocol !== 'https:') throw Error('Use an HTTPS RPC');
  return {
    chainId,
    manv: address(env.MANV_TOKEN),
    manvPerNFT: '1000',
    metadata: 'https://manevia.xyz/metadata/first/',
    treasury: '0x81A3ACbe12604199977c5744B7fF29DEC197f85a',
    factory,
    first,
    rpc,
    publicRpc,
    explorer: 'https://robinhoodchain.blockscout.com',
    setup: local && env.LOCAL_SETUP === '1' && !factory,
  };
}
