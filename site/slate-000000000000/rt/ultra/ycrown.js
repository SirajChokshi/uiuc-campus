// Crown lighting after the game's own for its leaf sprays (nature/realism/trees-light.ts, trees-shading.ts and
// render/features/canopy). Sunlight off leaves is modest, and much of a crown's light is sunlight scattered through
// its masses, golden green and strongest on the side toward the sun. Sky light is held down and greyed, so shade
// stays green and sunlit leaves keep their colour.
//
// It takes the inputs the leaf shader of r-leaf-light-wgsl.js has gathered and replaces its response for crown
// meshes by day. Distant impostors, low sun and night keep the earlier response. Switch: c-trees-ycrown. `?trees=ycSun:1,...`
// tunes it.
//
// Trees taken from live (ycrown-live.js) are each fitted on their own, as the game fits its models: leaf colour is
// levelled and baked light is brought onto the scale of the kit. bake/ycrown-measure.mjs measures them into
// dapple.json; without that the `gi.albedo` of their materials serves. `look: false` in a tree's live settings
// leaves it alone, and `crown.tune` on the library index sets any of the constants below.
import { fromLive } from './ycrown-live.js';

export const YCROWN = {
  ycGain: 1.15,     // overall level
  ycSun: 1.0,       // sunlight off leaves, against the game's
  ycSide: 1.15,     // sunlight spread through lit masses
  ycThru: 1.2,      // sunlight through leaves
  ycGlow: 1.0,      // the same thrown forward toward the eye
  ycFront: 1.2,     // sunlight kept with the sun behind the eye
  ycFill: 1.8,      // sky light
  ycScatter: 1.0,   // sunlight scattered through the whole crown
  ycSat: 0.87,      // saturation of leaf colour
  ycLevel: 0.5,     // how far each leaf's colour is drawn toward the common level
  ycWarm: 1.05,     // red balance of leaf colour
  ycOpen: 0.8,      // exponent that brings baked sky visibility to the game's openness
  ycOpen0: 0.05,    // sky visibility taken as the heart of a crown
  ycOpen1: 0.8,     // and as its outside
  ycPass: 1.5,      // exponent on baked sunlight
  ycFine: 0.9,      // share of the shadow map's clump shadows
  ycGrain: 1.5,     // strength of the texture's own occlusion
  ycTilt: 1.3,      // strength of each leaf's own facing
  ycShade: 0.55,    // scattered light left where another tree or a building hides the sun
  ycEven: 0.85,     // exponent on the result about a middling leaf; below 1 eases contrast
  ycSheen: 0.3,     // sky mirrored by leaves
};

/** The game's constants (trees-light.ts). `cap` is the level of sky light at which half is kept; the game has 1.6. */
const C = {
  sun: 0.38, wrap: 0.05, deep: 0.25, cavity: 0.28, peak: 1.35,
  through: 0.3, glow: 1.2, soak: 0.15,
  fill: 0.65, cap: 3.0, inner: 0.3, outer: 1.15, zenith: 0.4,
  scatter: 1.25, away: 0.55, toward: 1.5, hollow: 0.25, exposed: 1.6, under: 0.3,
  side: 0.17, swrap: 0.5,
};
/** Sine of the sun's elevation over which this response takes over from the earlier one (7 to 14 degrees). */
const RISE = [0.12, 0.24];
const NIGHT = { inner: 0.45, outer: 1.2, zenith: 0.3 };
const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toFixed(5)));
const v3 = (a) => `vec3f(${a.map(f).join(', ')})`;

// ---- fitting to the trees at hand

/** What bake/ycrown-measure.mjs reads off the dtrees kit the response was fitted to. `grain` is the mean r-leaf-light-tex.mjs sets. */
export const KIT = { albedo: [0.056, 0.097, 0.025], sky: [0.071, 0.228, 0.612], sun: 0.299, grain: 0.8 };
/** Vertex occlusion of crowns without baked light, when none was measured. */
const AO = [0.35, 0.7, 0.96];
/**
 * How trees from live are levelled, after the game's render/features/canopy/crowns.ts. `light` and `chroma` are the
 * bands inside which a tree keeps its colour, as factors on the kit's mean. `curve` and `sun` are how far the
 * middle of its sky seen and its mean sunlight are moved to the kit's.
 */
