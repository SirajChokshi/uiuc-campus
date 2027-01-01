import { about } from '../../play-story/people.ts';
import type { Object3D } from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { yawForward } from '../../../../core/geo.ts';
import type { SoundHandle } from '../../../audio/api.ts';
import type { Markers } from '../../fx.ts';
import { dist, Path } from '../../graph.ts';
import type { GaugePanel, Session } from '../../packs.ts';
import { kit, type Plan } from '../../plan.ts';
import { pick, rngFrom, type Site } from '../../sites.ts';
import { ahead, Circuit, toPath, type Ground } from './places.ts';
import { bolt, driveRover, grabbable, newBrain, ROVER, roverScore } from './rules.ts';
import { heading, quipOf, Stage, staged, turn, type Person } from './stage.ts';

const MAKER = 'Ines', CLERK = 'Hollis', BOT = 'Biscuit', BOOK_TIP = 6, CHASE_PAR = 36;
const EYES = { cruise: 0x7fe7ff, boost: 0xff5a3c, tired: 0xffc23c, blocked: 0x6dff8a };
const STATUS = { cruise: 'Close in to bait its boost', boost: 'Boosting! Keep the pressure on', tired: 'Overheated. Grab it now!', blocked: 'Braked for you. Grab it now!' };
const BOOKS = ['“Intro to Napping”', '“Advanced Snacks”', '“Calculus for Squirrels”', '“The Joy of Group Work”', '“Dorm Cooking 101”'];
const ZOOM = ['WHEEE. FREEDOM MODE ENGAGED.', 'CAN’T RETURN BOOKS. AM READING THEM.', 'BEEP BOOP. NICE LEGS. TOO SLOW.'];
const PUFF = ['OVERHEATING. NEED TINY FAN.', 'SYSTEMS TOASTY. PLEASE WAIT.', 'RUNNING… OUT… OF… SASS.'];
const HALT = ['OBSTACLE DETECTED. RUDE.', 'AMBUSHED. FILING COMPLAINT.'];
const HOMEWARD = ['Biscuit now wants to major in literature.', about('Biscuit', '{He} follows anything that moves. Like a duckling.'), 'Tell Hollis the wheel marks are modern art.', 'I promise the next update adds brakes.'];
const SIGNED = ['One overdue robot, returned. No fines this time.', about('Ines', 'Tell Ines next time {she} can use the book drop.'), 'All accounted for. Even “Advanced Snacks.”'];
const DARING = ['Vaulting? Okay, show-off. Have a bonus.', 'Full parkour for library books. Respect.'];

interface Spec { at: XZ; path: Path; home: Site; time: number; par: number; reward: number; n: number }
interface Drop { at: XZ; got: boolean; o: Object3D; landed: boolean; off: () => void }

class Chase extends Stage {
  c: Spec;
  loop: Circuit;
  maker!: Person; clerk!: Person;
  bot!: ReturnType<Stage['props']['rover']>;
  brain = newBrain();
  along = 0; yaw = 0; pos: XZ;
  hits = 0; need: number;
  drops: Drop[] = [];
  t = 0;
  panel?: GaugePanel;
  unmark = () => {};
  private hum?: SoundHandle;
  private way?: Path; private wayAt = 0; private wayS = 0; private puff = 0; private wob = 0; private tipsOff = 0; private homeT = 0;
  constructor(s: Session, c: Spec) { super(s); this.c = c; this.loop = new Circuit(c.path); this.pos = c.at; this.need = c.n > 0 ? 4 : 3; }
  get perk() { return this.tipsOff; }
  get caught() { return this.hits >= this.need; }

