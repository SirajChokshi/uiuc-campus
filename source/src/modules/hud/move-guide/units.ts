import { distance } from '../util.ts';

const KM = 1.609344, FT = 0.3048;

let live: (() => boolean) | undefined;
export function showUnits(metric: () => boolean) { live = metric; }

const kmh = (mph: number, round: boolean) => {
  const v = mph * KM;
  return round && mph % 5 === 0 && mph >= 10 ? Math.round(v / 5) * 5 : Math.round(v);
};
const metres = (m: number) => distance(Math.max(5, m), true);

export function inUnits(t: string, metric = live?.() ?? false, advice = true): string {
  if (!metric || !t || !/\d/.test(t)) return t;
  const s = (n: string) => kmh(Number(n), advice);
  return t
    .replace(/\b0[–-]60 mph/g, '0–97 km/h')
    .replace(/\b(to) 60 mph/g, '$1 97 km/h')
    .replace(/\b(\d+) (and|to|or) (\d+) mph/g, (_m, a, w, b) => `${s(a)} ${w} ${s(b)} km/h`)
    .replace(/\b(\d+) mph\b(.*?)(?=$)/, (_m, a, rest: string) => `${s(a)} km/h${rest
      .replace(/^, (\d+) on bumps/, (_x, b) => `, ${s(b)} on bumps`)
      .replace(/· now (\d+)$/, (_x, b) => `· now ${kmh(Number(b), false)}`)}`)
    .replace(/\b(\d+) mph\b/g, (_m, a) => `${s(a)} km/h`)
    .replace(/\b(\d[\d,]*) ft\b/g, (_m, a) => metres(Number(a.replace(/,/g, '')) * FT))
    .replace(/\b(\d+(?:\.\d+)?) mi\b/g, (_m, a) => metres(Number(a) * KM * 1000));
}

export const away = (m: number, otherwise: () => string) => (live ? distance(m, live()) : otherwise());

export const fromMetres = (m: number) => (live ? distance(m, live()) : `${m} m`);

export function objectiveInUnits<T extends { progress?: string }>(o: T | null | undefined, metric: boolean) {
  return o?.progress && metric ? { ...o, progress: inUnits(o.progress, true) } : o;
}
