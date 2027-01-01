import type { Object3D } from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { yawForward } from '../../../../core/geo.ts';
import type { SoundHandle } from '../../../audio/api.ts';
import type { Markers } from '../../fx.ts';
import { dist, type Path } from '../../graph.ts';
import { ahead } from '../../packs/errands/places.ts';
import { clamp } from '../../packs/errands/rules.ts';
import { heading, inView, quipOf, Stage, turn, type Person } from '../../packs/errands/stage.ts';
import type { GaugePanel, Session } from '../../packs.ts';
import { kit } from '../../plan.ts';
import { borrow, type Borrowed } from '../../play-world/errands/rover.ts';
import type { Site } from '../../sites.ts';
import { ambushOn, Track, type Course } from './courses.ts';
import { bolt, capOf, catchable, CREDIT, SLIP, creditFor, DRIVE, drive, enter, newBrain, pickTrick, roaming, taste, TRICKS, WAY_NOTE, worth, type Brain, type Mood, type State, type Trick, type Way } from './moods.ts';
import { clearErrand, errandLook, errandWearer } from '../errand-cast.ts';
import { spawning } from '../persona.ts';

export const MAKER = 'Ines', CLERK = 'Hollis', BOT = 'Biscuit', BOOK_TIP = 6;
const TEXT = `Text from ${MAKER}`;
const RED = '#ff6a4d', GREEN = '#5fc98a', BLUE = '#4fc3ff', PINK = '#ff8fc7', GOLD = '#ffd38a';
const EYES: Partial<Record<State, number>> = { boost: 0xff5a3c, tired: 0xffc23c, fake: 0xffc23c, blocked: 0x6dff8a, charmed: 0xff8fc7, read: 0xffe9a0, fetch: 0xffe9a0, come: 0xff8fc7 };
const BOOKS = ['“Intro to Napping”', '“Advanced Snacks”', '“Calculus for Squirrels”', '“The Joy of Group Work”', '“Dorm Cooking 101”', '“Parallel Parking for Robots”', '“101 Excuses for Late Essays”'];
const HALT = ['OBSTACLE DETECTED. RUDE.', 'AMBUSHED. FILING COMPLAINT.', 'HOW DID YOU GET THERE FIRST?'];
const HOMEWARD = ['Biscuit now wants to major in literature.', 'He follows anything that moves. Like a duckling.', 'Tell Hollis the wheel marks are modern art.', 'I promise the next update adds brakes.'];
const DARING = ['Vaulting? Okay, show-off. Have a bonus.', 'Full parkour for library books. Respect.'];
const PASSING = ['SCENIC DETOUR: {at}.', 'NOW TOURING {at}. NO TICKETS REQUIRED.', '{at}! EXCELLENT HIDING SPOT. ALLEGEDLY.'];

export interface Spec { at: XZ; course: Course; mood: Mood; home: Site; time: number; par: number; reward: number; n: number; need: number }
interface Drop { at: XZ; got: boolean; gone: boolean; o: Object3D; landed: boolean; off: () => void; age: number }
interface Bait { at: XZ; o: Object3D; off: () => void }

export class Chase extends Stage {
  c: Spec;
  m: Mood;
  track: Track;
  maker!: Person; clerk!: Person;
  bot!: ReturnType<Stage['props']['rover']>;
  brain: Brain;
  yaw = 0; pos: XZ;
  hits = 0; need: number;
  drops: Drop[] = [];
  t = 0; loose = false; far = 0; perk = 0; credit = 0; saved = 0;
  private earned = 0; private reachT = 0; private lost = 0; slips = 0;
  ways: Way[] = []; tricks: Trick[] = [];
  plan: 'mix' | Way = 'mix';
  panel?: GaugePanel;
  unmark = () => {};

  ambush: { at: XZ; off: () => void; held: boolean } | null = null;
  bait: Bait | null = null;
  holding = false; lures = 0;
  private likes: ReturnType<typeof taste>;
  private fetching: Drop | null = null;
  private last: Trick | null = null;
  private ambushIn = 3; private spillIn = 4; private baitIn = 0; private spooked = 0; private lureCool = 0;
  private sighted = false; private toldBooks = false; private toldAmbush = false; private toldBait = false;
  private hum?: SoundHandle;
  private way?: Path; private wayAt = 0; private wayS = 0; private puff = 0; private wob = 0; private homeT = 0;
  private jolt = 0; private pace = 0; private y = 0; private guideKey = -1; private marks: [number, number][] = [];
  private off = 0; private offTo = 0; private direct = false; private rejoin: Path | null = null; private rejoinS = 0;
  private spin = 0; private since = 0;
  private kept?: Borrowed;

