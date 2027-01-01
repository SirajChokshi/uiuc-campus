import { clamp } from '../nav.ts';

export type Layout = 'funnel' | 'chicane' | 'strip';
export type PropKind = 'cone' | 'barrier' | 'flare' | 'drum';

export interface Slot { a: number; l: number;   turn: number }
export interface Piece { kind: PropKind; a: number; l: number; turn: number; len?: number }
export interface Gap { a: number; lo: number; hi: number }
export interface Post { a: number; l: number;   ta: number; tl: number; wave: boolean; car: number }
export interface Strip { a: number; lo: number; hi: number }

export interface Plan {
  kind: Layout; cars: Slot[]; props: Piece[]; gaps: Gap[]; posts: Post[]; strip: Strip | null;
  from: number; to: number;
}

export const CAR_HL = 2.55, CAR_HW = 1.02, BARRIER = 2.4;
export const STAGGER = 22;

const across = (t: number) => CAR_HL * Math.abs(Math.sin(t)) + CAR_HW * Math.abs(Math.cos(t));

export interface Room { lo: number; hi: number }

export const ROOMY = 10;

export function choose(level: number, width: number, roll: number, long: boolean, detour: boolean, last: Layout | null, chased: number): Layout {
  const opts: [Layout, number][] = [['funnel', level === 3 ? 1.5 : 1]];
  if (long && width >= needs('chicane')) opts.push(['chicane', 7]);
  if ((level >= 4 || (level === 3 && chased > 30)) && (width >= ROOMY || detour)) opts.push(['strip', level === 3 ? 5 : level === 4 ? 7 : 8]);
  for (const o of opts) if (o[0] === last) o[1] *= 0.3;
  let r = roll * opts.reduce((n, o) => n + o[1], 0);
  for (const [k, w] of opts) if ((r -= w) <= 0) return k;
  return opts[0][0];
}

export const gapWidth = (kind: Layout, level: number, width: number) => (kind === 'strip' ? (width >= ROOMY ? 6.6 : 4.4) : kind === 'chicane' ? 4.2 : level === 3 ? 4.3 : 4);

export function layout(kind: Layout, room: Room, side: number, level: number, most = 3): Plan {
  const P: Plan = { kind, cars: [], props: [], gaps: [], posts: [], strip: null, from: -30, to: 8 };
  if (room.hi - room.lo > 14) { const m = (room.lo + room.hi) / 2; room = { lo: m - 7, hi: m + 7 }; }
  const width = room.hi - room.lo;
  const add = (k: PropKind, a: number, l: number, turn = 0, len?: number) => P.props.push({ kind: k, a, l, turn, len });

  const row = (a: number, s: number, gap: number, budget: number, lead: boolean) => {
    const kerb = s > 0 ? room.hi : room.lo, far = s > 0 ? room.lo : room.hi, out = -s;
    const inset = clamp(width * 0.06, 0.3, 0.7), edge = kerb - s * (inset + gap), shut = Math.abs(far - edge);
    const g: Gap = { a, lo: Math.min(edge, kerb - s * inset), hi: Math.max(edge, kerb - s * inset) };
    P.gaps.push(g);
    const at = (d: number) => edge + out * d;
    const n = clamp(Math.floor((shut + 1) / 4.2), 1, Math.max(1, budget));
    const t = clamp(Math.asin(clamp((shut / n - 1.2) / (2 * CAR_HL), 0.3, 0.95)), 0.4, 1.2), ext = across(t);
    let d = 0;
    const first = P.cars.length;
    for (let i = 0; i < n; i++) {
      const c = Math.max(ext, Math.min(d + ext, shut - ext + 0.3));
      const turn = Math.PI - out * t;
      P.cars.push({ a: a + i * 1.6, l: at(c), turn });
      d = c + ext;
    }
    const front = a - (CAR_HL * Math.cos(t) + CAR_HW * Math.sin(t)) - 1.2;
    const count = Math.max(1, Math.round(shut / (BARRIER + 0.3)));
    for (let i = 0; i < count; i++) add('barrier', front, at(((i + 0.5) * shut) / count), 0, Math.min(BARRIER, shut / count - 0.15));
    const back = a + CAR_HL * Math.cos(t) + CAR_HW * Math.sin(t) + 1.8;
    P.posts.push({ a: back + 1.6, l: at(Math.min(shut - 0.5, ext + 1.2)), ta: back + 2.6, tl: Math.abs(far + out * 0.8 - at(ext + 1.2)) > 4 ? at(ext + 5.2) : far + out * 0.8, wave: false, car: first });
    if (lead) P.posts.push({ a: front - 3, l: at(0.9), ta: front - 2.2, tl: at(Math.min(shut + 1, 5.5)), wave: true, car: first });
    if (lead) {
      const steps = 6;
      for (let i = 0; i < steps; i++) {
        const u = i / (steps - 1), ca = front - 6 - u * 24, cl = at(0.3 + u * Math.max(0, shut - 1.2));
        add(i % 2 ? 'flare' : 'cone', ca, cl);
      }
      add('drum', front - 1.5, at(0.5));
      for (let i = 0; i < 3; i++) add('cone', front - 4 - i * 7, kerb - s * 0.25);
      P.from = front - 32;
    } else {
      for (let i = 0; i < 3; i++) add('cone', front - 2 - i * 3.5, at(0.4 + i * 1.3));
      add('flare', front - 1, at(1.2));
    }
    P.to = Math.max(P.to, back + 6);
    return g;
  };

  const gap = Math.min(gapWidth(kind, level, width), width - 3.2);
  if (kind === 'chicane') {
    row(0, side, gap, 1, true);
    row(STAGGER, -side, gap, Math.min(2, most - 1), false);
  } else {
    const g = row(0, side, gap, most, true);
    if (kind === 'strip') {
      const free = width >= ROOMY ? 2.9 : 0;
      P.strip = side > 0 ? { a: -5, lo: g.lo - 0.3, hi: g.hi - free } : { a: -5, lo: g.lo + free, hi: g.hi + 0.3 };
      add('flare', -6.5, P.strip.hi); add('flare', -6.5, P.strip.lo);
    }
  }
  return P;
}

export const needs = (kind: Layout) => (kind === 'chicane' ? 7.6 : 6.8);

export const SIZE: Record<PropKind, { hw: number; hd: number; h: number; mass: number }> = {
  cone: { hw: 0.2, hd: 0.2, h: 0.88, mass: 0.2 }, drum: { hw: 0.35, hd: 0.35, h: 1.1, mass: 0.6 },
  barrier: { hw: 1.2, hd: 0.3, h: 1.3, mass: 1 }, flare: { hw: 0.2, hd: 0.1, h: 0.1, mass: 0 },
};
export interface Prop { kind: PropKind; x: number; y: number; z: number; yaw: number; sx: number; hit: boolean; vx: number; vy: number; vz: number; spin: number; tilt: number; ax: number; az: number; rest: boolean }
