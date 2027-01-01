
import { dx } from '../core/dx-sim6.ts';
import { startupFor } from '../core/startup.ts';
import type { Ctx } from '../core/types.ts';
import { inPoly } from '../modules/interiors/geom.ts';
import type { Threshold } from '../modules/interiors/hillclimb/walkin-api.ts';
import { goalOf, leadsTo } from '../modules/interiors/hillclimb/walkin-quick-intent.ts';
import type { Any } from './api.ts';
import { FACING, Pick, arrival, gazed, meant, reach, steered, type Gate, type Mover } from './dxgenlight-pick.ts';

export const part = dx('genlight');

const LOOK = 0.05;
const GAZE = 0.2, STEP = 0.05, SWITCH = 0.25, REGARD = 0.8;
const AWAY_STILL = 3, AWAY = 0.8;
const IDLE = 25;
const FAST = 10;

interface Near { t: Threshold; g: Gate }

export class Chooser {
  stats = { gazed: 0, stepped: 0, switched: 0, moved: 0, dropped: 0, early: 0, ms: 0, worst: 0 };
  private ctx: Ctx; private W: Any;
  private pick = new Pick<Threshold>();
  private m: Mover = { x: 0, z: 0, ux: 0, uz: 0, speed: 0, lx: 0, lz: -1 };
  private near: Near[] = [];
  private look = 0; private scan = 0; private still = 0;
  private mine: Any = null;
  private later: Threshold | null = null;
  private left: string | null = null;
  private keep = 0;
  private undo: (() => void)[] = [];
  private clear = new WeakMap<Threshold, { x: number; z: number; ok: boolean }>();
  private frames = 0; private spent = 0;

  constructor(ctx: Ctx, W: Any) {
    this.ctx = ctx; this.W = W;
    this.stats = Object.assign(part.stats, this.stats) as typeof this.stats;
    const tick = W.tick, L = W.large, began = L.began;
    W.tick = (dt: number) => {
      if (part.on) {
        const t0 = performance.now();
        try { this.before(dt); } catch (e) { this.fail(e); }
        const ms = performance.now() - t0;
        this.spent += ms; this.frames++;
        this.stats.worst = Math.max(this.stats.worst, ms);
        this.stats.ms = this.spent / this.frames;
      } else if (this.mine) this.forget();
      tick.call(W, dt);
    };
    L.began = (h: Any, t: Threshold) => {
      began.call(L, h, t);
      if (part.on) try { this.follow(h); } catch (e) { this.fail(e); }
    };
    const off = ctx.events.on('player:teleport', () => { this.pick.clear(); this.scan = 0; this.look = 0; this.still = 0; });
    this.undo.push(() => { W.tick = tick; L.began = began; if (typeof off === 'function') off(); });
  }

  private fail(e: unknown) { console.warn('[dxgenlight]', e); part.on = false; this.forget(); }
  private forget() { this.mine = null; if (this.keep) this.W.budget.limits = { ...this.W.budget.limits, keep: this.keep }; this.keep = 0; }
  end() { this.forget(); for (const f of this.undo.splice(0)) f(); }

  private follow(h: Any) {
    const near = h.near.bind(h);
    h.near = (eta: number) => {
      const c: Threshold | null = this.W.choice.now;
      if (!part.on || !c || this.W.held !== h || this.W.idle >= 0) return near(eta);
      this.read();
      const d = Math.hypot(c.at.x - this.m.x, c.at.z - this.m.z), soon = arrival(d, this.m.speed);
      if (this.m.speed >= 0.8) { near(Math.min(eta, soon)); return; }
      if (this.still > IDLE) { h.engine?.off(this.still - IDLE, d); return; }
      if (!meant(this.m, this.gate(c))) return near(eta);
      near(Math.min(eta, soon));
      if (d < FACING) h.engine?.near(Math.min(soon, 2.5));
    };
  }

  private gate(t: Threshold): Gate {
    const g = this.W.gate(t);
    return { x: g.x, z: g.z, nx: g.nx, nz: g.nz, half: Math.min(t.e.width ?? 1.4, 3) / 2, main: !!t.e.main };
  }

