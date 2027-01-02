
import type { Detail } from '../style.ts';

export type ExactArt = 'wow' | 'fruit' | 'band' | 'neon' | 'menu' | 'hiring' | 'favorites' | 'side' | 'hours' | 'open' | 'hersheys';

export interface ExactPoster {
  text: string; bg: string; ink: string; accent: string; design?: number; cups?: string[]; art?: ExactArt;
  at?: [number, number, number, number];
}

export interface ExactBays {
  handle?: 'left' | 'right';
  suite?: string;
  arch?: boolean;
  awningDepth?: number;
  awningSkirt?: number;
  signGap?: number;
  posters?: ExactPoster[][];
  doorPosters?: ExactPoster[];
  doorRail?: number;
  own?: Omit<Detail, 'exactBays'>;
  room?: 'kung-fu-tea-urbana';
  second?: { front: [number, number, number, number]; openings: string; transoms?: number[]; posters?: ExactPoster[][] };
  signX?: number;
  openings: string;
  kitWindows?: boolean;
  head?: number; doorH?: number; awningLift?: number;
  transomMark?: string;
  kick?: number;
  transoms?: number[];
  transomFill?: string;
}

interface Bay { k: string; a: number; c: number; lights: number }

export function exactBaysOf(e: ExactBays | undefined, W: number) {
  if (!e || typeof e.openings !== 'string' || !(W > 0)) return undefined;
  const list = `${e.openings} ${e.second?.openings ?? ''}`.trim().split(/\s+/).map((t) => /^([gwfsdD])(\d*\.?\d+)$/.exec(t));
  if (list.some((t) => !t) || list.filter((t) => /[dD]/.test(t![1])).length !== 1) return undefined;
  const total = list.reduce((s, t) => s + Number(t![2]), 0);
  if (!(total > 0)) return undefined;
  let u = 0, pane = 0;
  const first = e.openings.trim().split(/\s+/).length, counts = [...(e.transoms ?? [])];
  const own = list.slice(0, first).filter((t) => /[gwf]/.test(t![1])).length;
  const count = (i: number) => (i < own ? counts[i] : e.second?.transoms?.[i - own]) ?? 1;
  const bays: Bay[] = list.map((t) => {
    const a = u, k = t![1];
    u += (Number(t![2]) * W) / total;
    return { k, a, c: u, lights: /[gwf]/.test(k) ? Math.max(1, count(pane++)) : 1 };
  });
  const d = bays.findIndex((q) => /[dD]/.test(q.k));
  const pier = Math.min(bays[0].k === 's' ? bays[0].c : 0.2, bays[bays.length - 1].k === 's' ? W - bays[bays.length - 1].a : 0.2);
  const plan: { a: number; c: number; k: string }[] = [];
  for (const [i, q] of bays.entries()) {
    if (i === d) continue;
    const a = Math.max(q.a, pier), c = Math.min(q.c, W - pier);
    if (c - a > 0.01) plan.push({ a, c, k: q.k });
  }
  const arches: [number, number][] = [];
  for (const part of [bays.slice(0, first), bays.slice(first)]) {
    const open = part.filter((q) => q.k !== 's');
    if (open.length) arches.push([open[0].a, open[open.length - 1].c]);
  }
  const posters = e.second && (e.posters || e.second.posters) ? [...Array.from({ length: own }, (_, i) => e.posters?.[i] ?? []), ...(e.second.posters ?? [])] : e.posters;
  return { handle: e.handle, kitWindows: !!e.kitWindows, suite: e.suite, arch: !!e.arch, awningDepth: e.awningDepth ?? 1.2, awningSkirt: e.awningSkirt, signGap: e.signGap, doorPosters: e.doorPosters ?? [], doorRail: e.doorRail ?? DOOR_RAIL, room: e.room, posters, signX: e.signX, arches, pier, door: [bays[d].a, bays[d].c] as [number, number], plan, kick: e.kick, fill: e.transomFill, mark: e.transomMark, head: e.head, doorH: e.doorH, lift: e.awningLift ?? 0, lights: bays.filter((q) => /[gwf]/.test(q.k)).map((q) => q.lights) };
}

export const exactDoor = (e: ExactBays | undefined, W: number) => {
  const x = exactBaysOf(e, W);
  return x && (x.door[0] + x.door[1]) / 2;
};

export function posterRects(list: ExactPoster[], u0: number, v0: number, u1: number, v1: number): [number, number, number, number][] {
  const w = u1 - u0, h = v1 - v0, step = h / Math.max(1, list.length);
  return list.map((p, k) => p.at ? [u0 + p.at[0] * w, v0 + p.at[1] * h, u0 + p.at[2] * w, v0 + p.at[3] * h] : [u0, v1 - (k + 1) * step + 0.01, u1, v1 - k * step - 0.01]);
}

export const archOf = (head: number, lift: number) => ({ y: head + 0.02, rise: lift + 0.05, top: head + 0.07 + lift });

export const DOOR_GLASS = [0.22, 2.1] as const, DOOR_RAIL = 1.13;

export const CAPITAL = 0.4;
