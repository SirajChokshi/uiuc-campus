// yreed: light and colour of the plants along shores (reed, cattail, sedge, rush, iris and the prairie grass of
// meadow buffers), after the game's world/realism/water-edge-plants.ts.
//
// The ground baker (d-ground-shore.mjs) stores these clumps in one plain `shore.plant` material. It doubles their
// colour and cuts its blue to stand in for light through leaves, flattens the shading from root to tip, gives every
// clump of a species the same tones and casts no shadow. Lit as a hard surface, the blades look pale, yellow and flat.
// Here the game's colours and response come back at run time:
//   - a vertex hook undoes the baker's gain, restores the game's shading from root to tip, varies tone along the
//     shore and between blades, mutes and trims the flowers, slims seed heads, and varies blade length and lean per clump
//   - where a point lies across and along its blade is read back from the normals and the sway weight, for the
//     game's midrib and a few fine veins
//   - the response is the game's: diffuse light, light through the leaf and a weak sheen. Blades in open sun, seen
//     with the sun behind or beside the eye, take more and richer sunlight, to sit with the graded lawn around them
//   - clumps near the eye cast shadows into the nearest cascade, as the game's detailed clumps do, and an estimate
//     of the shade inside each clump darkens its foot and its far side
// Family and baked flags stay, so that boot surveys of the layer still hold.
// ?off=yreed3 (eng=off%3Dyreed3), ?off=yreed2, ?off=yreed or ?yreed=0 at load leaves the plants as baked. ?reed=sun:0.8,sky:1 sets constants.
import { layerSig } from '../mips.js';
import { tierOf } from './cost.js';

/** `param` that marks the material. Baked materials of family 0 leave the top byte clear. */
export const MARK = 0x5e000000;
/** The displace flag, with a mark in the bits that boot surveys ignore (first2-key.js). */
const FLAGS = 128 | (0x5e << 16);

export const REED = {
  gain: 1.0,     // reflectance over the game's colours
  sun: 0.85,     // direct light
  thru: 1.0,     // light through the leaf, relative to the game's
  sky: 0.6,      // sky light; the game gives these plants a mover's reduced fill
  deep: 0.12,    // share of sunlight estimated to reach the foot of a clump
  side: 0.7,     // how far the sunward side of a clump outshines the far side
  fleck: 0.35,   // strength of the shade single blades throw across others
  vein: 1.0,     // strength of midrib and veins
  vary: 1.0,     // variation of tone and brightness between blades
  sat: 0.9,      // saturation kept
  lift: 1.5,     // sunlight on blades seen with the sun behind or beside the eye
  liftBack: 1.1, // the same seen against the sun
  open: 0.25,    // share of that sunlight reaching the foot of a clump
  vivid: 1.2,    // saturation of that sunlight off green blades
  wrap: 0.3,     // share of it that reaches blades turned from the sun
  slim: 0.65,    // width kept by cattail and prairie seed heads
  petal: 0.8,    // size kept by flowers
  cast: 14,      // metres within which clumps cast shadows; 0 for none
};

/** What the baker multiplies colours by. */
const GLOW = [2.0, 1.9, 1.1];
/** The baker's instance tint averages 0.82 in linear light, the game's 1.0. */
const TINT = 1.22;

/**
 * Per species of `shore.plant<k>`: top of the near clump and half width of its body. `bloom` holds muted yellow and
 * violet flower colours; each flower keeps the one the baker gave it, mostly yellow. `cores` are the centres of
 * those flowers, or the feet of upright seed heads 0.2 tall at most, in the near clump.
 */
export const SPECIES = [
  { top: 1.385, wide: 0.45 }, // reed
  { top: 1.5, wide: 0.4, cores: [[-0.0604, 1.13, 0.1032], [-0.0217, 1.07, -0.0282], [0.0375, 1.19, 0.0295]] }, // cattail
  { top: 0.66, wide: 0.35 },  // sedge
  { top: 1.34, wide: 0.35 },  // rush
  { top: 0.87, wide: 0.35, bloom: [[0.36, 0.29, 0.1], [0.2, 0.17, 0.27]], cores: [[0.227, 0.831, -0.144]] }, // iris
  { top: 1.18, wide: 1.1, cores: [[0.3627, 0.95, 0.535], [0.6314, 0.97, -0.1111], [0.5803, 0.83, 0.1507]] }, // prairie
  { top: 1.03, wide: 1.0, bloom: [[0.4, 0.31, 0.1], [0.26, 0.18, 0.26]], // bloom
    cores: [[-0.443, 0.837, -0.372], [0.112, 0.944, 0.658], [0.232, 0.996, -0.4], [0.667, 0.896, -0.01], [-0.049, 0.757, 0.575], [0.492, 0.884, -0.312]] },
];

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toFixed(5)));
const v3 = (a) => `vec3f(${a.map(f).join(', ')})`;

