// Fine regular patterns on generated walls, and how each is filtered before it aliases.
// Measured from the maps of the shared wall library.

/**
 * Library cladding with a fine repeat: [periods per tile, 1 when they run up the wall, mean cavity, mean relief
 * light from the left and from the right, mean lean of the normal up the wall].
 */
export const CLAD = {
  mat_siding_vinyl_lap: [16, 1, 0.865, 0.904, 0.954, 0.069],
  mat_siding_dutch_lap: [16, 1, 0.921, 0.91, 0.958, 0.067],
  mat_siding_fiber_cement: [10, 1, 0.872, 0.956, 0.978, 0.023],
  mat_shake_scan_weathered: [8, 1, 0.851, 0.96, 0.972, 0.064],
  mat_metal_rib_panel: [8, 0, 0.707, 0.884, 0.945, 0],
  mat_siding_batten_wall: [6, 0, 0.761, 0.949, 0.974, 0],
};
export const CLAD_ROW = 8;

/** Rows for every surface of the table, found through the materials that use them, or null when none is listed. */
export function cladRows(layers, count) {
  const L = (layers ?? []).find((l) => l.name === 'u-facade');
  const rows = new Float32Array(Math.max(1, count) * CLAD_ROW);
  let any = false;
  for (const m of L?.materials ?? []) {
    const c = CLAD[m?.surface];
    if (!c) continue;
    const f = m.family, id = f >= 145 && f <= 149 ? m.param & 0xffff : (f === 'facade' || f === 1) && m.cutoff >= 100 ? m.cutoff - 100 : -1;
    if (!(id >= 0 && id < count)) continue;
    rows.set(c, id * CLAD_ROW); any = true;
  }
  return any ? rows : null;
}

/** The wall table and its description with cladding filtering added. ?wribs=0 leaves cladding unfiltered. */
export function calmTable(P, meta, table) {
  if (P.Q?.get('wribs') === '0') return { meta, table };
  const clad = cladRows(P.app.layers, meta.surfaces ?? 0);
  if (!clad) return { meta, table };
  const all = new Uint8Array(table.byteLength + clad.byteLength);
  all.set(new Uint8Array(table)); all.set(new Uint8Array(clad.buffer), table.byteLength);
  return { meta: { ...meta, clad: table.byteLength / 4 }, table: all.buffer };
}
