

import { yawForward } from '../../../core/geo.ts';
import type { Frontage } from '../layout.ts';
import { SURF, type Builder, type Paint } from '../mesh.ts';
import type { Span } from '../solid.ts';
import { clamp, shade } from '../util.ts';

interface Host { b: Builder; f: Frontage; near: boolean; gy(u: number, d: number): number }
interface Bay { a: number; c: number; k: string }
interface Shell { head: number; doorH: number; low: number; back: number; face: number; wall: Paint; solid: Span[] }

const IRON: Paint = { c: '#8aa59c', rough: 0.6 };
const FLUTE: Paint = { c: shade('#8aa59c', -0.25), rough: 0.6 };
const STONE: Paint = { c: '#b3a78f', rough: 0.9, surf: SURF.stone };
const LEAF: Paint = { c: '#3b3a3c', rough: 0.55, surf: SURF.wood };
const INSET: Paint = { c: '#4a494b', rough: 0.6, surf: SURF.wood };
const METAL: Paint = { c: '#b9b6ae', rough: 0.35, metal: 0.7 };
const HALF = 0.14;
const DOOR = 0.46, CASING = 0.07;
export const ENTRY_BACK = 0.04;
const CHEEK = 0.1;

const asked = (f: Frontage) => (f.detail as { columns?: unknown }).columns === 'dark-tower' && !f.side;

export function darkTowerEntryOf(f: Frontage, plan: readonly Bay[] | undefined) {
  if (!asked(f) || !plan || plan.length < 2 || plan[0].k !== 's' || plan[1].k === 's') return;
  const end = plan[0].c;
  if (end < 2.2) return;
  const post = Math.min(end * 0.45, 1.4), a = post + HALF, c = end - CHEEK;
  return { post, a, c, end, door: clamp(secondWayIn(f, end) ?? (a + c) / 2, a + DOOR + CASING, c - DOOR - CASING) };
}

function secondWayIn(f: Frontage, end: number): number | undefined {
  const list = f.building?.entrances ?? [], main = list.find((e) => e?.main) ?? list[0];
  for (const e of list) {
    if (!e?.at || e === main) continue;
    const dx = e.at[0] - f.ox, dz = e.at[1] - f.oz, u = dx * f.tx + dz * f.tz, d = dx * f.nx + dz * f.nz;
    const [fx, fz] = Number.isFinite(e.yaw) ? yawForward(e.yaw) : [f.nx, f.nz];
    if (u > 0 && u < end + 0.5 && Math.abs(d) < 3.5 && fx * f.nx + fz * f.nz > 0.3) return u;
  }
}

export const takesLeftPier = (f: Frontage, plan: () => readonly Bay[]) => asked(f) && darkTowerEntryOf(f, plan()) !== undefined;

export function columnSpots(f: Frontage, plan: readonly Bay[], pier: number, doorL: number): number[] {
  const first = plan.find((q) => q.k !== 's');
  if (!first) return [];
  const between = plan.filter((q) => q.k === 's' && q.c - q.a < 0.6).map((q) => (q.a + q.c) / 2);
  return [darkTowerEntryOf(f, plan)?.post ?? first.a, ...between, doorL - HALF + 0.06, f.width - Math.min(pier / 2, HALF + 0.05)];
}

const stepOf = (h: Host, u: number, face: number) => Math.max(0.14, h.gy(u, face + 0.2) + 0.14);

