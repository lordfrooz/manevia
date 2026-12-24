export function firstMetadata(path, base) {
  const match = /^\/metadata\/first\/(collection|[1-9]\d{0,3}|10000)$/.exec(
    path,
  );
  if (!match) return null;
  const site = new URL(base).origin;
  const image = site + '/first-collection.png';
  const link = site + '/#mint';
  if (match[1] === 'collection') {
    return {
      name: 'Manevia First Collection',
      description: '10,000 numbered Manevia medallions on Robinhood Chain.',
      image,
      featured_image: image,
      external_link: link,
    };
  }
  return {
    name: 'Manevia First Collection #' + match[1],
    description:
      'One of 10,000 Manevia medallions on Robinhood Chain. The separate MANV allocation belongs to the original minter and does not transfer with this NFT.',
    image,
    external_url: link,
    attributes: [
      { trait_type: 'Edition', value: 'First Collection' },
      { trait_type: 'Finish', value: 'Silver' },
    ],
  };
}

// The base URL is permanent once the creator signs. Check the public host,
// even when the operator is using the local setup page.
export async function checkMetadata(base, request = fetch) {
  const signal = AbortSignal.timeout(8000);
  const image = new URL('/first-collection.png', base).href;
  const options = { signal, redirect: 'error', cache: 'no-store' };
  await Promise.all(
    ['collection', '1', '10000'].map(async (id) => {
      const r = await request(base + id, options);
      if (
        !r.ok ||
        !r.headers.get('content-type')?.startsWith('application/json')
      )
        throw Error('Missing metadata');
      const actual = await r.json();
      const expected = firstMetadata('/metadata/first/' + id, base);
      if (actual.name !== expected.name || actual.image !== image)
        throw Error('Metadata mismatch');
    }),
  );
  const r = await request(image, options);
  if (!r.ok || !r.headers.get('content-type')?.startsWith('image/png'))
    throw Error('Missing artwork');
  const data = Buffer.from(await r.arrayBuffer());
  if (data.length < 24 || data.readUInt32BE(0) !== 0x89504e47)
    throw Error('Invalid artwork');
}
