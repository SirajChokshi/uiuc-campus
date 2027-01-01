// Light on crop fields and on the soil between their rows, for r-leaf-plants.js.
// The plant baker lights each crop tile as a lone shrub and fits its brightness without the instance tint, so
// fields come out dark and harsh. Crop plants cast no shadow here, which leaves the soil under them in full sun.
// Only data that holds crop fields gets this code. `?wcrop=0` turns it off.

/** Radius byte that marks a crop material. The baker gives plants at most 10. */
export const MARK = 200;
/** Ground param of the crop soil: layer 11 + 1 in bits 8-15. */
const SOIL = 12 << 8;

export const CROP = {
  cropGain: 1.9,   // reflectance scale
  cropOpen: 0.4,   // share of the self-shadowing of a lone shrub that a field keeps
  cropEven: 0.6,   // share of the baked sky contrast taken out
  cropTop: 0.06,   // how soon bright direct light on a field rolls off
  soilSun: 0.45,   // share of sunlight reaching the soil between rows
  soilSky: 0.8,    // share of sky light kept there
};

const isPlant = (m) => {
  const p = (m?.param ?? 0) >>> 0, mode = (p >>> 8) & 15;
  return (m?.family === 'foliage' || m?.family === 3) && ((p >>> 20) & 15) === 10 && (mode === 5 || mode === 6);
};

/**
 * Marks the materials of crop plants. Crop cells list the textures their plants use; a texture that any other
 * kind of cell uses is left alone. Returns { count, reach, soil } or null when there are no crops.
 */
export function markCrops(app) {
  const L = app.world?.district && app.layers?.find((l) => l.name === 'u-trees');
  if (!L?.cells || !L.materials) return null;
  const tex = new Set(); let reach = 0;
  for (const c of L.cells) if (c?.tier === 'crops') { for (const t of c.tex ?? []) tex.add(t); reach = Math.max(reach, c.reach ?? 0); }
  if (!tex.size) return null;
  for (const c of L.cells) if (c && c.tier !== 'crops' && c.tier !== 'far') for (const t of c.tex ?? []) tex.delete(t);
  let count = 0;
  L.materials.forEach((m, i) => {
    if (!tex.has(m?.tex?.color) || !isPlant(m)) return;
    L.materials[i] = { ...m, param: ((m.param & 0xffffff) | (MARK << 24)) >>> 0 };
    count++;
  });
  if (!count) return null;
  const soil = app.layers.some((l) => l.materials?.some((m) => (m?.family === 'ground' || m?.family === 2) && m.param === SOIL));
  return { count, reach: reach || 144, soil };
}

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toFixed(5)));

/** Gives marked crops in leafPlShrub the response of a closed canopy. */
export function cropWGSL(code, K_) {
  const steps = [
    ['  var sky: f32; var thin: f32;', `  let crop = own && (s.param >> 24u) == ${MARK}u;\n  var sky: f32; var thin: f32;`],
    ['  // Petals pass their own colour', `  if (crop) { alb *= ${K_('cropGain')}; sky = mix(sky, 0.75, ${K_('cropEven')}); thin = mix(thin, 0.7, ${K_('cropEven')}); }\n  // Petals pass their own colour`],
    ['select(1.0, 0.6, clump));', `select(select(1.0, 0.6, clump), ${K_('cropOpen')}, crop));`],
    ['  let na = normalize(n + vec3f(0.0, 0.6, 0.0));', `  if (crop) { D /= 1.0 + shLum(D) / max(shLum(shU.light.rgb), 1e-4) / ${K_('cropTop')}; }\n  let na = normalize(n + vec3f(0.0, 0.6, 0.0));`],
  ];
  if (!steps.every(([a]) => code.includes(a))) return code;
  return steps.reduce((c, [a, b]) => c.replace(a, () => b), code);
}

/** Shades the soil under standing crops. Beyond the distance crops are drawn to, the ground stays as it was. */
export function soilWGSL(K_, on, reach) {
  return /* wgsl */`
fn wcropSoil(s: Surf) -> Surf {
  if (s.param != ${SOIL}u || (s.family & 255u) != 2u || !${on}) { return s; }
  let k = 1.0 - smoothstep(${f(reach * 0.7)}, ${f(reach)}, distance(s.pos.xz, shU.eye.xz));
  var o = s;
  shLit *= mix(1.0, ${K_('soilSun')}, k);
  o.ao *= mix(1.0, ${K_('soilSky')}, k);
  return o;
}
`;
}
export const SOIL_HOOK = 'return wcropSoil(s);';
