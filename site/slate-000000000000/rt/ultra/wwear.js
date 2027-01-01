// Moderate wear on carriageways, lots and markings, over droad3.js and wroad-look.js. Works on plans already generated.
// Asphalt gains soft, round-shaped patches of faded and darker surface in world space, so that no streak runs along
// the lanes and no seam shows between pieces. Paint chips and dulls. Lines along the traffic keep their full width.
// `?wwear=0` keeps the earlier shading.
import { fl } from '../shade-gpu.js';

const TUNE = {
  tile: 16,        // metres per repeat of the noise: features of about 4, 1.3 and 0.3 m
  broad: 0.26, mid: 0.22, fine: 0.16, // swing of asphalt tone at each scale
  blot: 0.1,      // darkening of the soft stains where no lanes are known
  conc: 0.1, slab: 1.2,
  crack: 1.2,      // size of crack stamps
  loss: 0.075,      // share of paint worn away on lines along the traffic
};

/** Enlarges crack and sealant stamps before they are indexed. Rows: x, z, c, n, 1/w, 1/h, strength, kind, ... */
export function spread(rows, P) {
  for (let i = 0; i < (P.stamps ?? 0); i++) {
    const o = (P.stampAt + i * 3) * 4, k = rows[o + 7];
    if (k !== 0 && k !== 1 && k !== 10) continue;
    const g = k === 0 ? TUNE.crack : 1.1;
    rows[o + 4] /= g; rows[o + 5] /= g;
  }
}

/** Runs after droad3's quiet(), on the same tables. */
export function tables(data, from, P) {
  const kinds = data.length - 11 * 16, slabs = (from + 1 + P.nc * 2) * 4;
  if (kinds < slabs || (kinds - slabs) % 8) return data;
  for (let i = slabs; i < kinds; i += 8) data[i] = 1 + (data[i] - 1) * TUNE.slab;
  for (const k of [0, 10]) { data[kinds + k * 16] = 1.4; for (let c = 5; c < 8; c++) data[kinds + k * 16 + c] = 0.74; }
  for (let c = 5; c < 8; c++) data[kinds + 16 + c] = 0.44;
  return data;
}

const HELP = /* wgsl */`
/** Round-shaped noise about 0, in world space: broad, middle and fine. */
fn wwearNoise(c: roadC) -> vec3f {
  let k = ${fl(1 / TUNE.tile)};
  let q = vec2f(c.p.x * 0.96 - c.p.y * 0.28, c.p.x * 0.28 + c.p.y * 0.96);
  let n = shNoise(q * k, max(c.lod + ${fl(Math.log2(256 / TUNE.tile) - 0.5)}, 0.0)).rgb - 0.5;
  return n * vec3f(1.0, 1.0 - smoothstep(0.4, 1.2, c.px), 1.0 - smoothstep(0.06, 0.22, c.px));
}
var<private> wwearN: vec3f;
`;

