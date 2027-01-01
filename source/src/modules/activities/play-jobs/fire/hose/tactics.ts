import { COOL, type Bar } from '../../../packs/jobs/panel.ts';
import { RANGE, type Crew, type Spot } from '../api.ts';
import { dropCarriedHold } from '../hard-play-speed/carryover.ts';
import { across, apart, eyeOf, fallback, lookedAt, step } from './aim.ts';
import { FAR, MOST_BESIDE, SPREAD, WIDE_THIRST, splash, strength, type Nozzle } from './water.ts';

const tried = new WeakMap<object, { switched: boolean; turned: boolean }>();

export class Tactics {
  private crew: Crew;
  private held: Spot | null = null;
  private chosen = false;
  nozzle: Nozzle = 'jet';
  beside: Spot[] = [];
  private row: Spot[] = [];
  private sinceStep = 9;
  private sinceWheel = 9;
  private swept = 0;
  private looking = 0;
  private push = 0;
  private repeat = 0;
  private puff = 0;
  private idle = 0;
  private known: { switched: boolean; turned: boolean };

  constructor(crew: Crew) {
    this.crew = crew;
    const key = crew.shift ?? crew;
    this.known = tried.get(key) ?? { switched: false, turned: false };
    tried.set(key, this.known);
    dropCarriedHold(crew.ctx, crew.ride, crew.shift?.s);
  }

  range() { return RANGE; }

  get picked() { return this.chosen; }

  lock(s: Spot | null) { this.take(s, !!s); }

  private take(s: Spot | null, chosen: boolean) { this.held = s; this.chosen = chosen; this.looking = 0; this.swept = 0; }
  private open() { return this.crew.spots.filter((s) => s && s.dist <= this.range() && this.crew.sim.targetable(s.i)); }
  private lit(s: Spot) { return !!this.crew.sim.cells[s.i]?.lit; }
  private get eye() { const c = this.crew.ctx; return eyeOf(c.camera, c.services.player.cameraYaw ?? 0); }
  private get speed() { return Math.abs(this.crew.ride?.speed ?? 0); }

  aim(dt: number): Spot | null {
    const c = this.crew, open = this.open();
    let last: Spot | null = null;
    if (this.held && !open.includes(this.held)) {
      if (!c.sim.targetable(this.held.i)) last = this.held;
      this.held = null; this.chosen = false;
    }
    if (this.held && !this.chosen && !c.spraying && this.speed > 5) {
      const near = fallback(open.filter((s) => this.lit(s)), null);
      if (near && near.dist < this.held.dist - 4) this.held = near;
    }
    this.held ??= fallback(open.filter((s) => this.lit(s)), last);
    if (open.length > 1 || (open.length && !this.held && c.ctx.input?.controls)) this.steer(open, dt);
    this.beside = this.nozzle === 'wide' && this.held ? this.around(this.held, open) : [];
    return this.held;
  }

  private around(s: Spot, open: readonly Spot[]) {
    return open.filter((o) => o !== s && this.lit(o) && apart(o, s) <= SPREAD).sort((a, b) => apart(a, s) - apart(b, s)).slice(0, MOST_BESIDE);
  }

  private steer(open: Spot[], dt: number) {
    const i = this.crew.ctx.input;
    if (!i || i.blocked) return;
    const moved = this.fixed ? 0 : Math.hypot(i.lookX || 0, i.lookY || 0) * 0.0026;
    if (this.fixed) {
      this.sweep = this.sweep * Math.exp(-dt * 4) + (i.lookX || 0);
      if (Math.abs(this.sweep) > 90 && this.sinceStep > 0.25) { this.cycle(Math.sign(this.sweep)); this.sweep = 0; }
    }
    if (moved > 0) {
      this.swept += moved;
      if (this.swept > 0.06 || this.looking > 0) this.looking = 0.3;
    } else this.swept = Math.max(0, this.swept - dt * 0.1);
    if (this.looking > 0) {
      this.looking -= dt;
      const s = lookedAt(open, this.eye, this.held);
      if (s && s !== this.held) { this.held = s; this.chosen = true; this.known.switched = true; this.sinceStep = 9; }
    }

    const key = (i.held('lookRight') ? 1 : 0) - (i.held('lookLeft') ? 1 : 0), x = i.stickX || 0;
    const dir = key || (Math.abs(x) > (this.push ? 0.3 : 0.6) ? Math.sign(x) : 0);
    if (dir !== this.push) { this.push = dir; this.repeat = 0.45; if (dir) this.cycle(dir); }
    else if (dir && (this.repeat -= dt) <= 0) { this.repeat = 0.35; this.cycle(dir); }
  }

  fixed = false;
  private sweep = 0;

  next() { this.cycle(1); }