/** Whether `m` is the baker's untextured shore plant material in the form this code reads. */
export const isReed = (m) => !!m && m.name === 'shore.plant' && (m.family ?? 'standard') === 'standard' && !m.param && m.flags === 66
  && !Object.values(m.tex ?? {}).some((t) => t >= 0) && (m.color ?? [1, 1, 1, 1]).every((c) => Math.abs(c - 1) < 1e-3);

/** Marks the material and lists the clump models. Returns { count, kinds, reach } or null. */
export function markReeds(app) {
  let count = 0, reach = 0;
  const kinds = [];
  for (const L of app?.layers ?? []) {
    const M = L?.materials;
    if (!M?.some(isReed)) continue;
    const P = app.mipsPlan?.layers?.[L.name], sig = P ? layerSig(L) : null;
    for (let i = 0; i < M.length; i++) if (isReed(M[i])) { M[i] = { ...M[i], param: MARK, flags: (M[i].flags | FLAGS) >>> 0 }; count++; }
    // A mip plan made for this layer still holds.
    if (sig) for (const q of [P, P.over]) if (q?.sig === sig) q.sig = layerSig(L);
    for (const m of L.models ?? []) {
      const k = /^shore\.plant(\d+)$/.exec(m?.name ?? '');
      if (!k || !Array.isArray(m.c) || !(m.r > 0)) continue;
      for (const l of m.levels ?? []) if (l?.far > 0 && l.far < 1e4) reach = Math.max(reach, l.far);
      // The vertex hook knows a model only by this height (engine-shade.js).
      const h = Math.max(m.c[1] + m.r * 0.6, 0.1), S = SPECIES[+k[1]];
      if (S && !kinds.some((q) => Math.abs(q.h - h) < 0.01)) kinds.push({ h, ...S });
    }
  }
  return count ? { count, kinds, reach: reach || 100 } : null;
}

const hash = (p) => `fn ${p}Hash(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }\n`;

/**
 * Vertex hook. It hands on reflectance in col.rgb, how far the point faces the sun in col.a, and in uv the place
 * across the blade (4 on petals, 8 on seed heads) and the place along it plus twice a number of the blade.
 */