export function wear(code) {
  const sub = (a, b) => { const was = code; code = code.replace(a, () => b); if (code === was) console.warn(`wwear: skipped ${a}`); };
  sub('fn matRoadGround(', HELP + 'fn matRoadGround(');
  sub('  r.ero = W.w;\n', '  r.ero = W.w;\n  if (F.det && F.wear) { wwearN = wwearNoise(F.c); }\n');

  // Asphalt.
  sub('var col = base * (a.a * (1.0 + rub * 0.500)', `let ww = wwearN;
    let swing = ww.x * ${fl(TUNE.broad)} + ww.y * ${fl(TUNE.mid)} + ww.z * ${fl(TUNE.fine)};
    // Soft stains settle where traffic has no fixed path, as in car parks.
    let blot = smoothstep(0.12, 0.4, -ww.y - ww.x * 0.5 + ww.z * 0.3) * (1.0 - saturate(F.load * 1.5));
    let aged = vec3f(1.0 + ww.x * 0.03, 1.0, 1.0 - ww.x * 0.04) * ((1.0 + swing) * (1.0 - blot * ${fl(TUNE.blot)}));
    var col = base * aged * (a.a * (1.0 + rub * 0.500)`);
  // Part of the stretched mottle gives way to the round-shaped patches.
  sub('(mix(0.8, 1.2, age) + mottle * 1.9)', '(mix(0.8, 1.2, age) + mottle * 1.6)');

  // Concrete carriageways.
  sub('(0.3 - F.age) * 0.12 + mottle * 0.6;', `(0.3 - F.age) * 0.12 + mottle * 0.6 + (wwearN.x + wwearN.y * 0.8 + wwearN.z * 0.5) * ${fl(TUNE.conc)};`);

  // Paint.
  sub('  let edgeD = hw - abs(uv.y);\n  let rim = select(0.0, 1.0 - smoothstep(0.0, 0.03, edgeD), lined);',
    `  // The game measures across a stripe from one end of each piece. Where that end is cut askew the measure drifts
  // along the piece and runs past its sides, so lines along the traffic take their outline from the mesh alone.
  let edgeD = hw - abs(uv.y);
  let rim = select(0.0, 1.0 - smoothstep(0.0, 0.03, edgeD), lined) * select(1.0, 0.4, F.lined);`);
  sub('let loss = select(0.07 + age * 0.08, 0.04 + age * 0.06, F.lined)',
    `let worn0 = select(0.0, 1.0, F.wear);
  let scuff = saturate(0.5 + wwearN.y * 1.3 + wwearN.z * 0.8 + wwearN.x * 0.5);
  let loss = select(0.07 + age * 0.08, 0.04 + age * 0.06, F.lined) + worn0 * (${fl(TUNE.loss)} * (0.4 + scuff * 1.3)) * select(1.0, 0.3, shape == 2u)`);
  sub('let ev = saturate(0.5 + (r.ero - 0.5) * 0.2 + (0.5 - r.s.h) * 1.0);\n  let soft = clamp(0.1 + F.c.px * 5.0, 0.1, 0.5);',
    `// Chips a few centimetres across, read from the fine noise at a smaller scale.
  var chip = 0.0;
  if (F.det && F.hi && F.wear && F.c.px < 0.05) {
    let cn = shNoise(F.c.p * 0.3, max(F.c.lod + ${fl(Math.log2(256 * 0.3))}, 0.0));
    chip = (cn.g * 0.6 + cn.b * 0.6 - 0.6) * (1.0 - smoothstep(0.025, 0.05, F.c.px));
  }
  let ev = saturate(0.5 + (r.ero - 0.5) * 0.5 + (0.5 - r.s.h) * 0.8 + chip * 0.6);
  let soft = clamp(0.08 + F.c.px * 4.0, 0.08, 0.5);`);
  sub('smoothstep(0.1, 0.5, fpv / hw)), lined);', 'smoothstep(0.1, 0.5, fpv / hw)), lined && !F.lined);');
  // Chipped spots keep a film of paint.
  sub('let keep = mix(smoothstep(loss - soft, loss + soft, ev),', 'let keep = mix(mix(0.15, 1.0, smoothstep(loss - soft, loss + soft, ev)),');
  sub('let body = mix(mix(0.82, 0.96, saturate((ev - loss) * 2.5)), 0.93, far) - scrub * 0.06;',
    'let body = mix(mix(0.72, 0.94, saturate((ev - loss) * 2.5)), 0.9, far) - scrub * 0.06 - worn0 * scuff * 0.08;');
  sub('let worn = mix(pc, vec3f(shLum(pc)), age * 0.08);', 'let worn = mix(pc, vec3f(shLum(pc)), age * 0.08 + worn0 * 0.08) * (1.0 - worn0 * (0.06 + scuff * 0.1));');
  return code;
}

/** Weathering of concrete forecourts and large slabs in r-mat-walk.js. Sidewalks keep their look. */
export function slabs(code, on) {
  const at = '  var rough = matWalkROUGH - trod * 0.1;';
  if (!code.includes(at)) { console.warn('wwear: unfamiliar slab shading'); return code; }
  return code.replace(at, () => `  if (s.param >= 1u && ${on}) {
    // Forecourts and drives: each slab its own tone, soft grime across them and the odd oil mark.
    let k = select(0.6, 1.0, s.param == 2u);
    let n = shNoise(p / 14.0, max(log2(max(fp, 1e-4) * 18.3), 0.0)).rgb - 0.5;
    let grime = smoothstep(-0.1, 0.4, n.x * 0.8 + n.y * 0.8 + (t.z - 0.5) * 0.5);
    let o = (f - (0.3 + h.zx * 0.4)) * size;
    let drip = select(0.0, 1.0 - smoothstep(0.1, 0.9, length(o) + n.z * 0.8 + n.y * 0.5), fract(h.y * 7.31 + h.z * 3.1) < 0.3 && s.param == 2u);
    col *= 1.0 + k * ((h.y - 0.5) * 0.16 + n.y * 0.2 + n.z * 0.14 + 0.08);
    col *= mix(vec3f(1.0), vec3f(0.68, 0.67, 0.65), grime * k) * (1.0 - drip * 0.3);
  }
${at}`);
}