  begin() {
    const { at, home } = this.c;
    this.along = this.loop.path.project(at).s;
    for (let k = 0; k < 6 && dist(this.loop.at(this.along).at, this.here) < 8; k++) this.along += 2;
    const q = this.loop.at(this.along);
    this.pos = q.at; this.yaw = heading(q.dx, q.dz);
    this.bot = this.props.rover();
    this.draw3();
    this.maker = this.person(MAKER, this.beside(this.pos, 1.8, this.yaw + 1.57), this.cast(17, undefined, 'young', MAKER), 'kneel', this.pos);
    this.clerk = this.person(CLERK, this.onWay(home.at), this.cast(26, undefined, 'grown', CLERK), 'hands_on_hips', at);
    this.P.focusCamera?.({ x: this.maker.body.x, y: this.maker.body.y + 1, z: this.maker.body.z }, { seconds: 1.2 });
    this.offer(`Check on ${BOT}`, this.maker, 5, () => this.release(), () => !this.loose);
    this.offer(`Hit ${BOT}’s stop button`, () => this.bot.g.position, ROVER.reach + 0.6, () => this.grab(), () => this.chasing && grabbable(this.brain), { why: () => (this.chasing && !grabbable(this.brain) ? 'Too quick! Wait for it to overheat' : '') });
    this.tell(MAKER, this.c.n > 0 && !this.s.retried ? `Round two. ${BOT} learned nothing.` : `Shh! ${BOT} has library books and trust issues.`);
  }
  loose = false; far = 0; cut = 0;
  private jolt = 0; private pace = 0; private y = 0; private guideKey = -1; private marks: [number, number][] = [];
  get chasing() { return this.phase === 'chase' && !this.caught; }
  get saved() { return this.drops.filter((d) => d.got).length; }

  release() {
    this.loose = true;
    this.maker.idle('idle'); this.maker.act('gasp');
    this.sound('fare_beep', 1.2, this.bot.g.position, 1.4);
    this.fx('dust', this.bot.g.position, { count: 3, scale: 0.5 }); this.rumble(0.4, 200); this.jolt = 1;
    this.tell(MAKER, `Stop ${BOT}! Those books are overdue!`, true);
    this.P.focusCamera?.(this.bot.g.position, { seconds: 1.5 });
    const gapOn = (c: Circuit, s: number) => Math.min(...[6, 12, 20, 30].map((k) => dist(c.at(s + k).at, this.here)));
    const other = new Circuit(new Path([...this.c.path.points].reverse())), back = other.path.project(this.pos).s;
    if (gapOn(other, back) > gapOn(this.loop, this.along) + 1) { this.loop = other; this.along = back; }
    bolt(this.brain, 1.8);
    this.hum = this.s.ctx.services.audio?.loop('engine_cart_electric', { at: this.bot.g.position, volume: 0.8 });
    this.s.cleanup(() => this.hum?.stop());
    this.s.on('player:traverse', () => {
      if (!this.chasing || this.tipsOff) return;
      this.tipsOff = 5; this.sound('coins', 0.5); this.s.hud.toast('Parkour shortcut · +$5', 1.8); this.quip('dare', `Text from ${MAKER}`, DARING);
    });
    this.s.ctx.services.audio?.setIntensity?.(0.8, 'chase');
  }

  grab() {
    this.hits++; this.jolt = 1; this.rumble(0.6, 180);
    this.fx('sparks', { x: this.pos[0], y: this.y + 0.8, z: this.pos[1] }, { count: 10, scale: 0.6 });
    this.P.character?.oneShot?.('catch', { upper: true });
    this.sound('click', 1.5); this.sound('fare_beep', 1.2, this.bot.g.position, 0.8);
    if (this.caught) {
      this.brain.mood = 'blocked'; this.brain.speed = 0;
      this.sound('checkpoint');
      this.s.ctx.services.audio?.setIntensity?.(null);
      this.tell(`Text from ${MAKER}`, about('Biscuit', `Got {him}! Walk {him} to ${CLERK}${this.c.home.name.toLowerCase().includes('library') ? ' at the library' : ''}.`), true);
      return;
    }
    this.drop();
    const st = this.s.ctx.state; st.stamina = Math.max(st.stamina, 80);
    bolt(this.brain, 1.5);
    this.brain.charge = 0.8;
    if (this.hits === 1) this.tell(`Text from ${MAKER}`, about('Biscuit', 'Keep at {him}! Cut {him} off to stop {him} faster.'), true);
    else this.tell(BOT, this.hits === this.need - 1 ? 'BATTERY LOW. TELL MY CHARGER I LOVE IT.' : 'STOP BUTTON IS MOSTLY DECORATIVE.', true);
    this.s.hud.toast(`${this.hits}/${this.need} · ${BOT} broke free`, 2.5); this.sound('waypoint', 0.8);
  }

  private drop() {
    const i = this.drops.length, side = i % 2 ? 1 : -1, from = { x: this.pos[0], y: this.y + 1.1, z: this.pos[1] };
    const q = this.loop.at(this.along + 9), at = this.beside(q.at, 3.2, heading(q.dx, q.dz) + side * 1.57);
    const o = this.props.book(i); o.rotation.y = this.rng() * 6;
    const g = this.s.ground(at, 0.02);
    const d: Drop = { at, got: false, landed: false, o, off: this.s.marker({ id: `errands-book-${i}`, at: () => at, kind: 'book', icon: 'book', label: 'Dropped books', color: '#ffd38a' }) };
    this.drops.push(d);
    this.fly(o, from, () => g, 0.8, 2, true, () => { d.landed = true; this.sound('drop', 1.2, g); });
  }

