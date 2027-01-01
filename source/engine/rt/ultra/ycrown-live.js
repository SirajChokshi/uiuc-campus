

const obj = (v) => (v && typeof v === 'object' ? v : {});

export function fromLive(t, index) {
  if (!t) return null;
  const P = obj(index?.place), said = [P.live, obj(P.trees?.[t.id]).live, obj(t.leaf).live].filter((v) => v !== undefined);
  return said.at(-1) ? Object.assign({}, ...said.map(obj)) : null;
}
