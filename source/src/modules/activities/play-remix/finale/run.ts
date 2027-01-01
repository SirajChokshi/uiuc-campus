import { partAllowed, storyText } from '../../peaceful-story/gate.ts';
import type { XZ } from '../../../../core/data.ts';
import { yawForward } from '../../../../core/geo.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist, type Path } from '../../graph.ts';
import { offerTurn } from '../../../hud/move-guide/cues.ts';
import { easeHelp } from '../../play-story/help.ts';
import { ownerOut } from '../../nfollow/wheel.ts';
import type { GaugePanel } from '../../packs.ts';
import type { Stop } from '../../packs/story/atlas.ts';
import { getInFirst, runAhead } from '../../nfollow/hopin.ts';
import { beat, overCar, retire } from '../../packs/story/beats.ts';
import { CAST, CHIP_CAR, type Line, type Who } from '../../packs/story/cast.ts';
import { Driver, pos } from '../../packs/story/driver.ts';
import type { Trails } from '../../nstory/trail.ts';
import { EnRoute, type Wayside } from '../../packs/story/enroute.ts';
import { doorShot, rightOf } from '../../packs/story/framing.ts';
import { anim } from '../../packs/story/hooks.ts';
import { Stunts, type Mischief } from '../../packs/story/mayhem.ts';
import { allowanceFor, drivePar, tallyMark } from '../../packs/story/pacing.ts';
import type { Person } from '../../packs/story/person.ts';
import { clamp, driveHint, toPath, turnHint, turnsOf, type Turn } from '../../packs/story/rules.ts';
import { spare, strollOff } from '../../play-fix/finale/parting.ts';
import type { Char, Stage } from '../../packs/story/stage.ts';
import { kit, type Step } from '../../plan.ts';
import { rngFrom } from '../../sites.ts';
import { Lot, noticed } from '../../play-world/finale/keep.ts';
import { CREW, TIRES, type Call, type CrewId, type Fair, type Grounds, type Ledger, type Member, type Outcome, type Placed, type Rank } from './contract.ts';
import { Wavering } from '../../play-fix/finale/chase.ts';
import { footingOf, guardWalks, Stranded } from './footing.ts';
import { heard, letOut, trailFor, retime, rideAlong, rideWithChip, startClock, stopClock } from './kit.ts';
import { nest } from './nest.ts';
import { spotBy, fillTo, forced, heatFor, hostOf, leftOf, meanScore, PERKS, ridersOf, type Post, type Posts } from './plan.ts';
import { guardStage, keptStory, storyLook } from '../story-cast.ts';

const name = (c: CrewId) => CAST[c].name;
const JUNIE: Mischief = { curb: ['Junie: Cutting across? A founder’s instinct!'], close: ['Junie: Smooth as fresh varnish!'], slide: ['Junie: Show-off. I love it.'], air: ['Junie: Gerald dreamed of this!'] };
const FANS: Wayside = { title: 'Early fans', label: 'Support', cues: ['honk', 'grab'], prop: 'bag', icon: 'delivery', bonus: 2, yays: { honk: 'Hype!', grab: 'Swag!' },
  hint: { grab: 'Snag the goodie bags!' }, praise: { honk: ['Junie: Listen to them! We have fans!'], grab: ['Junie: Free pens. People go wild for free pens.'] },
  cheers: ['Lost & Found! Lost & Found!', 'See you at the table!', 'Go, Gerald, go!'] };
const CHAT: Line[][][] = [
  [['Junie: Between us? I almost shut the club down last spring.', 'Junie: I’m really glad you walked past.']],
  [['Text from Chip: Holding your table with muffins. Nobody crosses a muffin perimeter.']],
  [['Arlo: Statistically we are going to make it.', 'Sal: What are the stats?', 'Arlo: Vibes. Junie taught me.'], ['Bea: Three in the car, one still loose. Classic third act.']],
];
const JOINED: Line[] = ['Junie: Your enthusiasm is about to be tested, Vice President.', 'Junie: Remember joining for free food? Today there’s cake.', 'Junie: You asked what the club does. Today: everything.'];

interface Scene { call: Call; post: Post; member: Member; end(over?: boolean): void; got?: { score: number; choice?: Outcome['choice']; note?: string } }

export class Run {
  readonly st: Stage;
  readonly g: Grounds;
  readonly posts: Posts;
  readonly members: Record<CrewId, Member>;
  ledger: Ledger;
  readonly past: Call['past'];
  private scenes = new Map<CrewId, Scene>();
  chosen: CrewId | undefined;
  fair: Fair | null = null;
  steps: Step[] = [];
  keep: (round: number, l: Ledger) => void = () => {};