  update(dt: number) {
    this.hum?.setPosition(this.bot.g.position);
    this.hum?.setVolume(this.brain.speed > 0.3 ? 0.5 + this.brain.speed / 10 : 0);
    this.hum?.setPitch(0.8 + this.brain.speed / 12);
    if (this.chasing) for (const d of this.drops) if (d.landed && !d.got && dist(d.at, this.here) < 2.8 && this.onFoot) {
      d.got = true; d.off(); this.sound('paper', 1.2); this.sound('collect', 0.5, undefined, 1 + this.saved * 0.07); this.rumble(0.2, 70);
      this.s.hud.toast(`Saved ${quipOf(BOOKS)} · +$${BOOK_TIP}`, 1.8);
      this.fly(d.o, d.o.position.clone(), () => this.hands(), 0.3, 0.3);
    }
    this.wob += dt; this.jolt = Math.max(0, this.jolt - dt * 2.5);
    this.draw3(dt);
  }
  private draw3(dt = 0) {
    const g = this.s.ground(this.pos), b = this.bot.g, v = this.brain.speed, run = v / 8;
    this.y = dt && Math.abs(g.y - this.y) < 1 ? this.y + (g.y - this.y) * Math.min(1, dt * 18) : g.y;
    this.pace += (v - this.pace) * Math.min(1, dt * 4);
    b.position.set(g.x, this.y + Math.abs(Math.sin(this.wob * 14)) * 0.02 * run + Math.sin(this.jolt * Math.PI) * 0.08, g.z);
    b.rotation.set((v - this.pace) * 0.025 + Math.sin(this.jolt * 12) * this.jolt * 0.1, this.yaw, Math.sin(this.wob * 9) * 0.03 * run, 'YXZ');
  }