export const LEVEL = { light: [0.9, 1.1], chroma: [0.95, 1.15], back: 0.7, gain: [0.6, 1.6], sat: [0.6, 1.15], curve: 1, sun: 1 };
/** Constants that differ where most trees come from live, whose sparser crowns show harsher light. */
const LIVE = { ycEven: 0.75, ycSun: 0.8 };

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const labF = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
/** CIELAB chroma of a linear colour. */
export function chromaOf([r, g, b]) {
  const x = labF((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = labF(0.2126 * r + 0.7152 * g + 0.0722 * b), z = labF((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return Math.hypot(500 * (x - y), 200 * (y - z));
}
const into = (x, [lo, hi]) => (clamp(x, lo, hi) / x) ** LEVEL.back;
/** 0..1 how clearly a colour is warm broadleaf green. */
const warmth = (c) => clamp((0.48 - c[2] / Math.max(c[1], 1e-3)) / 0.13, 0, 1) * clamp((c[1] / Math.max(c[0], 1e-3) - 1) / 0.2, 0, 1);

/** Gain on brightness and on saturation for one tree's foliage. */
export function levelLeaf(c) {
  const y = lum(c);
  if (!(y > 1e-3)) return { gain: 1, sat: 1 };
  const g = clamp(into(y / lum(KIT.albedo), LEVEL.light), ...LEVEL.gain);
  // Compared at the kit's brightness; Lab chroma grows a little slower than saturation.
  const s = lum(KIT.albedo) / y, C = Math.max(chromaOf(c.map((v) => v * s)), 1);
  const sat = clamp(into(C / chromaOf(KIT.albedo), LEVEL.chroma) ** 1.25, ...LEVEL.sat);
  return { gain: g, sat: 1 + (sat - 1) * warmth(c) };
}

const three = (a) => Array.isArray(a) && a.length >= 3 && [0, 1, 2].every((i) => Number.isFinite(a[i]) && a[i] >= 0);
const spread = (a) => three(a) && a[0] < a[1] && a[1] < a[2] && a[2] - a[0] > 0.08 && a[2] <= 1;
const within = (v, a, b) => (Number.isFinite(v) && v > a && v <= b ? v : 0);
const par = (m) => (m?.param ?? 0) >>> 0;
/** A drawn leaf material of a crown mesh. */
const isLeaf = (m) => { const p = par(m), mode = (p >>> 8) & 15; return ((p >>> 20) & 15) === 10 && mode >= 1 && mode <= 3 && !((m.flags ?? 0) & 16); };
const hasOrm = (m) => Number.isInteger(m.tex?.orm) && m.tex.orm >= 0;

/** Mean leaf colour of some materials from their `gi.albedo`, or null. */
function toldOf(mats) {
  const s = [0, 0, 0]; let n = 0;
  for (const m of mats) {
    const a = m.gi?.albedo; if (!three(a) || !(lum(a) > 1e-3)) continue;
    // r-leaf-light.mjs records the texture times the green of the material colour, without that colour's hue.
    const c = m.color ?? [1, 1, 1];
    for (let j = 0; j < 3; j++) s[j] += a[j] * (c[1] > 0 && c[j] >= 0 ? c[j] / c[1] : 1);
    n++;
  }
  return n ? s.map((v) => v / n) : null;
}

const liveIn = (L) => { const I = L?.trees?.lib?.index; return Array.isArray(I?.trees) ? I.trees.map((t) => [t, Array.isArray(t?.mats) && Number.isInteger(t.m0) ? fromLive(t, I) : null]) : []; };

/** What dtrees measured of the trees from live. Asked for only when there are such trees. */
export async function ycrownMeans(app) {
  if (!app?.get || !(app.layers ?? []).some((L) => liveIn(L).some(([, s]) => s))) return null;
  try { const r = await app.get('ultra/r-leaf-dapple/dapple.json'); return r.ok === false ? null : (await r.json()).ycrown ?? null; } catch { return null; }
}

/** Exponent that brings x to y, taken part of the way. */
const bend = (x, y, part) => clamp((Math.log(clamp(y, 0.02, 0.98)) / Math.log(clamp(x, 0.02, 0.98))) ** part, 0.5, 2);

/**
 * Fits the response to the crowns in `layers`. Trees of the kit keep the fitted constants. Each tree from live gets
 * its own gain, saturation and curves in `table`, keyed by material param.
 */
export function ycrownFit(layers, means = null, dressed = null) {
  const fit = { k: { ...YCROWN }, table: new Map(), plain: false, bare: false, ao: AO, measured: 0 };
  const by = new Map(), kit = new Set(), ao = [0, 0, 0], tune = {}; let na = 0, nl = 0, nk = 0;
  for (const L of Array.isArray(layers) ? layers : []) {
    const mats = Array.isArray(L?.materials) ? L.materials : [];
    for (const m of mats) if (isLeaf(m)) { if (!(par(m) & 16)) fit.plain = true; if (!hasOrm(m)) fit.bare = true; }
    const all = L?.trees?.lib?.index?.crown ?? {};
    for (const [n, v] of Object.entries(all.tune ?? {})) if (Object.hasOwn(YCROWN, n) && Number.isFinite(v)) tune[n] = v;
    const count = L?.trees?.stats?.count;
    for (const [t, s] of liveIn(L)) {
      if (!Array.isArray(t?.mats) || !Number.isInteger(t.m0)) continue;
      const own = mats.slice(t.m0, t.m0 + t.mats.length).filter(isLeaf), keys = own.map((m) => (par(m) & ~32) >>> 0);
      const w = own.length ? (count ? +count[t.id] || 0 : 1) : 0;
      if (!s || s.look === false) { nk += w; for (const key of keys) kit.add(key); continue; }
      nl += w;
      const got = means?.[t.id] ?? t.crown ?? {}, rec = { ...all, ...got };
      if (means?.[t.id]) fit.measured++;
      const col = three(rec.albedo) && lum(rec.albedo) > 1e-3 ? rec.albedo : toldOf(own);
      const e = { ...(col ? levelLeaf(col) : { gain: 1, sat: 1 }), sky: 1, sun: 1, grain: 1 };
      // yfoliage has already scaled these materials' colour; only the rest of the levelling is left.
      if (col && dressed) { const g = own.reduce((a, m) => a + (dressed.get(m) ?? 1), 0) / own.length; if (g !== 1) e.gain /= g; }
      if (spread(rec.sky)) e.sky = bend(rec.sky[1], KIT.sky[1], LEVEL.curve);
      if (within(rec.sun, 0.02, 0.98)) e.sun = bend(rec.sun, KIT.sun, LEVEL.sun);
      if (within(rec.grain, 0.2, 1)) e.grain = KIT.grain / rec.grain;
      if (spread(rec.ao)) { for (let i = 0; i < 3; i++) ao[i] += rec.ao[i]; na++; }
      for (const key of keys) { const l = by.get(key); if (l) l.push(e); else by.set(key, [e]); }
    }
  }
  for (const [key, l] of by) {
    if (kit.has(key)) continue; // A param shared with a kit tree keeps the kit's values.
    fit.table.set(key, Object.fromEntries(Object.keys(l[0]).map((n) => [n, +(l.reduce((a, e) => a + e[n], 0) / l.length).toFixed(3)])));
  }
  if (na) fit.ao = ao.map((v) => v / na);
  if (nl > nk) Object.assign(fit.k, LIVE);
  Object.assign(fit.k, tune);
  return fit;
}

// ---- shader

const body = (k, on) => /* wgsl */`
fn ycrownLeaf(s: Surf, n: vec3f, nc: vec3f, V: vec3f, dist: f32, depth: f32, a0: vec3f, sky: f32, sun: f32, grain: f32, sat: f32, E0: vec3f, rad: f32, high: bool) -> vec3f {
  let L = shU.sun.xyz;
  let sunL = shLum(shU.light.rgb);
  let skyL = max(shLum(shU.amb.rgb), 1e-4);
  let fillE = skyL * SH_PI;
  let day = smoothstep(-0.12, 0.1, L.y) * smoothstep(0.03, 0.12, skyL);
  let clear = day * smoothstep(0.1, 0.6, sunL / (fillE * 6.2));
  let form = 0.6 + 0.4 * day + 0.25 * (1.0 - clear) * day;
  let leafy = vec3f(1.0) + (vec3f(0.98, 1.01, 0.84) - 1.0) * day;
  let hue = clamp(shU.light.rgb / max(sunL, 1e-3), vec3f(0.5), vec3f(1.6));
  let sunny = vec3f(0.935, 1.01, 0.434) * (0.6 + 0.4 * hue);

  // Leaf colour, drawn partway toward the level the response was fitted to.
  let a1 = a0;
  let l0 = max(shLum(a1), 1e-3);
  let warmLeaf = saturate((0.48 - a1.b / max(a1.g, 1e-3)) / 0.13) * saturate((a1.g / max(a1.r, 1e-3) - 1.0) / 0.2);
  let level = pow(clamp(clamp(l0, 0.09, 0.11) / l0, 0.5, 2.0), ${k('ycLevel')} * 0.7);
  let col = max(mix(vec3f(l0), a1 * vec3f(${k('ycWarm')}, 1.0, 1.0), mix(1.0, ${k('ycSat')} * sat, warmLeaf)), vec3f(0.0)) * (level * ${k('ycGain')});

  let gr = max(1.0 + (grain - 1.0) * ${k('ycGrain')}, 0.3);
  let o = pow(saturate((sky - ${k('ycOpen0')}) / max(${k('ycOpen1')} - ${k('ycOpen0')}, 0.05)), ${k('ycOpen')});
  let thru = pow(saturate(sun), ${k('ycPass')});
  let rim = (1.0 - abs(dot(nc, V))) * smoothstep(0.2, 0.6, sky);

  let side = saturate(dot(nc, normalize(L * vec3f(1.0, 0.7, 1.0))) * 0.8 + 0.6);
  let reach = mix(${f(C.deep)}, 1.0, saturate(thru * 1.25)) * mix(${f(C.cavity)}, ${f(C.peak)}, saturate(o * 1.2));
  let through = mix(${f(C.soak)}, 1.0, thru) * (o * 0.5 + 0.55) * (rim * 0.8 + 0.6);
  let shape = mix(1.0, mix(mix(${f(NIGHT.inner)}, ${f(C.inner)}, day), mix(${f(NIGHT.outer)}, ${f(C.outer)}, day), o), form) * (nc.y * mix(${f(NIGHT.zenith)}, ${f(C.zenith)}, day) * form + 1.0);
  let li = shLum(E0);
  // Less of it reaches crowns hemmed in by others.
  let scatter = clamp(li / (fillE * 0.42), 0.2, 1.6) * fillE * clear * (0.9 + 0.1 * smoothstep(0.15, 0.4, L.y)) * ${f(C.scatter)} * ${k('ycScatter')}
    * mix(${f(C.away)}, ${f(C.toward)}, side) * mix(${f(C.hollow)}, ${f(C.exposed)}, o) * (saturate(-nc.y) * ${f(C.under)} + 1.0);

  let close = select(0.0, 1.0 - smoothstep(40.0, 120.0, dist), high);
  let g = normalize(nc + (n - nc) * (${k('ycTilt')} * close));
  let nl = dot(g, L);
  let cvl = dot(V, L);

  // Shadows. As in the game, the lookup moves sunward, further when looking into the sun.
  var vis = 1.0; var outer = 1.0;
  if (${on('shadow')} && sunL > 1e-3) {
    let path = rad * (1.0 - thru);
    let lift = path * (0.3 + 0.9 * smoothstep(-0.1, 0.5, -cvl)) + rad * 0.1 + 0.35;
    let gaps = leafGap(s.pos + L * lift, depth, select(0.0, 1.0 - smoothstep(27.0, 36.0, dist), high));
    let far = rad * 1.5 + 2.0;
    outer = 1.0 - dot(smoothstep(vec3f(far), vec3f(far + 2.5), gaps), vec3f(1.0 / 3.0));
    let own = dot(1.0 - smoothstep(vec3f(0.05), vec3f(0.6 + dist * 0.02), gaps), vec3f(1.0 / 3.0));
    vis = outer * mix(1.0, own, ${k('ycFine')} * (1.0 - smoothstep(80.0, 160.0, dist)));
  }

  let face = saturate((nl + ${f(C.wrap)}) / ${f(1 + C.wrap)}) * reach * ${f(C.sun)} * ${k('ycSun')};
  let spread = saturate((nl + ${f(C.swrap)}) / ${f(1 + C.swrap)}) * reach * day * ${f(C.side)} * ${k('ycSide')};
  let b = saturate(-cvl); let b2 = b * b;
  let bits = (s.param >> 12u) & 15u;
  let thin = select(clamp(0.1 * f32(bits), 0.3, 1.3), 0.9, bits == 0u) * (o * 0.6 + 0.5) * 1.1;
  let t = (saturate(0.4 - 0.6 * nl) * ${f(C.through)} * ${k('ycThru')} + b2 * b2 * ${f(C.glow)} * ${k('ycGlow')}) * through * thin;
  let lit = shU.light.rgb * col * (vec3f(1.05, 1.0, 0.7) * t + sunny * spread + vec3f(1.08, 0.97, 1.35) * face) * (vis * gr * mix(1.0, ${k('ycFront')}, saturate(cvl)) / SH_PI);

  let held = mix(1.0, ${f(C.fill)} * ${k('ycFill')} / (li / (fillE * ${f(C.cap)}) + 1.0), day);
  let ao = mix(0.6, 1.0, o);
  let skyC = mix(vec3f(li), E0, 1.0 - 0.65 * day) * leafy * (held * shape * ao);
  let sc = sunny * (scatter * mix(${k('ycShade')}, 1.0, outer) * mix(ao, 1.0, 0.45));
  let u = 1.0 - max(abs(dot(g, V)), 0.3); let u2 = u * u;
  let soft = col * (skyC + sc) * (gr / SH_PI) + mix(vec3f(li), E0, 0.5) * ((0.012 + 0.05 * u2 * u2) * ${k('ycSheen')} * o * gr / SH_PI);

  let sum = lit + soft; let l = max(shLum(sum), 1e-5);
  treesShare = shLum(lit) / l;
  // By day, contrast eases a little about a middling leaf.
  return sum * mix(1.0, pow(clamp(l / (fillE * 0.052), 0.1, 10.0), ${k('ycEven')} - 1.0), day);
}
`;

const f3 = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
const ONE = 'YcFit(vec4f(1.0), 1.0)';

/** Per-tree fit, found by material param. */
function tableWGSL(F) {
  if (!F.table.size) return '';
  const groups = new Map();
  for (const [key, e] of F.table) {
    const v = `YcFit(vec4f(${[e.gain, e.sat, e.sky, e.sun].map(f3).join(', ')}), ${f3(e.grain)})`;
    if (!groups.has(v)) groups.set(v, []);
    groups.get(v).push(`${key}u`);
  }
  return /* wgsl */`
/** k: gain, saturation, exponents on sky seen and on sunlight. g: scale on texture occlusion. */
struct YcFit { k: vec4f, g: f32 }
fn ycrownOf(p: u32) -> YcFit {
  switch (p & 0xffffffdfu) {
${[...groups].map(([v, ks]) => `    case ${ks.join(', ')}: { return ${v}; }`).join('\n')}
    default: { return ${ONE}; }
  }
}
`;
}

/** Brings what this crown's data holds onto the scale of the kit. `fitted`: the code already scales occlusion. */
function inputs(F, fitted) {
  const raw = 's.ao / max(m.tint.a, 0.05)';
  let code = '    var ycA = a0; var ycSky = sky; var ycSun = sun; var ycGrain = grain; var ycSat = 1.0;\n';
  if (F.table.size) code += `    let yc = ycrownOf(s.param);
    ycA *= yc.k.x; ycSat = yc.k.y; ycSky = pow(max(sky, 1e-4), yc.k.z); ycSun = pow(max(sun, 1e-5), yc.k.w);
${fitted ? '' : `    if (yc.g != 1.0) { ycGrain = clamp(${raw} * yc.g * 1.25, 0.45, 1.3); }\n`}`;
  // A material without an ORM texture leaves its occlusion at exactly 1.
  if (F.bare) code += `    if (abs(${raw} - 1.0) < 0.002) { ycGrain = 1.0; }\n`;
  if (F.plain) code += `    if ((s.param & 16u) == 0u || !m.ok) {
      // No baked light: vertex occlusion stands for sky seen, and a ball of foliage for the path of sunlight.
      let ao = select(s.ao, m.tint.a, m.ok);
      let q = ${v3(F.ao)}; let w = ${v3(KIT.sky)};
      ycSky = clamp(select(w.y + (ao - q.y) * (w.z - w.y) / (q.z - q.y), w.y + (ao - q.y) * (w.y - w.x) / (q.y - q.x), ao < q.y), 0.06, 1.0);
      let bb = dot(nc * 0.8, L);
      ycSun = saturate(exp(-max(sqrt(max(bb * bb + 0.36, 0.0)) - bb, 0.0) * 1.3) * pow(min(ycSky / 0.6, 1.2), 0.8));
      ycGrain = 1.0;
    }\n`;
  return code;
}

const NEEDS = ['let high = ', 'let L = shU.sun.xyz;', 'let mode = ', 'let rad = ', 'let m = uMat();', 'let nc = ', 'var a0 = ', 'var sky: f32; var sun: f32; var grain = 1.0;', 'var A: vec4f;'];

/** Puts the response into the leaf shader. Unfamiliar code is returned as it is. */
export function ycrownWGSL(code, k, on, gate, F = ycrownFit([])) {
  const fn = code.indexOf('fn treesLeaf(');
  const a = fn < 0 ? -1 : code.indexOf('  let lean = n - nc;', fn);
  if (a < 0 || !code.includes('fn leafGap(')) return code;
  const head = code.slice(fn, a);
  if (!NEEDS.every((s) => head.includes(s))) return code;
  // Another edit of the leaf shader (yfoliage) may have scaled texture occlusion per tree already.
  const fitted = head.includes('let yf = '), end = '  return D + I;\n}', z = code.indexOf(end, a);
  if (z < 0) return code;
  return tableWGSL(F) + body(k, on) + code.slice(0, a) + `  var ycOut = vec3f(0.0); var ycMix = 0.0; var ycShare = 0.0;
  if (${gate} && mode < 4u) {
    ycMix = smoothstep(${f(RISE[0])}, ${f(RISE[1])}, L.y);
    if (ycMix > 0.0) {
${inputs(F, fitted)}    ycOut = ycrownLeaf(s, n, nc, V, dist, depth, ycA / ${k('refl')}, ycSky, ycSun, ycGrain, ycSat, max(A.rgb, vec3f(0.0)), rad, high);
    if (ycMix >= 1.0) { return ycOut; }
    ycShare = treesShare;
    }
  }
` + code.slice(a, z) + `  if (ycMix > 0.0) { treesShare = mix(treesShare, ycShare, ycMix); return mix(D + I, ycOut, ycMix); }
` + code.slice(z);
}
