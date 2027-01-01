// Lets the landmark switch take a cell again after its load failed.
export function forgetting(apply) {
  const inner = (c, ...rest) => (c.forget ? undefined : apply(c, ...rest));
  inner.failed = apply.failed;
  return inner;
}

export function retrying(cells, run) {
  return (c, ...rest) => {
    const cell = cells.get(c.id);
    if (c.op === 'cover-fail') {
      if (cell && !cell.whole) cell.failed = true;
      return run(c, ...rest);
    }
    if (!cell || (c.op !== 'cell' && c.op !== 'uncell')) return run(c, ...rest);
    if (c.op === 'cell' && cell.failed && !cell.open) run({ op: 'uncell', id: c.id, forget: true });
    const out = run(c, ...rest);
    cell.open = c.op === 'cell' && !!c.more;
    return out;
  };
}