export function reedVertex(K, kinds, reach) {
  const pick = kinds.map((S, i) => `${i ? 'else ' : ''}if (abs(v.height - ${f(S.h)}) < 0.005) { top = ${f(S.top)}; wide = ${f(S.wide)};${S.bloom ? ` b0 = ${v3(S.bloom[0])}; b1 = ${v3(S.bloom[1])};` : ''} }`).join('\n  ');
  // Offset that draws a vertex of a seed head or flower toward its core.
  const pull = kinds.filter((S) => S.cores).map((S) => {
    const one = (c) => S.bloom
      ? `{ let e = ${v3(c)} - p; if (dot(e, e) < 0.0081) { return e * (1.0 - ${K('petal')}); } }`
      : `{ let e = ${v3(c)} - p; if (dot(e.xz, e.xz) < 0.0006 && e.y < 0.0 && e.y > -0.22) { return vec3f(e.x, 0.0, e.z) * (1.0 - ${K('slim')}); } }`;
    return `  if (abs(h - ${f(S.h)}) < 0.005 && ${S.bloom ? '(bg > 0.8 || (rg > 1.2 && bg < 0.14))' : (S.top > 1.4 ? 'rg > 1.6' : 'rg > 1.24')}) { ${S.cores.map(one).join(' ')} }`;
  }).join('\n');
  return {
    reach: 0.3,
    wgsl: hash('yreedV') + /* wgsl */`
fn yreedPull(h: f32, p: vec3f, c: vec3f) -> vec3f {
  let rg = c.r / max(c.g, 1e-4); let bg = c.b / max(c.g, 1e-4);
${pull}
  return vec3f(0.0);
}
fn yreedVert(v: UVert) -> UVert {
  var o = v;
  let root = floor(v.origin.xz * 8.0);
  let h1 = yreedVHash(root); let h2 = yreedVHash(root.yx + 17.0);
  let own = yreedVHash(vec2f(f32(v.extra >> 8u), h1 * 251.0 + 3.0));
  let d = v.pos - v.origin;
  var e = d;
  let pull = yreedPull(v.height, v.local, v.col.rgb);
  if (any(pull != vec3f(0.0))) {
    // Into the world through the clump's turn and scale, read from where this vertex stands.
    let l2 = max(dot(v.local.xz, v.local.xz), 1e-6);
    let cs = dot(v.local.xz, d.xz) / l2; let sn = (v.local.x * d.z - v.local.z * d.x) / l2;
    e += vec3f(cs * pull.x - sn * pull.z, pull.y * d.y / max(v.local.y, 0.1), sn * pull.x + cs * pull.z);
  }
  // Each blade grows to its own length, each clump leans its own way, and clumps sink away toward their reach.
  let grow = 1.0 - smoothstep(${f(reach * 0.75)}, ${f(reach)}, distance(v.origin.xz, F.eye.xz));
  let lean = (vec2f(h2, h1) - 0.5) * 0.25 * d.y;
  o.pos = v.origin + vec3f(e.x + lean.x, e.y * mix(1.0, mix(0.88, 1.1, own), saturate(${K('vary')})), e.z + lean.y) * grow;
  if (v.shadow) { return o; }

  var top = v.height * 0.65; var wide = v.height * 0.25; var b0 = vec3f(0.0); var b1 = vec3f(0.0);
  ${pick}
  let y = max(v.local.y, 0.0);
  // The sway weight is the square of the way along the blade times the share of the clump's height.
  let w = f32(v.extra & 255u) / 255.0;
  let t = select(0.0, saturate(sqrt(w * top / max(y, 0.01))), y > 0.01);

  // The two edges of a blade lean their normals apart across it; the tip does not.
  let r = length(d.xz); let ow = d.xz / max(r, 1e-3);
  let across = v.n.xz / max(v.n.y, 0.2) * 0.75 - ow * 0.7;
  let edge = select(0.0, select(-1.0, 1.0, dot(across, vec2f(-ow.y, ow.x)) + 0.6 * dot(across, ow) > 0.0), dot(across, across) > 0.05);

  let c = max(v.col.rgb, vec3f(1e-4));
  let g = smoothstep(0.0, 0.65, t);
  let rg = c.r / c.g; let bg = c.b / c.g;
  // Whole drifts share a tone.
  let tone = sin(v.origin.x * 0.23 + sin(v.origin.z * 0.31) * 2.0) * 0.5 + 0.5;
  var alb = c / ${v3(GLOW)} * (mix(0.4, 1.1, g) / mix(0.65, 1.2, g) * ${f(TINT)});
  let green = 1.0 - smoothstep(1.1, 1.25, rg);
  let hue = (saturate(tone * 0.6 + own * 0.6 - 0.1) - 0.5) * 2.0 * green * ${K('vary')};
  alb *= vec3f(1.0 + 0.22 * hue, 1.0 + 0.06 * hue, 1.0 + 0.08 * hue) * (1.0 + (fract(own * 7.13) - 0.5) * 0.3 * ${K('vary')});
  let petal = b0.g > 0.0 && (bg > 0.8 || (rg > 1.2 && bg < 0.14));
  if (petal) { alb = select(b0, b1, bg > 0.8) * (0.85 + 0.25 * own); }
  alb = max(mix(vec3f(dot(alb, vec3f(0.2126, 0.7152, 0.0722))), alb, ${K('sat')}), vec3f(0.004)) * ${K('gain')};

  let L = F.sun.xz; let lh = L / max(length(L), 1e-3);
  let sc = clamp(d.y / max(y, 0.2), 0.5, 2.0);
  o.col = vec4f(alb, clamp(dot(d.xz, lh) / (wide * sc), -1.0, 1.0) * 0.5 + 0.5);
  let head = rg > 1.6 || (rg > 1.24 && (bg > 0.4 || (bg > 0.325 && c.g > 0.4)));
  o.uv = vec2f(select(select(edge, 8.0, head), 4.0, petal), min(t, 0.999) + 2.0 * floor(own * 63.0));
  return o;
}
`,
    body: `  if (v.param != ${MARK}u || !v.inst) { return v; }\n  return yreedVert(v);`,
  };
}

