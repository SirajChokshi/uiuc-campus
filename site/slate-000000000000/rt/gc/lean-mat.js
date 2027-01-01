// The parts of the composed response that gc-lean's core writes out in its own form. Their constants are read from
// the source; another shape sends the class back to ufast's pipeline, so that no edit to them is silently undone.

import { pick, same, unwrap } from './lean-shape.js';

const RESOLVE = (f0, coat, sheen) => `let b = matB(matClass); let k = matC(matClass); let f0 = ${f0}; return MatK(f0, matF90(f0, rough), saturate((rough - {d0}) * {d1}) * b.z * {dk}, min(${coat}, {cmax}), min(${sheen}, {smax}), max(k.z, {micro}));`;
const F90 = 'return (1.0 - {g0} * saturate((rough - {g1}) * {g2})) * saturate(f0 * {g3});';
const DIFFUSE = 'let s = lv - nl * nv; let st = select(s, s / max(max(nl, nv), {lo}), s > 0.0); return (1.0 + r * st) / (1.0 + {norm} * r);';
const DIRECT = `let nl = max(dot(n, L), 1e-3); let nv = max(dot(n, V), 1e-3); let H = normalize(L + V); let nh = saturate(dot(n, H)); let fr = matFres(dot(V, H));
let a = rough * rough; let a2 = a * a; let f0 = mix(vec3f(K.f0), alb, metal); let F = f0 + (mix(K.f90, 1.0, metal) - f0) * fr;
let comp = f0 * (1.0 / max(dfg.x + dfg.y, {comp}) - 1.0) + 1.0; var spec = F * (matGGX(nh, a2) * matVis(nl, nv, a2)) * comp;
let taken = K.f0 * dfg.x + dfg.y * K.f90; let diff = alb * (1.0 - metal); var d = diff * (matDiffuse(K.diff, nl, nv, dot(L, V)) * (1.0 - taken) / SH_PI);
if (K.sheen > 0.0) { let u = 1.0 - nh; let lobe = (u * u * u) * {sh} / (4.0 * (nl + nv - nl * nv) + {shd}); spec += sqrt(diff) * (lobe * K.sheen); d *= 1.0 - {shk} * K.sheen; }
if (K.coat > 0.0) { let ca = matCoatRough * matCoatRough; let c2 = max(ca * ca, 1e-4); let fc = (0.04 + 0.96 * fr) * K.coat; spec = spec * (1.0 - fc) + fc * matGGX(nh, c2) * matVis(nl, nv, c2); d *= 1.0 - fc; }
let vis = mix(1.0, saturate(nl + 2.0 * matCavity * matCavity - 1.0), K.micro); return MatOut(E * d * vis, E * min(spec, vec3f({top})) * vis);`;
const LOBES = `if (matOn) { if (mk.coat > 0.0) { let fc = (0.04 + 0.96 * matFres(ndv)) * mk.coat * mix(1.0, {cf}, saturate(matCoatRough * {cr})); id *= 1.0 - fc; w = w * (1.0 - fc) + vec3f(fc * ao); is = rad * w; }
if (mk.sheen > 0.0) { let u = 1.0 - ndv; id = id * (1.0 - {ik} * mk.sheen) + amb.irr * sqrt(diff) * (ao * mk.sheen * ({i0} + {i1} * u * u) / SH_PI); } }`;
const HELPERS = {
  matFres: 'let u = 1.0 - saturate(c); let u2 = u * u; return u2 * u2 * u;',
  matGGX: 'let q = nh * nh * (a2 - 1.0) + 1.0; return a2 / (SH_PI * q * q);',
  matVis: 'let gv = nl * sqrt(a2 + (1.0 - a2) * nv * nv); let gl = nv * sqrt(a2 + (1.0 - a2) * nl * nl); return 0.5 / max(gv + gl, 1e-6);',
};
const BOUNCE = 'let a = alb * {a0} - {a1}; let b = alb * -{b0} + {b1}; let c = alb * {c0} + {c1}; return max(vec3f(v), ((v * a + b) * v + c) * v);';

const T = (M, n) => M.fns.get(n)?.text;
const need = (v, what) => { if (!v) throw new Error(`${what} has another shape`); return v; };