  constructor(s: Session, c: Spec) {
    super(s); this.c = c; this.m = c.mood; this.need = c.need;
    this.track = new Track(c.course.path, c.at); this.pos = c.at; this.brain = newBrain(c.mood);
    this.likes = taste(c.mood); this.ambushIn = this.likes.ambushIn;
  }
  get caught() { return this.hits >= this.need; }
  get chasing() { return this.phase === 'chase' && !this.caught; }
  get gap() { return dist(this.here, this.pos); }

  override person(...a: Parameters<Stage['person']>) {
    const C = this.s.ctx.services.characters, look = errandWearer(a[0], a[2], C);
    clearErrand(this.world, a[0], look, !this.people.length, C);
    return spawning(this.s.ctx.services.pedestrians, () => super.person(a[0], a[1], look, a[3], a[4], a[5]));
  }
  private lookOf(seed: number, name: string, role: string, age: 'young' | 'grown', gender?: unknown) {
    return errandLook(seed, name, role, age, gender, this.s.ctx.services.characters);
  }
  begin() {
    const { at, home, mood: m } = this.c;
    for (let k = 0; k < 6 && dist(this.track.at().at, this.here) < 8; k++) this.track.move(2);
    const q = this.track.at();
    this.pos = q.at; this.yaw = heading(q.dx, q.dz);
    this.kept = borrow(this.world);
    if (this.kept) { this.pos = this.kept.pos; this.yaw = this.kept.yaw; this.track.s = this.track.c.path.project(this.pos).s; }
    this.bot = this.kept?.bot ?? this.props.rover();
    this.bot.eye.color.setHex(m.eyes);
    this.draw3();
    this.maker = this.person(MAKER, this.beside(this.pos, 1.8, this.yaw + 1.57), this.lookOf(17, MAKER, 'inventor', 'young'), 'kneel', this.pos);
    this.clerk = this.person(CLERK, this.onWay(home.at), this.lookOf(26, CLERK, 'clerk', 'grown', 'male'), 'hands_on_hips', at);
    this.P.focusCamera?.({ x: this.maker.body.x, y: this.maker.body.y + 1, z: this.maker.body.z }, { seconds: 1.2 });
    this.offer(`Check on ${BOT}`, this.maker, 5, () => this.release(), () => !this.loose);
    this.offer(`Hit ${BOT}’s stop button`, () => this.bot.g.position, DRIVE.reach + 0.6, () => this.grab(), () => this.chasing && catchable(this.brain),
      { why: () => (this.chasing && !catchable(this.brain) ? 'Too quick! Tire him out, head him off or lure him' : '') });
    this.offer(`Hold out the ${m.bait}`, null, 0, () => this.lure(), () => this.canLure(), { why: () => (this.chasing && this.holding && this.gap >= m.lure ? `Get within ${m.lure} m to lure ${BOT}` : '') });
    this.tell(MAKER, m.hello);
  }

  release() {
    this.loose = true;
    this.maker.idle('idle'); this.maker.act('gasp');
    this.beep(1.4);
    this.fx('dust', this.bot.g.position, { count: 3, scale: 0.5 }); this.rumble(0.4, 200); this.jolt = 1;
    this.tell(MAKER, this.m.go.replace('{to}', this.c.course.name), true);
    this.P.focusCamera?.(this.bot.g.position, { seconds: 1.5 });
    if (this.kept) { const q = this.track.c.path.project(this.pos); if (q.d > 0.2) { this.track.s = q.s; this.rejoin = this.route(this.pos, this.track.at().at, q.d > 40); this.rejoinS = 0; } }
    if (dist(this.track.at(6).at, this.here) < 4) this.track.away(this.here);
    bolt(this.brain, 1.8);
    this.hum = this.s.ctx.services.audio?.loop('engine_cart_electric', { at: this.bot.g.position, volume: 0.8 });
    this.s.cleanup(() => { this.hum?.stop(); this.s.ctx.services.audio?.setIntensity?.(null); });
    this.s.on('player:traverse', () => {
      if (!this.chasing || this.perk) return;
      this.perk = 5; this.sound('coins', 0.5); this.s.hud.toast('Parkour shortcut · +$5', 1.8); this.quip('dare', TEXT, DARING);
    });
    this.s.ctx.services.audio?.setIntensity?.(0.8, 'chase');
    this.baitIn = this.likes.baitIn;
  }

  private beep(pitch = 1, v = 1.1) { this.sound('fare_beep', v, this.bot.g.position, pitch); }
  private top() { return { x: this.pos[0], y: this.y + 1, z: this.pos[1] }; }


