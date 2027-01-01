// Hurries what a landing needs of models and textures kept from before (homehop-keep.js).
//
// A kept model that is wanted again stays live while its textures load. Hurrying only what is loading left those
// textures at the priority they were first asked with. The reader holds such reads back during a landing, so the
// cell waited until the landing gave up.

const LOADING = 1;

/** Whether `r` is on its way: loading, or kept and waking. */
export const coming = (r) => !!r && (r.state === LOADING || !!r.waking);

function tex(t, p) {
  if (!coming(t)) return 0;
  let n = 0;
  if (p < t.prio) { t.prio = p; n++; }
  if (t.earlyBy && p < t.earlyBy.prio) { t.earlyBy.prio = p; n++; }
  return n;
}

/** Gives waking model or texture `r`, and the textures it waits for, priority `p`. Returns how many it raised. */
export function hurryWaking(r, p, texs) {
  if (!r?.waking) return 0;
  if (r.type === 'tex') return tex(r, p);
  let n = 0;
  if (p < r.prio) { r.prio = p; n++; }
  for (const g of r.tex ?? []) n += tex(texs[g], p);
  return n;
}

/** Hurries the waking models and textures of cell `c`. */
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
