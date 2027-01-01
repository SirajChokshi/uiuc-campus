
import type { DoorHeight } from '../ewperf/cause-seat-heights.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import type { Laid } from '../ewperf/raised-steps.ts';
import type { Exit, Plan } from '../plan.ts';

type Obj = Record<string, unknown>;
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});

export interface Told {
  outY: number; inY: number;
  saidOut: boolean; saidIn: boolean;
  built: Obj | null;
  looked: boolean; kind?: string; why?: string;
}

export interface Sources {
  doorHeight(d: Doorway): DoorHeight;
  laidAt?(plan: Plan): ReadonlyMap<Exit, Laid> | undefined;
}

const PROBE = 1e6;

function builtIn(q: Obj, outY: number, inY: number): Obj | null {
  const a = fin(q.outY) ? q.outY : outY, b = fin(q.inY) ? q.inY : inY, s = obj(q.steps);
  if (q.ramp && typeof q.ramp === 'object') return { outY: a, inY: b, ramp: q.ramp };
  if (q.kind === 'ramp' && (fin(q.length) || fin(q.grade))) return { ...q, outY: a, inY: b };
  if ((fin(s.n) && s.n > 0) || (fin(s.count) && s.count > 0) || (Array.isArray(s.risers) && s.risers.length)) return { outY: a, inY: b, steps: s };
  return null;
}

export function toldOf(S: Sources, d: Doorway, plan: Plan, y: number): Told {
  const H = S.doorHeight(d) as DoorHeight & Obj, all = S.laidAt?.(plan), L = all?.get(d.exit) as (Laid & Obj) | undefined;
  const { sill, in: inn, out } = d;
  let P: DoorHeight;
  try { d.sill = PROBE; d.in = { ...inn, y: PROBE }; d.out = { ...out, y: PROBE }; P = S.doorHeight(d); } finally { d.in = inn; d.out = out; if (sill === undefined) delete d.sill; else d.sill = sill; }
  let saidOut = fin(H.outY) && P.outY !== PROBE, saidIn = fin(H.inY) && P.inY !== PROBE;
  let outY = H.outY, inY = saidIn || !fin(y) ? H.inY : y;
  let built = builtIn(H, outY, inY);
  if (!built && L) {
    built = builtIn(L, outY, inY);
    if (built) { outY = built.outY as number; inY = built.inY as number; saidOut = saidIn = true; }
    else if (!saidIn && fin(L.inY) && Math.abs(L.inY - y) > 0.005) { inY = L.inY; saidIn = true; }
  }
  return { outY, inY, saidOut, saidIn, built, looked: !!all, ...(L && { kind: L.kind }), ...(L?.why && { why: L.why }) };
}
