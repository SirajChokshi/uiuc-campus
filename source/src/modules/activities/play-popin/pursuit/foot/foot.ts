import { patrolAllows } from '../../../peaceful-missions/jobs/patrol.ts';
import type { XZ } from '../../../../../core/data.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../../../../core/geo.ts';
import type { Anim, TumbleWay } from '../../../../characters/api.ts';
import { may, spares } from '../../../peaceful-people/rules.ts';
import { footpaths, type Footpaths } from '../../../footpath.ts';
import type { Markers } from '../../../fx.ts';
import { dist } from '../../../graph.ts';
import { BAD, COOL, GOOD, WARN, type Bar } from '../../../packs/jobs/panel.ts';
import { clamp, toward } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { keeperOf } from '../../../play-world/patrol/keeper.ts';
import { awayFrom, join, leadOpen, leftToRun, sameGoal } from '../../../play-fix/sting/runner.ts';
import { bare, DISPATCH } from '../chain/cast.ts';
import type { Act, FootChase, Outcome, PilotHint, Scene, Suspect } from '../contract.ts';
import { Felled, felledHint, Footing, onSwing } from './hard-pursuit-foot/knocks.ts';
import * as L from './lines.ts';
import { Lunge } from './lunge.ts';
import { ahead, Net, plan, toPath, unit, type Course, type Goal } from './route.ts';
import { LOSE_IN, RATTLED, Runner, type Beat, type Field, type How } from './runner.ts';

const LEN = 200, LEASH = 150;

export function footChase(sc: Scene, s: Suspect, goal: Goal | null, done: (o: Outcome) => void, from?: string): FootChase {
  return new Pursuit(sc, s, goal, done, from);
}

class Pursuit implements FootChase {
  fig: Figure | null = null;
  r: Runner | null = null;
  readonly act: Act;
  private sc: Scene; private s: Suspect; private done: (o: Outcome) => void;
  private F: Footpaths; private net: Net; private course: Course | null; private home: XZ; private goal: Goal | null;
  private over = false; private waited = 0; private pending: Outcome | null = null;
  private offs: (() => void)[] = []; private unGoal = () => {}; private unCut = () => {}; private unMend = () => {};
  private felled: Felled | null = null; private footing = new Footing();
  private lunge: Lunge | null = null; private ground: Field | null = null;
  private ending: { how: How; t: number; len: number; landed: boolean; rise: number; way: TumbleWay; push: XZ; slide: number } | null = null;
  private cutIcon = {}; private trail: XZ[] = []; private trailK = 0; private trailAt = -1;
  private away: ReturnType<typeof awayFrom>; private told = '';
  private faced = false; private cutTold = false; private nagged = false; private y = 0; private gait = 0;

  constructor(sc: Scene, s: Suspect, goal: Goal | null, done: (o: Outcome) => void, from?: string) {
    const sh = sc.sh, sites = sh.s.sites;
    this.away = awayFrom(from, (p) => sites.streetAt(p));
    this.sc = sc; this.s = s; this.done = done; this.goal = this.away.goal(goal);
    this.F = footpaths(sc.ctx, sites);
    this.home = s.at;
    this.net = new Net(sites, s.at);
    this.course = this.away.course(plan(this.net, s.fig?.p ?? s.at, { len: LEN, chaser: sc.me, rng: sc.rng, toward: this.goal, leash: LEASH }));
    const name = this.course?.goal.name;
    this.told = name ?? '';
    sh.alarm('On foot!', name ? `They’re running for ${name}` : 'Get out and chase them');
    sc.speak(s, s.who.run ?? sh.any(L.BOLT));
    sc.goal(name ? `Catch ${s.who.name} before ${name}` : `Catch ${s.who.name} on foot`, s.at);
    sc.focus(s);
    sc.ctx.state.stamina = 100;
    this.act = { afoot: true, label: () => this.label(), ready: () => !!this.label(), run: () => this.use() };
    this.offs.push(onSwing(sc.ctx, () => { if (this.r?.canTackle && !this.ending && !this.felled?.down) this.use(); }));
    sc.climbOut(s, (f) => this.out(f));
  }

