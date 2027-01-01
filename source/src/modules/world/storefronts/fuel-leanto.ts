import type { Entrance, XZ } from '../../../core/data.ts';
import { area, cleanRing, dist, edgeDist, inRing, segDist } from '../util.ts';
import type { Clad } from './fuel-store.ts';

export interface LeanToSpec {
  back: [XZ, XZ];
  high: number; low: number;
  wall?: Clad;
  roof?: number;
  frame?: number;
}

export interface LeanTo extends Omit<LeanToSpec, 'back' | 'wall' | 'roof'> {
  a: XZ; len: number; depth: number; tx: number; tz: number; nx: number; nz: number;
  ring: XZ[];
  runsOn: [boolean, boolean];
  ground: number;
  wall: Clad; roof: number;
}

const SNAP = 0.5;
const SHARE = 0.35;

export const onWing = (w: Pick<LeanTo, 'a' | 'tx' | 'tz' | 'nx' | 'nz'>, s: number, o = 0): XZ => [w.a[0] + w.tx * s + w.nx * o, w.a[1] + w.tz * s + w.nz * o];
export const inWing = (w: Pick<LeanTo, 'a' | 'tx' | 'tz' | 'nx' | 'nz'>, [x, z]: XZ): [number, number] => {
  const dx = x - w.a[0], dz = z - w.a[1];
  return [dx * w.tx + dz * w.tz, dx * w.nx + dz * w.nz];
};
export const wingRoof = (w: LeanTo, o: number) => w.high + ((w.low - w.high) * o) / w.depth;

function seat(ring: XZ[], p: XZ): number {
  let best = -1, bd = SNAP;
  ring.forEach((a, i) => { const d = segDist(p[0], p[1], a, ring[(i + 1) % ring.length]); if (d < bd) { bd = d; best = i; } });
  if (best < 0) return -1;
  const a = ring[best], j = (best + 1) % ring.length, b = ring[j], l = dist(a, b);
  const t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l;
  if (t < 0.3) return best;
  if (t > l - 0.3) return j;
  ring.splice(best + 1, 0, [a[0] + ((b[0] - a[0]) * t) / l, a[1] + ((b[1] - a[1]) * t) / l]);
  return best + 1;
}
const chain = (ring: XZ[], i: number, j: number) => { const out = [ring[i]]; for (let k = i; k !== j;) { k = (k + 1) % ring.length; out.push(ring[k]); } return out; };
const convex = (r: XZ[]) => {
  const turn = Math.sign(area(r));
  return r.every((b, i) => {
    const a = r[(i + r.length - 1) % r.length], c = r[(i + 1) % r.length];
    return ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) * turn > -0.01;
  });
};

export function cutWings(footprint: XZ[], specs: LeanToSpec[], doors: Entrance[], height: number, wall: Clad, roof: number, g: (p: XZ) => number) {
  let ring = cleanRing(footprint);
  const wings: LeanTo[] = [];
  for (const { back, ...spec } of specs) {
    const r = ring.slice();
    if (!(spec.low > 1 && spec.high >= spec.low && spec.high < height)) continue;
    const i0 = seat(r, back[0]);
    if (i0 < 0) continue;
    const p = r[i0], j = seat(r, back[1]), i = r.indexOf(p);
    if (j < 0 || i === j) continue;
    const one = chain(r, i, j), two = chain(r, j, i), [wing, main] = Math.abs(area(one)) < Math.abs(area(two)) ? [one, two] : [two, one];
    if (wing.length < 3 || main.length < 3 || Math.abs(area(wing)) > Math.abs(area(r)) * SHARE || !convex(wing)) continue;
    if (doors.some((e) => e?.at && (inRing(wing, ...e.at) || edgeDist([wing], ...e.at) < 1))) continue;
    let a = wing[0], b = wing[wing.length - 1];
    const len = dist(a, b), mid: XZ = [(wing[1][0] + a[0] + b[0]) / 3, (wing[1][1] + a[1] + b[1]) / 3];
    if (len < 1) continue;
    let tx = (b[0] - a[0]) / len, tz = (b[1] - a[1]) / len;
    if ((mid[0] - a[0]) * -tz + (mid[1] - a[1]) * tx < 0) { [a, b] = [b, a]; tx = -tx; tz = -tz; }
    const f = { a, tx, tz, nx: -tz, nz: tx }, depth = Math.max(...wing.map((q) => inWing(f, q)[1]));
    if (depth < 0.5) continue;
    if (!inRing(r, ...onWing(f, len / 2, -0.05))) continue;
    const runsOn: [boolean, boolean] = [inRing(main, ...onWing(f, -0.3, -0.3)), inRing(main, ...onWing(f, len + 0.3, -0.3))];
    wings.push({ ...spec, ...f, len, depth, ring: [wing[wing.length - 1], ...wing.slice(0, -1)], runsOn, ground: Math.min(...wing.map(g)), wall: spec.wall ?? wall, roof: spec.roof ?? roof });
    ring = main.filter((q, k) => (q !== a && q !== b) || segDist(q[0], q[1], main[(k + main.length - 1) % main.length], main[(k + 1) % main.length]) > 0.1);
  }
  return { ring: wings.length ? ring : footprint, wings };
}
