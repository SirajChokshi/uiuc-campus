import type { V3 } from '../../../core/physics.ts';
import type { Ctx, GameEvents } from '../../../core/types.ts';
import type { CameraAccent, PlayerService } from '../api.ts';
import type { Fighter, MeleeOutcome, MeleePuff as Puff } from '../melee/api.ts';
import { clamp, type Move } from '../melee/rules.ts';
import { heftOf } from '../entry-recoil/heft.ts';
import { comfort } from '../nsave/calm.ts';

type Hit = GameEvents['melee:hit'];
type Body = Fighter & { freeze?: number; t?: number; closed?: boolean; releaseOnKo?: boolean; way?: string; lands?: number; doll?: { info(c: 'knockdown_back'): { timing?: unknown } | undefined } };

const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
export const still = () => !comfort.shake || !!reduced?.matches;

export const LONGEST = 0.18;

export function holdFor(m: Move, o: MeleeOutcome, mine: boolean, counter: boolean, broke = false) {
  const f = clamp(m.force, 0, 1);
  if (o === 'blocked') return mine ? 0.035 + f * 0.02 : 0.045 + f * 0.03;

  let s = clamp(m.stop, 0.03, 0.13) * (mine ? 1 : 0.85) * (o !== 'stagger' ? 1 : m.heavy ? 1.1 : 0.8 + 0.3 * heftOf(m));
  if (counter) s += 0.035;
  if (broke) s = Math.max(s + 0.03, 0.12);
  if (o === 'knockdown') s = Math.max(s + 0.03, 0.12);
  if (o === 'ko') s = Math.max(s + 0.06, 0.16);
  return Math.min(LONGEST, s);
}

export function carry(m: Move, dx: number, dz: number): V3 {
  const x = dx - dz * m.across * 1.3, z = dz + dx * m.across * 1.3, n = Math.hypot(x, z) || 1;
  const y = m.name === 'uppercut' ? 0.8 : m.name === 'overhand' || (m.name === 'hook' && m.heavy) ? -0.5 : m.zone === 'body' ? -0.3 : 0;
  return { x: x / n, y, z: z / n };
}

export function kickFor(o: MeleeOutcome, k: number, mine: boolean, d: V3, yaw: number, counter = false, broke = false): CameraAccent {
  const right = d.x * Math.cos(yaw) - d.z * Math.sin(yaw), fwd = -d.x * Math.sin(yaw) - d.z * Math.cos(yaw);
  if (o === 'blocked') {
    const w = 0.5 + k;
    return mine ? { push: -0.05 * w, side: -right * 0.025 * w, seconds: 0.14 } : { push: -0.06 * w, side: right * 0.04 * w, nod: -0.008 * w, fov: 0.6, seconds: 0.16 };
  }
  const down = o !== 'stagger', graded = k < 0.7 ? k * (0.55 + 0.6 * k) : k * 1.2, w = Math.min(1.5, graded + (counter ? 0.25 : 0) + (broke ? 0.35 : 0) + (o === 'ko' ? 0.35 : 0));
  const lift = d.y || -0.3;
  if (mine) return { push: 0.04 * w + 0.12 * w * fwd, side: right * 0.11 * w, up: lift * 0.05 * w, nod: lift * 0.03 * w, fov: (broke ? 2 : -1.8) * w, seconds: down ? 0.4 : 0.16 + 0.12 * Math.min(1, w) };
  return { push: -0.08 * w + 0.1 * w * fwd, side: right * 0.13 * w, up: lift * 0.05 * w, nod: (d.y || 0.5) * 0.035 * w, fov: (broke ? 3 : 1.6) * w, seconds: broke ? 0.45 : 0.2 + 0.12 * w };
}

export const SLOW = 0.5, SLOWEST = 0.4;
export const slowRate = (t: number) => (t >= SLOW ? 1 : SLOWEST + (1 - SLOWEST) * clamp((t - SLOW * 0.4) / (SLOW * 0.6), 0, 1));
export const SLOW_COST = SLOW * (1 - SLOWEST) * 0.7;
const FALL = 0.48;
const BACK = 0.32;
const fallOf = (f: Body | null) => (f?.lands ? f.lands - 0.02 : f?.way === 'back' && f.doll && !f.doll.info('knockdown_back')?.timing ? BACK : FALL);

export class Impact {
  private ctx: Ctx;
  private P: PlayerService;
  private last: Hit | null = null;
  private fallen: Body | null = null;
  private slow: { f: Body; t: number } | null = null;
  private falls: { at: V3; f: Body | null; t: number; fall: number; dx: number; dz: number; k: number }[] = [];
  private held = 0;
  readonly felt = { counter: false, broke: false, fought: false };

  constructor(ctx: Ctx, p: PlayerService) {
    this.ctx = ctx; this.P = p;
    const on = ctx.events.on.bind(ctx.events);
    on('melee:hit', (e) => { this.last = e; this.fallen = (e.fighter as Body | undefined) ?? null; this.held = 0; });
    on('melee:slip', (e) => { if (e.fighter) this.slip(e); });
    on('melee:dodge', (e) => this.puff('scuff', this.P.position, -(e.dirX || 0), 0, -(e.dirZ || 0), 0.4));
    on('player:died', () => this.clear());
    on('player:teleport', () => this.clear());
  }

