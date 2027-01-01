import type { V3 } from '../../../core/physics.ts';
import type { BrawlClip, BrawlMove } from '../../characters/api.ts';
import type { CameraAccent } from '../api.ts';
import type { Blow, Coming, Result } from '../brawl/api.ts';
import { still } from '../brawl/impact.ts';
import { shown } from '../brawl/moves.ts';
import { forget } from '../entry-recoil/heft.ts';
import { inTheWay } from '../entry-recoil/indoors.ts';
import { pushIn } from '../entry-recoil/shown.ts';
import { DRIVE, clinchOf } from '../entry-strain/moves.ts';
import type { Field, Next, Part, Push, Reeling } from '../fray/api.ts';
import type { Foe } from '../melee/foe.ts';
import { clamp, wrap, yawOf, type Move } from '../melee/rules.ts';
import { CarAlarm } from './alarm.ts';
import { hide, show, type Slump } from './slump.ts';
import { Street, tipAt, type Met, type Thing } from './street.ts';

const MEET: Record<Met, { gap: number; len: number }> = {
  hood: { gap: 0.3, len: 1.15 }, door: { gap: 0.32, len: 0.95 }, wall: { gap: 0.32, len: 0.95 },
  bench: { gap: 0.3, len: 1.05 }, curb: { gap: 0, len: 0.85 }, bin: { gap: 0.25, len: 0.8 },
};
const AGAIN = 10, ANY = 4, MINE = 6;
const SHOVED = 4;
const ASKEW = [0.3, -0.3];

function carry(m: Move, counter: boolean) {
  if (clinchOf(m)?.clinch === 'shove') return { reach: DRIVE + 0.2, hard: true, shove: true };
  if (counter || m.heavy || m.style === 'rush' || m.style === 'leap') return { reach: m.style === 'leap' ? 1.4 : 1, hard: true, shove: false };
  if (m.style === 'drive' && m.force >= 0.4) return { reach: 0.6, hard: false, shove: false };
  if (m.force >= 0.5) return { reach: 0.45, hard: false, shove: false };
  return { reach: m.force >= 0.4 ? 0.25 : 0, hard: false, shove: false };
}

interface Plan { o: Thing; dx: number; dz: number; far: number; at: number; fall: boolean; x: number; z: number }
interface State { plan?: Plan; pose?: Slump; who?: object; next: number; open: number; until: number; earned: boolean; by: ReturnType<typeof carry>; heard: boolean; thrown: number; face: number; late?: Plan; from?: Plan; move?: BrawlMove; held?: number; kept?: number }

const left = (P: Plan, at: V3) => Math.max(0.15, P.o.gap - ((at.x - P.x) * P.dx + (at.z - P.z) * P.dz));

export class Brink implements Part {
  private F: Field;
  readonly around: Street;
  readonly alarm: CarAlarm;
  private states = new Map<Foe, State>();
  private boxers = new WeakSet<object>();
  private now = 0; private side = 1; private any = 0;
  private mine?: Slump; private mineWho?: object; private mineNext = 0; private minePlan?: Plan;

  constructor(F: Field) { this.F = F; this.around = new Street(F.ctx, F.ground); this.alarm = new CarAlarm(F.ctx); }

  seen(f: Foe): Met | 'none' { const s = this.states.get(f); return s?.pose && s.pose.fade >= 1 ? s.pose.kind : 'none'; }

  private get live() { return this.around.live && !this.F.inside; }
  private able(f: Foe) { return !f.timid && !f.body.officer && !!f.mind && !this.boxers.has(f.body); }
  private state(f: Foe) {
    let s = this.states.get(f);
    if (!s) this.states.set(f, (s = { next: 0, open: 0, until: 0, earned: false, by: { reach: 0, hard: false, shove: false }, heard: false, thrown: 0, face: 0 }));
    return s;
  }
  private sound(n: string, volume: number, pitch: number, at: V3) { this.F.ctx.services.audio?.play(n, { volume, pitch, at: { x: at.x, y: at.y + 1, z: at.z } }); }
  private kick(a: CameraAccent) { if (!still()) this.F.player.cameraAccent?.(a); }
  private puff(kind: 'break' | 'scuff', at: V3, up: number, dx: number, dz: number, strength: number) {
    this.F.ctx.events.emit('melee:puff', { kind, x: at.x, y: at.y + up, z: at.z, dirX: dx, dirY: 0, dirZ: dz, strength });
  }

  profile: Part['profile'] = (w, p) => { if (w.opts.boxer) this.boxers.add(w.body); return p; };

