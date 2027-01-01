




export const TURF2 = {
  clump: 0.2,
  relief: 0.15,
  seat: 0.03,
  follow: 0.85,
  bladeTone: 0.7,
};

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toFixed(5)));

export const turf2On = (Q) => Q?.get('wturf2') !== '0';

const GRASS = '../gc/wturf-blade.js';
let found;
export async function seatReady(app) {
  if (!app.switch) return true;
  return (found ??= import(GRASS).then((m) => m.WTURF_SEAT >= 1, () => true));
}

export function turf2WGSL() {
  return  `
/** Offset from a point on a blade, h of the way up, to where its sun is read. */
fn leafPlSeat(V: vec3f, h: f32) -> vec3f {
  let up = ${f(TURF2.seat * 2)} * h;
  let run = min(up / max(V.y, 0.05), 0.5) * ${f(TURF2.follow)};
  return vec3f(-V.x * run, 0.02 - V.y * run, -V.z * run);
}
`;
}

export function turf2Turf(code, K_) {
  const a = code.indexOf('  var clumpK = 0.0;'), b = code.indexOf('  let turfSat = ');
  if (a < 0 || b < a) return code;
  const body = `  var clumpK = 0.0; var relief = 0.0;
  if (high) {
    let fadeK = 1.0 - smoothstep(0.03, 0.1, foot);
    if (fadeK > 0.0) {
      let q = vec2f(s.pos.x * 0.8 - s.pos.z * 0.6, s.pos.x * 0.6 + s.pos.z * 0.8);
      let c1 = leafPlNoise(q * 2.2) - 0.5;
      let c2 = (leafPlNoise(q.yx * 16.0 + 7.0) - 0.5) * (1.0 - smoothstep(0.012, 0.035, foot));
      clumpK = (c1 * 0.9 + c2 * 1.5) * fadeK;
      relief = (c2 * 1.5 + c1 * 0.2) * fadeK * ${K_('relief')} * green;
    }
  }
  // Kept gentle and centred on the usual share of dry turf, so a mown lawn reads even and keeps its colour.
  let dry = 0.2 + (smoothstep(0.05, 0.4, broad + clumpK * 0.4) - 0.2) * ${K_('dry')};
  let patchy = mix(vec3f(0.97, 1.04, 0.95), vec3f(1.22, 1.06, 0.95), dry) * (1.0 + ${K_('clump')} * clumpK - 0.15 * broad);
  alb *= mix(vec3f(1.0), patchy, green * ${K_('patch')});
`;
  const steps = [
    [`let k = ${K_('blade')} * (1.0 - smoothstep(0.005, 0.016, foot));`, `let k = ${K_('blade')} * ${K_('bladeTone')} * (1.0 - smoothstep(0.005, 0.016, foot));`],
    ['(kd * far * ', '(kd * (1.0 + relief) * far * '],
  ];
  let out = code.slice(0, a) + body + code.slice(b);
  if (!steps.every(([x]) => out.includes(x))) return code;
  for (const [x, y] of steps) out = out.replace(x, () => y);
  return turf2WGSL() + out;
}

export function turf2Seat(code) {
  return code.replace('let at = select(s.pos, s.pos + vec3f(0.0, 0.2, 0.0), blades);', 'let at = select(s.pos, s.pos + vec3f(leafPlSeat(V, saturate((s.ao - 0.85) * 6.67))), blades);');
}
