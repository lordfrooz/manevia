// Canonical message signed by the minter or the creator. No allowance or transaction.
export function claimMessage(c) {
  return [
    'Manevia / ' +
      (c.tx ? 'Record creator payment' : 'Request token allocation'),
    'Robinhood Chain 4663',
    'Factory ' + c.factory,
    'Collection ' + c.collection,
    'Token ' + c.token,
    'Creator ' + c.creator,
    'Buyer ' + c.buyer,
    'Whole tokens ' + c.amount,
    'Previously paid ' + c.previous,
    ...(c.tx ? ['Transaction ' + c.tx] : []),
    'This signature does not authorize spending.',
  ].join('\n');
}