/** The response under sunlight `E` (visibility included) and irradiance `A`. Returns direct and indirect light. */
export function reedWGSL(K, low) {
  return /* wgsl */`
${low ? '' : `${hash('yreed')}fn yreedNoise(p: vec2f) -> f32 {
  let i = floor(p); var t = p - i; t = t * t * (3.0 - 2.0 * t);
  return mix(mix(yreedHash(i), yreedHash(i + vec2f(1.0, 0.0)), t.x), mix(yreedHash(i + vec2f(0.0, 1.0)), yreedHash(i + vec2f(1.0, 1.0)), t.x), t.y);
}`}
struct YreedL { d: vec3f, i: vec3f };
fn yreedLight(s: Surf, n: vec3f, V: vec3f, depth: f32, E: vec3f, A: vec3f) -> YreedL {
  let L = shU.sun.xyz;
  var alb = max(s.albedo, vec3f(0.0));
  let id = floor(s.uv.y * 0.5); let t = saturate(s.uv.y - id * 2.0);
  // How far the eye looks toward the sun.
  let ahead = dot(-V.xz, L.xz) / max(length(V.xz) * length(L.xz), 1e-3);
  // Flecks of sun under crowns and the edges of shadows keep the plainer response.
  let seen = smoothstep(0.25, 0.8, shLum(E) / max(shLum(shU.light.rgb), 1e-4));
  let front = (1.0 - smoothstep(0.2, 0.9, ahead)) * seen;
  var open = saturate(mix(mix(${K('deep')}, ${K('open')}, front), 1.0, smoothstep(0.0, 0.85, t)) * (1.0 + ${K('side')} * (s.ao - 0.5)));
  ${low ? '' : `let foot = depth * shU.eye.w;
  let near = 1.0 - smoothstep(0.006, 0.02, foot);
  if (near > 0.0) {
    if (s.uv.x < 2.0) {
      // The game's paler midrib, with fine veins along the blade and darker margins.
      let u = abs(s.uv.x);
      let grain = yreedNoise(vec2f(s.uv.x * 2.5 + id * 7.0, t * 4.0 + id * 3.0));
      let rib = 1.0 - smoothstep(0.0, 0.35, u);
      let veins = sin(s.uv.x * 14.0 + id) * (1.0 - smoothstep(0.002, 0.006, foot));
      alb *= 1.0 + (0.18 * rib + 0.08 * veins + 0.24 * (grain - 0.5) - 0.15 * smoothstep(0.6, 1.0, u)) * near * ${K('vein')};
    }
    // Shade of single blades crossing this one.
    open *= mix(1.0, 0.4 + 1.2 * smoothstep(0.25, 0.75, yreedNoise(vec2f(id * 3.7 + 41.0, t * 8.0 + s.uv.x * 0.3))), ${K('fleck')} * near);
  }`}
  let nl = saturate(dot(n, L));
  let b = saturate(-dot(V, L));
  let back = (b * b * b * 0.7 + 0.4) * ${K('thru')} * select(1.0, 0.5, s.uv.x > 6.0);
  let nh = saturate(dot(n, normalize(L + V))); let nh2 = nh * nh;
  // Sunlit blades keep pace with the lawn around them, whose light the grade adjusts. Only sunlight changes,
  // so plants in shade stay as dark as the bank they stand on.
  let green = select(0.0, shGreen(alb), s.uv.x < 2.0) * front;
  let lit = max(mix(vec3f(shLum(alb)), alb, 1.0 + (${K('vivid')} - 1.0) * green), vec3f(0.0));
  let face = mix(nl, max(nl, saturate(L.y) * 1.2), ${K('wrap')} * green);
  let gain = ${K('sun')} * mix(mix(1.0, ${K('liftBack')}, seen), ${K('lift')}, front);
  let D = E * ((lit * (face + vec3f(1.1, 1.05, 0.55) * back) + 0.012 * nh2 * nh2 * nl) * (open * gain / SH_PI));
  let I = max(A, vec3f(0.0)) * alb * (mix(0.4, 1.0, t) * ${K('sky')} / SH_PI);
  return YreedL(D, I);
}
`;
}

