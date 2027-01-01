import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { yawFromDir } from '../../../../core/geo.ts';
import { roleGender, type Anim, type Appearance } from '../../../characters/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import { dist, type Path } from '../../graph.ts';
import type { Session } from '../../packs.ts';
import { kit } from '../../plan.ts';
import { pick } from '../../sites.ts';
import { Show } from '../../njobs/paradeshow.ts';
import { BAD, COOL, GOOD, WARN } from './panel.ts';
import { roleAmong } from '../../persona.ts';
import { wear, type Look } from './people.ts';
import { procession, straight, tempo } from './procession.ts';
import { FLOAT_DECK, prop } from './props.ts';
import { at, local, type Rng, type Roads, type Stop } from './roads.ts';
import { Spirit, clamp, ease, hardness, mix, paradeLevel, paradePay, paradeScore, strayed, type ParadeLevel } from './rules.ts';
import { Shift, shuffled, wageFor, type Fader, type Figure, type Setup } from './shift.ts';
import { paradeJudged } from '../../nplay/goals.ts';
import { giveWay, looseOf } from '../../play-real/traffic/loose.ts';

const WHO = 'Marshal Juniper';
const SHIRTS = ['#f26a1b', '#1c3f7a', '#f5c518', '#e2457a', '#3fb37f'];
const THEMES = ['the club fair parade', 'the welcome-week parade', 'the last-day-of-class parade', 'the alumni reunion parade', 'the intramural victory parade'];
const FLOAT_NAMES = ['the giant mortarboard', 'the rocketry club’s rocket', 'the agronomy club’s golden corn', 'the drumline’s big drum'];
const FLOAT_CREWS = ['graduate', 'rocketry club', 'agronomy club', 'drumline'];
export const floatRider = (i: number, look: Appearance, crew = FLOAT_CREWS[i] ?? 'float rider'): Look => wear(look, { role: crew });
export const floatDriver = (i: number, seed: number): Look => floatRider(i, { seed, outfit: 'casual', backpack: false });
const CHEERS: Anim[] = ['cheer', 'wave', 'clap', 'dance', 'cheer_pump', 'wave', 'film', 'cheer_jump'];
const HUSH: Anim[] = ['wave', 'idle', 'clap', 'film', 'wave'];
const ROAR: [string, string][] = [['cheer', 'horn_double'], ['applause', 'horn'], ['cheer', 'whistle'], ['bowl_roar', 'horn_double']];
const BUMPS = ['Easy! It’s a parade, not a derby.', 'Careful, half of this is papier-mâché.', 'Wave with your hand, not your bumper!'];
const LAGS = ['Keep up! The float misses you.', 'You’re falling behind. Have you seen a snail?', 'Hustle! Parades wait for no one. Mostly.'];
const PUSHES = ['Open road! Look majestic, but faster.', 'Pick it up! The tuba section is impatient.'];
export const FANS = [
  { name: 'the a cappella kids', short: 'A cappella fan', line: 'Bass drop! …I am the bass drop.' },
  { name: 'alumni in matching hats', short: 'Alum', line: 'Back in my day parades went uphill!' },
  { name: 'the robotics team', short: 'Roboticist', line: 'Beep boop. That means we love you.' },
  { name: 'proud visiting parents', short: 'Proud parent', line: 'That’s not my kid, but I’m so proud!' },
  { name: 'the competitive nappers', short: 'Napper', line: 'Five more minutes… yay…' },
  { name: 'the debate team', short: 'Debater', line: 'Point sustained: great parade!' },
  { name: 'a very confused tour group', short: 'Tourist', line: 'Is it like this every day? I’m enrolling!' },
  { name: 'the intramural champs', short: 'Intramural champ', line: 'Undefeated! Well, 4 and 3!' },
  { name: 'grad students seeing daylight', short: 'Grad student', line: 'So this is the sun. Incredible.' },
];
export const fanOf = (c: { name: string; short: string } | undefined, look: Appearance): Look => wear(look, { role: !c ? 'spectator' : roleGender(c.name) ? c.name : roleAmong(c.short, look.role) ?? c.short });
const GLORY = ['What a parade! I’m tearing up. It’s glitter.', 'Best parade ever. Don’t tell last year’s.'];
const HAIL = [(f: string) => `Next up: ${f}!`, (f: string) => `Look, ${f}. Bring the energy!`, (f: string) => `Heads up, ${f} on the curbs.`];
const MISSED = ['Tough crowd. Or you. Mostly you.', 'They came all this way for a wave!', 'Crickets. Actual crickets.'];
const HONKED = ['Honk if you love parades! …Okay, that’s enough.', 'Save some horn for the crowd, maestro.', 'Lovely tone. Deeply off-key.'];
const STARRY = ['Star collector! The kids think you’re magic.', 'Ooh, shiny. Keep grabbing those.'];
const GAP = 15, SPACING = 13;