  grab() {
    const b = this.brain, way = b.why, n = worth(way, this.m.weak);
    this.hits = Math.min(this.need, this.hits + n); this.ways.push(way); this.since = this.t;
    const gain = Math.min(creditFor(way, this.m.weak), capOf(this.m) - this.earned);
    this.earned += gain; this.credit += gain; this.reachT = 0;
    if (way === 'lure') { this.holding = false; this.lures++; this.baitIn = this.likes.baitAgain; }
    if (this.fetching) this.fetching = null;
    this.dropAmbush();
    this.jolt = 1; this.rumble(0.6, 180);
    this.fx(way === 'lure' ? 'confetti' : 'sparks', this.top(), { count: 12, scale: 0.6 });
    this.P.character?.oneShot?.('catch', { upper: true });
    this.sound('click', 1.5); this.beep(0.8, 1.2);
    if (this.caught) {
      enter(b, 'blocked'); b.speed = 0;
      this.sound('checkpoint');
      this.s.ctx.services.audio?.setIntensity?.(null);
      this.tell(BOT, this.m.done, true);
      this.tell(TEXT, `Got him! Walk him to ${CLERK}${this.c.home.name.toLowerCase().includes('library') ? ' at the library' : ''}.`);
      return;
    }
    this.spill(true);
    const st = this.s.ctx.state; st.stamina = Math.max(st.stamina, 80);
    this.back();
    this.track.away(this.here);
    bolt(b, 2); b.charge = 1;
    this.tell(BOT, this.ways.length === 1 ? this.m.free : 'MUST ESCAPE. RECALCULATING.', true);
    this.s.hud.toast(`${WAY_NOTE[way]}${way === this.m.weak ? ' · just right for his mood' : ''}${n > 1 ? ` · counts ${n === 2 ? 'double' : 'triple'}` : ''} · ${this.hits}/${this.need}`, 2.5); this.sound('waypoint', 0.8);
  }

  private back() {
    this.direct = false; this.off = this.offTo = 0;
    const q = this.track.c.path.project(this.pos);
    this.track.s = q.s;
    this.rejoin = q.d > 1.5 ? this.route(this.pos, this.track.at().at, q.d > 40) : null; this.rejoinS = 0;
    if (!this.rejoin) this.pos = this.track.at().at;
  }


  private spill(behind = false) {
    if (this.drops.filter((d) => !d.got && !d.gone).length >= 3 || this.drops.length >= 7) return;
    const i = this.drops.length, side = i % 2 ? 1 : -1, from = this.top();
    const q = this.track.at(behind ? -3 : 7), at = this.beside(q.at, behind ? 6 : 4.5, heading(q.dx, q.dz) + side * 1.57);
    const o = this.props.book(i); o.rotation.y = this.rng() * 6;
    const g = this.s.ground(at, 0.02);
    const d: Drop = { at, got: false, gone: false, landed: false, age: 0, o, off: this.s.marker({ id: `errands-book-${i}`, at: () => at, kind: 'book', icon: 'book', label: 'Spilled books', color: GOLD }) };
    this.drops.push(d);
    this.fly(o, from, () => g, 0.8, 2, true, () => { d.landed = true; this.sound('drop', 1.2, g); });
    if (!this.toldBooks) { this.toldBooks = true; this.s.hud.toast('Books overboard! Save them, or leave them as bait', 3); }
  }
  private get lying() { return this.drops.filter((d) => d.landed && !d.got && !d.gone); }
  private clearDrop(d: Drop) { d.gone = true; d.off(); if (this.kept && d.landed) this.kept.leave(d.o); else this.vanish(d.o); }


