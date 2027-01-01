import { roleAt } from '../persona.ts';
import type { XZ } from '../../../core/data.ts';
import { keyLabel } from '../../../core/keymap.ts';
import type { GameEvents } from '../../../core/types.ts';
import type { Anim } from '../../characters/api.ts';
import { errand } from '../../hud/nhome/errands.ts';
import { padFor } from '../../hud/pad.ts';
import type { Actor } from '../../pedestrians/api.ts';
import { distance } from '../controls/units.ts';
import { footpaths, type Footpaths } from '../footpath.ts';
import type { Markers } from '../fx.ts';
import { dist, Path } from '../graph.ts';
import { SOLEMN } from '../landmarks.ts';
import type { Contract, Service } from '../missions/gigs.ts';
import { accent, at, sendAway, walkOn, type Extra, type ExtraHost } from '../missions/gigs/extras.ts';
import { jobOf } from '../missions/jobs.ts';
import type { Meter } from '../missions/meter.ts';
import { kit, type Plan, type Step } from '../plan.ts';
import { ownClock } from '../play-fix/deliver/trayfix.ts';
import { enlist, partWith } from '../play-world/gigs/rivals.ts';
import { rngFrom } from '../sites.ts';
import { TrayHud, type Tone } from './cateringhud.ts';
import * as R from './cateringrules.ts';

interface Run { plan: Plan; i: number; time?: number; given: number; guide?: Path }
interface Porter { a: Actor; spot: XZ; called: boolean; runs: boolean; aim: number; unmark: () => void }

const COLOR = '#4cc98a';
const paced = new WeakMap<Contract, ReturnType<typeof R.pacing> & { cut: number }>();
const isCatering = (c?: Contract): c is Contract => !!c && !c.ride && c.tag === 'Catering';

export function haulFor(h: ExtraHost, run: Run, s: Step, meter: Meter | undefined): Extra | undefined {
  const job = jobOf(run.plan), c = job?.deals.get(s);
  if (!job || !isCatering(c) || !meter || !h.d.ctx.services.player) return undefined;
  const legs = [...job.deals.values()], haul: Pick<Extra, 'note' | 'spots' | 'rivalAt' | 'tick' | 'arrive' | 'draw' | 'end'> = new Haul(h, meter, run, s, c, legs.length - 1 - legs.indexOf(c));
  return haul as Extra;
}

class Haul {
  private h: ExtraHost;
  private meter: Meter;
  private run: Run;
  private step: Step;
  private c: Contract;
  private load: R.Load;
  private group: R.Group;
  private rng: () => number;
  private first: boolean;
  private pace: ReturnType<typeof R.pacing>;
  private way: Path | null;
  private feet?: Footpaths;
  private hud: TrayHud;
  private offs: (() => void)[] = [];
  private todo: number[];
  private porter?: Porter;
  private crowd: Actor[] = [];
  private gathered = false;
  private closed = false;
  private told = false;
  private handed = 0;
  private offered = 0;
  private care = 1;
  private t = 0;
  private gone = 0;
  private total = 0;
  private src?: object;
  private stamina: number;
  private riding = false;
  private stowed = false;
  private said?: { tone: Tone; title: string; sub: string; left: number };
  private warning = '';

