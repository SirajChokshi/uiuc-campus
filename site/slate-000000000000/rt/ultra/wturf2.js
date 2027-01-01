// wturf2: finer grain on lawn and blades that take the light of the ground they stand in.
// r-leaf-plants.js builds both into its turf response. ?wturf2=0 leaves them out.
//
// Grain: the two noises that mottled the lawn now work at a finer scale and reach further, and clumps shade sunlight
// more than sky light. No lookup is added.
//
// Blades: the stock lookup reads the sun 0.2 m above a blade. Under a low sun that moves dappled light a third of a
// metre off the pattern on the lawn, so dark blades stand out against lit ground. Here a blade reads the sun where
// the view ray through it meets the lawn.

export const TURF2 = {
  clump: 0.2,     // swing of tone across clumps
  relief: 0.15,   // further swing of sunlight across clumps, from their self-shadowing
  seat: 0.03,     // usual height in metres of a lit point on a blade
  follow: 0.85,   // how far a blade's sun lookup moves toward the ground seen behind it
  bladeTone: 0.7, // share of root to tip shading kept
};

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toFixed(5)));

export const turf2On = (Q) => Q?.get('wturf2') !== '0';

// Held in a constant, which the bundler follows where the file exists.
const GRASS = '../gc/wturf-blade.js';
let found;
/** Whether blades may be seated: without gc-wturf, or with one that takes seated blades (WTURF_SEAT). */
export async function seatReady(app) {
  if (!app.switch) return true;
  return (found ??= import(GRASS).then((m) => m.WTURF_SEAT >= 1, () => true));
}

export function turf2WGSL() {
  return /* wgsl */`
/** Offset from a point on a blade, h of the way up, to where its sun is read. */
fn leafPlSeat(V: vec3f, h: f32) -> vec3f {
  let up = ${f(TURF2.seat * 2)} * h;
  let run = min(up / max(V.y, 0.05), 0.5) * ${f(TURF2.follow)};
  return vec3f(-V.x * run, 0.02 - V.y * run, -V.z * run);
}
`;
}

/** Rewrites the turf response. Returns the code unchanged when its shape is unknown. */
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

/** Moves the sun lookup of blades in shEval. gc-wturf recognizes the call to leafPlSeat. */
export function turf2Seat(code) {
  return code.replace('let at = select(s.pos, s.pos + vec3f(0.0, 0.2, 0.0), blades);', 'let at = select(s.pos, s.pos + vec3f(leafPlSeat(V, saturate((s.ao - 0.85) * 6.67))), blades);');
}
