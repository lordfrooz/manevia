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
