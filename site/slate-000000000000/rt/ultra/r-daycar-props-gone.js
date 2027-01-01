// Takes away the grounding under props that are knocked loose or hidden, and gives it back when they return.
// Spots carry no object keys, so each is matched to the instance it was baked from by where that instance rests:
// the same turn and mirroring, the same foot height, and a footprint that fits the model's bounds.
// A row of `all` holds x, y, z, radius, axis x, z, half x, z, column, row, flip, strength.

// Limits of bake/r-daycar-props-gen.mjs, in metres of the model.
const TOP = 2.2, WIDEST = 9, FOOT = 0.25, LOWEST = 0.18;
/** Slack for quantised records and coarser levels of detail. */
const SLACK = 0.15;

/** How badly the spot at row `w` fits instance I, or -1 when it cannot be I's. */
function misfit(all, w, I) {
  if ((all[w + 10] < 0) !== I.flip || all[w + 4] * I.ax + all[w + 5] * I.az < 0.9995) return -1;
  const dy = (all[w + 1] - I.y) / I.ky;
  if (dy < -0.01 || dy > FOOT + 0.01) return -1;
  const dx = all[w] - I.x, dz = all[w + 2] - I.z, B = I.box;
  if (!B) { const d = Math.hypot(dx, dz); return d < SLACK ? d : -1; }
  // Centre and half size of the spot in the model's frame.
  const cx = (dx * I.ax + dz * I.az) / I.kx, cz = ((dz * I.ax - dx * I.az) * (I.flip ? -1 : 1)) / I.kz;
  if (cx < B.lo[0] - SLACK || cx > B.hi[0] + SLACK || cz < B.lo[2] - SLACK || cz > B.hi[2] + SLACK) return -1;
  const hx = all[w + 6] / I.kx, hz = all[w + 7] / I.kz, tol = SLACK + 0.03 / Math.min(I.kx, I.kz);
  // The footprint is the model's margin inside the spot and lies within the model's bounds.
  const ex = (B.hi[0] - B.lo[0]) / 2, ez = (B.hi[2] - B.lo[2]) / 2;
  const need = Math.max(hx - ex + Math.abs(cx - B.lo[0] - ex), hz - ez + Math.abs(cz - B.lo[2] - ez));
  if (need > I.pad + tol || Math.min(hx, hz) < I.pad - tol) return -1;
  return Math.hypot(cx, cz) + Math.abs(dy - I.foot);
}

/** The instance at f[o] as the generator saw it, or null when it bakes no spot for such a one. */
function stand(f, o, box) {
  const kx = Math.hypot(f[o], f[o + 8]), ky = Math.hypot(f[o + 1], f[o + 5], f[o + 9]), kz = Math.hypot(f[o + 2], f[o + 10]);
  if (kx < 1e-3 || kz < 1e-3 || f[o + 5] < ky * 0.95) return null;
  const I = { x: f[o + 3], y: f[o + 7], z: f[o + 11], kx, ky, kz, ax: f[o] / kx, az: f[o + 8] / kx, flip: f[o] * f[o + 10] - f[o + 2] * f[o + 8] < 0, box, foot: 0, pad: 0, reach: SLACK };
  if (!box) return I;
  I.foot = Math.max(0, box.lo[1]);
  const H = box.hi[1] - I.foot;
  if (H < LOWEST - 0.03 || box.lo[1] > FOOT + SLACK) return null;
  I.pad = Math.min(1.1, 0.35 + 0.45 * Math.min(TOP, H));
  const far = (a) => Math.min(WIDEST, Math.max(Math.abs(box.lo[a]), Math.abs(box.hi[a])) + SLACK);
  I.reach = Math.hypot(far(0) * kx, far(2) * kz);
  return I;
}

/**
 * Follows `app.hiding`. `has(i)` is true while the prop of spot i is gone. Null where the engine hides nothing.
 */
export function goneSpots(app, M, all, ROW, tiles) {
  const H = app?.hiding;
  if (!H?.onChange || !H.stands) return null;
  const held = new Map(), off = new Map();

  const nearest = (I) => {
    let best = -1, least = Infinity;
    for (let ti = Math.floor((I.x - I.reach) / M.tile); ti <= Math.floor((I.x + I.reach) / M.tile); ti++)
      for (let tj = Math.floor((I.z - I.reach) / M.tile); tj <= Math.floor((I.z + I.reach) / M.tile); tj++) {
        const t = tiles.get(ti * 65536 + tj);
        if (!t) continue;
        for (let i = t[0]; i < t[0] + t[1]; i++) {
          const w = i * ROW;
          if (Math.abs(all[w] - I.x) > I.reach || Math.abs(all[w + 2] - I.z) > I.reach) continue;
          const d = misfit(all, w, I);
          if (d >= 0 && d < least) { least = d; best = i; }
        }
      }
    return best;
  };
  // Spots found stay off until the key returns, also after its geometry is unloaded.
  const take = (key) => H.stands(key, (f, o, box) => {
    const I = stand(f, o, box), i = I ? nearest(I) : -1;
    if (i < 0) return;
    let mine = held.get(key);
    if (!mine) held.set(key, (mine = new Set()));
    if (mine.has(i)) return;
    mine.add(i);
    off.set(i, (off.get(i) ?? 0) + 1);
  });
  const give = (key) => {
    for (const i of held.get(key) ?? []) { const n = off.get(i) - 1; if (n) off.set(i, n); else off.delete(i); }
    held.delete(key);
  };

  H.onChange((key, state) => (state === 'shown' ? give(key) : take(key)));
  H.onArrive(take);
  for (const key of H.goneKeys()) take(key);
  return {
    has: (i) => off.size > 0 && off.has(i),
    get count() { return off.size; },
  };
}