interface Crowd { s: number; at: XZ; yaw: number; width: number; halt: boolean; spots: XZ[]; fansOf?: (typeof FANS)[number]; hailed?: boolean; done?: 'cheered' | 'missed'; gone?: boolean; fans?: Figure[]; props?: THREE.Object3D[] }
interface Star { s: number; at: XZ; got?: boolean; y?: number }
interface Float { v: Vehicle; s: number; speed: number; y: number; yaw: number; shell: THREE.Object3D; crew: { f: Figure; x: number; z: number; turn: number }[] }
interface Plan { l: ParadeLevel; path: Path; speeds: number[]; crowds: Crowd[]; stars: Star[]; looks: number[]; theme: string; seat: number; time: number }

function beside(p: Path, s: number, side = 0) {
  const q = p.sample(s), yaw = yawFromDir(q.dx, q.dz);
  return { at: local(q.at, yaw, 0, side), yaw, width: q.width };
}

export function planParade(roads: Roads, from: XZ, level: number, rng: Rng, rough: boolean): Setup<Plan> | null {
  const origin = roads.origin(from);
  if (!origin) return null;
  const l = paradeLevel(level), k = hardness(level), seat = SPACING * (l.floats - 1) + 6;
  let path = procession(roads.sites, origin.center, origin.yaw, l.length + seat + GAP, mix(0.3, 1.3, k), rng, rough);
  if (!path) path = roads.sites.graph('car').course(origin.center, 3, 300, rng);
  if (!path || path.length < 250) return null;
  const route = path, begin = seat + 60, end = route.length - GAP - 40;

  const crowds: Crowd[] = [], step = (end - begin) / l.crowds;
  for (let i = 0; i < l.crowds; i++) {
    for (const nudge of [0.5, 0.3, 0.7, 0.15, 0.85]) {
      const s = straight(route, begin + (i + nudge) * step - 10, 16, begin + (i + nudge) * step + 30);
      if (s < 0) continue;
      const c = beside(route, s + 8), spots: XZ[] = [];
      for (const side of [1, -1]) for (let j = -2; j <= 2; j++) {
        const mid = beside(route, s + 8 + j * 1.7);
        for (const extra of [1.6 + (j & 1) * 0.8, 3.2, 4.8]) {
          const q = local(mid.at, mid.yaw, 0, side * (mid.width / 2 + extra));
          if (!roads.sites.blocked(q, 0.5) && !roads.sites.onRoadway(q) && !roads.sites.fenced(mid.at, q)) { spots.push(q); break; }
        }
      }
      if (spots.length < 3 && nudge !== 0.85) continue;
      crowds.push({ s: s + 8, ...c, halt: false, spots });
      break;
    }
  }
  if (!crowds.length) return null;
  for (let h = 0; h < l.halts; h++) crowds[Math.min(crowds.length - 1, Math.floor(((h + 0.7) / (l.halts + 0.2)) * crowds.length))].halt = true;

  const stars: Star[] = [], room: number[] = [];
  for (let s = begin - 20; s < end; s += 16) if (kit.bendAt(route, s, 14) < 0.15 && crowds.every((c) => Math.abs(c.s - s) > 22)) room.push(s);
  const stride = Math.max(2, room.length / l.stars);
  for (let i = 0, n = 0; Math.floor(n) < room.length && stars.length < l.stars; i++, n += stride) {
    const s = room[Math.floor(n)], w = route.sample(s).width;
    stars.push({ s, at: beside(route, s, (i % 2 ? 1 : -1) * clamp(w / 2 - 2.8, 1, mix(2.2, 3, k))).at });
  }
  crowds.forEach((c, i) => { c.fansOf = FANS[(i + Math.abs(Math.round(route.length))) % FANS.length]; c.hailed = i % 3 === 2; });
  const speeds = tempo(route, (s) => (crowds.some((c) => Math.abs(c.s + GAP - s) < 25) ? l.slow : l.fast));
  const drive = speeds.slice(Math.floor((seat + GAP) / 5)).reduce((t, v) => t + 5 / v, 0) + l.halts * 5;
  const p0 = beside(route, seat);
  const start: Stop = { lane: p0.at, center: p0.at, curb: p0.at, yaw: p0.yaw, name: roads.sites.streetAt(p0.at) ?? 'the start', oneway: false, width: p0.width, leg: 0 };
  return { level, start, rng, roads, pay: wageFor(drive + 8, level), plan: { l, path: route, speeds, crowds, stars, seat, looks: shuffled([0, 1, 2, 3], rng), theme: pick(THEMES, rng), time: Math.ceil(drive * mix(1.9, 1.6, k) + 30) } };
}

