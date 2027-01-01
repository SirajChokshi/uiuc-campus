import { attachNearby } from './hillclimb/load/ldmods-near.ts';
import type { Ctx } from './types.ts';
import { readAhead } from './hillclimb/load/ldnet-ahead.ts';

export const STARTUP_MB = { props: 30, vegetation: 18, materials: 12, vehicles: 10, characters: 8, other: 6 };

export class Startup {
  pending = false;
  done: Promise<void>;
  private open!: () => void;
  x: number;
  z: number;
  constructor(x = 0, z = 0, pending = false) {
    this.x = x; this.z = z;
    this.done = new Promise((r) => (this.open = r));
    this.pending = pending;
    if (!pending) this.open();
  }
  distance(x: number, z: number) { return Math.hypot(x - this.x, z - this.z); }
  finish() { this.pending = false; this.open(); }
}

const gates = new WeakMap<object, Startup>(), none = new Startup();
export const startupFor = (assets: object): Startup => gates.get(assets) ?? none;
export function attachStartup(ctx: Ctx) {
  const back = ctx.state?.position, at = ctx.config.params.get('at')?.split(',').map(Number) ?? (back ? [back.x, back.z] : ctx.data.manifest.spawn.at);
  const s = new Startup(at[0], at[1], !ctx.config.capture);
  if (s.pending) readAhead(ctx.config.quality, s.done);
  gates.set(ctx.assets, s);
  gates.set(ctx, s);
  attachNearby(ctx, s.x, s.z, s);
  return s;
}
