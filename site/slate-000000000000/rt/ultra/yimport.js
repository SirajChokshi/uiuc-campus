// Constants of the live game that bake/yimport-gen.mjs writes to ultra/yimport/live.json.
//   app.yimport, live()  the whole document ({ sun, air, water, crown, crisp }), or null. Set before plugins load.
//   follow(ours, was, now)   `ours` moved as far as live moved from `was` to `now`
//   sunPath(own, moon)   live's path where it differs from `own(hour, out)`, else `own`
// Data without the file, and values live hasn't changed, leave everything as it was. `?off=yimport` ignores the file.

export const FILE = 'ultra/yimport/live.json';
let doc = null;

export const live = () => doc;
export const use = (d) => (doc = d?.version === 1 ? d : null);

/** Fetches the document. Resolves to it, or to null on data baked without it. */
export async function load(app, off) {
  if (!app.world?.district || off?.has('yimport') || off?.has('u-yimport') || app.Q?.get('yimport') === '0') return use(null);
  try { return use(await (await app.get(FILE)).json()); } catch { return use(null); }
}

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const vec = (v, n = 3) => Array.isArray(v) && v.length === n && v.every(num);
const same = (a, b) => a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a));

/** `ours`, which was tuned while live had `was`, scaled by how live has moved since. */
export function follow(ours, was, now) {
  if (Array.isArray(ours)) return vec(now, ours.length) ? ours.map((v, i) => follow(v, was[i], now[i])) : ours;
  if (!num(now) || same(now, was)) return ours;
  if (same(ours, was)) return now;
  return was > 0 ? Math.max(0, ours * (now / was)) : ours + (now - was);
}

/** Direction toward the sun (or moon) at a clock hour, from live's sampled path. `own` stays while both agree. */
export function sunPath(own, moon = false, S = doc?.sun) {
  const P = moon ? S?.moon : S?.path, n = S?.perHour;
  if (!(n > 0) || !vec(P, (24 * n + 1) * 3)) return own;
  const at = (hour, out = [0, 0, 0]) => {
    const x = (((hour % 24) + 24) % 24) * n, i = Math.min(24 * n - 1, Math.floor(x)), t = x - i, o = i * 3;
    for (let c = 0; c < 3; c++) out[c] = P[o + c] + (P[o + 3 + c] - P[o + c]) * t;
    const l = Math.hypot(out[0], out[1], out[2]) || 1;
    for (let c = 0; c < 3; c++) out[c] /= l;
    return out;
  };
  const d = [0, 0, 0];
  for (let i = 0; i < 24 * n; i++) {
    own(i / n, d);
    for (let c = 0; c < 3; c++) if (Math.abs(d[c] - P[i * 3 + c]) > 1e-4) return at;
  }
  return own;
}

// ---- what live held when the engine's own values were set
const WATER = {
  pond: { shade: [0.04, 0.043, 0.012], sun: [0.058, 0.064, 0.026], slope: 0.026, run: 0 },
  lake: { shade: [0.05, 0.047, 0.004], sun: [0.14, 0.13, 0.006], slope: 0.022, run: 0 },
  ditch: { shade: [0.044, 0.044, 0.01], sun: [0.07, 0.068, 0.028], slope: 0.035, run: 1 },
  garden: { shade: [0.04, 0.044, 0.009], sun: [0.062, 0.066, 0.018], slope: 0.02, run: 0 },
};
const KIND = { 0: 'pond', 1: 'lake', 4: 'ditch', 6: 'garden' };
const CROWN = {
  chroma: 0.87, sun: 0.38, wrap: 0.05, deep: 0.25, cavity: 0.28, peak: 1.35, through: 0.3, glow: 1.2, soak: 0.15,
  fill: 0.65, inner: 0.3, outer: 1.15, zenith: 0.4, scatter: 1.25, away: 0.55, toward: 1.5, hollow: 0.25, exposed: 1.6, under: 0.3, side: 0.17, swrap: 0.5,
};
const WARM = [0.9762263717993361, 1.0064189399993155, 1.0064189399993155], CROSSED = [1.05, 1, 0.7], LOWER = [1, 0.7, 1];
const G = (sun, shade, vary, mottle, rich, clump, conifer, far, knee, ease, low, lift) => ({ sun, shade, calm: 0.04, vary, mottle, rich, clump, conifer, far, knee, ease, low, lift });
const GREENS = {
  lawn: G([0.3, 1, 0.76], [0.27, 1, 1], 0.26, 0.14, 0.06, 0, 0, 0.2, 0.14, 0.3, 0.02, 0),
  crown: G([0.26, 1, 0.86], [0.18, 1, 1.05], 0.32, 0.14, 0.08, 0.2, 0.6, 0.15, 0.1, 0.2, 0.24, 0.3),
  plant: G([0.28, 1, 0.84], [0.25, 1, 1.04], 0.25, 0.1, 0.08, 0, 0.3, 0.15, 0.14, 0.3, 0.1, 0.25),
};
const tone = (t) => [t?.warm, t?.keep, t?.gain];

