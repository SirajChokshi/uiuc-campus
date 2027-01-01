// Baked path-traced global illumination. Replaces the baseline's 2.5D maps and daylight rebalance (shAmbient)
// with a 3D probe volume traced by bake/gi.mjs. Scenery, foliage, people and vehicles all read it.
// Live cost switches: c-gi-all (off: baseline shAmbient), c-gi-high (off, ?q.gi=low or ?tier=low: cheaper tier),
// c-gi-reflect, c-gi-walls, c-gi-<part> for each part in gi-parts.js. ?off=u-gi also switches it off.
// Tuning: ?gigain=1, ?gispec=1 (0 drops the reflect hook), ?giwall=1, ?gileaf=1 (scale of leaf light),
// ?gitree=1 (scale of light handed to u-trees), ?gidebug=1 (irradiance), 2 (sky visibility), 3 (reflection) or 4.
import { coreWGSL, fillBase, unpack, HEAD } from './gi-core.js';
import { cost } from './cost.js';
import { loadParts, chainWGSL, CTX_WGSL, PARTS, switchOf } from './gi-parts.js';
import { apiWGSL, API } from './gi-api.js';
import { PLUGINS } from './list.js';
import { v3 } from '../shade-gpu.js';
import { openWindow } from './gi-stream.js';
import { district } from './plug.js';
import { setXgas } from './xgas.js';

const DECL = ['var giVol: texture_3d<f32>', 'var giWall: texture_3d<f32>', 'var<uniform> giU: GiU'];
/** Marks the code only static scenery runs. */
const OPEN = '//gi:static{', SHUT = '//gi:static}';

/** The actors' shader without the code for static scenery. Actors are families 6, 7 and 80-95. */
export function forActors(code) {
  const a = code.indexOf(OPEN), b = code.indexOf(SHUT);
  if (a < 0 || b < a) return code;
  const kept = (code.slice(a, b).match(/struct [^}]*};/g) ?? []).join('\n');
  return code.slice(0, a) + kept + `\nfn giChain(s: Surf, p: vec3f, n: vec3f, g: vec3f) -> vec3f { return vec3f(1.0); }
` + code.slice(b + SHUT.length);
}

