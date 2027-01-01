// r-mat: one physically based response for opaque scenery, calibrated albedo and roughness, and the surface
// work of the `mat` area. Load after `shops` (and after furn, road, facade). See mat/api.md.
// Switches: c-r-mat-all, c-r-mat-high, c-r-mat-brdf, c-r-mat-fit and one or more per part.
// ?matparts=wall+hero loads only those parts; ?matskip=wall leaves some out; ?matdebug=1..4 shows albedo,
// roughness, metal and class.
import { cost } from './r-cost.js';
import { CLASSES, CLASS, FAM, libWGSL, tableRows, fitAlbedo, fitRough, classOf } from './r-mat-lib.js';
import { applyOverlay } from './r-mat-over.js';
import { PARTS } from './r-mat-parts.js';
import { woodsPart, withClasses, MARK } from './wwoods.js';
import { trailPart } from './xtrail.js';

const names = (s) => String(s ?? '').split(/[+.,\s]/).filter(Boolean);
const ARGS = { surface: 'r', shadow: 'pos, n, depth, px, leaf, r', ambient: 's, n, r', reflect: 's, R, rough, r', direct: 's, n, V, E, r', foliage: 's, n, V, vis, r', air: 'col, v, dist, r', final: 's, px, r' };

/** Families whose opaque surfaces take this response. */
const MINE = /* wgsl */`
fn matMine(s: Surf) -> bool {
  let f = s.family & 255u;
  if (f == 0u || f == 96u || f == 101u) { return true; }
  if ((f >= 16u && f <= 19u) || (f >= 112u && f <= 119u) || (f >= 144u && f <= 175u)) { return true; }
  // Painted facades and ground: walls and paving only, leaving glass, lawn and water.
  if (f == 1u) { return s.metal < 0.5 && max(s.emis.r, max(s.emis.g, s.emis.b)) <= 0.0; }
  if (f == 2u) { let c = s.param & 255u; return c != 1u && c != 7u; }
  return false;
}
// Families that can carry a lacquer or cloth lobe, so that other pipelines compile without them.
fn matLobes(s: Surf) -> bool {
  let f = s.family & 255u;
  return f == 1u || f == 96u || f == 101u || (f >= 112u && f <= 119u) || f == 144u || f == 148u || f == 150u || (f >= 160u && f <= 173u);
}
var<private> matOn: bool = false;
`;

const core = (C) => /* wgsl */`
${MINE}
/** Class implied by the family and param other lanes gave a surface. */
fn matGuess(s: Surf) -> u32 {
  let f = s.family & 255u; let p = s.param; let bare = s.metal > 0.5;
  let metal = select(MAT_STEEL, MAT_ANODISED, shLum(s.albedo) < 0.4);
  if (f == 16u) { return select(MAT_ASPHALT, MAT_ROADCONCRETE, p == 1u); }
  if (f == 17u) { return MAT_SIDEWALK; }
  if (f == 18u) { return select(MAT_CONCRETE, MAT_PLASTIC, p >= 2u); }
  if (f == 19u) { return MAT_ROADPAINT; }
  if (f == 2u) {
    switch p & 255u { case 2u: { return MAT_ASPHALT; } case 3u: { return MAT_SIDEWALK; } case 4u: { return MAT_BRICK; }
      case 5u: { return MAT_SOIL; } case 6u: { return MAT_ROADPAINT; } case 8u: { return MAT_CONCRETE; } default: { return 0u; } }
  }
  if (f == 101u) { return MAT_CLOTH; }
  if (f == 96u) {
    if (bare) { return metal; }
    switch p & 7u { case 0u: { return select(MAT_STONE, MAT_POLISHED, s.rough < 0.4); } case 1u: { return MAT_CONCRETE; } case 2u: { return MAT_STUCCO; }
      case 4u: { return MAT_PANEL; } case 5u: { return MAT_WOOD; } case 6u: { return MAT_CLOTH; } case 7u: { return MAT_BRICK; }
      default: { return select(MAT_PAINT, MAT_ENAMEL, s.rough < 0.5); } }
  }
  if (f >= 112u && f <= 119u) {
    if (f == 118u) { return 0u; }
    if (bare) { return metal; }
    switch f { case 112u: { return MAT_ENAMEL; } case 113u: { return MAT_IRON; } case 114u: { return MAT_CONCRETE; } case 115u: { return MAT_WOOD; }
      case 116u: { return MAT_PLASTIC; } case 117u: { return MAT_SIGN; } default: { return MAT_CLOTH; } }
  }
  return select(0u, metal, bare);
}
fn matSurface(s0: Surf) -> Surf {
  var s = s0;
  let f = s.family & 255u;
  if (f == 144u) { if (${C.on('fit')}) { return matFit(s, s.param & 255u); } matClass = s.param & 255u; return s; }
  if (matSkip || !matMine(s)) { return s; }
  if (matClass != 0u) { return s; }
  matClass = matGuess(s);
  if (!${C.on('fit')}) { return s; }
  let c = matClass; let a = matA(c);
  if (f >= 16u && f <= 19u) {
    // Paving as authored sits near 0.85 everywhere; spread it over the range real paving shows.
    let k = matC(c).w;
    s.rough = clamp(k + (s.rough - 0.85) * 1.6, a.z, a.w);
    return s;
  }
  if (c == 0u) { if (f == 0u && c == 0u) { s = matFit(s, 0u); } return s; }
  // Guessed classes keep the authored colour and only ease extremes.
  let l = max(shLum(s.albedo), 1e-4);
  s.albedo = max(s.albedo, vec3f(0.0)) * (matSoft(l, min(a.x, 0.03), max(a.y, 0.8), 0.1) / l);
  s.rough = mix(clamp(s.rough, 0.1, 1.0), clamp(s.rough, a.z, a.w), 0.75);
  if (f >= 112u && f <= 119u) { matCoat = 0.0; }
  return s;
}
`;

