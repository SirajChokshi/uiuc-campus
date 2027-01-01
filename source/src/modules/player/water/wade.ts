import type { Ctx } from '../../../core/types.ts';
import { followSwimmer, IndoorPools } from '../nwater/indoors.ts';
import type { V3 } from '../../../core/physics.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Anim, Character } from '../../characters/api.ts';
import { followWader } from '../nwater/frame.ts';
import { SWIM, SWIM_FAST, SWIM_IN, SWIM_OUT, WATERLINE, Waters, WET, wadePace } from './depth.ts';
import { Shallows, channelDepth } from '../nwater/shallows.ts';

type Poses = { wade: Anim; brisk: Anim; stand: Anim | null; swim: Anim; tread: Anim; line: number };

export class Wading {
  depth = 0;
  swimming = false;
  sink = 0;
  private ctx: Ctx;
  private waters: Waters;
  private poses: Poses | null;
  private line = 0;
  private shallows = new Shallows();
  under = false;
  private wait = 0;
  private pools: IndoorPools;
  private stroke = 0;
  private brisk = false;
  private stroking = false;
  private body: Character;
  private rnd: () => number;
  private soft = false;
  private fresh = false;

  constructor(ctx: Ctx, body: Character) {
    this.ctx = ctx; this.body = body; this.rnd = ctx.rng('wade'); followWader(ctx, this);
    this.waters = new Waters(ctx.data.areas ?? []);
    const info = (n: string) => ctx.services.characters.clipInfo?.(n as Anim) as { waterline?: number } | null | undefined;
    const A = (n: string) => n as Anim;
    this.pools = new IndoorPools(ctx); followSwimmer(ctx, this);
    const own = info('swim'), mine = info('swim_stroke');
    this.poses = own ? { wade: info('wade') ? A('wade') : 'walk', brisk: info('wade') ? A('wade') : 'walk', stand: null, swim: A('swim'), tread: info('tread') ? A('tread') : A('swim'), line: own.waterline ?? WATERLINE }
      : mine && info('wade_walk') ? { wade: A('wade_walk'), brisk: A('wade_brisk'), stand: A('wade_stand'), swim: A('swim_stroke'), tread: A('swim_tread'), line: WATERLINE } : null;
  }

  get canSwim() { return !!this.poses; }
  get deep() { return this.depth > 0.6; }
  reset() { this.depth = this.sink = this.wait = this.stroke = 0; this.swimming = this.brisk = this.stroking = this.under = false; this.fresh = true; this.shallows.reset(); }

  private at(x: number, y: number, z: number) {
    if (this.pools.inside) { const d = this.pools.depth(x, y, z); if (d) this.line = this.pools.line; return d; }
    const w = this.ctx.services.world;
    if (!w || w.surfaceAt(x, z, y) !== 'water') return 0;
    const c = w.channelAt?.(x, z, y);
    if (c) { this.line = c.level; return channelDepth(c, y); }
    this.line = w.groundY(x, z, y);
    return y - this.line > 0.35 ? 0 : this.waters.depth(x, z);
  }

  sense(f: V3, grounded: boolean, free: boolean, speed: number, dt: number) {
    if (!free || !this.poses) { this.depth = this.wait = 0; this.swimming = this.under = false; return; }
    if (!grounded || (this.wait -= dt) > 0) { if (!grounded) this.shallows.sense(f.y, this.line, this.depth, false, dt); return; }
    this.wait = this.depth > 0 ? 0.05 : 0.1;
    const was = this.depth;
    this.depth = this.at(f.x, f.y, f.z);
    this.under = this.depth > (this.under ? 0.2 : 0.28);
    this.swimming = this.depth > (this.swimming ? SWIM_OUT : SWIM_IN);
    this.shallows.sense(f.y, this.line, this.depth, true, dt);
    if (was <= WET && this.depth > WET && speed > 3 && this.ctx.time - this.splashed > 1) this.splash(f, Math.min(1, speed / 7));
  }

  private splashed = -10;
  splash(f: V3, k: number) {
    this.splashed = this.ctx.time;
    const at = { x: f.x, y: this.line + 0.1, z: f.z }, S = this.ctx.services;
    if (k > 0.3) {
      S.fx?.burst('splash', at, { count: Math.round(8 + 14 * k), scale: 0.5 + 0.6 * k });
      S.audio?.play(k > 0.6 ? 'splash_big' : 'splash', { volume: 0.5 + 0.5 * k });
      this.ctx.input.rumble(0.08 + 0.1 * k, 90);
      return;
    }
    this.soft = !this.soft;
    S.fx?.burst('splash', at, { count: 6, scale: 0.4 + k, radius: 0.25 });
    S.audio?.play(this.soft ? 'step_water' : 'splash', { volume: (this.soft ? 1 : 0.35) + k + this.rnd() * 0.15, pitch: 0.85 + this.rnd() * 0.25 });
  }

  pace(want: number, sprint: boolean) {
    if (this.swimming) return want <= 0 ? 0 : sprint ? SWIM_FAST : SWIM * (0.4 + 0.6 * Math.min(1, want / 4.3));
    return wadePace(want, this.depth);
  }

  draw(y: number, dt: number) {
    const off = Math.max(-1, Math.min(0.4, y - this.line));
    const goal = !this.poses ? 0 : this.swimming ? off + this.poses.line : this.shallows.goal(Math.min(this.depth, SWIM_IN));
    if (this.wait > 0 && this.fresh) { this.fresh = false; return (this.sink = goal); }
    if (goal === this.sink) return this.sink;
    this.sink += (goal - this.sink) * (1 - Math.exp(-this.shallows.rate(this.sink, goal, this.depth ? 6 : 10) * dt));
    if (Math.abs(goal - this.sink) < 0.002) this.sink = goal;
    return this.sink;
  }

  pose(speed: number, moving: boolean, f: V3, dt: number): Anim | null {
    const P = this.poses;
    if (!P || !this.under) { this.stroking = false; return null; }
    if (this.swimming) {
      this.stroking = moving ? speed > 0.2 || this.stroking : speed > 0.5;
      if (this.stroking && (this.stroke += dt * (0.6 + speed * 0.35)) > 1.2) {
        this.stroke = 0;
        const [fx, fz] = yawForward(this.body.object.rotation.y);
        this.splash({ x: f.x + fx * 0.5, y: f.y, z: f.z + fz * 0.5 }, speed > 2.5 ? 0.25 : 0.12);
      }
      return this.stroking ? P.swim : P.tread;
    }
    this.stroking = false;
    if (speed < (moving ? 0.15 : 0.4)) return P.stand;
    this.brisk = speed > (this.brisk ? 1.8 : 2.05);
    return this.brisk ? P.brisk : P.wade;
  }
}
