
export type Dir = [number, number, number];

const RAD = Math.PI / 180;

export const CHAMPAIGN = { lat: 40.1075, lon: -88.2272 };

export const DAY_OF_YEAR = 275;

export const utcOffset = (lon: number, day: number) => Math.round(lon / 15) + (day >= 70 && day < 308 ? 1 : 0);

function solar(day: number, hour: number) {
  const g = ((2 * Math.PI) / 365) * (day - 1 + (hour - 12) / 24);
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  return { decl, eqTime };
}

export function hourAngle(hour: number, lon = CHAMPAIGN.lon, day = DAY_OF_YEAR) {
  const { eqTime } = solar(day, hour);
  const solarMinutes = hour * 60 + eqTime + 4 * lon - 60 * utcOffset(lon, day);
  return (solarMinutes / 4 - 180) * RAD;
}

export function equatorial(ha: number, decl: number, lat: number, out: Dir = [0, 0, 0]): Dir {
  const phi = lat * RAD, cd = Math.cos(decl), sd = Math.sin(decl), ch = Math.cos(ha);
  out[0] = -cd * Math.sin(ha);
  out[1] = Math.sin(phi) * sd + Math.cos(phi) * cd * ch;
  out[2] = -(Math.cos(phi) * sd - Math.sin(phi) * cd * ch);
  return out;
}

export function sunDirection(hour: number, lat = CHAMPAIGN.lat, lon = CHAMPAIGN.lon, day = DAY_OF_YEAR, out?: Dir): Dir {
  return equatorial(hourAngle(hour, lon, day), solar(day, hour).decl, lat, out);
}

export function moonDirection(hour: number, lat = CHAMPAIGN.lat, lon = CHAMPAIGN.lon, day = DAY_OF_YEAR, out?: Dir): Dir {
  return equatorial(hourAngle(hour, lon, day) + 200 * RAD, 6 * RAD - solar(day, hour).decl * 0.5, lat, out);
}

export function hourAtElevation(elevation: number, rising: boolean, lat = CHAMPAIGN.lat, lon = CHAMPAIGN.lon) {
  const y = Math.sin(elevation * RAD);
  let lo = rising ? 1 : 13, hi = rising ? 13 : 25;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2, above = sunDirection(mid, lat, lon)[1] > y;
    if (above === rising) hi = mid; else lo = mid;
  }
  return (lo + hi) / 2;
}

export const wrapHour = (h: number) => ((h % 24) + 24) % 24;

export function parseTime(s: string | null, lat = CHAMPAIGN.lat, lon = CHAMPAIGN.lon): number | null {
  if (s === null || s.trim() === '') return null;
  const named: Record<string, () => number> = {
    dawn: () => hourAtElevation(3, true, lat, lon), sunrise: () => hourAtElevation(3, true, lat, lon),
    morning: () => 9.5, noon: () => 13, day: () => 13, afternoon: () => hourAtElevation(24, false, lat, lon),
    golden: () => hourAtElevation(7, false, lat, lon), sunset: () => hourAtElevation(2, false, lat, lon),
    dusk: () => hourAtElevation(-5, false, lat, lon), night: () => 22.5, midnight: () => 0,
  };
  const k = s.trim().toLowerCase();
  if (Object.hasOwn(named, k)) return named[k]();
  const m = /^(-?\d+(?:\.\d+)?|\.\d+)(?::(\d{1,2}))?$/.exec(k);
  return m ? wrapHour(Number(m[1]) + (m[2] ? Number(m[2]) / 60 : 0)) : null;
}
