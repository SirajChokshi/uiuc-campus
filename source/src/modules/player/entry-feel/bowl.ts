import { pushIn, shown } from '../brawl/moves.ts';
import type { Blow, Result } from '../brawl/api.ts';
import { ordersOf } from '../entry-after/orders.ts';
import { crashed, thrownAt } from '../entry-recoil/collide.ts';
import { clear, obstacle } from '../entry-recoil/indoors.ts';
import type { Field, Next, Push } from '../fray/api.ts';
import type { Foe } from '../melee/foe.ts';
import { MOVES, VARIANTS, clamp, reaction, wayOf, wrap, yawOf, type Move } from '../melee/rules.ts';

const REACH = { heavy: 2.1, counter: 1.7 };
const WIDE = 1.05;
const STRAIGHT = 0.55;
const MEET = 0.65, MEET_FALLING = 0.9;
const REST = 8, MOST = 3;

const [, HOOK_RIGHT, , BIG_HOOK] = VARIANTS;
const BUMP: Move = { ...MOVES.cross, damage: 8, poise: 14, force: 0.6, stop: 0.05, push: 0.5, heavy: true };
const NUDGE: Move = { ...MOVES.cross, damage: 5, poise: 10, force: 0.5, stop: 0.04, push: 0.4 };

interface Run { f: Foe; into: Foe; fall: boolean; hard: boolean; t: number; dx: number; dz: number; far: number; over: number; near: number; stuck: number }

export class Bowl {
  private F: Field;
  private swing: { f: Foe; into: Foe | null; hard: boolean; at: number } | null = null;
  private ready: Run | null = null;
  private run: Run | null = null;
  bumping: Foe | null = null;
  private last = -99;
  private count = 0;
  constructor(F: Field) { this.F = F; }

  private get resting() { return this.F.ctx.time - this.last < REST || this.count >= MOST; }
  ended(f: Foe) { if (this.F.foes.every((o) => o === f)) { this.count = 0; this.last = -99; } }

  private loose(f: Foe) {
    const O = f.body.officer ? ordersOf(f.body) : undefined;
    return !O || (!O.won && !O.fleeing && this.F.ctx.time >= O.lull && !f.passive);
  }

  private find(f: Foe, dx: number, dz: number, reach: number, prefer: Foe | null = null): Foe | null {
    const p = f.position;
    if (!this.loose(f)) return null;
    let best: Foe | null = null, score = Infinity;
    for (const o of this.F.foes) {
      if (o === f || !o.up || o.timid || o.astray || o.state === 'strike' || Math.abs(o.position.y - p.y) > 0.5) continue;
      if (!!o.body.officer !== !!f.body.officer || !this.loose(o)) continue;
      const ox = o.position.x - p.x, oz = o.position.z - p.z, d = Math.hypot(ox, oz), slack = o === prefer ? 0.2 : 0;
      if (d > reach + slack || d < 0.05) continue;
      const ux = ox / d, uz = oz / d, off = Math.acos(clamp(ux * dx + uz * dz, -1, 1));
      if (off > WIDE + slack) continue;
      const s = d + off * 0.5 - slack * 4;
      if (s < score && f.room(p, ux, uz, Math.max(0.1, d - MEET)) >= d - MEET - 0.05) { score = s; best = o; }
    }
    return best;
  }

  blow(f: Foe | null, m: Move, counter: boolean): Move {
    this.swing = null;
    const now = this.F.ctx.time;
    if (!f || f.timid || !(m.heavy || counter) || this.resting || this.F.foes.length < 2) return m;
    const me = this.F.player.position, d = f.dist || 1, dx = (f.position.x - me.x) / d, dz = (f.position.z - me.z) / d, hard = !!m.heavy;
    const into = this.find(f, dx, dz, hard ? REACH.heavy : REACH.counter);
    this.swing = { f, into, hard, at: now };
    if (!into) return m;
    const ox = into.position.x - f.position.x, oz = into.position.z - f.position.z;
    const side = Math.atan2(ox * -dz + oz * dx, ox * dx + oz * dz);
    if (Math.abs(side) < STRAIGHT) return Math.abs(m.across) >= 0.8 ? { ...m, across: m.across * 0.7 } : m;
    const arm = hard ? (m.name === 'haymaker' ? m : side > 0 ? BIG_HOOK : MOVES.overhand) : side > 0 ? MOVES.hook : HOOK_RIGHT;
    const across = Math.sign(side) * clamp(Math.tan(Math.abs(side)) / 1.3, 0.9, 1.3);
    return { ...m, name: arm.name, clip: arm.clip, zone: arm.zone, across };
  }

  private walled(f: Foe, p: Push, dx: number, dz: number, far: number) {
    const F = this.F;
    if (!F.inside || f.body.officer) return false;
    if (p.fall) return clear(F.ground, f.position, dx, dz, far + 0.5, 0.3) < far + 0.49;
    const len = Math.max(far, 0.45) + 0.7;
    return !!obstacle(F.ground, f.position, p.dx, p.dz, Math.max(p.far, 0.45) + 0.7, F.ctx) || !!obstacle(F.ground, f.position, dx, dz, len, F.ctx);
  }

