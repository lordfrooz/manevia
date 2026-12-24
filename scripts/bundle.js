import { build } from 'esbuild';

await build({
  entryPoints: ['scripts/wallet.js'],
  outfile: 'public/wallet.js',
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: 'es2022',
  minify: true,
  legalComments: 'eof',
  define: { 'process.env.NODE_ENV': '"production"' },
});
