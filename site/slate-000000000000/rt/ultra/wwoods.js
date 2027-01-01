// wwoods: response of the earthen woodland floor. r-mat adds it after its parts.
// The ground baker classes `ground.woods` as loose ground with the param of `ground.dirt`, so it takes the shared
// soil response. That response swings fourfold between sun behind and sun ahead and lays a grey sheen over ground
// seen against the sun, both of which the lawn shading this floor used to take held back. The floor gets a class of
// its own after the shared ones, with a weaker sheen and an evener diffuse lobe. A class, unlike a per-pixel
// reflectance, keeps the lean ground shader working.
// The material is found by name and marked at load in a spare bit of `param`. Data without such a floor gets no
// code and no class. ?wwoods=0 leaves out this and the hold in r-post-gi.
import { v3 } from '../shade-gpu.js';
import { layerSig } from '../mips.js';
import { CLASSES, classOf, tableRows, libWGSL } from './r-mat-lib.js';
import { cellNear, xtrailOn } from './xtrail.js';

export const WOODS = {
  f0: 0.008,   // face-on reflectance; below 0.02 the grazing sheen falls with it
  diff: 0.3,   // share of soil's rough-diffuse swing kept
  // The baker warms the texture to offset the sky sheen this takes away; part of that warmth comes back out.
  tint: [0.93, 0.98, 1.3],
};

/** Bit 19 of param; bits 17 and 18 are spoken for on water. */
export const MARK = 0x80000;

/** Whether `m` is the woodland floor classed as loose ground. */
export const isWoods = (m) => !!m && m.name === 'ground.woods' && (m.family === 'ground' || m.family === 2) && ((m.param ?? 0) & 255) === 5;

/** Whether the corrections for that floor apply to this data. */
export const woodsOn = (app, Q) => !!app?.world?.district && Q?.get('wwoods') !== '0' && (app.layers ?? []).some((L) => (L.materials ?? []).some(isWoods));

export function markWoods(layers, plan) {
  let count = 0;
  for (const L of layers ?? []) {
    const M = L.materials ?? [];
    if (!M.some(isWoods)) continue;
    const P = plan?.layers?.[L.name], sig = P ? layerSig(L) : null;
    for (let i = 0; i < M.length; i++) if (isWoods(M[i])) { M[i] = { ...M[i], param: (M[i].param | MARK) >>> 0 }; count++; }
    // A mip plan made for this layer still holds.
    if (sig) for (const q of [P, P.over]) if (q?.sig === sig) q.sig = layerSig(L);
  }
  return count;
}

/** The part r-mat runs after its own, or null. `classes` are appended to the shared table. */
export function woodsPart(ctx) {
  if (!woodsOn(ctx.app, ctx.Q)) return null;
  const count = markWoods(ctx.app.layers, ctx.app.mipsPlan);
  return {
    p: 'wwoods',
    classes: [{ ...classOf('soil'), name: 'litter', f0: WOODS.f0, diff: WOODS.diff }],
    wgsl: /* wgsl */`
fn wwoodsSurf(s: Surf) -> Surf {
  var o = s;
  matClass = ${CLASSES.length}u;
  o.albedo = s.albedo * ${v3(WOODS.tint)};
  o.rough = clamp(s.rough, 0.8, 1.0);
  return o;
}
`,
    hooks: { surface: `if ((s.family & 255u) != 2u || (s.param & ${MARK}u) == 0u || !${ctx.shared.mat.on}) { return s; }\nreturn wwoodsSurf(s);` },
    stats: () => count,
  };
}

/** The shared class table with `more` classes after it: its rows and the WGSL that reads them. */
export function withClasses(more) {
  const base = tableRows();
  if (!more.length) return { rows: base, lib: libWGSL };
  const n = CLASSES.length, rows = Float32Array.from([...base, ...more.flatMap((c) => [c.alb[0], c.alb[2], c.rough[0], c.rough[2], c.f0, c.metal, c.diff, c.sat, c.coat, c.sheen, c.micro, c.rough[1]])]);
  const all = n + more.length, f = (x) => { const t = String(+(+x).toPrecision(6)); return /[.e]/.test(t) ? t : t + '.0'; };
  const extra = Array.from({ length: more.length * 3 }, (_, i) => `, vec4f(${[...rows.subarray((n * 3 + i) * 4, (n * 3 + i + 1) * 4)].map(f).join(', ')})`).join('');
  const lib = (row) => libWGSL(row).replace(`return min(c, ${n - 1}u);`, `return min(c, ${all - 1}u);`)
    .replace(new RegExp(`const matTabK = array<vec4f, ${n * 3}>\\((.*?)\\)\\);`), (_, body) => `const matTabK = array<vec4f, ${all * 3}>(${body})${extra});`);
  return { rows, lib };
}

const REACH = 30, FADE = 60, GRID = 128;

/**
 * How near an eye at (x, z) stands to that floor, 0..1, from the spots shipped with its texture or else the cells
 * that use it. Without either it answers 1 everywhere and the frame alone decides.
 */
export function woodsNear(app, Q) {
  // Read by r-post-gi when it builds its chain, which follows this call.
  globalThis.xtrailSink = xtrailOn(Q);
  if (!woodsOn(app, Q)) return () => 0;
  const tight = xtrailOn(Q) && cellNear(app);
  if (tight) return tight;
  const spots = [];
  for (const L of app.layers) for (const m of L.materials ?? []) {
    if (!isWoods(m)) continue;
    const t = m.tex?.color, w = L.textures?.[t]?.where, n = spots.length;
    if (Array.isArray(w)) {
      const rows = Array.isArray(w[0]) ? w : Array.from({ length: Math.floor(w.length / 6) }, (_, i) => w.slice(i * 6, i * 6 + 6));
      // Spots of the coarser levels only repeat the fine ones.
      for (const s of rows) if (s?.length >= 4 && !(s[6] > 0) && [s[0], s[2], s[3]].every(Number.isFinite)) spots.push([s[0], s[2], s[3]]);
    }
    if (spots.length === n && t >= 0) for (const c of L.cells ?? []) if (c?.tex?.includes(t) && (c.size ?? 128) <= 256) spots.push([c.x, c.cz ?? c.z, (c.size ?? 128) * 0.7]);
  }
  if (!spots.length) return () => 1;
  const grid = new Map(), key = (i, j) => (i + 4096) * 8192 + j + 4096;
  for (const s of spots) {
    const r = s[2] + REACH + FADE;
    for (let i = Math.floor((s[0] - r) / GRID); i <= Math.floor((s[0] + r) / GRID); i++) for (let j = Math.floor((s[1] - r) / GRID); j <= Math.floor((s[1] + r) / GRID); j++) {
      const k = key(i, j); let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(s);
    }
  }
  return (x, z) => {
    let d = Infinity;
    for (const s of grid.get(key(Math.floor(x / GRID), Math.floor(z / GRID))) ?? []) d = Math.min(d, Math.hypot(s[0] - x, s[1] - z) - s[2]);
    const t = Math.min(1, Math.max(0, 1 - (d - REACH) / FADE));
    return t * t * (3 - 2 * t);
  };
}
