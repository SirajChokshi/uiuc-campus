

import type { Fix } from './walkin-dh-fix.ts';
import { LEVEL, steps, type Step } from './walkin-dh.ts';
import { fixes as given, noSteps, stoopAt } from './walkin-dh-merge.ts';
import { lapseKept } from './walkin-rest-authored-slide.ts';
import { outsideY } from './walkin-dh-stoop.ts';
import { noteMoved } from './walkin-dh-deps-hook.ts';
import { keepClear } from './walkin-dh-ground-hook.ts';
import { DOORS, STAMPS, type Measured } from './walkin-dh-seat-table.ts';
import { laidDoor } from '../../../core/hillclimb/walkin-rest-authored.ts';
import { restStamp, useRest, withRest } from './walkin-rest-authored.ts';
import type { Building } from '../../../core/data.ts';
import { lapsedAt, noteSeat, seated as seatOf, type Seated } from './walkin-dh-seat-state.ts';

export { liftBefore } from './walkin-dh-seat-state.ts';
export { stampOf } from './walkin-dh-merge-stamp.ts';
export const seated = (spec: object | null | undefined): Seated => seatOf(spec);

type Obj = Record<string, unknown>;
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export const MOST = 1.5;

let fixes: Record<string, Fix> = given;
let on = false;
export function seatInteriors(yes: boolean, instead?: Record<string, Fix>) { on = yes; if (instead) fixes = instead; }
export const seating = () => on;


const hostShift = new Map<string, number>();
let ground: ((x: number, z: number) => number) | undefined;

export function seatFor(id: string, was: number, o: { extra?: unknown; host?: string }): Seated | null {
  if (!on) return null;
  const asked = withRest(id, Object.hasOwn(fixes, id) ? fixes[id] : undefined), stamp = Object.hasOwn(STAMPS, id) ? STAMPS[id] : restStamp(id);
  const L = stamp ? lapseKept(id, stamp, o.extra, was, asked?.shift ?? 0, ground) : null, gone = !!L?.whole, f = gone ? undefined : asked;
  const shift = fin(f?.shift) ? f.shift : o.host ? hostShift.get(o.host) ?? 0 : 0;
  if (!o.host) hostShift.set(id, shift);
  const reworked = !gone && L?.exits.size ? L.exits : undefined;
  const exits = f?.exits && reworked ? Object.fromEntries(Object.entries(f.exits).filter(([k]) => !reworked.has(k))) : f?.exits;
  return { shift, was, ...(gone && { lapsed: true }), ...(reworked && { reworked }), ...(exits && { exits }) };
}

export function settle(spec: { id: string }, s: Seated | null) {
  if (!s) return;
  noteSeat(spec, s);
  noteMoved(spec, s.shift);
  if (s.shift < 0) keepClear(spec.id);
}


interface Placed { id: string; exits: readonly { id: string; at: { y: number } }[] }

export function leftOver(spec: Placed, list: readonly Measured[] = DOORS[spec.id] ?? []): Step[] {
  const S = seated(spec), out: Step[] = [];
  if (S.lapsed) return out;
  for (const m of list) {
    const [exit, lane, x, z, nx, nz, width, outY0, inY0, outRun, inRun, exitY] = m;
    const e = spec.exits.find((q) => q.id === exit);
    if (!e || noSteps(spec.id, exit) || lapsedAt(spec, exit)) continue;
    const f = S.exits?.[exit], given = fin(f?.outY) || fin(f?.inY), seen = f?.pair ? null : stoopAt(spec.id, exit, lane);
    if (!given && (f?.pair || !(seen || m[12]))) continue;
    const outY = fin(f?.outY) ? f.outY : seen ? outsideY(seen) : outY0, inY = r3(fin(f?.inY) ? f.inY : inY0 + (e.at.y - exitY));
    if (Math.abs(inY - outY) <= LEVEL && Math.abs(inY0 - outY0) <= LEVEL && !given) continue;
    out.push({ id: `${spec.id}:${exit}${lane ? `#${lane}` : ''}`, kind: 'authored', x, z, nx, nz, width, outY, inY, outRun, inRun });
  }
  return out;
}

const mine = new Map<string, Step>();
export function announce(specs: Iterable<Placed>) {
  if (!on) return;
  for (const [k, s] of mine) if (steps.get(k) === s) steps.delete(k);
  mine.clear();
  for (const spec of specs) for (const s of leftOver(spec)) if (!steps.has(s.id)) { steps.set(s.id, s); mine.set(s.id, s); }
}

export function startSeating(ctx: { config: { capture?: boolean; params?: URLSearchParams }; physics?: unknown; services: { player?: unknown }; geo?: { buildings?: Map<string, Building>; height?(x: number, z: number): number } }) {
  seatInteriors(!ctx.config.capture && !!ctx.physics && !!(ctx.services.player as { body?: unknown } | undefined)?.body && ctx.config.params?.get('dhseat') !== 'off');
  const all = ctx.geo?.buildings;
  useRest(on && all ? (id) => all.get(id) : null, undefined, (id, e) => laidDoor(ctx.services, id, e));
  const geo = ctx.geo;
  ground = geo?.height ? (x, z) => geo.height!(x, z) : undefined;
}