  private placeBait() {
    if (this.bait || this.holding || this.lures >= this.likes.lures) return;
    const me = this.here, away = kit.yawTo(this.pos, me);
    for (const k of [1.3, -1.3, 0.8, -0.8, 1.9, -1.9, 0]) {
      const at = this.beside(me, this.likes.baitAt, away + k);
      if (dist(at, me) < Math.min(10, this.likes.baitAt * 0.6) || dist(at, this.pos) < 8) continue;
      const o = this.place(this.m.baitProp === 'book' ? this.props.book(3) : this.props.parcel(), at, this.rng() * 6, 0.02);
      this.appear(o);
      this.bait = { at, o, off: this.s.marker({ id: 'errands-bait', at: () => at, kind: 'goal', icon: 'star', label: `Lure: ${this.m.bait}`, color: PINK }) };
      if (!this.toldBait) { this.toldBait = true; this.tell(TEXT, this.m.weak === 'lure' ? `I stashed a ${this.m.bait} nearby. He can’t resist it!` : `There’s a ${this.m.bait} nearby if you want to try luring him.`); }
      return;
    }
    this.baitIn = 4;
  }
  private takeBait() {
    const b = this.bait!; this.bait = null; this.holding = true; b.off();
    this.sound('pickup', 1); this.rumble(0.2, 70);
    this.fly(b.o, b.o.position.clone(), () => this.hands(), 0.3, 0.3);
    this.s.hud.toast(`Got the ${this.m.bait}. Hold it out near ${BOT}`, 3);
  }
  private canLure() {
    const b = this.brain;
    return this.chasing && this.holding && this.lureCool <= 0 && b.flee <= 0 && this.gap < this.m.lure && this.gap > DRIVE.reach && (roaming(b) || b.state === 'fetch' || b.state === 'fake');
  }
  private lure() {
    const b = this.brain;
    enter(b, 'come', 'lure'); this.fetching = null; this.dropAmbush();
    this.spooked = 0; this.way = undefined; this.wayAt = 0; this.direct = true; this.rejoin = null;
    this.P.character?.oneShot?.('handoff', { seconds: 1.2, upper: true });
    this.sound('whistle', 0.6); this.beep(1.6);
    this.tell(BOT, quipOf(this.m.lured), true);
    this.s.hud.toast('Stand still and let him come to you', 2.5);
  }
  private spook() {
    this.lureCool = 4; this.back(); this.track.away(this.here);
    bolt(this.brain, 1); this.brain.charge = 0.7;
    this.slip(SLIP.startle);
    this.beep(0.7); this.tell(BOT, 'TOO PUSHY! ABORT!', true);
    this.s.hud.toast(`${BOT}: “STOMPING DETECTED. TRUST.EXE HAS CRASHED.”`, 2.5);
  }

  private slip(n: number, count = true) {
    if (capOf(this.m) === Infinity) return;
    const k = Math.min(n, SLIP.most - this.lost);
    this.lost += k; this.credit -= k;
    if (count) this.slips++;
  }


  private findAmbush() {
    const a = ambushOn(this.track, this.here, (p, q) => this.sites.clearLine(p, q) && !this.sites.fenced(p, q) && !this.sites.onRoadway(q));
    if (!a) { this.ambushIn = 1.5; return; }
    this.ambush = { at: a.at, held: false, off: this.s.marker({ id: 'errands-ambush', at: () => a.at, kind: 'goal', icon: 'flag', label: `Head ${BOT} off`, color: BLUE }) };
    if (!this.toldAmbush && this.m.weak === 'cutoff') { this.toldAmbush = true; this.quip('ambush', TEXT, 'His route’s on the map. Get to the blue ring and wait for him!'); }
  }
  private dropAmbush() { if (this.ambush) { this.ambush.off(); this.ambush = null; this.ambushIn = this.likes.ambushAgain; } }


  private trick(t: Trick) {
    const b = this.brain;
    this.last = t; this.tricks.push(t); b.next = this.m.every * (0.8 + this.rng() * 0.4);
    const T = TRICKS[t];
    switch (t) {
      case 'turbo':
        b.charge = clamp(b.charge + 0.35); b.flee = 0.8; this.sound('boost_surge', 0.6, this.bot.g.position, 1.8);
        this.fx('dust', this.bot.g.position, { count: 5, scale: 0.6 });
        break;
      case 'reverse':
        this.track.flip(); this.dropAmbush(); this.offTo = this.track.locate(this.here).off < 3 ? 2.2 : 0;
        b.speed *= 0.4; bolt(b, 1.2); b.charge = 0.7; this.sound('reverse_beep', 0.8, this.bot.g.position, 1.3); this.spin = 1;
        break;
      case 'feint':
        enter(b, 'fake'); this.sound('handbrake', 1, this.bot.g.position); this.beep(0.6);
        break;
      case 'doze':
        enter(b, 'read', 'books'); this.sound('paper', 1.2, this.bot.g.position); this.dropAmbush();
        break;
      case 'fetch': {
        const d = this.fetchable();
        if (!d) return;
        this.fetching = d; enter(b, 'fetch', 'books'); this.dropAmbush(); this.beep(1.5);
        if (this.track.locate(d.at).ahead < 0) this.track.flip();
        break;
      }
      default: { const never: never = t; return never; }
    }
    this.jolt = 0.8;
    if (T.toast) this.s.hud.toast(T.toast, 2.5);
    this.tell(BOT, quipOf(T.say), true);
  }
  private fetchable() {
    return this.lying.find((d) => { const q = this.track.locate(d.at); return d.age > 3 && Math.abs(q.ahead) > 8 && Math.abs(q.ahead) < 60 && q.off < 10; });
  }


