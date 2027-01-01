// Sun and moon path, weather and light levels of the game (src/modules/render: astro.ts, weather.ts, env.ts,
// features/sky), anchored so that 15:45 clear gives exactly the engine's daytime light. No GPU or DOM use.

const RAD = Math.PI / 180, LAT = 40.1075, LON = -88.2272, DAY = 275, UTC = -5;
export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
export const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const satc = (a, k) => { const l = lum(a); return a.map((v) => Math.max(0, l + (v - l) * k)); };
const chroma = (a) => scale(a, 1 / Math.max(lum(a), 1e-12));

// ---- path. +x east, +y up, -z north. Early October, Central Daylight Time.
function solar(hour) {
  const g = ((2 * Math.PI) / 365) * (DAY - 1 + (hour - 12) / 24);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  return { decl, ha: ((hour * 60 + eq + 4 * LON - 60 * UTC) / 4 - 180) * RAD };
}
function equatorial(ha, decl, out) {
  const phi = LAT * RAD, cd = Math.cos(decl), sd = Math.sin(decl), ch = Math.cos(ha);
  out[0] = -cd * Math.sin(ha); out[1] = Math.sin(phi) * sd + Math.cos(phi) * cd * ch; out[2] = -(Math.cos(phi) * sd - Math.sin(phi) * cd * ch);
  return out;
}
export const sunDirection = (hour, out = [0, 0, 0]) => { const s = solar(hour); return equatorial(s.ha, s.decl, out); };
export const moonDirection = (hour, out = [0, 0, 0]) => { const s = solar(hour); return equatorial(s.ha + 200 * RAD, 6 * RAD - s.decl * 0.5, out); };
export function hourAtElevation(deg, rising = false) {
  const y = Math.sin(deg * RAD), d = [0, 0, 0];
  let lo = rising ? 1 : 13, hi = rising ? 13 : 25;
  for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if ((sunDirection(mid, d)[1] > y) === rising) hi = mid; else lo = mid; }
  return (lo + hi) / 2;
}
export const wrapHour = (h) => ((h % 24) + 24) % 24;
const NAMED = { dawn: () => hourAtElevation(3, true), sunrise: () => hourAtElevation(3, true), morning: () => 9.5, noon: () => 13, day: () => 13,
  afternoon: () => hourAtElevation(24), golden: () => hourAtElevation(7), sunset: () => hourAtElevation(2), dusk: () => hourAtElevation(-5), night: () => 22.5, midnight: () => 0 };
/** "17.5", "17:30" or a name such as "dusk". Null when not understood. */
export function parseHour(s) {
  if (typeof s === 'number') return Number.isFinite(s) ? wrapHour(s) : null;
  if (s == null || !String(s).trim()) return null;
  const k = String(s).trim().toLowerCase();
  if (Object.hasOwn(NAMED, k)) return NAMED[k]();
  const m = /^(-?\d+(?:\.\d+)?|\.\d+)(?::(\d{1,2}))?$/.exec(k);
  return m ? wrapHour(Number(m[1]) + (m[2] ? Number(m[2]) / 60 : 0)) : null;
}

