import { clamp, type Slab } from './boxes.ts';

type ContactStuff = 'car' | 'wall' | 'pole' | 'hollow' | 'tree' | 'hedge' | 'wood' | 'fence';

export function stuffOf(kind: string | undefined, slim = false): ContactStuff {
  const k = (kind ?? '').toLowerCase();
  if (k === 'vehicle') return 'car';
  if (/tree(?!t)/.test(k)) return 'tree';
  if (/hedge|shrub|bush/.test(k)) return 'hedge';
  if (/utility_pole|wood|notice|picnic|bench|porch|board|library/.test(k)) return 'wood';
  if (/fence|chain|rail|guard|gate/.test(k)) return 'fence';
  if (/bin|bus_stop|dumpster|mailbox|cabinet|shelter|kiosk|charger|charging|shed|vending|trash|recycl/.test(k)) return 'hollow';
  if (/build|landmark|wall|storefront/.test(k)) return 'wall';
  if (slim || /lamp|light|pole|signal|sign|stop|bollard|hydrant|post|rack|phone|meter|crossbuck|drinking|repair|pylon/.test(k)) return 'pole';
  return 'wall';
}

export interface Brush {
  tx: number; tz: number; nx: number; nz: number;
  gap: number;
  bite: number;
  cocked: number;
  shared?: boolean;
  corner?: 'wall' | 'edge';
}

const reach = (s: Slab, ax: number, az: number) => s.hl * Math.abs(s.fx * ax + s.fz * az) + s.hw * Math.abs(-s.fz * ax + s.fx * az);
const STEEP = 0.42, NICK = 0.5;

export function brush(a: Slab, b: Slab, ux: number, uz: number, round = 0): Brush | null {
  const way = a.fx * ux + a.fz * uz < 0 ? -1 : 1, dx = b.x - a.x, dz = b.z - a.z, noseX = a.fx * way, noseZ = a.fz * way;
  if (noseX * ux + noseZ * uz < 0.8) return null;
  const skew = Math.abs(noseX * uz - noseZ * ux);
  let tx = ux, tz = uz;
  if (!round) {
    const fore = Math.abs(b.fx * ux + b.fz * uz) >= Math.SQRT1_2;
    tx = fore ? b.fx : -b.fz; tz = fore ? b.fz : b.fx;
    if (tx * ux + tz * uz < 0) { tx = -tx; tz = -tz; }
  }
  let nx = -tz, nz = tx;
  if (nx * dx + nz * dz > 0) { nx = -nx; nz = -nz; }
  const into = -(ux * nx + uz * nz), tilt = -(noseX * nx + noseZ * nz);
  if (into > STEEP || Math.abs(tilt) > STEEP + 0.6 * skew) return null;
  const wide = round || reach(b, nx, nz), long = round || reach(b, tx, tz);
  const back = -(dx * nx + dz * nz), ahead = dx * tx + dz * tz;
  const gap = reach(a, nx, nz) + wide - back;
  const beside = ahead < long + reach(a, tx, tz) * 0.5;
  const loose = round ? a.hl * skew : Math.min(a.hl * skew, Math.max(0, a.hl * (Math.abs(tilt) - Math.max(0, into))));
  const forgiven = Math.min(0.45, 0.75 * loose);
  const sliver = a.hw + a.hl * Math.abs(tilt) - forgiven + wide - back;
  if (!beside && sliver > NICK) return null;
  if (beside && gap > 0.9 + forgiven) return null;
  const cocked = clamp(Math.min(gap, tilt > 0 ? a.hl * skew : 0), 0, 0.9);
  return { tx, tz, nx, nz, cocked, gap: clamp(gap, 0, NICK + forgiven), bite: clamp(Math.max(into / STEEP, beside ? (gap / NICK) * 0.5 : sliver / NICK), 0, 1) };
}

export const isRace = (kind: string | undefined) => !!kind && /(^|_)race$|^stoplight_challenge$/.test(kind);
const SHOVE = 7, CLIP = 0.6;

export function rub(a: Slab, b: Slab, rvx: number, rvz: number): Brush | null {
  const same = a.fx * b.fx + a.fz * b.fz;
  if (same < 0.9) return null;
  let tx = a.fx + b.fx, tz = a.fz + b.fz;
  const l = Math.hypot(tx, tz);
  tx /= l; tz /= l;
  const dx = b.x - a.x, dz = b.z - a.z;
  let nx = -tz, nz = tx;
  if (nx * dx + nz * dz > 0) { nx = -nx; nz = -nz; }
  const into = -(rvx * nx + rvz * nz);
  if (into > SHOVE) return null;
  const half = a.hw + b.hw, back = -(dx * nx + dz * nz), long = a.hl + b.hl, ahead = Math.abs(dx * tx + dz * tz);
  const sliver = half - back, gap = reach(a, nx, nz) + reach(b, nx, nz) - back;
  if (sliver > (ahead > long * 0.6 ? CLIP : 0.9)) return null;
  return { tx, tz, nx, nz, gap: clamp(gap, 0, NICK), bite: clamp(Math.max(into / SHOVE, ahead > long * 0.6 ? sliver / CLIP : 0), 0, 1), cocked: 0, shared: true };
}

export function part(G: Brush, ax: number, az: number, bx: number, bz: number, share: number, first: boolean) {
  const ra = ax * G.tx + az * G.tz, rb = bx * G.tx + bz * G.tz, sa = ax * G.nx + az * G.nz, sb = bx * G.nx + bz * G.nz;
  const mid = sa + (sb - sa) * share, gap = sa - sb, passing = Math.abs(ra - rb);
  const spread = Math.min(1.2 + passing * 0.15, 0.3 + G.gap * (3 + passing * 0.3) + 0.5 * G.bite);
  const na = gap >= spread ? sa : mid + spread * share, nb = gap >= spread ? sb : mid - spread * (1 - share);
  const cost = first ? 0.01 + 0.03 * G.bite : 0;
  return { ax: G.tx * ra * (1 - cost) + G.nx * na, az: G.tz * ra * (1 - cost) + G.nz * na, bx: G.tx * rb * (1 - cost) + G.nx * nb, bz: G.tz * rb * (1 - cost) + G.nz * nb };
}
