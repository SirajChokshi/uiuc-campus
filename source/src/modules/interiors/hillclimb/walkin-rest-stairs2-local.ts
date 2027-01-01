
import type { XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorOpening, InteriorRoom } from '../api.ts';
import { cutOf, RISER, TREAD, wellFrom, type WellLeg } from '../climb/sidegrade-fit.ts';
import { GUARDED, type Well } from '../climb/sidegrade-well.ts';
import type { Sill } from '../ewperf/cause-seat.ts';
import { inPoly, inRect, type Frame2, type Rect } from '../geom.ts';
import { frameFor, type Exit, type Plan } from '../plan.ts';
import { HEADROOM, headOf } from './walkin-rest-stairs2-fit.ts';

interface Lane { c0: number; c1: number; land: number;   most: number }

interface Local {
  at: XZ;
  room: string; door: XZ;
  make?(E: Edit): boolean;
  lane: Lane;
}

const gap = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const rect = (x0: number, z0: number, x1: number, z1: number): XZ[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

export class Edit {
  readonly f: InteriorFloor; readonly fr: Frame2;
  constructor(f: InteriorFloor, fallback: InteriorRoom['polygon']) { this.f = f; this.fr = frameFor(f, fallback); }
  room(id: string) { return this.f.rooms.find((r) => r.id === id); }
  ring(r: InteriorRoom) { return this.fr.polyToLocal(r.polygon)[0]; }
  has(id: string, p: XZ) { const r = this.room(id); return !!r && this.ring(r).some((q) => gap(q, p) < 0.1); }
  shape(id: string, ring: XZ[]) { this.room(id)!.polygon = this.fr.polyToWorld([ring]); }
  between(a: string, b: string) { return this.f.openings.find((o) => o.between?.includes(a) && o.between.includes(b)); }
  open(a: string, b: string, at: XZ, width: number, kind: InteriorOpening['kind'], yaw: number) {
    const o = this.between(a, b), w = this.fr.toWorld(...at);
    if (o) Object.assign(o, { at: w, width, kind, yaw: yaw + this.fr.angle });
    else this.f.openings.push({ at: w, yaw: yaw + this.fr.angle, width, kind, between: [a, b] });
  }
}

const ACROSS = -Math.PI / 2, ALONG = Math.PI;

export const LOCAL: Record<string, Local[]> = {
  'osm:way/899305030': [
    {
      at: [457.9, -210.1], room: '0.23', door: [-6.18, 10.2], lane: { c0: -7.3, c1: -5.15, land: 1.0, most: 3.1 },
      make(E) {
        if (!E.has('0.23', [-7.1, 10.2]) || !E.has('0.5', [-7.1, 10.2]) || !E.has('0.23', [-6.6, 5.7])) return false;
        const X = -5.15, Z = 4.5;
        const move = (id: string) => E.shape(id, E.ring(E.room(id)!).map(([x, z]): XZ => (Math.abs(z - 5.7) < 0.05 && x < -6.5 && x > -7.2 ? [x < -7 ? X : x, Z] : gap([x, z], [-7.1, 10.2]) < 0.05 ? [X, z] : [x, z])));
        move('0.23'); move('0.5');
        E.open('0.5', '0.23', [X, 5.6], 1.5, 'door', ACROSS);
        E.open('0.3', '0.23', [-9.6, 5.2], 2.6, 'open', ACROSS);
        return true;
      },
    },
    {
      at: [473, -210.3], room: '0.9', door: [8.9, 10.2], lane: { c0: 7.4, c1: 9.9, land: 1.0, most: 3.1 },
    },
  ],
  'osm:way/1275406727': [{
    at: [785.2, -115.3], room: '0.foyer2', door: [0, 22.85], lane: { c0: -1.1, c1: 1.7, land: 1.1, most: 2.4 },
    make(E) {
      if (!E.has('0.6', [-5.1, 22.85]) || !E.has('0.foyer2', [-5.1, 22.85]) || !E.has('0.c', [0.9, 19.35]) || !E.has('0.foyer2', [0.9, 17.65])) return false;
      const ring = E.ring(E.room('0.6')!);
      E.shape('0.6', ring.flatMap((p, i): XZ[] => {
        if (gap(p, [-5.1, 22.85]) > 0.05) return [p];
        const out: XZ[] = [[-1.1, p[1]], [-1.1, 21.35], [p[0], 21.35]];
        return Math.abs(ring[(i + 1) % ring.length][0] - p[0]) < 0.05 ? out : out.reverse();
      }));
      E.shape('0.foyer2', rect(-1.1, 19.35, 1.7, 22.85));
      E.shape('0.c', E.ring(E.room('0.c')!).flatMap(([x, z]): XZ[] => (gap([x, z], [0.9, 19.35]) < 0.05 ? [[0.9, 17.65], [1.7, 17.65], [1.7, 19.35]] : [[x, z]])));
      return true;
    },
  }],
  'osm:way/245487802': [{ at: [-767.9, 356.4], room: '0.7', door: [7.2, 0.05], lane: { c0: -1.35, c1: 1.15, land: 0.9, most: 1.5 } }],
  'osm:way/138520002': [{
    at: [-91.1, -633.7], room: '0.c', door: [2.25, -16.95], lane: { c0: 1.75, c1: 3.15, land: 1.0, most: 2.4 },
    make(E) {
      if (!E.has('0.c', [0.75, -14.95]) || !E.has('0.6', [0.75, -14.95]) || !E.has('0.5', [0.75, -12.95])) return false;
      const X = 4.6, Z = -12.95;
      E.shape('0.c', E.ring(E.room('0.c')!).flatMap(([x, z]): XZ[] => (gap([x, z], [0.75, -14.95]) < 0.05 ? [[X, z], [X, Z], [x, Z]] : [[x, z]])));
      E.shape('0.6', E.ring(E.room('0.6')!).flatMap(([x, z]): XZ[] => (gap([x, z], [0.75, -14.95]) < 0.05 ? [[x, Z], [X, Z], [X, z]] : [[x, z]])));
      E.open('0.c', '0.6', [7.2, -14.95], 4.4, 'open', ALONG);
      E.open('0.c', '0.5', [0.75, -13.75], 1.3, 'door', ACROSS);
      return true;
    },
  }],
};

const made = new WeakMap<InteriorFloor, Local[]>();

const over = (l: Local, doors: readonly Sill[], y: number) => { const d = doors.find((q) => gap(q.e.at, l.at) < 0.5); return d ? d.y - y : 0; };

export function makeRoom(id: string, f: InteriorFloor, fallback: InteriorRoom['polygon'], doors: readonly Sill[], y: number) {
  const list = LOCAL[id];
  if (!list || made.has(f)) return;
  const E = new Edit(f, fallback), done: Local[] = [];
  for (const l of list) if (over(l, doors, y) > GUARDED && E.room(l.room) && (!l.make || l.make(E))) done.push(l);
  made.set(f, done);
}

export const hasLocal = (plan: Plan) => !!made.get(plan.floor)?.length;

export function localFlight(plan: Plan, exit: Exit, drop: number): Well | null {
  const l = made.get(plan.floor)?.find((q) => gap(q.door, exit.door.at) < 0.4), cut = cutOf(exit);
  const room = plan.rooms[exit.door.a];
  if (!l || !cut || room?.src.id !== l.room || drop >= 0) return null;
  const h = -drop, head = headOf(cut.y1, room.h, drop);
  if (head - h < HEADROOM - 1e-6) return null;
  const n = Math.ceil(h / RISER - 1e-6), run = (n - 1) * TREAD, { c0, c1, most } = l.lane;
  const land = Math.min(l.lane.land, most - run);
  if (land < 0.6) return null;
  const d = Math.abs(exit.door.n[0]) > 0.99 ? (exit.door.n[0] > 0 ? 0 : 2) : exit.door.n[1] > 0 ? 1 : 3, ax = d & 1, s = d < 2 ? 1 : -1, at = exit.door.at[ax];
  const P = (a: number, c: number): XZ => (ax ? [c, at + s * a] : [at + s * a, c]);
  const R = (a: number, b: number): Rect => { const p = P(a, c0), q = P(b, c1); return { x0: Math.min(p[0], q[0]), x1: Math.max(p[0], q[0]), z0: Math.min(p[1], q[1]), z1: Math.max(p[1], q[1]) }; };
  const legs: WellLeg[] = [{ r: R(0, land), d, n: 0 }, { r: R(land, land + run), d, n }];
  const m = (c0 + c1) / 2, top = P(land + run + 0.6, m);
  for (const a of [0.1, land + run - 0.1]) for (const c of [c0 + 0.1, c1 - 0.1]) if (!inPoly(room.poly, ...P(a, c))) return null;
  if (plan.roomAt(...top) < 0 || legs.some((g) => inRect(g.r, ...top))) return null;
  return wellFrom(plan, exit, drop, legs, top, TREAD, head);
}
