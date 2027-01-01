import * as THREE from 'three/webgpu';
import type { Flight as Passing, Goods } from '../play-world/gigs/goods.ts';

export const ON = 0.3, OFF = 0.3, OUT = 0.12, IN = 0.22;
const FLIGHT = 0.5, LIFE = 0.75;
const WAIT = 1.8;
const TINY = 0.02;

const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

interface Flight { m: THREE.Object3D; t: number }

export const inHand = (t: number) => ease(t / OUT) * ease((LIFE - t) / IN);

export class CourierEase {
  private pack?: THREE.Object3D;
  private k = 1; private wait = 0;
  private full = 1; private hid = false;
  private worn?: { on: THREE.Object3D; above: THREE.Object3D | null };
  private going: { m: THREE.Object3D; full: number; k: number }[] = [];
  goods?: Goods;
  private flight?: Passing;

  strap(pack: THREE.Object3D | undefined, coming: boolean) {
    if (!pack || pack === this.pack) return;
    this.pack = pack; this.k = 0; this.wait = coming ? WAIT : 0; this.hid = false; this.worn = undefined;
  }
  arrived(flying: boolean) { if (this.wait > 0) this.wait = flying ? FLIGHT * 0.8 : 0; }

  fly(f: Flight | undefined) { if (this.goods) { this.flight = f as Passing | undefined; return; } f?.m.scale.setScalar(Math.max(TINY, inHand(f.t))); }

  before() {
    const m = this.pack;
    if (!m) return;
    if (this.hid) { m.visible = true; this.hid = false; }
    if (this.k < 1) m.scale.setScalar(this.full);
  }

  after(dt: number, pack: THREE.Object3D | undefined) {
    this.goods?.update(dt, this.flight, pack);
    if (this.going.length) this.going = this.going.filter((g) => {
      g.k -= dt / OFF;
      if (g.k <= 0 || !g.m.parent) { g.m.removeFromParent(); return false; }
      g.m.scale.setScalar(g.full * Math.max(TINY, ease(g.k)));
      return true;
    });
    if (!pack || pack !== this.pack) return;
    if (this.wait > 0) this.wait -= dt; else if (this.k < 1) this.k = Math.min(1, this.k + dt / ON);
    if (pack.parent && pack.visible) this.worn = { on: pack.parent, above: pack.parent.parent }; else this.worn = undefined;
    if (this.k >= 1) return;
    this.full = pack.scale.x;
    if (this.k <= 0) { if (pack.visible) { pack.visible = false; this.hid = true; } return; }
    pack.scale.setScalar(this.full * Math.max(TINY, ease(this.k)));
  }

  takeOff() {
    const m = this.pack, w = this.worn;
    this.pack = undefined; this.worn = undefined;
    if (m && this.hid) { m.visible = true; this.hid = false; }
    if (!m || !w || m.parent || this.k <= 0) return;
    const full = this.k < 1 ? this.full : m.scale.x;
    if (w.on.parent || !w.above) w.on.add(m);
    else {
      m.position.applyQuaternion(w.on.quaternion).add(w.on.position);
      m.quaternion.premultiply(w.on.quaternion);
      w.above.add(m);
    }
    this.going.push({ m, full, k: this.k });
  }
}