  update(dt: number) {
    if (this.kept?.away && !this.loose) { this.kept.comeBack(dt); this.pos = this.kept.pos; this.yaw = this.kept.yaw; }
    const v = this.brain.speed;
    this.hum?.setPosition(this.bot.g.position);
    this.hum?.setVolume(v > 0.3 ? 0.5 + v / 10 : 0);
    this.hum?.setPitch(0.8 + v / 12);
    if (this.chasing && this.onFoot) {
      for (const d of this.drops) {
        if (!d.landed || d.got || d.gone) continue;
        d.age += dt;
        if (dist(d.at, this.here) > 2.8) continue;
        d.got = true; d.off(); this.saved++; if (this.saved <= 3 || capOf(this.m) === Infinity) this.credit += CREDIT.book;
        this.sound('paper', 1.2); this.sound('collect', 0.5, undefined, 1 + this.saved * 0.07); this.rumble(0.2, 70);
        this.s.hud.toast(`Saved ${quipOf(BOOKS)} · +$${BOOK_TIP}`, 1.8);
        this.fly(d.o, d.o.position.clone(), () => this.hands(), 0.3, 0.3);
        if (this.fetching === d && this.gap < 10) { this.fetching = null; this.track.away(this.here); bolt(this.brain, 1); this.brain.charge = 0.6; this.tell(BOT, 'HEY! I WAS USING THAT!', true); this.slip(SLIP.startle); this.s.hud.toast(`${MAKER}: “Ooh, right out from under his nose. He’s fuming.”`, 2.5); }
        else if (this.fetching === d) { this.fetching = null; this.spooked = 0; enter(this.brain, 'come', 'books'); this.direct = true; this.way = undefined; this.wayAt = 0; this.tell(BOT, 'MY BOOK! THE BETRAYAL!', true); }
      }
      if (this.bait && dist(this.bait.at, this.here) < 2.8) this.takeBait();
    }
    this.wob += dt; this.jolt = Math.max(0, this.jolt - dt * 2.5); this.spin = Math.max(0, this.spin - dt * 2);
    this.draw3(dt);
  }

  private draw3(dt = 0) {
    const g = this.s.ground(this.pos), b = this.bot.g, v = this.brain.speed, run = v / 8, st = this.brain.state;
    this.y = dt && Math.abs(g.y - this.y) < 1 ? this.y + (g.y - this.y) * Math.min(1, dt * 18) : g.y;
    this.pace += (v - this.pace) * Math.min(1, dt * 4);
    const hop = st === 'charmed' ? Math.abs(Math.sin(this.wob * 7)) * 0.08 : 0;
    b.position.set(g.x, this.y + hop + Math.abs(Math.sin(this.wob * 14)) * 0.02 * run + Math.sin(this.jolt * Math.PI) * 0.08, g.z);
    const wag = st === 'charmed' ? Math.sin(this.wob * 10) * 0.25 : st === 'read' ? Math.sin(this.wob * 2) * 0.15 : 0;
    b.rotation.set((v - this.pace) * 0.025 + Math.sin(this.jolt * 12) * this.jolt * 0.1 + (st === 'read' ? -0.08 : 0), this.yaw + wag, Math.sin(this.wob * 9) * 0.03 * run, 'YXZ');
  }

  private steer(to: XZ, dt: number, stop: number) {
    const gap = dist(this.pos, to);
    if (gap <= stop) return;
    let aim = to;
    if ((this.wayAt -= dt) <= 0 && gap > 8) { this.wayAt = 2; this.way = gap > 60 || !this.clear(this.pos, to) ? this.route(this.pos, to, true) : undefined; this.wayS = 0; }
    if (this.way) { this.wayS = Math.max(this.wayS, this.way.project(this.pos, this.wayS, this.wayS + 10).s); aim = this.way.length - this.wayS > 4 ? this.way.sample(this.wayS + 3).at : to; }
    this.yaw = turn(this.yaw, kit.yawTo(this.pos, aim), dt * 6);
  }

