
export interface Sky { weather?: string; time?: number; night?: number; wind?: { x: number; z: number } }

const hash = (n: number) => { let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

const HALF = 1200, BREAK = 30, FINAL = 40, GAME = 2 * HALF + BREAK + FINAL;
const JOIN = 1700;
const RIVALS = ['PUR', 'MICH', 'IOWA', 'WIS', 'IND', 'MSU', 'NW', 'NEB'];

interface Basket { at: number; home: boolean; pts: number }
let cached: { n: number; baskets: Basket[] } | null = null;

function baskets(n: number) {
  if (cached?.n === n) return cached.baskets;
  const out: Basket[] = [];
  let at = 0, home = hash(n * 7919) < 0.5, lead = 0;
  for (let i = 1; ; i++) {
    const r = (k: number) => hash(n * 100003 + i * 8 + k);
    at += 11 + r(0) * 13;
    if (at >= 2 * HALF - 2) break;
    const behind = home ? -lead : lead;
    if (r(1) < 0.45 + Math.max(-0.08, Math.min(0.08, behind * 0.012)) + (home ? 0.02 : 0)) {
      const k = r(2), pts = k < 0.3 ? 3 : k < 0.38 ? 1 : 2;
      out.push({ at, home, pts }); lead += home ? pts : -pts;
    }
    home = !home;
  }
  if (lead === 0) out.push({ at: 2 * HALF - 1, home: hash(n * 31 + 5) < 0.6, pts: 2 });
  cached = { n, baskets: out };
  return out;
}

export interface Score { rival: string; home: number; away: number; period: string; clock: string;   scored: 'home' | 'away' | null }

export function score(t: number): Score {
  const all = Math.max(0, t) + JOIN, n = Math.floor(all / GAME), s = all - n * GAME;
  const played = s < HALF ? s : s < HALF + BREAK ? HALF : Math.min(2 * HALF, s - BREAK);
  const period = s < HALF ? '1ST' : s < HALF + BREAK ? 'HALF' : played < 2 * HALF ? '2ND' : 'FINAL';
  let home = 0, away = 0, scored: Score['scored'] = null;
  for (const b of baskets(n)) {
    if (b.at > played) break;
    if (b.home) home += b.pts; else away += b.pts;
    if (played - b.at < 4 && (period === '1ST' || period === '2ND')) scored = b.home ? 'home' : 'away';
  }
  const left = period === 'HALF' || period === 'FINAL' ? 0 : Math.ceil((period === '1ST' ? HALF : 2 * HALF) - played);
  return { rival: RIVALS[n % RIVALS.length], home, away, period, clock: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, scored };
}

export type Icon = 'sun' | 'moon' | 'partly' | 'partlyNight' | 'cloud' | 'rain' | 'storm' | 'fog' | 'snow';
export interface Report {
  kind: string; label: string; icon: Icon; temp: number; high: number; low: number;
  wind: number; from: string; humidity: number; chance: number;
  cover: number; fierce: number; alert: string; line: string;
  hours: { at: string; temp: number; icon: Icon }[];
}

const TABLE: Record<string, [string, string, Icon, number, number, number, number, number, number, number, string]> = {
  clear: ['Sunny', 'Clear', 'sun', 68, 46, 42, 0, 0, 0, 6, 'Dry and pleasant across Champaign County.'],
  cloudy: ['Partly cloudy', 'Partly cloudy', 'partly', 64, 48, 55, 10, 0, 0, 9, 'A mix of sun and clouds through the day.'],
  overcast: ['Cloudy', 'Cloudy', 'cloud', 58, 47, 70, 20, 0.12, 0, 11, 'Gray skies hold over central Illinois.'],
  rain: ['Rain', 'Rain', 'rain', 54, 45, 92, 90, 0.6, 0.3, 13, 'Steady rain. Allow extra time on wet roads.'],
  storm: ['Thunderstorms', 'Thunderstorms', 'storm', 70, 58, 94, 100, 0.62, 1, 27, 'Frequent lightning and gusty winds. Stay indoors.'],
  fog: ['Fog', 'Fog', 'fog', 50, 42, 98, 10, 0, 0, 3, 'Visibility under a quarter mile. Use low beams.'],
  snow: ['Snow', 'Snow', 'snow', 29, 21, 88, 90, 0.7, 0.2, 7, 'Snow building up on walks and side streets.'],
};
const ALERT: Record<string, string> = { storm: 'SEVERE THUNDERSTORM WARNING', fog: 'DENSE FOG ADVISORY', snow: 'WINTER WEATHER ADVISORY' };
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export const clockText = (h: number) => { const m = Math.floor((((h % 24) + 24) % 24) * 60), hr = Math.floor(m / 60); return `${hr % 12 || 12}:${String(m % 60).padStart(2, '0')} ${hr < 12 ? 'AM' : 'PM'}`; };
const hourText = (h: number) => { const hr = ((Math.floor(h) % 24) + 24) % 24; return `${hr % 12 || 12} ${hr < 12 ? 'AM' : 'PM'}`; };
const dark = (h: number) => { const k = ((h % 24) + 24) % 24; return k < 6.3 || k > 19.3; };

export function report(sky: Sky = {}): Report {
  const kind = sky.weather && Object.hasOwn(TABLE, sky.weather) ? sky.weather : 'clear';
  const [day, eve, icon, high, low, humidity, chance, cover, fierce, mph, line] = TABLE[kind];
  const time = Number.isFinite(sky.time) ? sky.time! : 12, night = sky.night !== undefined ? sky.night > 0.5 : dark(time);
  const temp = (h: number) => Math.round(low + (high - low) * (0.5 + 0.5 * Math.cos(((h - 15) / 24) * 2 * Math.PI)));
  const look = (n: boolean): Icon => (n && icon === 'sun' ? 'moon' : n && icon === 'partly' ? 'partlyNight' : icon);
  const w = sky.wind, speed = w ? Math.hypot(w.x, w.z) : 0;
  const from = speed > 0.2 ? COMPASS[(Math.round(Math.atan2(-w!.x, w!.z) / (Math.PI / 4)) + 8) % 8] : 'SW';
  return {
    kind, label: night ? eve : day, icon: look(night), temp: temp(time), high, low,
    wind: mph, from, humidity, chance, cover, fierce,
    alert: ALERT[kind] ?? '', line: kind === 'clear' && night ? 'A clear, calm night across Champaign County.' : kind === 'cloudy' && night ? 'Clouds come and go overnight.' : line,
    hours: [2, 4, 6, 8].map((d) => ({ at: hourText(time + d), temp: temp(time + d), icon: look(dark(time + d)) })),
  };
}

export interface Shot { pic: string; title: string; sub: string }

export const SHOTS: Record<number, Shot[]> = {
  0: [{ pic: 'court1', title: '', sub: '' }, { pic: 'court2', title: '', sub: '' }, { pic: 'court3', title: '', sub: '' }],
  2: [
    { pic: 'wild1', title: 'The Arboretum', sub: 'Morning on the ponds' },
    { pic: 'wild2', title: 'Japan House', sub: 'A quiet house beyond the reeds' },
    { pic: 'wild3', title: 'Pollinatarium Prairie', sub: 'Tallgrass on the south farms' },
  ],
  3: [
    { pic: 'news1', title: 'Quad squirrel makes off with entire sandwich', sub: 'Witnesses say the theft was "clearly planned"' },
    { pic: 'news2', title: 'Late buses keep Campustown moving', sub: 'Riders report shorter waits on Green Street' },
    { pic: 'news3', title: 'Students pull an all-nighter before midterms', sub: 'Library coffee runs out by 2 AM' },
  ],
};
export const TICKER = 'Quad squirrel spotted with entire sandwich   •   MTD buses running on time   •   Farmers market opens Saturday on Lincoln Avenue   •   Alma Mater gets her annual polish   •   ';

export const HOLD = 9;

export function onAir(ch: number, t: number) {
  const list = SHOTS[ch];
  if (!list) return null;
  const k = Math.floor(Math.max(0, t) / HOLD);
  return { shot: list[k % list.length], next: list[(k + 1) % list.length], k, u: (Math.max(0, t) - k * HOLD) / HOLD };
}
