import type { Weather } from './api.ts';

export const WEATHERS: readonly Weather[] = ['clear', 'cloudy', 'overcast', 'rain', 'storm', 'fog', 'snow'];

export interface WeatherParams {
  cover: number;
  gloom: number;
  sun: number;
  fog: number;
  fogHeight: number;
  rain: number;
  snow: number;
  storm: number;
  wind: number;
  saturation: number;
}

export const PRESETS: Record<Weather, WeatherParams> = {
  clear:    { cover: 0.4,  gloom: 0,    sun: 1,    fog: 0.0005, fogHeight: 300, rain: 0,    snow: 0, storm: 0, wind: 2.5, saturation: 1.0 },
  cloudy:   { cover: 0.68, gloom: 0.15, sun: 0.72, fog: 0.0006,  fogHeight: 350, rain: 0,    snow: 0, storm: 0, wind: 4,   saturation: 0.98 },
  overcast: { cover: 0.97, gloom: 0.4,  sun: 0.1,  fog: 0.0012,  fogHeight: 300, rain: 0,    snow: 0, storm: 0, wind: 5,   saturation: 0.92 },
  rain:     { cover: 1,    gloom: 0.62, sun: 0.04, fog: 0.0032,  fogHeight: 250, rain: 0.65, snow: 0, storm: 0, wind: 6,   saturation: 0.88 },
  storm:    { cover: 1,    gloom: 1,    sun: 0.02, fog: 0.0055,  fogHeight: 250, rain: 1,    snow: 0, storm: 1, wind: 12,  saturation: 0.84 },
  fog:      { cover: 0.85, gloom: 0.15, sun: 0.18, fog: 0.022,   fogHeight: 45,  rain: 0,    snow: 0, storm: 0, wind: 1,   saturation: 0.85 },
  snow:     { cover: 1,    gloom: 0.25, sun: 0.08, fog: 0.005,   fogHeight: 200, rain: 0,    snow: 1, storm: 0, wind: 3,   saturation: 0.85 },
};

const KEYS = Object.keys(PRESETS.clear) as (keyof WeatherParams)[];

const NEXT: Record<Weather, [Weather, number][]> = {
  clear: [['cloudy', 6], ['fog', 0.6]],
  cloudy: [['clear', 5], ['overcast', 3]],
  overcast: [['cloudy', 4], ['rain', 3], ['fog', 0.7]],
  rain: [['overcast', 4], ['storm', 1.5], ['cloudy', 1]],
  storm: [['rain', 4], ['overcast', 1]],
  fog: [['cloudy', 3], ['clear', 2], ['overcast', 1]],
  snow: [['overcast', 3], ['cloudy', 1]],
};

const ALIASES: Record<string, Weather> = { sunny: 'clear', sun: 'clear', clouds: 'cloudy', thunderstorm: 'storm', rainy: 'rain', foggy: 'fog', mist: 'fog', snowy: 'snow' };

export function parseWeather(s: string | null | undefined): Weather | null {
  const k = s?.trim().toLowerCase() ?? '';
  if ((WEATHERS as readonly string[]).includes(k)) return k as Weather;
  return Object.hasOwn(ALIASES, k) ? ALIASES[k] : null;
}

export function playable(s: string | null | undefined, capture = false): Weather | null {
  const w = parseWeather(s);
  return w === 'snow' && !capture ? null : w;
}

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const approach = (v: number, to: number, step: number) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));

export class WeatherModel {
  weather: Weather;
  readonly now: WeatherParams;
  wetness = 0;
  snowCover = 0;
  auto = true;
  private from: WeatherParams;
  private t = 1;
  private duration = 1;
  private hold: number;
  private rng: () => number;

  constructor(w: Weather, rng: () => number) {
    this.rng = rng;
    this.weather = w;
    this.now = { ...PRESETS[w] };
    this.from = { ...PRESETS[w] };
    this.hold = 5 + rng() * 4;
    this.settle();
  }

  private settle() {
    const p = PRESETS[this.weather];
    Object.assign(this.now, p);
    this.t = 1;
    this.wetness = p.rain > 0 ? 1 : this.weather === 'fog' ? 0.15 : 0;
    this.snowCover = p.snow;
  }

  set(w: Weather, seconds: number) {
    this.weather = w;
    this.hold = this.spell(w);
    if (seconds <= 0) return this.settle();
    Object.assign(this.from, this.now);
    this.t = 0;
    this.duration = seconds;
  }

  private spell(w: Weather) {
    const base = w === 'clear' ? 6 : w === 'storm' || w === 'fog' ? 1.5 : 3;
    return base * (0.7 + this.rng() * 0.8);
  }

  get blending() { return this.t < 1; }

  update(dt: number, hours: number, daylight: number, hour: number): Weather | null {
    if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / this.duration);
      const to = PRESETS[this.weather], k = smooth(0, 1, this.t);
      for (const key of KEYS) {
        const a = this.from[key], b = to[key];
        const wet = key === 'rain' || key === 'snow' || key === 'storm';
        const kk = wet ? (b > a ? smooth(0.35, 1, this.t) : smooth(0, 0.6, this.t)) : k;
        this.now[key] = key === 'fog' || key === 'fogHeight' ? a * (b / a) ** kk : a + (b - a) * kk;
      }
    }
    const s = Math.max(dt, hours * 60), p = this.now;
    const wetTarget = p.rain > 0.05 ? clamp01(0.5 + p.rain) : this.weather === 'fog' ? 0.15 : 0;
    this.wetness = approach(this.wetness, wetTarget, s * (wetTarget > this.wetness ? 0.08 : 0.006 + 0.012 * daylight * p.sun));
    this.snowCover = approach(this.snowCover, p.snow, s * (p.snow > this.snowCover ? 0.05 : p.rain > 0.1 ? 0.05 : 0.015));

    if (!this.auto) return null;
    this.hold -= hours;
    if (this.hold > 0) return null;
    const morning = hour > 3 && hour < 9;
    const options = NEXT[this.weather].map(([w, n]): [Weather, number] => [w, w === 'fog' ? n * (morning ? 4 : 0.3) : n]);
    let pick = this.rng() * options.reduce((a, o) => a + o[1], 0);
    const next = (options.find((o) => (pick -= o[1]) <= 0) ?? options[0])[0];
    this.set(next, 75);
    return next;
  }
}