/** Constants of r-mat's response. `blocks` are shEval's `if (matOn) { ... }` statements. */
export function response(M, blocks, all) {
  for (const n in HELPERS) need(same(T(M, n), HELPERS[n]), n);
  let R = null;
  for (const f0 of ['b.x', 'select(b.x, matF0, matF0 >= 0.0)']) for (const c of ['k.x', 'select(k.x, matCoat, matCoat >= 0.0)']) for (const s of ['k.y', 'select(k.y, matSheen, matSheen >= 0.0)']) R ??= pick(T(M, 'matResolve'), RESOLVE(f0, c, s));
  const out = { ...need(R, 'matResolve'), ...need(pick(T(M, 'matF90'), F90), 'matF90'), ...need(pick(T(M, 'matDiffuse'), DIFFUSE), 'matDiffuse'), ...need(pick(T(M, 'matDirectK'), DIRECT), 'matDirectK') };
  need(/let mo = matDirectK\(mk, alb, rough, metal, n, V, L, E, dfg\); dd = mo\.d; ds = mo\.s;/.test(all), 'the call of matDirectK');
  let lobes = null, set = false, F = false;
  for (const b of blocks) {
    if (same(b, 'if (matOn) { mk = matResolve(rough); }') || same(b, 'if (matOn) { mk = matResolve(rough); { mk.coat = 0.0; mk.sheen = 0.0; } }')) set = true;
    else if (same(b, 'if (matOn) { Fd = vec3f(mk.f0 * dfg.x + dfg.y * mk.f90); Fm = mix(Fd, Fm, metal); }')) F = true;
    else lobes = need(pick(b, LOBES), `shEval's ${b.slice(0, 50)}`);
  }
  need(set && F && lobes, "r-mat's part of shEval");
  return { ...out, ...lobes };
}

/** Constants of shBounce, or null when it has another shape. */
export const bounce = (M) => pick(T(M, 'shBounce'), BOUNCE);

const FIXED = {
  rel: 's.pos - shU.eye.xyz', dist: 'length(rel)', V: '-rel / max(dist, 1e-4)', depth: '-(shU.view * vec4f(s.pos, 1.0)).z', n: 'normalize(s.n)',
  alb: 'max(s.albedo, vec3f(0.0))', L: 'shU.sun.xyz', geo: 'select(n, shGeo, shHasGeo)', at: 's.pos',
  metal: 'saturate(s.metal)', ao: 'saturate(s.ao)', ndv: 'saturate(dot(n, V))', nl: 'saturate(dot(n, L))',
  f0: 'mix(f0d, alb, metal)', diff: 'alb * (1.0 - metal)', dfg: 'textureSampleLevel(shDfgT, shLin, vec2f(rough, ndv), 0.0).rg',
  dd: 'vec3f(0.0)', ds: 'vec3f(0.0)', E: 'vec3f(0.0)', r2: 'rough * rough', R: 'normalize(mix(reflect(-V, n), n, r2 * r2))',
  Fd: 'shDfg(f0d, dfg)', Fm: 'mix(Fd, shDfg(alb, dfg), metal)', id: 'amb.irr * shBounce(ao, diff) * diff / SH_PI * (1.0 - Fd)',
  w: 'Fm * shBounce(shSpecOcc(ndv, ao, rough), f0)', is: 'rad * w', lobe: 'rough', col: 'dd + ds + id + is + s.emis',
};
const LAWN_READS = ['rel', 'dist', 'V', 'depth', 'n', 'alb', 'L', 'geo', 'at', 'nl'];

/** Checks the terms of shEval that the core writes out itself. `only`: just those the lawn exit reads. */
export function terms(S, only = false) {
  let rough = '0.045';
  for (const { t } of S) {
    const m = /^(?:let|var) (\w+) = (.*);$/.exec(t);
    if (!m) continue;
    const [, k, e] = m;
    if (k === 'rough' && !only) { rough = need(pick(e, 'clamp(s.rough, {lo}, 1.0)'), 'rough').lo; continue; }
    if (k === 'tag' && !only) { need(same(e, 'shMatte(SH_SOLID, share)') || same(e, 'shMatte(select(SH_SOLID, SH_TURF, turf > 0.5), share)'), 'tag'); continue; }
    if (FIXED[k] && (!only || LAWN_READS.includes(k))) need(same(unwrap(e), FIXED[k]), `shEval's ${k}`);
  }
  return { rough };
}

/** The direct block of shEval holds nothing after the response but the turf term. */
export function direct(S) {
  const t = S.find((x) => /^if \(?nl > 0\.0\)? \{/.test(x.t))?.t ?? '';
  const end = 'ds = E * spec * (f0 * (1.0 / (dfg.x + dfg.y) - 1.0) + 1.0);';
  const i = t.indexOf(end);
  need(i >= 0 && /E = shU\.light\.rgb \* \(nl \* vis\);/.test(t), "shEval's direct light");
  const rest = t.slice(i + end.length).replace(/^ \}/, '').trim();
  need(rest === '}' || /^if \(?turf > 0\.0\)? \{[^{}]*\} \}$/.test(rest), `shEval's direct light (${rest.slice(0, 40)})`);
}
