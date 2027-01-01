// xtrail: worn dirt tracks and a less even woodland floor.
//
// Tracks. The ground baker lays unpaved ways as decals: a core strip of even opacity between two feathered edges.
// On two-rut farm tracks each edge fades over 0.3 m and the baked fade uses the middle third of that, so ruts run
// dead straight. The broad mottling and relief of the game's trails shader are dropped, and the stock dielectric
// sheen greys the earth. Here edges take the core's scan, laid in world space on both so that no seam shows. The
// fade wanders over the whole width of the edge, grass creeps into the sides of ruts, and dirt and verge get
// mottling, stronger grain and less sheen. This holds on the layers the game lays ways on. Edges of other wear
// that share those materials get the game's own fade.
//
// Floor. The baked woodland floor holds smooth patches of turf and earth in one 10 m repeat. Here the two
// interleave in tufts, clumps vary in tone and shade sunlight, and a slow drift hides the repeat.
//
// gc-wgeo lights decals apart from surface hooks. Where it is present the track code runs only if gc-wgeo takes
// it (WGEO_TRAIL).
//
// It also tightens where wwoods counts an eye as near woods. ?xtrail=0 leaves all of this out.
import { layerSig } from '../mips.js';

export const TRAIL = {
  /** Gains on the baked colour. The baker dims the verge to 0.62 / 0.66 / 0.62; both make up for the sheen taken off. */
  dirt: [1.2, 1.18, 1.16],
  verge: [1.75, 1.62, 1.9],
  calm: [0.2, 0.2],  // chroma taken out of dirt and verge, which the lost sheen used to mute
  sheen: 0.55,    // share of the stock dielectric sheen kept
  wander: 0.36,   // how far the fade moves across an edge, as a share of its width
  creep: 0.55,    // most opacity grass takes from the sides of ruts
  mottle: 0.14,   // swing of tone over a metre or two
  grain: 1.5,     // contrast added to the scan
  clod: 1.0,      // contrast of the scan read again at a coarser scale
  thin: 0.15,     // most opacity the verge gives up in worn patches
  reach: 80,      // metres over which the detail fades out
};

export const FLOOR = {
  mix: 0.65,      // share of tufts of turf in earth and of earth in turf
  bare: 0.12,     // shift toward earth
  clump: 0.22,    // swing of tone across clumps
  relief: 0.3,    // swing of sunlight across clumps
  grain: 0.6,     // contrast added to the scan
  drift: 0.14,    // swing of tone over tens of metres
  turf: [0.92, 0.98, 1.1],   // gain on turf
  earth: [0.92, 1.02, 1.08], // gain on earth
};

/** Mean albedo of the baked turf and earth. */
const TURF = [0.064, 0.074, 0.013], EARTH = [0.102, 0.065, 0.027];
export const KIND = { dirt: 1, dirtEdge: 2, verge: 3, vergeEdge: 4 };
/** Bits 24-30 of param on decals: a tag no other decal uses. */
export const TAG = 0x7a000000;
const MASK = 0x7f000000;

const fl = (x) => { const s = String(+(+x).toPrecision(6)); return /[.e]/.test(s) ? s : s + '.0'; };
const v3 = (a) => `vec3f(${a.map(fl).join(', ')})`;

/** The earthen woodland floor, as wwoods.js knows it. */
const isWoods = (m) => !!m && m.name === 'ground.woods' && (m.family === 'ground' || m.family === 2) && ((m.param ?? 0) & 255) === 5;

export const xtrailOn = (Q) => Q?.get('xtrail') !== '0';

/** What a decal material is to this code, or 0. */
export function kindOf(m) {
  const n = m?.name;
  if (typeof n !== 'string' || !n.startsWith('trails.') || (m.family !== 'decal' && m.family !== 5) || m.param || !(m.tex?.color >= 0)) return 0;
  if (n === 'trails.edge.trail') return KIND.dirtEdge;
  if (n === 'trails.edge.grass') return KIND.vergeEdge;
  const k = /^trails\.mark(0|8)\.\d+$/.exec(n);
  if (!k || !m.uv) return 0;
  return k[1] === '8' ? KIND.dirt : KIND.verge;
}

const isEdge = (k) => k === KIND.dirtEdge || k === KIND.vergeEdge;

/**
 * Marks the track decals of layers that carry the baker's textured edges and gives each edge its core's scan.
 * A surface without both is left alone. Families, flags and colours stay.
 */
