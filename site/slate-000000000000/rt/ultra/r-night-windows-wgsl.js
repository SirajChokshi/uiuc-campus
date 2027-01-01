// WGSL of lit windows: which rooms are lit, the colour of their lamps and what shows of them through the glass.
// Compilers inline every call, so each step below is written to be called from one place.

export const fl = (x) => { const s = String(+(+x).toPrecision(6)); return /[.e]/.test(s) ? s : s + '.0'; };

/** Levels in scene radiance, before rnGain, close to what the game's own glazing gives off. */
export const LOOK = {
  /** Mean radiance leaving a well lit room of a generated building. */
  room: 0.17,
  /** The same for upper windows of landmarks and modelled fronts. */
  upper: 0.24,
  /** Mean radiance of a lit shopfront. */
  shop: 0.25,
  /** Share of that light a closed shop keeps. */
  closed: 0.08,
  /** Gain on modelled interiors (family 100). */
  model: 1.0,
  /** Radiance of a white sign. */
  sign: 1.2,
  /** Gain on emission of materials. */
  glow: 1.0,
  /** Where authored emission of buildings starts to ease off. */
  top: 2.5,
  /** Gain on the light of garage decks, 1 as in the game. */
  deck: 1.0,
  /** Share of the daytime glass response left at full night. */
  keep: 0.2,
  /** Share of occupied rooms that show clearly. */
  shown: 0.5,
  /** Light left in the other occupied rooms. More than this reads as a milky veil on the glass. */
  dim: 0.02,
  /** Metres beyond which rooms behind upper windows show no interior. */
  reach: 45,
  /** Multiplier on the share of lit rooms. */
  busy: 1.0,
};