// ---- weather
const W = (cover, gloom, sun, fog, fogHeight, rain, snow, storm, wind, saturation) => ({ cover, gloom, sun, fog, fogHeight, rain, snow, storm, wind, saturation });
export const PRESETS = {
  clear: W(0.4, 0, 1, 0.0005, 300, 0, 0, 0, 2.5, 1.0),
  cloudy: W(0.68, 0.15, 0.72, 0.0006, 350, 0, 0, 0, 4, 0.98),
  overcast: W(0.97, 0.4, 0.1, 0.0012, 300, 0, 0, 0, 5, 0.92),
  rain: W(1, 0.62, 0.04, 0.0032, 250, 0.65, 0, 0, 6, 0.88),
  storm: W(1, 1, 0.02, 0.0055, 250, 1, 0, 1, 12, 0.84),
  fog: W(0.85, 0.15, 0.18, 0.022, 45, 0, 0, 0, 1, 0.85),
  snow: W(1, 0.25, 0.08, 0.005, 200, 0, 1, 0, 3, 0.85),
};
export const WEATHERS = Object.keys(PRESETS);
const KEYS = Object.keys(PRESETS.clear);
const ALIAS = { sunny: 'clear', sun: 'clear', clouds: 'cloudy', thunderstorm: 'storm', rainy: 'rain', foggy: 'fog', mist: 'fog', snowy: 'snow' };
export const parseWeather = (s) => { const k = String(s ?? '').trim().toLowerCase(); return Object.hasOwn(PRESETS, k) ? k : Object.hasOwn(ALIAS, k) ? ALIAS[k] : null; };
const approach = (v, to, s) => (v < to ? Math.min(to, v + s) : Math.max(to, v - s));

export class Weather {
  constructor(w = 'clear') { this.now = { ...PRESETS[w] }; this.from = { ...this.now }; this.set(w, 0); }
  set(w, seconds = 0) {
    this.weather = w;
    if (seconds > 0) { Object.assign(this.from, this.now); this.t = 0; this.span = seconds; return; }
    const p = PRESETS[w]; Object.assign(this.now, p); this.t = 1;
    this.wet = p.rain > 0 ? 1 : w === 'fog' ? 0.15 : 0; this.cover = p.snow;
  }
  get blending() { return this.t < 1; }
  update(dt, hours, day) {
    const p = this.now;
    if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / this.span);
      const to = PRESETS[this.weather], k = smooth(0, 1, this.t);
      for (const key of KEYS) {
        const a = this.from[key], b = to[key], wet = key === 'rain' || key === 'snow' || key === 'storm';
        const kk = wet ? (b > a ? smooth(0.35, 1, this.t) : smooth(0, 0.6, this.t)) : k;
        p[key] = key === 'fog' || key === 'fogHeight' ? a * (b / a) ** kk : a + (b - a) * kk;
      }
    }
    const s = Math.max(dt, hours * 60), wt = p.rain > 0.05 ? clamp01(0.5 + p.rain) : this.weather === 'fog' ? 0.15 : 0;
    this.wet = approach(this.wet, wt, s * (wt > this.wet ? 0.08 : 0.006 + 0.012 * day * p.sun));
    this.cover = approach(this.cover, p.snow, s * (p.snow > this.cover ? 0.05 : p.rain > 0.1 ? 0.05 : 0.015));
  }
}

// ---- light
/** The state the daytime look was made for. */
export const HOME = { hour: 15.75, key: [6.29, 5.9, 4.95], sky: [0.2484, 0.3054, 0.4487] };

