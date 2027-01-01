import { allowed } from '../peaceful-cabby/index.ts';
import type { XZ } from '../../../core/data.ts';
import type { Anim } from '../../characters/api.ts';
import { beHeard } from '../../hud/njack/heard.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { dist } from '../graph.ts';
import { atDoor, curbSide, wayOff, type Way } from './spots.ts';
import { after, attempt, beside, clamp, frame, reeling, watchOver, xz, type World } from './world.ts';

const HOLD = 3;
const OUT = 5;
const WALK = 28;
const TURN = 0.25;

export interface Parting {
  a: Actor;
  k: number;
  to?: XZ;
  gesture?: Anim;
  pace: number;
  run?: boolean;
  line?: string;
  lag: number;
}

type Stage = 'wait' | 'out' | 'step' | 'bye' | 'walk' | 'gone';

export function sendOff(a: Actor, o: { to?: XZ; delay?: number; speed?: number; run?: boolean } = {}) {
  if (a.state === 'removed') return;
  attempt(() => { if (a.dismiss) after(a.dismiss(o), () => {}); else a.remove(); }, undefined);
}

export function call(a: Actor, text: string) {
  if (!allowed(text)) return;
  if (a.ped?.position) beHeard(a.ped.position);
  a.say(text);
}

class Goer {
  stage: Stage = 'wait';
  t = 0;
  readonly p: Parting;
  private w: World;
  private car: Vehicle | null;
  private side?: XZ;
  private way?: Way;
  private until = 0;
  private unseen = 0;
  private look = 0;
  private g: Anim = 'wave';
  private len = 0;
  private waved = false;

  constructor(w: World, p: Parting, side?: XZ) {
    this.w = w; this.p = p; this.side = side;
    this.car = p.a.vehicle ?? null;
    p.a.lookAt?.(null);
    if (!this.car) p.a.stop();
  }

  get inside() { return this.stage === 'wait' || this.stage === 'out'; }

  private then(q: Promise<boolean> | undefined, f: () => void) {
    const stage = this.stage;
    after(q, () => { if (this.stage === stage) f(); });
  }

  private go(s: Stage, until = 0) { this.stage = s; this.t = 0; this.until = until; }

  climb() {
    const a = this.p.a;
    if (!a.vehicle) { this.outside(); return; }
    if (!a.exit) { this.finish(); return; }
    this.go('out');
    if (this.car && this.p.k === 0) this.w.sound('car_door_open', this.car, 0.6);
    this.then(a.exit({ toward: this.side }), () => this.outside());
  }

  private speak() { const l = this.p.line; this.p.line = undefined; if (l) call(this.p.a, l); }

  private outside() {
    const { a, gesture } = this.p, car = this.car;
    if (a.state === 'removed') { this.go('gone'); return; }
    if (car && this.stage === 'out') this.w.sound('car_door', car, this.p.k ? 0.45 : 0.7);
    this.speak();
    if (!gesture || reeling(a)) { this.setOff(); return; }
    a.play('idle');
    if (car && this.w.exists(car) && a.walkAlong) {
      const f = frame(car, a.position.x, a.position.z), r = Math.sign(f.r || 1) * Math.max(Math.abs(f.r) + 0.7, (car.size?.x ?? 1.9) / 2 + 1.3);
      const q = beside(car, r, f.b + (f.b < 0 ? -0.2 : 0.6));
      if ((a.open?.(q[0], q[1], 0.3) ?? true) && !this.w.sites?.blocked(q, 0.3)) {
        this.go('step', 1);
        this.then(a.walkAlong(q, { speed: 1.5, within: 0.3 }), () => this.wave());
        return;
      }
    }
    this.wave();
  }

  private wave() {
    const { a, gesture } = this.p;
    if (a.state === 'walk') a.stop();
    a.face(this.w.here());
    a.play('idle');
    this.g = this.w.anim(gesture!, 'wave');
    this.len = this.w.length(this.g, 1.5, 1.9);
    this.waved = false;
    this.go('bye', TURN + this.len + 0.1);
  }

  private plan() {
    const { a, to, k, run } = this.p;
    if (!this.way && to && !run && !reeling(a)) this.way = wayOff(this.w, xz(a), to, a, k);
    return this.way;
  }

  private setOff() {
    const { a, k, pace } = this.p;
    if (a.state === 'removed') { this.go('gone'); return; }
    const way = reeling(a) ? undefined : this.plan();
    if (!way) { this.finish(); return; }
    const speed = clamp(Math.max(pace, dist(xz(a), way.at) / 20), pace, Math.max(pace, 2.2));
    this.go('walk', WALK);
    after(a.walkTo(way.at, { speed, within: way.door ? 0.35 : 1.5 + k }), () => { if (this.stage === 'walk') this.finish(); });
  }