/** Puts the shared response into shEval, leaving every line other plugins look for in place. */
function patchEval(code, C) {
  const i = code.indexOf('fn shEval(');
  if (i < 0) return null;
  const j = code.indexOf('\n}\n', i);
  let e = code.slice(i, j);
  const steps = [
    [/let f0d = vec3f\(([^;]*)\);/, (m, x) => `matOn = ${C.on('brdf')} && !matSkip && turf <= 0.0 && matMine(s);
  var mk: MatK;
  if (matOn) { mk = matResolve(rough); if (!matLobes(s) || !${C.on('high')}) { mk.coat = 0.0; mk.sheen = 0.0; } }
  let f0d = vec3f(select(${x}, mk.f0, matOn));`],
    // The stock lobe is skipped where the shared one runs.
    [/(E = shU\.light\.rgb \* \(nl \* vis\);\n)(\s*let H = normalize\(L \+ V\);[\s\S]*?ds = E \* spec[^\n]*\n)/, (m, a, b) => `${a}    if (matOn) { let mo = matDirectK(mk, alb, rough, metal, n, V, L, E, dfg); dd = mo.d; ds = mo.s; } else {\n${b}    }\n`],
    [/let Fd = (\w+)\(f0d, dfg\); let Fm = mix\(Fd, \w+\(alb, dfg\), metal\);/, (m) => `${m.replace('let Fd', 'var Fd').replace('let Fm', 'var Fm')}
  if (matOn) { Fd = vec3f(mk.f0 * dfg.x + dfg.y * mk.f90); Fm = mix(Fd, Fm, metal); }`],
    [/var is = rad \* w; var lobe = rough;/, (m) => `${m}
  if (matOn) {
    if (mk.coat > 0.0) {
      let fc = (0.04 + 0.96 * matFres(ndv)) * mk.coat * mix(1.0, 0.5, saturate(matCoatRough * 2.0));
      id *= 1.0 - fc; w = w * (1.0 - fc) + vec3f(fc * ao); is = rad * w;
    }
    if (mk.sheen > 0.0) { let u = 1.0 - ndv; id = id * (1.0 - 0.12 * mk.sheen) + amb.irr * sqrt(diff) * (ao * mk.sheen * (0.05 + 0.25 * u * u) / SH_PI); }
  }`],
  ];
  for (const [a, b] of steps) { if (!a.test(e)) return null; e = e.replace(a, b); }
  // The shared response stands in for what earlier direct hooks would make of these surfaces.
  const hook = 'dd = uHook_direct(s, n, V, E, dd + ds); ds = vec3f(0.0);';
  e = e.replace(hook, `if (!matOn) { ${hook} }`);
  return code.slice(0, i) + e + code.slice(j);
}

/**
 * Appends the class table to a buffer one of the parts already binds, since the combined shader has no uniform
 * buffer to spare. A part offers its uniform array of vec4 as `table: { name, data }`.
 * Returns how to read row i, or null when no part offers one.
 */
function hostTable(d, parts, bindings, rows = tableRows()) {
  for (const { table } of parts) {
    const k = table ? bindings.findIndex((b) => b[0].includes(` ${table.name}:`)) : -1;
    if (k < 0) continue;
    const [decl, entry, old] = bindings[k], { name, data } = table, size = data.byteLength + rows.byteLength;
    if (size > 65536 && !(old.usage & 0x80)) continue;
    const buf = d.createBuffer({ label: name, size, usage: old.usage });
    d.queue.writeBuffer(buf, 0, data); d.queue.writeBuffer(buf, data.byteLength, rows);
    old.destroy(); table.moved?.(buf);
    bindings[k] = [decl.replace(/, \d+>/, `, ${size / 16}>`), entry, buf];
    return (i) => `${name}[${data.byteLength / 16}u + ${i}]`;
  }
  return null;
}

