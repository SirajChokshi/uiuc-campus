// A split piece keeps nothing that was measured ahead for the whole one.
export function cutAhead(split) {
  return function (piece, ...rest) {
    if (!piece || piece instanceof ArrayBuffer || !('ahead' in piece || 'aheadRuns' in piece)) return split.call(this, piece, ...rest);
    const p = { ...piece };
    delete p.ahead; delete p.aheadRuns;
    return split.call(this, p, ...rest);
  };
}
