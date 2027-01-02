import type { XZ } from '../../../core/data.ts';
import { over } from '../peaceful-missions/over.ts';
import { doorsInReach, judgeInReach } from './prompt-reach.ts';

type Fn = (...a: any[]) => any;
interface Spot { x: number; y: number; z: number }
interface Desk { v3?(at: XZ, dy?: number): Spot; ground?(x: number, z: number): number }
interface Prompts { update?(pos: Spot, input: unknown): void; near?(x: number, z: number, r: number): unknown; using?: unknown }

const done = new WeakSet<object>();

function spot(d: Desk, x: number, z: number, dy: number): Spot {
  let y = 0, known = false;
  return {
    x,
    get y() { if (!known) { y = d.ground!(x, z) + dy; known = true; } return y; },
    set y(v: number) { y = v; known = true; },
    z,
  };
}

export function lazySpots(desk: object, prompts: object) {
  const d = desk as Desk, I = prompts as Prompts;
  if (done.has(d) || typeof d.v3 !== 'function' || typeof d.ground !== 'function' || typeof I.update !== 'function') return;
  done.add(d);
  let looking = false;
  const look = (f: () => unknown) => {
    const was = looking;
    looking = true;
    try { return f(); } finally { looking = was; }
  };
  over<Fn>(d, 'v3', (f) => (at: XZ, dy = 0) => (looking && !I.using ? spot(d, at[0], at[1], dy) : f()!.call(d, at, dy)));
  judgeInReach(I);
  doorsInReach(I, look);
  over<Fn>(I, 'update', (f) => (pos: Spot, input: unknown) => { judgeInReach(I); return look(() => f()!.call(I, pos, input)); });
  if (I.near) over<Fn>(I, 'near', (f) => (x: number, z: number, r: number) => look(() => f()!.call(I, x, z, r)));
}