export function markTrails(layers, plan) {
  let count = 0;
  for (const L of layers ?? []) {
    const M = L.materials ?? [], kinds = M.map(kindOf), scan = {};
    kinds.forEach((k, i) => { if (k && !isEdge(k)) scan[k] ??= M[i].tex.color; });
    const both = (k) => scan[k] !== undefined && kinds.includes(k + 1);
    if (!both(KIND.dirt) && !both(KIND.verge)) continue;
    const P = plan?.layers?.[L.name], sig = P ? layerSig(L) : null;
    kinds.forEach((k, i) => {
      const core = isEdge(k) ? k - 1 : k;
      if (!k || !both(core)) return;
      M[i] = { ...M[i], param: (TAG | k) >>> 0, ...(isEdge(k) && { tex: { ...M[i].tex, color: scan[core] } }) };
      count++;
    });
    if (sig) for (const q of [P, P.over]) if (q?.sig === sig) q.sig = layerSig(L);
  }
  return count;
}

// Held in a constant, which the bundler follows where the file exists.
const WGEO = '../gc/wgeo-wgsl.js';
let found;
/** Whether track decals may be shaded: without gc-wgeo, or with one that runs this code (WGEO_TRAIL). */
export async function trailReady(app) {
  if (!app.switch || !app.embedded) return true;
  return (found ??= import(WGEO).then((m) => m.WGEO_TRAIL >= 1, () => true));
}

/**
 * WGSL for track decals. The host defines fn xtrailScan(uv: vec2f, dx: vec2f, dy: vec2f) -> vec3f, the linear
 * colour of the decal's scan.
 */