export class ParadeShift extends Shift<Plan> {
  spirit: Spirit; floats: Float[] = [];
    pos: number; speed = 0; gap = GAP; off = 0; side = 0;
  cheered = 0; collected = 0; parade = new Show(this);
    pause = 0;
  private paused = new Set<Crowd>(); private drums?: Fader; private murmur?: Fader; private queued = 0; private astray = 0; private sinking = false; private chain = 0; private since = 9; private snap = 0; private halting = 0; private arrows = 1; private gate?: ReturnType<typeof beside>; private sweep = 0; private redraw = 0; private bumpAt = -9; private wasSlow = false; private hype = 0; private toots = 0;

  constructor(s: Session, c: Setup<Plan>, v: Vehicle) { super(s, c, v); this.verb = 'escort car'; this.spirit = new Spirit(c.plan.l); this.pos = c.plan.seat; }
  get lead() { return this.floats[0]; }
  get nextCrowd() { return this.L.crowds.find((c) => !c.done); }
  get path() { return this.L.path; }
  place(s: number): XZ { return beside(this.path, s).at; }

  start() {
    const { seat, l, looks } = this.L, v = this.ride;
    this.clearRoad(true);
    const p0 = this.s.ground(this.c.start.lane, 0.1);
    if (dist(this.here, this.c.start.lane) > 1.5) v.place(p0.x, p0.y, p0.z, this.c.start.yaw, 0);
    for (let i = 0; i < l.floats; i++) {
      const s = i ? seat - 6 - i * SPACING : seat + GAP, q = beside(this.path, s);
      const f = this.car('pickup', q.at, q.yaw, { driver: 'ai', kinematic: true, color: '#1c3f7a' });
      if (!f) { if (!i) { this.s.fail('The floats couldn’t line up'); return; } break; }
      this.S.characters?.setDriver?.(f, floatDriver(looks[i], i + 1));
      f.unoccupied = true; giveWay(f, { from: 4 }, () => { const fl = this.floats.find((o) => o.v === f); if (fl) fl.s = this.path.project(at(f.position), Math.max(0, fl.s - 20), fl.s + 30).s; });
      const shell = prop(`float${looks[i]}`, !this.low);
      shell.scale.set(f.size.x / 2.02, f.size.y / 1.92, f.size.z / 5.8);
      f.object.add(shell);
      const fl: Float = { v: f, s, speed: 0, y: this.s.ground(q.at).y, yaw: q.yaw, shell, crew: [] };
      if (i < (this.low ? 2 : 4)) for (const x of i ? [0] : [-0.5, 0.5]) {
        const c = this.person(q.at, q.yaw, floatRider(looks[i], kit.student(this.rng, { outfit: 'casual', shirt: pick(SHIRTS, this.rng), backpack: false })), 'wave');
        if (c) { c.carried = true; fl.crew.push({ f: c, x, z: -1.6, turn: x * 1.2 + Math.PI * 0.75 * (x < 0 ? -1 : 1) }); }
      }
      this.floats.push(fl); this.pose(fl);
    }
    this.drums = this.loop('amb_drumline', 1.4, this.lead.v.position, undefined, 0.8); this.murmur = this.loop('amb_crowd', 0, undefined, undefined, 0.8);
    this.say(WHO, this.s.retried ? 'Take two! Pretend that last one was rehearsal.' : `Follow ${FLOAT_NAMES[looks[0]]} and press ${this.useKey} to wow each crowd!`);
    const early = () => { const c = this.nextCrowd; return c ? (c.s - l.window - this.pos) / Math.max(3, this.ride.speed) : Infinity; };
    this.action({ label: () => (this.parade.chanting ? 'Keep chanting' : 'Cheer for the crowd'), ready: () => !!this.inWindow() || this.parade.chanting, run: () => this.cheer(), buffer: 0.7,
      soon: () => early() < 0.7, refusal: () => (this.since < 2 || !this.nextCrowd ? '' : early() < 5 ? 'Too soon. Wait until you’re beside the crowd' : 'No crowd here yet') });
    this.s.on('vehicle:horn', (e) => { if (e.vehicle !== this.ride || this.closing || this.parade.press(true)) return; if (this.inWindow()) this.cheer(); else if (early() < 0.7) this.queued = 0.7; else if (early() > 3 && ++this.toots % 3 === 0) this.chat(WHO, HONKED, 3); });
    this.goal(`Hype up ${this.L.theme}`);
    this.target = this.place(this.lead.s - GAP);
    this.show(0);
  }

