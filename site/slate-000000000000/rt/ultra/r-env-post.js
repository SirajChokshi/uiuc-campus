// r-env-post: carries r-post's gi chain through the day, night and weather, driven by `ctx.shared.rEnv`.
// It builds a second set of pipelines from the chain's own shaders at load and runs them only while
// `rEnv.live` is true. At 15:45 clear the untouched chain runs. Both share textures and adaptation state.
// Every edit stands alone: one whose anchor is gone is skipped with a warning, and exposure, tint and bloom
// have fallbacks.
import { fl } from '../shade-gpu.js';
import { ENV_POST, ROWS, solvePost } from './r-env-post-look.js';
import { lowPost } from './r-env-post-low.js';
import { easePost } from './r-env-post-ease.js';

const SLOT = 15;
const DECL = `@group(0) @binding(${SLOT}) var<uniform> renvP: array<vec4f, ${ROWS}>;
// 0: prior, shift, adapt down, adapt up. 1: balance, shade, sun, contrast. 2: chroma, scotopic, hurry, flash.
// 3: shadow tint, highlight tint, bloom, bloom threshold. 4: bloom width, calm, sky treatment, mixed-light correction.
// 5: stops off the sky, exposure shift applied here when the meter could not take it, most the meter may open and close.
// 6: stops added to surfaces, contrast around mid grey, chroma of the sky, share of the sky graded as a surface.
fn renvLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn renvGain(t: f32) -> vec3f {
  let g = exp2(select(vec3f(-0.5 * t, 0.0, 0.5 * t), vec3f(-0.35, -0.1, 0.65) * t, t < 0.0));
  return g / renvLum(g);
}
// Chroma and tint for the hour. Dim tones lose colour and turn cool at night; lamps keep theirs.
// Warmth belongs to surfaces; the sky carries its own.
fn renvGrade(c0: vec3f, sky: f32) -> vec3f {
  var c = max(c0, vec3f(0.0)) * exp2(renvP[5].y + renvP[6].x * (1.0 - sky));
  let l0 = log2(max(renvLum(c), 1e-6) / 0.18);
  c *= exp2(clamp(l0 + 1.5, -3.0, 3.0) * renvP[6].y * (1.0 - sky));
  let y = max(renvLum(c), 1e-6); let l = log2(y / 0.18);
  let dim = 1.0 - smoothstep(-3.0, 0.5, l);
  let o = max(mix(vec3f(y), c, mix(renvP[2].x * (1.0 - renvP[2].y * dim), renvP[2].x * renvP[6].z, sky)), vec3f(0.0));
  let t = mix(renvP[3].x, renvP[3].y, smoothstep(-2.5, 1.5, l));
  return o * renvGain(select(t, t * (1.0 - 0.8 * sky), t < 0.0));
}
`;
const N = '(-?[0-9.]+(?:e-?[0-9]+)?)';
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function editor(label, code, log) {
  const e = {
    code, n: 0,
    has: (re) => re.test(e.code),
    /** One independent edit. `quiet` skips silently when the anchor is absent. */
    edit(name, re, to, quiet = false) {
      if (re.test(e.code)) { e.code = e.code.replace(re, to); e.n++; return true; }
      if (!quiet) { log.push(`${label}: ${name}`); if (label !== 'rpost-gi-direct') console.warn(`r-env-post: skipped "${name}" in ${label}; its anchor changed`); }
      return false;
    },
    /** Wraps the value of `let name = ...;`. */
    wrap(name, v, f, quiet) { return e.edit(name, new RegExp(`\\b(let|var)\\s+${v}\\s*(?::\\s*f32\\s*)?=\\s*([^;]+);`), (_, k, x) => `${k} ${v} = ${f(`(${x})`)};`, quiet); },
    scale(name, token, by, quiet) { return e.edit(name, new RegExp(esc(token) + '(?![\\w.])'), () => `(${token} * ${by})`, quiet); },
  };
  return e;
}

