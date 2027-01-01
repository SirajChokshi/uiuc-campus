import { Group, Vector3, type Object3D } from 'three/webgpu';
import type { Ctx } from '../../../../core/types.ts';
import type { Lendable, MeleePunch, RunDown } from '../../../player/api.ts';
import { may, spares } from '../../peaceful-people/rules.ts';

const NAME = 'sir-acorn';
const PLINTH = 0.8;
const ROCK = 0.9, FALL = 0.45, LIE = 1.4, RISE = 0.6;

export class Mascot {
  readonly o: Object3D;
  private ctx: Ctx; private root: Object3D;
  private pivot = new Group();
  private home: Vector3;
  private at = { x: 0, y: 0, z: 0 };
  private off: () => void;
  private t = -1; private down = false; private power = 0;
  private dx = 0; private dz = 1;
  private axis = new Vector3(1, 0, 0);

  constructor(ctx: Ctx, o: Object3D) {
    this.ctx = ctx; this.o = o; this.root = o.parent!; this.home = o.position.clone();
    this.at.x = this.home.x; this.at.y = this.home.y - PLINTH; this.at.z = this.home.z;
    const who: Lendable = {
      position: this.at,
      open: () => may('mascot') && this.stands() && !(this.down && this.t >= 0),
      lend: () => null,
      react: (p: MeleePunch) => { if (spares('mascot')) return 'miss'; const hard = p.heavy || p.combo >= 3; this.hit(p.dirX, p.dirZ, hard, 1); return 'stagger'; },
      runOver: (h: RunDown) => { if (spares('mascot')) return true; this.hit(h.dirX, h.dirZ, true, 1); return true; },
    };
    this.off = (may('mascot') && ctx.services.player?.melee?.offer?.(who, { crime: false })) || (() => {});
  }

  private stands() {
    const o = this.o, p = o.position;
    return o.parent === this.root && !!this.root.parent && o.visible && o.scale.x === 1 && Math.abs(p.x - this.home.x) + Math.abs(p.z - this.home.z) < 0.01;
  }

  hit(dx: number, dz: number, down: boolean, power = 1) {
    if (spares('mascot')) return;
    if (this.pivot.parent !== this.o) {
      for (const c of [...this.o.children]) this.pivot.add(c);
      this.o.add(this.pivot);
    }
    const a = this.o.rotation.y, c = Math.cos(a), s = Math.sin(a);
    this.dx = dx * c - dz * s; this.dz = dx * s + dz * c;
    this.axis.set(this.dz, 0, -this.dx).normalize();
    this.t = 0; this.down = down; this.power = power;
    this.ctx.services.audio?.play?.('impact_wood', { volume: down ? 0.8 : 0.5, at: { x: this.home.x, y: this.home.y + 0.5, z: this.home.z }, pitch: 1.2 });
  }

  private rest() { this.t = -1; this.down = false; this.pivot.position.set(0, 0, 0); this.pivot.quaternion.identity(); }

  tick(dt: number) {
    if (!this.stands()) { this.rest(); this.off(); return false; }
    if (this.t < 0) return true;
    const t = (this.t += dt), q = this.pivot;
    if (!this.down) {
      if (t >= ROCK) { this.rest(); return true; }
      const k = (1 - t / ROCK) * this.power;
      q.quaternion.setFromAxisAngle(this.axis, Math.sin(t * 16) * 0.4 * k);
      q.position.y = Math.abs(Math.sin(t * 10)) * 0.12 * k;
      return true;
    }
    if (t >= FALL + LIE + RISE) { this.rest(); return true; }
    const u = t < FALL ? t / FALL : t < FALL + LIE ? 1 : 1 - (t - FALL - LIE) / RISE;
    const out = 1.1 * u, drop = t < FALL ? u * u : u;
    const hop = t < FALL + LIE ? 0.25 : 0.7;
    q.position.set(this.dx * out, -PLINTH * drop + 0.38 * u + Math.sin(u * Math.PI) * hop, this.dz * out);
    q.quaternion.setFromAxisAngle(this.axis, 1.45 * u);
    return true;
  }
}

export function watchMascot(ctx: Ctx, root: Object3D) {
  let m: Mascot | null = null, look = 0, seen = false;
  return (dt: number) => {
    if (m) { if (!m.tick(dt)) m = null; return !!root.parent; }
    if (seen || !root.parent) return false;
    if ((look -= dt) > 0) return true;
    look = 0.5;
    const o = root.children.find((c) => c.name === NAME);
    if (o) { seen = true; if (o.scale.x === 1) m = new Mascot(ctx, o); }
    return true;
  };
}