  get toward() { return this.course?.goal.name ?? ''; }
  get stamina() { return this.r?.stamina ?? 1; }
  get escape() { return this.r && !this.ending ? this.r.escape : 0; }
  private get last() { return !leadOpen(this.sc); }
  private get name() { return bare(this.s.who.name); }

  private out(f: Figure | null) {
    if (this.over) return;
    const { sc, s } = this;
    if (!f) { this.pending = { caught: true, how: 'wreck', suspect: s }; return; }
    this.fig = f;
    let c = this.course;
    const from: XZ = [f.p[0], f.p[1]];
    c = (c && join(c, from, (a, b) => this.net.open(a, b))) ?? (this.course && sameGoal(this.net, from, sc.me, this.course.goal, LEN)) ?? this.away.course(plan(this.net, from, { len: LEN, chaser: sc.me, rng: sc.rng, toward: this.goal, leash: LEASH }));
    if (!c) { this.pending = { caught: true, how: 'foot', suspect: s, title: L.CAUGHT.cornered.title, note: L.CAUGHT.cornered.note }; return; }
    if (c.goal.name !== this.told && this.waited < 2 && !this.away.out) sc.sh.panel.callout('On foot!', BAD, `They’re running for ${c.goal.name}`);
    this.course = c;
    this.y = f.ch.object.position.y;
    this.ground = this.field();
    this.r = new Runner(c, this.ground, { level: sc.level, rng: sc.rng, boss: sc.spec.kind === 'finale', gap: dist(from, sc.me) });
    this.offs.push(sc.mark(() => f.p, { kind: 'runner', label: this.name, icon: 'dash', mapOnly: true }));
    this.showGoal();
    this.mend(c);
    f.each = () => {};
    const felled = (this.felled = new Felled(sc.ctx, f.ch, () => {
      if (this.over || this.ending || !this.r || this.r.buzzed) return;
      this.r.buzzed = true;
      sc.choose('car', 'buzz', false); sc.alarm('Ran down a runner');
      sc.sh.alarm('You hit them!', 'Chase them on foot'); sc.radio(sc.sh.any(L.BUZZ), true);
    }));
    this.offs.push(() => felled.end());
  }

  private showGoal() {
    const c = this.course!;
    this.unGoal();
    this.unGoal = this.sc.mark(c.goal.at, { kind: 'hideout', label: `Escape: ${c.goal.name}`, color: BAD, ring: 4, icon: 'dash' });
    this.sc.goal(`Catch ${this.s.who.name} before ${c.goal.name}`, this.fig!.p);
  }

  private mend(c: Course) {
    this.unMend();
    const pts = c.path.points.map((q) => q.at);
    this.unMend = this.F.later(pts[0], pts[pts.length - 1], 0, 260.5, (fixed) => {
      if (this.over || !this.r || this.course !== c || fixed.length < 2) return;
      const p = toPath(fixed);
      this.course = { path: p, goal: c.goal };
      this.r.mend(p);
    }, { line: pts });
  }

  private field(): Field {
    const { sc, F } = this, sites = sc.sh.s.sites, V = sc.ctx.services.vehicles;
    const live = (p: XZ) => F.live && dist(p, sc.me) < 100;
    const clear = (a: XZ, b: XZ) => {
      if (sites.blocked(b) && !sites.blocked(a)) return false;
      if (sites.fenced(a, b)) return false;
      if (!live(a) || dist(a, b) < 1e-3) return true;
      if (F.sweep(a, b, this.y, this.y, 0.22) === Infinity) return true;
      return F.touches(a[0], a[1], this.y, 0.22) && !F.touches(b[0], b[1], this.y, 0.12);
    };
    return {
      clear,
      open: (a, b) => {
        if (!this.net.open(a, b)) return false;
        if (!live(a) || !live(b)) return true;
        const n = Math.ceil(dist(a, b) / 8);
        for (let i = 0; i < n; i++) {
          const p = ahead(a, [b[0] - a[0], b[1] - a[1]], i / n), q = ahead(a, [b[0] - a[0], b[1] - a[1]], (i + 1) / n);
          if (F.sweep(p, q, F.ground(p[0], p[1]) + 0.3, F.ground(q[0], q[1]) + 0.3, 0.25) !== Infinity) return false;
        }
        return true;
      },
      cars: (p) => (V?.near(p[0], p[1], 14) ?? []).filter((v) => v.size.z > 2.5).map((v) => ({ at: [v.position.x, v.position.z] as XZ, yaw: v.yaw, hw: v.size.x / 2, hl: v.size.z / 2 })),
      replan: (p, chaser, len, dir, used) => (this.r && this.r.t < 8 && this.course && this.r.remaining > 60 ? sameGoal(this.net, p, chaser, this.course.goal, len) : null) ?? this.away.course(plan(this.net, p, { len, chaser, rng: sc.rng, dir, used, toward: this.r && this.r.t < 8 ? this.goal : null, home: this.home, leash: LEASH + 20 })),
    };
  }

