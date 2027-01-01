

export interface Sill {
  x: number; z: number; y: number;
  w: number;
  mend?: boolean;
  up?: boolean;
}

export interface Site {
  floor: number;
  upper?: number;
  close?: boolean;
  redraw?: { room: string; from: [number, number][]; to: [number, number][] }[];
  doors: Sill[];
}

const d = (x: number, z: number, y: number, w: number, more?: Partial<Sill>): Sill => ({ x, z, y, w, ...more });

export const SITES: Record<string, Site> = {
  'osm:way/402079646': { floor: 12.47, upper: 15.23, doors: [
    d(209.14, 1497.94, 15.23, 1.8, { up: true }), d(195.63, 1496.63, 15.23, 1.8, { up: true }),
    d(189.93, 1512.09, 12.485, 1.6), d(194.62, 1516.88, 12.5, 1.8), d(190.99, 1504.36, 12.451, 1.2),
    d(200.52, 1516.1, 12.472, 1.2), d(213.05, 1503.24, 12.441, 0.95),
  ] },
  'osm:way/220347990': { floor: 2.1,
    redraw: [
      { room: '0.c', from: [[-121.7, -103.9], [-120.7, -103.9]], to: [[-121.7, -99.9]] },
      { room: '0.9', from: [[-120.7, -99.9], [-120.7, -103.9]], to: [[-121.7, -99.9]] },
    ],
    doors: [
    d(-59.12, -104.03, 2.48, 1.68), d(-59.17, -106.55, 2.48, 1.68), d(-59.07, -101.51, 2.48, 1.68),
    d(-121.11, -102.83, 2.22, 1.64), d(-121.06, -100.31, 2.22, 1.64), d(-121.15, -105.35, 2.22, 1.64),
    d(-75.47, -124.56, 2.009, 1.6), d(-66.23, -69.02, 2.009, 1.8), d(-103.67, -124.41, 1.868, 1.6),
    d(-81.86, -111.13, 1.815, 1.4), d(-107.42, -68.23, 2.113, 1.8),
  ] },
  'osm:way/138519992': { floor: 2.27, doors: [
    d(156.3, -625.98, 2.22, 1.76), d(173.05, -626.12, 2.3, 1.72), d(165.34, -596.93, 2.29, 1.8),
    d(164.86, -655.17, 2.41, 1.8, { mend: true }),
  ] },
  'osm:way/821806003': { floor: 9.04, doors: [
    d(-71.3, 1489, 9.041, 1.76), d(-90.1, 1527.6, 8.953, 1), d(-81.5, 1529.3, 8.891, 1),
    d(-81.2, 1489, 9.098, 1), d(-67, 1502.7, 9.2, 1.71),
  ] },
  'osm:way/235244492': { floor: 3.755, doors: [d(-953.4, 366.8, 3.376, 1.76), d(-907.7, 366.8, 3.755, 1.8)] },
  'osm:way/900185291': { floor: 6.5, doors: [d(-451.7, 507.45, 6.5, 1.6), d(-425.66, 536.53, 7.85, 1)] },
  'osm:way/138183424': { floor: 3.582, doors: [d(-241.8, -160.3, 3.585, 2.4), d(-241.4, -134.7, 3.58, 1.1)] },
  'osm:way/401517081': { floor: 10.749, close: true, doors: [d(403.1, 806.7, 10.749, 1.3)] },
  'osm:way/562895637': { floor: 6.3, doors: [d(-723, -25.7, 6.3, 1.6)] },
  'osm:way/899342484': { floor: 6.93, doors: [d(-567.4, 208.3, 6.89, 2.4)] },
  'osm:way/227769689': { floor: 2.3, doors: [d(-648, -587.9, 2.3, 1.76)] },
};

export function sillAt(site: Site, at: readonly [number, number]): Sill | undefined {
  let best: Sill | undefined, low = 0.3;
  for (const s of site.doors) { const g = Math.hypot(s.x - at[0], s.z - at[1]); if (g < low) { low = g; best = s; } }
  return best;
}