function meter(e, C, S) {
  const M = C.meter ?? {}, [lo, hi] = ENV_POST.limits, base = fl(M.base ?? 0.2);
  const rule = e.edit('exposure rule', new RegExp(`let\\s+rule\\s*=\\s*clamp\\(\\s*${N}\\s*\\+\\s*${N}\\s*\\*\\s*\\(\\s*${N}\\s*-\\s*now\\s*\\)\\s*,\\s*${N}\\s*,\\s*${N}\\s*\\)\\s*;`),
    (_, b, a, p, l, h) => `let renvShort = ${p} + renvP[0].x - now;
  let renvFix = ${a} * select(renvP[0].w, renvP[0].z, renvShort < 0.0) * renvShort;
  let rule = clamp(${b} + clamp(renvFix, -renvP[5].w, renvP[5].z), ${l}, ${h});`);
  S.rule = rule;
  S.goal = e.edit('exposure goal', /\blet\s+goal\s*=\s*([^;]+);/, (_, x) => {
    const y = x.replace(new RegExp(`(${N}\\s*\\*\\s*smoothstep\\([^()]*,\\s*rule\\s*\\))`), '$1 * renvP[1].y');
    return `let renvGoal = clamp(${base} + (${y}) + renvP[0].y, ${fl(lo)}, ${fl(hi)}) - ${base};
  let goal = mix(renvGoal, ex.z, select(renvP[2].w, 0.0, rpostU.a.y > 0.5 || ex.w < 0.5));`;
  });
  e.edit('fast clock', /\blet\s+dt\s*=\s*([^;]+);/, (_, x) => `let dt = (${x}) * renvP[2].z;`);
  e.edit('exposure limits', new RegExp(`(ex\\s*=\\s*vec4f\\(\\s*clamp\\([^;]*?),\\s*${N}\\s*,\\s*${N}\\s*\\)`), (_, x, l, h) => `${x}, ${fl(Math.min(+l, lo - 1))}, ${fl(Math.max(+h, hi + 1))})`);
  e.edit('shade weight', /\blet\s+shade\s*=\s*smoothstep\(([^,]+),([^,]+),([^;]+)\);/, (_, a, b, x) => `let shade = smoothstep(${a},${b}, (${x})${S.goal ? ' - renvP[0].y' : ''}) * renvP[1].y;`);
  e.edit('white balance', /\blet\s+was\s*=\s*state\.wb;/, (x) => `g = mix(vec3f(1.0), g, renvP[1].x); ${x}`);
}

function bright(e, C, S) {
  const B = C.glare ?? { from: 1.2, knee: 0.8 };
  S.bright = e.edit('bloom threshold', /(let\s+y\s*=[^;]*;)[\s\S]*?return[^;]*;/, (_, y) => `${y}
  let th = renvP[3].w; let kn = ${fl(B.knee / B.from)} * th;
  let k = clamp(y - th + kn, 0.0, 2.0 * kn);
  return c * (max(k * k / (4.0 * kn), y - th) / y);`);
}

const up = (e) => e.edit('bloom width', new RegExp(`(mix\\([^;]*?,\\s*)${N}(\\s*\\)\\s*,\\s*1\\.0\\s*\\))`), (_, a, w, b) => `${a}min(${w} + renvP[4].x, max(${w}, 0.95))${b}`);

