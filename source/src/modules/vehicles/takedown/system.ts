import type { Ctx } from '../../../core/types.ts';
import '../../traffic/api.ts';
import type { Vehicle } from '../api.ts';
import type { HitKind, Takedown, TakedownCause, TakedownOpts, TakedownService } from './api.ts';
import { bodyOf, clamp, gapBetween, live, relative, type Body, type Bout, type Contact, type Part } from './core.ts';
import { damage } from './damage.ts';
import { inertTakedown, takedownsRefused } from '../peaceful-knock/block.ts';
import { feedback } from './feedback.ts';
import { hold } from './hold.ts';
import { pit, pitMeet } from './pit.ts';
import { giveBack, meets, struckAt } from './pit-handoff.ts';

const PARTS: Part[] = [pit, damage, hold, feedback];

export function kindOf(t: Body, a: Body): HitKind {
  const r = relative(t, a), same = t.fx * a.fx + t.fz * a.fz;
  if (same < -0.6 && r.along > 0.5) return 'headon';
  if (Math.abs(same) < 0.6 && Math.abs(r.across) > 1) return 'tbone';
  return r.along < -1.2 && Math.abs(r.across) < 1.3 ? 'rear' : 'side';
}

class Engagement implements Bout {
  ctx: Ctx; target: Vehicle; opts: TakedownOpts; handle: Takedown;
  me: Body; foes: Body[] = [];
  t = 0; integrity = 1; state: Bout['state'] = 'free'; cause: TakedownCause | null = null;
  seized = false; left = 0; pace = 1; hold = 0; holdKind: Bout['holdKind'] = null; pitReady: Bout['pitReady'] = null;
  mem: Record<string, any> = {};
  private last = new Map<Vehicle, number>();
  private over = false;
  private drop: (e: Engagement) => void;

  constructor(ctx: Ctx, target: Vehicle, opts: TakedownOpts, drop: (e: Engagement) => void) {
    this.ctx = ctx; this.target = target; this.opts = opts; this.drop = drop; this.me = bodyOf(target);
    const e = this;
    this.handle = {
      target, tag: opts.tag ?? '',
      get integrity() { return e.integrity; }, get state() { return e.state; }, get down() { return e.state === 'down'; },
      get cause() { return e.cause; }, get seized() { return e.seized; }, get pace() { return e.pace; },
      get hold() { return e.hold; }, get holdKind() { return e.holdKind; }, get pitReady() { return e.pitReady; },
      hurt: (n, by) => e.hurt(n, by), finish: (c = 'surrender', by) => e.finish(c, by), release: () => e.release(),
    };
    for (const p of PARTS) p.begin?.(this);
  }

  base(by: Vehicle | null = null) { return { takedown: this.handle, target: this.target, by, tag: this.handle.tag }; }

  hurt(n: number, by: Vehicle | null = null, c?: Contact) {
    if (takedownsRefused()) return;
    if (this.over || this.state === 'down' || !(n > 0)) return;
    const d = Math.min(this.integrity, n / Math.max(0.1, this.opts.toughness ?? 1));
    this.integrity -= d;
    for (const p of PARTS) p.hurt?.(this, d, c);
    if (this.integrity <= 1e-6) { this.integrity = 0; if (this.opts.wreckEnds !== false) this.finish(c?.kind === 'pit' ? 'pit' : 'wreck', by); }
  }

  strike(c: Contact, n: number) {
    const d = Math.min(this.integrity, n / Math.max(0.1, this.opts.toughness ?? 1));
    this.ctx.events.emit('takedown:hit', { ...this.base(c.by), kind: c.kind, speed: c.speed, damage: d, at: c.at });
    this.hurt(n, c.by, c);
  }

  seize() {
    const v = this.target;
    if (v.driver === 'player') return;
    if (!this.seized) {
      this.seized = true;
      const sp = v.speed, kin = v.kinematic;
      if (this.opts.onSeize) this.opts.onSeize(); else this.ctx.services.traffic?.release(v);
      v.driver = 'ai';
      v.setKinematic(false);
      if (kin && Math.abs(v.speed - sp) > 1) {
        const rb = live(v);
        if (rb) { rb.setLinvel({ x: -Math.sin(v.yaw) * sp, y: 0, z: -Math.cos(v.yaw) * sp }, true); }
        else v.place(v.position.x, v.position.y + 0.05, v.position.z, v.yaw, sp);
      }
    }
  }

