import solc from 'solc';
import fs from 'node:fs';
import { keccak256 } from 'ethers';
const source = 'Launchpad.sol';
const input = {
  language: 'Solidity',
  sources: {
    [source]: { content: fs.readFileSync('contracts/' + source, 'utf8') },
  },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: 'shanghai',
    outputSelection: {
      '*': {
        '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'],
      },
    },
  },
};
input.sources['Sample.sol'] = {
  content: fs.readFileSync('test/Sample.sol', 'utf8'),
};
const result = JSON.parse(
  solc.compile(JSON.stringify(input), {
    import(path) {
      return { contents: fs.readFileSync('node_modules/' + path, 'utf8') };
    },
  }),
);
for (const e of result.errors || []) {
  console.error(e.formattedMessage);
  if (e.severity === 'error') process.exitCode = 1;
}
if (!process.exitCode) {
  const { Launchpad, Drop, FirstCollection } = result.contracts[source];
  fs.writeFileSync(
    'public/contracts.json',
    JSON.stringify({
      factory: Launchpad.abi,
      // Launchpad deployed before the per-transaction cap was removed.
      legacyRuntimeHash: '0xeab8eceb25b16e2b0e30ecbc85567e749621ced0113fc92e783f206c9596ddc6',
      runtimeHash: keccak256('0x' + Launchpad.evm.deployedBytecode.object),
      drop: Drop.abi,
      first: FirstCollection.abi,
      bytecode: '0x' + Launchpad.evm.bytecode.object,
    }),
  );
  fs.writeFileSync(
    'test/sample.bytecode',
    '0x' + result.contracts['Sample.sol'].Sample.evm.bytecode.object,
  );
  if (Launchpad.evm.deployedBytecode.object.length > 24576 * 2)
    throw Error('Factory too large');

  fs.writeFileSync(
    'test/reward.bytecode',
    '0x' + result.contracts['Sample.sol'].TestReward.evm.bytecode.object,
  );
  console.log('Built Launchpad, FirstCollection and Drop');
}
