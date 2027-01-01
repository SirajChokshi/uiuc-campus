

import { GROUP } from '../../../core/physics.ts';
import type { V3 } from './inwalk-way.ts';

export const STEP_AT = 0.25;
const EVERY = 0.2;
const GRADE = 0.8;
const UNDER = 0.05;
const MOST = 1.6;

export interface Levels { from: number; y: number[] }
export interface Sides { out: Levels; in?: Levels }

type Probe = { floorAt(x: number, top: number, z: number, depth: number, mask?: number): { y: number } | null };

function ease(y: number[], fixed: number) {
  const d = GRADE * EVERY, n = y.length - 1, end = y[fixed];
  for (let i = 1; i <= n; i++) y[i] = Math.max(y[i], y[i - 1] - d);
  for (let i = n - 1; i >= 0; i--) y[i] = Math.max(y[i], y[i + 1] - d);
  y[fixed] = end;
  for (let i = fixed + 1; i <= n; i++) y[i] = Math.min(y[i], y[i - 1] + d);
  for (let i = fixed - 1; i >= 0; i--) y[i] = Math.min(y[i], y[i + 1] + d);
}

export function levels(body: Probe, at: (t: number) => V3, from: number, to: number, end: number): Levels {
  const n = Math.max(1, Math.ceil((to - from) / EVERY)), y = new Array<number>(n + 1);
  y[n] = end;
  for (let i = n - 1; i >= 0; i--) {
    const p = at(to - (n - i) * EVERY), was = y[i + 1];
    y[i] = body.floorAt(p.x, was + 0.5, p.z, 1.2, GROUP.ground | GROUP.static)?.y ?? was;
  }
  ease(y, n);
  return { from: to - n * EVERY, y };
}

export function inner(body: Probe, at: (t: number) => V3, from: number, floor: number): Levels | undefined {
  const n = Math.max(1, Math.ceil((-from - 0.2) / EVERY)), y = new Array<number>(n + 1);
  y[0] = floor;
  let off = 0;
  for (let i = 1; i <= n; i++) {
    const p = at(from + i * EVERY), was = y[i - 1], f = body.floorAt(p.x, was + 0.45, p.z, 0.9, GROUP.static);
    y[i] = f && Math.abs(f.y - floor) <= MOST ? f.y : was;
    off = Math.max(off, Math.abs(y[i] - floor));
  }
  if (off < 0.08) return undefined;
  ease(y, 0);
  return { from, y };
}

export function levelAt(L: Levels, t: number) {
  const k = Math.max(0, Math.min(L.y.length - 1, (t - L.from) / EVERY)), i = Math.min(L.y.length - 2, Math.floor(k));
  return L.y[i] + (L.y[i + 1] - L.y[i]) * (k - i);
}

interface Body extends Probe { feet: V3; underground?: boolean }

export function sink(b: Body, floor: number, terrain: (x: number, z: number) => number, at: V3 = b.feet) {
  if (b.underground || !(terrain(at.x, at.z) - floor > UNDER)) return;
  if (b.floorAt(at.x, floor + 0.4, at.z, 1.2, GROUP.static)) b.underground = true;
}
