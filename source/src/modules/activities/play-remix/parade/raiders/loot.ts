import type { XZ } from '../../../../../core/data.ts';
import { ease, mix } from '../../../packs/jobs/rules.ts';
import type { Float, Host, Pickup, Rail } from '../api.ts';

export class Loot {
  h: Host; f: Float; p: Pickup; on: Rail | null = null;
  private t = 0; private from = { x: 0, y: 0, z: 0 };

  private constructor(h: Host, f: Float, p: Pickup) { this.h = h; this.f = f; this.p = p; }
  static grab(h: Host, f: Float, on: Rail): Loot | null {
    const p = h.knock(f, on.at);
    if (!p) return null;
    const l = new Loot(h, f, p);
    l.on = on; p.carried = true; l.from = { ...h.sh.s.ground(f.at, 3.2) };
    l.tick(0);
    return l;
  }
  get taken() { return this.p.taken; }
  get at() { return this.p.at; }

  pass(on: Rail) {
    if (!this.on || this.p.taken) return;
    this.from = this.roof(); this.on = on; this.t = 0;
  }
  private roof() { const v = this.on!.v; return { x: v.position.x, y: v.position.y + v.size.y - 0.05, z: v.position.z }; }

  tick(dt: number) {
    if (!this.on || this.p.taken) return;
    if (this.f.out) { this.forfeit(); return; }
    this.t += dt;
    const b = this.roof(), k = ease(this.t / 0.8), o = this.p.o;
    this.p.at = [b.x, b.z];
    o.position.set(mix(this.from.x, b.x, k), mix(this.from.y, b.y, k) + Math.sin(k * Math.PI) * 2.5, mix(this.from.z, b.z, k));
    o.rotation.y = this.on.v.yaw;
  }

  drop(to: XZ) {
    if (!this.on || this.p.taken) return;
    const a = this.roof(), g = this.h.sh.s.ground(to), o = this.p.o;
    this.on = null; this.p.drop(to);
    this.h.sh.stage.animate(0.7, (k) => {
      if (this.p.taken) return;
      o.position.set(mix(a.x, to[0], k), mix(a.y, g.y, k) + Math.sin(k * Math.PI) * 2.5, mix(a.z, to[1], k));
    });
  }

  forfeit() {
    if (this.p.taken) return;
    const on = this.on, body = this.p.o.children[0];
    this.on = null;
    this.p.forfeit();
    if (!body || !on) return;
    body.position.set(0, on.v.size.y - 0.05, 0); body.rotation.set(0, 0, 0);
    on.v.object.add(body);
  }
}