  constructor(st: Stage, g: Grounds, posts: Posts, members: Record<CrewId, Member>, ledger: Ledger) {
    this.st = st; this.g = g; this.posts = posts; this.members = members; this.ledger = ledger;
    this.past = { fund: st.recall('fund'), chip: st.recall('chip'), joined: st.recall('joined') };
    st.s.data.finale = this;
    guardWalks(st);
    guardStage(st);
    g.fans = g.fans.map((w) => storyLook(w, st.ctx?.services?.characters, 'fan'));
  }

  get rank() { return Math.min(2, this.ledger.done.length) as Rank; }
  chipCar(): Vehicle | null {
    const v = this.st.followers[0]?.car ?? this.st.get('chip')?.seat?.car ?? null;
    return v && !this.st.drivers.some((d) => d.car === v && d.leaving) ? v : null;
  }

  settle(round: number, seated = true) {
    const st = this.st;
    fillTo(this.ledger, round, this.posts);
    if (seated && st.car) for (const w of ['junie', ...ridersOf(this.ledger)] as Char[]) if (!st.get(w)?.seat) st.seat(w);
    const last = this.ledger.done[2]?.who;
    if (last && seated) this.toChip(last);
    this.dressCar();
  }
  private toChip(who: CrewId) {
    const st = this.st;
    if (!this.chipCar()) { st.leave(who); return; }
    rideWithChip(st, who, () => this.chipCar());
  }
  private dressCar() {
    const st = this.st, riders = ridersOf(this.ledger), load = riders.map((w) => this.members[w].load).find(Boolean);
    if (load && st.car && !st.car.object?.getObjectByName('story-load')) st.load(load);
    const b: NonNullable<Member['banter']> = { crash: ['Junie: Gerald believes in you less now.'], fast: ['Junie: Go, Gerald! This is what you were built for. Probably!'] };
    for (const w of riders) for (const [k, l] of Object.entries(this.members[w].banter ?? {}) as [keyof typeof b, Line[]][]) b[k] = [...l, ...(b[k] ?? [])];
    st.reactWith(b);
  }

  private chipScouts() {
    const st = this.st, f = st.followers[0];
    if (!f) return;
    const at = pos(f.car);
    if (!st.sees(at, 200) && !noticed(st, at, 4)) { st.exit('chip'); st.parkFollowers(true); return; }
    st.parkFollowers();
    const [fx, fz] = yawForward(f.car.yaw), d = new Driver(st.ctx, f.car, toPath([at, [at[0] + fx * 20, at[1] + fz * 20]]), 0);
    st.drivers.push(d);
    const was = st.s.data.leader;
    st.s.data.leader = d; retire(st, st.route(st.here, this.g.gate.lane)); st.s.data.leader = was;
    st.set.movers.add(() => {
      if (!st.s.live) return false;
      if (st.drivers.includes(d)) return true;
      if (st.get('chip')?.seat?.car === d.car) st.exit('chip');
      return false;
    });
  }
  chipReturns(stop: Stop) {
    const st = this.st;
    if (st.followers.length) return;
    const car = st.car, [hx, hz] = yawForward(car?.yaw ?? stop.yaw), k = hx * stop.dx + hz * stop.dz < 0 ? -1 : 1;
    const face = k < 0 ? this.g.A.flip(stop) : stop;
    for (const d of [-26, 30, -40, 42, -20]) {
      if (this.g.A.openRun(face.center, face.dx * Math.sign(d), face.dz * Math.sign(d), Math.abs(d) + 6) < Math.abs(d)) continue;
      const at = this.g.A.shift(face, d);
      if (noticed(st, at.lane, 4) || st.ctx.services.vehicles.near(at.lane[0], at.lane[1], 6).length) continue;
      st.exit('chip');
      const f = st.shadow(CHIP_CAR, at);
      if (f) { f.stop(); st.cast('chip', at.lane).board(f.car, 0); }
      return;
    }
  }