  private label() {
    const r = this.r;
    if (!r || this.over || this.ending || this.felled?.down) return '';
    if (r.canTackle && may('tackle')) return 'Tackle';
    if (r.canShout) return 'Shout: give it up!';
    if (r.canHail && this.sc.driving) return 'Loudspeaker';
    return '';
  }

  private use() {
    const r = this.r, { sc, s } = this, sh = sc.sh, f = this.fig;
    if (!r || !f || this.over || this.ending || this.felled?.down) return;
    if (r.canTackle) { this.hear(r.tackle()); return; }
    if (r.shout()) {
      sh.say('You', sh.any(L.TALK));
      sc.ctx.services.player.character?.oneShot?.('point', { seconds: 0.9, upper: true });
      sc.choose('arrest', 'talk-down', true);
      this.hear(r.flush());
      return;
    }
    if (sc.driving && r.canHail && r.hail()) {
      sh.say('You', s.who.order);
      sh.retort(1.6, this.name, s.who.back);
      sh.sound('siren_chirp', 0.9);
      sc.choose('loudspeaker', 'hail', false);
      sc.alarm('Bellowed over the loudspeaker');
      sh.panel.callout('They froze!', WARN, 'Get out now. Their crew heard that');
      sh.also(DISPATCH, sh.any(L.LOUD));
      f.act('startle');
    }
  }

  tick(dt: number) {
    if (!patrolAllows('foot')) return;
    if (this.over) return;
    if (this.pending) { const o = this.pending; this.pending = null; this.done(o); return; }
    const { r, fig: f, sc } = this;
    if (!r || !f) {
      if ((this.waited += dt) > 12) this.done({ caught: true, how: 'wreck', suspect: this.s });
      return;
    }
    sc.aim(f.p);
    if (this.ending) { this.closing(dt); return; }
    const P = sc.ctx.services.player, car = !!sc.sh.s.car, v = sc.sh.s.car;
    const st = sc.ctx.state;
    if (!car && st.stamina < 60) st.stamina = Math.min(100, st.stamina + 12 * dt);
    if (!car && !this.faced && P.mode === 'foot' && !P.boarding) { this.faced = true; sc.sh.glance(() => f.head, 1.2); }
    const speed = v ? Math.abs(v.speed) : Math.hypot(P.velocity.x, P.velocity.z);
    const I = sc.ctx.input, trying = !car && (I.held('forward') || I.held('back') || I.held('left') || I.held('right') || Math.hypot(I.stickX, I.stickY) > 0.3);
    this.hear(r.tick(dt, { at: sc.me, speed, trying, car: car || sc.sh.s.indoors, dir: v ? yawForward(v.yaw) : undefined, down: !car && this.footing.down(P, dt) }));
    if (this.over || this.ending) return;
    this.pose(dt);
  }

  private pose(dt: number) {
    const r = this.r!, f = this.fig!;
    f.p = [r.p[0], r.p[1]];
    const look = r.speed > 0.6 ? r.dir : unit(r.p, this.sc.me);
    f.yaw += clamp(wrapAngle(yawFromDir(look[0], look[1]) - f.yaw) * Math.min(1, dt * 10), -9 * dt, 9 * dt);
    f.place();
    const o = f.ch.object.position;
    if (this.F.live && dist(f.p, this.sc.me) < 100) {
      const g = this.F.floor(o.x, o.z, Math.max(this.y, o.y));
      this.y = Math.abs(g - this.y) > 1.5 ? g : toward(this.y, g, 4 * dt);
      f.lift = Math.max(0, this.y - o.y); o.y += f.lift;
    } else { this.y = o.y; f.lift = 0; }
    if (r.speed > 0.6) {
      const a: Anim = r.speed > 6 ? 'sprint' : r.speed > 2.6 ? 'run' : 'walk';
      if ((this.gait -= dt) <= 0 || f.anim !== a) { this.gait = 0.2; f.anim = a; f.ch.play(a, r.speed); }
    } else if (f.anim === 'run' || f.anim === 'sprint' || f.anim === 'walk') f.play(r.winded ? 'catch_breath' : 'idle', 'idle');
  }