  constructor(h: ExtraHost, meter: Meter, run: Run, s: Step, c: Contract, after: number) {
    this.h = h; this.meter = meter; this.run = run; this.step = s; this.c = c;
    const { d } = h, from = d.here();
    this.first = after > 0;
    let pts: XZ[] = [];
    try { pts = d.ctx.services.world?.route?.(from, s.at, 'walk') ?? []; } catch { pts = []; }
    try { this.feet = footpaths(d.ctx, d.sites); } catch { this.feet = undefined; }
    this.way = pts.length > 1 ? new Path([from, ...pts, s.at].map((p) => ({ at: p, width: 2 }))) : d.sites.graph('walk').route(from, s.at);
    let k = paced.get(c);
    if (!k) { const p = R.pacing(c.limit, c.par, this.way?.length ?? 0, this.first); paced.set(c, (k = { ...p, cut: c.limit - p.limit })); c.limit = p.limit; c.par = p.par; c.hurry = p.hurry; }
    this.pace = k;
    if (s.time) ownClock(d.ctx, run, s.time, s.time - k.cut);
    c.hint = undefined;
    const keep = R.PER_OFFICE * Math.min(1, after);
    this.load = new R.Load(keep + R.PER_OFFICE, keep + 1);
    this.group = R.groupOf(c.who); this.rng = rngFrom(`${c.who}${s.at}`);
    this.todo = SOLEMN.test(s.site?.name ?? '') ? [] : R.porterSpots(k.leg, this.first);
    this.hud = new TrayHud(d.ctx.ui, this.load.trays);
    this.stamina = d.ctx.state.stamina;
    this.riding = !!d.car();
    meter.haul = (dt, tab) => this.judge(dt, tab);
    const off = d.ctx.interactions?.add({ label: 'Brace the trays', at: null, priority: 5, enabled: () => this.load.canBrace && !this.stowed && (this.load.slide > 0 || dist(d.here(), s.at) > 10), run: () => this.brace() });
    if (off) this.offs.push(off);
    const on = <K extends keyof GameEvents>(n: K, f: (e: GameEvents[K]) => void) => this.offs.push(d.ctx.events.on(n, f));
    on('player:traverse', () => { if (!d.car()) this.load.knock(0.8); });
    on('player:jump', () => { if (!d.car()) this.load.knock(0.4); });
    on('player:teleport', () => this.load.settle());
    on('vehicle:hop', (e) => { if (e.vehicle === d.car()) this.load.knock(0.6); });
  }

  get note() { return ''; }
  get spots(): XZ[] { return []; }
  get rivalAt(): XZ | undefined { return undefined; }

  private brace() {
    const st = this.h.d.ctx.state;
    if (!this.load.canBrace) return;
    st.stamina = this.stamina = Math.max(0, st.stamina - R.BRACE_COST);
    this.load.brace();
    if (!this.h.d.car()) this.h.d.ctx.services.player.character?.oneShot?.('handoff', { seconds: 0.5, upper: true });
  }
  private flash(tone: Tone, title: string, sub: string, left = 2) { this.said = { tone, title, sub, left }; }

