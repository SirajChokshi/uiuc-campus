import type { V3 } from '../../../../core/physics.ts';
import type { CastGrip } from '../../../pedestrians/api.ts';
import type { Person } from '../api.ts';
import type { Room } from './room.ts';

const OUT = 3.2, IN = 1.5;
const gap = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.z - b.z);

function toward(p: V3, to: V3, len: number) {
  const l = gap(p, to), k = l < 1e-4 ? 1 : Math.min(1, len / l);
  p.x += (to.x - p.x) * k; p.y += (to.y - p.y) * k; p.z += (to.z - p.z) * k;
  return k >= 1;
}

export class Way {
  private g: CastGrip; private R: Room; private by: V3; private who: Person;
  private phase: () => string;
  private shown: V3 | null = null;
  private entering = false;
  private yaw: number | null = null;

  constructor(who: Person, g: CastGrip, R: Room, by: V3, phase: () => string) {
    this.who = who; this.g = g; this.R = R; this.by = by; this.phase = phase;
    const move = g.move.bind(g), open = g.open.bind(g);
    g.move = (vx, vz, dt) => this.move(move, vx, vz, dt);
    g.open = (x, z) => (this.isHome(x, z) ? this.entering || gap(this.p, by) < 0.3 || R.walk(this.p, by.x, by.z) : open(x, z) && R.walk(this.p, x, z));
    this.out();
  }
  get live() { return this.g.live; }
  private get p() { return this.g.ped.position; }
  private isHome(x: number, z: number) { const h = this.g.home; return Math.abs(x - h.x) < 1e-3 && Math.abs(z - h.z) < 1e-3; }

  private out() {
    const p = this.p;
    this.shown = { x: p.x, y: p.y, z: p.z };
    this.entering = false;
    p.x = this.by.x; p.y = this.by.y; p.z = this.by.z;
  }
  again() {
    this.yaw = null;
    if (this.entering || (gap(this.p, this.g.home) < gap(this.by, this.g.home) && this.R.filled(this.p.x, this.g.home.y, this.p.z))) this.out();
  }
  draw(dt: number) {
    if (!this.shown || !this.g.live) return;
    if (toward(this.shown, this.p, OUT * dt)) { this.shown = null; return; }
    this.who.place(this.shown, this.g.yaw);
  }

  private move(move: CastGrip['move'], vx: number, vz: number, dt: number) {
    if (!this.g.live || dt <= 0) return;
    const p = this.p, h = this.g.home, sp = Math.hypot(vx, vz), ph = this.phase();
    if (ph !== 'home') this.yaw = null;
    if (sp < 1e-3) { move(vx, vz, dt); return; }
    if (ph === 'home') {
      if (this.entering || gap(p, this.by) < 0.3) {
        this.entering = true;
        this.face(h, dt);
        toward(p, h, IN * dt);
        return;
      }
      if (this.R.walk(p, this.by.x, this.by.z)) {
        const l = gap(p, this.by), k = Math.min(sp, l / dt);
        this.face(this.by, dt);
        move(((this.by.x - p.x) / l) * k, ((this.by.z - p.z) / l) * k, dt);
        return;
      }
      this.yaw = null;
    }
    const dx = vx / sp, dz = vz / sp, len = sp * dt + 0.28;
    if (!this.stops(dx, dz, len)) { move(vx, vz, dt); return; }
    for (const t of [0.8, -0.8, 1.3, -1.3]) {
      const c = Math.cos(t), s = Math.sin(t), ox = dx * c - dz * s, oz = dx * s + dz * c;
      if (this.stops(ox, oz, len)) continue;
      const k = Math.max(0.5, c) * sp;
      move(ox * k, oz * k, dt);
      return;
    }
    move(0, 0, dt);
  }
  private stops(dx: number, dz: number, len: number) {
    const p = this.p;
    return this.R.blocked(p, dx, dz, len, 0.45) || this.R.blocked(p, dx, dz, len, 0.75) || this.R.blocked(p, dx, dz, len, 1.2);
  }
  private face(to: V3, dt: number) {
    const p = this.p, now = this.yaw ?? this.g.yaw;
    const want = gap(p, to) < 0.15 ? now : Math.atan2(-(to.x - p.x), -(to.z - p.z));
    const t = Math.atan2(Math.sin(want - now), Math.cos(want - now)), m = 9 * dt;
    this.g.yaw = this.yaw = now + Math.max(-m, Math.min(m, t));
  }
}
