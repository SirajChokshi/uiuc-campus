// Trees taken from the live game, in a u-trees layer beside or in place of the dtrees kit.
//
// A tree of `trees.lib.index` comes from live when its `leaf.live`, or `place.trees[id].live`, or `place.live` for
// the whole kit, is true or an object of settings. Without any of those, a tree placed `exact` or named after one of
// live's grown models (`tree_red_oak_19`) counts as one too. `live: false` opts out.
// Settings, all optional:
//   shape   true lets dtrees reshape each crown as it does the kit's (default false)
//   bark    true, or a gain [r, g, b], tones the bark (default false)
//   lum, ao                   mean luminance and occlusion of the near foliage
//   impLum, impAo             the same for the impostor
//   open    how open the crown's dappled shade is, 0..1
//   look    false keeps the fixed reference values of the leaf shader
// Means left out are measured by bake/yfoliage-measure.mjs and carried in ultra/r-leaf-dapple/dapple.json.
//
// `?yfoliage=0` treats every tree as the kit's.
import { layerSig } from '../mips.js';

/** What the leaf shader's fixed values were tuned on, measured over the dtrees kit. */
export const REF = { lum: 0.082, ao: 0.85, impLum: 0.086, impAo: 0.41 };

const GROWN = /^(?:(?:live|fine|game)[_-])?(?:tree_)?(?:red_oak|bur_oak|sycamore|sugar_maple|red_maple|linden|sweetgum|american_elm|hackberry|ginkgo|honeylocust|black_walnut|norway_spruce|blue_spruce|white_pine|crabapple|redbud|bald_cypress)_\d+(?:[._]\d+)?(?:[_-].*)?$/;
const obj = (v) => (v && typeof v === 'object' ? v : {});
const num = (v) => (Number.isFinite(v) && v > 0 ? v : 0);

/** Settings of a tree taken from live, or null for one of the kit's. */
export function liveOf(t, index) {
  if (!t) return null;
  const P = index?.place ?? {}, own = obj(P.trees?.[t.id]), said = [P.live, own.live, obj(t.leaf).live].filter((v) => v !== undefined);
  if (said.length) return said.at(-1) ? Object.assign({}, ...said.map(obj)) : null;
  return own.exact || GROWN.test(String(t.id ?? '')) ? {} : null;
}

const mark = (m) => ((m?.param ?? 0) >>> 20) & 15, modeOf = (m) => ((m?.param ?? 0) >>> 8) & 15;
/** Whether a material is drawn foliage of a tree. */
export const drawnLeaf = (m) => !!m && mark(m) === 10 && modeOf(m) >= 1 && modeOf(m) <= 4 && !((m.flags ?? 0) & 16);
export const isImpostor = (m) => modeOf(m) === 4;
const lumOf = (c) => (Array.isArray(c) ? 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] : 0);

/** Trees of a layer taken from live, as [tree, settings]. */
export function liveTrees(L) {
  const index = L?.trees?.lib?.index, out = [];
  for (const t of index?.trees ?? []) { const s = Array.isArray(t?.mats) && liveOf(t, index); if (s) out.push([t, s]); }
  return out;
}

/** Reads the means dtrees measured. Only asked for when the layer holds trees from live. */
export async function liveMeans(app, L = app?.layers?.find((l) => l?.name === 'u-trees')) {
  if (!liveTrees(L).length || !app.get) return null;
  try { const r = await app.get('ultra/r-leaf-dapple/dapple.json'); return r.ok === false ? null : (await r.json()).yfoliage ?? null; } catch { return null; }
}

/** How foliage from live answers light, against the response tuned on the dtrees kit. `?trees=yfHold:0.5,...` tunes it. */
export const YF = {
  yfGain: 1.0,    // light kept
  yfMid: 0.01,    // light of a middling crown, as a share of full sun
  yfHold: 0.5,    // how far brighter light is drawn in
  yfFill: 0.35,   // how far dimmer light is lifted
  yfWarm: 1.2,    // lean of the light toward yellow-green
  yfEven: 0.6,    // share of a model's departure from the usual brightness taken out; read at load
};

