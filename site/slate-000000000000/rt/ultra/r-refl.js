// r-refl: one shared reflection source and glass. Composes the source and glass modules.
import { source } from './r-refl-src.js';
import { glass } from './r-refl-glass.js';

import { cost } from './r-cost.js';
import { dayGlassQuery, dayGlassLink } from './r-daygrade-glass.js';
import { daySurfReflect, daySurfReflectWGSL } from './r-daygrade-surf.js';

const SIG = 's: Surf, R: vec3f, rough: f32, base: vec3f';
const FULL = 'reflRadiance(s.pos, R, rough)';

/** [start, end) of the body of function `name`, or null. */
function body(code, name) {
  const at = code.search(new RegExp(`\\bfn ${name}\\(`));
  if (at < 0) return null;
  const a = code.indexOf('{', at);
  for (let i = a, d = 0; i < code.length; i++) {
    if (code[i] === '{') d++;
    else if (code[i] === '}' && --d === 0) return [a, i];
  }
  return null;
}

/**
 * Gives the one-tap lookup to call sites of the reflect hook where the full one is not worth its inlined size:
 * stock lighting of actors that `cars` leaves to it (distant ones), and the mullion edges shopsEval lights.
 * The other plugins' hooks in the chain stay.
 */
export function lighten(code) {
  if (code.includes('fn reflHookLite(')) return code;
  const chain = body(code, 'uHook_reflect');
  if (!chain) return code;
  const links = code.slice(...chain);
  let mine = null, own = '';
  for (const [, fn] of links.matchAll(/\b(u_reflect_\d+)\(/g)) {
    const b = body(code, fn), t = b && code.slice(...b);
    if (t && t.includes(FULL) && t.includes('reflSkipped')) { mine = fn; own = t; }
  }
  if (!mine) return code;
  const lite = own.replace(FULL, 'reflLite(s.pos, R, rough, shU.eye.w, false).rad');
  if (/\bfn carsEval\(/.test(code) && /\bfn acSurf\(/.test(code)) {
    // carsAway runs only while the source is off, where this hook hands back its input.
    const away = body(code, 'carsAway');
    if (away && /if \(carsPair\.w < 0\.5\) \{ return carsAway\(/.test(code) && /select\(0\.0, 1\.0, reflOn\(\)\)/.test(code)) {
      const t = code.slice(...away).replace('uHook_reflect(', 'reflHookOff(');
      code = code.slice(0, away[0]) + t + code.slice(away[1]) + `\nfn reflHookOff(${SIG}) -> vec3f ${links.replace(new RegExp(`r = ${mine}\\([^;]*;`), '')}}\n`;
    }
    const b = body(code, mine);
    return code.slice(0, b[0]) + lite + code.slice(b[1]);
  }
  const ev = body(code, 'shopsEval');
  if (!ev || !code.slice(...ev).includes('uHook_reflect(')) return code;
  const t = code.slice(...ev).replaceAll('uHook_reflect(', 'reflHookLite(');
  return code.slice(0, ev[0]) + t + code.slice(ev[1]) + `\nfn reflHookOne(${SIG}) -> vec3f ${lite}}\nfn reflHookLite(${SIG}) -> vec3f ${links.replace(`${mine}(`, 'reflHookOne(')}}\n`;
}

const TAKEN = 'fn reflGTaken(s0: Surf) -> bool { return false; }';
/** Skips shading facade panes that `shops` overwrites afterwards, reusing the guards at the head of `shopsFacade`. */
export function spare(code) {
  if (!code.includes(TAKEN) || !/== 33u[^;]*\) \{ return shops(Facade|Glass)\(s\)/.test(code)) return code;
  const b = body(code, 'shopsFacade');
  if (!b) return code;
  const t = code.slice(b[0] + 1, b[1]), end = t.indexOf('{ return s0; }', t.indexOf('let sill'));
  if (end < 0) return code;
  const head = t.slice(0, end + 14);
  if (head.split('return s0;').length !== 3 || /var |shGeo|s0\.(?!pos|uv|extra)/.test(head)) return code;
  return code.replace(TAKEN, `fn reflGTaken(s0: Surf) -> bool {${head.replaceAll('return s0;', 'return false;')}\n  return true;\n}`);
}

export default async (ctx) => {
  dayGlassQuery(ctx.Q);
  const C = cost(ctx, ['glass']);
  const gi = !!ctx.shared.gi;
  const S = await source(ctx, { on: C.on, gi, low: C.low });
  if (!S) return null;
  // either: `reflEither(p, R, rough, spread, fast)` serves reflTrace or reflFast from one call site.
  ctx.shared.refl = { version: 1, bounds: S.bounds, active: () => C.is('all'), tune: (o) => S.tune?.(o), either: true };
  const G = await glass(ctx, { on: C.on, gi, low: C.low, dir: S.glass });
  const parts = [S, G].filter(Boolean);
  const hooks = { ...(G?.hooks ?? {}) };
  hooks.reflect = `if (rough >= 0.5 || !reflOn() || reflSkipped) { return base; }
  let fam = s.family & 255u;
  if (fam == 3u || (fam >= 80u && fam <= 100u && fam != 96u)) { return base; }
  ${G?.hooks?.reflect ? 'let g = reflGlassHook(s, R, rough, base); if (g.w > 0.5) { return g.rgb; }' : ''}
  let k = (1.0 - smoothstep(0.3, 0.5, rough)) * reflCover(s.pos);
  if (k <= 0.0) { return base; }
  return mix(base, ${FULL}, k);`;
  hooks.reflect = daySurfReflect(ctx, hooks.reflect, FULL);
  const wgsl = /* wgsl */`
struct ReflHit { rad: vec3f, cover: f32, dist: f32 };
var<private> reflSkipped: bool;
fn reflSkip() { reflSkipped = true; }
fn reflOn() -> bool { return ${C.on('all')}; }
fn reflTrace(p: vec3f, R: vec3f, rough: f32, spread: f32) -> ReflHit {
  return reflStatic(p, R, rough, spread);
}
fn reflRadiance(p: vec3f, R: vec3f, rough: f32) -> vec3f { return reflTrace(p, R, rough, shU.eye.w).rad; }
` + daySurfReflectWGSL(ctx) + parts.map((p) => p.wgsl ?? '').join('\n')
    + (G?.hooks?.reflect ? `\nfn reflGlassHook(s: Surf, R: vec3f, rough: f32, base: vec3f) -> vec4f {\n${G.hooks.reflect}\n}\n` : '');
  // Inside every wrapper added later, so the actors' shader arrives with what `cars` put in.
  const d = ctx.device, make = d.createShaderModule.bind(d);
  d.createShaderModule = (desc) => {
    const c = desc?.code;
    if (typeof c !== 'string' || !c.includes('fn reflOn(')) return make(desc);
    let l = dayGlassLink(spare(c));
    if (!C.low && l.includes(FULL) && /\bfn reflLite\(/.test(l) && /\bfn reflClose\(/.test(l)) l = lighten(l);
    return make(l === c ? desc : { ...desc, code: l });
  };
  return C.wrap({
    drop: ['ssr'],
    bindings: parts.flatMap((p) => p.bindings ?? []),
    wgsl, hooks,
    patch: (w) => parts.reduce((c, p) => (p.patch ? p.patch(c) : c), w),
    setup(inner) { for (const p of parts) p.setup?.(inner); },
    begin(enc, f) { for (const p of parts) p.begin?.(enc, f); },
    stats: () => Object.assign({}, ...parts.map((p) => p.stats?.() ?? {})),
  });
}
