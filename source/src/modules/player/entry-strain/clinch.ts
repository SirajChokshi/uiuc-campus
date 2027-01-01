import type { V3 } from '../../../core/physics.ts';
import type { BrawlMove } from '../../characters/api.ts';
import type { Blow, Result } from '../brawl/api.ts';
import { shown } from '../brawl/moves.ts';
import { paced } from '../entry-defend/pace.ts';
import type { Field, Next, Part } from '../fray/api.ts';
import type { Foe } from '../melee/foe.ts';
import { MOVES, absorb, clamp, wrap, yawOf, type Move } from '../melee/rules.ts';
import type { FightRead } from '../nhome/fightread.ts';
import { AGAIN, DRIVE, GRAB, NEAR, SHOVE, SPACE, THROW, THROWS, clinchOf, mark, type Hold, type Kind } from './moves.ts';

interface Swing { k: string; m: Move; t: number; impact: number; struck: boolean; space: number; step: number; yaw: number }
interface Inner { act?: Swing; step?: number; sharp?: boolean; fightGuide?: FightRead }

const ARC = 0.8;

interface Act { f: Foe; kind: Kind; s: Swing; hold: Hold | null; held: boolean; side: number; from: number; open: number; space: number }

const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const landing = (f: Foe, m: Move): Move => ({ ...MOVES.haymaker, damage: MOVES.haymaker.damage * 0.85 * (f.mind?.profile.tough ?? 1), push: m.push, stop: 0, force: m.force, zone: 'body', across: m.across });

const v3 = (): V3 => ({ x: 0, y: 0, z: 0 });

const able = (f: Foe) => !!f.mind && !f.body.officer && !f.timid && f.up && f.fights && !f.astray && !f.slipping;

export class Close implements Part {
  private F: Field;
  private M: Inner;
  private act: Act | null = null;
  private heading = 0;
  private shoved = new WeakMap<Foe, number>();
  private side = 1;
  private driving: Foe | null = null;
  private far = 0; private dx = 0; private dz = 0;

  constructor(F: Field) { this.F = F; this.M = F.melee as unknown as Inner; }

  private get now() { return this.F.ctx.time; }
  private bearing(f: Foe) { const me = this.F.player.position, p = f.position; return yawOf(p.x - me.x, p.z - me.z); }

  private backing(f: Foe, counter: boolean) {
    const [wx, wz, ws] = this.F.wish();
    if (!(ws > 0)) return false;
    let h = this.heading;
    if (counter) {
      const to = this.bearing(this.F.focus ?? f), raw = yawOf(wx, wz), view = this.F.player.cameraYaw ?? 0;
      h = Math.abs(wrap(to - view)) < 2 ? to + wrap(raw - view) : raw;
    }
    if (Math.abs(wrap(h - this.bearing(f))) < 2.4) return false;
    return counter || !this.F.foes.some((o) => o !== f && o.up && o.dist < 3.4 && Math.abs(wrap(h - this.bearing(o))) < 0.9);
  }

  private floors(f: Foe, counter: boolean) {
    const g = f.g, was = { ...g }, m = landing(f, THROW);
    const r = absorb(g, m, { finisher: true, counter, scale: counter ? (this.M.sharp ? 1.15 : 0.95) : 1.3 });
    const { outcome } = paced(f, m, r, true);
    Object.assign(g, was);
    return outcome === 'knockdown' || outcome === 'ko';
  }

  aim<T>(m: T | null, _all: readonly T[], aim: number) { this.heading = aim; return m; }

  blow(f: Foe | null, m: Move, counter: boolean): Move {
    this.drop();
    if (!f || m.name !== 'haymaker' || m.style || !this.F.guarding || !able(f) || f.dist > NEAR) return m;
    if (Math.abs(f.position.y - this.F.player.position.y) > 0.4 || !this.backing(f, counter)) return m;
    if ((counter || f.exposed > 0.15) && f.state !== 'windup') return this.floors(f, counter) ? THROWS[this.way(f) > 0 ? 1 : 0] : m;
    if (counter || this.now - (this.shoved.get(f) ?? -99) < AGAIN) return m;
    return SHOVE;
  }