  private read() {
    const P = this.ctx.services.player as Any, W = this.W.wish, m = this.m;
    m.x = P.position.x; m.z = P.position.z;
    const v = Math.hypot(P.velocity.x, P.velocity.z);
    if (W.seen && W.speed > 0.5) { m.ux = W.x; m.uz = W.z; m.speed = Math.max(v, W.speed); }
    else if (v > 0.5) { m.ux = P.velocity.x / v; m.uz = P.velocity.z / v; m.speed = v; }
    else m.speed = v;
    const yaw = P.cameraYaw ?? P.yaw ?? 0;
    m.lx = -Math.sin(yaw); m.lz = -Math.cos(yaw);
  }

  private before(dt: number) {
    const W = this.W, O = W.O, pl = this.ctx.services.player;
    if (!pl) return;
    if (O.inside) { this.left = O.inside.building?.id ?? null; if (this.mine) this.forget(); this.pick.clear(); return; }
    if (this.mine && this.mine !== W.held) this.forget();
    if (!W.walking() || W.busy || W.lent || W.asked || W.elsewhere() || W.now?.way.held || W.lead) return;
    this.read();
    const moving = this.m.speed >= 0.8;
    this.still = moving ? 0 : this.still + dt;
    this.look -= dt; this.scan -= dt;
    if (this.look > 0) return;
    const step = LOOK - this.look;
    this.look = LOOK;
    if (this.m.speed > FAST || startupFor(this.ctx.assets).pending || W.cool > 0) return;
    if (this.scan <= 0) { this.scan = 0.4; this.list(); }
    this.choose(step, moving);
  }

  private list() {
    const p = this.ctx.services.player.position, m = this.m;
    this.near.length = 0;
    let gone = !!this.left;
    for (const t of this.W.O.shown.keys() as Iterable<Threshold>) {
      const dx = Math.abs(t.at.x - m.x), dz = Math.abs(t.at.z - m.z);
      if (gone && t.b.id === this.left && dx < 40 && dz < 40) gone = false;
      if (dx > 38 || dz > 38 || Math.abs(t.at.y - p.y) > 3) continue;
      this.near.push({ t, g: this.gate(t) });
    }
    if (gone) this.left = null;
  }

  private open(t: Threshold, g: Gate) {
    const m = this.m, was = this.clear.get(t);
    if (was && Math.hypot(was.x - m.x, was.z - m.z) < 1.5) return was.ok;
    const ex = g.x + g.nx * 1.2, ez = g.z + g.nz * 1.2, d = Math.hypot(ex - m.x, ez - m.z);
    let ok = true;
    if (d > 3) {
      const list = this.ctx.geo.buildingsNear((m.x + ex) / 2, (m.z + ez) / 2, d / 2 + 1).filter((b) => b.kind !== 'canopy' && !inPoly(b.polygon, m.x, m.z) && !inPoly(b.polygon, ex, ez));
      for (let s = 1; ok && s < d; s += 1.5) {
        const x = m.x + (ex - m.x) * s / d, z = m.z + (ez - m.z) * s / d;
        for (const b of list) if (inPoly(b.polygon, x, z)) { ok = false; break; }
      }
    }
    this.clear.set(t, { x: m.x, z: m.z, ok });
    return ok;
  }

  private score(g: Gate, moving: boolean, far: number) { return moving ? steered(this.m, g, far) : gazed(this.m, g, Math.min(FACING, far)); }

  private same(h: Any, t: Threshold) {
    const W = this.W;
    if (h.id !== t.b.id || W.kinds.apart(h, t) || W.kinds.lacks(h, t)) return false;
    return !h.f || W.O.floorBehind(h.R, W.known(t.b, t.e)) === h.f;
  }