// Sun elevation in degrees, then chroma of sunlight, mean sky, horizon and zenith from the game's atmosphere.
const AIR = [
  [-10, 3.143, 0.463, 0.011, 0.506, 1.036, 2.101, 0.726, 1.052, 1.291, 0.469, 1.027, 2.3],
  [-6, 3.143, 0.463, 0.011, 0.685, 0.993, 1.996, 0.941, 1, 1.175, 0.634, 0.987, 2.207],
  [-4, 3.143, 0.463, 0.011, 0.856, 0.954, 1.875, 1.181, 0.953, 0.935, 0.778, 0.953, 2.122],
  [-2, 3.143, 0.463, 0.011, 0.915, 0.939, 1.858, 1.226, 0.938, 0.951, 0.813, 0.941, 2.133],
  [0, 3.143, 0.463, 0.011, 0.913, 0.954, 1.711, 1.329, 0.919, 0.831, 0.807, 0.956, 2.001],
  [2, 2.525, 0.642, 0.058, 0.809, 0.988, 1.679, 1.174, 0.969, 0.793, 0.726, 0.984, 1.961],
  [4, 2.003, 0.785, 0.175, 0.725, 1.008, 1.726, 1.032, 1.005, 0.853, 0.659, 1.001, 1.993],
  [7, 1.63, 0.878, 0.349, 0.651, 1.022, 1.812, 0.907, 1.031, 0.967, 0.598, 1.013, 2.06],
  [10, 1.45, 0.919, 0.475, 0.61, 1.027, 1.878, 0.839, 1.042, 1.055, 0.563, 1.017, 2.113],
  [15, 1.303, 0.95, 0.608, 0.573, 1.031, 1.951, 0.78, 1.05, 1.151, 0.533, 1.021, 2.171],
  [20, 1.228, 0.964, 0.687, 0.556, 1.033, 1.985, 0.753, 1.054, 1.197, 0.519, 1.022, 2.196],
  [30, 1.154, 0.977, 0.774, 0.541, 1.034, 2.014, 0.729, 1.057, 1.237, 0.506, 1.024, 2.214],
  [45, 1.108, 0.984, 0.835, 0.531, 1.035, 2.039, 0.714, 1.058, 1.267, 0.497, 1.025, 2.228],
];
function air(deg, at) {
  let i = 1; while (i < AIR.length - 1 && deg > AIR[i][0]) i++;
  const a = AIR[i - 1], b = AIR[i], t = clamp01((deg - a[0]) / (b[0] - a[0]));
  return [lerp(a[at], b[at], t), lerp(a[at + 1], b[at + 1], t), lerp(a[at + 2], b[at + 2], t)];
}
const curve = (pts) => (d) => {
  if (d <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (d <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return Math.exp(lerp(Math.log(y0), Math.log(y1), (d - x0) / (x1 - x0))); }
  return pts[pts.length - 1][1];
};
const SKY_LEVEL = curve([[-16, 0.004], [-13, 0.01], [-10, 0.035], [-8, 0.1], [-6, 0.22], [-4, 0.33], [-2, 0.43], [0, 0.48], [4, 0.56], [10, 0.7], [25, 0.92], [50, 1]]);
const SUN_LEVEL = curve([[-1, 0.001], [0, 0.1], [1, 0.28], [2, 0.46], [4, 0.68], [7, 0.82], [12, 0.88], [20, 0.92], [30, 0.96], [50, 1]]);
const FILL_LEVEL = curve([[-14, 0.27], [-9, 0.29], [-5, 0.38], [-2, 0.52], [1, 0.64], [3, 0.72], [7, 0.78], [12, 0.85], [25, 0.97], [45, 1]]);
const GLOW = [[0, [1, 0.4, 0.12]], [3, [1, 0.47, 0.15]], [6, [1, 0.54, 0.2]], [12, [1, 0.66, 0.34]], [22, [1, 0.86, 0.68]]];
const MOON = [0.7, 0.82, 1.0], NIGHT_Z = [0.007, 0.0105, 0.02], NIGHT_H = [0.022, 0.027, 0.04], CITY = [0.046, 0.035, 0.028];

function sunChroma(deg) {
  const c = air(deg, 1), o = [1.05 * Math.max(c[0], 0.05) ** 0.72, Math.max(c[1], 0.05) ** 0.72, 0.93 * Math.max(c[2], 0.05) ** 0.72];
  o[1] = Math.max(o[1], o[0] * 0.5); o[2] = Math.max(o[2], o[0] * 0.18);
  const base = chroma(o), w = smooth(24, 12, deg) * 0.75;
  if (w <= 0) return base;
  let i = 1; while (i < GLOW.length - 1 && deg > GLOW[i][0]) i++;
  const [a, ca] = GLOW[i - 1], [b, cb] = GLOW[i];
  return chroma(mixc(base, chroma(mixc(ca, cb, clamp01((deg - a) / (b - a)))), w));
}

/** The game's solve, in its own units. */
function raw(hour, p) {
  const sd = sunDirection(hour), md = moonDirection(hour), y = sd[1], deg = Math.asin(y) / RAD;
  const night = smooth(0.1, -0.12, y), deck = smooth(0.6, 1, p.cover);
  const g = 0.21 * SKY_LEVEL(deg) * smooth(-0.29, -0.17, y);
  const mean = scale(air(deg, 4), g), hor = scale(air(deg, 7), g), zen = scale(air(deg, 10), g);
  const sunC = satc(sunChroma(deg), lerp(1, 0.3, deck)), sunI = deg < -1 ? 0 : 5.1 * SUN_LEVEL(deg) * smooth(-1, 0.5, deg);
  const up = smooth(-0.02, 0.2, md[1]), dark = smooth(-0.08, -0.25, y), moonI = 0.42 * up * dark;
  const late = smooth(0.02, -0.2, y), nz = scale(NIGHT_Z, late), nh = scale(NIGHT_H, late), glow = scale(CITY, late);
  const dayL = (0.55 + 0.45 * smooth(0, 0.6, y)) * smooth(-0.14, 0.12, y);
  const deckC = add(add(scale([0.9, 0.96, 1.05], lerp(0.6, 0.16, p.gloom) * dayL), scale([0.03, 0.03, 0.036], night)), scale([0.014, 0.009, 0.005], deck * late));
  const veil = Math.max(deck * 0.85, smooth(0.004, 0.02, p.fog) * 0.7), thick = smooth(0.002, 0.015, p.fog);
  const bySun = y > -0.1;
  const key = bySun ? scale(sunC, sunI * p.sun) : scale(MOON, moonI * lerp(0.25, 1, p.sun));
  const nightH = add(nh, scale(glow, 0.85));
  const fogC = mixc(mixc(add(hor, nightH), deckC, Math.max(deck, thick * 0.8)), scale(deckC, 1.05), thick * 0.5);
  const zenC = mixc(add(zen, nz), deckC, veil);
  const airPart = mixc(add(add(mean, mixc(nh, nz, 0.8)), scale(glow, 0.15)), scale(deckC, 1.1), veil);
  const fillC = chroma(satc(airPart, lerp(0.55, 0.38, smooth(0.35, 0.1, y)) + 0.19 * smooth(0, -0.08, y)));
  const want = lerp(0.11, lerp(0.2, 0.36, deck) * lerp(1, 0.8, p.gloom), smooth(-0.2, 0.25, y));
  const fill = lerp(0.39 * FILL_LEVEL(deg) * (1 + 0.3 * smooth(0.4, 0.85, p.cover) * (1 - night)),
    want * lerp(lerp(1.3, 0.85, smooth(0, 0.6, p.gloom)), 0.85, night), deck);
  return { sd, md, y, deg, night, deck, bySun, key, fill: scale(fillC, fill), fogC, zenC, deckC, veil, thick, moonI };
}
const REF = raw(HOME.hour, PRESETS.clear);
const kKey = HOME.key.map((v, i) => v / REF.key[i]), kSky = HOME.sky.map((v, i) => v / REF.fill[i]);
const kSeen = 0.48 / lum(REF.fogC);
const put = (o, a) => { o[0] = a[0]; o[1] = a[1]; o[2] = a[2]; };

export const state = () => ({
  hour: HOME.hour, weather: 'clear', sunDir: [0, 1, 0], moonDir: [0, -1, 0], keyDir: [0, 1, 0], keyColor: [0, 0, 0], skyColor: [0, 0, 0],
  fogColor: [0, 0, 0], deckColor: [0, 0, 0], zenithColor: [0, 0, 0], groundColor: [0, 0, 0], keyGain: [1, 1, 1], skyGain: [1, 1, 1],
  sunElev: 0, moon: 0, night: 0, golden: 0, lamps: 0, daylight: 1, shadow: 1, exposure: 0,
  cloud: 0, gloom: 0, deck: 0, direct: 1, rain: 0, snow: 0, snowCover: 0, fog: 0, fogDensity: 0, fogHeight: 300, wet: 0, storm: 0,
  flash: 0, flashDir: [0, 1, 0], wind: [0, 0, 0], saturation: 1,
});

/**
 * Fills `S` for an hour and weather. `home` holds the engine's own 15:45 values { key, sky }.
 * Light stays in the game's compressed range, so lamps and three.js movers keep their meaning at every hour.
 */
export function solve(S, hour, p, wet, cover, home = HOME) {
  const r = raw(hour, p), { y, deg, night, deck } = r;
  S.hour = hour; S.sunElev = deg; S.night = night; S.deck = deck; S.moon = r.bySun ? 0 : 1;
  put(S.sunDir, r.sd); put(S.moonDir, r.md);
  const k = r.bySun ? r.sd : r.md, ky = Math.max(k[1], 0.12), kl = Math.hypot(k[0], ky, k[2]);
  S.keyDir[0] = k[0] / kl; S.keyDir[1] = ky / kl; S.keyDir[2] = k[2] / kl;
  // The anchor's tint belongs to daylight; moonlight and overcast take only its level.
  const tint = r.bySun ? 1 - deck : 0, tintS = 1 - Math.max(deck, night), mK = lum(home.key) / lum(REF.key), mS = lum(home.sky) / lum(REF.fill);
  for (let i = 0; i < 3; i++) {
    S.keyColor[i] = r.key[i] * lerp(mK, (kKey[i] * home.key[i]) / HOME.key[i], tint);
    S.skyColor[i] = r.fill[i] * lerp(mS, (kSky[i] * home.sky[i]) / HOME.sky[i], tintS);
    S.keyGain[i] = S.keyColor[i] / home.key[i]; S.skyGain[i] = S.skyColor[i] / home.sky[i];
    S.fogColor[i] = r.fogC[i] * kSeen; S.zenithColor[i] = r.zenC[i] * kSeen;
  }
  // Mean radiance of a closed cloud deck as drawn; haze and mirrored sky meet it there.
  const heavy = smooth(0.4, 1, p.gloom), dg = (lum(S.fogColor) * 0.5 * 0.3 ** Math.sqrt(heavy)) / 0.85;
  S.deckColor[0] = (0.93 - 0.08 * heavy) * dg; S.deckColor[1] = 0.99 * dg; S.deckColor[2] = (1.08 + 0.04 * heavy) * dg;
  const alb = mixc([0.16, 0.15, 0.12], [0.7, 0.72, 0.75], cover);
  for (let i = 0; i < 3; i++) S.groundColor[i] = (S.skyColor[i] + (S.keyColor[i] * Math.max(0.15, k[1])) / Math.PI) * alb[i] * 1.6;
  S.golden = smooth(20, 9, deg) * smooth(-2, 1.5, deg) * (1 - deck) * p.sun;
  S.lamps = smooth(0.25, 0.7, night + p.gloom * 0.35 * deck);
  S.daylight = clamp01(smooth(-0.14, 0.12, y) * lerp(1, lerp(0.75, 0.45, p.gloom), deck));
  S.shadow = lerp(0.35, 1, smooth(0.05, 0.6, p.sun));
  // Stops of exposure a frame of this light is expected to need beyond the daytime rule.
  const open = lum(S.skyColor) + (lum(S.keyColor) * Math.max(ky, 0)) / Math.PI, open0 = lum(home.sky) + (lum(home.key) * REF.y) / Math.PI;
  S.exposure = Math.min(4, Math.max(-1, 0.6 * Math.log2(open0 / Math.max(open, 1e-4))));
  S.cloud = p.cover; S.gloom = p.gloom; S.direct = p.sun; S.rain = p.rain; S.snow = p.snow; S.snowCover = cover; S.storm = p.storm; S.wet = wet;
  S.fogDensity = p.fog; S.fogHeight = p.fogHeight; S.fog = clamp01(Math.log(p.fog / 0.0005) / Math.log(44)); S.saturation = p.saturation;
  return S;
}
