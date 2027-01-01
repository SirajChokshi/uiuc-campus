// A leaner vertex path for gc-core. The image stays the same.
import { read, reach } from '../ultra/ufast-wgsl.js';
import { span, get, edit, swap } from './core-wgsl.js';

export const MOVES = 64, SWAYS = 128, WINDY = 256, FLAGGED = 512, ANY = MOVES | SWAYS | WINDY | FLAGGED;
const TIME = /\btime\b|\buMvShift\b/, known = new WeakMap();
// The newline between the two texts ends any word, so each text is tested alone. The answer is kept until one changes.
function timed(v) {
  const w = v.wgsl, b = v.body, k = known.get(v);
  if (k && k.w === w && k.b === b) return k.t;
  const t = TIME.test(`${w ?? ''}`) || TIME.test(`${b ?? ''}`);
  if ((w == null || typeof w === 'string') && (b == null || typeof b === 'string')) known.set(v, { w, b, t });
  return t;
}
const NONE = [];
const hooked = (v, f, fl) => (v.families?.length ? v.families.includes(f) : !!v.all || (fl & 128) !== 0);

/** Whether a material can be displaced, whether that changes with time, and what moves it: wind or a flagged hook. */
export function moves(cfg, f, fl) {
  let k = 0;
  if (cfg.wind && (fl & 64 || (cfg.wind.all && f === 3))) k |= ANY;
  for (const v of cfg.vertex ?? NONE) if (hooked(v, f, fl)) k |= MOVES | (!(k & SWAYS) && timed(v) ? SWAYS : 0) | (v.families?.length || v.all ? 0 : FLAGGED);
  return k;
}

export const CALL = '  let mv = uMove(e, v, m, p, n, col, false);', TAKE = ' p = mv.pos; n = mv.n; col = mv.col;\n';
export const PAST = `
  var uA = vec3f(0.0, 0.0, 1.0); var uB = vec3f(0.0, 0.0, -1e9);
  if (uE.mv.y > 0.5 && any(mv.pos != p)) {
    uMvShift = uE.mv.x - uE.misc.x;
    let uP = uMove(e, v, m, p, n, col, false).pos;
    uMvShift = 0.0;
    if (any(uP != mv.pos)) {
      uA = (uE.now * vec4f(mv.pos, 1.0)).xyw;
      uB = select(vec3f(0.0), (uE.was * vec4f(uP, 1.0)).xyw, uE.mv.z > 0.5);
    }
  }`;
const WIND = /  if \((\(fl & 64u\) != 0u(?: \|\| fam == 3u)?)\) \{\n[^\n]*\n[^\n]*\n[^\n]*r\.pos \+= uWind\(r, kind\); \}\n  \}\n/;
const HOOK = /  if \((.*)\) \{ r = uVert(\d+)\(r\); \}\n/g;
const SETUP = /^\s*let mb = SL_MAT \+ m \* 4u;\s*let mk = slTab\[mb \+ 1u\]; let md = slTab\[mb \+ 3u\];\s*let fam = mk\.w & 255u; let fl = mk\.w >> 8u;\s*var r: UVert;\s*(?:r\.[^\n]*\n\s*){3}if \(r\.inst\) \{\n(?:[^\n]*\n){3}[^\n]*r\.height[^\n]*\n\s*\}\s*$/;

/** The conditions under which uMove displaces, read from its code, or null when it has another shape. */
export function movers(src) {
  if (!span(src, 'uMove')) return null;
  const b = get(src, 'uMove'), end = b.lastIndexOf('return r;');
  if (end < 0 || b.slice(end + 9).trim()) return null;
  const w = WIND.exec(b), hooks = [...b.matchAll(HOOK)].map((h) => ({ all: h[0], test: h[1], i: +h[2] }));
  if (!SETUP.test(b.slice(0, end).replace(WIND, '').replace(HOOK, ''))) return null;
  if (hooks.some((h) => !/^(true|\(fl & 128u\) != 0u|fam == \d+u( \|\| fam == \d+u)*)$/.test(h.test))) return null;
  return { wind: w, hooks, tests: [...(w ? [w[1]] : []), ...hooks.map((h) => h.test)] };
}

const test = (tests) => `fn gcMoves(m: u32) -> bool {\n  let k = slTab[SL_MAT + m * 4u + 1u].w; let fam = k & 255u; let fl = k >> 8u;\n  return ${tests.map((t) => `(${t})`).join(' || ') || 'false'};\n}\n`;

export function unmoved(src) {
  if (!src.includes('var<private> uMotion: vec2f = vec2f(8.0, 8.0);') || !src.includes('if (b.z < -1e8) { return vec2f(8.0, 8.0); }')) throw new Error('core: motion has another shape');
}

