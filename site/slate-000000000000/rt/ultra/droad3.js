// More worn asphalt and quieter concrete slabs on top of droad2.js, with no extra texture reads.
// `?droad3=0` keeps droad2's shading.

const TUNE = { slab: 0.6, grain: 1.7, coarse: 1.6, tone: 0.9, track: 0.5 };

/** Pulls slab tones further together. Runs after droad2's calm(). */
export function quiet(data, from, P) {
  const kinds = data.length - 11 * 16, slabs = (from + 1 + P.nc * 2) * 4;
  if (kinds < slabs || (kinds - slabs) % 8) return data;
  for (let i = slabs; i < kinds; i += 8) { data[i] = 1 + (data[i] - 1) * TUNE.slab; data[i + 1] *= TUNE.slab; }
  // Cracks and crazing read more clearly.
  for (const k of [0, 10]) for (let c = 5; c < 8; c++) data[kinds + k * 16 + c] = 0.7;
  return data;
}

const f = (v) => v.toFixed(3);
export function worn(code) {
  const sub = (a, b) => { const was = code; code = code.replace(a, b); if (code === was) console.warn(`droad3: skipped ${a}`); };
  sub('(t.z * t.z * 2.0 - 1.0) * 1.3 + (b * b * 2.0 - 1.0) * 1.2', `(t.z * t.z * 2.0 - 1.0) * ${f(TUNE.grain)} + (b * b * 2.0 - 1.0) * ${f(TUNE.coarse)}`);
  sub('let base = matRoadASPH * (mix(0.8, 1.2, age) + mottle * 1.5);', `let base = matRoadASPH * ${f(TUNE.tone)} * (mix(0.8, 1.2, age) + mottle * 1.9);`);
  sub('(1.0 + rub * 0.35) * (1.0 - oil * 0.3)', `(1.0 + rub * ${f(TUNE.track)}) * (1.0 - oil * 0.45)`);
  return code;
}
