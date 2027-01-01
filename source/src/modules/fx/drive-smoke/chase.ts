
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { damageReport } from '../../vehicles/wreck/api.ts';
import { chaseOf, chaseSmokes, chaseWear, type Chase } from '../../vehicles/wreck/limp/chase.ts';
import { clamp01, ramp } from '../driving/model.ts';
import type { Emit } from '../effects.ts';
import { CELL, STAGE, chaseDamage, vent, ventOf, type Vent } from './model.ts';

interface Opts { feedback?: boolean; showDamage?: boolean }
interface Service { list?: Map<Vehicle, { opts?: Opts }> }
interface Lives { life?: { lives?: { get?(v: Vehicle): { rules?: { floor?: number } | null } | undefined } } }

export const SPARED = 0.82;
export const SETTLE = 4;
const AGAIN = 5;

const steamMass = (k: number) => 0.5 + 2 * k;
const smokeMass = (k: number) => 4 + 22 * k * k;
const STEAM = 1.4, GREY = 5.3, DARK = 13.5;

export const weightOf = (o: Vent) => (o.steam > 0 ? (4 + 9 * o.steam) * 0.8 * steamMass(o.steam) : 0) + (o.smoke > 0 ? (6 + 7 * o.smoke) * 0.9 * smokeMass(o.smoke) : 0);

const copy = (a: Vent, b: Vent) => { b.steam = a.steam; b.smoke = a.smoke; b.shade = a.shade; b.lick = a.lick; b.pipe = a.pipe; b.leak = a.leak; b.arc = a.arc; return b; };

export const plume = { want: 0, drawn: 0 };
export function chasePlume(integrity: number, health: number, electric: boolean, thin = 1) {
  const i = clamp01(integrity), hp = health / 100, cold = hp >= 0.5;
  const steam = electric ? 0 : ramp(0.85, 0.55, i) * (1 - ramp(0.45, 0.25, i));
  const grey = ramp(electric ? 0.8 : 0.62, 0.4, i) * (1 - ramp(0.3, 0.12, i)), dark = ramp(0.35, 0.05, i);
  const hadSteam = electric || cold ? 0 : (0.5 + 0.5 * ramp(0.5, 0.42, hp)) * (1 - ramp(0.36, 0.2, hp));
  const had = cold || (!electric && hp > 0.44) ? 0 : 0.3 + 0.7 * ramp(0.45, 0.05, hp);
  const s = 8.8 * STEAM * thin, g = 8 * GREY * thin, d = 12 * DARK * thin;
  plume.want = s * steam + g * grey + d * dark;
  plume.drawn = s * top(steam, hadSteam) + g * top(grey, had) + d * top(dark, had * ramp(0.4, 0.15, hp));
  return plume;
}
const top = (w: number, h: number) => Math.max(w * 0.35, w - h * 0.8);

function lookOf(integrity: number, electric: boolean, out: Vent) {
  ventOf(chaseDamage(integrity, electric), electric, false, out);
  out.lick = out.pipe = 0;
  if (!electric) out.steam = Math.min(out.steam, ramp(0.85, 0.55, integrity));
  return out;
}

const own = vent(), look = vent();

export class Bond {
  k: Chase | null = null;
  brought = 0;
  from = 100;
  draws = true; marks = true;
  hunted = false;
  down = 0;
  left = 100;
  shown = 0;
  readonly was = vent();
  seen = -9;
  ease = 0;
}

interface Stream { kind: string; at: V3 | (() => V3 | null); o: Emit; left: number; dead: boolean }