  private clearBuses() {
    const buses = this.S.transit?.buses;
    if (buses?.length) for (const { vehicle: b } of [...buses]) if (b !== this.ride && b.driver !== 'player' && this.S.vehicles.all.includes(b)) this.S.vehicles.remove(b);
  }
  override lineup() { this.clearBuses(); }
  override parkedOff() { this.clearBuses(); }

  private clearRoad(all = false) {
    this.clearBuses();
    const q = this.place(this.pos + (all ? 120 : 300));
    if (all || (this.S.traffic?.count ?? 0) > 0) this.S.traffic?.clear?.(q[0], q[1], all ? 80 : 60);
  }

  private pose(f: Float, dt = 0) {
    const a = this.place(f.s - 2.5), b = this.place(f.s + 2.5), q = { at: this.place(f.s), yaw: dist(a, b) > 0.5 ? yawFromDir(b[0] - a[0], b[1] - a[1]) : f.yaw }, g = this.s.ground(q.at);
    f.yaw = q.yaw; f.y = dt && Math.abs(g.y - f.y) < 1 ? f.y + (g.y - f.y) * (1 - Math.exp(-dt * 8)) : g.y;
    const loose = looseOf(f.v);
    (loose ?? f.v).place(g.x, f.y, g.z, q.yaw, f.speed);
    if (loose) { q.at = at(f.v.position); q.yaw = f.v.yaw; }
    for (const c of f.crew) {
      c.f.p = local(q.at, q.yaw, c.z * f.shell.scale.z, c.x); c.f.yaw = q.yaw + c.turn;
      c.f.ch.object.position.set(c.f.p[0], f.y + FLOAT_DECK * f.shell.scale.y, c.f.p[1]);
      c.f.ch.object.rotation.y = c.f.yaw;
    }
  }

  private inWindow() { const c = this.nextCrowd; return c && Math.abs(c.s - this.pos) <= this.L.l.window ? c : undefined; }

