import * as THREE from 'three/webgpu';
import { pacingOf } from '../core/pipelines.ts';
import { sideHolds } from '../core/seamless/ldqtside-hold.ts';
import { cut, type Any, type Lane } from './api.ts';
import { homeHooks } from './inbind-hooks.ts';
import { beforePlay as hold } from './weston-hold.ts';
import { bootStats, beforePlay } from './weston-boot.ts';
import { Extra } from './weston-extra.ts';
import { Known } from './weston-known.ts';
import { Approach } from './weston-pay.ts';



let approach: Approach | null = null, extra: Extra | null = null, stats: Any = null;
const boot = bootStats();

export const lane: Lane = {
  start(ctx) {
    const q = ctx.config.params, off = new Set((q.get('weston') ?? '').split(',')), env: Any = ctx.services.env, G: Any = globalThis;
    if (off.has('off') || ctx.config.capture || !env?.movers || !cut.engine) return;
    const homes = () => homeHooks.side?.estates, inbind = () => (G.__inbind?.failed ? null : G.__inbind);
    const flight = () => (pacingOf(ctx.renderer) as Any)?.flight ?? 0;
    const R = (approach = new Approach(ctx, env, homes, () => inbind()?.q));
    stats = cut.notes.weston = {};
    const K = (R.known = new Known(homes, flight));
    const ahead = homeHooks.ahead;
    if (!ahead) return;
    homeHooks.ahead = () => { const A = ahead(); K.join(A); return A; };
    let more: ((home: Any, all: readonly Any[], x: number, z: number) => void) | undefined;
    if (!off.has('-extra')) {
      const X = (extra = new Extra(ctx, env, () => homeHooks.ahead?.(), () => (G.__doorprep?.usable ? G.__doorprep.binds : null)));
      const eye = (x: number, z: number) => new THREE.Vector3(x, ctx.services.player.position.y + 1.6, z);
      R.near = (Q, all, home, x, z) => X.near(Q, all, home, eye(x, z));
      more = (home, all, x, z) => X.near(inbind().q, all, home, eye(x, z));
    }
    if (off.has('-boot')) return;
    hold.run = async () => {
      hold.run = null;
      await beforePlay({
        ctx, env, pay: R.pay, known: K, inbind, ahead: () => homeHooks.ahead?.(), flight, extra: more,
        trigger: (home) => { const p = ctx.services.player.position; if (homeHooks.side?.shaders) homeHooks.side.shaders.update(1); else K.prepare(home, p.x, p.z, (x, y, z) => new THREE.Vector3(x, y, z)); },
      }, boot);
      Object.assign(stats, boot);
    };
  },
  lateUpdate(dt, c) {
    if (!approach || (!c.services.homes?.busy && sideHolds('homes'))) return;
    approach.tick(dt);
    Object.assign(stats, approach.pay.stats, extra?.stats, boot);
  },
};
