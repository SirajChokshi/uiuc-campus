
import type { Chunks } from '../chunks.ts';
import { intentOf } from '../spawn-guard.ts';
import type { Stream } from '../stream.ts';
import type { Ctx } from '../types.ts';

export interface Spot { x: number; z: number }
export interface Way extends Spot { yaw?: number; y?: number }
interface Anchor extends Spot { dx: number; dz: number }

export const ROAM = 25;
export const NEAR = 45;
const APART = 90;
const LOOK = 10;

export interface Occupancy {
  inside(): boolean;
  busy(): boolean;
  moving(): boolean;
  way?(): Way | null;
}

const gap = (a: Spot, x: number, z: number) => Math.hypot(a.x - x, a.z - z);

export class StreetAnchor {
  at: Anchor | null = null;
  readonly stats = { kept: 0, full: 0, shifted: 0 };
  private who: Occupancy | null = null;
  private now: () => number;
  private since = 0;
  private spent = 0;
  private keeping = false;
  private settling = 0;
  private look = 0;
  way: Way | null = null;
  private planner: Stream['planner'] | null;

  constructor(chunks: Chunks, stream: Stream | null, now: () => number = () => 0, intent: (x: number, z: number) => string | undefined = () => undefined) {
    this.now = now;
    const planner = (this.planner = stream?.planner ?? null);
    const update = chunks.update.bind(chunks), settle = chunks.settle.bind(chunks);
    chunks.update = (x, z) => { const a = this.follow(x, z); update(a ? a.x : x, a ? a.z : z); };
    chunks.settle = (x = chunks.focus.x, z = chunks.focus.z, onProgress) => {
      const how = this.who?.moving() && !planner?.held ? intent(x, z) : undefined;
      if (how === 'indoor' ? !this.who!.inside() : how !== 'outdoor' || !this.at) { this.drop(); return settle(x, z, onProgress); }
      const out = how === 'outdoor', f = chunks.focus;
      this.look = 0;
      if (!out && !this.at && !chunks.settling && gap(f, x, z) <= NEAR) this.place(f.x, f.z);
      if (!this.at || gap(this.at, x, z) > NEAR) { this.drop(); this.stats.full++; return settle(x, z, onProgress); }
      this.stats.kept++;
      if (out) { this.place(x, z); this.way = null; }
      const a = this.at!;
      let done: Promise<void>;
      this.keeping = true; this.settling++;
      try { done = settle(a.x, a.z, onProgress); } finally { this.keeping = false; }
      return done.finally(() => { this.settling--; if (out && this.at === a) this.drop(); });
    };
    if (!stream || !planner) return;
    const look = planner.update.bind(planner), load = stream.settle.bind(stream);
    planner.update = (v, dt) => {
      const a = this.at;
      if (a) { v.dx = a.dx; v.dz = a.dz; }
      look(v, dt);
    };
    stream.settle = (x, z, ms, mode) => (this.keeping && mode === 'coarse' ? Promise.resolve() : load(x, z, ms, mode));
  }

  start(who: Occupancy) { this.who = who; }

  get held() { return this.spent + (this.at ? this.now() - this.since : 0); }

  private place(x: number, z: number) {
    if (!this.at) this.since = this.now();
    const v = this.planner?.view;
    if (v) { v.x = x; v.z = z; this.planner!.velocity.x = this.planner!.velocity.z = 0; }
    this.at = { x, z, dx: this.at?.dx ?? v?.dx ?? 0, dz: this.at?.dz ?? v?.dz ?? 0 };
  }

  private drop() {
    if (this.at && this.planner) this.planner.velocity.x = this.planner.velocity.z = 0;
    this.spent = this.held;
    this.at = null; this.way = null;
  }

  private follow(x: number, z: number): Spot | null {
    if (!this.who) return null;
    if (this.settling) return this.at;
    if (this.who.inside()) {
      if (this.at && --this.look > 0) return this.at;
      if (this.planner?.held) return null;
      this.look = LOOK;
      const w = this.who.way?.(), to = w && gap(w, x, z) <= APART ? w : { x, z };
      this.way = to === w ? w : null;
      if (!this.at) this.place(to.x, to.z);
      else if (gap(this.at, to.x, to.z) > ROAM) { this.place(to.x, to.z); this.stats.shifted++; }
      return this.at;
    }
    if (this.at && this.who.busy()) return this.at;
    if (this.at) { this.place(x, z); this.drop(); }
    return null;
  }
}

const anchors = new WeakMap<object, StreetAnchor>();

export const streetFocus = <T extends Spot>(ctx: object, p: T): T | Spot => anchors.get(ctx)?.at ?? p;

export const streetWay = (ctx: object): Way | null => anchors.get(ctx)?.way ?? null;
export const streetHeld = (ctx: object) => !!anchors.get(ctx)?.at;
export const streetClock = (ctx: object, time: number) => time - (anchors.get(ctx)?.held ?? 0);

export function holdStreet(ctx: Ctx, who: Occupancy) {
  const a = anchors.get(ctx);
  if (a) ctx.events.on('game:ready', () => a.start(who));
}

export function attachStreetAnchor(ctx: Ctx, stream: Stream | null): StreetAnchor | null {
  if (ctx.config.capture) return null;
  const a = new StreetAnchor(ctx.chunks, stream, () => ctx.time, (x, z) => intentOf(ctx, x, z));
  anchors.set(ctx, a);
  return a;
}