  private judge(dt: number, tab: Service) {
    const h = this.h, { d } = h, S = d.ctx.services, car = d.car(), load = this.load, st = d.ctx.state;
    this.t += dt;
    if (this.said && (this.said.left -= dt) <= 0) this.said = undefined;
    if (!!car !== this.riding) { this.riding = !!car; load.settle(); }
    const wheels = !!car && (car.kind === 'bike' || car.kind === 'scooter');
    this.stowed = !!car && !wheels;
    if (this.stowed) {
      load.calm();
      const hot = this.first ? 0 : this.pace.hot - this.t;
      this.hud.show('', 'Trays stowed', hot > 0 ? `Serve it hot · ${Math.ceil(hot)} s · Get out to hand them over` : 'Get out to hand them over', load.trays, 0, 0);
      R.stack.now?.update(dt);
      return;
    }
    const v = S.player.velocity, sp = car ? car.speed : Math.hypot(v.x, v.z);
    const vx = car ? -Math.sin(car.yaw) * sp : v.x, vz = car ? -Math.cos(car.yaw) * sp : v.z;
    const ride = S.vehicles?.ride, rushing = car ? (ride?.effort ?? 0) > 0.4 && sp > 7 : sp > 5.8;
    if (!car) {
      if (rushing) st.stamina = Math.max(0, st.stamina - load.strain * dt);
      else if (st.stamina > this.stamina && st.stamina - this.stamina < 40 * dt) st.stamina -= (st.stamina - this.stamina) * load.drag;
    }
    this.stamina = st.stamina;
    const near = dist(d.here(), this.step.at) < 14;
    const lurch = load.step(dt, vx, vz, rushing, car ? 0.6 : 1, near || d.indoors());
    tab.care = Math.max(0, tab.care - load.loss);
    this.care = tab.care;
    if (lurch === 'slide') {
      this.warning = h.deck.draw(R.SLIDES); this.said = undefined;
      accent(d, 'warn', 'dishes', { volume: 0.8, strength: 0.6, pitch: 0.8 });
      S.player.cameraAccent?.({ side: 0.14 * load.side, seconds: 0.5 });
    } else if (lurch === 'braced') {
      accent(d, 'combo', 'checkpoint', { volume: 0.4, strength: 0.3 });
      this.flash('go', 'Held it!', 'The stack is back in place', 1.3);
    } else if (lurch === 'dropped') {
      const p = S.player.position, l = Math.hypot(vx, vz) || 1, q: XZ = [p.x + (-vz / l) * 1.3 * load.side, p.z + (vx / l) * 1.3 * load.side];
      R.stack.now?.drop(q[0], d.ground(q).y, q[1]);
      accent(d, 'bump', 'impact_soft', { volume: 0.7, strength: 0.6 });
      this.meter.flash(h.deck.draw(R.GROANS));
      this.flash('warn', 'A tray went over!', 'Some of the lunch is on the ground', 2.2);
    }
    if (R.stack.now) { R.stack.now.rock = load.shift; R.stack.now.side = load.side; R.stack.now.count = load.trays; R.stack.now.update(dt); }
    this.show(!!car);
  }

  private show(riding: boolean) {
    const l = this.load, hud = this.hud, pad = this.h.d.ctx.input.usingPad, key = pad ? padFor('interact', riding ? 'drive' : 'foot') : keyLabel('E'), lean = l.shift * l.side;
    const hot = this.first ? 0 : this.pace.hot - this.t, m = this.porter;
    if (l.slide > 0) hud.show('warn', this.warning, `Press ${key} to brace!`, l.trays, lean, l.slide / R.SLIDE);
    else if (this.said) hud.show(this.said.tone, this.said.title, this.said.sub, l.trays, lean, l.shift);
    else if (l.shift > 0.55) hud.show('edge', 'Stack shifting', `Ease off, or press ${key} to brace`, l.trays, lean, l.shift);
    else if (m) hud.show('go', m.runs ? `${this.group.name} coming to help` : `${this.group.name} can carry`, `${distance(dist(this.h.d.here(), at(m.a)))} away · hand off a tray to lighten the load`, l.trays, lean, l.shift);
    else if (hot > 0) hud.show('', `Serve it hot · ${Math.ceil(hot)} s`, 'Lighter now. Hurry for a bonus', l.trays, lean, l.shift);
    else hud.show('', `${l.trays} ${l.trays === 1 ? 'tray' : 'trays'}${l.trays >= 5 ? ' · heavy' : ''}`, this.t < 8 ? 'Weight drains stamina. Take turns smoothly' : '', l.trays, lean, l.shift);
  }

  private progress(p: XZ, left: number) {
    const w = this.run.guide ?? this.way;
    let rem = left, src: object = this.step;
    if (w && w.length > 20 && left > 18) { const q = w.project(p); rem = w.length - q.s + q.d; src = w; }
    if (!this.total || (src !== this.src && this.gone < 0.95)) this.total = Math.max(1, rem / (1 - this.gone));
    this.src = src;
    return (this.gone = Math.max(this.gone, 1 - rem / this.total));
  }