export class Bonds {
  private ctx: Ctx;
  private of = new WeakMap<Vehicle, Bond>();
  private any = false;
  private scales = new WeakMap<Emit, number>();

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    const bus = ctx.events as unknown as { on?(name: string, fn: (e: { target: Vehicle; takedown?: Chase }) => void): unknown } | undefined;
    bus?.on?.('takedown:engaged', (e) => { if (e?.target) this.begin(e.target, e.takedown ?? chaseOf(ctx, e.target)); });
    bus?.on?.('takedown:released', (e) => { const b = e?.target && this.of.get(e.target); if (b?.k) this.end(e.target, b); });
  }

  private begin(v: Vehicle, k: Chase | null) {
    const old = this.of.get(v), b = old ?? new Bond();
    const brought = v.health < 99.5 ? damageReport(v)?.engine ?? 0 : 0;
    const kept = !!old && old.marks && v.health <= old.left + 1 && v.health >= old.left - AGAIN;
    b.brought = kept ? this.rest(old, brought) : brought;
    this.of.set(v, b); this.any = true;
    const list = (this.ctx.services as { takedown?: Service }).takedown?.list, o = list instanceof Map ? list.get(v)?.opts : undefined;
    b.from = kept ? Infinity : v.health;
    b.k = k; b.draws = o?.feedback !== false; b.marks = o?.showDamage !== false;
    b.hunted = v.driver === 'player'; b.down = 0; b.ease = 0; b.shown = 0; b.seen = -9;
    return b;
  }

  private end(v: Vehicle, b: Bond) {
    b.k = null; b.left = v.health; b.ease = SETTLE;
    if (v.health >= b.from - 1) b.marks = false;
  }

  find(v: Vehicle, k: Chase | null): Bond | null {
    let b = this.any ? this.of.get(v) : undefined;
    if (k) {
      if (!b || b.k !== k) { b = this.begin(v, k); b.draws = chaseSmokes(this.ctx, v); if (k.integrity < 0.999) b.brought = 0; }
      return b;
    }
    if (!b) return null;
    if (b.k) this.end(v, b);
    if (v.health > b.left + 1 || v.health < b.left - AGAIN || (!b.marks && b.ease <= 0)) { this.of.delete(v); return null; }
    return b;
  }

  damage(b: Bond | null, v: Vehicle, engine: number, ev: boolean) {
    if (!b) return engine > CELL.flames && spared(this.ctx, v) ? SPARED : engine;
    if (b.k) return Math.max(chaseDamage(chaseWear(b.k), ev), Math.min(engine, SPARED), Math.min(b.brought, SPARED));
    const d = this.rest(b, engine);
    return b.ease > 0 && b.shown > 0 && d < STAGE.steam ? STAGE.steam : d;
  }

  private rest(b: Bond, engine: number) { return b.marks ? Math.min(engine, Math.max(SPARED, b.brought)) : engine; }

  share(b: Bond, v: Vehicle, engine: number, health: number, ev: boolean, scale: number, now: number, dt: number, o: Vent) {
    const leak = o.leak, k = b.k;
    if (!k) {
      if (b.ease <= 0) return 1;
      ventOf(this.rest(b, engine), ev, false, o);
      if (now - b.seen > 1) { b.ease = 0; return 1; }
      b.seen = now; b.ease -= dt;
      const to = weightOf(o) * scale, t = 1 - clamp01(b.ease / SETTLE), w = b.shown + (to - b.shown) * t * t * (3 - 2 * t);
      if (to <= 0 || (t < 0.5 && b.shown > to * 1.5)) { const pipe = o.pipe; copy(b.was, o); o.pipe = pipe; o.leak = leak; o.lick = 0; }
      const full = weightOf(o) * scale;
      return full > 0 ? Math.min(1.5, w / full) : 0;
    }
    const i = chaseWear(k);
    if (k.down) b.down += dt; else b.down = 0;
    if (v.driver === 'player') b.hunted = true;
    o.lick = 0;
    let share = 1, drawn = 0;
    if (b.draws) {
      const fade = 1 - clamp01((b.down - 8) / 6);
      const P = chasePlume(i, health, ev, b.hunted ? 0.7 : 1);
      drawn = P.drawn * fade;
      ventOf(Math.min(b.marks ? b.brought : engine, SPARED), ev, false, own);
      own.lick = 0;
      const mine = weightOf(own) * scale;
      lookOf(i, ev, look);
      let goal = Math.max(P.want, mine);
      if (fade < 1) {
        ventOf(this.rest(b, engine), ev, false, o);
        goal += (weightOf(o) * scale - goal) * (1 - fade);
      } else copy(mine >= P.want || weightOf(look) <= 0 ? own : look, o);
      o.lick = 0; o.leak = leak;
      const full = weightOf(o) * scale, need = goal - drawn;
      share = full > 0 && need > full * 0.08 ? Math.min(1, need / full) : 0;
      o.pipe *= share;
      if (share <= 0) o.steam = o.smoke = o.arc = 0;
    }
    const full = weightOf(o) * scale;
    b.shown = drawn + full * share; b.seen = now;
    if (full > 0) copy(o, b.was); else lookOf(i, ev, b.was);
    return share;
  }

  clear(streams: readonly Stream[], v: Vehicle, clear: number, lx: number, lz: number) {
    for (let n = 0; n < streams.length; n++) {
      const e = streams[n], o = e.o;
      if (e.dead || (e.kind !== 'smoke' && e.kind !== 'steam') || e.left !== Infinity || typeof e.at !== 'function' || !o.velocity || !o.dir) continue;
      let was = this.scales.get(o);
      if (was === undefined && clear <= 0) continue;
      const p = e.at();
      if (!p) continue;
      const x = p.x - v.position.x, z = p.z - v.position.z, c = Math.cos(v.yaw), s = Math.sin(v.yaw);
      if (Math.abs(x * c - z * s) > v.size.x / 2 || Math.abs(x * s + z * c) > v.size.z / 2 + 0.5) continue;
      if (was === undefined) this.scales.set(o, (was = o.scale ?? 1));
      o.alpha = 1 - 0.25 * clear; o.linger = 1 - 0.35 * clear; o.scale = was * (1 - 0.1 * clear);
      o.dir.x = lx * 0.9 * clear; o.dir.y = 1; o.dir.z = lz * 0.9 * clear;
    }
  }
}

function spared(ctx: Ctx, v: Vehicle) {
  const lives = (ctx.services?.vehicles as unknown as Lives | undefined)?.life?.lives;
  return typeof lives?.get === 'function' && (lives.get(v)?.rules?.floor ?? 0) > 0;
}