  alone() {
    if (this.stage === 'gone') return;
    const { a, gesture, pace, run, lag } = this.p;
    if (a.vehicle) {
      if (!a.exit) { this.finish(); return; }
      this.go('gone');
      after(a.exit({ toward: this.side }), () => {
        if (a.vehicle) { sendOff(a, { speed: pace }); return; }
        this.stage = 'out'; this.alone();
      });
      return;
    }
    if (this.stage === 'walk') { this.finish(); return; }
    if (a.state === 'removed') { this.go('gone'); return; }
    if (this.car && this.stage === 'out') this.w.sound('car_door', this.car, 0.6);
    this.speak();
    const way = this.plan();
    let delay = 0;
    if (gesture && !this.waved && !reeling(a)) {
      const g = this.w.anim(gesture, 'wave');
      delay = this.w.length(g, 1.5, 1.9);
      a.face(this.w.here()); a.play('idle'); a.play(g, delay);
    }
    this.go('gone');
    sendOff(a, { delay: delay + (way ? 0 : lag), ...(way?.door ? { to: way.at } : {}), ...(run ? { run } : { speed: Math.max(1.5, pace) }) });
  }

  finish() {
    if (this.stage === 'gone') return;
    const { a, pace, run } = this.p, way = this.way;
    this.go('gone');
    if (a.state === 'removed') return;
    this.speak();
    const inside = way?.door && dist(xz(a), way.at) < 2.5 && atDoor(this.w, xz(a));
    sendOff(a, { ...(inside ? { to: way!.at } : {}), ...(run ? { run } : { speed: Math.max(1.5, pace) }) });
  }

  tick(dt: number): boolean {
    const a = this.p.a;
    if (a.state === 'removed') { this.stage = 'gone'; return false; }
    this.t += dt;
    switch (this.stage) {
      case 'wait':
        if (!a.vehicle) this.outside();
        else if (this.t >= this.p.lag || Math.abs(a.vehicle.speed) > 2) this.climb();
        return true;
      case 'out':
        if (!a.vehicle) this.outside();
        else if (this.t > OUT) { after(a.exit?.({ instant: true }), () => {}); if (a.vehicle) this.finish(); else this.outside(); }
        return true;
      case 'step':
        if (reeling(a)) this.finish(); else if (this.t > this.until) this.wave();
        return true;
      case 'bye':
        if (reeling(a)) this.finish();
        else if (this.t > this.until) { a.play('idle'); this.setOff(); }
        else if (!this.waved && this.t >= TURN) { this.waved = true; a.play(this.g, this.len); }
        return true;
      case 'walk': {
        if ((this.look -= dt) <= 0) { this.look = 0.4; this.unseen = this.w.seen(a.position, 100) ? 0 : this.unseen + 0.4; }
        const far = dist(xz(a), this.w.here());
        if (this.t > this.until || far > 110 || (this.unseen >= 1.2 && far > 12)) this.finish();
        return true;
      }
      case 'gone': return false;
      default: { const never: never = this.stage; void never; return false; }
    }
  }
}

export interface Exit {
  readonly busy: boolean;
  tick(dt: number): void;
  say(text: string): boolean;
}

const SILENT = 1.5;

export function leaveAll(w: World, party: Parting[], to?: XZ): Exit {
  const car = party.find((p) => p.a.vehicle)?.a.vehicle ?? null;
  const side = car ? curbSide(w, car, to) : undefined;
  let t = 0, quiet = 0;
  const near = (p: Parting) => { const s = p.a.cabinSeat; return s && car && side ? ((frame(car, side[0], side[1]).r > 0) === (s.side === 'right') ? 0 : 1) : 0; };
  const goers = [...party].sort((a, b) => near(a) - near(b) || a.k - b.k).map((p, i) => new Goer(w, { ...p, lag: p.a.vehicle ? i * 0.3 : p.lag }, side));
  const alone = () => { for (const g of goers) attempt(() => g.alone(), undefined); };
  const watched = watchOver(w.ctx, (dt) => {
    if (goers.every((g) => g.stage === 'gone')) return false;
    if ((quiet += dt) < SILENT) return true;
    alone(); return false;
  });
  if (!watched) alone();
  else for (const g of goers) attempt(() => {
    if (!g.p.a.vehicle) g.tick(0);
    else if (g.p.lag <= 0) g.climb();
  }, undefined);

  return {
    get busy() { return t < HOLD && goers.some((g) => g.inside); },
    tick(dt) {
      quiet = 0; t += dt;
      for (const g of goers) {
        if (g.stage === 'gone') continue;
        try { g.tick(dt); } catch (e) { console.warn('[cabby] riders', e); attempt(() => g.finish(), undefined); }
      }
    },
    say(text) {
      const g = goers.find((q) => q.p.k === 0) ?? goers[0];
      if (!g || g.stage === 'gone' || g.p.a.state === 'removed') return false;
      if (g.inside) g.p.line = text; else call(g.p.a, text);
      return true;
    },
  };
}