  private cycle(dir: number) {
    const open = this.open();
    if (open.length < 2) { if (open.length === 1 && this.held !== open[0]) this.take(open[0], true); return; }
    if (this.sinceStep > 2.5 || this.row.length !== open.length || !open.every((s) => this.row.includes(s))) this.row = across(open, this.eye);
    this.sinceStep = 0;
    this.known.switched = true;
    this.take(step(this.row, this.held ?? this.crew.aim, dir), true);
  }

  turn() {
    const sh = this.crew.shift;
    this.nozzle = this.nozzle === 'jet' ? 'wide' : 'jet';
    this.known.turned = true;
    sh.sound?.('toggle', 0.8, undefined, this.nozzle === 'wide' ? 0.8 : 1.2);
    sh.sound?.('bus_brake', 0.25, undefined, this.nozzle === 'wide' ? 0.8 : 1.3);
    sh.feel?.(0.25, 90);
    if (this.nozzle === 'wide') sh.panel?.callout('Wide spray', COOL, 'Hits nearby fires too, uses more water', true);
    else sh.panel?.callout('Focused jet', '#fff', 'Hits one target hard', true);
  }

  power(s: Spot, dt: number) {
    const c = this.crew, speed = this.speed, main = strength(this.nozzle, s.dist, speed, this.lit(s));
    if (this.nozzle !== 'wide' || !(dt > 0)) return main;
    const flow = c.tank.share < 0.1 ? 0.6 : 1;
    c.tank.water = Math.max(0, c.tank.water - dt * WIDE_THIRST);
    const show = (this.puff -= dt) <= 0;
    if (show) this.puff = 0.2;
    for (const o of this.beside) {
      if (!this.lit(o)) continue;
      c.sim.spray(o.i, dt, flow * splash(o.dist, speed, apart(o, s)), true);
      if (show) c.shift.burst?.('splash', o.src, { count: 8, scale: 1.6, radius: 1.2 });
    }
    if (show) c.shift.burst?.('splash', s.src, { count: 10, scale: 2, radius: 2.5 });
    return main;
  }

  tick(dt: number) {
    const c = this.crew, i = c.ctx.input;
    this.sinceStep += dt; this.sinceWheel += dt;
    this.idle = c.spraying || !this.held ? 0 : this.idle + dt;
    if (!i || i.blocked) return;
    if (i.pressed('sprint') && !i.held('forward') && !i.held('back') && (this.held || this.speed < 5)) this.turn();
    else if (i.keyPressed?.('Mouse2')) this.turn();
    if (i.wheel && this.sinceWheel > 0.15) { this.sinceWheel = 0; this.cycle(Math.sign(i.wheel)); }
  }

  hint(): string | undefined {
    const c = this.crew, s = c.aim, open = this.open();
    if (!s) return open.length ? '[H] picks a target' : undefined;
    const many = open.length > 1, wide = this.nozzle === 'wide';
    if (!c.spraying) {
      if (many && (!this.known.switched || this.idle < 4)) return 'Hold [E] to spray · [H] or look to switch';
      if (!this.known.turned && (this.around(s, open).length || !this.lit(s))) return 'Hold [E] to spray · [Shift] for wide spray';
      return many ? 'Hold [E] to spray · [H] switches target' : 'Hold [E] to spray · [Shift] changes nozzle';
    }
    if (this.speed > 7) return 'Stop the engine for a steadier stream';
    if (wide && s.dist > 24) return 'Wide spray fades out here. Get closer';
    if (wide && !this.beside.length && this.lit(s)) return 'One fire alone? [Shift] for the jet';
    if (!wide && s.dist > FAR) return 'Weak from here. Pull closer';
    if (!wide && !this.known.turned && this.around(s, open).length) return '[Shift] wide spray covers neighbours';
    if (many) return '[H] or look to switch · [Shift] nozzle';
    return undefined;
  }

  bars(b: Bar[]): Bar[] {
    const s = this.crew.aim;
    if (!s) return b;
    const at = b.findIndex((q) => q.label === `▸ ${s.spec.label}`);
    if (at < 0 || b[at].text) return b;
    const open = this.open(), n = this.beside.length;
    const row = this.sinceStep <= 2.5 && this.row.length === open.length && open.every((q) => this.row.includes(q)) ? this.row : across(open, this.eye);
    const k = strength(this.nozzle, s.dist, this.speed, this.lit(s));
    const how = this.nozzle === 'wide' ? (n ? `Wide +${n}` : 'Wide') : `Jet ${Math.round(k * 20) * 5}%`;
    const out = [...b];
    out[at] = { ...b[at], text: row.length > 1 ? `${row.indexOf(s) + 1}/${row.length} · ${how}` : how };
    return out;
  }

  end() { this.held = null; this.beside = []; this.row = []; }
}