  private told(o: MeleeOutcome, mine: boolean) {
    const e = this.last;
    return e && e.outcome === o && (e.by === 'player') === mine ? e : null;
  }

  stop(m: Move, o: MeleeOutcome, mine: boolean, counter: boolean, was: number) {
    if (!(was > 0)) return was;
    const e = this.told(o, mine);
    if (mine && e && !e.fighter && o === 'ko') return (this.held = was);
    return (this.held = holdFor(m, o, mine, counter, !!(e?.brokeGuard || e?.guardBroken)));
  }

  hit(m: Move, o: MeleeOutcome, k: number, mine: boolean, at: V3, dx: number, dz: number) {
    const e = this.told(o, mine);
    const counter = !!e?.counter, broke = !!(e?.brokeGuard || e?.guardBroken), d = carry(m, dx, dz);
    Object.assign(this.felt, { counter, broke, fought: !!e?.fighter });
    this.kick(kickFor(o, k, mine, d, this.P.cameraYaw ?? 0, counter, broke));
    const kind: Puff = o === 'blocked' ? 'block' : o !== 'stagger' ? 'down' : broke ? 'break' : counter ? 'counter' : 'hit';
    if (mine || !this.P.firstPerson) this.puff(kind, at, d.x, d.y, d.z, o === 'ko' ? 1 : o === 'knockdown' ? 0.7 : kind === 'hit' ? (m.heavy ? k : k * 0.7) : k);
    if (e?.fighter && mine && o === 'ko') this.puff('break', at, d.x, d.y, d.z, 1);
    const feet = mine ? (e?.fighter ?? e?.ped)?.position : this.P.position;
    if (feet && o === 'stagger' && (m.heavy || broke || counter)) this.puff('scuff', feet, d.x, 0, d.z, 0.6);
    else if (feet && o === 'blocked' && m.heavy) this.puff('scuff', feet, dx, 0, dz, 0.4);
  }

  private slip(e: GameEvents['melee:slip']) {
    this.puff('slip', e, e.dirX, 0, e.dirZ, 0.5);
    this.puff('scuff', e.fighter.position, -e.dirX, 0, -e.dirZ, 0.5);
    const yaw = this.P.cameraYaw ?? 0, right = e.dirX * Math.cos(yaw) - e.dirZ * Math.sin(yaw);
    this.kick({ side: right * 0.04, push: 0.04, seconds: 0.3 });
  }

  fell(at: V3, ko: boolean) {
    const e = this.fallen;
    const f = e && e.position === at ? e : null, me = this.P.position, dx = at.x - me.x, dz = at.z - me.z, n = Math.hypot(dx, dz) || 1;
    this.fallen = null;
    const fall = fallOf(f);
    let late = Math.max(0, this.held - 0.1) + fall - FALL;
    if (ko && f && !f.releaseOnKo && !still() && this.P.melee?.hostile.every((o) => o === f)) { this.slow = { f, t: 0 }; late += SLOW_COST; this.kick({ push: 0.3, fov: -4, seconds: 1.1 }); }
    this.ctx.events.emit('melee:fall', { late });
    this.falls.push({ at, f, t: this.held + fall, fall, dx: dx / n, dz: dz / n, k: ko ? 1 : 0.6 });
    return late;
  }

  tick(dt: number) {
    const s = this.slow;
    if (s) {
      if ((s.f.freeze ?? 0) <= 0 || s.t > 0) s.t += dt;
      if (s.t >= SLOW || s.f.closed || s.f.state !== 'out' || this.P.melee?.hostile.length) this.slow = null;
      else if (s.t > 0) s.f.freeze = dt * (1 - slowRate(s.t));
    }
    for (let i = this.falls.length - 1; i >= 0; i--) {
      const F = this.falls[i];
      F.t -= dt;
      const due = F.f && typeof F.f.t === 'number' && !F.f.closed && (F.f.state === 'down' || F.f.state === 'out') ? F.f.t >= F.fall || F.t < -1 : F.t <= 0;
      if (!due) continue;
      this.falls.splice(i, 1);
      this.puff('land', F.at, F.dx, 0, F.dz, F.k);
      if (F.k >= 1) {
        this.kick({ up: -0.07, nod: -0.02, push: -0.1, seconds: 0.45 });
        if (F.f) this.puff('scuff', { x: F.at.x + F.dx * 0.7, y: F.at.y, z: F.at.z + F.dz * 0.7 }, F.dx, 0, F.dz, 1);
      }
    }
  }

  clear() { this.slow = null; this.falls.length = 0; this.last = this.fallen = null; }

  kick(a: CameraAccent) {
    if (still()) return;
    this.P.cameraAccent?.(this.P.firstPerson ? { ...a, strength: 0.5 } : a);
  }
  private puff(kind: Puff, at: V3, dx: number, dy: number, dz: number, k: number) { this.ctx.events.emit('melee:puff', { kind, x: at.x, y: at.y, z: at.z, dirX: dx, dirY: dy, dirZ: dz, strength: k }); }
}