  private cheer() {
    if (this.parade.press()) return;
    const c = this.inWindow();
    if (!c) return;
    this.since = 0; this.queued = 0;
    if (this.off > 8) { this.refuse('Get back in formation to cheer'); return; }
    c.done = 'cheered';
    this.cheered++;
    const perfect = Math.abs(c.s - this.pos) < this.L.l.window * 0.45;
    this.spirit.add(perfect ? 0.14 : 0.1);
    const [roar, toot] = this.any(ROAR);
    this.sound(roar, 1); this.sound(toot, 0.55);
    if (perfect) this.sound('checkpoint', 0.45, undefined, 1 + Math.min(this.combo.n, 5) * 0.04);
    this.feel(perfect ? 0.45 : 0.3, perfect ? 350 : 220);
    const v = this.ride, vel = { x: -Math.sin(v.yaw) * v.speed, y: 0, z: -Math.cos(v.yaw) * v.speed };
    for (const side of [-1, 1]) {
      const p = local(this.here, v.yaw, 4, side);
      this.S.fx?.burst('confetti', this.s.ground(p, v.size.y + 0.4), { count: perfect ? 140 : 80, scale: 1.6, velocity: vel, dir: { x: Math.cos(v.yaw) * side * 0.8, y: 1, z: -Math.sin(v.yaw) * side * 0.8 } });
    }
    this.S.fx?.burst('confetti', this.s.ground(at(this.lead.v.position), 4.5), { count: 120, scale: 1.8, velocity: vel });
    this.pop(this.here, '#ffc23c');
    c.fans?.forEach((f, n) => { f.after(n * 0.07, () => f.play(CHEERS[(n + this.cheered) % 6], 'cheer')); f.after(4.5 + n * 0.1, () => f.play('idle')); });
    for (const q of this.lead.crew) q.f.play('cheer');
    this.hype = 3;
    const n = this.combo.hit(true);
    if (n >= 2) this.award((this.c.pay * 0.1 * (1 + Math.min(n, 5) / 5)) / this.L.crowds.length, `Crowd roar ×${n}`, perfect ? '#ffc23c' : GOOD, perfect ? 'Perfect timing' : '');
    else this.panel.callout(perfect ? 'Perfect cheer!' : 'The crowd cheers!', perfect ? '#ffc23c' : GOOD);
    if (c.fansOf) this.chat(c.fansOf.short, c.fansOf.line, -4);
    this.parade.cheered(c);
    this.show(0);
  }

  crashed(force: number) {
    if (this.closing || this.s.elapsed - this.bumpAt < 1.5) return;
    const lost = this.spirit.crash(force);
    if (lost <= 0) return;
    this.bumpAt = this.s.elapsed; this.combo.hit(false);
    this.sound('ooh', clamp(force / 12, 0.5, 1)); this.panel.callout('Bump!', BAD, `The crowd winces · −${Math.max(1, Math.round(lost * 100))}% spirit`); if (lost > 0.08) this.panel.flash(BAD);
    this.feel(clamp(force / 14, 0.4, 0.8), 220);
    for (const q of this.lead.crew) q.f.act('startle');
    this.remark('bump', WHO, BUMPS, 8);
  }