  tick(dt: number, _prev: XZ, p: XZ) {
    const h = this.h, { d } = h, goal = this.step.at, left = dist(p, goal), car = d.car();
    if (d.indoors()) return;
    const gone = this.progress(p, left);
    if (!this.told && this.t > 1) {
      this.told = true;
      if (!this.first) h.say(`${this.c.who} (text)`, `${h.deck.draw(R.HOT)}${this.todo.length ? ` ${R.RUNNER}` : ''}`, true);
    }
    if (!this.porter && this.todo.length && gone > this.todo[0] - 0.15 && this.t > 1.5 && this.load.spare) {
      this.todo.shift();
      if (this.send(p) && this.first && this.offered === 1) h.say(`${this.c.who} (text)`, h.deck.draw(R.SENDS), true);
    }
    const m = this.porter;
    if (m) {
      const q = at(m.a), gap = dist(p, q);
      if (m.runs && (m.aim -= dt) <= 0 && gap > 6) { m.aim = 1.5; void m.a.walkTo(p, { speed: 3.2 }); }
      if (!m.called && gap < 26) { m.called = true; if (!m.runs) m.a.face(p); m.a.say(h.deck.draw(this.group.call)); }
      if (gap < (car ? 6 : 4)) this.hand(m);
      else if ((gap > 16 && left < dist(q, goal) - 14) || gap > 140) this.dismiss(1);
    }
    if (!this.gathered && left < 100) this.gather(p);
    if (this.crowd.length && !this.closed && left < 26) {
      this.closed = true;
      this.crowd.forEach((a, i) => {
        const q = at(a), k = 0.35;
        a.play('idle');
        void a.walkTo([q[0] + (goal[0] - q[0]) * k, q[1] + (goal[1] - q[1]) * k], { speed: 1.8 + i * 0.2 }).then(() => { if (this.crowd.includes(a)) { a.face(d.here()); a.play('wave'); } });
      });
      this.crowd[0].say(h.deck.draw(this.group.joy));
    }
  }

  private pose(want: Anim, or: Anim): Anim { return want === 'idle' || want === 'talk' || want === 'wave' || want === 'phone' || this.h.d.ctx.services.characters?.clipInfo?.(want) ? want : or; }
  private fits(q: XZ, from: XZ) {
    const S = this.h.d.sites, F = this.feet;
    if (S.blocked(q, 0.5) || S.onRoadway(q) || !S.clearLine(from, q) || S.fenced(from, q)) return false;
    if (!F?.live || dist(q, this.h.d.here()) > 90) return true;
    const y0 = F.floor(from[0], from[1], F.ground(from[0], from[1])), y1 = F.floor(q[0], q[1], y0);
    return Math.abs(y1 - y0) < 0.6 && !F.touches(q[0], q[1], y1, 0.4) && (dist(q, from) < 0.5 || F.sweep(from, q, y0, y1, 0.3) === Infinity);
  }
  private cast = 0;
  private person(q: XZ, face: XZ, anim: Anim) {
    const yaw = kit.yawTo(q, face), pose = this.pose(anim, 'idle'), look = kit.student(this.rng, this.group.look, { role: roleAt(this.group.name, this.step.site?.name, this.c.who) });
    return enlist(this.h.d, `catering${this.run.plan.steps.indexOf(this.step)}.${this.cast++}`, q, yaw, pose, () => walkOn(this.h.d, q, yaw, look, pose, false));
  }

  private send(p: XZ) {
    const way = this.run.guide ?? this.way, d = this.h.d, runs = !this.first;
    if (!way) return false;
    const s0 = way.project(p).s + Math.min(runs ? 70 : 45, this.pace.leg * 0.35), flip = this.offered % 2 ? -1 : 1;
    for (const shift of [0, 6, -6, 12, 18, -10]) {
      if (s0 + shift > way.length - 25 || s0 + shift < 5) continue;
      const q = way.sample(s0 + shift);
      for (const o of runs ? [1.5, -1.5, 0] : [8, -8, 6, -6, 4, -4, 2.5, -2.5]) {
        const off = o * flip, spot: XZ = [q.at[0] - q.dz * off, q.at[1] + q.dx * off];
        if (!this.fits(spot, q.at)) continue;
        const a = this.person(spot, p, runs ? 'idle' : 'wave');
        if (!a) return false;
        this.offered++;
        this.porter = { a, spot, called: false, runs, aim: 0, unmark: errand((m) => d.eco.hud.addMarker(m), { id: 'activities.porter', at: runs ? () => at(a) : spot, kind: 'stop', label: 'Tray porter', color: COLOR, icon: 'star' }) };
        return true;
      }
    }
    return false;
  }