/** Sets `obj[k]` from live and remembers the engine's own value, so that a later load starts over. */
const kept = new Map();
function set(obj, k, f) {
  let own = kept.get(obj);
  if (!own) kept.set(obj, (own = {}));
  if (!(k in own)) own[k] = obj[k];
  obj[k] = f(own[k]);
}

/** Moves a table of water kinds (wpond.js, wland-water.js) with live's optics. */
export function followWater(kinds, W = doc?.water) {
  for (const [i, name] of Object.entries(KIND)) {
    const K = kinds[i], was = WATER[name], F = W?.FITTED?.[name], slope = W?.OPTICS?.[name]?.slope;
    if (!K) continue;
    set(K, 'shade', (v) => follow(v, was.shade, F?.shade));
    set(K, 'sun', (v) => follow(v, was.sun, F?.sun));
    if ('slope' in K) set(K, 'slope', (v) => follow(v, was.slope, slope));
    if ('wave' in K) set(K, 'wave', (v) => follow(v, was.slope, slope));
    if ('run' in K) set(K, 'run', (v) => follow(v, was.run, F?.running));
  }
}

/** Moves the leaf response of r-leaf-light-wgsl.js in proportion to live's crown light. */
export function followLeaf(L, C = doc?.crown) {
  const c = C?.C ?? {}, g = C?.greens?.LOOK?.crown, was = GREENS.crown;
  const ratio = (a, b) => (num(b) && !same(a, b) ? Math.min(2, Math.max(0.5, b / a)) : 1);
  const by = (k, ...r) => set(L, k, (v) => { const s = r.reduce((a, b) => a * b, 1); return s === 1 ? v : +(v * s).toPrecision(5); });
  const cr = (k) => ratio(CROWN[k], c[k]);
  by('proj', cr('sun'), ratio(was.sun[2], g?.sun?.gain));
  by('amb', cr('fill'), ratio(was.shade[2], g?.shade?.gain));
  by('sat', ratio(0.87, C?.KEEP), ratio(was.sun[1], g?.sun?.keep));
  by('trans', cr('through'));
  by('glow', cr('glow'));
  by('multi', cr('scatter'));
  set(L, 'form', (v) => (num(C?.VOLUME) && !same(C.VOLUME, 1) ? v * (0.5 + 0.5 * Math.min(1, Math.max(0, C.VOLUME))) : v));
}

const fl = (x) => { const s = String(+(+x).toPrecision(6)); return /[.e]/.test(s) ? s : `${s}.0`; };
const v3 = (a) => `vec3f(${a.map(fl).join(', ')})`;

/** Live's value where it moved, as a literal; else the literal the shader has. */
const lit = (text, was, now) => (num(now) && !same(now, was) ? fl(now) : text);
const lit3 = (text, was, now) => (vec(now) && now.some((v, i) => !same(v, was[i])) ? v3(now) : text);