  private say(lines: readonly string[], rest = 1) { return this.sc.sh.chat(this.name, lines, rest); }
  private dust(n = 8) { this.sc.sh.burst('dust', this.sc.sh.s.ground(this.fig!.p, 0.15), { count: n, scale: 0.6 }); }

  private hear(beats: Beat[]) {
    const { sc, s } = this, sh = sc.sh, f = this.fig!, r = this.r!;
    for (const b of beats) {
      if (this.over) return;
      switch (b.k) {
        case 'dodge':
          f.act(b.side > 0 ? 'leap_right' : 'leap_left', 0.6);
          sh.sound('swish', 0.7, f.head); sh.touch('dodge', 0.4); this.dust();
          sh.panel.callout(sh.any(L.DODGE), WARN, 'Wear them down', true);
          break;
        case 'stumble': f.act(may('tackle') ? 'stumble' : 'catch_breath', 0.9); this.dust(); this.say(L.TRIP, 0); break;
        case 'taunt': this.say(sc.driving ? L.WAITING : L.TAUNT, 2); break;
        case 'tired': this.say(L.TIRED, 0); break;
        case 'spent': sh.panel.callout('They’re spent', GOOD, this.last ? 'Talk them down or tackle them' : 'Talk them down for a lead, or tackle for pay', true); sh.chat(this.name, s.who.fret, 0); break;
        case 'go': if (!this.nagged && !sc.sh.s.indoors) { this.nagged = true; sc.radio(sh.any(L.NAG)); } break;
        case 'cut':
          this.unCut();
          this.unCut = sc.mark(b.cut.at, { kind: 'trap', label: 'Cut them off', color: COOL, ring: 4, icon: 'shield' });

          this.trailAt = -1;
          if (!this.cutTold) { this.cutTold = true; sh.panel.callout('Shortcut!', COOL, 'Cut across to the blue ring'); sh.sound('waypoint', 0.7); sh.chat(DISPATCH, L.CUT_TIP, 0); }
          break;
        case 'ambush':
          sh.sound('checkpoint', 0.7); sh.touch('checkpoint', 0.5);
          sh.panel.callout('In position!', COOL, 'Hold your ground', true);
          break;
        case 'cutgone': this.unCut(); this.unCut = () => {}; break;
        case 'rerouted':
          this.course = b.course; this.showGoal(); this.mend(b.course);
          break;
        case 'swerve': this.say(L.SWERVE, -1); break;
        case 'buzzed':
          sc.choose('car', 'buzz', false); sc.alarm('Nearly ran down a runner');
          sh.alarm('Too close!', 'Chase them on foot'); sc.radio(sh.any(L.BUZZ), true);
          break;
        case 'losing':
          sc.emit('pursuit:losing', { losing: b.on });
          if (b.on) sh.alarm('Losing them!', 'Close the gap or they get away');
          break;
        case 'caught': this.caught(b.how); break;
        case 'escaped': {
          const where = this.course!.goal.name;
          if (b.why === 'car') sc.choose('bail', 'stayed-in-car', false);
          const why = b.why === 'car' ? 'They ran off while you sat in the car' : b.why === 'hideout' ? `They slipped away at ${where}` : 'They got away on foot';
          this.flee();
          this.done({ caught: false, suspect: s, why, note: why });
          break;
        }
        default: { const never: never = b; void never; }
      }
    }
  }

  private flee() {
    const r = this.r!, f = this.fig!;
    f.each = undefined; f.lift = 0; f.place();
    const field = this.ground!;
    for (const m of [24, 14, 8]) {
      const q = r.remaining > m ? r.path.sample(r.s + m).at : ahead(r.p, r.dir, m);
      if (this.net.open(r.p, q) && field.clear(r.p, q)) { f.walk(() => q, 4.6); return; }
    }
    f.play('idle');
  }