  chase(dt: number) {
    if (this.caught) return true;
    this.t += dt;
    const me = this.here, gap = dist(me, this.pos), [fx, fz] = yawForward(this.yaw), dx = me[0] - this.pos[0], dz = me[1] - this.pos[1];
    const fwd = dx * fx + dz * fz, side = dx * -fz + dz * fx, b = this.brain;
    const heat = this.hits ? 1 : 0.95;
    const was = driveRover(b, gap, fwd, side, dt, heat + (this.c.n > 0 ? 0.04 : 0));
    if (was === 'boost') { this.sound('boost_surge', 0.5, this.bot.g.position, 1.5); this.quip('boost', BOT, ZOOM, 12); }
    if (was === 'tired') { this.sound('handbrake', 1, this.bot.g.position); this.sound('fare_beep', 1, this.bot.g.position, 0.6); this.jolt = 0.6; if (!this.hits) this.tell(BOT, quipOf(PUFF), true); else this.quip('puff', BOT, PUFF, 10); }
    const st = this.s.ctx.state; st.stamina = Math.min(100, st.stamina + dt * 4.5);
    if (was === 'blocked') { this.sound('bike_brake', 1.3, this.bot.g.position); this.s.hud.toast(`Cut off! ${BOT} braked for you`, 2); this.cut++; this.jolt = 1; this.quip('halt', BOT, HALT, 12); this.rumble(0.3, 120); }
    this.far = gap > 120 ? this.far + dt : 0;
    if (this.far > 8) { this.s.fail(`${BOT} got away`); return; }
    this.along += b.speed * dt;
    const q = this.loop.at(this.along);
    this.pos = q.at;
    const y = heading(q.dx, q.dz);
    this.yaw = turn(this.yaw, y, dt * 7);
    this.bot.eye.color.setHex(EYES[b.mood]);
    if ((this.puff -= dt) <= 0) {
      this.puff = 0.5;
      const p = { x: this.pos[0], y: this.y + 1.1, z: this.pos[1] };
      if (b.mood === 'tired' && gap > 4) this.fx('steam', p, { count: 2, scale: 0.45 });
      else if (b.mood === 'boost' && gap > 6 && this.props.fine) this.fx('dust', { x: p.x, y: this.y + 0.2, z: p.z }, { count: 1, scale: 0.35 });
    }
    if (this.t > 4 && !this.drops.length) { this.drop(); this.s.hud.toast('Books overboard! Scoop them up for extra cash', 2.5); }
    if (gap > 55) this.quip('far', `Text from ${MAKER}`, about('Biscuit', 'Cut across! {He} only knows one route.'), 15);
    this.panel!.aside = `${'●'.repeat(this.hits)}${'○'.repeat(this.need - this.hits)}`;
    this.panel!.gauges[0].value = b.charge;
    this.panel!.line = STATUS[b.mood];
    this.panel!.note = this.s.car ? `Get off and grab it on foot (${this.key('vehicle')})` : this.far > 0 ? `${BOT} is getting away! Come back` : b.mood === 'tired' && b.seen > 1.5 ? 'It’s about to recover!' : '';
    if (this.far > 0 && this.far - dt <= 0) { this.sound('error', 0.6); this.rumble(0.4, 250); }
    this.s.step.at = this.pos;
    this.s.step.progress = `${this.hits}/${this.need}`;
    this.go(gap < 12 && b.speed > 3 ? this.loop.at(this.along + 1.5).at : this.pos, true);
    if (gap < ROVER.reach && grabbable(b)) this.aim.mode = 'use';
  }
  trot(dt: number) {
    const me = this.here, gap = dist(me, this.pos), b = this.brain;
    let want = 0;
    if (gap > 3.5) {
      let aim = me;
      if ((this.wayAt -= dt) <= 0 && gap > 8) { this.wayAt = 2; this.way = gap > 60 || !this.sites.clearLine(this.pos, me) || this.sites.fenced(this.pos, me) ? this.route(this.pos, me, true) : undefined; this.wayS = 0; }
      if (this.way) { this.wayS = Math.max(this.wayS, this.way.project(this.pos, this.wayS, this.wayS + 10).s); aim = this.way.length - this.wayS > 4 ? this.way.sample(this.wayS + 3).at : me; }
      this.yaw = turn(this.yaw, kit.yawTo(this.pos, aim), dt * 6);
      want = Math.min(11, 2 + (gap - 3.5) * 0.9);
    }
    if ((this.homeT += dt) > 6 && this.clerk.gap > 30 && this.quip('home', `Text from ${MAKER}`, HOMEWARD, 16)) this.sound('fare_beep', 0.6, this.bot.g.position, 1.2);
    b.speed += Math.max(-10 * dt, Math.min(6 * dt, want - b.speed));
    this.pos = ahead(this.pos, this.yaw, b.speed * dt);
  }

  meetHalfway() {
    if (this.clerk.gap < 140) return;
    const way = this.route(this.clerk.at, this.here);
    const q = this.onWay(way.sample(way.length * 0.45).at, 10);
    if (dist(q, this.here) > this.clerk.gap * 0.75) return;
    this.clerk.walk(q, 4);
    this.tell(`Text from ${CLERK}`, 'Stay on that path. I’m jogging out to meet you!');
  }

  view(fx: Markers) {
    if (!this.loose) { this.point(fx, this.maker.at); return; }
    if (this.caught) { if (this.phase !== 'handed' && this.phase !== 'done') this.point(fx, this.clerk.at); return; }
    for (const d of this.drops) if (!d.got) fx.cue(d.at[0], d.at[1], '#ffd38a', 'book');
    const gap = dist(this.pos, this.here);
    if (gap > 12) fx.cue(this.pos[0], this.pos[1], grabbable(this.brain) ? '#5fc98a' : '#ff6a4d', 'bolt');
    const k0 = Math.floor(this.along / 2) + 2;
    if (k0 !== this.guideKey) { this.guideKey = k0; this.marks = Array.from({ length: 12 }, (_, i) => this.loop.at((k0 + i) * 2).at as [number, number]); }
    fx.guide(this.marks, '#ff6a4d', 0.5, this.guideKey * 2);
  }
}