  chase(dt: number) {
    if (this.caught) return true;
    this.t += dt; this.lureCool -= dt;
    const me = this.here, gap = this.gap, b = this.brain, m = this.m;
    const [fx, fz] = yawForward(this.yaw), dx = me[0] - this.pos[0], dz = me[1] - this.pos[1];
    const fwd = dx * fx + dz * fz, side = dx * -fz + dz * fx;

    const A = this.ambush;
    if (A) {
      const left = this.track.locate(A.at).ahead, mine = dist(me, A.at);
      if (!A.held && mine < 4 && left > 6) { A.held = true; this.sound('checkpoint', 0.6); this.s.hud.toast(`In position. Wait for ${BOT}!`, 2); }
      if (A.held && mine > 8) A.held = false;
      if (left < -2 || (!A.held && left / 4.5 < mine / 7.5 - 2)) this.dropAmbush();
    } else if (roaming(b) && !this.rejoin && (this.ambushIn -= dt) <= 0) this.findAmbush();
    const lying = !!this.ambush?.held;

    if (!this.bait && !this.holding && (this.baitIn -= dt) <= 0) { this.baitIn = 5; this.placeBait(); }
    if (this.bait && dist(this.bait.at, me) > 90 && !inView(this.s.ctx, this.bait.o.position)) { this.bait.off(); this.vanish(this.bait.o); this.bait = null; }

    if (!lying && !this.rejoin && b.next <= 0) {
      const t = pickTrick(b, m, gap, !!this.fetchable(), this.last, this.rng) ?? (gap > 25 && this.fetchable() && this.rng() < this.likes.fetch ? 'fetch' : null);
      if (t) this.trick(t);
    }

    if (b.state === 'come') {
      b.want = gap > 1.8 ? Math.min(m.come + (gap > 20 ? 2 : 0), 1.5 + gap * 0.8) : 0;
      this.spooked = this.speed > 5.5 && gap < 25 ? this.spooked + dt : Math.max(0, this.spooked - dt);
      if (this.spooked > 0.7) this.spook();
      else if (gap < 2.4) { enter(b, 'charmed'); this.beep(1.8); this.sound('chime', 0.6); this.jolt = 1; }
    } else if (b.state === 'fetch' && this.fetching) {
      const left = this.track.locate(this.fetching.at).ahead;
      b.want = clamp(left * 0.8, 2, 6.5);
      if (left < 1.5) {
        const d = this.fetching; this.fetching = null;
        d.gone = true; d.off(); this.fly(d.o, d.o.position.clone(), () => this.top(), 0.4, 0.5);
        enter(b, 'read', 'books'); this.sound('paper', 1.2, this.bot.g.position);
        this.s.hud.toast(`${BOT} took his books back. Sneak up while he reads`, 2.5);
      }
    }

    if (catchable(b) && gap < DRIVE.reach + 0.6 && (this.reachT += dt) > SLIP.hesitate) this.slip(dt * SLIP.drag, false);
    else if (!catchable(b)) this.reachT = 0;
    if (m.weak === 'chase' && gap > SLIP.lagAt && this.t > 5) this.slip(dt * SLIP.lag, false);
    const before = b.state;
    const now = drive(b, m, gap, fwd, side, dt, { heat: this.c.n > 0 ? 1.03 : 0.97, ambush: lying, mine: this.speed });
    if (now) this.changed(before, now);
    const st = this.s.ctx.state; st.stamina = Math.min(100, st.stamina + dt * 4.5);
    this.far = gap > 130 ? this.far + dt : 0;
    if (this.far > 8) { this.s.fail(`${BOT} got away`); return; }

    this.move(dt, me);

    const eye = b.state === 'fake' && Math.sin(this.wob * 9) > 0.8 ? 0xff5a3c : EYES[b.state] ?? m.eyes;
    this.bot.eye.color.setHex(eye);
    if ((this.puff -= dt) <= 0) {
      this.puff = 0.5;
      if (b.state === 'tired' && gap > 4) this.fx('steam', this.top(), { count: 2, scale: 0.45 });
      else if (b.state === 'boost' && gap > 6 && this.props.fine) this.fx('dust', { x: this.pos[0], y: this.y + 0.2, z: this.pos[1] }, { count: 1, scale: 0.35 });
    }
    if (roaming(b) && (this.spillIn -= dt) <= 0) { this.spillIn = m.spill; this.spill(); }
    const sight = this.c.course.sight;
    if (!this.sighted && sight && this.t > 8 && dist(this.c.course.path.sample(sight.s).at, this.pos) < 15) {
      this.sighted = true; this.quip('sight', BOT, quipOf(PASSING).replace('{at}', sight.name.toUpperCase()));
    }
    if (gap > 60) this.quip('far', TEXT, this.holding ? `Get a bit closer and hold out the ${m.bait}!` : 'Cut across his route!', 15);

    this.show(gap);
    this.s.step.at = this.pos;
    this.s.step.progress = `${this.hits}/${this.need}`;
    this.pilot(gap);
  }