  sees(f: Foe, c: { m: Move; counter: boolean }) {
    const k = clinchOf(c.m), s = this.M.act;
    if (!k || s?.k !== 'swing' || s.m !== c.m) return;
    const kind = k.clinch, side = k.across < 0 ? -1 : 1;
    const space = SPACE[kind] * clamp(((this.F.pose?.scale || 1) + (f.size || 1)) / 2, 0.9, 1.1);
    s.space = space;
    s.step = 3; this.M.step = 3;
    const mine = this.F.pose, theirs = f.doll.pose, total = s.impact + (k.total - k.impact);
    const hold: Hold | null = mine && theirs ? {
      kind, grab: kind === 'throw' ? s.impact - (THROW.impact - GRAB) : s.impact, impact: s.impact, total, side, went: null,
      me: this.F.player.position, them: f.position, myYaw: s.yaw, theirYaw: f.body.yaw, mine, theirs, grips: [v3(), v3()], read: false,
    } : null;
    this.act = { f, kind, s, hold, held: false, side, from: 0, open: f.exposed, space };
    if (kind === 'shove') {
      if (f.state === 'circle') f.wait = Math.max(f.wait, s.impact + 0.05);
    } else {
      f.unsettle();
      f.exposed = Math.max(f.exposed, s.impact + 0.3);
      this.pin(f, s.impact + 0.4);
      f.cover = 0; f.guarding = false;
    }
    if (hold) mine!.play(mark({ clip: k.clip, seconds: total, impact: s.impact, windup: s.impact * 0.4, weight: kind === 'throw' ? 0.35 : 0.5 }, hold, true));
  }

  private pin(f: Foe, len: number) {
    f.drive(0, 0, 0, 0.1);
    f.set('stagger', len);
    f.doll.stance = 'guard';
  }

  private way(f: Foe) {
    const b = this.bearing(f), me = this.F.player.position;
    const room = (side: number) => {
      const a = b - side * ARC, x = -Math.sin(a), z = -Math.cos(a);
      return f.room(me, x, z, 2.6) + this.F.foes.reduce((n, o) => n - (o !== f && o.up && Math.hypot(o.position.x - me.x - x * 1.5, o.position.z - me.z - z * 1.5) < 1 ? 1.5 : 0), 0);
    };
    this.side = -this.side;
    const a = room(this.side);
    return a >= 2.5 || a >= room(-this.side) ? this.side : -this.side;
  }

  tick(dt: number) {
    const A = this.act;
    if (!A) return;
    const { f, s, hold } = A;
    if (this.M.act !== s || f.closed) { this.drop(); return; }
    if (hold) {
      hold.myYaw = this.F.player.yaw; hold.theirYaw = f.body.yaw;
      if (s.struck && !hold.went) hold.went = 'missed';
    }
    if (s.struck || f.freeze > 0) return;
    const me = this.F.player.position, p = f.position, d = f.dist || 1e-3, dx = (p.x - me.x) / d, dz = (p.z - me.z) / d;
    if (A.kind === 'shove') {
      if (d < A.space - 0.05 && f.state !== 'windup') { const v = Math.min(2, (A.space - d) * 10); f.walk(dx * v, dz * v, dt); }
      return;
    }
    if (f.state !== 'stagger') { this.act = null; return; }
    const grab = s.impact - (THROW.impact - GRAB);
    f.exposed = Math.max(f.exposed, 0.2);
    if (s.t < grab) {
      const left = Math.max(grab - s.t, dt), gap = d - A.space;
      if (gap > 0) { const v = Math.min(4, (gap * 0.6) / left); f.walk(-dx * v, -dz * v, dt); }
      f.body.yaw = wrap(f.body.yaw + clamp(wrap(yawOf(-dx, -dz) - f.body.yaw), -10 * dt, 10 * dt));
      return;
    }
    if (!A.held) {
      A.held = true; A.from = yawOf(dx, dz);
      this.pin(f, s.impact - s.t + 0.4);
      const b: BrawlMove = shown({ clip: A.side > 0 ? 'hit_left' : 'hit_right', seconds: s.impact - grab + 0.3, impact: 0.15, weight: 0.5 }, null, false, { push: [-A.side, 0] });
      f.doll.play(hold ? mark(b, hold, false) : b);
      this.sound('body_rustle', 0.9, 0.9);
      this.F.ctx.input?.rumble?.(0.25, 50);
    }
    const u = clamp((s.t - grab) / (s.impact - grab), 0, 1), k = u * u * (1.6 - 0.6 * u);
    const a = A.from - A.side * ARC * k, r = d + (A.space - d) * Math.min(1, dt * 14);
    const tx = me.x - Math.sin(a) * r - p.x, tz = me.z - Math.cos(a) * r - p.z;
    const sp = Math.min(6, Math.hypot(tx, tz) / dt) / (Math.hypot(tx, tz) || 1);
    f.walk(tx * sp, tz * sp, dt);
    f.body.yaw = wrap(a + Math.PI + A.side * 0.15 * ease(0.2, 1, u));
  }

