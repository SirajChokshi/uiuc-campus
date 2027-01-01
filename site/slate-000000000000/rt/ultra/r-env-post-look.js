// Exposure and grade of r-post across the day and under weather, solved on the CPU from `ctx.shared.rEnv`.
// Shapes follow the game's grade (features/grade/tuning.ts, model.ts, mood.ts). Levels are stops.

export const ENV_POST = {
  /** Range of exposure. */
  limits: [-1.5, 5],
  /** `rEnv.exposure` is this share of the drop in open light (r-env-model.js). */
  follow: 0.6,
  /**
   * Share of that drop by which the expected level moves. Real frames, with lamps and shade, often drop less
   * than open ground, so the rest is left to the meter.
   */
  trust: 0.3,
  /**
   * Stops added to the expected exposure in each state. `low` holds under a low clear sun, `sunset` between
   * golden hour and dusk. `rain` is at full strength; the rain preset has 0.65.
   */
  bias: { low: -0.45, golden: -0.15, sunset: 0.1, dusk: -0.2, night: -1.6, overcast: 0.3, rain: -2.0, storm: 0.6, fog: 0.3 },
  /** Stops taken off the sky alone, so the ground keeps its light while the evening darkens. */
  sky: { low: 0, golden: 0.15, sunset: -0.15, twilight: -0.8 },
  /** Stops added to surfaces alone, contrast around mid grey, and chroma of the sky. */
  form: { twilight: 0.3, contrast: 0.12, skySat: 1.1 },
  /** Share of framing differences made up for at night, in frames [brighter, darker] than expected. */
  nightAdapt: [0.6, 0.3],
  /**
   * Where lamps light the world, night exposure is anchored as in the game's grade (features/grade/tuning.ts):
   * `prior` stops from the daytime level expected, `ev` stops of exposure there. Brighter streets close down;
   * dim ones barely open, at most `open` stops, so quiet places stay dark.
   */
  anchor: { prior: -2.4, ev: -0.15, open: 0.8, close: 2.5 },
  /**
   * Thick fog at night holds lamp light. As in the game's grade the expected level rises `prior` stops, with `ev`
   * stops of exposure there and `adapt` of the share made up for in brighter frames, so lit streets stay lit.
   * `E.rwFog` is how far r-wet shows that fog outdoors.
   */
  nightFog: { prior: 0.55, ev: -0.35, adapt: 0.45 },
  /** Stops exposure closes where `rEnv.busy` is 1, so brightly lit streets keep their contrast. */
  busy: 0.2,
  /** Share of the adaptive white balance left in each state. */
  balance: { golden: 0.15, night: 0, overcast: 0.8 },
  /** Share of the daytime shade treatment left. */
  shade: { golden: 0.6, night: 0, overcast: 0.5 },
  /** Share of the hold on sunlit surfaces left. */
  sun: { golden: 0.6, night: 0, overcast: 0.3 },
  /** Share of added contrast left. */
  contrast: { golden: 1.1, night: 0.4, overcast: 0.9, fog: 0.5 },
  /** Chroma gain. */
  sat: { golden: 1.05, dusk: 1.05, night: 0.85 },
  /** Further chroma taken from dim tones at night. */
  scotopic: 0.35,
  /** Gains on red and blue, in stops of blue over red, for shadows and highlights. */
  tint: { golden: [-0.2, -0.6], sunset: [-0.15, -0.25], dusk: [0.3, 0.15], twilight: [0.25, 0.1], night: [0.3, 0.05], rain: [0.1, 0.15] },
  /** Bloom for lamps: strength added and threshold (exposed luminance) at full night. */
  bloom: { add: 0.5, from: 0.6, wide: 0.15, weather: 0.6 },
  /** How much faster exposure follows while the clock runs fast. */
  hurry: 6,
};

const clamp01 = (x) => (x > 0 ? (x < 1 ? x : 1) : 0);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const num = (x, d = 0) => (Number.isFinite(x) ? x : d);

export const ROWS = 7;

/** Fills `o` (ROWS vec4) for state E. `day` is the daytime chain's settings. */
export function solvePost(E, day, o = new Float32Array(ROWS * 4)) {
  solveRows(E, day, o);
  // Under the thick air r-wet lays (`E.rwVeil`) the sky takes the local exposure of surfaces, so far shapes leave no outline.
  o[27] = clamp01(num(E.rwVeil));
  return o;
}