  joined(f: Foe) { if (this.F.foes.every((o) => o === f)) this.any = 0; }

  sees(f: Foe, c: Coming) {
    if (clinchOf(c.m)?.clinch !== 'throw' || !this.live) return;
    const s = this.state(f);
    s.thrown = this.now + c.impact + 0.3; s.open = 0; s.late = undefined;
    if (s.pose) s.pose.fade = Math.min(s.pose.fade, 0.99);
  }

  hit(f: Foe, m: Move, o: Blow, next: Next): Result {
    if (!this.live || !this.able(f)) return next(m, o);
    const s = this.state(f);
    if (this.now < s.thrown || clinchOf(m)?.clinch === 'throw') { s.plan = undefined; s.heard = false; return next(m, o); }
    s.plan = undefined; s.earned = o.counter || f.exposed > 0; s.by = carry(m, o.counter); s.heard = true;
    if (s.open > 0 && this.now < s.until && !o.paid) {
      f.exposed = Math.max(f.exposed, 0.2);
      const r = next(m, o);
      s.open = m.heavy ? 0 : s.open - 1;
      if (s.open <= 0) { f.exposed = 0; s.until = 0; }
      return r;
    }
    return next(m, o);
  }

  push(f: Foe, p: Push): Push {
    if (!this.live || !this.able(f)) return p;
    const s = this.state(f), at = f.position;
    if (this.now < s.thrown) { this.drop(s); return p; }
    if (p.fall) {
      this.drop(s); s.open = 0;
      const me = this.F.player.position, d = Math.hypot(at.x - me.x, at.z - me.z) || 1;
      const o = this.around.ahead(at, (at.x - me.x) / d, (at.z - me.z) / d, 1.4, false);
      if (o && (o.prop || o.car)) s.plan = { o, dx: p.dx, dz: p.dz, far: 0, at: 0.15, fall: true, x: at.x, z: at.z };
      return p;
    }
    if (!s.heard || inTheWay(f, this.F.foes, p.dx, p.dz, p.far, false)) return p;
    const { reach, hard, shove } = s.by;
    if (!reach || f.passive || this.now < (shove ? s.next - (AGAIN - SHOVED) : Math.max(s.next, this.any))) return p;
    let dx = p.dx, dz = p.dz, o = this.around.ahead(at, dx, dz, MEET.wall.gap + reach, hard);
    if (shove && (!o || o.kind === 'curb')) for (const t of ASKEW) {
      const c = Math.cos(t), n = Math.sin(t), x = p.dx * c - p.dz * n, z = p.dx * n + p.dz * c, q = this.around.ahead(at, x, z, MEET.wall.gap + reach * 0.8, false);
      if (q) { o = q; dx = x; dz = z; break; }
    }
    if (!o || (o.kind === 'curb' && o.gap > (shove ? 1.2 : 0.8))) return p;
    const over = o.kind === 'curb';
    if ((o.kind === 'hood' || o.kind === 'bench') && pushIn(f.body.yaw, o.nx, o.nz)[1] < -0.2) o.kind = o.kind === 'hood' ? 'door' : 'curb';
    const M = MEET[o.kind];
    let far = over ? Math.max(Math.min(p.far, 1.5), Math.min(o.gap + 0.3, shove ? DRIVE : 1)) : Math.max(0, o.gap - Math.max(M.gap, 0.3));
    if (o.kind === 'curb' && f.body.shuns?.(at.x + dx * far, at.z + dz * far)) far = Math.min(far, p.far);
    if (o.prop && !tipAt(o.prop)) return p;
    const when = clamp((over ? o.gap : far) / 5, 0.05, shove ? 0.32 : 0.25);
    s.plan = { o, dx, dz, far, at: when, fall: false, x: at.x, z: at.z };
    return { dx, dz, far, fall: false };
  }

