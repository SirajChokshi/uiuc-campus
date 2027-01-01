// Whether the finest level of a building can draw its walls now. While it is hidden or its pipelines are missing,
// the coarser level stays drawn.

// The same reads as countOf() and infoOf() of hide-lean.js, which some builds lack. Neither expands a lean record.
const countOf = (P, k) => (P.was ? P.was[0][k] : P.was === null ? P.rec[k * 16 + 5] : P.count ? P.count[k] : 1);
const infoOf = (P, k) => (P.was ? P.was[1][k] : P.was === null ? P.rec[k * 16 + 13] : P.info ? P.info[k] : 0);

const off = (P, k) => !!P.isC?.[k] || !countOf(P, k) || (!!P.rec && (P.rec[k * 16 + 5] === 0 || (P.rec[k * 16 + 13] & 3) === 3));

/** Whether the pipeline of one surface can draw. */
function solid(S, pipes, info, mat) {
  const [opaque, cut, fade, blend] = pipes, fast = S.E?.fast, pass = info & 3;
  if (pass === 3) return true;
  if (pass === 2) return !!blend;
  if (pass === 1) return (fast?.fadeOf ? fast.fadeOf(mat, 1, cut, fade) : cut ? 2 : 1) !== 1;
  return !!(fast?.solidOf ? fast.solidOf(mat, (info >>> 24) - 1, opaque) : opaque);
}

/** Whether some wall of level `l` is visible and every visible surface of it can draw. */
export function canDraw(app, l) {
  const H = app.renderer?.hide;
  if (!H?.kept) return true;
  const S = app.coverFadeSetup, pipes = S?.st?.on && S.R?.pipes ? S.R.pipes() : null, seen = new Set();
  let any = false, known = false;
  for (const p of l.parts) {
    const P = H.kept(p.P.id);
    if (!P) continue;
    known = true;
    const r = pipes && S.recs?.get(p.P.id);
    const ks = p.s ? p.s.k : p.k, at = p.s ? p.at : 0, n = p.s ? p.n : ks.length;
    for (let j = 0; j < n; j++) {
      const k = ks[at + j];
      if ((infoOf(P, k) & 3) === 3 || off(P, k)) continue;
      any = true;
      if (!r) break;
      const key = r.mat[k] * 128 + (r.info[k] & 3) * 32 + (r.info[k] >>> 24);
      if (seen.has(key)) continue;
      seen.add(key);
      if (!solid(S, pipes, r.info[k], r.mat[k])) return false;
    }
  }
  return any || !known;
}

/** Whether the finer level of a landmark switch can draw its walls now. */
export function switchDraws(app, s) {
  // The fading switch keeps no list of its pieces, and the cover rule has already looked at them.
  if (!s.fineL) return true;
  const H = app.renderer?.hide;
  let any = false;
  for (const p of s.fineL) {
    const P = p.P, n = P.nc ?? P.cf.length / 16;
    if (p.id !== undefined && H?.piece && H.piece(p.id) !== P) return false;
    if (p.id !== undefined && app.cover?.solid && !app.cover.solid(p.id, Array.from({ length: n }, (_, k) => k))) return false;
    for (let k = 0; k < n && !any; k++) any = !off(P, k);
  }
  return any;
}
