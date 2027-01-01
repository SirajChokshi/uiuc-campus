import type { Blow, PartName } from '../api.ts';

export const LOOSENS = { bumper: 0.44, hood: 0.52, trunk: 0.5, door: 0.55, mirror: 0.28 } as const;
const LEAST = 0.15;
export const MENDED = 0.6;

export type Kind = 'bumper' | 'hood' | 'trunk' | 'door' | 'mirror';
export const kindOf = (p: PartName): Kind => (p.startsWith('bumper') ? 'bumper' : p.startsWith('door') ? 'door' : p.startsWith('mirror') ? 'mirror' : (p as Kind));

export interface Want {
  part: PartName;
  side: number;
  k: number;
  zone: number;
  z: number;
  push: number;
}

const hash = (n: number) => { const q = Math.sin(n * 12.9898 + 4.1) * 43758.5453; return q - Math.floor(q); };
const over = (depth: number, from: number, span = 1 - from) => Math.min(1, Math.max(0, (depth - from) / span));
export const DOORS: readonly PartName[] = ['doorFL', 'doorFR', 'doorRL', 'doorRR'];

function atEnd(out: Want[], zones: ArrayLike<number>, front: boolean, side: number, seed: number, z: number) {
  const i = front ? 0 : 2, l = zones[i], r = zones[i + 1], most = Math.max(l, r), zone = l >= r ? i : i + 1;
  const s = Math.abs(l - r) > 0.05 ? (l > r ? -1 : 1) : side || (hash(seed) < 0.5 ? -1 : 1);
  const lean = (hash(seed * 3.7 + i) - 0.5) * 0.12;
  const bumper = LOOSENS.bumper + lean * 0.6, lid = (front ? LOOSENS.hood : LOOSENS.trunk) - lean;
  if (most >= bumper) out.push({ part: front ? 'bumperF' : 'bumperR', side: s, k: over(most, bumper, 0.3), zone, z, push: 1 });
  const across = (most + Math.min(l, r)) / 2 * 0.5 + most * 0.5;
  if (across >= lid) out.push({ part: front ? 'hood' : 'trunk', side: s, k: over(across, lid), zone, z, push: 1 });
}

function onFlank(out: Want[], zones: ArrayLike<number>, side: number, z: number, hl: number, reach: number, push: number, mirror: number) {
  const i = side < 0 ? 4 : 6, zone = z < 0 ? i : i + 1, depth = Math.max(zones[zone], Math.max(zones[i], zones[i + 1]) * 0.9);
  if (mirror >= LOOSENS.mirror) out.push({ part: side < 0 ? 'mirrorL' : 'mirrorR', side, k: over(mirror, LOOSENS.mirror, 0.35), zone: i, z, push });
  if (depth >= LOOSENS.door && Math.abs(z) < hl * 0.75 + reach * 0.5) out.push({ part: DOORS[(z < 0.25 ? 0 : 2) + (side < 0 ? 0 : 1)], side, k: over(depth, LOOSENS.door), zone, z, push });
}

export function loosened(b: Blow, zones: ArrayLike<number>, w: number, l: number, seed: number): Want[] {
  const out: Want[] = [];
  if (b.amount < LEAST) return out;
  const hw = w / 2, hl = l / 2, side = b.x < 0 ? -1 : 1;
  if (Math.abs(b.nz) > 0.5) {
    const front = b.nz < 0;
    atEnd(out, zones, front, Math.abs(b.x) > 0.15 * hw ? side : 0, seed, b.z);
    if (front && Math.abs(b.x) > hw * 0.6 && b.amount > 0.6) out.push({ part: side < 0 ? 'mirrorL' : 'mirrorR', side, k: over(b.amount, 0.6) * 0.5, zone: side < 0 ? 0 : 1, z: b.z, push: 1 });
  }
  if (Math.abs(b.nx) > 0.5) {
    const s = b.nx < 0 ? -1 : 1, i = s < 0 ? 4 : 6;
    const near = Math.abs(b.z + hl * 0.3) - b.spread;
    const mirror = near < 1.1 ? Math.max(b.amount, zones[i]) * (near < 0.5 ? 1.15 : 0.9) : 0;
    const by = b.by as { yaw?: number; speed?: number } | undefined, me = b.vehicle as { yaw?: number; speed?: number };
    let push = 1;
    if (by && by.yaw !== undefined && me.yaw !== undefined) {
      const rel = (by.speed ?? 0) * Math.cos(by.yaw - me.yaw) - (me.speed ?? 0);
      if (rel > 2) push = -1;
    }
    onFlank(out, zones, s, b.z, hl, b.spread, push, mirror);
  }
  return out;
}

export function wornLoose(zones: ArrayLike<number>, l: number, seed: number): Want[] {
  const out: Want[] = [];
  atEnd(out, zones, true, 0, seed, -l / 2);
  atEnd(out, zones, false, 0, seed, l / 2);
  for (const s of [-1, 1]) {
    const i = s < 0 ? 4 : 6, z = zones[i] >= zones[i + 1] ? -l * 0.1 : l * 0.15;
    onFlank(out, zones, s, z, l / 2, 0.5, 1, Math.max(zones[i], zones[i + 1]) - 0.2);
  }
  return out;
}

export function known(part: PartName, zones: ArrayLike<number>, l: number, seed: number): Want {
  const kind = kindOf(part);
  if (kind === 'door' || kind === 'mirror') {
    const side = part.endsWith('L') ? -1 : 1, i = side < 0 ? 4 : 6, rear = kind === 'door' && part[4] === 'R', zone = rear ? i + 1 : i;
    return { part, side, k: over(Math.max(zones[i], zones[i + 1]), LOOSENS[kind], kind === 'mirror' ? 0.35 : undefined), zone, z: (rear ? 0.15 : -0.1) * l, push: 1 };
  }
  const front = part === 'bumperF' || part === 'hood', i = front ? 0 : 2, a = zones[i], b = zones[i + 1];
  const side = Math.abs(a - b) > 0.05 ? (a > b ? -1 : 1) : hash(seed) < 0.5 ? -1 : 1;
  return { part, side, k: over(Math.max(a, b), LOOSENS[kind], kind === 'bumper' ? 0.3 : undefined), zone: a >= b ? i : i + 1, z: (front ? -l : l) / 2, push: 1 };
}
