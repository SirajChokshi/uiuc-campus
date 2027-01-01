import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Path } from '../graph.ts';
import { CourseLine } from './course.ts';
import { courseOf, SELF_CLEARED, type GateSpot, type Laid } from './layout.ts';
import { BODY, fitFrame, frameClear, lane, leastGate, Scenery, span, type Chassis, type Frame } from './scenery.ts';

export interface ClearView {
  gate(x: number, z: number, yaw: number, width: number, kind: string): Frame | null;
  bend(pts: XZ[], from: number): XZ[];
  rest(): void;
}

const bodyFor = (width: number) => (width > 7.5 ? BODY.car : BODY.bike);

interface Plan { steps: (GateSpot & { type: string })[]; course?: Path }
interface Loose { x: number; z: number; f: Frame | null; due: number; stage: number }
interface Bend { x: number; z: number; nx: number; nz: number; o: number; again: boolean }

export class Clearance implements ClearView {
  private ctx: Ctx;
  private current: () => Plan | undefined;
  private sc?: Scenery;
  private plan?: Plan;
  private off = false;
  private armed = false;
  line?: CourseLine;
  private along = 0;
  private tickAt = -1;
  private ch: Chassis = BODY.bike;
  private loose: Loose[] = [];
  private bends: Bend[] = [];
  private me: XZ = [0, 0];
  private asked: Frame = { x: 0, z: 0, yaw: 0, width: 0 };

  constructor(ctx: Ctx, current: () => Plan | undefined) { this.ctx = ctx; this.current = current; }

  rest() {
    this.sync();
    if (!this.line && !this.loose.some((o) => !o.f)) this.armed = false;
  }

  private drop() {
    this.line?.reset();
    this.line = this.plan = undefined;
    this.off = this.armed = false; this.tickAt = -1;
    this.loose = []; this.bends = [];
  }

  private sync() {
    const plan = this.current();
    if (plan !== this.plan) { this.drop(); this.plan = plan; }
    this.off ||= !!plan && SELF_CLEARED.has(plan.steps);
    return !!plan && !this.off;
  }

  private scenery() {
    const c = this.ctx;
    if (!c.physics?.world || !c.data || !c.geo) return undefined;
    const sc = (this.sc ??= new Scenery(c, false)), p = c.services.player?.position ?? c.camera.position;
    sc.level = p.y; this.me[0] = p.x; this.me[1] = p.z;
    return sc;
  }

  private adopt(sc: Scenery, x: number, z: number, width: number) {
    const plan = this.plan!;
    let laid: Laid | undefined;
    if (plan.course && plan.steps.some((s) => s.type === 'gate')) laid = { path: plan.course, gates: plan.steps.filter((s) => s.type === 'gate'), car: width > 7.5 };
    else laid = courseOf(x, z);
    if (!laid || laid.path.length < 4) return;
    this.ch = laid.car ? BODY.car : BODY.bike;
    this.line = new CourseLine(this.ctx, sc, laid.path, laid.gates, this.ch);
    const g = laid.gates.find((q) => q.at[0] === x && q.at[1] === z) ?? laid.gates[0];
    this.along = laid.path.project(this.me, 0, (g.s ?? 0) + 40).s;
  }

  private advance() {
    const l = this.line, now = this.ctx.time;
    if (!l || now === this.tickAt) return;
    this.tickAt = now;
    const q = l.path.project(this.me, this.along - 40, this.along + 120);
    if (q.d < 40) this.along = q.s;
    l.tick(this.along);
  }

  gate(x: number, z: number, yaw: number, width: number, kind: string): Frame | null {
    const asked = this.asked;
    asked.x = x; asked.z = z; asked.yaw = yaw; asked.width = width;
    if (!this.sync()) return asked;
    if (!Number.isFinite(x + z + yaw + width)) return asked;
    const sc = this.scenery();
    if (!sc) { this.off = true; return asked; }
    if (!this.armed) { this.armed = true; this.ch = bodyFor(width); }
    if (!this.line && !this.find(x, z)) this.adopt(sc, x, z, width);
    this.advance();
    if (this.line) for (const p of this.line.placed) {
      const g = p.g;
      if ((g.at[0] === x && g.at[1] === z) || (p.stock[0] === x && p.stock[1] === z)) {
        if (!p.shown) return null;
        asked.x = g.at[0]; asked.z = g.at[1]; asked.yaw = g.yaw!; asked.width = g.width!;
        return asked;
      }
    }
    return this.fitHere(sc, x, z, yaw, width, kind === 'finish');
  }

  private find(x: number, z: number) { for (const l of this.loose) if (l.x === x && l.z === z) return l; }

