import type { DoorOpts } from '../realism/mf-craft-doors.ts';
import { bareEntry, claimEntry, entryOf, type Flight } from '../realism/mf-craft-entry2.ts';
import { draw as rawDraw, frame } from '../realism/mf-craft-signs-draw.ts';
import type { Brush } from '../realism/mf-parts-core.ts';
import { SURF, at, type Door, type MassSite, type Model } from './_api.ts';
import { door, paint } from './_henry-dale-betty-smith-football-kit.ts';
import { gate } from './_henry-dale-betty-smith-football-field.ts';

export const ALU: DoorOpts & { color: { c: number; s: number } } = { kind: 'storefront', color: paint(0xc6c9cb), frame: paint(0xc6c9cb), handle: 'pull', frameW: 0.06, depth: 0.09, closer: false, stile: 0.09, bottom: 0.22 };
export const LOBBY_HEAD = 2.43;
export const LOBBY_HALF = 1.24;

const CONCRETE = paint(0xbdb9b1, SURF.dressed), RAIL = paint(0x3c3f43);
const looks = new WeakMap<Door, typeof ALU>();

export function entrances(m: Model) {
  for (const d of m.doors ?? []) {
    const part = m.masses[d.mass].part, e = d.wall.e;
    const ground = (o: number) => { const [x, , z] = at(e, d.s, 0, o); return m.site!.groundY(x, z) - m.base; };
    const floor = d.ground + d.rise - m.base;
    if (part === 3) {
      const y = Math.max(ground(0.05), ground(0.6)) + 0.03;
      claimEntry(m, d, { floor: y, door: false, steps: false, lamps: false, manner: 'modern' });
      d.w = 1.8; d.h = LOBBY_HEAD - 0.04 - y;
      looks.set(d, { ...ALU, color: paint(0xe2e3e1), frame: paint(0xd6d8d9), frameW: 0.08, stile: 0.1, bottom: 0.22, depth: 0.13, base: 0.3, leaves: 2, run: [d.s - LOBBY_HALF, d.s + LOBBY_HALF] });
    } else if (part === 9) {
      claimEntry(m, d, { door: false, steps: false, lamps: false, manner: 'modern' });
      looks.set(d, { ...ALU, run: [3, 4.5], transom: { h: 4.37 - floor - d.h, rows: 2 } });
    } else if (part === 11) {
      bareEntry(m, d);
      if (d.s < 10) continue;
      looks.set(d, (d.seat ?? 0) < -0.1
        ? { kind: 'steel', color: paint(0x2c2927), frame: paint(0x242120), handle: 'lever', metal: paint(0x5a5856), kick: false }
        : { ...ALU, transom: 0.5 });
    } else if (part === 6) {
      claimEntry(m, d, { door: false, lamps: false, manner: 'modern', steps: { width: 2.4, landing: 0.9, surf: CONCRETE, rails: 'none' } });
      looks.set(d, { kind: 'steel', color: paint(0x8a8d8f), frame: paint(0x74777a), kick: true, closer: true });
    } else if (e.nz < -0.9) {
      claimEntry(m, d, { door: false, lamps: false, manner: 'modern', steps: { width: 1.6, at: Math.min(d.s, e.len - 0.8), landing: 1.3, tread: 0.32, nose: 0, surf: CONCRETE, riserSurf: paint(0xa9a59d, SURF.dressed), rails: 'none' } });
      looks.set(d, { ...ALU, transom: 0.45 });
    } else {
      claimEntry(m, d, { door: false, lamps: false, manner: 'modern', steps: floor - ground(1) > 0.1 ? { width: 1.6, landing: 1.2, surf: CONCRETE, nose: 0, rails: 'none' } : false });
      looks.set(d, { ...ALU, transom: 0.45 });
    }
  }
}

export function headOf(d: Door, base: number) {
  const o = looks.get(d), t = typeof o?.transom === 'number' ? o.transom + 0.07 : 0;
  return (entryOf(d)?.floor ?? d.ground + d.rise - base) + d.h + t + 0.06;
}

function handrails(g: Brush, F: Flight) {
  const H = 0.92, back = F.from + 0.15, foot = F.ground + F.r, w = g.close ? 0.04 : 0.05;
  g.use(RAIL);
  for (const s of [F.s0 + 0.08, F.s1 - 0.08]) {
    const run = (up: number, end: number) => {
      const y = F.top + up - ((F.top - foot) * (end - F.land)) / (F.end - F.land);
      const path: [number, number, number][] = [[s, F.top + up, back], [s, F.top + up, F.land], [s, y, end]];
      if (g.close) g.tube(path, w / 2, 8);
      else for (let i = 1; i < 3; i++) g.bar(path[i - 1], path[i], w);
    };
    run(H, F.end);
    if (g.hi) run(H * 0.5, F.end);
    for (const [o, lo, hi] of [[back, F.top, F.top], [F.land - 0.08, F.top, F.top], [F.end, F.ground, foot]]) {
      g.bar([s, lo, o], [s, hi + H, o], w);
      if (g.close) g.cyl(s, o, lo, lo + 0.012, 0.05, 8);
    }
  }
}

export function massDoors(k: MassSite) {
  if (k.lod > 1) return;
  for (const d of k.doors) {
    const o = looks.get(d), F = entryOf(d)?.steps;
    if (F && F.n >= 3) rawDraw(frame(k, d.wall.e), [F.s0, F.s1, F.ground, F.top + 1, F.from, F.end], {}, (g) => handrails(g, F));
    if (o) door(k, d, o);
    else if (k.mass.part === 11 && d.s < 10) gate(k, d);
  }
}