function grade(e, C) {
  const share = C.glare?.share ?? 0.06;
  const bloom = e.edit('bloom strength', /(textureSampleLevel\(\s*glow\s*,[^;]*?\.rgb\s*)\*\s*[^;]+;/, '$1* renvP[3].z;');
  e.wrap('contrast', 'punch', (x) => `${x} * renvP[1].w`);
  // Newer chains open frames that mix sun and shade; lamp pools would set that off at night.
  e.wrap('mixed light', 'mixed', (x) => `${x} * renvP[4].w`, true);
  e.wrap('sun hold', 'sunny', (x) => `${x} * renvP[1].z`);
  e.scale('sun dimming', 'rpostU.more.z', 'renvP[1].z');
  e.wrap('sun split', 'split', (x) => `${x} * renvP[1].z`);
  e.wrap('sky level', 'dome', (x) => `${x} * renvP[4].z - renvP[5].x`);
  // Under thick fog or storm haze sky and far surfaces are one colour and are graded alike.
  e.wrap('fogged sky', 'sky', (x) => `${x} * (1.0 - renvP[6].w)`, true);
  e.wrap('sky mask', 'air', (x) => `max(${x}, sky * saturate(abs(renvP[5].x) * 4.0) * smoothstep(-4.0, -2.0, l))`);
  e.wrap('local balance', 'plain', (x) => `${x} * renvP[1].x`);
  e.scale('vivid compression', 'saturate(rpostU.more.x)', 'renvP[4].y');

  const sky = /\blet\s+sky\s*=/.test(e.code) ? 'sky' : '0.0';
  let more = '';
  if (!bloom && /\bvar\s+glow\s*:/.test(e.code) && /\bvar\s+rpostLin\s*:/.test(e.code) && /\bvar\s+c\s*=/.test(e.code)) {
    more = `c += textureSampleLevel(glow, rpostLin, i.uv, 0.0).rgb * max(renvP[3].z - ${fl(share)}, 0.0) * exp2(rpostEx.x) * rpostU.sw.y;\n  `;
  }
  // The statement that looks up the display table.
  const look = /[^;{}\n]*textureSampleLevel\(\s*table\s*,[^;]*;/;
  const at = look.exec(e.code);
  if (at && /\bvar\s+c\s*=/.test(e.code)) {
    const line = at[0];
    if (/rlookAt\(\s*c\s*\*\s*exp2\(\s*shift\s*\)\s*\)/.test(line)) {
      e.edit('tint', look, () => `${more}c = renvGrade(c * exp2(shift), ${sky});\n  ${line.replace(/rlookAt\(\s*c\s*\*\s*exp2\(\s*shift\s*\)\s*\)/, 'rlookAt(c)').trim()}`);
      return;
    }
    e.edit('tint', look, () => `${more}c = renvGrade(c, ${sky});\n  ${line.trim()}`);
    return;
  }
  // Last resort: tint the displayed colour.
  log.push(`${label}: tint`); if (label !== 'rpost-gi-direct') console.warn('r-env-post: no usable table lookup; tinting the displayed colour');
  e.edit('tint', /return\s+vec4f\(\s*([^,;]+),([^;]*)\);\s*\}\s*$/, (_, o, a) => `return vec4f(pow(saturate(renvGrade(pow(max(${o}, vec3f(0.0)), vec3f(2.2)) * 0.5, ${sky}) * 2.0), vec3f(1.0 / 2.2)),${a}); }`);
}
const patchFor = (label) => (label.startsWith('rpost-gi-up') ? up : label === 'rpost-gi-grade' || label === 'rpost-gi-direct' ? grade
  : label === 'rpost-gi-meter' ? meter : label === 'rpost-gi-bright' ? bright : null);

/** The edited shader for one pass of the chain, or null when nothing in it applies. */
export function envShader(label, code, C, S = {}, log = []) {
  const f = patchFor(label);
  if (!f) return null;
  const e = editor(label, code, log);
  f(e, C, S);
  return e.n ? DECL + e.code : null;
}

/**
 * Stands in for `build` (buildGi). Without `rEnv` it is `build` itself. The function returned has the same
 * result, plus `now()` giving the chain to run this frame and `cut()` telling whether exposure must snap.
 */
export function envPost(ctx, build, G, opts, C) {
  const E = ctx.shared.rEnv;
  if (!E) return build(G, opts);
  const W = Object.create(G), twin = new Map(), byPipe = new Map(), groups = new WeakMap(), draws = new Map(), S = {}, log = [];
  const make = (kind) => (label, code, ...rest) => {
    const P = G[kind](label, code, ...rest), mine = envShader(label, code, C, S, log);
    if (mine) twin.set(P, G[kind](label.replace('rpost-gi', 'renv-post'), mine, ...rest));
    return P;
  };
  W.compute = make('compute'); W.pass = make('pass');
  const more = (list) => { const l = list.slice(); l[SLOT] = buf; return l; };
  W.bind = (P, list) => {
    const g = G.bind(P, list), Q = twin.get(P);
    if (Q) { byPipe.set(P.pipe, Q.pipe); groups.set(g, G.bind(Q, more(list))); }
    return g;
  };
  W.draw = (P, out, list, o) => {
    const D = G.draw(P, out, list, o), Q = twin.get(P);
    if (Q) draws.set(D, G.draw(Q, out, more(list), o));
    return D;
  };
  const buf = G.uniform(ROWS * 16), u = new Float32Array(ROWS * 4);
  const inner = build(W, opts);

  return (T, ldr, ex) => {
    draws.clear();
    const day = inner(T, ldr, ex);
    const live = {
      jobs: day.jobs.map((j) => (groups.has(j.group) ? { ...j, pipe: byPipe.get(j.pipe), group: groups.get(j.group) } : j)),
      grade: draws.get(day.grade), direct: draws.get(day.direct),
    };
    day.cut = () => !!E.snap;
    day.now = () => {
      if (!E.live) return day;
      solvePost(E, C, u);
      lowPost(E, C, u, E.frame ?? null); easePost(E, C, u, E.frame ?? null);
      // Without a patched goal the shift is applied in the grade instead.
      if (!S.goal) { u[21] = u[1] + (S.rule ? 0 : u[0] * (C.meter?.adapt ?? 0.7)); u[1] = 0; }
      G.d.queue.writeBuffer(buf, 0, u);
      return live;
    };
    return day;
  };
}