/** Without the motion varyings; uMotion keeps the value they carry when nothing moves. */
function still(src) {
  unmoved(src);
  let s = swap(src, '  uMotion = uMotionOf(o.uMvA, o.uMvB);\n', '');
  s = s.replace(/\s*@location\(\d+\) uMv[AB]: vec3f,/g, '');
  s = swap(s, ' o.uMvA = uA; o.uMvB = uB;', '');
  if (/\buMv[AB]\b/.test(s)) throw new Error('core: motion varyings read elsewhere');
  return s;
}

/** Drops displacement and motion that no material drawn through this module can have. */
export function vertWGSL(src, cfg, fams, need) {
  const vs = get(src, 'slVs'), U = movers(src);
  if (!U) return src;
  const motion = vs.includes(CALL + PAST + TAKE), call = CALL + (motion ? PAST : '') + TAKE;
  if (!vs.includes(call) || (!motion && /\buMvA\b/.test(src))) return src;
  if (U.hooks.length !== (cfg.vertex ?? []).length || !!U.wind !== !!cfg.wind) return src;
  if (!(need & MOVES)) {
    const s = edit(src, 'slVs', (b) => swap(b.replace(call, ''), 'o.uv = mv.uv *', 'o.uv = bitcast<vec2f>(v.b.xy) *'));
    return motion ? still(s) : s;
  }
  const kept = U.hooks.filter((h) => {
    const v = cfg.vertex[h.i];
    if (v.families?.length) return !fams || fams.some((f) => v.families.includes(f));
    return !!v.all || !!(need & FLAGGED);
  });
  const wind = !!U.wind && !!(need & WINDY);
  const s0 = edit(src, 'uMove', (b) => {
    if (U.wind && !wind) b = b.replace(U.wind[0], '');
    for (const h of U.hooks) if (!kept.includes(h)) b = b.replace(h.all, '');
    return b;
  });
  return mixed(s0, 'slVs', [...(wind ? [U.wind[1]] : []), ...kept.map((h) => h.test)], kept, motion, !(need & SWAYS), still);
}

/** A vertex shader some of whose vertices move. */
export function mixed(s, entry, tests, kept, motion, calm, unmove) {
  const call = CALL + (motion ? PAST : '') + TAKE;
  let past = motion;
  if (motion && calm) {
    // Only a change of time moves a vertex between the two evaluations.
    const M = read(s);
    if (![...reach(M, kept.map((h) => `uVert${h.i}`))].some((n) => /\b(time|uMvShift)\b/.test(M.fns.get(n).text))) {
      s = unmove(edit(s, entry, (b) => b.replace(call, CALL + TAKE))); past = false;
    }
  }
  // Vertices nothing displaces go around.
  if (tests.includes('true') || !s.includes('o.uv = mv.uv *')) return s;
  const [init, body] = past ? PAST.split('\n  if (') : ['', ''];
  const gated = `  var gcUv = bitcast<vec2f>(v.b.xy);${init}\n  if (gcMoves(m)) {\n${CALL}${past ? '\n  if (' + body : ''}${TAKE}  gcUv = mv.uv;\n  }\n`;
  s = edit(s, entry, (b) => swap(swap(b, past ? call : CALL + TAKE, gated), 'o.uv = mv.uv *', 'o.uv = gcUv *'));
  return swap(s, 'fn uMove(', test(tests) + 'fn uMove(');
}

/**
 * For opaque draws in one texture bank with at most 65536 materials: material and extra share one word. The bank
 * is always 0 there and nothing an opaque draw runs reads the fade code.
 */
export function idsWGSL(src) {
  const decl = '@location(4) @interpolate(flat) id: vec4u,';
  const set = 'o.id = vec4u(m, v.b.w >> 16u, ((e.b.z & 0xffffu) >> 5u) * SL_PER * 4u, e.b.z >> 16u);';
  if (!src.includes(decl) || !src.includes(set)) return src;
  const M = read(src);
  const own = [...M.fns.values()].filter((f) => /\bSlO\b/.test(M.t.slice(f.start, f.body)));
  // Every use must be a read of one component through `o`.
  if (own.some((f) => f.name !== 'slVs' && f.params[0]?.name !== 'o') || (M.t.match(/\bSlO\b/g) ?? []).length !== own.length + 2) return src;
  for (const f of own) if (/\bo\.id\b(?!\.[xyzw]\b)/.test(f.text.replace(set, ''))) return src;
  for (const n of reach(M, ['slOpaque', 'slVs'])) if (/\bo\.id\.w\b/.test(M.fns.get(n).text)) return src;
  const R = { x: '(o.gcId & 0xffffu)', y: '(o.gcId >> 16u)', z: '0u', w: '0u' };
  let s = src;
  for (const f of own.reverse()) s = s.slice(0, f.body + 1) + s.slice(f.body + 1, f.end).replace(set, 'o.gcId = m | (v.b.w & 0xffff0000u);').replace(/\bo\.id\.([xyzw])\b/g, (_, c) => R[c]) + s.slice(f.end);
  return swap(s, decl, '@location(4) @interpolate(flat) gcId: u32,');
}