  struck(f: Foe, m: Move, r: Result) {
    const s = this.states.get(f);
    if (!s) return;
    const P = s.plan, B = s.pose;
    s.heard = false; s.plan = undefined;
    if (!P) {
      if (B && B.fade >= 1 && r.outcome === 'stagger' && f.state === 'stagger' && B.kind !== 'bin' && B.kind !== 'curb') {
        const t = Math.max(0, B.t - B.at), rest0 = Math.max(0.5, B.len - t);
        if ((s.kept = (s.kept ?? 0) + 1) <= 1) { const back = Math.min(t, 0.35); B.t = B.at + back; B.len = back + rest0; }
        const rest = Math.max(f.len, B.at + B.len - B.t);
        f.len = rest; s.held = B.t;
        this.pose(f, s, m, 'hit_back', rest, 0.08);
      }
      return;
    }
    if (P.fall) { if (r.outcome === 'knockdown' || r.outcome === 'ko') s.late = { ...P }; return; }
    if (r.outcome !== 'stagger' || f.state !== 'stagger') return;
    const { o, at } = P, len = Math.max(MEET[o.kind].len, s.by.shove ? 0.9 : 0);
    const [x, z] = pushIn(f.body.yaw, o.nx, o.nz);
    const sideways = Math.abs(x) > Math.abs(z);
    const clip: BrawlClip = sideways ? (x < 0 ? 'stagger_left' : 'stagger_right') : z < 0 ? 'stagger_forward' : o.kind === 'hood' || o.kind === 'bench' ? 'hit_body' : 'stagger';
    f.len = len + at; s.held = s.kept = 0;
    f.drive(P.dx, P.dz, P.far, Math.max(0.15, at * 1.4));
    this.drop(s);
    this.side = -this.side;
    s.pose = { kind: o.kind, dx: o.nx, dz: o.nz, top: o.top, gap: Math.max(0.2, o.gap - P.far), t: 0, at, len, yaw: f.body.yaw, side: this.side, fade: 1, scale: f.size, k: 1 };
    s.late = P; s.from = P;
    this.pose(f, s, m, clip, len + at, clamp(at + 0.04, 0.08, 0.2));
    s.face = (o.car || o.kind === 'wall' || o.kind === 'bench') && z > -0.2 ? yawOf(-o.nx, -o.nz) : NaN;
    if (f.doll.pose) { s.who = f.doll.pose; show(s.who, s.pose); }
    s.next = this.now + (o.kind === 'bin' ? SHOVED : AGAIN);
    this.any = this.now + ANY;
    if (!s.earned && f.exposed <= 0 && o.kind !== 'bin' && o.kind !== 'curb') { f.exposed = len + at + 0.1; s.open = 1; s.until = this.now + len + at + 0.3; }
  }

  private pose(f: Foe, s: State, m: Move, clip: BrawlClip, len: number, impact: number) {
    const B = s.pose!;
    if (s.move) s.move.hold = false;
    const deep = B.kind === 'hood' || B.kind === 'bench';
    s.move = shown({ clip, seconds: len + 0.1, impact, weight: deep ? 0.4 : 0.7, hold: true }, m, false, { push: pushIn(f.body.yaw, B.dx, B.dz) });
    f.doll.play(s.move);
    if (f.doll.pose) forget(f.doll.pose);
  }
  private drop(s: State) { if (s.who) hide(s.who); if (s.move) s.move.hold = false; s.move = undefined; s.who = undefined; s.pose = undefined; }

  private meet(P: Plan, at: V3, mine: boolean) {
    const { o } = P, k = mine ? 0.7 : 1, face = { x: at.x + o.nx * 0.3, y: at.y, z: at.z + o.nz * 0.3 };
    switch (o.kind) {
      case 'hood': case 'door':
        this.sound('crash_body', 0.7 * k, 1.1, face); this.sound('nudge_body', 1, 1, face); this.sound('impact_metal', 0.35 * k, 0.8, face);
        this.puff('break', face, Math.min(1.1, o.top), -o.nx, -o.nz, 0.7 * k);
        this.kick({ push: 0.1, up: -0.03, seconds: 0.25 });
        this.F.ctx.input.rumble?.(0.6 * k, 130);
        if (o.car) this.alarm.trip(o.car);
        break;
      case 'wall':
        this.sound('body_fall', 0.9 * k, 1.15, at); this.sound('impact_soft', k, 0.7, at);
        this.puff('break', face, 1.25, -o.nx, -o.nz, 0.8 * k);
        this.kick({ push: 0.1, up: -0.03, seconds: 0.25 });
        this.F.ctx.input.rumble?.(0.6 * k, 120);
        break;
      case 'bench':
        this.sound('impact_wood', 0.6 * k, 0.9, face); this.sound('body_fall', 0.6 * k, 1.2, at); this.sound('body_rustle', 1, 0.9, at);
        this.puff('scuff', at, 0, o.nx, o.nz, 0.8);
        this.kick({ up: -0.03, seconds: 0.2 });
        this.F.ctx.input.rumble?.(0.4 * k, 100);
        break;
      case 'curb':
        this.sound('body_rustle', 1, 0.9, at); this.sound('impact_soft', 0.6 * k, 1, at);
        this.puff('scuff', at, 0, o.nx, o.nz, 0.9);
        this.kick({ up: -0.02, seconds: 0.2 });
        this.F.ctx.input.rumble?.(0.35 * k, 90);
        break;
      case 'bin': {
        const q = o.prop, v = q ? tipAt(q) : 0;
        if (q && v && !q.down) this.F.ctx.services.propphys?.strike(q, { vx: o.nx * v, vz: o.nz * v });
        this.sound('body_rustle', 1, 1, at);
        this.F.ctx.input.rumble?.(0.4 * k, 100);
        break;
      }
      default: { const never: never = o.kind; void never; }
    }
  }