  private hand(m: Porter) {
    const h = this.h, a = m.a, st = h.d.ctx.state;
    this.porter = undefined; m.unmark();
    this.load.hand(); this.handed++;
    st.stamina = this.stamina = Math.min(100, st.stamina + R.RELIEF);
    R.stack.now?.toss(() => a.position);
    a.stop(); a.face(h.d.here()); a.play(this.pose('receive', 'interact')); a.say(h.deck.draw(R.THANKS));
    if (!h.d.car()) h.d.ctx.services.player.character?.oneShot?.('handoff', { seconds: 0.6, upper: true });
    accent(h.d, 'pickup', 'checkpoint', { at: at(a), volume: 0.5, strength: 0.4 });
    h.cheer('Tray handed off', h.pay(R.handPrize(this.c.tip)), 'Lighter load');
    this.flash('go', 'Lighter load', 'Stamina back, and the stack is steadier');
    if (partWith(a, 1.2, true, this.step.at)) return;
    if (a.dismiss) void a.dismiss({ delay: 1.2, to: this.step.at, run: true, speed: 4.5 }); else a.remove();
  }
  private dismiss(delay = 0) { const m = this.porter; if (!m) return; this.porter = undefined; m.unmark(); sendAway(m.a, delay); }

  private gather(p: XZ) {
    this.gathered = true;
    if (SOLEMN.test(this.step.site?.name ?? '')) return;
    const home = this.step.at, waits = this.group.waits;
    R.crowdSpots(home, p, 5, (q) => this.fits(q, home)).forEach((q, i) => { const a = this.person(q, home, waits[i % waits.length]); if (a) this.crowd.push(a); });
  }

  arrive() {
    const h = this.h, rough = this.care < 0.6;
    this.crowd.forEach((a, i) => {
      a.stop(); a.face(h.d.here());
      a.play(rough ? this.pose(i % 2 ? 'shrug' : 'shake_head', 'idle') : this.pose((['cheer_jump', 'clap', 'cheer_pump'] as const)[i % 3], 'cheer'));
      if (i === 1 || (i === 0 && this.crowd.length === 1)) a.say(h.deck.draw(rough ? R.GROANS : this.group.joy));
      sendAway(a, 4 + i * 0.5);
    });
    this.crowd = [];
    if (!this.first && this.t <= this.pace.hot && this.care > 0.6) h.cheer('Served hot', h.pay(R.hotPrize(this.c.tip)));
    if (R.stack.now) { R.stack.now.count = this.load.least - 1; R.stack.now.update(0); }
    this.end();
  }

  draw(fx: Markers) { const m = this.porter; if (m) fx.beacon(m.a.position.x, m.a.position.z, 2.5, COLOR, 'food', false); }

  end() {
    this.meter.haul = undefined;
    R.stack.now?.leave?.();
    for (const f of this.offs.splice(0)) f();
    this.dismiss();
    for (const a of this.crowd.splice(0)) sendAway(a);
    this.hud.remove();
  }

  get state() {
    const l = this.load;
    return { trays: l.trays, shift: l.shift, slide: l.slide, braced: l.braced, dropped: l.dropped, handed: this.handed, offered: this.offered, care: this.care, porter: this.porter ? at(this.porter.a) : null, crowd: this.crowd.length, hot: this.first ? 0 : this.pace.hot - this.t };
  }
}