function solveRows(E, day, o) {
  const P = ENV_POST, M = day.meter ?? {}, G = day.glare ?? { share: 0.06, from: 1.2 };
  const night = clamp01(num(E.night)), golden = clamp01(num(E.golden)), deck = clamp01(num(E.deck));
  const lamps = clamp01(num(E.lamps)), busy = clamp01(num(E.busy)) * Math.max(lamps, night);
  const rain = clamp01(num(E.rain)), storm = clamp01(num(E.storm)), fog = clamp01(num(E.fog)), wet = clamp01(num(E.wet));
  // Twilight peaks between day and night.
  const dusk = 4 * night * (1 - night) * (1 - 0.5 * deck), dark = night * night;
  const ev = num(E.exposure), drop = ev / P.follow, el = num(E.sunElev, 30), clear = (1 - deck) * clamp01(num(E.direct, 1));
  const low = smooth(24, 10, el) * smooth(-3, 1, el) * clear, sunset = smooth(6, 1.5, el) * smooth(-5, -1, el) * clear;
  // Blue hour: the sun is down and the sky still carries the light.
  const twi = smooth(0, -4, el) * smooth(-13, -7, el) * (1 - 0.6 * deck);
  const pick = (t) => mix(mix(mix(1, t.golden ?? 1, golden), t.overcast ?? 1, deck), t.night ?? 1, night);

  const B = P.bias;
  const bias = B.low * low + B.sunset * sunset + B.golden * golden + B.dusk * dusk + B.night * dark + (B.overcast * deck + B.rain * rain + B.storm * storm + B.fog * fog) * (1 - night) - P.busy * busy;
  // The expected level moves with the light, so metering corrects only framing and leaves dusk and night darker.
  // Offsets and factors on the daytime rule, whatever its constants are.
  const adapt = M.adapt ?? 0.7;
  o[0] = -drop * P.trust;
  o[1] = ev * P.trust + bias;
  o[2] = mix(1, P.nightAdapt[0] / adapt, night);
  o[3] = mix(1, P.nightAdapt[1] / adapt, night);
  const A = P.anchor, held = E.lit ? dark : 0;
  o[0] = mix(o[0], A.prior, held);
  o[1] = mix(o[1], A.ev - (M.base ?? 0.2) - P.busy * busy, held);
  o[22] = mix(8, A.open, held); o[23] = mix(8, A.close, held);
  const fogged = held * clamp01(num(E.rwFog));
  if (fogged > 0) {
    const F = P.nightFog;
    o[0] += F.prior * fogged; o[1] += (F.ev + P.busy * busy) * fogged; o[2] *= mix(1, F.adapt, fogged);
  }

  // Fog and storm mist fill the frame; balancing them away warms the ground and leaves the sky apart.
  o[4] = pick(P.balance) * (1 - sunset) * (1 - 0.85 * Math.max(storm, smooth(0.006, 0.02, num(E.fogDensity))));
  o[5] = pick(P.shade);
  o[6] = pick(P.sun);
  o[7] = pick(P.contrast) * mix(1, P.contrast.fog, fog);

  o[8] = num(E.saturation, 1) * mix(mix(1, P.sat.golden, golden), P.sat.night, dark * (1 - twi)) * mix(1, P.sat.dusk, dusk);
  o[9] = P.scotopic * dark * (1 - 0.5 * busy) * (1 - twi);
  o[10] = E.fast ? P.hurry : 1;
  // Lightning must not drive exposure.
  o[11] = clamp01(num(E.flash));

  const T = P.tint;
  for (let i = 0; i < 2; i++) o[12 + i] = T.golden[i] * golden + T.sunset[i] * sunset + T.dusk[i] * dusk + T.twilight[i] * twi + T.rain[i] * rain * (1 - night) + T.night[i] * dark * (1 - 0.4 * busy);
  const glow = Math.max(lamps * (0.5 + 0.5 * night), 0) * (1 + P.bloom.weather * Math.max(fog, rain, wet * 0.5));
  o[14] = G.share + P.bloom.add * glow;
  o[15] = mix(G.from, P.bloom.from, clamp01(glow));
  o[16] = P.bloom.wide * clamp01(glow);
  o[17] = mix(1, 0.4, dark); // compression of vivid colours, eased so lamps keep theirs
  o[18] = 1 - night;         // share of the daytime treatment of the sky
  o[19] = (1 - night) * (1 - lamps) * (1 - 0.5 * deck); // share of the correction for mixed sun and shade
  o[21] = 0;
  o[20] = P.sky.low * low + P.sky.golden * golden + P.sky.sunset * sunset + P.sky.twilight * twi;
  o[24] = P.form.twilight * twi; o[25] = P.form.contrast * golden; o[26] = mix(1, P.form.skySat, twi); o[27] = 0;
  E.rnOpen?.grade(o);
  return o;
}
