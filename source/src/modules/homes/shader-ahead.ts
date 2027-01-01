import * as THREE from 'three/webgpu';
import { yawForward } from '../../core/geo.ts';
import { aheadOf, type PassName, type Preparation, type Preparer } from '../../core/prepare-ahead.ts';
import type { Ctx } from '../../core/types.ts';
import type { Estate, Storey } from './estate.ts';
import { PASS } from './hifi-reflect.ts';
import { reflections } from './hifi.ts';
import { steadyAttributes } from './homes-entry/steady-attributes.ts';

interface Held { model: THREE.Object3D; job: Preparation; body: Preparation | null; floor: Storey }

export class HomeShaders {
  private ctx: Ctx;
  private ahead: Preparer;
  private held = new Map<Estate, Held>();

  static of(ctx: Ctx) { const a = ctx.config.capture ? null : aheadOf(ctx.renderer); return a ? new HomeShaders(ctx, a) : null; }
  private constructor(ctx: Ctx, ahead: Preparer) { this.ctx = ctx; this.ahead = ahead; steadyAttributes(); }

  coming(home: Estate, seconds: number) {
    const model = home.model;
    let h = this.held.get(home);
    if (h && (h.model !== model || (home.here && home.here.s !== h.floor))) { this.drop(home); h = undefined; }
    if (!model) return;
    if (!h) this.held.set(home, (h = this.start(home, model, seconds)));
    for (const j of [h.job, h.body]) if (j) { j.paused = false; j.seconds = seconds; }
    if (home.dressing) reflections(this.ctx).expect(h.job, h.body);
  }

  pause(home: Estate) {
    const h = this.held.get(home);
    if (h) for (const j of [h.job, h.body]) if (j) j.paused = true;
  }

  gone(home: Estate) { this.drop(home); }

  private drop(home: Estate) {
    const h = this.held.get(home);
    if (!h) return;
    h.job.stop(); h.body?.stop(); this.held.delete(home);
    if (home.dressing) reflections(this.ctx).unexpect(h.job, h.body);
  }

  jobOf(home: Estate) { return this.held.get(home)?.job; }

  private start(home: Estate, model: THREE.Object3D, seconds: number): Held {
    const { ctx } = this, spec = home.spec, p = ctx.services.player?.position;
    const gap = (q: { at: readonly number[] }) => (p ? Math.hypot(q.at[0] - p.x, q.at[1] - p.z) : 0);
    let way = 0;
    home.entrances.forEach((q, i) => { if (gap(q) < gap(home.entrances[way])) way = i; });
    const from = (way && spec.entrances[way]) || spec.inside, at = home.at(from), [fx, fz] = yawForward(at.yaw);
    const inside = home.here && p;
    const eye = inside ? new THREE.Vector3(p.x, p.y + 1.6, p.z) : new THREE.Vector3(at.at[0], at.y + 1.6, at.at[1]);
    const look = !inside && from === spec.inside ? new THREE.Vector3(fx, 0, fz) : undefined;
    const floor = home.here?.s ?? [...spec.floors].reverse().find((f) => from.p[1] > f.y - 0.5) ?? spec.floors[0];
    const floors = new Map<THREE.Object3D, Storey>();
    for (const f of spec.floors) { const n = f.node && model.getObjectByName(f.node); if (n) floors.set(n, f); }
    const elsewhere = (o: THREE.Object3D | null) => { for (; o && o !== model; o = o.parent) { const f = floors.get(o); if (f) return f !== floor; } return false; };
    const dress = home.dressing, R = dress ? reflections(ctx) : null, pass = R?.pass() ?? null, late = dress?.lateCasters;
    const dome = pass ? R!.backdrop : null;
    const own = R?.shared ? null : pass;
    const body = own && dress?.mirrored ? ctx.services.player?.character?.object : null;
    const passes: PassName[] = own ? ['view', 'shadow', own] : ['view', 'shadow'];
    const inner = new Set<THREE.Object3D>();
    if (own) model.getObjectByName('interior')?.traverse((m) => inner.add(m));
    const job = this.ahead.prepare({
      roots: [model, dome], passes, eye, look, seconds,
      hidden: (o) => floors.get(o) === floor,
      casts: (m) => m !== dome && (m.castShadow || !!late?.has(m)),
      skip: (m, q) => (own !== null && q === 'view' && m === dome) || elsewhere(m),
      rank: (m, q) => (m === dome ? -1000 : q === PASS && !inner.has(m) ? 15 : 0),
      rehearse: pass ? R!.rehearsal() : [],
    });
    return { model, job, floor, body: own && body ? this.ahead.prepare({ roots: [body], passes: [own], seconds }) : null };
  }
}