  tick(dt: number) {
    const { l, speeds, path } = this.L, lead = this.lead, me = this.here;
    let pr = path.project(me, Math.max(0, this.pos - 40), this.pos + 60);
    if (pr.d > 25) { const far = path.project(me); if (far.d < pr.d - 10) pr = far; }
    this.pos = pr.s; this.side = pr.d; this.gap = lead.s - this.pos; this.off = strayed(l, this.gap, this.side, path.sample(this.pos).width);

    let want = speeds[Math.min(speeds.length - 1, Math.round(lead.s / 5))];
    const slow = want < (l.slow + l.fast) / 2 - 0.3 && this.L.crowds.some((c) => Math.abs(c.s + GAP - lead.s) < 40);
    if (!slow && this.wasSlow && this.level > 2 && this.pos < path.length - 120) this.chat(WHO, PUSHES, 4);
    this.wasSlow = slow;
    const stop = this.L.crowds.find((c) => c.halt && !this.paused.has(c) && lead.s - GAP > c.s - 8);
    if (stop) { this.paused.add(stop); this.pause = 4.5; this.snap = 0; this.say(WHO, 'Photo stop! Freeze and look photogenic.'); this.panel.callout('Photo stop!', COOL, 'Brake and hold still'); this.sound('whistle', 0.6); this.feel(0.25, 150); for (const f of stop.fans ?? []) f.play('film', 'wave'); }
    if (this.pause > 0) {
      want = 0; this.pause -= dt;
      if (this.snap < 3 && this.pause < 3 - this.snap) { this.snap++; this.sound('shutter', 0.5); if (this.snap < 3) this.panel.callout(String(3 - this.snap), COOL, 'Hold still'); }
      if (this.pause <= 0) {
        this.sound('shutter', 1); this.later(0.15, () => this.sound('shutter', 0.7));
        this.pop(this.here, '#ffffff');
        if (this.off <= 0 && Math.abs(this.ride.speed) < 2) { this.spirit.add(0.06); this.award(this.c.pay * 0.04, 'Picture perfect', '#ffc23c'); }
        else { this.panel.callout('Blurry photo', BAD, 'Hold still in formation next time'); this.sound('ooh', 0.5); }
        this.later(1.2, () => this.sound('whistle', 0.35));
      }
    } else if (this.gap > l.far + 25) want = 0;
    else if (this.gap > l.far * 0.8) want *= mix(1, mix(0.55, 0.8, hardness(this.level)), clamp((this.gap - l.far * 0.8) / 12));
    else if (this.gap < 11 && want > 2) want *= 1.25;
    this.speed = lead.speed = Math.max(0, clamp(want, lead.speed - (this.pause > 0 ? 4.5 : 3) * dt, lead.speed + 2.2 * dt));
    lead.s = Math.min(path.length, lead.s + lead.speed * dt);
    this.roll(dt);
    this.since += dt;
    if (this.queued > 0) { this.queued -= dt; if (this.inWindow()) this.cheer(); }

    this.spirit.tick(dt, this.off);
    if (this.astray < 0.5 && this.off > 0 && this.astray + dt >= 0.5) { this.sound('back', 0.7); this.feel(0.15, 80); }
    if (this.off <= 0 && this.astray > 3) { this.panel.callout('Back in formation', GOOD, '', true); this.sound('select', 0.6); }
    this.astray = this.off > 0 ? this.astray + dt : 0;
    if (this.off > 6 && this.gap > l.far) this.remark('lag', WHO, LAGS, 14);
    else if (this.off > 3 && this.gap < 4) this.remark('ahead', WHO, 'Stay behind the lead float!', 14);
    if (!this.sinking && this.spirit.value < 0.28) { this.sinking = true; this.alarm('The crowd is losing interest', 'Get back in formation'); }
    else if (this.spirit.value > 0.4) this.sinking = false;
    if (this.spirit.value <= 0) { this.s.fail('You lost your place in the parade'); return; }
    if (this.hype > 0 && (this.hype -= dt) <= 0) for (const q of lead.crew) q.f.play('wave');

    for (const c of this.L.crowds) {
      if (!c.fans && c.s - this.pos < 200) this.gather(c);
      if (!c.hailed && !c.done && c.fansOf && this.silence > 1 && c.s - this.pos < 80 && c.s - this.pos > 35) c.hailed = this.chat(WHO, this.any(HAIL)(c.fansOf.name));
      if (!c.done && this.pos > c.s + l.window) {
        c.done = 'missed'; this.combo.hit(false); this.spirit.add(-0.06); this.since = 0;
        this.panel.callout('Missed a crowd', BAD, '−6% spirit'); this.sound('ooh', 0.5); this.feel(0.3, 150);
        c.fans?.forEach((f, n) => f.after(n * 0.15, () => f.play('idle')));
        this.remark('missed', WHO, MISSED, 10);
      }
      if (c.fans?.length && !c.gone && this.pos - c.s > 60) { c.gone = true; this.linger(c.at, () => this.disband(c)); }
    }
    for (const st of this.L.stars) {
      if (st.got || st.s - this.pos > 8 || st.s < this.pos - 30) continue;
      if (dist(st.at, me) > 3) { if (st.s < this.pos - 4) this.chain = 0; continue; }
      st.got = true; this.collected++; this.spirit.add(0.03);
      this.sound('collect', 0.6, undefined, 1 + Math.min(this.chain++, 6) * 0.06); this.pop(st.at, '#ffb020'); this.touch('combo', 0.5, 90);
      this.burst('sparks', this.s.ground(st.at, 1.2), { count: 14, color: '#ffb347' });
      if (this.collected === 3) this.chat(WHO, STARRY, 2);
      if (this.collected % 3 === 0) this.award(this.c.pay * 0.02, `${this.collected} stars`, '#ffc23c', `${this.L.stars.length - this.collected} more`);
    }
    this.drums?.move(lead.v.position);
    const c = this.L.crowds.reduce((m, q) => Math.min(m, Math.abs(q.s - this.pos)), 999);
    this.murmur?.set(clamp(1.3 - c / 50, 0.2, 1.2));
    this.clearBuses();
    if ((this.sweep -= dt) <= 0) { this.sweep = 1.5; this.clearRoad(); }
    if (lead.s >= path.length - 1 || (lead.s > path.length - 20 && this.pos >= path.length - GAP - 4)) { this.arrive(); return; }
    this.hidden = this.off < (this.hidden ? 12 : 6); this.target = this.place(lead.s - GAP);
    this.parade.tick();
    this.redraw -= dt; this.show(dt);
  }
  private roll(dt: number) {
    const { l } = this.L, lead = this.lead;
    if (this.stage.cars.has(lead.v)) this.pose(lead, dt);
    for (let i = 1; i < this.floats.length; i++) {
      const f = this.floats[i];
      if (!this.stage.cars.has(f.v)) continue;
      const limit = i === 1 ? this.pos - 14 : this.floats[i - 1].s - SPACING, room = Math.min(limit, lead.s - l.far - 4 - (i - 1) * SPACING) - f.s;
      f.speed = Math.max(0, clamp(clamp(this.speed + room * 0.8, 0, Math.min(l.fast * 1.2, Math.sqrt(Math.max(0, 2 * 3 * (limit - f.s + 3))))), f.speed - 7 * dt, f.speed + 2.5 * dt));
      f.s += f.speed * dt;
      this.pose(f, dt);
    }
  }
  rest(dt: number) {
    const lead = this.lead;
    lead.speed = this.speed = Math.max(0, lead.speed - 4 * dt);
    lead.s = Math.min(this.path.length, lead.s + lead.speed * dt);
    this.halting += dt;
    if (this.halting < 6) this.roll(dt);
  }