  gifts(first = false, drive = true) {
    const st = this.st;
    if (drive && this.past.fund === TIRES) {
      st.grant(first ? 6 : 4);
      if (first) { st.s.hud.toast('Gerald’s new tires: +6 seconds', 4); st.carry(['Junie: Feel those new tires? Best twenty-eight dollars we ever spent.']); }
    }
    if (hostOf(this.ledger) === 'arlo' && this.ledger.done.length) {
      st.grant(PERKS.arloTime);
      if (this.ledger.done.length === 1 && drive) st.s.hud.toast(`Arlo’s schedule: +${PERKS.arloTime} s on every clock`, 3.5);
    }
  }
  boost(w: Wayside): Wayside { return hostOf(this.ledger) === 'bea' && w.bonus ? { ...w, bonus: w.bonus + PERKS.beaCue } : w; }

  scene(who: CrewId): Scene {
    const had = this.scenes.get(who);
    if (had) return had;
    const st = this.st, A = this.g.A, post = this.posts[who], member = this.members[who], rank = this.rank, allies = ridersOf(this.ledger);
    const heat = heatFor(rank, hostOf(this.ledger)), offs: (() => void)[] = [];
    const F = footingOf(st);
    if (F.bad(post.spot) || !F.open(post.stop.curb, post.spot)) post.spot = spotBy(A, post.stop);
    const lot = new Lot(st, who, post.variant.id, post.spot);
    const sc: Scene = { post, member, call: null!, end: (over) => { for (const f of offs.splice(0).reverse()) f(); lot.close(over); this.scenes.delete(who); } };
    const call: Call = {
      st, A, w: this.g.w, who, variant: post.variant.id, rank, stop: post.stop, spot: post.spot, allies, ally: allies[allies.length - 1], heat, past: this.past,
      rng: rngFrom(`${this.ledger.seed}${who}`), data: { lot },
      member: () => st.get(who) ?? (st.s.elapsed > 1 ? st.enter(who, post.spot, 'wave', post.stop.lane) : st.cast(who, post.spot, 'wave', post.stop.lane)),
      bringAlly: () => {
        const p = call.ally && st.get(call.ally);
        if (!p) return undefined;
        if (p.seat) { letOut(st, p); st.follow(p, 1, undefined, true); }
        return p;
      },
      extra: (w: Who, at, pose = 'idle', face) => { const q = storyLook(w, st.ctx?.services?.characters); return keptStory(() => lot.extra(q, at, pose, face), q, st.ctx?.services?.characters); },
      prop: (kind, at, yaw, spin): Placed => lot.prop(kind, at, yaw, spin),
      cleanup: (fn) => { offs.push(fn); },
      open: (a, b) => F.clear(a, b),
      ground: (from, d, yaw) => lot.ground(from, d, yaw, () => {
        let spare: XZ | undefined;
        for (const ms of [[1, 0.75], [0.5]]) for (const o of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, 3.1]) for (const m of ms) {
          const [fx, fz] = yawForward(yaw + o), q: XZ = [from[0] + fx * d * m, from[1] + fz * d * m];
          if (A.sites.blocked(q, 1.2) || A.sites.onRoadway(q) || !A.open(from, q) || F.bad(q) || !F.open(from, q)) continue;
          if (F.built(from, q, 0.4)) return q;
          spare ??= q;
        }
        return spare ?? A.sites.nearby(from, d * 0.6, d, yaw);
      }),
      by: (list) => list[heat],
      result: (score, more) => { sc.got = { score: clamp(score, 0, 1), ...more }; },
      retime: (par) => retime(st, par),
    };
    sc.call = call;
    this.scenes.set(who, sc);
    call.member();
    post.variant.prepare?.(call);
    lot.laid();
    return sc;
  }
  private drop(who: CrewId) {
    const sc = this.scenes.get(who);
    if (!sc) return;
    sc.end();
    const p = this.st.get(who);
    if (p && !p.seat) { if (this.st.sees(p.at, 120) || noticed(this.st, p.at, 1)) this.st.leave(who); else this.st.exit(who); }
  }

  record(who: CrewId, score: number, more: Pick<Outcome, 'choice' | 'note' | 'implied'> = {}) {
    if (this.ledger.done.some((o) => o.who === who)) return;
    const o: Outcome = { who, variant: this.posts[who].variant.id, rank: this.rank, score, ...more };
    this.ledger.done.push(o);
  }

  suggest(left: CrewId[], cost: (c: CrewId) => number): CrewId {
    return forced.order?.find((c) => left.includes(c)) ?? [...left].sort((a, b) => cost(a) - cost(b))[0];
  }

  static seek(posts: Posts, round: Rank, par: number): Step {
    const guess = (forced.order ?? CREW)[round] ?? CREW[round];
    let run: Run;
    return nest({
      text: round < 2 ? 'Choose who to pick up' : 'Pick up the last of the crew', at: posts[guess].stop.lane, time: allowanceFor(par), radius: 11,
      section: { trouble: 'clock', to: posts[guess].stop.lane, yaw: posts[guess].stop.yaw },
      open: (st, sec) => {
        run = of(st); run.settle(round); run.keep(round, run.ledger);
        const left = leftOf(run.ledger), c = run.suggest(left, (w) => dist(st.here, run.posts[w].stop.center));
        run.chosen = c; sec.to = run.posts[c].stop.lane; sec.yaw = run.posts[c].stop.yaw;
        const p = st.get('chip'); if (p && !p.seat) { st.leave('chip'); for (const f of st.followers) f.car.unoccupied = false; }
      },
      build: () => [run.seeking(round)],
    });
  }

  seeking(round: Rank): Step {
    const st = this.st, left = leftOf(this.ledger), many = left.length > 1;
    interface Opt { who: CrewId; post: Post; m: Member; path: Path; turns: Turn[]; s: number; len: number; par: number; turn?: boolean }
    let opts: Opt[] = [], f: Opt, way: EnRoute | null = null, laid: Opt | null = null, stunts: Stunts | null = null, panel: GaugePanel;
    let waver: Wavering<CrewId>, t = 0, poll = 0, hold = 0, again = 0, chat: Line[][] = [], told = false, start: XZ = st.here, hit: Opt | undefined;
    const plan = (o: Opt) => { o.path = st.route(st.here, o.post.stop.lane); o.turns = turnsOf(o.path); o.s = 0; };
    const remain = (o: Opt) => o.path.length - o.s;
    const title = (o: Opt) => (many ? `Pick up ${name(o.who)} at ${o.post.stop.name}` : `Get ${name(o.who)} at ${o.post.stop.name}`);
    const lay = () => {
      way?.clear(); way = null; laid = f; along = 0;
      const w = f.post.variant.way?.(this.scene(f.who).call) ?? FANS, o = { ...this.boost(w), every: w.every ?? 140, forgive: true };
      const themed = f.path.length >= 380 ? trailFor(w) : `${w.title} `;
      st.s.data.trails = undefined;
      let e = new EnRoute(st, f.path, { ...o, title: themed });
      const tr = st.s.data.trails as Trails | undefined;
      if (tr && tr.total < 6) { e.clear(); st.s.data.trails = undefined; e = new EnRoute(st, f.path, { ...o, title: `${w.title} ` }); }
      e.own.title = w.title;
      if (e.total) { way = e; if (st.clock) st.clock.expect = e.total * (w.bonus ?? 0) * 0.6; }
      else e.clear();
    };
    let along = 0;
    const show = () => {
      if (!many) { st.s.gauges = way?.own ?? null; return; }
      panel.aside = `${round}/3 aboard`;
      panel.gauges = opts.map((o) => ({ name: `${o === f ? '▸ ' : ''}${name(o.who)} · ${round === 0 ? o.m.theme.perk : o.post.variant.title}`, value: round === 0 ? 0.95 : 0.58 }));
      panel.line = round === 0 ? `${name(f.who)} first: ${f.m.theme.name} · ${f.post.variant.title}` : `${name(f.who)} rides with you · the other goes with Chip`;
      panel.note = way?.got ? `${way.own.title} ${way.got}/${way.scored}` : 'Drive to any of them. Those left for later are in deeper trouble.';
      st.s.gauges = panel;
    };
    const c = { text: 'Choose who to pick up', par: 30 };
    return beat(c, {
      at: this.posts[left[0]].stop.lane, radius: 11, on: 'car', music: 'drive',
      past: { to: this.posts[this.chosen ?? left[0]].stop.lane, yaw: this.posts[this.chosen ?? left[0]].stop.yaw },
      open: (_s, step) => {
        opts = left.map((who) => {
          const post = this.posts[who], o = { who, post, m: this.members[who], s: 0 } as Opt;
          plan(o); o.len = Math.max(1, o.path.length); o.par = drivePar(o.path, false);
          return o;
        });
        const car = st.car, [hx, hz] = yawForward(car?.yaw ?? 0);
        const cost = (w: CrewId) => {
          const o = opts.find((q) => q.who === w)!, h = o.path.sample(Math.min(15, o.path.length));
          return o.len + (h.dx * hx + h.dz * hz < -0.3 ? 150 : 0) + (many ? Math.min(...opts.filter((q) => q !== o).map((q) => dist(o.post.stop.center, q.post.stop.center) + 1.6 * dist(q.post.stop.center, this.g.gate.center))) : 0);
        };
        for (const o of opts) { const h = o.path.sample(Math.min(15, o.path.length)); o.turn = h.dx * hx + h.dz * hz < -0.3; }
        const pick = this.suggest(left, cost);
        f = opts.find((o) => o.who === pick)!; waver = new Wavering(pick);
        const pars = opts.map((o) => o.par), mean = pars.reduce((x, y) => x + y, 0) / pars.length;
        startClock(st, (Math.max(...pars) + mean) / 2, many ? 6 : 0);
        step.at = f.post.stop.lane; step.text = title(f);
        panel = { title: round === 0 ? 'Who sets the theme?' : 'Who rides with you?', gauges: [] };
        for (const o of opts) {
          this.scene(o.who);
          if (many) st.s.cleanupStep(st.s.marker({ id: `finale-${o.who}`, at: o.post.stop.lane, kind: 'friend', label: `${name(o.who)}: ${o.post.variant.title}`, color: o.m.color }));
        }
        show();
        this.gifts(round === 0);
        if (round === 0) {
          st.sound('race_start', 0.6); st.feel(0.3);
          st.carry([JOINED[this.past.joined - 1] ?? 'Junie: Go, go, go! This is our moment!', f.post.variant.plea[0]]);
        } else st.carry(round === 1 ? ['Text from Chip: I’ll go hold our spot at the fair. Meet you there, team!', f.post.variant.plea[round]] : [f.post.variant.plea[round]]);
        if (round > 0) this.chipScouts();
        if (round === 1 && hostOf(this.ledger) === 'bea') st.s.hud.toast(`Bea’s fans: +${PERKS.beaCue} s more for every cheer`, 3.5);
        if (round === 1 && hostOf(this.ledger) === 'sal') st.s.hud.toast('Sal texted ahead: the others’ troubles are smaller', 3.5);
      },
      start: () => {
        t = poll = hold = 0; again = 2; told = false; start = st.here; hit = undefined;
        chat = CHAT[round].map((l) => heard(st, l)).filter((l, i) => l.length === CHAT[round][i].length).slice(0, 1);
        const m: Mischief = {};
        for (const src of [...ridersOf(this.ledger).map((w) => this.members[w].stunts ?? {}), JUNIE]) for (const [k, l] of Object.entries(src) as [keyof Mischief, Line[]][]) m[k] = [...(m[k] ?? []), ...l];
        if (partAllowed('mayhem:stunts')) stunts = new Stunts(st, m);
        if (!many) lay();
      },
      tick: (_s, dt, step) => {
        const v = st.car!;
        t += dt;
        for (const o of opts) { const q = o.path.project(st.here, Math.max(0, o.s - 20), o.s + 80); if (q.d < 18) o.s = q.s; }
        const moved = dist(start, st.here);
        if (many && (poll -= dt) <= 0) {
          poll = 1;
          for (const o of opts) if (o.path.project(st.here, Math.max(0, o.s - 20), o.s + 80).d >= 18) { const gone = o.len - remain(o); plan(o); o.len = gone + o.path.length; }
          if (!forced.order?.length && moved > 50) {
            const gain = (o: Opt) => (o.len - remain(o)) / o.len;
            const best = [...opts].sort((a, b) => gain(b) - gain(a))[0];
            const near = opts.find((o) => st.d(o.post.stop.lane) < 120);
            const to = near ?? (gain(best) > gain(f) + 0.12 ? best : f);
            if (to !== f) {
              f = to; this.chosen = f.who;
              if (waver.fresh(f.who)) st.carry([f.post.variant.plea[round]]);
              if (laid && laid !== f) { if (waver.relay(st.d(to.post.stop.lane))) lay(); else { way?.clear(); way = null; } }
            }
          }
          if (!laid && (moved > 70 || t > 10)) lay();
          show();
        }
        const d = st.d(f.post.stop.lane);
        st.goal = { mode: 'drive', at: f.post.stop.lane, path: f.path };
        if (d > 40) stunts?.tick(dt);
        let cue: string | undefined;
        if (way) {
          let m = way.path.project(st.here, Math.max(0, along - 30), along + 100);
          if (m.d > 25) m = way.path.project(st.here);
          if (m.d < 150) along = m.s;
          cue = way.tick(dt, along, m.d < 25 ? m.d : 1e3);
          if (laid === f && m.d < 15) st.goal = way.aim(st.goal, along, m.d);
        }
        if (!many && (again -= dt) <= 0 && f.path.project(st.here, Math.max(0, f.s - 20), f.s + 80).d >= 18) { again = 2; plan(f); }
        if (!told && chat.length && 1 - remain(f) / f.len > 0.25 && !st.busy && d > 90) { told = true; st.carry(chat[0]); }
        step.at = f.post.stop.lane; step.text = title(f);
        const shared = offerTurn(st.ctx, f.turns, f.path, f.s, d < 50);
        step.progress = d < 11 ? 'Stop here' : d < 50 ? 'Pull over here' : many && moved < 60 ? `Or ${opts.filter((o) => o !== f).map((o) => name(o.who)).join(', ')}` : shared ? cue : driveHint(turnHint(f.turns, f.s), cue);
        const at = opts.find((o) => st.d(o.post.stop.lane) < 11 || st.d(o.post.stop.center) < 11 || (st.d(o.post.stop.center) < 23 && Math.abs(v.speed) < 2));
        hold = at && Math.abs(v.speed) < 5 ? hold + dt : 0;
        if (at && hold > (st.d(at.post.stop.center) < 13 ? 0.25 : 1.2)) { hit = at; return true; }
      },
      finish: () => {
        const o = hit!;
        this.chosen = o.who;
        st.burst(o.post.stop.lane); st.feel(0.15);
        if (st.clock) st.clock.par = o.par * 1.05 + (many ? 2 : 0) + (o.turn ? 5 : 0);
        stopClock(st, 2);
        if (way?.scored && laid === o) st.rate(tallyMark(way.got, way.scored), 0.4);
        for (const q of opts) if (q !== o) this.drop(q.who);
      },
      close: () => { way?.clear(); way = null; stunts = null; },
      draw: (_s, fx) => {
        way?.draw(fx, along);
        for (const o of opts) fx.beacon(o.post.stop.lane[0], o.post.stop.lane[1], 4.5, o.m.color, o.m.icon);
      },
    });
  }

  static rescue(posts: Posts, round: Rank): Step {
    const guess = posts[(forced.order ?? CREW)[round] ?? CREW[round]];
    let run: Run, sc: Scene, phase = 0, who: CrewId = guess.who;
    const close = (r: Run) => {
      const pace = stopClock(r.st, 0), got = sc.got;
      const score = got ? got.score * 0.5 + pace * 0.5 : pace;
      r.st.rate(score, 1.5);
      r.record(who, score, { choice: got?.choice ?? (score >= 0.9 ? 'bold' : 'safe'), ...(got?.choice ? {} : { implied: true }), ...(got?.note ? { note: got.note } : {}) });
    };
    return nest({
      text: 'Help the crew out', at: guess.spot, time: allowanceFor(18), clock: true,
      section: { trouble: 'clock', to: guess.stop.lane, yaw: guess.stop.yaw, pickup: [] },
      open: (st, sec) => {
        run = of(st); phase = 0;
        fillTo(run.ledger, round, run.posts);
        const left = leftOf(run.ledger);
        who = run.chosen && left.includes(run.chosen) ? run.chosen : run.suggest(left, (w) => dist(st.here, run.posts[w].stop.center));
        const p = run.posts[who];
        sec.to = p.stop.lane; sec.yaw = p.stop.yaw; sec.pickup = round < 2 ? [who] : [];
      },
      build: (st) => {
        sc = run.scene(who);
        const c = sc.call, v = sc.post.variant;
        if (round === 2) { run.chipReturns(c.stop); if (run.chipCar()) st.carry([`Text from Chip: Gerald’s full! I swung back for ${name(who)}.`]); }
        startClock(st, v.par(c) + (v.onFoot ? 2 : 0), 6);
        st.s.data.settled = false;
        run.gifts(false, false);
        st.s.hud.toast(v.title.includes(name(who)) ? v.title : `${name(who)}: ${v.title}`, 3);
        const steps = v.play(c);
        easeHelp(st);
        return steps;
      },
      next: () => {
        phase++;
        if (phase === 1) {
          close(run);
          const p = sc.call.member(); p.watch = true;
          if (p.visible) { p.stand('idle', run.st.here); p.gesture(anim(run.st.ctx, 'cheer_pump', 'cheer'), 1.5); }
          run.st.sound('checkpoint', 0.6);
          if (round === 2) { run.toChipNow(sc); phase = 3; if (run.st.driving) return null; return run.walkBack(sc); }
          if (!run.st.driving) return run.walkBack(sc);
          phase++;
        }
        return phase === 2 ? run.boarding(sc) : null;
      },
      done: () => { sc.end(true); run.chosen = undefined; run.dressCar(); },
      skip: () => { run.record(who, 0.5); run.chosen = undefined; run.settle(round + 1); },
      close: (st) => { st.cut(0.6); if (st.s.live) run.scenes.get(who)?.end(); },
    });
  }

  walkBack(sc: Scene): Step {
    const st = this.st, { who, rank } = sc.call, me = rank < 2 ? sc.call.member() : undefined;
    const pals = (['junie', ...ridersOf(this.ledger)] as Char[]).filter((w) => w !== who).map((w) => st.get(w)).filter((p): p is Person => !!p?.visible);
    const F = footingOf(st), all = [...pals, ...(me ? [me] : [])];
    let lost = new Stranded(), moving = false, hopped = false;
    const hop = async (v: Vehicle) => {
      moving = hopped = true;
      const s = st.s;
      s.cleanup(() => { if (moving) void s.hud.fade(0, 0.3); });
      try {
        await s.hud.fade(1, 0.3);
        if (!s.live) return;
        const c = pos(v), to = [st.door(v, st.here), st.door(v, [2 * c[0] - st.here[0], 2 * c[1] - st.here[1]])].find((q) => !s.sites.blocked(q) && !F.bad(q, 0.5)) ?? st.door(v, st.here);
        await s.teleport(to, kit.yawTo(to, c));
        if (!s.live) return;
        all.forEach((p, i) => { if (p.visible && dist(p.at, c) > 8) { const q = st.door(v, to, 1 + i); p.place(q, kit.yawTo(q, c)); p.stand('idle', c); } });
        s.data.hopped = (s.data.hopped ?? 0) + 1;
      } finally { moving = false; void s.hud.fade(0, 0.4); }
    };
    return beat({ text: rank < 2 ? `Back to Gerald with ${name(who)} (F)` : 'Back to Gerald (F)' }, {
      at: carOr(st),
      past: { still: true, after: () => { st.adoptCar(); if (!st.car) return; if (st.P.vehicle && st.P.vehicle !== st.car) st.ctx.services.vehicles.exit(); if (!st.driving) st.ctx.services.vehicles.enter(st.car); } },
      open: (_s, step) => {
        all.forEach((p, i) => { if (p.visible) st.follow(p, i, () => step.at, false); });
        if (st.car && (F.bad(st.here, 0) || !F.reaches(st.here, st.door(st.car, st.here)))) lost = new Stranded(2.5);
      },
      tick: (_s, dt, step) => {
        st.adoptCar();
        const v = st.car;
        if (!v) { step.text = st.key(storyText('Find a car to drive (F)')); st.goal = { mode: 'enter', at: st.here }; return; }
        step.at = pos(v); st.goal = { mode: 'enter', at: step.at };
        if (st.onFoot && !moving && !hopped) {
          const k = st.ctx.input, push = Math.abs(k.axis('back', 'forward')) + Math.abs(k.axis('left', 'right')) > 0.2;
          if (lost.tick(dt, st.d(step.at), push)) { void hop(v); return; }
        }
        runAhead(st, v, pals); getInFirst(st, v, pals);
        if (me?.visible && me.mode === 'follow' && dist(me.at, pos(v)) < 14 && st.d(pos(v)) < 14) {
          const [fx, fz] = yawForward(v.yaw), c = pos(v), q = st.door(v, [c[0] - fz * 4, c[1] + fx * 4], 1.5);
          me.walk(q, 7, () => me.stand('idle', pos(v)));
        }
        return st.driving;
      },
      finish: () => { pals.forEach((p) => st.board(p.who)); if (st.car) st.car.indicator = null; },
      draw: (_s, fx) => { if (st.car) overCar(st, fx, st.car, 'taxi'); },
    });
  }

  toChipNow(sc: Scene) {
    const st = this.st, { who } = sc.call, p = sc.call.member(), v = this.chipCar();
    st.carry([sc.post.variant.aboard ?? sc.member.aboard, sc.member.withChip]);
    for (const w of ['junie', ...ridersOf(this.ledger)] as Char[]) { const q = st.get(w); if (!q?.seat && !q?.climbing) st.board(w); }
    if (!p.visible) return;
    spare(p);
    if (!v || dist(p.at, pos(v)) > 70) { this.jogOff(p); return; }
    p.walk(st.walkRoute(p.at, st.door(v, p.at)), 7.5, () => {
      if (p.retired || st.s.data.arrived) return;
      if (dist(p.at, pos(v)) < 4.5 || !st.sees(p.at)) { rideAlong(p, v); st.sound('car_door', 0.7, pos(v)); }
      else { this.jogOff(p); this.toChip(who); }
    });
  }

  private jogOff(p: Person) {
    const st = this.st;
    if (st.d(p.at) > 100) { st.leave(p.who); return; }
    strollOff(st, p, 6);
  }

  boarding(sc: Scene): Step {
    const st = this.st, { who, rank } = sc.call, m = sc.member;
    let t = 0, began = false, settled = 0, patience = 6;
    return beat({ text: `${name(who)} is getting in` }, {
      at: carOr(st), on: 'car', hide: () => true,
      past: { still: true, after: () => { for (const w of ['junie', ...ridersOf(this.ledger)] as Char[]) st.seat(w); } },
      open: () => {
        t = settled = 0; began = false;
        const l = [sc.post.variant.aboard ?? m.aboard];
        if (rank === 0) { l.push(m.theme.claim); st.s.hud.banner(m.theme.name, `${name(who)} picked the theme · ${m.theme.perk}`); }
        st.carry(l);
      },
      tick: (_s, dt) => {
        const v = st.car!, p = sc.call.member();
        st.brake(v, dt); t += dt;
        st.goal = { mode: 'wait', at: st.here };
        if (!began && (Math.abs(v.speed) < 0.8 || t > 1)) {
          began = true;
          for (const w of ['junie', ...ridersOf(this.ledger)] as Char[]) { const q = st.get(w); if (w !== who && !q?.seat && !q?.climbing) st.board(w); }
          if (p.seat) return true;
          patience = 7.5 + Math.max(0, dist(p.at, pos(v)) - 8) / 5;
          const [fx, fz] = yawForward(v.yaw);
          doorShot(st, v, rightOf(pos(v), fx, fz, p.at) < 0 ? -1 : 1, () => p.at);
          st.board(who, true);
        }
        if (!began) return;
        settled = p.seat && !p.inDoorway ? settled + dt : 0;
        if (settled > 0.35 || t > patience) { st.seat(who); return true; }
      },
      close: () => st.cut(0.6),
    });
  }

  ending(dress: (f: Fair) => void, seated: boolean): Fair {
    if (this.fair) return this.fair;
    const st = this.st, g = this.g;
    this.settle(3, seated);
    const l = this.ledger, host = l.done[0].who, [fx, fz] = yawForward(g.facing);
    const f: Fair = {
      ...g, st, ledger: l, host, theme: this.members[host].theme, last: l.done[2].who, riders: ['junie', ...ridersOf(l)], score: meanScore(l),
      outcome: (w) => l.done.find((o) => o.who === w)!, past: this.past, from: this.posts[l.done[2].who].stop,
      boost: (w) => this.boost(w), chipCar: () => this.chipCar(),
      at: (a, r) => [g.back[0] + fx * a - fz * r, g.back[1] + fz * a + fx * r],
    };
    this.fair = f;
    dress(f);
    return f;
  }

  chipArrives() {
    const st = this.st, f = this.fair!, v = this.chipCar();
    st.s.data.arrived = true;
    st.parkFollowers();
    for (const w of ['chip', f.last] as Char[]) {
      const p = st.get(w), car = p?.seat?.car;
      if (p && car && car !== st.car) {
        if (st.d(pos(car)) > 40) st.exit(w);
        else if (w === 'chip') { if (!ownerOut(st, w, car)) letOut(st, p); }
        else letOut(st, p);
      } else if (!p && v && st.d(pos(v)) < 40) {
        if (w !== 'chip' || !ownerOut(st, w, v)) st.cast(w, st.door(v, this.g.lawn, 1));
      }
    }
  }
}

const carOr = (st: Stage): XZ => (st.car ? pos(st.car) : st.here);
export const of = (st: Stage) => st.s.data.finale as Run;
export const chipAgain = (st: Stage, A: Grounds['A'], at: Stop) => {
  st.parkFollowers(true);
  const f = st.shadow(CHIP_CAR, A.shift(at, -16));
  if (f) st.cast('chip', pos(f.car)).board(f.car, 0); else st.exit('chip');
};