/**
 * Puts the response into shEval, fed by the stock lookups of sunlight and sky light, so that dapple, time of day
 * and weather reach these plants and no second copy of those lookups is compiled. Null when shEval has another shape.
 */
export function reedPatch(code, K, low = false) {
  const i = code.indexOf('fn shEval(');
  if (i < 0) return null;
  const j = code.indexOf('\n}\n', i);
  if (j < 0) return null;
  let e = code.slice(i, j);
  const nl = 'let nl = saturate(dot(n, L));', next = '  let r2 = rough * rough;';
  const air = /return ShOut\((\w+)\(col, rel, dist, tr\), tag\);/.exec(e)?.[1];
  const at = e.indexOf(next), amb = e.search(/(?:let|var) amb = /);
  if (!air || !e.includes(nl) || !e.includes('E = shU.light.rgb * (nl * vis);') || amb < 0 || at < amb) return null;
  const gate = `fam == 0u && s.param == ${MARK}u`;
  // With nl at 1 the lookup always runs and E is the sunlight arriving.
  e = e.replace(next, `  if (${gate}) { let yr = yreedLight(s, n, V, depth, E, amb.irr); return ShOut(${air}(yr.d + yr.i, rel, dist, tr), shMatte(SH_LEAF, 0.8 * yr.d.g / max(yr.d.g + yr.i.g, 1e-5))); }\n${next}`)
    .replace(nl, `let nl = select(saturate(dot(n, L)), 1.0, ${gate});`);
  return code.slice(0, i) + e + code.slice(j) + '\n' + reedWGSL(K, low);
}

/** Lets marked clumps near the eye cast into the nearest cascade, the one that keeps casters of any size. */
export function reedCull(src, cast) {
  const head = 'fn shadowTest(', site = 'if (!known) { ok = casts(c.mat); known = true; }\n    if (!ok) { break; }';
  if (!src.includes(site) || !src.includes(head)) return null;
  return src.replace(head, `fn yreedCasts(p: vec3f, v: u32) -> bool { return U.views[v].lim.x <= 0.0 && distance(p.xz, U.eye.xz) < ${f(cast)}; }
${head}`).replace(site, `if (!known) { ok = casts(c.mat); known = true; }
    if (!ok) { if (tab[T_MAT + c.mat * 4u + 3u].w != ${MARK}u) { break; } if (!yreedCasts(p, v)) { continue; } }`);
}

/** Adds the plugin to `plugs` before the engine is configured. */
export function install(app, ctx, plugs) {
  const Q = ctx.Q;
  if (!app.world?.district || Q.get('yreed') === '0' || app.without?.has('yreed') || Q.get('yreed2') === '0' || Q.get('yreed3') === '0') return;
  if (/(^|[+.,\s])(u-)?yreed[23]?($|[+.,\s])/.test(`${Q.get('off') ?? ''},${Q.get('without') ?? ''}`)) return;
  const R = markReeds(app);
  if (!R) return;
  const k = { ...REED };
  for (const kv of (Q.get('reed') ?? '').split(',')) { const [a, b] = kv.split(':'); if (Object.hasOwn(k, a) && b !== undefined && b !== '' && Number.isFinite(+b)) k[a] = +b; }
  const K = (n) => f(k[n]);
  const low = tierOf(Q, 'yreed') === 'low';
  const cast = low ? 0 : Math.max(0, k.cast);
  const state = { on: false, kinds: R.kinds.length, reach: R.reach, cast: 0 };
  plugs.push({
    name: 'yreed', sw: { on: true }, scenery: true,
    vertex: reedVertex(K, R.kinds, R.reach),
    patch(code) {
      const r = reedPatch(code, K, low);
      state.on = !!r;
      if (!r) console.warn('yreed: unfamiliar lighting code; shore plants keep the stock response');
      return r ?? code;
    },
    // The engine exists by the first resize, ahead of the renderer's culling shader.
    resize() {
      const E = ctx.engine;
      if (!cast || !state.on || !E?.cull || E.yreed) return;
      E.yreed = true;
      const cull = E.cull;
      E.cull = (src) => {
        const s = cull(src), r = reedCull(s, cast);
        if (r) state.cast = cast;
        return r ?? s;
      };
    },
    stats: () => state,
  });
}