  private gather(c: Crowd) {
    const n = this.low ? 5 : 10;
    c.fans = [];
    for (const p of shuffled(c.spots, this.rng).slice(0, n)) {
      const f = this.person(p, kit.yawTo(p, c.at), fanOf(c.fansOf, this.parade.look(c, kit.student(this.rng, { outfit: this.rng() < 0.5 ? 'casual' : 'student', shirt: this.rng() < 0.6 ? pick(SHIRTS, this.rng) : undefined, backpack: false }))), 'idle');
      if (f) { f.play(pick(HUSH, this.rng), 'wave'); f.watch(this.lead.v); c.fans.push(f); }
    }
    this.parade.dress(c);
    c.props = [];
    for (const side of [-1, 1]) {
      for (const u of [-6, 6]) {
        const p = local(c.at, c.yaw, u, side * (c.width / 2 + 1.4)), o = this.s.sites.blocked(p, 0.4) || this.s.sites.onRoadway(p) ? null : this.put('balloons', p, u);
        o?.scale.setScalar(1.2); if (o) c.props.push(o);
      }
    }
  }
  private disband(c: Crowd) { c.fans?.forEach((f) => this.drop(f)); c.fans = []; c.props?.forEach((o) => o.removeFromParent()); }

  private show(dt: number) {
    const { l, crowds, stars, path, seat } = this.L, c = this.nextCrowd, q = beside(path, this.pos);
    const right = (this.here[0] - q.at[0]) * Math.cos(q.yaw) - (this.here[1] - q.at[1]) * Math.sin(q.yaw);
    this.panel.spacing(this.gap / l.far, this.off <= 0, right / 8, dt || 1);
    if (dt && this.redraw > 0) return;
    this.redraw = 1 / 10;
    this.s.step.progress = `${Math.round(clamp((this.pos - seat) / (path.length - GAP - seat)) * 100)}% of route`;
    this.panel.bars([{ label: 'Crowd spirit', value: this.spirit.value, urgent: this.spirit.value < 0.28 },
      { label: 'Crowds cheered', value: this.cheered / crowds.length, color: '#f58a3c', text: `${this.cheered}/${crowds.length}` }]);
    this.panel.say(this.parade.hint(this.off > 0 ? (this.gap > l.far ? 'Too far back! Catch up to the lead float' : this.gap < 4 ? 'Get back behind the lead float' : 'Return to the parade route')
      : this.inWindow() ? 'Press [E] now to cheer!' : this.pause > 0 ? 'Hold still for the cameras' : c && c.s - this.pos < 70 ? 'Get ready to cheer!' : `Tail the float${stars.length ? ` · Stars ${this.collected}/${stars.length}` : ''}`));
  }