  private caught(how: How) {
    const { sc } = this, f = this.fig!, r = this.r!, P = sc.ctx.services.player;
    if (r.lost > 0) sc.emit('pursuit:losing', { losing: false });
    if (how === 'cutoff') sc.choose('route', 'cut-across', true);
    else if (this.cutTold) sc.choose('route', 'follow');
    if (how === 'tackle' || how === 'cornered') sc.choose('arrest', how);
    const line = unit(sc.me, f.p), lean = (k: number): XZ => unit([0, 0], [line[0] - line[1] * k, line[1] + line[0] * k]);
    const push = [lean(0.7), lean(-0.7)].find((d) => this.ground!.clear(f.p, ahead(f.p, d, 2))) ?? line, rel = wrapAngle(yawFromDir(push[0], push[1]) - f.yaw);
    const way: TumbleWay = Math.abs(rel) < 0.8 ? 'forward' : Math.abs(rel) > 2.35 ? 'back' : rel > 0 ? 'left' : 'right';
    const e = (this.ending = { how, t: 0, len: 1.3, landed: false as boolean, rise: 0, way, push, slide: 0 });
    this.unGoal(); this.unGoal = () => {};
    r.speed = 0;
    if (how === 'tackle' && spares('tackle')) { e.how = 'cornered'; e.landed = true; f.play('idle'); return; }
    if (how === 'tackle' && patrolAllows('foot')) {
      e.len = 9;
      this.lunge = new Lunge(sc.ctx, () => f.p, () => this.land());
      if (!this.lunge.start()) { P.character?.oneShot?.('shove', { seconds: 0.6 }); this.land(); }
      return;
    }
    e.landed = true;
    f.play('cower'); f.act('startle', 0.7);
    if (how === 'cutoff') sc.speak(this.s, sc.sh.any(L.AMBUSH));
    sc.sh.sound('whistle', 0.7);
  }

  private land() {
    if (spares('tackle')) { const e = this.ending; if (e) { e.how = 'cornered'; e.landed = true; e.t = 0; e.len = 0.5; e.slide = e.rise = 0; this.fig?.play('idle'); } return; }
    const e = this.ending, f = this.fig, { sc } = this, sh = sc.sh;
    if (!e || e.landed || !f || this.over || !patrolAllows('foot')) return;
    e.landed = true; e.t = 0;
    const C = sc.ctx.services.characters, fall = C?.clipInfo?.(`tumble_${e.way}`), up = C?.clipInfo?.(`tumble_${e.way}_up`);
    if (fall && up) { f.play(`tumble_${e.way}`); e.rise = Math.max(0.9, Math.min(1.3, fall.duration)); e.len = e.rise + Math.min(1.4, up.duration); }
    else { f.play('down'); e.rise = 1; e.len = 2.2; }
    e.slide = 4;
    sh.sound('impact_soft', 1, f.head); sh.touch('impact', 0.8, 220); sh.accent(4);
    sc.ctx.services.player.shake(0.2);
    this.dust(8);
  }

  private closing(dt: number) {
    const e = this.ending!, f = this.fig!;
    e.t += dt;
    if (e.how === 'tackle') {
      if (e.slide > 0.1) {
        const n = ahead(f.p, e.push, e.slide * dt);
        if (this.ground!.clear(f.p, n)) { f.p = n; f.place(); }
        e.slide *= Math.exp(-5 * dt);
      }
      if (e.rise > 0 && e.t >= e.rise) {
        e.rise = 0;
        if (f.anim === 'down') f.play('idle'); else f.play(`tumble_${e.way}_up`);
      }
    } else {
      const d = unit(f.p, this.sc.me);
      f.yaw += wrapAngle(yawFromDir(d[0], d[1]) - f.yaw) * Math.min(1, dt * 8); f.place();
    }
    if (e.t < e.len) return;
    const c = L.CAUGHT[e.how];
    f.lift = 0; f.place();
    this.done({ caught: true, how: 'foot', suspect: this.s, title: c.title, note: c.note, bonus: c.bonus, ...(c.pay ? { pay: c.pay } : {}), ...(c.lead ? { leads: 1 } : {}) });
  }