export function darkTowerEntry(h: Host, plan: readonly Bay[] | undefined, s: Shell) {
  const e = darkTowerEntryOf(h.f, plan);
  if (!e) return;
  const { b, near } = h, { head, doorH, low, back, face, wall } = s;
  const grey = typeof wall.c === 'string' ? wall.c : '#87827d';
  const tone = (t: number): Paint => ({ ...wall, c: shade(grey, t) });
  const step = stepOf(h, e.post, face), jamb = 0.16, panel = face - 0.14;

  b.box(STONE, 0, low, back, e.end, step, face + 0.14, 'bd');

  b.box(wall, 0, step, back, jamb, head, face, 'btd');
  b.box(wall, jamb, step, back, e.post, head, panel, 'blrtd');
  b.box(tone(-0.3), jamb, head - 0.04, panel, e.post, head, face, 'fblrt');
  b.box(tone(0.06), jamb, doorH - 0.06, panel, e.post, doorH + 0.08, panel + 0.06, 'blr');

  const rear = tone(-0.18), side = tone(-0.28), casing = tone(0.05), ao = b.ao;
  b.box(wall, e.c, step, back, e.end, head, face - 0.02, 'bltd');
  b.ao = 0.5;
  b.box(rear, e.a, step, back, e.c, head, ENTRY_BACK, 'blrtd');
  b.box(side, e.c, step, ENTRY_BACK, e.end, head, face - 0.02, 'fbrtd');
  b.box(tone(-0.3), e.a, head - 0.04, ENTRY_BACK, e.c, head, face, 'fblrt');

  const l = e.door - DOOR, r = e.door + DOOR, top = Math.min(step + 2.15, head - 0.3), B = ENTRY_BACK;
  b.box(casing, l - CASING, step, B, l, top + CASING, B + 0.09, 'btd');
  b.box(casing, r, step, B, r + CASING, top + CASING, B + 0.09, 'btd');
  b.box(casing, l - CASING, top, B, r + CASING, top + CASING, B + 0.09, 'b');
  b.box(LEAF, l, step, B, r, top, B + 0.03, 'blrtd');
  b.box(METAL, l, step, B, r, step + 0.02, B + 0.11, 'blrd');
  if (head - top > 0.6) {
    b.box(casing, l - CASING, top + CASING, B, l, head - 0.04, B + 0.05, 'btd');
    b.box(casing, r, top + CASING, B, r + CASING, head - 0.04, B + 0.05, 'btd');
    b.box(tone(-0.32), l, top + CASING, B, r, head - 0.04, B + 0.01, 'blrtd');
  }
  if (near) {
    b.box(INSET, l + 0.14, step + 0.22, B + 0.03, r - 0.14, step + 0.85, B + 0.045, 'b');
    b.box(INSET, l + 0.14, step + 1.1, B + 0.03, r - 0.14, top - 0.16, B + 0.045, 'b');
    const x = l + 0.08, y = step + 1.0;
    b.box(METAL, x - 0.025, y - 0.1, B + 0.03, x + 0.025, y + 0.1, B + 0.045, 'b');
    b.box(METAL, x - 0.015, y - 0.015, B + 0.045, x + 0.015, y + 0.015, B + 0.09, 'b');
    b.box(METAL, x - 0.015, y - 0.015, B + 0.09, x + 0.13, y + 0.015, B + 0.115, '');
  }
  b.ao = ao;

  b.box(IRON, e.c + 0.01, step, face - 0.02, e.end - 0.01, head, face + 0.03, 'btd');
  if (near) b.box(IRON, e.c - 0.01, step, face - 0.04, e.end + 0.01, step + 0.5, face + 0.05, 'bd');

  s.solid.push({ u0: 0, u1: e.end, d: face + 0.1 });
}

export function darkTowerColumns(h: Host, plan: readonly Bay[] | undefined, pier: number, doorL: number, head: number, low: number, face: number) {
  if (!asked(h.f) || !plan) return;
  const { b, f, near } = h, e = darkTowerEntryOf(f, plan);
  for (const u of columnSpots(f, plan, pier, doorL)) {
    const onStep = e !== undefined && u === e.post, foot = onStep ? stepOf(h, u, face) : low, lift = onStep ? foot : 0, rear = onStep ? ENTRY_BACK : 0.2;
    b.box(IRON, u - HALF, foot, rear, u + HALF, head, face + 0.06, 'btd');
    if (!near) continue;
    b.box(IRON, u - HALF - 0.04, foot, 0.2, u + HALF + 0.04, lift + 0.45, face + 0.1, 'bd');
    b.box(IRON, u - HALF - 0.05, head - 0.3, 0.2, u + HALF + 0.05, head, face + 0.11, 'bt');
    for (const k of [-1, 0, 1]) b.box(FLUTE, u + k * 0.075 - 0.018, lift + 0.6, face + 0.06, u + k * 0.075 + 0.018, head - 0.42, face + 0.066, 'blrtd');
  }
}