const clampK = (v, ref) => (v ? Math.min(4, Math.max(0.25, v / ref)) : 1);
const median = (v) => { const s = v.filter(Boolean).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
const mean = (v) => { const s = v.filter(Boolean); return s.length ? s.reduce((a, b) => a + b, 0) / s.length : 0; };

/**
 * What the trees from live in layer L need: reference scales for near foliage and impostors, which crown radii
 * (bits 24-31 of param) they use, and a gain per material. Null when there are none.
 */
export function liveTable(L, means, even = YF.yfEven) {
  const live = new Map(liveTrees(L)); if (!live.size) return null;
  const rows = [], kit = new Set();
  for (const t of L.trees.lib.index.trees) {
    if (!Array.isArray(t?.mats)) continue;
    const s = live.get(t);
    t.mats.forEach((q, i) => {
      const at = t.m0 + i, m = L.materials?.[at]; if (!drawnLeaf(m)) return;
      if (!s || s.look === false) { kit.add(m.param >>> 24); return; }
      const imp = isImpostor(m), got = means?.[t.id]?.[imp ? 'imp' : 'near'] ?? {};
      const orm = m.tex?.orm !== undefined && m.tex.orm >= 0;
      rows.push({ at, m, imp, orm, got, id: t.id, lum: num(imp ? s.impLum : s.lum) || num(got.lum) || num(lumOf(m.gi?.albedo)), ao: num(imp ? s.impAo : s.ao) || num(got.ao) || (orm ? 0 : 1) });
    });
  }
  const mine = rows; if (!mine.length) return null;
  // Beside kit trees the shader tells live ones by crown radius; a shared radius moves to the nearest free step.
  const moved = new Map();
  for (const r of mine) {
    const was = r.m.param >>> 24; r.rad = was;
    if (!kit.has(was)) continue;
    if (!moved.has(was)) { let q = was; for (let d = 1; d < 256 && kit.has(q); d++) q = [was + d, was - d].find((v) => v >= 10 && v < 256 && !kit.has(v)) ?? was; moved.set(was, q); }
    r.rad = moved.get(was);
  }
  const side = (imp) => {
    const l = mine.filter((r) => r.imp === imp), one = [...new Map(l.map((r) => [r.id, r])).values()];
    const mid = median(one.map((r) => r.lum)), pull = imp ? 0 : even;
    for (const r of l) r.gain = r.lum && mid && pull ? Math.min(2.5, Math.max(0.5, (mid / r.lum) ** pull)) : 1;
    return { lum: clampK(mean(one.map((r) => r.lum * r.gain)), imp ? REF.impLum : REF.lum), ao: clampK(mean(one.map((r) => r.ao)), imp ? REF.impAo : REF.ao),
      under: one.filter((r) => r.orm && r.got.under !== false).length * 2 >= one.length };
  };
  const near = side(false), imp = side(true);
  return { near, imp, rows: mine, radii: kit.size ? [...new Set(mine.map((r) => r.rad))] : null };
}

/**
 * Evens out the brightness of models from live through their material colour, and gives foliage whose material
 * carries no leaf share the share of a leaf. Returns how many materials changed.
 */
export function dressLive(app, L, T) {
  if (!T) return 0;
  const P = app.mipsPlan?.layers?.[L.name], sig = P ? layerSig(L) : null; let n = 0;
  for (const { at, m, orm, got, gain, rad } of T.rows) {
    const q = { ...m };
    if (rad !== m.param >>> 24) q.param = ((m.param & 0xffffff) | (rad << 24)) >>> 0;
    if (Math.abs(gain - 1) > 0.01) { const c = m.color ?? [1, 1, 1, 1]; q.color = [c[0] * gain, c[1] * gain, c[2] * gain, c[3] ?? 1]; }
    if (!orm) { if ((m.metal ?? 0) < 0.1) q.metal = 0.72; if ((m.rough ?? 0.8) > 0.64) q.rough = 0.5; }
    else if (got.leafy < 0.1) T.plain = true;
    if (q.param !== m.param || q.color !== m.color || q.metal !== m.metal || q.rough !== m.rough) { L.materials[at] = q; n++; }
  }
  // A mip plan made for this layer still holds.
  if (sig && n) for (const q of [P, P.over]) if (q?.sig === sig) q.sig = layerSig(L);
  return n;
}

const f = (v) => (Number.isInteger(+v.toFixed(4)) ? (+v.toFixed(4)).toFixed(1) : String(+v.toFixed(4)));

/**
 * Gives the leaf shader the reference values of the trees from live in place of the fixed ones of
 * r-leaf-light-wgsl.js, wleaf2.js and dtrees2-look.js, and eases the light on those trees.
 * Code is returned unchanged without such trees.
 */
export function liveWGSL(code, T, K_ = (n) => f(YF[n])) {
  const head = '  let m = uMat();\n';
  if (!T || !code.includes(head)) return code;
  const k = K_, end = '  treesShare = shLum(D) / max(shLum(D + I), 1e-4);';
  const v4 = (e) => `vec4f(${f(e.lum)}, ${f(e.ao)}, ${T.plain ? '1.0' : '0.0'}, ${e.under ? '1.0' : '0.0'})`;
  let on = '1.0', fn = '';
  if (T.radii) {
    const bits = new Array(8).fill(0); for (const r of T.radii) bits[r >> 5] = (bits[r >> 5] | (1 << (r & 31))) >>> 0;
    fn = `fn yfMine(p: u32) -> f32 { var b = array<u32, 8>(${bits.map((b) => `${b}u`).join(', ')}); let r = p >> 24u; return f32((b[r >> 5u] >> (r & 31u)) & 1u); }\n`;
    on = 'yfMine(s.param)';
  }
  const steps = [
    [head, `${head}  let yfOn = ${on};
  // Scale on reference luminance and occlusion, all leaf, painted undersides.
  let yf = mix(vec4f(1.0, 1.0, 0.0, 1.0), select(${v4(T.near)}, ${v4(T.imp)}, mode == 4u), yfOn);\n`],
    ['grain = clamp(s.ao / max(c.a, 0.05) * 1.25, 0.45, 1.3);', 'grain = clamp(s.ao / max(c.a, 0.05) / yf.y * 1.25, 0.45, 1.3);'],
    ['let leafy = saturate(s.metal * 1.35);', 'let leafy = max(saturate(s.metal * 1.35), yf.z);'],
    ['let painted = smoothstep(0.64, 0.74, s.rough) * leafy;', 'let painted = smoothstep(0.64, 0.74, s.rough) * leafy * yf.w;'],
    ['la / 0.09,', 'la / (0.09 * yf.x),'],
    [/(\* 2\.0 \* )([\d.]+)(, 1e-3\))/, '$1($2 * yf.x)$3'],
    [/(s\.ao \/ max\(sky, 0\.05\) \/ )([\d.]+),/, '$1($2 * yf.y),'],
    [/(\/ max\(w2sun, 1e-3\) \/ )([^,]+), 0\.1, 10\.0\)/, '$1($2 * yf.x), 0.1, 10.0)'],
    [/let dt2X = max\(dt2L - (.+?) \* 0\.5, 0\.0\) \/ (.+?);\n(\s*)D \*= shU\.light\.rgb \* \(outer \* mix\(dt2L, dt2L - (.+?) \* dt2X/, 'let yfTop = $1 * yf.x;\n$3let dt2X = max(dt2L - yfTop * 0.5, 0.0) / yfTop;\n$3D *= shU.light.rgb * (outer * mix(dt2L, dt2L - yfTop * dt2X'],
    [end, `  if (yfOn > 0.0) {
    // Crowns from live come out harsher than live draws them: bright light comes down and dim light up.
    // Judged on the light alone, so that the leaves painted in a card keep their contrast.
    let yfS = shLum(shU.light.rgb);
    let yfOwn = clamp(la / (${f(REF.lum)} * yf.x * max(m.tint.r, 0.02) * 2.0), 0.3, 3.0) * tex;
    let yfL = clamp(shLum(D + I) / yfOwn / max(yfS, 1e-3) / ${k('yfMid')}, 0.03, 30.0);
    let yfC = (vec3f(1.0) + vec3f(0.12, 0.0, -0.25) * ${k('yfWarm')}) * (${k('yfGain')} * mix(1.0, pow(yfL, -select(${k('yfFill')}, ${k('yfHold')}, yfL > 1.0)), smoothstep(1.0, 3.0, yfS) * select(1.0, 0.6, mode == 4u)));
    D *= yfC; I *= yfC;
  }
${end}`],
  ];
  return fn + steps.reduce((c, [a, b]) => c.replace(a, typeof a === 'string' ? () => b : b), code);
}