  private fitHere(sc: Scenery, x: number, z: number, yaw: number, width: number, finish: boolean): Frame | null {
    const d = Math.hypot(x - this.me[0], z - this.me[1]), now = this.ctx.time, ch = bodyFor(width);
    if (d > 300) return this.asked;
    let o = this.find(x, z);
    const stage = d < (ch.bike ? 30 : 45) ? 3 : d < 100 ? 2 : 1;
    if (o) {
      if (stage <= o.stage && (!o.f || now < o.due || d < 12)) return o.f;
      o.due = now + (stage < 2 ? 1.5 : 0.5);
      if (stage <= o.stage && o.f && frameClear(sc, o.f, ch.halfL * 0.6)) return o.f;
      if (o.f && frameClear(sc, o.f, ch.halfL)) { o.stage = stage; return o.f; }
    } else {
      if (this.loose.length > 32) this.loose.shift();
      this.loose.push((o = { x, z, f: null, due: now + 0.5, stage: 0 }));
    }
    o.stage = stage;
    const here = { x, z, yaw, width };
    if (frameClear(sc, here, ch.halfL)) return (o.f = here);
    o.f = null;
    const least = Math.min(width, leastGate(ch)), step = ch.bike ? 2 : 3;
    for (const depth of [1, 0.6]) {
      const c = depth < 1 ? { ...ch, halfL: ch.halfL * depth } : ch;
      for (const k of finish ? [0, -1, -2] : [0, -1, -2, 1]) for (const side of [0, 2, -2]) {
        const m = k * step, w = side * ch.halfW, bx = x - Math.sin(yaw) * m + Math.cos(yaw) * w, bz = z - Math.cos(yaw) * m - Math.sin(yaw) * w;
        if (sc.blocked(bx, bz, yaw, ch.halfW, c.halfL)) continue;
        if ((o.f = fitFrame(sc, bx, bz, yaw, width, least, c))) return o.f;
      }
    }
    return null;
  }

  bend(pts: XZ[], from: number): XZ[] {
    if (!this.armed || !this.sync()) return pts;
    const sc = this.scenery();
    if (!sc) return pts;
    this.advance();
    if (this.line) return this.line.bend(pts, from);
    return this.swerve(sc, pts);
  }

  private swerve(sc: Scenery, pts: XZ[]): XZ[] {
    const ch = this.ch, n = pts.length, t0 = performance.now(), reach = ch.bike ? 3 : 4, inc = ch.bike ? 0.4 : 0.8;
    const want = ch.bike ? span(ch) : lane(ch) + 0.3;
    if (n < 3) return pts;
    const rows: (Bend | undefined)[] = [];
    let any = false, lead = 0;
    for (let i = 0; i < n; i++) {
      const [x, z] = pts[i];
      let b: Bend | undefined;
      for (const q of this.bends) if (q.x === x && q.z === z) { b = q; break; }
      const near = i * 2 < 20;
      if ((!b || (near && !b.again)) && performance.now() - t0 < 0.8) {
        const a = pts[Math.max(0, i - 1)], c = pts[Math.min(n - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
        const dx = (c[0] - a[0]) / l, dz = (c[1] - a[1]) / l, yaw = Math.atan2(-dx, -dz), y = sc.ground(x, z);
        const free = (o: number, w: number) => !sc.blocked(x - dz * o, z + dx * o, yaw, w, 1.3, y);
        let o = 0;
        const first = lead < 0 ? -1 : 1;
        search: for (const w of [want, lane(ch)]) for (let k = 0; k <= reach; k += inc) for (const side of k ? [first, -first] : [1]) {
          if (free(k * side, w)) { o = k * side; break search; }
        }
        if (!b) { if (this.bends.length > 80) this.bends.shift(); this.bends.push((b = { x, z, nx: -dz, nz: dx, o, again: near })); }
        else { b.o = o; b.again = true; }
      }
      rows.push(b);
      if (b?.o) { any = true; lead = b.o; }
    }
    if (!any) return pts;
    const ease = ch.bike ? 5 : 8;
    return pts.map((p, i): XZ => {
      const b = rows[i];
      if (!b) return p;
      let v = b.o;
      if (!v) {
        for (let k = 1; k < ease; k++) for (const j of [i - k, i + k]) {
          const u = 1 - k / ease, e = (rows[j]?.o ?? 0) * u * u * (3 - 2 * u);
          if (Math.abs(e) > Math.abs(v)) v = e;
        }
      }
      return [p[0] + b.nx * v, p[1] + b.nz * v];
    });
  }
}

interface Seen { x: number; z: number; yaw: number; width: number; col: string; kind: 'next' | 'after' | 'finish'; turn: number; k: number; lit: boolean }

export class GateFades {
  list: Seen[] = [];
  private dt = 0;
  begin(dt: number) { this.dt = Math.min(dt, 0.1); for (let i = 0; i < this.list.length; i++) this.list[i].lit = false; }
  show(x: number, z: number, yaw: number, width: number, col: string, kind: Seen['kind'], turn: number) {
    let g: Seen | undefined;
    for (const o of this.list) if (!o.lit && Math.abs(o.x - x) < 1.5 && Math.abs(o.z - z) < 1.5) { g = o; break; }
    if (!g) this.list.push((g = { x, z, yaw, width, col, kind, turn, k: 0, lit: false }));
    g.k = Math.min(1, g.k + this.dt / 0.45);
    g.x = x; g.z = z; g.yaw = yaw; g.width = width; g.col = col; g.kind = kind; g.turn = turn; g.lit = true;
    return ease(g.k);
  }
  gone(draw: (g: Seen, k: number) => void) {
    let dead = false;
    for (const g of this.list) {
      if (g.lit) continue;
      g.k -= this.dt / 0.3;
      if (g.k > 0) draw(g, ease(g.k)); else dead = true;
    }
    if (dead) this.list = this.list.filter((g) => g.lit || g.k > 0);
    return !this.list.length;
  }
}
const ease = (k: number) => k * k * (3 - 2 * k);