/** Carries live's crown light and daytime greens into the lighting code of shade-light.js. */
export function followLight(code, C = doc?.crown) {
  if (!C) return code;
  const c = C.C ?? {};
  const swap = (text, to) => { if (to !== text) code = code.replace(text, () => to); };
  const k = (text, name) => lit(text, CROWN[name], c[name]);
  const line = (text, build) => swap(text, build(k));

  line('let even = alb * vec3f(0.976, 1.006, 1.006);', () => `let even = alb * ${lit3('vec3f(0.976, 1.006, 1.006)', WARM, C.WARM)};`);
  line('max(mix(vec3f(l0), even, 0.87), vec3f(0.0))', (k) => `max(mix(vec3f(l0), even, ${num(C.KEEP) ? lit('0.87', 0.87, C.KEEP) : k('0.87', 'chroma')}), vec3f(0.0))`);
  line('normalize(L * vec3f(1.0, 0.7, 1.0))', () => `normalize(L * ${lit3('vec3f(1.0, 0.7, 1.0)', LOWER, C.LOWER)})`);
  line('let reach = mix(0.25, 1.0, saturate(pass_ * 1.25)) * mix(0.28, 1.35, saturate(open * 1.2));',
    (k) => `let reach = mix(${k('0.25', 'deep')}, 1.0, saturate(pass_ * 1.25)) * mix(${k('0.28', 'cavity')}, ${k('1.35', 'peak')}, saturate(open * 1.2));`);
  line('let through = mix(0.15, 1.0, pass_)', (k) => `let through = mix(${k('0.15', 'soak')}, 1.0, pass_)`);
  line('let shape = mix(0.3, 1.15, open) * (n.y * 0.4 + 1.0);', (k) => `let shape = mix(${k('0.3', 'inner')}, ${k('1.15', 'outer')}, open) * (n.y * ${k('0.4', 'zenith')} + 1.0);`);
  line('let fill = sunny * (0.90877 * 1.25 * mix(0.55, 1.5, side) * mix(0.25, 1.6, open) * (saturate(-n.y) * 0.3 + 1.0));',
    (k) => `let fill = sunny * (0.90877 * ${k('1.25', 'scatter')} * mix(${k('0.55', 'away')}, ${k('1.5', 'toward')}, side) * mix(${k('0.25', 'hollow')}, ${k('1.6', 'exposed')}, open) * (saturate(-n.y) * ${k('0.3', 'under')} + 1.0));`);
  line('let t = (saturate(0.4 - nl * 0.6) * 0.3 + b2 * b2 * 1.2) * through;', (k) => `let t = (saturate(0.4 - nl * 0.6) * ${k('0.3', 'through')} + b2 * b2 * ${k('1.2', 'glow')}) * through;`);
  const wrap = (text, name) => (num(c[name]) && !same(c[name], CROWN[name]) ? `(nl + ${fl(c[name])}) / ${fl(1 + c[name])}` : text);
  line('let sum = vec3f(1.05, 1.0, 0.7) * t + sunny * (saturate((nl + 0.5) / 1.5) * reach * 0.17) + vec3f(1.08, 0.97, 1.35) * (saturate((nl + 0.05) / 1.05) * reach * 0.38);',
    (k) => `let sum = ${lit3('vec3f(1.05, 1.0, 0.7)', CROSSED, C.CROSSED)} * t + sunny * (saturate(${wrap('(nl + 0.5) / 1.5', 'swrap')}) * reach * ${k('0.17', 'side')}) + vec3f(1.08, 0.97, 1.35) * (saturate(${wrap('(nl + 0.05) / 1.05', 'wrap')}) * reach * ${k('0.38', 'sun')});`);
  line('(0.65 / (li * 0.68774 + 1.0) * shape)', (k) => `(${k('0.65', 'fill')} / (li * 0.68774 + 1.0) * shape)`);

  const D = C.greens;
  if (!D?.LOOK) return code;
  const rows = {
    lawn: 'var sunT = vec3f(0.3, 1.0, 0.76); var shadeT = vec3f(0.27, 1.0, 1.0); var spread = vec3f(0.26, 0.14, 0.06); var hold = vec3f(0.2, 7.1429, 0.3); var dim = vec3f(0.02, 0.0, 0.0);',
    crown: 'sunT = vec3f(0.26, 1.0, 0.86); shadeT = vec3f(0.18, 1.0, 1.05); spread = vec3f(0.32, 0.14, 0.08); hold = vec3f(0.15, 10.0, 0.2); dim = vec3f(0.24, 0.3, 0.6);',
    plant: 'sunT = vec3f(0.28, 1.0, 0.84); shadeT = vec3f(0.25, 1.0, 1.04); spread = vec3f(0.25, 0.1, 0.08); hold = vec3f(0.15, 7.1429, 0.3); dim = vec3f(0.1, 0.25, 0.3);',
  };
  const calm = {};
  for (const [kind, text] of Object.entries(rows)) {
    const w = GREENS[kind], g = D.LOOK[kind];
    if (!g) continue;
    const old = text.match(/vec3f\([^)]*\)/g);
    const now = [
      lit3(old[0], w.sun, tone(g.sun)), lit3(old[1], w.shade, tone(g.shade)),
      lit3(old[2], [w.vary, w.mottle, w.rich], [g.vary, g.mottle, g.rich]),
      lit3(old[3], [w.far, 1 / w.knee, w.ease], [g.far, g.knee > 0 ? 1 / g.knee : NaN, g.ease]),
      lit3(old[4], [w.low, w.lift, w.conifer], [g.low, g.lift, g.conifer]),
    ];
    calm[kind] = num(g.calm) ? g.calm : w.calm;
    let i = 0;
    line(text, () => text.replace(/vec3f\([^)]*\)/g, () => now[i++]));
  }
  line('inner = (a + c) * 0.6 * 0.2 *', () => `inner = (a + c) * 0.6 * ${lit('0.2', GREENS.crown.clump, D.LOOK.crown?.clump)} *`);
  const [a, b, p] = ['lawn', 'crown', 'plant'].map((n) => calm[n] ?? 0.04);
  line('vivid * 0.04,', () => `vivid * ${a === b && b === p ? lit('0.04', 0.04, a) : `select(select(${fl(p)}, ${fl(b)}, kind == 1u), ${fl(a)}, kind == 0u)`},`);
  if (num(D.DAYFOLIAGE) && !same(D.DAYFOLIAGE, 1)) swap('return mix(total, res, w) /', `return mix(total, res, w * ${fl(Math.min(1, Math.max(0, D.DAYFOLIAGE)))}) /`);
  return code;
}
