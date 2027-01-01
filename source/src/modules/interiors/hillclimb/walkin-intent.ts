
import type { V3 } from '../../../core/physics.ts';
import { inPoly, inRect } from '../geom.ts';
import { along, aside, type Doorway, type Open, type WalkIn } from './walkin-api.ts';

export const REACH = 16;
const INTO = 0.6, SQUARE = 0.8, NEARBY = 8;
const HOLD = 0.12, KEEP = 1.5;
const STAND = 4.5, DWELL = 0.6;
const MARKED = 22;
const GONE = 25;
const STILL = 0.8;

type Frame = Pick<Doorway, 'at' | 'nx' | 'nz' | 'width'> & { out?: V3 };

export function aimed(d: Frame, p: V3, ux: number, uz: number): number {
  const D = d as Doorway;
  if (Math.abs(p.y - d.at.y) > 2) return Infinity;
  const a = along(D, p.x, p.z), s = aside(D, p.x, p.z), r = Math.hypot(a, s);
  if (a < -0.3 || r > REACH) return Infinity;
  const into = -(ux * d.nx + uz * d.nz);
  if (into < (r > NEARBY ? SQUARE : INTO)) return Infinity;
  const mouth = d.out ? Math.max(0, along(D, d.out.x, d.out.z)) : 1, mid = d.out ? aside(D, d.out.x, d.out.z) : 0;
  const run = Math.max(0, a - mouth) / into, hit = s + (uz * d.nx - ux * d.nz) * run;
  const miss = Math.max(0, Math.min(mid, 0) - hit, hit - Math.max(mid, 0));
  return miss <= d.width / 2 + 0.4 + run * 0.08 ? miss + r * 0.2 : Infinity;
}

export function faces(d: Frame, p: V3, lx: number, lz: number): boolean {
  const D = d as Doorway, a = along(D, p.x, p.z), s = aside(D, p.x, p.z), r = Math.hypot(a, s);
  if (a < -0.3 || r > STAND || Math.abs(s) > d.width / 2 + 1.5 || Math.abs(p.y - d.at.y) > 2) return false;
  return -(lx * d.nx + lz * d.nz) > 0.5;
}

interface Core { asked?: { door?: Doorway } | null; wish?: { x: number; z: number; speed: number } }
interface Mover { position: V3; velocity?: V3; wishX?: number; wishZ?: number; wishSpeed?: number }

export function goals(w: WalkIn): { building?: string; at: number[][] } {
  const ctx = w.ctx, A = ctx.services.activities as { objective?: { target?: unknown; buildingId?: string; course?: unknown[] } } | undefined;
  const o = A?.objective, at: number[][] = [];
  for (const q of [o && !o.course?.length ? o.target : null, (ctx.state as { waypoint?: unknown } | undefined)?.waypoint]) if (Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])) at.push(q);
  return { building: o?.buildingId, at };
}

export function marked(g: ReturnType<typeof goals>, h: Open): boolean {
  if (g.building && g.building === h.spec.b.id) return true;
  for (const [x, z] of g.at) {
    if (h.spec.exits.some((e) => Math.hypot(e.at.at[0] - x, e.at.at[1] - z) < 4)) return true;
    for (const l of h.spec.levels) if (inRect(l.box, x, z) && l.rooms.some((q) => inRect(q.box, x, z) && inPoly(q.room.polygon, x, z))) return true;
  }
  return false;
}

export class Intent {
  private w: WalkIn;
  private goal: Doorway | null = null; private idle = 0;
  private next: Open | null = null; private held = 0; private still = 0;
  private left: Open | null = null; private at = NaN;

  constructor(w: WalkIn) { this.w = w; }

  get door() { return this.goal; }
  wants(h: Open) { return this.goal?.hero === h; }
  clear() { this.left = null; this.drop(); }
  private drop() { this.goal = null; this.next = null; this.held = this.idle = this.still = 0; }
  take(d: Doorway) { this.goal = d; this.idle = 0; this.next = null; this.held = 0; }
  private far: { h: Open; m: number } | null = null;
  expect(d: Doorway, m: number) {
    if (d.hero === this.left || (this.goal && this.goal.hero !== d.hero)) return;
    this.far = { h: d.hero, m };
    this.take(this.goal ?? d);
  }

  follow(dt: number) {
    const w = this.w, C = w as unknown as Core, pl = w.ctx.services.player as unknown as Mover | undefined;
    if (!pl?.position) return;
    if (dt > 0 && w.ctx.time === this.at) return;
    this.at = w.ctx.time;
    if (w.owner.inside || w.owner.hero) { this.drop(); this.left = w.owner.hero ?? null; return; }
    if (C.asked?.door) { this.take(C.asked.door); return; }
    const p = pl.position;
    if (this.left?.spec.exits.every((x) => Math.hypot(x.at.at[0] - p.x, x.at.at[1] - p.z) > GONE)) this.left = null;
    let ux = C.wish?.x ?? pl.wishX ?? 0, uz = C.wish?.z ?? pl.wishZ ?? 0, speed = C.wish?.speed ?? pl.wishSpeed ?? 0;
    if (speed < STILL && !C.wish) { const vx = pl.velocity?.x ?? 0, vz = pl.velocity?.z ?? 0, v = Math.hypot(vx, vz); if (v > 1.5) { ux = vx / v; uz = vz / v; speed = v; } }
    const moving = speed >= STILL;
    this.still = moving ? 0 : this.still + dt;
    let best: Doorway | null = null, low = Infinity;
    const e = w.ctx.camera?.matrixWorld?.elements, n = e ? Math.hypot(e[8], e[10]) || 1 : 1;
    let G: ReturnType<typeof goals> | null = null;
    for (const d of w.near()) {
      const r = Math.hypot(d.at.x - p.x, d.at.z - p.z);
      if (r > MARKED) continue;
      const parted = d.hero === this.left;
      let k = moving ? aimed(d, p, ux, uz) : !parted && this.still >= DWELL && e && faces(d, p, -e[8] / n, -e[10] / n) ? r : Infinity;
      if (k === Infinity && !parted && marked((G ??= goals(w)), d.hero)) k = 20 + r;
      if (k < low) { low = k; best = d; }
    }
    if (best && best.hero === this.goal?.hero) { this.goal = best; this.idle = 0; return; }
    if (best) {
      if (best.hero !== this.next) { this.next = best.hero; this.held = 0; }
      if ((this.held += dt) >= HOLD || !moving || low < 1) { this.take(best); return; }
    } else { this.next = null; this.held = 0; }
    const g = this.goal;
    if (g && ((this.idle += moving ? dt : dt * 0.5) > KEEP || Math.hypot(g.at.x - p.x, g.at.z - p.z) > Math.max(MARKED, this.far?.h === g.hero ? this.far.m : 0) + 4)) this.goal = null;
  }
}

const shared = new WeakMap<object, Intent>();

export function intentOf(w: WalkIn): Intent | null {
  if (!('heading' in w)) return null;
  let i = shared.get(w);
  if (!i) shared.set(w, (i = new Intent(w)));
  return i;
}
