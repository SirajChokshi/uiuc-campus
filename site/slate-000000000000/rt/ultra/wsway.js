// Sway of shrubs, bed planting, prairie grass and crops, carried by the vertex hook of trees.js.
// The motion follows the game's nature/realism/planting-shading.ts (bed planting) and nature/shading.ts (library
// plants such as prairie grass and crops) in the wind of a clear day. The bake keeps no sway per vertex, so each
// plant material gets a class at load and the amplitude is rebuilt from the vertex's place in the plant.
// Only plants near the eye move. `?plantsway=0` turns it off, `?plantsway=2` doubles it.

import { layerSig } from '../mips.js';

const DISPLACE = 128, FADE = 32, TAKEN = 16 | 64 | 128;
/** Spare material flag bits that carry the class to the vertex shader. */
const SHIFT = 16;
const BED = 1, GRASS = 2, STIFF = 3, IVY = 4, WILD = 5, CROP = 6;

/** The game's wind on a clear day: 2.5 m/s toward -45 degrees, scaled by 0.22. */
export const WIND = [0.389, -0.389];

/** Per class: amplitude in metres per unit of wind and the distance at which sway ends. */
export const CLASSES = {
  [BED]: { amp: 0.015, reach: 16 },
  [GRASS]: { amp: 0.047, reach: 22 },
  [STIFF]: { amp: 0.0053, reach: 8 },
  [IVY]: { amp: 0.0047, reach: 8 },
  [WILD]: { amp: 1.6, reach: 22 },
  [CROP]: { amp: 0.027, reach: 16 },
};

const texOf = (L, tier) => { const s = new Set(); for (const c of L.cells ?? []) if (c?.tier === tier) for (const t of c.tex ?? []) s.add(t); return s; };

/** Class of a plant material, or 0 for one that stays still. */
export function classOf(m, crops, atlas) {
  const p = (m?.param ?? 0) >>> 0, fl = m?.flags ?? 0, mode = (p >>> 8) & 15, tk = (p >>> 12) & 15, gl = (p >>> 16) & 15, r = p >>> 24;
  if ((m?.family !== 'foliage' && m?.family !== 3) || ((p >>> 20) & 15) !== 10 || (mode !== 5 && mode !== 6) || !r) return 0;
  // Static planter foliage has no fade flag.
  if (!(fl & FADE) || fl & TAKEN || fl >>> SHIFT) return 0;
  const t = m.tex?.color;
  if (crops.has(t)) return CROP;
  // Kit shrubs and ground cover (bake/r-leaf-plants-kit.mjs) are glossier and pass less light.
  if (mode === 5 && gl >= 8 && tk <= 8) return gl >= 11 ? 0 : STIFF;
  if (mode === 6) return atlas.has(t) ? GRASS : WILD;
  return r <= 2 ? IVY : BED;
}

/** Marks the plant materials of u-trees for sway. Returns how many. */
export function markSway(app) {
  const L = app.world?.district && app.layers?.find((l) => l.name === 'u-trees');
  if (!L?.materials) return 0;
  const crops = texOf(L, 'crops');
  for (const c of L.cells ?? []) if (c && c.tier !== 'crops' && c.tier !== 'far') for (const t of c.tex ?? []) crops.delete(t);
  const atlas = new Set();
  (L.textures ?? []).forEach((t, i) => { if (t?.name === 'veg_planting_atlas' || (t?.w ?? 0) >= 2048) atlas.add(i); });
  const P = app.mipsPlan?.layers?.[L.name], sig = P ? layerSig(L) : null;
  let n = 0;
  L.materials.forEach((m, i) => {
    const c = classOf(m, crops, atlas);
    if (c) { L.materials[i] = { ...m, flags: (m.flags | DISPLACE | (c << SHIFT)) >>> 0 }; n++; }
  });
  // A mip plan made for this layer still holds.
  if (sig && n) for (const q of [P, P.over]) if (q?.sig === sig) q.sig = layerSig(L);
  return n;
}

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toFixed(5)));

export const swayCall = `  if ((v.flags >> ${SHIFT}u) != 0u && (mode == 5u || mode == 6u)) { o.pos += wswayAt(v); return o; }\n`;

export function swayWGSL(gain = 1) {
  const pick = (k) => Object.entries(CLASSES).reduce((s, [c, C]) => `select(${s}, ${f(C[k])}, c == ${c}u)`, '0.0');
  const most = Math.max(...Object.values(CLASSES).map((C) => C.reach));
  return /* wgsl */`
/** Offset of a plant vertex in the wind. */
fn wswayAt(v: UVert) -> vec3f {
  let d = v.pos - F.eye.xyz; let d2 = dot(d, d);
  if (d2 > ${f(most * most)} || !v.inst || v.shadow) { return vec3f(0.0); }
  let c = v.flags >> ${SHIFT}u;
  let reach = ${pick('reach')};
  let fade = 1.0 - smoothstep(reach * 0.65, reach, sqrt(d2));
  if (fade <= 0.0) { return vec3f(0.0); }
  let k = ${pick('amp')};
  let y = max(v.local.y, 0.0);
  // Plants pressed flat or leaning give less.
  let up = select(1.0, clamp((v.pos.y - v.origin.y) / max(y, 0.05), 0.0, 1.0), y > 0.1);
  let wild = c >= ${WILD}u;
  var amp = k * clamp(0.15 + y * 1.3, 0.2, 1.3);
  if (c == ${CROP}u) { amp = k + 0.039 * y; }
  else if (wild) {
    let h = max(v.height * 0.9, 0.3); let u = min(y / h, 1.2);
    amp = (u * sqrt(u) * 0.35 + min(length(v.local.xz) / h, 0.6) * 0.45 + 0.1) * min(h / 12.0, 1.5) * k;
  }
  amp *= up * fade * ${f(gain)};
  let w = vec2f(${f(WIND[0])}, ${f(WIND[1])}); let ws = length(w);
  let t = v.time;
  // The phase runs smoothly over the ground, so that a plant nudged aside keeps its rhythm.
  let o = select(v.origin.xz, v.pos.xz, c == ${CROP}u);
  let ph = dot(o, vec2f(2.3, 1.7)) + dot(o, vec2f(0.3, 0.23));
  if (wild) {
    let gust = 0.5 * sin(t * 0.9 + ph) + 0.25 * sin(t * 2.1 + ph * 1.7) + 0.6;
    let fl = sin(t * 7.0 + dot(v.local, vec3f(3.1, 2.3, 2.7))) * amp * 0.12 * ws;
    let s = w * (gust * amp);
    return vec3f(s.x + fl, fl * 0.7, s.y - fl);
  }
  let gust = 0.5 * sin(t * 1.1 + ph) + 0.6;
  let fl = sin(t * 6.0 + ph + dot(v.local, vec3f(5.1, 4.3, 4.7))) * amp * (ws + 0.2) * 0.18;
  let s = w * (gust * amp);
  return vec3f(s.x + fl, fl * 0.6, s.y - fl);
}
`;
}