export function trailWGSL(T = TRAIL) {
  return /* wgsl */`
fn xtrailHash(p: vec2f) -> f32 {
  let q = bitcast<vec2u>(vec2i(p));
  var h = (q.x * 0x8da6b343u) ^ (q.y * 0xd8163841u);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du; h = (h ^ (h >> 12u)) * 0x297a2d39u; h ^= h >> 15u;
  return f32(h & 0xffffu) / 65535.0;
}
/** Value noise in -1..1. */
fn xtrailNoise(p: vec2f) -> f32 {
  let i = floor(p); var t = p - i; t = t * t * (3.0 - 2.0 * t);
  return mix(mix(xtrailHash(i), xtrailHash(i + vec2f(1.0, 0.0)), t.x), mix(xtrailHash(i + vec2f(0.0, 1.0)), xtrailHash(i + vec2f(1.0)), t.x), t.y) * 2.0 - 1.0;
}
/** Share of sheen kept. 25 and 26 are the layers the game lays ways on. */
fn xtrailSheen(extra: u32, dist: f32) -> f32 {
  if (extra != 25u && extra != 26u) { return 1.0; }
  return mix(${fl(T.sheen)}, 1.0, smoothstep(${fl(T.reach)}, ${fl(T.reach * 2.5)}, dist));
}
/**
 * c: colour and opacity as drawn. base: the same without the texture. uv: texture coordinates, scale: those per
 * metre. px, py: change of position across a pixel. kind 1 dirt, 2 its edge, 3 verge, 4 its edge.
 */
fn xtrailDecal(kind: u32, extra: u32, c: vec4f, base: vec4f, uv: vec2f, scale: vec2f, pos: vec3f, eye: vec3f, px: vec2f, py: vec2f) -> vec4f {
  let dirt = kind <= 2u; let edge = (kind & 1u) == 0u;
  let way = extra == 25u || extra == 26u;
  if (!way && !edge) { return c; }
  let rel = eye - pos; let dist = max(length(rel), 0.01);
  let near = select(0.0, 1.0 - smoothstep(${fl(T.reach * 0.5)}, ${fl(T.reach)}, dist), way);
  let gain = select(vec3f(1.0), mix(select(${v3(T.verge)}, ${v3(T.dirt)}, dirt), vec3f(1.0), smoothstep(${fl(T.reach)}, ${fl(T.reach * 2.5)}, dist)), way);
  if (near <= 0.0 && !edge) { return vec4f(c.rgb * gain, c.a); }
  // The scans repeat every 2.2 m and 1.6 m, as in the game.
  let k = 1.0 / select(1.6, 2.2, dirt);
  let p = pos.xz;
  // A shortened footprint keeps grain at grazing angles.
  let gx = px * 0.6; let gy = py * 0.6;
  let scan = xtrailScan(p * k, gx * k, gy * k);
  let d = clamp(scan.g * 2.0, 0.5, 1.7) - 1.0;
  let R = mat2x2f(0.8, 0.6, -0.6, 0.8);
  let q = R * p;
  let slow = xtrailNoise(q / 2.9);
  let mid = xtrailNoise(p / 0.8 + 17.0);
  // Coverage rose down each of two bands of the baked 512 px sheet, inside 8 px of padding.
  let v = saturate((fract(uv.y * 2.0) * 256.0 - 8.0) / 240.0);
  // The game's fade, which the baked sheet stood for.
  let ragged = saturate(0.5 + slow * 0.3 + mid * 0.3 + d);
  let plain = min(smoothstep(0.0, 0.6, v * 1.6 - ragged), v * 1.6);
  let a = select(c.a, base.a * select(mix(v, plain, 0.8), plain, dirt), edge);
  let col = select(c.rgb, base.rgb * scan, edge) * gain;
  if (near <= 0.0) { return vec4f(col, a); }
  let k2 = k * 0.43;
  let e2 = clamp(xtrailScan(q * k2 + 0.37, R * gx * k2, R * gy * k2).g * 2.0, 0.6, 1.5) - 1.0;
  let tone = (1.0 + ${fl(T.mottle)} * (slow * 0.7 + mid * 0.7)) * max(1.0 + (1.0 + ${fl(T.grain)}) * d + ${fl(T.clod)} * e2, 0.3);
  // Grass creeping over the dirt, the same field on core and edge.
  let bite = smoothstep(0.1, 0.8, -slow + mid * 0.5 - d * 0.5) * ${fl(T.creep)};
  let worn = 1.0 - ${fl(T.thin)} * smoothstep(-0.3, 0.8, mid * 0.8 + slow * 0.6);
  var b = a;
  if (edge) {
    let w = clamp(slow * 1.3 + mid * 0.6 + e2 * 1.5 + d * 0.8, -1.0, 1.0);
    let t = v + w * ${fl(T.wander)} * smoothstep(0.0, 0.2, v);
    var e = smoothstep(0.24, 0.7, t) * smoothstep(0.0, 0.1, v);
    // Toward the core the edge meets the core's opacity. Ruts end their fade near 0.85, verges near 0.7.
    let top = select(0.68, 0.84, dirt);
    e = mix(e, select(0.92, 1.0, dirt), smoothstep(top - 0.2, top, v));
    b = base.a * e * select(worn, 1.0 - bite, dirt);
  } else if (dirt) {
    // Two-rut tracks run 0.8 m either side of the middle.
    let off = abs(abs(uv.x / max(abs(scale.x), 1e-4)) - 0.8);
    b *= 1.0 - bite * smoothstep(0.06, 0.2, off) * (1.0 - smoothstep(0.42, 0.6, off));
  } else { b *= worn; }
  var o = base.rgb * gain * mix(vec3f(0.5), scan / max(scan.g * 2.0, 0.1), 0.6) * max(tone, 0.3);
  o = mix(o, vec3f(dot(o, vec3f(0.2126, 0.7152, 0.0722))), select(${fl(T.calm[1])}, ${fl(T.calm[0])}, dirt));
  // Dry tufts in the verge run yellower.
  if (!dirt) { o *= mix(vec3f(1.0), vec3f(1.1, 1.0, 0.9), saturate(mid * 1.5)); }
  return vec4f(mix(col, o, near), saturate(mix(a, b, near)));
}
`;
}

const MINE = `(fam == 5u && (s.param & ${MASK}u) == ${TAG}u)`;
/** Takes sheen off track decals in shEval. Each statement stands on a line of its own, which gc-wgeo lifts out. */
export function sheenPatch(code) {
  const i = code.indexOf('fn shEval(');
  if (i < 0) return code;
  const j = code.indexOf('\n}\n', i);
  let e = code.slice(i, j);
  const ds = /(ds = E \* spec[^\n]*\n)/, is = /(var is = rad \* w; var lobe = rough;\n)/;
  if (!ds.test(e) || !is.test(e)) return code;
  const k = 'xtrailSheen(s.extra, dist)';
  e = e.replace(ds, `$1    if ${MINE} { ds *= ${k}; }\n`).replace(is, `$1  if ${MINE} { is *= ${k}; }\n`);
  return code.slice(0, i) + e + code.slice(j);
}