  push(f: Foe, p: Push): Push {
    if (this.bumping === f) return this.F.inside ? p : { ...p, far: p.far > 0.45 ? 0.6 : 0.4 };
    const s = this.swing;
    this.ready = null;
    if (!s || s.f !== f || this.F.ctx.time - s.at > 1.2) return p;
    this.swing = null;
    if (this.resting) return p;
    if (p.fall && f.body.officer && ordersOf(f.body)) return p;
    const me = this.F.player.position, d = f.dist || 1, bx = (f.position.x - me.x) / d, bz = (f.position.z - me.z) / d;
    const into = this.find(f, bx, bz, s.hard ? REACH.heavy : REACH.counter, s.into);
    if (!into) return p;
    const ox = into.position.x - f.position.x, oz = into.position.z - f.position.z, gap = Math.hypot(ox, oz);
    let dx = ox / gap, dz = oz / gap;
    const far = Math.max(0.15, gap - (p.fall ? MEET_FALLING : MEET) + (p.fall ? 0.5 : 0.25));
    if (p.fall) {
      const bend = wrap(yawOf(dx, dz) - yawOf(p.dx, p.dz));
      if (Math.abs(bend) > 1.1) return p;
      const yaw = yawOf(p.dx, p.dz) + clamp(bend, -0.7, 0.7);
      dx = -Math.sin(yaw); dz = -Math.cos(yaw);
      const need = Math.max(0.2, gap - MEET_FALLING + 0.3);
      if (p.far < 0.3 || f.room(f.position, dx, dz, need) < need - 0.05) return p;
    }
    if (this.walled(f, p, dx, dz, far)) return p;
    this.ready = { f, into, fall: p.fall, hard: s.hard || p.fall, t: 0, dx, dz, far, over: clamp(0.22 + far * 0.18, 0.28, 0.5), near: gap, stuck: 0 };
    return { dx, dz, far, fall: p.fall };
  }

  struck(f: Foe, m: Move, r: Result) {
    const R = this.ready;
    if (!R || R.f !== f) return;
    this.ready = null;
    if (r.outcome === 'blocked') return;
    this.run = R; thrownAt(f, R.into, R.fall, R.hard);
    if (R.fall) return;
    f.len = Math.max(f.len, R.over + 0.3);
    const clip = reaction(wayOf(f.body.yaw, R.dx, R.dz), 'head', true);
    f.doll.play(shown({ clip, seconds: f.len + 0.05, impact: 0.08 }, m, false, { push: pushIn(f.body.yaw, R.dx, R.dz) }));
    f.drive(R.dx, R.dz, R.far, R.over);
  }

  hit(f: Foe, m: Move, o: Blow, next: Next): Result {
    if (this.bumping !== f) return next(m, o);
    f.unsettle(); f.braced = false;
    const left = f.health - Math.max(8, f.maxHealth * 0.05), damage = Math.max(0, Math.min(m.damage * (f.mind?.profile.tough ?? 1), left)), open = f.exposed;
    f.exposed = 0;
    const r = next({ ...m, damage, heavy: !!m.heavy && left > 0, poise: Math.max(0, Math.min(m.poise, f.poise - 5)) }, o, 'take');
    f.exposed = open;
    return r;
  }

  caught(f: Foe) { return this.run?.into === f && f.state === 'circle' && !f.closing && !f.answering && this.loose(f); }

  tick(dt: number) {
    const R = this.run;
    if (!R) return;
    const { f, into } = R;
    if (f.closed || (f.ended && f.state !== 'out') || !into.up || !this.loose(into) || (R.t += dt) > 0.9 || (!R.fall && f.state !== 'stagger')) { this.run = null; return; }
    const ox = into.position.x - f.position.x, oz = into.position.z - f.position.z, gap = Math.hypot(ox, oz) || 0.01;
    const dx = ox / gap, dz = oz / gap;
    const meet = (R.fall ? MEET_FALLING : MEET) + 0.12;
    if (f.freeze <= 0) { R.stuck = gap > R.near - dt * 1.2 ? R.stuck + dt : 0; R.near = Math.min(R.near, gap); }
    const brushed = gap < meet + 0.25 && (R.fall ? f.t > 0.45 : R.stuck > 0.08 || f.t > R.over + 0.15);
    if ((gap > meet && !brushed) || (R.fall && f.t < 0.2)) {
      if (!R.fall && f.freeze <= 0 && f.t < R.over + 0.2 && Math.abs(ox * R.dz - oz * R.dx) < 0.45 && dx * R.dx + dz * R.dz > 0.6) {
        const pace = clamp((gap - MEET) * 8, 3, 6);
        f.drive(dx, dz, (pace * 0.1) / 2, 0.1);
      }
      return;
    }
    this.run = null;
    this.last = this.F.ctx.time; this.count++;
    if (!R.fall) f.drive(dx, dz, 0, 0.1);
    let px = R.dx + dx, pz = R.dz + dz;
    const n = Math.hypot(px, pz) || 1; px /= n; pz /= n;
    this.bumping = into;
    try { this.F.strike(into, R.hard ? BUMP : NUDGE, px, pz); } finally { this.bumping = null; }
    crashed(f, into);
  }
}
