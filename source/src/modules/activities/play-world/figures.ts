import type { Object3D } from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim, Character } from '../../characters/api.ts';
import { wanderOff, type Ground } from '../../pedestrians/people-pop/onward.ts';
import { forget } from '../play-real/jobs/enrol.ts';
import type { After, Keep } from './api.ts';

export interface Drawn {
  ch: Character; p: XZ; yaw: number; anim: Anim; goal?: () => XZ; arrive?: () => void; each?: (dt: number) => void;
  carried: boolean; lift: number; readonly moving: boolean;
  tick(dt: number): void; place(): void; play(a: Anim, or?: Anim): void; walk(goal: () => XZ, speed: number, arrive?: () => void, then?: Anim): void;
  after(t: number, fn: () => void): void; callOff(): boolean; watch(v: null): void;
}
export interface FigureOpts<F extends Drawn = Drawn> {
  after?: After;
  wait?: number;
  home?: XZ;
  reuse?(f: F): void;
}

export class Held {
  f: Drawn; root: Object3D; gone = false; n: number; anim: Anim;
  constructor(f: Drawn, root: Object3D) { this.f = f; this.root = root; this.n = count++; this.anim = f.anim; }
  get object() { return this.f.ch.object; }
}

interface Keeper { figs: Set<Drawn> }
const roots = new Map<Object3D, number>();
let count = 0;

const keeperOf = (f: Drawn) => (f as unknown as { stage?: Keeper }).stage;

function take(f: Drawn): Held {
  const root = f.ch.object.parent!;
  keeperOf(f)?.figs.delete(f);
  roots.set(root, (roots.get(root) ?? 0) + 1);
  return new Held(f, root);
}

function free(h: Held) {
  if (h.gone) return;
  h.gone = true;
  const ch = h.f.ch;
  forget(ch); ch.object.removeFromParent(); ch.dispose();
  const n = (roots.get(h.root) ?? 1) - 1;
  if (n > 0) roots.set(h.root, n); else { roots.delete(h.root); if (!h.root.children.length) h.root.removeFromParent(); }
}

export const keepableFigure = (f: Drawn | null | undefined): f is Drawn => !!f && !f.carried && !!f.ch?.object?.parent;

export function figureKeep<F extends Drawn>(ctx: Ctx, ground: Ground | undefined, make: () => F | null, o: FigureOpts<F>, seen: (p: XZ, r?: number) => boolean): Keep<Held | null> {
  const after = o.after ?? 'leave';
  const settle = (q: Drawn) => { q.callOff(); q.each = undefined; q.watch(null); if (q.goal) { q.goal = undefined; q.play('idle'); } };
  return {
    after, size: 1, blocks: false, at: (h) => h!.f.p,
    build: () => { const q = make(); return keepableFigure(q) ? take(q) : null; },
    alive: (h) => !!h && !h.gone && !!h.f.ch.object.parent,
    drop: (h) => { if (h) free(h); },
    rest: (h) => {
      const q = h!.f;
      settle(q);
      if (after === 'stay' || !ground) { if (!/sit/.test(q.anim)) q.play('idle'); return; }
      const me = ctx.services.player.position;
      q.after(o.wait ?? 1 + (h!.n % 5) * 0.5, () => { q.lift = 0; q.place(); wanderOff(q, ground, me, 1.3 + (h!.n % 4) * 0.1, undefined, h!.n); });
    },
    idle: (h, dt) => {
      if (!h!.root.parent && !h!.gone) ctx.scene?.add(h!.root);
      const q = h!.f, me = ctx.services.player.position;
      if (q.moving || Math.hypot(q.p[0] - me.x, q.p[1] - me.z) < 120) q.tick(dt);
    },
    reuse: (h) => {
      const q = h!.f, to = o.home;
      settle(q);
      if (to && Math.hypot(to[0] - q.p[0], to[1] - q.p[1]) > 1.5) {
        if (!seen(q.p, 1) && !seen(to, 1)) { q.p = [to[0], to[1]]; q.place(); }
        else if (Math.hypot(to[0] - q.p[0], to[1] - q.p[1]) < 40 && ground?.clearLine(q.p, to) !== false) q.walk(() => to, 2.2, undefined, h!.anim);
        else return false;
      }
      o.reuse?.(q as F);
    },
  };
}
