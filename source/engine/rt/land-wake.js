


const LOADING = 1;

export const coming = (r) => !!r && (r.state === LOADING || !!r.waking);

function tex(t, p) {
  if (!coming(t)) return 0;
  let n = 0;
  if (p < t.prio) { t.prio = p; n++; }
  if (t.earlyBy && p < t.earlyBy.prio) { t.earlyBy.prio = p; n++; }
  return n;
}

export function hurryWaking(r, p, texs) {
  if (!r?.waking) return 0;
  if (r.type === 'tex') return tex(r, p);
  let n = 0;
  if (p < r.prio) { r.prio = p; n++; }
  for (const g of r.tex ?? []) n += tex(texs[g], p);
  return n;
}

export function hurryCell(c, p, texs, models) {
  let n = 0;
  for (const g of c.tex ?? []) n += tex(texs[g], p);
  for (const id of c.models ?? []) {
    const m = models[id];
    if (!m) continue;
    if (m.waking) n += hurryWaking(m, p, texs);
    else if (m.state === LOADING) for (const g of m.tex ?? []) n += tex(texs[g], p);
  }
  return n;
}