export default async (ctx) => {
  const { device, Q } = ctx;
  let M, vol, wall, W = null;
  try {
    M = await (await ctx.get('gi.json')).json();
    if (M.version === 2) {
      const skip = String(Q.get('giskip') ?? '').includes('relief') || (Q.has('gionly') && !Q.get('gionly').includes('relief'));
      const R = skip ? null : await ctx.get('relief.json').then((r) => r.json()).catch(() => null);
      W = await openWindow(ctx.app, M, R?.tiles ?? null);
      M.relief = R;
    } else [vol, wall] = await Promise.all([M.vol, M.wall].map(async (e) => unpack(await ctx.get(e.file))));
  } catch (e) { console.warn('gi: no baked volume, baseline lighting stays', e); return null; }
  if ((Q.get('tier.gi') ?? Q.get('tier')) === 'low' && !Q.has('q.gi')) Q.set('q.gi', 'low');
  const C = cost(ctx, ['reflect', 'walls', ...PARTS.map(switchOf)]);
  const num = (k, d) => (Q.has(k) ? +Q.get(k) : d);
  const tune = { gain: num('gigain', 1), offset: num('gioff', 0.3), walls: num('giwall', 1), spec: num('gispec', 1), debug: num('gidebug', 0), leaf: num('gileaf', 1), tree: num('gitree', 1) };
  const shared = ctx.shared.gi = {};
  const slots = [];
  const slot = (key, value, scale = 1) => { tune[key] = value; return `giU.t.${'xyzw'[slots.push([key, scale]) - 1]}`; };
  const parts = [];
  for (const { name, make } of await loadParts(ctx, Q)) {
    const io = { M, vol, wall, on: C.on(switchOf(name)), high: C.on('high'), is: () => C.is(switchOf(name)), get: ctx.get, unpack, shared, tune, slot };
    const p = await make(ctx, io);
    if (p) { p.name = name; parts.push(p); }
  }
  const more = { read: false, wgsl: apiWGSL(true) };

  const tex = (label, size, format, data) => {
    const t = device.createTexture({ label, size, dimension: '3d', format, usage: 6 });
    if (data) device.queue.writeTexture({ texture: t }, data, { bytesPerRow: size[0] * 4, rowsPerImage: size[1] }, size);
    return t;
  };
  const volT = tex('gi.vol', M.vol.size, 'rgba8unorm-srgb', vol), wallT = tex('gi.wall', M.wall.size, 'rgba8unorm', wall);
  const volV = volT.createView(), wallV = wallT.createView();
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', ...(W && { addressModeU: 'repeat', addressModeV: 'repeat' }) });
  W?.fill(device, volT);
  setXgas(Q);
  const { src, floats } = coreWGSL(M, null, more);
  const u = new Float32Array(floats), ubuf = device.createBuffer({ label: 'gi.u', size: floats * 4, usage: 0x48 });
  fillBase(M, u);
  let relight = [1, 1, 1], on = true, frames = 0, seen = -1;
  const bits = () => (C.is('all') ? 1 : 0) | (C.is('high') ? 2 : 0) | (C.is('reflect') ? 4 : 0) | (C.is('walls') ? 8 : 0);
  const write = () => {
    seen = bits();
    const b = (k) => (seen & k ? 1 : 0);
    u.set([...(shared.drive ?? relight).map((v) => v * tune.gain), on ? b(1) : 0, tune.offset, tune.walls, tune.spec, tune.debug, tune.leaf, tune.tree, 0, 0, b(2), b(4), b(8), 0], 0);
    slots.forEach(([k, s], i) => { u[16 + i] = tune[k] * s; });
    device.queue.writeBuffer(ubuf, 0, u, 0, HEAD);
  };
  device.queue.writeBuffer(ubuf, 0, u);
  write();
  W?.start(device, volT, wallT, u, ubuf);
  ctx.app.switch?.('u-gi', (v) => { on = v; write(); });
  for (const p of ['all', 'high', 'reflect', 'walls']) ctx.app.switch?.(`c-gi-${p}`, write);

  const t0 = M.tiers[0], tl = M.tiers.at(-1), box = (t) => [t.x0, t.z0, t.x0 + (t.n[0] - 1) * t.step, t.z0 + (t.n[2] - 1) * t.step];
  Object.assign(shared, {
    /** Bounds [x0, z0, x1, z1] of the fine and of the whole volume. */
    bounds: box(t0), outer: box(tl), step: t0.step, sun: M.sun, layers: M.layers, openSky: M.skyUp.map((v) => v * Math.PI),
    units: 'irradiance E, same as shU.light; outgoing radiance = albedo * E / pi',
    functions: { giIrradiance: 'vec3f (p, n)', giVisibility: 'f32 (p)', giSkyToward: 'f32 (p, d)', giSpecOcclusion: 'f32 (p, R, rough)', giCover: 'f32 (p)', giAmbientCube: 'vec4f (p: vec3f, n: vec3f)', ...Object.fromEntries(Object.entries(API).map(([k, a]) => [k, `${a.ret} (${a.sig})`])) },
    version: 3, parts: parts.map((p) => p.name),
    /** True once the light is calibrated for every consumer alike; consumers then drop their own gain and tint. */
    calibrated: false,
    /** Fine baked detail: null, or { range: [near, far] metres of the detail, reach: metres from the eye }. */
    fine: null,
    /** False while u-gi is off. c-gi-all leaves it alone, so that switch measures gi's own cost. */
    active: () => on,
    /**
     * The same lookups for a pass of your own. Returns { wgsl, resources } with bindings at group(g) binding(b..b+3).
     * With layout 'auto', bind only what is used.
     */
    bind(g = 0, b = 0) {
      const d = [...DECL, 'var giS: sampler'].map((s, i) => `@group(${g}) @binding(${b + i}) ${s};\n`).join('');
      return { wgsl: d + src, resources: [volV, wallV, ubuf, sampler] };
    },
    textures: { volume: volT, walls: wallT },
    /** The decoded volume, for parts that relight it: { meta, texels, uniform, buffer }. */
    source: { meta: M, texels: vol, uniform: u, buffer: ubuf, drive(g) { shared.drive = g; if (!g) frames = 0; write(); } },
    /** tune({ gain, offset, walls, spec, leaf, tree }): leaf 0 keeps the baseline leaf response, spec 0 hands reflections wholly to other plugins. */
    tune(o) { Object.assign(tune, o); write(); return { ...tune }; },
  });
  for (const p of parts) Object.assign(shared, p.shared);
  if (W) { W.stream.keep = !!ctx.shared.rEnv; shared.source.stream = W.stream; }
  // Several parts bake fine detail; screen occlusion gets one combined hint that follows their switches.
  const fines = parts.filter((p) => p.shared?.fine);
  if (fines.length) {
    // c-gi-all does not reach this hint either.
    const live = () => fines.filter((p) => C.is(switchOf(p.name)) || !C.is('all')).map((p) => p.shared.fine);
    const all = fines.map((p) => p.shared.fine);
    shared.fine = {
      range: [Math.min(...all.map((f) => f.range?.[0] ?? 0.05)), Math.max(...all.map((f) => f.range?.[1] ?? 1.5))],
      get reach() { const l = live(); return l.length ? Math.max(...l.map((f) => f.reach ?? 50)) : 0; },
      get screen() { const l = live(); return l.length ? l.reduce((s, f) => s + (f.screen ?? 1), 0) / l.length : 1; },
    };
  }

  // A reflection plugin that ran before this one owns the term.
  const spec = tune.spec > 0 && !Object.keys(ctx.shared).some((k) => /reflect/i.test(k));
  const own = spec ? `(${C.on('reflect')} && giU.m.z > 0.0)` : 'false';
  const names = (k) => String(Q.get(k) ?? '').split(/[+.,\s]/).filter(Boolean);
  const loads = (n) => (Q.has('plugins') ? names('plugins') : PLUGINS).includes(n) && ![...names('off'), ...names('without')].some((k) => k === n || k === `u-${n}`);
  // With the shared surface response, metal on landmarks and paving is ordinary scenery.
  const mat = loads('r-mat');
  const chained = parts.some((p) => p.light);
  const O = M.outer ?? M.open, ol = [0, 1, 2, 3, 4, 5].map((i) => 0.2126 * O[i * 3] + 0.7152 * O[i * 3 + 1] + 0.0722 * O[i * 3 + 2]);

  const wgsl = coreWGSL(M, C.on, more).src + CTX_WGSL + `\n${OPEN}\n` + parts.map((p) => p.wgsl ?? '').join('\n') + chainWGSL(parts, (n) => C.on(switchOf(n))) + `${SHUT}\n` + apiWGSL(false) + /* wgsl */`
// The light of the surface being lit, kept for its reflection.
var<private> giLast: vec4f;
var<private> giN: vec3f;
/** Reads the volume for the surface being lit. */
fn giLit(p: vec3f, n: vec3f, g: vec3f, walls: bool) -> f32 {
  giLocate(p, g, walls);
  giLast = giRead(n, select(0.3, 0.12, ${C.on('high')}));
  giN = n;
  // Other callers of shAmbient dim their sky by hide.
  return saturate(1.0 - giLast.a) * 0.95 * giIn;
}
// Kept under its own name for code that other plugins append after composition.
fn shAmbient(p: vec3f, n: vec3f, irr: vec3f, alb: vec3f, ease: f32, mover: bool) -> ShAmb {
  if (!giLive()) { return giWas(p, n, irr, alb, ease, mover); }
  let hide = giLit(p, n, select(n, shGeo, shHasGeo), false);
  return ShAmb(select(giLast.rgb * SH_PI, giCrown(giLast.rgb * SH_PI), ease < 1.0), hide);
}
fn giWasIrr(n: vec3f) -> vec3f { if (giLive()) { return vec3f(0.0); } return shIrr(n); }
fn giAmbient(p: vec3f, n: vec3f, irr: vec3f, alb: vec3f, ease: f32, mover: bool) -> ShAmb {
  if (!giLive()) { return giWas(p, n, irr, alb, ease, mover); }
  let hide = giLit(p, n, n, false);
  return ShAmb(giCrown(giLast.rgb * SH_PI), hide);
}
fn giStock(s: Surf, p: vec3f, n: vec3f, alb: vec3f, ease: f32, mover: bool) -> ShAmb {
  if (!giLive()) { return giWas(p, n, shIrr(n), alb, ease, mover); }
  let f = s.family & 255u;
  let g = select(n, shGeo, shHasGeo);
  // The wall test matters on building fronts only.
  var walls = false;
  if (f < 2u || f == 5u || f == 96u || f == 101u || (f >= 144u && f <= 167u)) { walls = ${C.on('high')} && ${C.on('walls')}; }
  var hide = giLit(p, n, g, walls);
  ${chained ? 'giLast = vec4f(giLast.rgb * giChain(s, p, n, g), giLast.a);' : ''}
  // On the stock path giReflect or the surface's own plugin occludes reflections.
  if (giKeeps(s) || ${own}) { hide = 0.0; }
  return ShAmb(giLast.rgb * SH_PI, hide);
}
/** Glazing and vehicles of other ultra plugins (facade, cars, shops) occlude their own reflections. */
fn giKeeps(s: Surf) -> bool { let f = s.family & 255u; return ${mat ? '(f >= 80u && f <= 95u) || (f >= 97u && f <= 100u) || (f == 33u && s.metal > 0.5)' : '(f >= 80u && f <= 100u) || (f >= 16u && f < 112u && s.metal > 0.5)'}; }

/**
 * Irradiance handed to the u-trees leaf model, which multiplies it by 6 and compresses it above 0.8. Undoing that
 * curve gives crowns a nearly proportional response at the level chosen for leaves.
 */
fn giCrown(e: vec3f) -> vec3f {
  let l = max(shLum(e), 1e-4);
  let want = min(0.52 * pow(l / 0.3, 1.2) * giU.r.y, 4.0);
  return e * ((want / (6.0 - want / 0.8)) / l);
}
/**
 * Sky and bounce light leaving a baseline leaf. Card crowns are denser and darker than real foliage. The level sits
 * between the path-traced target frames and the reference photos; openness keeps some depth inside a crown.
 */
fn giLeaf(alb: vec3f, ao: f32, dist: f32, kind: u32, was: vec3f) -> vec3f {
  if (!giLive() || giU.r.x <= 0.0) { return was; }
  var k = mix(1.9, 2.1, smoothstep(15.0, 80.0, dist)) * mix(0.8, 1.2, saturate((ao - 0.3) / 0.6));
  if (kind == 2u) { k = 1.6; } else if (kind == 4u) { k = 2.4; }
  let c = mix(vec3f(shLum(alb)), alb, 0.92);
  return c * giLast.rgb * (k * giU.r.x);
}
fn giLeafGrade(g: vec3f, D: vec3f, I: vec3f) -> vec3f {
  if (!giLive() || giU.r.x <= 0.0) { return g; }
  // The green correction stays on sunlight only.
  return mix(vec3f(1.0), g, saturate(shLum(D) / max(shLum(D + I), 1e-5)));
}
/** Luminance of the mean light around the street toward n. */
fn giAround(n: vec3f) -> f32 { return dot(n * n, select(${v3([ol[1], ol[3], ol[5]])}, ${v3([ol[0], ol[2], ol[4]])}, n >= vec3f(0.0))); }
/** A broad lobe sees nearly what the diffuse read saw, turned from the normal toward the lobe. */
fn giBroad(R: vec3f, rough: f32) -> vec3f {
  let k = clamp(giAround(R) / max(giAround(giN), 1e-4), 0.6, 1.6);
  return giLast.rgb * mix(k, 1.0, smoothstep(0.8, 0.95, rough));
}
`;

  // r-refl supplies sharp reflections, so every lobe left to gi takes the broad term and the other path is left out.
  const handed = loads('r-refl') && Q.get('gihand') !== '0';
  // Over a district, surfaces beyond the baked streets keep gi's full term.
  const wide = handed && spec && district(ctx.app);
  const hand = /* wgsl */`
fn giNeedsEnv(s: Surf, rough: f32) -> bool { return !giLive() || !${own} || giKeeps(s) || giIn * giU.m.z < 1.0; }
fn giReflect(s: Surf, R: vec3f, rough: f32, base: vec3f) -> vec3f {
  let f = s.family & 255u;
  var r = giBroad(R, rough);
  if (f == 6u || f == 7u) { r = mix(giLast.rgb, base, giLast.a * 0.5); }
  return mix(base, r, giIn * giU.m.z);
}
`;
  const full = /* wgsl */`
/** Broad lobes on matte dielectrics see nearly what the diffuse read saw. */
fn giIsMatte(s: Surf, rough: f32) -> bool {
  let f = s.family & 255u;
  return rough > 0.65 && s.metal < 0.5 && f != 6u && f != 7u;
}
fn giNeedsEnv(s: Surf, rough: f32) -> bool {
  if (!giLive() || !${own} || giKeeps(s) || giIn * giU.m.z < 1.0) { return true; }
  if (giIsMatte(s, rough)) { return false; }
  let f = s.family & 255u;
  return rough <= 0.85 || ((f == 1u || f == 4u) && s.metal > 0.5);
}
fn giReflect(s: Surf, R: vec3f, rough: f32, base: vec3f) -> vec3f {
  let cover = giIn * giU.m.z;
  if (giIsMatte(s, rough)) { return mix(base, giBroad(R, rough), cover); }
  if (rough > 0.85) { return mix(base, giLast.rgb, cover); }
  if (!${C.on('high')}) { return mix(base, mix(giLast.rgb, base, giLast.a * 0.5), cover); }
  let f = giRead(R, 0.12);
  // Below the horizon the lobe sees ground; above it, sky in proportion to visibility.
  let seen = select(f.a, 0.0, R.y < 0.0);
  let v = mix(smoothstep(0.1, 0.8, seen), seen, saturate(rough * 1.5)) * smoothstep(0.0, 0.1, R.y);
  let held = seen * saturate(R.y * 0.5 + 0.5);
  let occ = clamp((f.rgb - giOpen(R) * giU.k.rgb * held * 0.8) / max(1.0 - held, 0.4), f.rgb * 0.3, f.rgb * 1.5);
  var r = mix(mix(occ, f.rgb, v), f.rgb, smoothstep(0.35, 0.8, rough));
  // Glossy movers keep the detail of the street they mirror, at the level the volume gives.
  let fam = s.family & 255u;
  if (fam == 6u || fam == 7u) { r = mix(r, base * clamp(shLum(r) / max(shLum(base), 1e-3), 0.4, 1.5), 0.5 * (1.0 - smoothstep(0.12, 0.5, rough))); }
  return mix(base, r, cover);
}
`;
  const reflect = wide ? hand.replace('fn giNeedsEnv', 'fn giHandNeeds').replace('fn giReflect', 'fn giHandReflect') + full.replace('fn giNeedsEnv', 'fn giFullNeeds').replace('fn giReflect', 'fn giFullReflect') + /* wgsl */`
fn giHanded(p: vec3f) -> f32 { return 0.0; }
fn giNeedsEnv(s: Surf, rough: f32) -> bool { if (giHanded(s.pos) >= 1.0) { return giHandNeeds(s, rough); } return giFullNeeds(s, rough); }
fn giReflect(s: Surf, R: vec3f, rough: f32, base: vec3f) -> vec3f {
  let k = giHanded(s.pos);
  if (k >= 1.0) { return giHandReflect(s, R, rough, base); }
  let r = giFullReflect(s, R, rough, base);
  if (k <= 0.0) { return r; }
  return mix(r, giHandReflect(s, R, rough, base), k);
}
` : handed ? hand : full;

  const hooks = {
    // cars finds this hook by its opening test.
    reflect: `if (!${C.on('reflect')} || giU.k.w <= 0.0 || giKeeps(s)) { return base; }
  let fam = s.family & 255u;
  var r = giReflect(s, R, rough, base);
  // Painted glazing already masks the sky with a street of its own through s.ao.
  if ((fam == 1u || fam == 4u) && s.metal > 0.5) { r = mix(base, r, 0.5); }
  return r;`,
  };
  if (!spec) delete hooks.reflect;
  if (Q.has('gidebug')) hooks.final = `let d = giU.m.w; if (d < 0.5 || !giLive()) { return base; }
  let n = normalize(s.n);
  if (d < 1.5 || d > 3.5) { let e = giStock(s, s.pos, n, vec3f(0.25), 1.0, false).irr; if (d > 3.5) { return vec3f(giNear) * 0.3; } return e * 0.25; }
  if (d < 2.5) { return vec3f(giVisibility(s.pos + n * 0.5)) * 0.5; }
  let R = reflect(normalize(s.pos - shU.eye.xyz), n);
  return giReflect(s, R, 0.1, textureSampleLevel(shEnv, shLin, R, 0.5).rgb);`;

  if (chained) {
    const make = device.createShaderModule.bind(device);
    device.createShaderModule = (desc) => make(typeof desc.code === 'string' && desc.code.includes('fn acSurf(') ? { ...desc, code: forActors(desc.code) } : desc);
  }

  return C.wrap({
    bindings: [
      [DECL[0], { texture: { viewDimension: '3d' } }, volV],
      [DECL[1], { texture: { viewDimension: '3d' } }, wallV],
      [DECL[2], { buffer: {} }, ubuf],
      ...parts.flatMap((p) => p.bindings ?? []),
    ],
    wgsl: (wgsl + reflect).replace(/\bgiS\b/g, W ? 'shRep' : 'shLin'),
    hooks,
    patch(c) {
      if (!c.includes('fn shAmbient(')) throw new Error('gi: shAmbient not found');
      if (wide && ctx.shared.refl) c = c.replace('fn giHanded(p: vec3f) -> f32 { return 0.0; }', 'fn giHanded(p: vec3f) -> f32 { return select(0.0, reflCover(p), reflOn()); }');
      c = c.replace('fn shAmbient(', 'fn giWas(')
        .replace(/(let|var) amb = shAmbient\(s\.pos, n, shIrr\(n\), /, '$1 amb = giStock(s, s.pos, n, ')
        .replace('shAmbient(s.pos, n, shIrr(n), alb, 0.35, false)', 'giAmbient(s.pos, n, giWasIrr(n), alb, 0.35, false)')
        .replace('  var c = D + I;\n  if (g > 0.001) { c *= shGreens(D, I, col, s.pos, dist, g, select(1u, 2u, kind == 2u)); }',
          '  I = giLeaf(alb, s.ao, dist, kind, I);\n  var c = D + I;\n  if (g > 0.001) { c *= giLeafGrade(shGreens(D, I, col, s.pos, dist, g, select(1u, 2u, kind == 2u)), D, I); }');
      // Rough surfaces take their reflection from the volume alone.
      if (spec) c = c.replace(/var rad = (textureSampleLevel\(shEnv, [^;]*);/, 'var rad = vec3f(0.0); if (giNeedsEnv(s, rough)) { rad = $1; }');
      return c;
    },
    passes: {
      // The volume already holds occlusion at the scale of the wide pass.
      'ao-wide': (c) => c.replace('return vec4f(1.0 - occ * gain, 0.0, 0.0, d);', `return vec4f(1.0 - occ * gain * select(1.0, 0.35, ${C.on('all')}), 0.0, 0.0, d);`),
    },
    // Follow the light levels other plugins settle on; the bounce keeps the baked sun direction.
    begin(enc, f, views) {
      if (bits() !== seen) write();
      if (frames++ % 30 && !ctx.shared.rEnv?.moved) return;
      const { U, AT } = ctx; if (!U || !M.amb) return;
      const r = [0, 1, 2].map((i) => 0.8 * (U[AT.amb + i] / M.amb[i]) + 0.2 * (U[AT.light + i] / M.light[i]));
      if (r.every((v) => v >= 0 && v < 100) && r.some((v, i) => Math.abs(v - relight[i]) > 0.01)) { relight = r; write(); }
    },
    stats: () => ({ mb: +(M.gpuBytes / 1e6).toFixed(1), step: t0.step, layers: M.layers.length, tier: C.is('high') ? 'high' : 'low', parts: Object.fromEntries(parts.map((p) => [p.name, p.stats?.() ?? 1])) }),
  });
}