  resume() {
    if (!this.seized || this.state === 'down') return;
    this.seized = false;
    this.target.control(0, 0, 0);
    giveBack(this);
    this.opts.onResume?.();
  }

  finish(cause: TakedownCause, by: Vehicle | null = null) {
    if (takedownsRefused()) return;
    if (this.over || this.state === 'down') return;
    this.seize();
    this.state = 'down'; this.cause = cause; this.pitReady = null; this.left = 0;
    if (this.target.driver !== 'player') { this.target.control(0, 0, 1); this.target.indicator = 'hazard'; }
    for (const p of PARTS) p.finish?.(this, cause);
    this.ctx.events.emit('takedown:disabled', { ...this.base(by), cause });
  }

  release() {
    if (this.over) return;
    this.over = true;
    for (const p of PARTS) p.end?.(this);
    this.drop(this);
    this.ctx.events.emit('takedown:released', this.base());
  }

  tick(dt: number) {
    const v = this.target, S = this.ctx.services;
    if (!S.vehicles.all.includes(v)) { this.release(); return; }
    this.t += dt;
    bodyOf(v, this.me);
    const list = this.opts.attackers ? this.opts.attackers() : [S.vehicles.current];
    let n = 0;
    for (const a of list) if (a && a !== v) this.foes[n] = bodyOf(a, this.foes[n++]);
    this.foes.length = n;
    if (this.state !== 'down') for (const a of this.foes) this.meet(a, dt);
    if (this.left > 0 && (this.left -= dt) <= 0 && (this.state === 'shaken' || this.state === 'spinning')) {
      const spun = this.state === 'spinning';
      this.state = 'free'; this.left = 0;
      if (spun) { this.resume(); this.ctx.events.emit('takedown:recovered', this.base()); }
    }
    for (const p of PARTS) { if (this.over) return; p.tick?.(this, dt); }
  }

  private meet(a: Body, dt: number) {
    const t = this.me;
    const p = pitMeet(this, a, dt);
    if (p) { if (p === 'took') this.last.set(a.v, this.t); return; }
    if (Math.abs(a.x - t.x) > 12 || Math.abs(a.z - t.z) > 12 || Math.abs(a.v.position.y - t.v.position.y) > 2.5) return;
    const g = gapBetween(a, t), closing = (a.vx - t.vx) * g.nx + (a.vz - t.vz) * g.nz;
    if (g.gap > 0.35 + Math.max(0, closing) * (dt + 0.05) || !meets(a, t, g.gap, closing)) return;
    if (this.t - (this.last.get(a.v) ?? -9) < 0.8) return;
    const r = relative(t, a), k = 0.5;
    const c: Contact = {
      by: a.v, kind: kindOf(t, a), speed: struckAt(this, a.v, Math.max(0, closing)), along: r.along, across: r.across, flank: r.across < 0 ? 'left' : 'right',
      at: { x: a.x + (t.x - a.x) * k, y: t.v.position.y + 0.6, z: a.z + (t.z - a.z) * k }, nx: g.nx, nz: g.nz,
    };
    for (const p of PARTS) if (p.contact?.(this, c)) { this.last.set(a.v, this.t); return; }
  }
}

export class Takedowns implements TakedownService {
  private ctx: Ctx;
  private list = new Map<Vehicle, Engagement>();
  private handles: Takedown[] = [];
  constructor(ctx: Ctx) { this.ctx = ctx; }
  get all() { return this.handles; }
  of(v: Vehicle | null | undefined) { return (v && this.list.get(v)?.handle) || null; }
  engage(v: Vehicle, opts: TakedownOpts = {}) {
    if (takedownsRefused()) return inertTakedown(v, opts);
    let e = this.list.get(v);
    if (!e) {
      e = new Engagement(this.ctx, v, { ...opts, toughness: clamp(opts.toughness ?? 1, 0.1, 10) }, (q) => { this.list.delete(q.target); this.sync(); });
      this.list.set(v, e); this.sync();
      this.ctx.events.emit('takedown:engaged', e.base());
    }
    return e.handle;
  }
  private sync() { this.handles = [...this.list.values()].map((e) => e.handle); }
  update(dt: number) {
    if (this.list.size && takedownsRefused()) for (const e of [...this.list.values()]) { e.resume(); e.release(); }
    if (this.list.size && dt > 0) for (const e of [...this.list.values()]) e.tick(dt);
  }
}