  private changed(from: State, to: State) {
    const b = this.brain;
    if (this.direct && to !== 'charmed' && to !== 'come') { this.back(); this.track.away(this.here); }
    if (from === 'fetch') this.fetching = null;
    if (to === 'blocked') {
      this.sound('bike_brake', 1.3, this.bot.g.position); this.s.hud.toast(`Headed off! ${BOT} braked for you`, 2);
      this.jolt = 1; this.quip('halt', BOT, HALT, 12); this.rumble(0.3, 120); this.dropAmbush();
    } else if (to === 'boost') {
      this.sound('boost_surge', 0.5, this.bot.g.position, 1.5);
      if (from === 'tired' || from === 'blocked') this.slip(SLIP.missed);
      if (from === 'fake') { this.s.hud.toast(`${MAKER}: “He took one improv class. One.”`, 2.5); this.tell(BOT, 'HA! METHOD ACTING!', true); this.spin = 1; }
      else if (from === 'read') { this.slip(SLIP.startle); this.s.hud.toast(`${MAKER}: “Those footsteps! He hates being interrupted mid-chapter.”`, 2.5); this.tell(BOT, 'SHHH! THIS IS A LIBRARY. OUTSIDE.', true); }
      else this.quip('boost', BOT, this.m.zoom, 12);
    } else if (to === 'tired') {
      this.sound('handbrake', 1, this.bot.g.position); this.beep(0.6, 1); this.jolt = 0.6;
      if (!this.hits) this.tell(BOT, quipOf(this.m.puff), true); else this.quip('puff', BOT, this.m.puff, 10);
    } else if (to === 'cruise' && from === 'blocked') { this.slip(SLIP.missed); this.track.away(this.here); }
    else if (to === 'cruise' && from === 'charmed') this.slip(SLIP.missed);
  }

  private move(dt: number, me: XZ) {
    const b = this.brain;
    if (this.direct) {
      this.steer(me, dt, 1.6);
      if (dist(this.pos, me) > 1.6) this.pos = ahead(this.pos, this.yaw, b.speed * dt);
      else this.yaw = turn(this.yaw, kit.yawTo(this.pos, me), dt * 5);
      return;
    }
    if (this.rejoin) {
      this.rejoinS += Math.max(b.speed, b.state === 'blocked' ? 0 : 2) * dt;
      const q = this.rejoin.sample(this.rejoinS);
      this.pos = q.at; this.yaw = turn(this.yaw, heading(q.dx, q.dz), dt * 7);
      if (this.rejoinS >= this.rejoin.length) { this.rejoin = null; this.track.s = this.track.c.path.project(this.pos).s; }
      return;
    }
    this.track.move(b.speed * dt);
    if (b.flee <= 0) this.offTo = 0;
    this.off += clamp(this.offTo - this.off, -3 * dt, 3 * dt);
    const q = this.track.at();
    let p = q.at;
    if (this.off > 0.01) {
      const o: XZ = [p[0] - q.dz * this.off, p[1] + q.dx * this.off];
      if (this.sites.blocked(o, 0.4)) this.off = this.offTo = 0; else p = o;
    }
    this.pos = p;
    this.yaw = turn(this.yaw, heading(q.dx, q.dz), dt * 7);
  }

  private show(gap: number) {
    const P = this.panel!, b = this.brain, m = this.m;
    P.aside = `${'●'.repeat(this.hits)}${'○'.repeat(this.need - this.hits)}`;
    P.gauges[0].value = b.charge;
    const lines: Record<State, string> = {
      cruise: m.tip, boost: m.weak === 'chase' ? 'Boosting! Keep the pressure on' : m.tip, tired: 'Overheated. Grab him now!', fake: 'Overheated. Grab him now!',
      blocked: 'Braked for you. Grab him now!', read: 'Reading. Walk up, don’t sprint', fetch: 'Going back for his books. Beat him there!',
      come: b.why === 'books' ? 'He wants his books back. Don’t sprint at him' : 'He’s coming. Stand still', charmed: 'Distracted! Grab him now',
    };
    P.line = this.ambush?.held && roaming(b) ? `Wait here for ${BOT}` : lines[b.state];
    P.note = this.s.car ? `Get off and grab him on foot (${this.key('vehicle')})`
      : this.far > 0 ? `${BOT} is getting away! Come back`
      : b.state === 'tired' && b.seen > 1.5 ? 'He’s about to recover!'
      : this.holding && roaming(b) ? (gap < m.lure ? `Hold out the ${m.bait} to lure him` : `${m.bait[0].toUpperCase()}${m.bait.slice(1)} in hand. Get closer`)
      : this.saved ? `Books saved: ${this.saved}` : '';
  }

  private pilot(gap: number) {
    const b = this.brain, me = this.here;
    const want: Way = this.plan === 'mix' ? this.m.weak : this.plan;
    if (catchable(b)) {
      if (gap < DRIVE.reach) { this.aim = { mode: 'use', at: this.pos }; return; }
      this.go(this.pos, !(b.state === 'read' && gap < 16)); return;
    }
    if (b.state === 'come') { if (b.why === 'books' && gap > 8) this.go(this.pos, gap > 30); else this.hold(); return; }
    if (b.state === 'fetch' && this.fetching) { this.go(this.fetching.at, true); return; }
    if (this.ambush?.held) { this.hold(); return; }
    const patient = this.t - this.since < 30;
    if (want === 'lure' && patient) {
      if (this.canLure()) { this.aim = { mode: 'use', at: me }; return; }
      if (this.bait && !this.holding) { this.go(this.bait.at, true); return; }
    }
    if (want === 'cutoff' && this.ambush && patient) { this.go(this.ambush.at, true); return; }
    if (want === 'cutoff' && patient && gap < 25 && this.t - this.since < 12) { this.hold(); return; }
    if (want === 'books' && patient) {
      const d = this.lying.filter((q) => dist(q.at, me) < 40).sort((p, q) => dist(p.at, me) - dist(q.at, me))[0];
      if (d && this.saved < 2) { this.go(d.at, true); return; }
      if (this.m.weak === 'books' && gap < 22 && this.t - this.since < 20) { this.hold(); return; }
    }
    this.go(gap < 12 && b.speed > 3 && !this.direct ? this.track.at(1.5).at : this.pos, true);
  }