  reel(f: Foe, m: Move, r: Reeling): Reeling {
    if (!this.live || !this.able(f) || this.now < this.mineNext || (!m.heavy && m.force < 0.6)) return r;
    const me = this.F.player.position, o = this.around.ahead(me, r.dx, r.dz, MEET.wall.gap + Math.max(0.3, r.push + 0.1), !!m.heavy);
    if (!o || (o.prop && !tipAt(o.prop))) return r;
    if (o.kind === 'hood') o.kind = 'door'; else if (o.kind === 'bench') o.kind = 'curb';
    const far = o.kind === 'curb' ? r.push : Math.max(0, o.gap - MEET[o.kind].gap);
    const at = clamp(far / 4, 0.05, 0.2), len = r.len + (m.heavy ? 0.15 : 0.12);
    this.mineNext = this.now + MINE;
    this.side = -this.side;
    this.forget();
    this.mine = { kind: o.kind, dx: o.nx, dz: o.nz, top: o.top, gap: Math.max(0.2, o.gap - far), t: -0.05, at, len: len + 0.15, yaw: this.F.player.yaw, side: this.side, fade: 1, scale: this.F.pose?.scale ?? 1, k: 0.6 };
    this.minePlan = { o, dx: r.dx, dz: r.dz, far, at, fall: false, x: me.x, z: me.z };
    if (this.F.pose && !this.F.player.firstPerson) { this.mineWho = this.F.pose; show(this.mineWho, this.mine); }
    return { ...r, len: len + at * 0.5, push: far };
  }
  private forget() { if (this.mineWho) hide(this.mineWho); this.mineWho = this.mine = this.minePlan = undefined; }

  tick(dt: number) {
    this.now += dt;
    if (this.states.size) for (const [f, s] of this.states) {
      if (f.closed) { this.drop(s); this.states.delete(f); continue; }
      if (s.open > 0 && this.now >= s.until) s.open = 0;
      const B = s.pose, L = s.late;
      if (L?.fall) {
        if (f.freeze <= 0 && (L.at -= dt) <= 0) { s.late = undefined; if (L.o.prop) this.meet(L, f.position, false); else if (L.o.car) { this.sound('nudge_body', 0.8, 1, f.position); this.alarm.trip(L.o.car); } }
        continue;
      }
      if (!B) continue;
      if (f.state === 'stagger' && B.fade >= 1 && !Number.isNaN(s.face) && f.freeze <= 0) f.body.yaw = wrap(f.body.yaw + wrap(s.face - f.body.yaw) * Math.min(1, dt * 10));
      B.yaw = f.body.yaw;
      if (s.from) B.gap = left(s.from, f.position);
      if (f.freeze <= 0) {
        B.t += dt;
        if (L && B.t >= B.at) { s.late = undefined; this.meet(L, f.position, false); }
      }
      if (f.state !== 'stagger' || (B.t - (s.held ?? 0) > 0.1 && f.t + 0.1 < B.t - (s.held ?? 0))) B.fade -= dt * 6;
      if (B.t > B.at + B.len || B.fade <= 0) { this.drop(s); s.late = undefined; }
    }
    const B = this.mine;
    if (B) {
      B.t += dt; B.yaw = this.F.player.yaw;
      if (this.minePlan && B.t >= B.at) { this.meet(this.minePlan, this.F.player.position, true); this.minePlan = undefined; }
      if (B.t > 0.15 && this.F.melee.action !== 'hurt') B.fade -= dt * 6;
      if (B.t > B.at + B.len || B.fade <= 0) this.forget();
    }
  }

  ended(f: Foe) {
    const s = this.states.get(f);
    if (s) { s.open = 0; s.plan = undefined; }
    if (this.F.foes.every((o) => o === f || o.ended)) this.forget();
  }
}
