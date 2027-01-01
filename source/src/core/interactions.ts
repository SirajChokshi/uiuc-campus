import { lend } from './keys/keys-world/lend.ts';
import type { Facing } from './nprompt/facing.ts';
import type { Action, Input } from './input.ts';
import { Spares } from './nprompt/spare.ts';
import { everyPrompt, keepPeaceful, peaceStep, promptSet, type RoughMark } from './peaceful-keys/block.ts';
import { guardTheft, theftBlocked } from './peaceful-theft/guard.ts';
import type { Mission } from './peaceful-theft/missions.ts';
import type { V3 } from './physics.ts';
import type { Reach, ReachOpts } from './reach.ts';
import { Steps } from './step-recovery.ts';

export interface Interaction {
  label: string | (() => string);
  at: V3 | (() => V3) | null;
  radius?: number;
  action?: Action;
  priority?: number;
  enabled?: () => boolean;
  reach?: ReachOpts | false;
  theft?: boolean | (() => boolean);
  play?: boolean;
  rough?: RoughMark;
  mission?: string | Mission | (() => string | Mission | null | undefined);
  run: () => void;
}

export interface ActivePrompt { action: Action; label: string; item: Interaction }

 
const AREA = 10, SPOT = 8;
const LOOSE = new Map<number, ReachOpts>(), FLAT = { x: 0, y: 0, z: 0 };
const STILL = 0.2, HOLD = 30;

interface Judged { ax: number; ay: number; az: number; bx: number; by: number; bz: number; until: number; ok: boolean }

export class Interactions {
  private spares = new Spares();
  private items = promptSet();
  active: ActivePrompt[] = [];
  withheld = false;
  using: ActivePrompt | null = null;
  reach: Reach | null = null;
  private judged = new WeakMap<object, Judged>();
  private tick = 0;

  reaches(from: V3, to: V3, o?: ReachOpts, key?: object): boolean {
    if (!this.reach) return true;
    if (!key) return this.reach.clear(from, to, o);
    let j = this.judged.get(key);
    if (j && this.tick < j.until && Math.abs(from.x - j.ax) + Math.abs(from.z - j.az) + Math.abs(from.y - j.ay) < STILL
      && Math.abs(to.x - j.bx) + Math.abs(to.z - j.bz) + Math.abs(to.y - j.by) < STILL) return j.ok;
    if (!j) this.judged.set(key, (j = { ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, until: 0, ok: true }));
    j.ax = from.x; j.ay = from.y; j.az = from.z; j.bx = to.x; j.by = to.y; j.bz = to.z;
    j.until = this.tick + HOLD; j.ok = this.reach.clear(from, to, o);
    return j.ok;
  }

  reachesSpot(from: V3, x: number, z: number, radius: number, key: object): boolean {
    if (!this.reach || radius > SPOT) return true;
    let o = LOOSE.get(radius);
    if (!o) LOOSE.set(radius, (o = { loose: radius }));
    FLAT.x = x; FLAT.y = from.y; FLAT.z = z;
    return this.reaches(from, FLAT, o, key);
  }

  near(x: number, z: number, r: number): Interaction[] {
    const out: Interaction[] = [];
    for (const i of this.items) {
      if (!i.at) continue;
      try { const p = typeof i.at === 'function' ? i.at() : i.at; if (Math.hypot(p.x - x, p.z - z) <= r && (!i.enabled || i.enabled()) && !theftBlocked(i)) out.push(i); } catch {   }
    }
    return out;
  }

  add(i: Interaction): () => void {
    guardTheft(i); this.items.add(i); this.spares.add(i);
    return () => { this.spares.delete(i); return this.items.delete(i); };
  }

  at(at: V3): Interaction | undefined {
    for (const i of this.items) if (i.at === at && !theftBlocked(i)) return i;
  }
  withhold: ((i: Interaction) => boolean) | null = null;

  failed: ((e: unknown) => void) | null = null;
  private broken = new WeakSet<Interaction>();

  private fail(item: Interaction, e: unknown) {
    if (!this.failed) throw e;
    if (this.broken.has(item)) return;
    this.broken.add(item);
    this.failed(e);
  }

  private offer(item: Interaction, pos: V3, best: Map<Action, { item: Interaction; score: number }>) {
    let d = 0, p: V3 | null = null;
    if (item.at) {
      p = typeof item.at === 'function' ? item.at() : item.at;
      d = Math.hypot(p.x - pos.x, p.z - pos.z);
      if (d > (item.radius ?? 2.5) || Math.abs(p.y - pos.y) > 2.5) return;
    }
    if (item.enabled && !item.enabled()) return;
    if (theftBlocked(item)) return;
    if (this.withhold?.(item)) return;
    const a = item.action ?? 'interact', score = (item.priority ?? 0) * 100 - d;
    if (score <= (best.get(a)?.score ?? -Infinity)) return;
    if (p && this.reach && item.reach !== false && (item.reach || (item.radius ?? 2.5) <= AREA) && !this.reaches(pos, p, item.reach || undefined, item)) return;
    best.set(a, { item, score });
  }

  private steps: Steps | null = null;
  private get guard() { return this.failed ? (this.steps ??= new Steps((_, e) => this.failed?.(e))) : null; }

  update(pos: V3, input: Input) {
    if (!this.failed) { this.choose(pos, input); return; }
    this.guard!.pass(1 / 60);
    let done = false;
    try { this.choose(pos, input); done = true; } finally {
      if (!done) for (const p of this.active) input.forget(p.action);
    }
  }

  private choose(pos: V3, input: Input) {
    const best = new Map<Action, { item: Interaction; score: number }>(), g = this.guard;
    this.tick++;
    peaceStep();
    for (const item of everyPrompt(this.items)) {
      try { this.offer(item, pos, best); } catch (e) { this.fail(item, e); }
    }
    if (!g) this.facing?.choose(this.items, best, pos, this);
    else if (this.facing && g.due('facing')) try { this.facing.choose(this.items, best, pos, this); } catch (e) { g.fail('facing', e); }
    this.active = [];
    for (const [action, { item }] of best) {
      try {
        if (theftBlocked(item)) continue;
        guardTheft(item);
        this.active.push({ action, item, label: typeof item.label === 'function' ? item.label() : item.label });
      } catch (e) { this.fail(item, e); }
    }
    if (!g) this.active = this.spares.tidy(this.active, best, pos, this);
    else if (g.due('spares')) try { this.active = this.spares.tidy(this.active, best, pos, this); } catch (e) { g.fail('spares', e); }
    this.active = keepPeaceful(this.active);
    if (this.withheld) { input.forget('interact'); return; }
    if (input.controls) lend(this.active, input);
    for (const p of this.active) if (!this.withheld && input.pressed(p.action) && !theftBlocked(p.item)) {
      this.using = p;
      let ran = false;
      try { p.item.run(); ran = true; } catch (e) { this.fail(p.item, e); } finally {
        this.using = null;
        if (!ran && this.failed) input.forget(p.action);
      }
    }
  }

  facing: Facing | null = null;
}
