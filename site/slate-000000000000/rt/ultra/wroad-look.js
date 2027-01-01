// Cleaner concrete carriageways: less tan, less broad grime and crisper slab joints. Asphalt is untouched.
// Constants only, so it costs nothing. `?wroadgrey=0` keeps the earlier concrete.

const TUNE = { keep: 0.45, warm: 0.5, grime: [0.6, 0.58, 0.55] };

export function neutral(code) {
  const m = /const matRoadCONC = vec3f\(([^)]*)\);/.exec(code);
  if (!m) { console.warn('wroad: no concrete colour found'); return code; }
  const c = m[1].split(',').map(Number), l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const v3 = (a) => `vec3f(${a.map((v) => v.toFixed(4)).join(', ')})`;
  const edits = [
    [m[0], `const matRoadCONC = ${v3(c.map((v) => l + (v - l) * TUNE.keep))};`],
    ['vec3f(0.04, 0.0, -0.05) * clamp(warm', `${v3([0.04 * TUNE.warm, 0, -0.05 * TUNE.warm])} * clamp(warm`],
    ['(0.3 - F.age) * 0.12 + mottle;', '(0.3 - F.age) * 0.12 + mottle * 0.6;'],
    ['(1.05 - brake * worn * 0.17)', '(1.03 - brake * worn * 0.11)'],
    ['mix(col, col * vec3f(0.58, 0.52, 0.45), max(gk * 0.9, gw * gw * 0.6))', `mix(col, col * ${v3(TUNE.grime)}, max(gk * 0.7, gw * gw * 0.3))`],
    // Joints: steadier darkness, a little wider, held further off, with less halo.
    ['let k = T.w * mix(vec2f(0.5), vec2f(1.0, 1.05), v)', 'let k = max(T.w, 0.85) * mix(vec2f(0.8), vec2f(1.1, 1.15), v)'],
    ['matRoadJoint(jd, vec2f(0.006, 0.007) + v * 0.004, fp)', 'matRoadJoint(jd, vec2f(0.009, 0.010) + v * 0.003, fp)'],
    ['pow(w / ww, vec2f(0.6))', 'pow(w / ww, vec2f(0.4))'],
    ['col = mix(col, matRoadSEAL, j * 0.85);', 'col = mix(col, matRoadSEAL, j * 0.95);'],
    ['max(hl.x, hl.y) * (0.07 + F.age * 0.06)', 'max(hl.x, hl.y) * (0.04 + F.age * 0.03)'],
  ];
  for (const [a, b] of edits) { if (code.includes(a)) code = code.replace(a, b); else console.warn(`wroad: skipped ${a}`); }
  return code;
}
