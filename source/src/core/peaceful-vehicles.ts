import { allows } from './peaceful.ts';

export const mayHarm = () => allows('harm');

const causes = new Set(['vehicle', 'car', 'runover', 'traffic', 'bus', 'crash', 'bailout', 'eject']);
const kinds = new Set(['player', 'ped', 'pedestrian', 'person', 'npc', 'cop', 'officer', 'actor', 'character', 'ragdoll', 'body']);
const riders: ((v: object) => boolean)[] = [];
const events = new Map<string, (e: never) => boolean>();

export const refused: Record<string, number> = {};

export function refuse(where: string) {
  if (allows('harm')) return false;
  refused[where] = (refused[where] ?? 0) + 1;
  return true;
}

export const refuseBy = (cause: string | undefined, vehicle?: unknown, where = 'knock') => (!!vehicle || causes.has(cause ?? '')) && refuse(where);

export const sparedKind = (kind: string | undefined) => !!kind && kinds.has(kind) && !allows('harm');

export function sparedRide(v: object) {
  if (allows('harm')) return false;
  for (let i = 0; i < riders.length; i++) if (riders[i](v)) return true;
  return false;
}

export const refuseRide = (a: object, b: object | undefined, where = 'ride') => (sparedRide(a) || (!!b && sparedRide(b))) && refuse(where);

export function extendBlock(o: {
  causes?: string[];
  kinds?: string[];
  ride?: (v: object) => boolean;
  events?: Record<string, (e: never) => boolean>;
}) {
  for (const c of o.causes ?? []) causes.add(c);
  for (const k of o.kinds ?? []) kinds.add(k);
  if (o.ride) riders.push(o.ride);
  for (const [n, f] of Object.entries(o.events ?? {})) events.set(n, f);
  return () => {
    for (const c of o.causes ?? []) causes.delete(c);
    for (const k of o.kinds ?? []) kinds.delete(k);
    const i = o.ride ? riders.indexOf(o.ride) : -1;
    if (i >= 0) riders.splice(i, 1);
    for (const n of Object.keys(o.events ?? {})) events.delete(n);
  };
}

interface Hit { cause?: string; source?: string; vehicle?: unknown; byPlayer?: boolean }
const byVehicle = (e: Hit) => !!e.vehicle || causes.has(e.cause ?? '') || causes.has(e.source ?? '');
const hitOf = (e: Hit) => byVehicle(e) || (e.cause === undefined && e.byPlayer !== undefined);
events.set('ped:hit', hitOf);
events.set('ped:struck', hitOf);
events.set('police:struck', hitOf);
events.set('player:knocked', byVehicle);
events.set('player:damaged', byVehicle);

export function refuseEvent(name: string, e: unknown) {
  const f = events.get(name);
  return !!f && !!e && f(e as never) && refuse(name);
}

const guarded = new WeakSet<object>();
export function guardEvents(bus: { emit(name: never, e: never): void }) {
  if (guarded.has(bus)) return;
  guarded.add(bus);
  const emit = bus.emit.bind(bus);
  bus.emit = (name, e) => { if (!refuseEvent(name, e)) emit(name, e); };
}

export interface OfferedWard { who: { position: { x: number; y: number; z: number }; open?(): boolean } }
export const offeredWards: { all: Iterable<OfferedWard> | null } = { all: null };

export type MakeWay = (ped: unknown, x: number, z: number, x2: number, z2: number, clear: () => boolean) => boolean;