/** WGSL for the woodland floor, run before wwoods tints it. */
export function floorWGSL(on, low = false, K = FLOOR) {
  return /* wgsl */`
fn xtrailTap(p: vec2f, dx: vec2f, dy: vec2f, k: f32, o: vec2f) -> vec4f {
  return textureSampleGrad(shNoiseT, shRep, p * k + o, dx * k, dy * k) - 0.5;
}
fn xtrailFloor(s: Surf) -> Surf {
  if (!${on}) { return s; }
  let rel = shU.eye.xyz - s.pos; let dist = max(length(rel), 1e-3);
  if (dist > 400.0) { return s; }
  var o = s;
  let V = rel / dist; let fp = dist * shU.eye.w;
  let h = V.xz * inverseSqrt(max(dot(V.xz, V.xz), 1e-6));
  let dx = vec2f(-h.y, h.x) * fp; let dy = h * (fp * sqrt(1.0 / max(V.y, 0.04)));
  let R = mat2x2f(0.8, 0.6, -0.6, 0.8);
  let p = s.pos.xz; let q = R * p; let qx = R * dx; let qy = R * dy;
  let c = max(s.albedo, vec3f(0.0));
  let hi = max(max(c.r, c.g), 1e-4);
  let green = smoothstep(-0.3, 0.05, (c.g - c.r) / hi);
  let d = clamp(shLum(c) / shLum(mix(${v3(EARTH)}, ${v3(TURF)}, green)), 0.5, 1.8);
  let big = xtrailTap(q, qx, qy, 1.0 / 61.0, vec2f(0.37, 0.11));
  var tone = 1.0 + ${fl(K.drift)} * 2.0 * (big.r + big.g * 0.5);
  var g = saturate(green + big.g * 0.4 - ${fl(K.bare)});
  ${low ? '' : `if (dist < 90.0) {
    let near = 1.0 - smoothstep(45.0, 90.0, dist);
    let a = xtrailTap(p, dx, dy, 1.0 / 7.3, vec2f(0.61, 0.23));
    let b = xtrailTap(q, qx, qy, 1.0 / 3.7, vec2f(0.17, 0.83));
    // Tufts of turf stand in the earth and earth shows through the turf.
    let tuft = a.g * 0.8 + b.g * 0.8 + b.b * 0.9 + (d - 1.0) * 0.7 + big.g * 0.6;
    let mixed = smoothstep(-0.18, 0.18, tuft + (green - 0.5) * 0.5 - ${fl(K.bare)});
    g = mix(g, mixed, ${fl(K.mix)} * near);
    let clump = a.r * 0.6 + b.r * 0.8 + b.b * 1.1;
    tone *= 1.0 + ${fl(K.clump)} * 2.0 * clump * near;
    tone *= 1.0 + ${fl(K.grain)} * (d - 1.0) * near;
    shLit *= 1.0 + ${fl(K.relief)} * 2.0 * clamp(b.g + b.b + a.g * 0.5, -0.6, 0.6) * near;
    o.ao *= 1.0 + 0.3 * clamp(clump, -0.6, 0.6) * near;
  }`}
  let own = c * mix(${v3(K.earth)}, ${v3(K.turf)}, green);
  let laid = mix(${v3(EARTH.map((v, i) => v * K.earth[i]))}, ${v3(TURF.map((v, i) => v * K.turf[i]))}, g) * d;
  // Keep some of the scan's own shifts of hue.
  o.albedo = mix(c, max(mix(own, laid, 0.75) * max(tone, 0.4), vec3f(0.0)), 1.0 - smoothstep(250.0, 400.0, dist));
  return o;
}
`;
}

