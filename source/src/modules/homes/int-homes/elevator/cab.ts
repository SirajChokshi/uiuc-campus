
import type * as THREE from 'three/webgpu';
import { yawForward } from '../../../../core/geo.ts';
import { refreshQueries, type V3 } from '../../../../core/physics.ts';
import { holdLock } from '../../../../core/seamless/lock.ts';
import type { HeroSpec } from '../../../interiors/hero-spec.ts';
import { elevatorsOf, fitElevators, startElevators, type Elevators, type Stop } from '../../../interiors/int-interiors/elevator-ride.ts';
import type { Estate } from '../../estate.ts';
import { unrest } from '../play/rest.ts';
import { Indicators } from './indicator.ts';
import type { RideHost } from './ride.ts';
import type { HomeStop } from './stops.ts';

export class Cabs {
  private h: RideHost; private e: Estate; private stops: HomeStop[];
  private spec: HeroSpec; private list: Stop[];
  private model: THREE.Object3D | null = null;
  private cols: unknown = null;
  private fitted: { dispose(): void }[] = [];
  private stop: (() => void) | null = null;
  private signs: Indicators | null = null;
  private at: number;
  private tried = false;
  private elevators: unknown[];

  constructor(h: RideHost, e: Estate, stops: HomeStop[]) {
    this.h = h; this.e = e; this.stops = stops; this.at = stops[0].level;
    const { spec } = e, o = spec.origin;
    this.list = stops.map((q) => {
      const w = e.W([q.at[0], q.y, q.at[1]]), yaw = q.yaw + spec.yaw, [ox, oz] = yawForward(yaw), cab = q.cab!;
      return { shaft: q.shaft, level: q.level, x: w.x, y: w.y, z: w.z, yaw, ox, oz, rx: -oz, rz: ox, width: q.width, height: cab.height, cabWidth: cab.width, cabDepth: cab.depth, panels: cab.panels };
    });
    this.elevators = this.list.map((q, i) => ({ shaft: q.shaft, level: q.level, at: [q.x - o[0], q.z - o[2]], y: stops[i].y, yaw: q.yaw, width: q.width, height: q.height, cabWidth: q.cabWidth, cabDepth: q.cabDepth, panels: q.panels }));
    this.spec = {
      id: e.entry.id, b: e.b, origin: o, hops: [], partial: false,
      levels: spec.floors.map((f) => ({ level: f.level, y: o[1] + f.y, h: f.h, name: f.name, node: f.node, floor: { level: f.level, name: f.name }, rooms: [] })),
    } as unknown as HeroSpec;
  }

  get live() { return !!this.stop; }
  get engine(): Elevators | null { return elevatorsOf(this.spec); }

  update(dt: number, p: V3) {
    const e = this.e, model = e.model, cols = e.active ? e.colliders : null;
    if (!model || !cols || model.parent !== e.group) { if (this.stop || this.tried) this.free(); return; }
    if (model !== this.model || cols[0] !== this.cols) {
      if (!e.showing && !e.here) return;
      this.start(model, cols);
    }
    const E = this.engine;
    if (!E) return;
    E.update(dt, p);
    const r = E.passing(this.stops[0].shaft);
    if (r) this.at = r.at;
    else {
      const here = e.here?.s.level, cab = E.cabs.find((c) => c.s.level === here);
      if (cab && (cab.want || cab.open > 0)) this.at = cab.s.level;
    }
    this.signs?.show(this.at, r ? r.to : this.at);
  }

  private start(model: THREE.Object3D, cols: Estate['colliders']) {
    this.free();
    this.model = model; this.cols = cols[0]; this.tried = true;
    const { h, e, spec } = this, { ctx } = h, pl = ctx.services.player;
    try {
      fitElevators({ id: spec.id, extra: { interior: { elevators: this.elevators } } }, spec, model, { v: new Float32Array(), i: new Uint32Array() }, [], this.fitted);
      refreshQueries(ctx.physics);
      this.stop = startElevators({
        ctx, spec, colliders: cols, solid: true, tag: 'home',
        on: () => !!e.here && h.idle(),
        move: (q) => e.put({ p: e.L({ x: q.at[0], y: q.y, z: q.at[1] }), yaw: q.yaw - e.spec.yaw }),
        arrived: () => h.arrived(),
        fade: (q) => void h.fade(async () => { await e.put({ p: e.L({ x: q.to.at[0], y: q.to.y, z: q.to.at[1] }), yaw: q.to.yaw - e.spec.yaw }); h.arrived(); }, 0.5),
        ahead: async () => { if (!(await e.prepare())) throw new Error(`${e.entry.id} failed to load`); return () => {}; },
        menu: (t, items) => h.menu(t, items),
        item: (l) => { const why = unrest(ctx); return why ? { detail: why, disabled: true } : l === e.storey.level ? { detail: 'My room' } : {}; },
        hold: () => {
          const free = holdLock(ctx, 'home');
          h.hold(true);
          return () => { free(); h.hold(false); };
        },
      }, new Set());
      if (this.engine?.cabs.length !== this.stops.length) { this.free(); this.model = model; this.cols = cols[0]; this.tried = true; return; }
      this.signs = new Indicators(model, this.stops.map((q) => q.level));
      this.at = e.here?.s.level ?? this.at;
      this.engine!.update(0, pl.position);
    } catch (err) {
      console.warn('[homes]', err);
      this.free(); this.model = model; this.cols = cols[0]; this.tried = true;
    }
  }

  free() {
    this.stop?.(); this.stop = null;
    for (const f of this.fitted) f.dispose();
    this.signs?.free();
    this.fitted = []; this.model = null; this.cols = null; this.signs = null; this.tried = false;
  }
}