export function findCourse(g: Ground) {
  const want = (g.find(/bardeen/i, /^grainger/i) ?? g.fallback(0)).at;
  const anchors = [want, g.sites.spawn, ...g.sites.landmarks.slice(0, 4).map((l) => l.at)];
  for (const a of anchors) {
    const path = g.circuit(g.sites.outsideVista(a), g.big ? 420 : 260, 'rover');
    if (path) return { path, at: g.base(path.points[0].at, 4) };
  }
  const loop = (r: number, c: XZ) => Array.from({ length: 13 }, (_, i) => ahead(c, ((i % 12) / 12) * Math.PI * 2, r));
  for (const r of [45, 32, 24]) for (let i = 0; i < 24; i++) {
    const c = ahead(g.sites.spawn, i * 2.4, i * 12), pts = loop(r, c);
    if (pts.every((q, k) => !g.sites.blocked(q, 2) && !g.sites.onRoadway(q) && (!k || (g.sites.clearLine(pts[k - 1], q) && !g.sites.fenced(pts[k - 1], q) && !g.sites.blocked(ahead(pts[k - 1], kit.yawTo(pts[k - 1], q), dist(pts[k - 1], q) / 2), 1.5)))))
      return { path: toPath(pts), at: g.base(pts[0], 4) };
  }
  return null;
}

export function planChase(g: Ground, c: { path: Path; at: XZ }, n: number, rng: () => number): Plan | null {
  if (n <= 0) rng = rngFrom('errands-rover-first');
  const path = n > 0 && n % 2 ? new Path([...c.path.points].reverse()) : c.path;
  const libs = g.sites.landmarks.filter((l) => l.buildingId && g.sites.geo.buildings.get(l.buildingId)?.kind === 'library' && dist(l.at, c.at) > 30 && dist(l.at, c.at) < 450)
    .concat(g.sites.buildingsAround(c.at, 30, 450, /^library$/, 4));
  const near = kit.nearest(libs, c.at);
  const home = (near.length ? (n <= 0 ? near[0] : pick(near.filter((l) => dist(l.at, c.at) < dist(near[0].at, c.at) + 120), rng)) : null) ?? g.sight(c.at, g.m(80), g.m(160), rng, n < 0);
  if (!home) return null;
  const par = CHASE_PAR + (n > 0 ? 18 : 0), time = n > 0 ? 160 : 130, reward = kit.wage(par + 35, 0.85);
  const spec: Spec = { at: c.at, path, home, time, par, reward, n };
  const finish = (r: Chase) => {
    const score = roverScore(r.t - r.cut * 4, par), books = r.saved;
    r.settle(score, reward, `${BOT} caught in ${Math.round(r.t)} s${books ? `, ${books} ${books === 1 ? 'pile' : 'piles'} of books saved` : ''}`, reward * 0.4 * score + books * BOOK_TIP + r.perk);
    r.s.plan.finale = [CLERK, quipOf(SIGNED)];
  };
  return staged((s) => new Chase(s, spec), [
    { text: `See what ${MAKER} built`, at: c.at, tick: (r) => { r.phase = 'meet'; r.s.step.at = r.maker.at; r.go(r.maker.at, false, false, 3.5); r.s.step.progress = r.blocked() || undefined; return r.loose; } },
    { text: `Catch ${BOT} the rover`, at: path.points[0].at, time, quiet: true, enter: (r) => { r.phase = 'chase'; r.s.ctx.state.stamina = 100; r.panel = r.gauges(BOT, 'Boost charge'); r.unmark = r.s.marker({ id: 'errands-rover', at: () => r.pos, kind: 'goal', icon: 'target', label: BOT, color: '#ff6a4d' }); }, hide: (r) => dist(r.pos, r.here) < 30, tick: (r, dt) => r.chase(dt) },
    { text: `Walk ${BOT} to ${CLERK}`, at: home.at, enter: (r) => {
      r.phase = 'home'; r.unmark(); r.s.time = undefined; r.s.gauges = null; finish(r);
      for (const d of r.drops) if (!d.got) { d.off(); r.vanish(d.o); }
      r.clerk.idle('wave'); r.meetHalfway(); r.bot.eye.color.setHex(EYES.cruise);
      r.offer('Return the books', r.clerk, 4, () => { r.clerk.idle('idle'); r.pass(r.props.book(1), r.clerk); r.phase = 'handed'; r.s.hush(); r.after(0.9, () => { r.phase = 'done'; }); }, () => r.phase === 'home');
    }, tick: (r, dt) => {
      r.trot(dt); r.s.step.at = r.clerk.at;
      if (r.phase !== 'home') { r.hold(); return r.phase === 'done'; }
      r.s.step.progress = r.blocked() || undefined;
      r.go(r.clerk.at, true, false, 2.8);
    } },
  ], { reward, script: { timeout: about('Biscuit', `${BOT} ran off to start {his} own book club`), crowd: 0.5, traffic: 0.5 } });
}
