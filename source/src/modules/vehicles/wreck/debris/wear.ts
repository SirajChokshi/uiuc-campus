import type { Blow, PartName } from '../api.ts';
import { squaresHood } from './fit.ts';

export const TEARABLE = ['bumperF', 'bumperR', 'hood', 'mirrorL', 'mirrorR', 'doorFL', 'doorFR', 'doorRL', 'doorRR', 'trunk'] as const satisfies readonly PartName[];
export type Tearable = (typeof TEARABLE)[number];
export type Kind = 'bumper' | 'mirror' | 'door' | 'hood' | 'trunk';
export const TRUNK = 9, DOORS = 0b111100000;
export const kindOf = (n: Tearable): Kind => (n.startsWith('bumper') ? 'bumper' : n.startsWith('mirror') ? 'mirror' : n === 'hood' || n === 'trunk' ? n : 'door');

export const BEARS: Record<Kind, number> = { mirror: 0.15, bumper: 0.32, door: 0.62, hood: 0.9, trunk: 0.8 };
export const FINISHING = 0.12;
export const LOOSENED = 0.8;

export const strain = (amount: number) => { const t = Math.max(0, amount - 0.2) / 0.8; return t * t; };

export interface Places {
  hw: number; hl: number;
  mirror: number;
  doors: ([number, number] | null)[];
  trunk?: boolean;
}

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const fade = (near: number, far: number, d: number) => 1 - smooth(near, far, d);

export function shares(b: Pick<Blow, 'x' | 'z' | 'nx' | 'nz' | 'spread'>, P: Places, out: Float32Array) {
  out.fill(0);
  const end = smooth(0.3, 0.7, Math.abs(b.nz)), side = smooth(0.3, 0.7, Math.abs(b.nx));
  const spread = Math.min(b.spread, 1.2), rear = b.z > 0 ? 1 : 0, right = (side > 0 ? b.nx : b.x) > 0 ? 1 : 0;
  const fromEnd = Math.max(0, P.hl - Math.abs(b.z)), corner = smooth(0.35, 0.95, Math.abs(b.x) / P.hw);

  out[rear] = Math.max(end, side * 0.6 * fade(0.3, 0.9, fromEnd - spread * 0.5));
  if (!rear) out[2] = squaresHood(b, P.hw) ? end * (1 - 0.3 * corner) : 0;
  else if (P.trunk) out[TRUNK] = Math.max(end * (1 - 0.3 * corner), side * 0.35 * fade(0.4, 1.1, fromEnd));

  const toMirror = Math.abs(b.z - P.mirror) - spread;
  out[3 + right] = Math.max(side * fade(0.25, 0.9, toMirror), rear ? 0 : end * 0.3 * corner);

  for (let i = 0; i < 4; i++) {
    const d = P.doors[i];
    if (!d || (i & 1) !== right) continue;
    const gap = Math.max(d[0] - b.z, b.z - d[1], 0);
    const off = Math.abs(b.z - (d[0] + d[1]) / 2) / ((d[1] - d[0]) / 2);
    out[5 + i] = side * fade(0, 0.5, gap - spread * 0.5) * (1 - 0.15 * Math.min(1, off));
  }
  return out;
}