  private arrive() {
    const { crowds, stars } = this.L, score = paradeScore(this.spirit.kept, this.cheered / crowds.length, stars.length ? this.collected / stars.length : 1);
    this.murmur?.end(0.6); this.drums?.end(0.6);
    this.sound('applause', 1); this.sound('bowl_brass', 0.8); this.sound('horn_double', 0.6);
    this.parade.arrive();
    for (const f of this.floats.slice(0, 3)) { this.burst('confetti', this.s.ground(at(f.v.position), 4.5), { count: 160, scale: 1.8 }); for (const q of f.crew) q.f.play('cheer'); }
    for (const side of [-1, 1]) this.burst('confetti', this.s.ground(beside(this.path, this.path.length - GAP - 4, side * 4).at, 3), { count: 120, scale: 1.6 });
    this.panel.callout(score > 0.75 ? 'What a parade!' : 'Parade complete', '#ffc23c', `${this.cheered}/${crowds.length} crowds · ${this.collected}/${stars.length} stars`);
    paradeJudged(this.s, this.spirit.kept, this.cheered, crowds.length, this.collected, stars.length, paradeScore);
    this.finish(`${this.cheered}/${crowds.length} crowds cheered`, [WHO, score > 0.75 ? this.any(GLORY) : 'We made it! Most of the float did too.'], score, paradePay(score), 2.2);
  }

  paint(fx: Markers) {
    if (!this.floats.length) return;
    const p = this.path, pts: XZ[] = [], from = Math.ceil((this.pos + 8) / 4) * 4;
    this.arrows = clamp(this.arrows + ((this.hidden && !this.closing ? 1 : -1) * this.dt * 3));
    if (this.arrows > 0) for (let u = from; u < Math.min(p.length, this.pos + 12 + 68 * ease(this.arrows)); u += 4) pts.push(this.place(u));
    if (pts.length > 1) fx.guide(pts, this.off > 0 ? WARN : GOOD, 1.8, from);
    const c = this.nextCrowd;
    if (c && !this.closing && c.s - this.pos < 160 && c.s > this.pos + 4) this.beacon(c, c.at, 4.5, '#ffc23c', 'intro', false);
    const e = (this.gate ??= beside(p, p.length - GAP - 4));
    if (p.length - this.pos < 350) fx.gate(e.at[0], e.at[1], e.yaw, Math.max(8, e.width), '#ffffff', 'finish', 0);
    if (this.closing) return;
    this.parade.paint();
    for (const st of this.L.stars) if (!st.got && st.s > this.pos - 20 && st.s < this.pos + 220) fx.gem(st.at[0], (st.y ??= this.s.ground(st.at).y), st.at[1], st.s - this.pos < 25);
  }
}