export default async (ctx) => {
  const Q = ctx.Q, only = names(Q.get('matparts')), skip = names(Q.get('matskip'));
  const mods = [];
  for (const p of PARTS) {
    if ((only.length && !only.includes(p)) || skip.includes(p)) continue;
    const m = await import(`./r-mat-${p}.js`);
    mods.push({ p, m });
  }
  const C = cost(ctx, ["brdf", "fit", ...mods.flatMap(({ p, m }) => (m.switches ?? [""]).map((s) => (s ? p + "-" + s : p)))]);
  const shared = (ctx.shared.mat = {
    version: 1, classes: CLASSES, id: CLASS, families: FAM, classOf, fitAlbedo, fitRough,
    /** WGSL bool that is true while the shared response is on. */
    on: C.on('brdf'),
    active: () => C.is('brdf'),
  });
  const parts = [];
  let changed = 0;
  for (const { p, m } of mods) {
    const key = (s) => (s ? `${p}-${s}` : p);
    const P = Object.assign(Object.create(ctx), {
      part: p, mat: shared, low: C.low,
      get: (f) => ctx.get(`${p}/${f}`),
      json: async (f) => (await ctx.get(`${p}/${f}`)).json(),
      on: (s = '') => C.on(key(s)), is: (s = '') => C.is(key(s)), high: C.on('high'),
      overlay: async (f = 'overlay.json') => { const n = applyOverlay(ctx.app, await (await ctx.get(`${p}/${f}`)).json(), `ultra/r-mat/${p}/`); changed += n; return n; },
    });
    const r = ctx.app.world?.district ? await Promise.resolve().then(() => m.default(P)).catch((e) => { console.warn(`r-mat: ${p} left out`, e?.message ?? e); return null; }) : await m.default(P);
    if (r) parts.push({ p, ...r });
  }
  const woods = woodsPart(ctx);
  const trail = await trailPart(ctx, woods ? MARK : 0, C.low);
  if (trail) parts.push(trail);
  if (woods) parts.push(woods);
  const appended = () => parts.flatMap((r) => r.classes ?? []);

  const hooks = {};
  const bindings = parts.flatMap((r) => r.bindings ?? []);
  const T = withClasses(appended());
  let wgsl = T.lib(hostTable(ctx.device, parts, bindings, T.rows)) + core(C) + parts.map((r) => r.wgsl ?? '').join('\n');
  for (const h in ARGS) {
    const list = parts.filter((r) => r.hooks?.[h]).map((r) => r.hooks[h]);
    if (h === 'surface') list.push('return matSurface(s);');
    if (!list.length) continue;
    const sig = { surface: ['s: Surf', 'Surf'], shadow: ['pos: vec3f, n: vec3f, depth: f32, px: vec2f, leaf: bool, base: f32', 'f32'], ambient: ['s: Surf, n: vec3f, base: vec3f', 'vec3f'],
      reflect: ['s: Surf, R: vec3f, rough: f32, base: vec3f', 'vec3f'], direct: ['s: Surf, n: vec3f, V: vec3f, E: vec3f, base: vec3f', 'vec3f'],
      foliage: ['s: Surf, n: vec3f, V: vec3f, vis: f32, base: vec3f', 'vec3f'], air: ['col: vec3f, v: vec3f, dist: f32, base: vec3f', 'vec3f'], final: ['s: Surf, px: vec2f, base: vec3f', 'vec3f'] }[h];
    if (list.length === 1) { hooks[h] = list[0]; continue; }
    list.forEach((b, k) => { wgsl += `\nfn matHook_${h}${k}(${sig[0]}) -> ${sig[1]} {\n${b}\n}\n`; });
    hooks[h] = `var r = ${h === 'surface' ? 's' : 'base'};\n` + list.map((_, k) => `r = matHook_${h}${k}(${ARGS[h]});`).join('\n') + '\nreturn r;';
  }
  const dbg = +(Q.get('matdebug') ?? 0);
  if (dbg) {
    const show = ['', 's.albedo', 'vec3f(s.rough)', 'vec3f(s.metal)', 'shHash(vec2f(f32(matClass) + 0.5, 3.0)) * select(1.0, 0.1, matClass == 0u)'][dbg] ?? 's.albedo';
    hooks.final = `if (!matMine(s)) { return base * 0.15; } return (${show}) * 0.5;`;
  }

  let patched = false;
  const each = (k) => (parts.some((r) => r[k]) ? (...a) => { for (const r of parts) r[k]?.(...a); } : undefined);
  const vertex = parts.find((r) => r.vertex)?.vertex;
  return C.wrap({
    scenery: true,
    bindings,
    wgsl, hooks,
    ...(vertex && { vertex }),
    engine: Object.assign({}, ...parts.map((r) => r.engine ?? {})),
    patch(code) {
      const e = patchEval(code, C);
      patched = !!e;
      if (!e) console.warn('r-mat: unfamiliar lighting code; stock response kept');
      return parts.reduce((c, r) => (r.patch ? r.patch(c) : c), e ?? code);
    },
    ...Object.fromEntries(['setup', 'resize', 'begin'].map((k) => [k, each(k)]).filter(([, f]) => f)),
    stats: () => ({ brdf: patched, changed, tier: C.is('high') ? 'high' : 'low', ...Object.fromEntries(parts.map((r) => [r.p, r.stats?.() ?? 1])) }),
  });
};