  trot(dt: number) {
    const me = this.here, gap = this.gap, b = this.brain;
    let want = 0;
    if (gap > 3.5) {
      let aim = me;
      if ((this.wayAt -= dt) <= 0 && gap > 8) { this.wayAt = 2; this.way = gap > 60 || !this.sites.clearLine(this.pos, me) || this.sites.fenced(this.pos, me) ? this.route(this.pos, me, true) : undefined; this.wayS = 0; }
      if (this.way) { this.wayS = Math.max(this.wayS, this.way.project(this.pos, this.wayS, this.wayS + 10).s); aim = this.way.length - this.wayS > 4 ? this.way.sample(this.wayS + 3).at : me; }
      this.yaw = turn(this.yaw, kit.yawTo(this.pos, aim), dt * 6);
      want = Math.min(11, 2 + (gap - 3.5) * 0.9);
    }
    if ((this.homeT += dt) > 8 && this.clerk.gap > 30 && this.quip('home', TEXT, HOMEWARD, 16)) this.beep(1.2, 0.6);
    b.speed += Math.max(-10 * dt, Math.min(6 * dt, want - b.speed));
    this.pos = ahead(this.pos, this.yaw, b.speed * dt);
  }

  goHome() {
    this.phase = 'home'; this.unmark(); this.s.time = undefined; this.s.gauges = null;
    this.way = undefined; this.wayAt = 0;
    for (const d of this.drops) if (!d.got && !d.gone) this.clearDrop(d);
    if (this.bait) { this.bait.off(); this.vanish(this.bait.o); this.bait = null; }
    this.dropAmbush();
    this.clerk.idle('wave'); this.bot.eye.color.setHex(0x7fe7ff);
    enter(this.brain, 'cruise');
    this.meetHalfway();
  }

  private meetHalfway() {
    const far = this.clerk.gap;
    if (far < 70) return;
    const way = this.route(this.here, this.clerk.at, true);
    const q = this.onWay(way.sample(Math.min(way.length * 0.6, 55)).at, 10);
    if (dist(q, this.here) > far * 0.85) return;
    const a = this.clerk.actor;
    const seen = (p: XZ) => inView(this.s.ctx, this.s.ground(p)) || !!this.world?.sc.w.seen(p, 1);
    if (a?.teleport && !seen(this.clerk.at)) {
      const from = this.onWay(way.sample(Math.min(way.length, 95)).at, 10);
      if (!seen(from) && dist(from, this.here) > dist(q, this.here)) a.teleport(from, kit.yawTo(from, this.here));
    }
    this.clerk.walk(q, 4);
    this.tell(`Text from ${CLERK}`, 'Stay on that path. I’m jogging out to meet you!');
  }

  view(fx: Markers) {
    if (!this.loose) { this.point(fx, this.maker.at); return; }
    if (this.caught) { if (this.phase !== 'handed' && this.phase !== 'done') this.point(fx, this.clerk.at); return; }
    for (const d of this.drops) if (!d.got && !d.gone) fx.cue(d.at[0], d.at[1], GOLD, 'book');
    if (this.bait) fx.cue(this.bait.at[0], this.bait.at[1], PINK, this.m.baitProp === 'book' ? 'book' : 'collectibles');
    if (this.ambush) fx.beacon(this.ambush.at[0], this.ambush.at[1], 3, BLUE, 'shield', false);
    const b = this.brain;
    if (this.gap > 12) fx.cue(this.pos[0], this.pos[1], catchable(b) || b.state === 'fake' ? GREEN : b.state === 'come' ? PINK : RED, 'bolt');
    if (this.direct || this.rejoin || !roaming(b)) return;
    const k0 = Math.floor((this.track.s * this.track.dir) / 2) + 2;
    if (k0 !== this.guideKey) { this.guideKey = k0; this.marks = Array.from({ length: 16 }, (_, i) => this.track.c.at((k0 + i) * 2 * this.track.dir).at as [number, number]); }
    fx.guide(this.marks, RED, 0.5, this.guideKey * 2);
  }
}