  bars(): Bar[] {
    const r = this.r;
    if (!r || this.ending) return [];
    const out: Bar[] = [
      { label: 'Their stamina', value: r.stamina, color: r.winded ? GOOD : WARN, text: r.winded ? 'Spent' : r.stamina <= RATTLED ? 'Tiring' : 'Fresh' },
      { label: 'Their escape', value: r.progress, color: r.progress > 0.7 ? BAD : WARN, text: leftToRun(r.remaining), urgent: r.progress > 0.8 },
    ];
    if (r.lost > 0) out.push({ label: 'Escaping in', value: 1 - r.lost / LOSE_IN, color: BAD, text: `${Math.ceil(LOSE_IN - r.lost)}s`, urgent: true });
    return out;
  }

  hint() {
    const r = this.r, car = this.sc.driving;
    if (this.ending) return '';
    if (!r) return car ? (this.s.gap > 45 ? 'Drive closer, then get out [F]' : 'Stop and get out [F]') : 'Get after them';
    if (this.felled?.down) return felledHint(car);
    if (car) return dist(r.p, this.sc.me) > 45 ? 'Drive closer, then get out [F]' : r.canHail ? 'Get out [F] and chase. [E] loudspeaker stops them but warns their crew' : 'Get out [F] and chase them';
    if (r.canTackle) return 'Tackle [E]!';
    if (r.tookCut) return 'Hold your ground';
    if (r.canShout) return this.last ? '[E] Talk them down, or keep chasing to tackle for extra pay' : '[E] Talk them down for a lead, or tackle for extra pay';
    if (r.cut) return 'Cut across to the blue ring to head them off';
    return r.winded ? 'They’re spent. Get closer to talk them down or tackle' : 'Sprint [Shift] after them. Wear them down';
  }

  paint(fx: Markers) {
    const r = this.r, sh = this.sc.sh;
    if (!r || this.ending || this.over) return;
    this.trailK = toward(this.trailK, r.cut && !r.tookCut ? 1 : 0, sh.dt * 3);
    if (r.cut && !r.tookCut) {
      const me = this.sc.me, d = dist(me, r.cut.at), u = unit(me, r.cut.at), pts: XZ[] = [];
      for (let m = d; m > 1.5; m -= 2) pts.unshift(ahead(r.cut.at, u, -m));
      this.trail = pts; this.trailAt = -d;
    }
    if (this.trailK <= 0.02 || this.trail.length < 2) return;
    fx.trail(this.trail, COOL, 1.3, this.trailAt, this.trailK);
    fx.trail(this.trail, COOL, 1.3, this.trailAt, this.trailK);
    const end = this.trail[this.trail.length - 1], d = dist(end, sh.s.here), k = clamp((d - 28) / 10) * this.trailK;
    if (k > 0.02) { const g = sh.s.ground(end, 3.2); sh.icon(this.cutIcon, g, clamp(d * 0.03, 0.8, 1.8) * k, 'shield'); }
  }

  pilot(bold: boolean): PilotHint | null {
    const r = this.r;
    if (!r) return { wait: true };
    if (this.ending) return { wait: true };
    if (this.sc.driving) return { to: r.p, press: bold && r.canHail, stop: dist(r.p, this.sc.me) < 40 };
    if (r.canTackle) return { to: r.p, press: true };
    if (bold) return { to: r.p };
    if (r.cut) return r.tookCut ? { to: r.p, wait: dist(r.p, this.sc.me) > 8 } : { to: r.cut.at };
    return { to: r.p, press: r.canShout };
  }

  end() {
    if (this.over) return;
    this.over = true;
    this.unMend(); this.unGoal(); this.unCut();
    for (const o of this.offs.splice(0)) o();
    this.lunge?.stop(); this.lunge = null;
    const f = this.fig;
    if (f) {
      f.each = undefined; f.lift = 0;
      if (!f.goal && this.r && !this.r.over && !this.ending && keeperOf(this.sc.sh)) this.flee();
      if (!f.goal) { f.place(); f.play('idle'); }
    }
  }
}
