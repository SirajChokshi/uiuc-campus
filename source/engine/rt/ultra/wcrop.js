


export const MARK = 200;
const SOIL = 12 << 8;

export const CROP = {
  cropGain: 1.9,
  cropOpen: 0.4,
  cropEven: 0.6,
  cropTop: 0.06,
  soilSun: 0.45,
  soilSky: 0.8,
};

const isPlant = (m) => {
  const p = (m?.param ?? 0) >>> 0, mode = (p >>> 8) & 15;
  return (m?.family === 'foliage' || m?.family === 3) && ((p >>> 20) & 15) === 10 && (mode === 5 || mode === 6);
};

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

export function soilWGSL(K_, on, reach) {
  return  `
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
