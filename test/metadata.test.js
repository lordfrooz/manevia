import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { firstMetadata, checkMetadata } from '../src/metadata.js';
import { launchNetwork } from '../src/network.js';

const base = launchNetwork({}, true).metadata;
test('First Collection uses canonical URLs and a real PNG for OpenSea', async () => {
  const png = await readFile('public/first-collection.png');
  const info = await sharp(png).metadata();
  assert.equal(info.format, 'png');
  assert.equal(info.width, 1600);
  assert.equal(info.height, 1600);
  const request = async (url) =>
    url.endsWith('.png')
      ? new Response(png, { headers: { 'content-type': 'image/png' } })
      : Response.json(firstMetadata(new URL(url).pathname, base));
  await checkMetadata(base, request);
  const m = firstMetadata('/metadata/first/1', base);
  assert.equal(m.image, 'https://manevia.xyz/first-collection.png');
  assert.equal(m.external_url, 'https://manevia.xyz/#mint');
  for (const id of ['0', '01', '10001', '1/', '../'])
    assert.equal(firstMetadata('/metadata/first/' + id, base), null);
  await assert.rejects(
    checkMetadata(base, async () => new Response('404', { status: 404 })),
  );
  await assert.rejects(
    checkMetadata(base, async () =>
      Response.json({ ...m, image: 'http://localhost/logo.png' }),
    ),
  );
});