export const coreWGSL = (K, at, low) => /* wgsl */`
// Row 1: occupancy of office, home, shop, hall. Row 2: x dusk 0..1, y landmark occupancy, z evening hour 12..36, w gain.
fn rnwDusk() -> f32 { return ${at(2)}.x; }

/** One window as each family describes it. Lengths in metres: x along the wall, y up. */
struct RnwWin {
  uv: vec2f, cell: vec2f, mid: vec2f, hs: vec2f,
  ww: f32, grp: f32, recess: f32,
  seed: f32, lit: f32, lift: f32, coat: f32,
  k: u32, shape: u32, cont: bool,
  clear: f32,   // share of glass, or < 0 to work it out from the opening
  kind: u32,    // 0 facade, 1 landmark, 2 shop, 3 garage deck
  col: vec3f,   // light of a landmark or shop room
  mean: vec3f,
  r: vec3f,
  fit: vec4f, fitY: vec4f,
};

/** 0..1 for a light whose draw must lie under share, easing across the edge as share moves. */
fn rnwUnder(draw: f32, share: f32) -> f32 { return smoothstep(draw - 0.015, draw + 0.015, share * 1.03 - 0.015); }

/** Light of room id in a generated building, as materials/glazing.ts chooses it. w: 1 where the room shows clearly. */
fn rnwLamp(w: ptr<function, RnwWin>, id: vec2f, seed: f32) -> vec4f {
  let k = (*w).k;
  let home = select(0.0, 1.0, k == 1u);
  let share = saturate((*w).lit * ${at(1)}[k] * (1.0 + 0.1 * home) * ${fl(K.busy)});
  let so = fract(vec2f(seed * 0.1371, seed * 0.2913)) * 97.0;
  let b = shHash(so + 11.3);
  let r1 = shHash(id + so); let r2 = shHash(id * 1.37 + so.yx + 23.7);
  let z = shHash(vec2f(floor((id.x + id.y * home) / (3.0 - home)), id.y) + so + 5.1);
  var draw = select(r1.y, fract(id.x * 0.414 + id.y * 0.732 + b.x + r1.y * 0.2), k == 1u);
  if (fract(r1.z * 17.3 + r2.y * 3.1) < vec4f(0.6, 0.5, 0.7, 0.8)[k]) { draw = select(z.x, fract(floor((id.x + id.y) / 2.0) * 0.618 + id.y * 0.414 + b.y + z.x * 0.15), k == 1u); }
  let on = rnwUnder(draw, share) * smoothstep(0.05 + r1.z * 0.3, 0.3 + r1.z * 0.3, rnwDusk());
  (*w).r = vec3f(fract(r2.y * 7.13 + r1.x * 3.1), fract(r2.z * 5.3), fract(r1.z * 6.1 + r2.x));
  if (on <= 0.0) { return vec4f(0.0); }
  var c = mix(vec3f(1.0, 0.8, 0.6), vec3f(0.9, 0.95, 1.0), saturate(b.z * 1.2 + (r2.x - 0.5) * 0.5));
  if (k == 1u) { c = select(mix(vec3f(1.0, 0.68, 0.42), vec3f(1.0, 0.86, 0.7), min(mix(z.z, r2.x, 0.5) * 1.2, 1.0)), vec3f(0.86, 0.93, 1.0), z.z > 0.8); }
  else if (k == 2u && b.z < 0.5) { c = mix(vec3f(1.0, 0.68, 0.4), vec3f(1.0, 0.9, 0.7), min(mix(z.z, r2.x, 0.3) * 1.3, 1.0)); }
  c = mix(c, vec3f(1.0, 0.68, 0.4), select(0.6, 0.35, k >= 2u));
  c = max(mix(vec3f(shLum(c)), c, 1.3), vec3f(0.0));
  let shown = fract(id.x * 0.7549 + id.y * 0.5698 + b.z + r2.x * 0.35) < select(${fl(K.shown)}, 0.75, k >= 2u);
  let low = select(1.0, 0.65, r2.z < mix(0.12, 0.25, home) && k < 2u);
  return vec4f(c * (on * select(${fl(K.dim)}, mix(0.4, 1.15, fract(r1.x * 7.31)) * low, shown) * ${fl(K.room)}), select(0.0, 1.0, shown));
}

/** Soft light pooled from one side, as materials/glazing-behind.ts lays it. Mean near 1. */
fn rnwSoft(u: vec2f, r: vec3f, aspect: f32) -> f32 {
  let sx = select(mix(-0.15, 0.3, r.x * 2.0), mix(0.7, 1.15, r.x * 2.0 - 1.0), r.x > 0.5);
  let sy = select(mix(0.55, 1.1, r.y), mix(0.05, 0.4, fract(r.y * 7.7)), fract(r.z * 9.7) > 0.7);
  let near = saturate(1.0 - length(vec2f((u.x - sx) * aspect, u.y - sy)) / mix(1.05, 1.6, r.z));
  return mix(0.08, 1.0, near * (near * 0.6 + 0.4)) * 2.6;
}

${low ? '' : /* wgsl */`/** A plain room behind the glass: back and side walls, ceiling with fittings, floor and a desk. Mean near 1. */
fn rnwRoom(at: vec2f, hs: vec2f, sl: vec2f, r: vec3f, aa: f32) -> f32 {
  let hw = max(hs.x + 0.8, 1.6); let lo = -hs.y - 0.8; let hi = hs.y + 0.4; let deep = 3.5 + 2.0 * r.x;
  let s2 = select(sl, vec2f(1e-3), abs(sl) < vec2f(1e-3));
  let tx = (select(-hw, hw, s2.x > 0.0) - at.x) / s2.x;
  let ty = (select(lo, hi, s2.y > 0.0) - at.y) / s2.y;
  let t = max(min(min(tx, ty), deep), 0.0);
  let p = at + sl * t;
  let up = saturate((p.y - lo) / (hi - lo));
  var c = select(1.15, 0.8, tx < deep) * mix(0.6, 1.3, up);
  // A door or cabinet on the wall.
  c *= mix(0.55, 1.0, smoothstep(0.45, 0.45 + aa, abs(fract((p.x + t) / 3.1 + r.y) - 0.5) * 3.1 - select(0.0, 9.0, up > 0.75)));
  if (ty < min(tx, deep)) {
    let g = abs(fract(vec2f(p.x, t) / 2.2) - 0.5) * 2.2;
    c = select(0.45, mix(0.8, 3.0, saturate((0.35 - max(g.x * 0.7, g.y * 1.6)) / (aa * 3.0) + 0.5)), s2.y > 0.0);
  }
  let m = at + sl * (deep * 0.45);
  let desk = saturate((lo + 0.95 - m.y) / aa + 0.5) * step(0.25, fract(m.x / 2.6 + r.z)) * step(deep * 0.45, t);
  return mix(c, 0.4, desk);
}
`}
`;