/** The part r-mat runs ahead of wwoods, or null. `woods` is the bit wwoods marked the floor with, or 0. */
export async function trailPart(ctx, woods, low = false) {
  const app = ctx.app;
  if (!app?.world?.district || !xtrailOn(ctx.Q)) return null;
  const floor = !!woods && (app.layers ?? []).some((L) => (L.materials ?? []).some(isWoods));
  const any = (app.layers ?? []).some((L) => (L.materials ?? []).some((m) => kindOf(m)));
  const count = any && (await trailReady(app)) ? markTrails(app.layers, app.mipsPlan) : 0;
  if (!count && !floor) return null;
  let wgsl = '', hook = '';
  if (floor) {
    wgsl += floorWGSL(ctx.shared.mat.on, low);
    hook += `if ((s.family & 255u) == 2u && (s.param & ${woods}u) != 0u) { return xtrailFloor(s); }\n`;
  }
  if (count) {
    const code = trailWGSL();
    app.xtrail = { wgsl: code, tag: TAG, mask: MASK };
    wgsl += `fn xtrailScan(uv: vec2f, dx: vec2f, dy: vec2f) -> vec3f { return uTex(0u, uv, dx, dy).rgb; }\n` + code + /* wgsl */`
fn xtrailSurf(s: Surf) -> Surf {
  let m = uMat();
  if (!m.ok) { return s; }
  var o = s;
  let c = xtrailDecal(s.param & 255u, s.extra, vec4f(s.albedo, s.alpha), vec4f(m.color.rgb * m.tint.rgb, m.color.a), s.uv, m.scale, s.pos, shU.eye.xyz, m.px.xz, m.py.xz);
  o.albedo = c.rgb; o.alpha = c.a;
  return o;
}
`;
    hook += `if ((s.family & 255u) == 5u && (s.param & ${MASK}u) == ${TAG}u) { return xtrailSurf(s); }\n`;
  }
  return { p: 'xtrail', wgsl, hooks: { surface: hook + 'return s;' }, ...(count && { patch: sheenPatch }), stats: () => ({ trails: count, floor }) };
}

/** Tightened nearness: metres each open side of a 128 m cell is drawn in, and the reach and fade beyond. */
export const GATE = { inset: 28, reach: 20, fade: 40 };

/**
 * Nearness of the floor from the finest cells that use its texture, or null when those cells are no finer than
 * the texture's spots. On the whole map the spots span up to 450 m and would open the gate over three times the
 * ground the floor covers. Sides of a cell that border another such cell stay whole.
 */
export function cellNear(app) {
  const boxes = [];
  for (const L of app.layers ?? []) for (const m of L.materials ?? []) {
    if (!isWoods(m) || !(m.tex?.color >= 0)) continue;
    const t = m.tex.color, w = L.textures?.[t]?.where;
    const cells = (L.cells ?? []).filter((c) => c?.tex?.includes(t) && (c.size ?? 128) <= 256);
    if (!cells.length) continue;
    const size = Math.min(...cells.map((c) => c.size ?? 128));
    if (Array.isArray(w) && w.length) {
      const rows = Array.isArray(w[0]) ? w : Array.from({ length: Math.floor(w.length / 6) }, (_, i) => w.slice(i * 6, i * 6 + 6));
      const r = rows.filter((s) => s?.length >= 4 && !(s[6] > 0) && Number.isFinite(s[3])).map((s) => s[3]).sort((a, b) => a - b);
      if (r.length && r[r.length >> 1] <= size) continue;
    }
    const fine = cells.filter((c) => (c.size ?? 128) === size), at = (x, z) => `${Math.round(x)},${Math.round(z)}`;
    const has = new Set(fine.map((c) => at(c.x, c.cz ?? c.z)));
    const h = size / 2, inset = (GATE.inset * size) / 128;
    for (const c of fine) {
      const x = c.x, z = c.cz ?? c.z, e = (i, j) => (has.has(at(x + i * size, z + j * size)) ? 0 : inset);
      boxes.push([x - h + e(-1, 0), z - h + e(0, -1), x + h - e(1, 0), z + h - e(0, 1)]);
    }
  }
  if (!boxes.length) return null;
  const G = 128, out = GATE.reach + GATE.fade, grid = new Map(), key = (i, j) => (i + 4096) * 8192 + j + 4096;
  for (const b of boxes) for (let i = Math.floor((b[0] - out) / G); i <= Math.floor((b[2] + out) / G); i++) for (let j = Math.floor((b[1] - out) / G); j <= Math.floor((b[3] + out) / G); j++) {
    const k = key(i, j); let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(b);
  }
  return (x, z) => {
    let d = Infinity;
    for (const b of grid.get(key(Math.floor(x / G), Math.floor(z / G))) ?? []) d = Math.min(d, Math.hypot(Math.max(b[0] - x, x - b[2], 0), Math.max(b[1] - z, z - b[3], 0)));
    const t = Math.min(1, Math.max(0, 1 - (d - GATE.reach) / GATE.fade));
    return t * t * (3 - 2 * t);
  };
}