  private best(moving: boolean): { t: Threshold | null; s: number } {
    const W = this.W, h = W.held, m = this.m, L = W.budget.limits, far = W.steps?.on?.(m.x, m.z) ? 14 : Math.min(reach(m.speed), Math.max(L.far, L.keep - 6));
    let t: Threshold | null = null, s = Infinity;
    for (const n of this.near) {
      const k = this.score(n.g, moving, far);
      if (k >= s || (!moving && n.t.b.id === this.left)) continue;
      if (h?.id === n.t.b.id ? W.kinds.lacks(h, n.t) || (!this.same(h, n.t) && !W.offers(n.t)) : !W.offers(n.t)) continue;
      if (!this.open(n.t, n.g)) continue;
      t = n.t; s = k;
    }
    if (t) for (const d of W.kinds.host?.near?.() ?? []) {
      if (Math.abs(d.at.x - m.x) > 40 || Math.abs(d.at.z - m.z) > 40) continue;
      if (this.score({ x: d.at.x, z: d.at.z, nx: d.nx, nz: d.nz, half: (d.width ?? 1.4) / 2 }, moving, far) < s) return { t: null, s: Infinity };
    }
    return { t, s };
  }

  private choose(dt: number, moving: boolean) {
    const W = this.W, h = W.held, cur: Threshold | null = W.choice.now, m = this.m;
    const { t: best, s } = this.best(moving);
    if (!h || !cur) {
      this.pick.away = 0;
      if (W.now) return;
      const t = this.pick.step(dt, best, moving ? STEP : GAZE);
      if (t) this.begin(t, moving, false);
      return;
    }
    if (this.later && h.state === 'ready') {
      if (this.later === cur) this.cover(h, cur);
      this.later = null;
    }
    const g = this.gate(cur), goal = goalOf(this.ctx), marked = !!goal && leadsTo(goal, cur);
    const keeps = marked || meant(m, g);
    const now = this.score(g, moving, 40);
    if (best && best !== cur) {
      const same = this.same(h, best);
      const better = same ? s + 1.5 < now : !keeps || s + 5 < now;
      const hold = same ? 0.1 : moving ? (keeps ? SWITCH * 1.5 : SWITCH * 0.6) : REGARD;
      const t = this.pick.step(dt, better && !marked && !(W.idle >= 0 && !moving) ? best : null, hold);
      if (t) {
        if (same) this.move(h, t);
        else if (!W.now) this.begin(t, moving, true);
        return;
      }
    } else this.pick.clear();
    if (this.mine !== h || W.idle >= 0 || W.now) return;
    this.pick.away = keeps ? 0 : this.pick.away + dt;
    if (this.pick.away > (moving ? AWAY : AWAY_STILL)) {
      this.stats.dropped++;
      this.pick.away = 0;
      W.release();
      this.forget();
    }
  }

  private begin(t: Threshold, moving: boolean, swap: boolean) {
    const W = this.W;
    if (!W.mayWarm || !W.budget.mayPlan('near')) return;
    this.pick.clear(); this.pick.away = 0; this.later = null;
    const d = Math.hypot(t.at.x - this.m.x, t.at.z - this.m.z);
    this.forget();
    const keep = W.budget.limits.keep;
    if (d + 6 > keep) { this.keep = keep; W.budget.limits = { ...W.budget.limits, keep: d + 6 }; }
    W.start(t, 'near');
    this.mine = W.held;
    if (!this.mine) { this.forget(); return; }
    W.mover.vx = this.m.ux * this.m.speed; W.mover.vz = this.m.uz * this.m.speed;
    if (swap) this.stats.switched++; else if (moving) this.stats.stepped++; else this.stats.gazed++;
    this.stats.early = d;
  }

  private move(h: Any, t: Threshold) {
    const W = this.W, door = W.known(t.b, t.e);
    this.pick.clear(); this.pick.away = 0; this.later = null;
    if (h.state === 'planning' && !h.owns) {
      h.door = door;
      if (h.st) h.exit = W.O.exitFor(h.st.plan, door) ?? h.exit;
    } else if (h.state === 'ready' && !this.cover(h, t)) return;
    else if (h.state !== 'ready') this.later = t;
    W.choice.set(t);
    this.stats.moved++;
  }

  private cover(h: Any, t: Threshold) {
    const d = this.W.doorOf(t);
    if (!d) return false;
    h.need(d.exit);
    return true;
  }
}
