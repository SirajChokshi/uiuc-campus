import type * as THREE from 'three/webgpu';
import type { Crossing, Doorway as Shared, WalkIn } from '../hillclimb/walkin-api.ts';
import { frameOn } from '../hillclimb/walkin-fit.ts';
import { blendShell, type Blend } from './inwalk-blend-shell.ts';
import type { Doorway } from './inwalk-door.ts';
import type { V3 } from './inwalk-way.ts';

export class Soften {
  readonly blend: Blend;
  private c: Crossing | null = null;
  private d: Doorway | null = null;
  private after = false; private outside = true;
  private frame = { at: { x: 0, y: 0, z: 0 }, nx: 0, nz: 1, width: 1.4 };

  static of(w: WalkIn): Soften | null { const b = blendShell(w); return b && new Soften(b); }
  private constructor(b: Blend) { this.blend = b; }
  get stats() { return this.blend.stats; }
  get fading() { return this.blend.fade.on; }
  warm() { void this.blend.prepare(); }
  rooms(list: readonly THREE.Object3D[]) { this.blend.rooms = list; }

  private place(outside: boolean) {
    this.outside = outside;
    if (this.d!.way.guide) { frameOn(this.d!.way.guide, !outside, this.frame, this.d!.width); return; }
    const d = this.d!, w = d.way, F = this.frame, t = outside ? Math.max(0, d.turn.wall) : Math.min(0, d.turn.wall);
    const e = t > 0 ? w.a : w.b, k = Math.abs(t) / ((t > 0 ? w.out : w.in) || 1);
    F.at.x = w.m.x + (e.x - w.m.x) * k; F.at.y = w.m.y; F.at.z = w.m.z + (e.z - w.m.z) * k;
    F.nx = w.nx; F.nz = w.nz; F.width = Math.max(1.6, d.width + 0.4);
  }
  private depth(p: V3) {
    const F = this.frame, t = (p.x - F.at.x) * F.nx + (p.z - F.at.z) * F.nz, gap = this.d ? Math.abs(this.d.turn.wall) : 0;
    if (this.outside) return t < 0 ? Math.min(0, t + gap) : t;
    return t > 0 ? Math.max(0, t - gap) : t;
  }

  await(g: { x: number; y: number; z: number; nx: number; nz: number }, p: V3) {
    if (this.c) { this.c.depth = this.depth(p); this.blend.update(this.c); return; }
    const F = this.frame;
    F.at.x = g.x - g.nx * 0.5; F.at.y = g.y; F.at.z = g.z - g.nz * 0.5; F.nx = g.nx; F.nz = g.nz; F.width = 1.8;
    this.d = null; this.after = false; this.blend.extra = 0; this.blend.follow(null);
    this.c = { door: F as unknown as Shared, load: null!, inside: false, depth: this.depth(p), eye: 0, open: 1 };
    this.blend.wait(true);
    this.blend.open(this.c);
  }
  get waiting() { return !!this.c && !this.d; }

  open(d: Doorway, inside: boolean, p: V3) {
    const kept = this.waiting && !inside ? this.c : null;
    if (kept) this.blend.wait(false); else this.close();
    this.d = d; this.after = false; this.place(!inside); this.blend.follow(d.way);
    this.blend.extra = d.way.across?.hold ?? Math.min(0.8, Math.abs(d.turn.wall) / 3);
    if (kept) { kept.depth = this.depth(p); this.blend.update(kept); return; }
    this.c = { door: this.frame as unknown as Shared, load: null!, inside, depth: this.depth(p), eye: 0, open: 1 };
    this.blend.open(this.c);
  }
  update(p: V3) {
    const c = this.c;
    if (!c) return;
    c.depth = this.depth(p);
    if (this.after && Math.abs(c.depth) > 1.5) { this.after = false; this.place(!c.inside); c.depth = this.depth(p); }
    this.blend.update(c);
  }
  pass(by: V3) { if (this.c && this.d) this.blend.pass(by); }
  shift(m: THREE.Matrix4) { this.blend.shift(m); }
  crossed(inside: boolean, p: V3) {
    const c = this.c;
    if (!c) return;
    c.inside = inside; this.after = true; this.place(!inside); c.depth = this.depth(p);
    this.blend.crossed(c);
  }
  lift(y: number) { if (this.c) this.blend.lift(y); }
  close() { if (this.c) { this.blend.wait(false); this.blend.close(this.c); } this.c = null; this.d = null; }
}