  hit(f: Foe, m: Move, o: Blow, next: Next): Result {
    const A = this.act, k = clinchOf(m);
    if (!k || !A || A.f !== f || A.s.m !== m) return next(m, o);
    const tough = f.mind?.profile.tough ?? 1;
    let r: Result;
    if (k.clinch === 'shove') {
      if (f.state === 'windup' && (f.braced || f.incoming < 0.22)) r = next({ ...m, damage: m.damage * tough }, { finisher: false, counter: false }, 'block');
      else {
        f.unsettle(); f.braced = false;
        this.driving = f; this.far = 0;
        try { r = next({ ...m, damage: m.damage * tough, poise: 0, heavy: true, zone: 'head' }, { finisher: false, counter: false }, 'take'); } finally { this.driving = null; }
        if (r.outcome === 'stagger') {
          this.shoved.set(f, this.now); f.len = Math.max(f.len, 0.85);
          if (this.far > 0) f.drive(this.dx, this.dz, this.far, 0.55);
        }
      }
    } else {
      f.unsettle(); f.braced = false;
      f.exposed = Math.max(f.exposed, 0.3);
      r = next(landing(f, m), { ...o, finisher: true }, 'take');
      f.exposed = 0;
    }
    if (A.hold) A.hold.went = r.outcome === 'blocked' ? 'missed' : 'landed';
    const G = this.M.fightGuide;
    if (G?.coach.did('clinch')) G.dirty = true;
    return r;
  }

  push(f: Foe, p: { dx: number; dz: number; far: number; fall: boolean }) {
    if (f !== this.driving || p.fall) return p;
    const free = f.room(f.position, p.dx, p.dz, DRIVE + 0.4);
    this.dx = p.dx; this.dz = p.dz; this.far = Math.max(Math.min(p.far, 0.5), Math.min(DRIVE, free - 0.4));
    return { ...p, far: this.far };
  }

  turn(f: Foe) {
    const A = this.act;
    return A && A.kind === 'throw' && !A.s.struck && A.f !== f ? false : undefined;
  }

  ended(f: Foe) { if (this.act?.f === f && !this.act.s.struck) this.drop(); }

  private drop() {
    const A = this.act;
    this.act = null;
    if (!A || A.kind !== 'throw' || A.s.struck) return;
    const f = A.f;
    if (f.state === 'stagger') { f.len = Math.min(f.len, f.t + 0.15); f.doll.play(null); }
    f.exposed = Math.min(f.exposed, A.open);
  }

  private sound(name: string, volume: number, pitch: number) {
    if (!this.F.melee.quiet) this.F.ctx.services.audio?.play(name, { volume, pitch });
  }
}
