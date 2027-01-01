import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import { firstName, nameFor, personaOf, type Appearance } from '../../../characters/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { RideAlong } from '../../bugseat/ridealong.ts';
import { dist } from '../../graph.ts';
import type { Session } from '../../packs.ts';
import { findOnward } from '../../play-popin/onward.ts';
import { kit } from '../../plan.ts';
import { Haul } from '../../njobs/haul.ts';
import { BAD, COOL, GOOD, GREY, WARN } from './panel.ts';
import { prop } from './props.ts';
import { local, type Rng, type Roads, type Stop } from './roads.ts';
import { CARGO, Load, cargoPay, clamp, driveTime, ease, moveLevel, type CargoKind, type MoveLevel } from './rules.ts';
import { NAMES, Shift, shuffled, wageFor, type Figure, type Setup } from './shift.ts';
import { moveJudged } from '../../nplay/goals.ts';
import { kept, person, restore, wear, type Look } from './people.ts';

const HOMES = /^(dorm|residential)/;
const PAVEMENT = ['That’s a lawn! Lawns have lumps!', 'Why are we farming?', 'The road! Remember the road?'];
const OKAY = ['A few scuffs. Character!', 'Slightly haunted now. I’ll take it.', 'Close enough to perfect. Thanks!'];
const BRACED = ['Strapped in. Feel that security.', 'Good call. Hold on, everybody.', 'Now we’re cooking. Carefully.'];
const KNOCK: Record<string, [string, string]> = { dresser: ['impact_wood', 'wood_break'], bookshelf: ['impact_wood', 'wood_break'], fishtank: ['splash', 'glass_break'], cake: ['impact_soft', 'impact_soft'], dishes: ['dishes', 'glass_break'], tv: ['impact_plastic', 'glass_break'] };
const TIP = { turns: 'Slow down before corners', brakes: 'Brake early and gently', bumps: 'Stay on smooth pavement' };

interface Leg { from?: Stop; to: Stop; cargo: CargoKind; name: string; look: Look; friend: Look; approach: number; time: number }
interface Plan { l: MoveLevel; legs: Leg[] }

export function movers(from: string | undefined, to: string, look: Appearance, taken?: Set<string>) {
  const { gender, role } = wear(look, { role: 'resident', place: [from, to] });
  const name = personaOf({ gender, role, seed: look.seed, names: NAMES.filter((n) => !taken?.has(n)) }).name;
  const who = person(look, { name, gender, role: 'resident', place: [from, to] }, taken, NAMES);
  return { ...who, friend: wear({ seed: (look.seed ?? 1) + 17, outfit: 'casual', backpack: false }, { role: 'resident', place: [to] }) };
}

export function moversBack(g: { name: string; look: Appearance; friend?: Appearance }, from: string | undefined, to: string, C?: Parameters<typeof restore>[2], taken?: Set<string>) {
  const { look } = restore(g.look, { name: g.name, role: g.look.role || 'resident', place: [from, to] }, C);
  let name = nameFor(look.gender, look.seed ?? 0, g.name, NAMES);
  for (let i = 1; name !== g.name && taken?.has(name) && i < 20; i++) name = firstName(look.gender, `${g.name}:${i}`, NAMES.filter((n) => !taken.has(n)));
  taken?.add(name);
  return { look, name,
    friend: restore(g.friend ?? { seed: (g.look.seed ?? 1) + 17, outfit: 'casual', backpack: false }, { role: 'resident', place: [to] }, C).look };
}

export function planMoving(roads: Roads, from: XZ, level: number, rng: Rng, rough: boolean): Setup<Plan> | null {
  const start = roads.origin(from);
  if (!start) return null;
  const l = moveLevel(level), kinds = shuffled(CARGO, rng), names = new Set<string>(), legs: Leg[] = [];
  const order = kinds.filter((c, i) => kinds.findIndex((o) => o.weak === c.weak) === i);
  let prev = start.center, work = 0;
  let came = prev, prevName: string | undefined;
  const avoid = [start.lane];
  for (let i = 0; i < l.drops; i++) {
    const src = i === 0 ? roads.find(prev, 80, 260, rng, { avoid, kinds: rough ? undefined : HOMES, homes: true, rough }) : undefined;
    if (i === 0 && !src) return null;
    const a = src?.center ?? prev;
    if (src) avoid.push(src.lane);
    const to = findOnward(roads, came, a, l.far * 0.55, l.far, rng, { avoid, kinds: rough ? undefined : HOMES, homes: true, anchor: start.center, rough });
    if (!to) { if (i) break; return null; }
    avoid.push(to.lane);
    legs.push({ from: src ?? undefined, to, cargo: order[i], ...movers(src?.name ?? prevName, to.name, kit.student(rng, { outfit: rng() < 0.5 ? 'casual' : 'student', backpack: false }), names),
      approach: src ? driveTime(src.leg, level, 7.5, 10, 16) : 0, time: driveTime(to.leg, level, 7, 9, 14) });
    work += ((src?.leg ?? 0) + to.leg) / 10 + 10;
    came = a; prev = to.center; prevName = to.name;
  }
  return { level, start: roads.origin(from, legs[0].from!.lane) ?? start, rng, roads, pay: wageFor(work, level), plan: { l, legs }, room: { prefer: ['veh_car_pickup'] } };
}

const tmp = new THREE.Vector3();

export class MovingShift extends Shift<Plan> {
  i = 0; load: Load | null = null; phase: 'fetch' | 'haul' = 'fetch';
  private bed = new THREE.Group(); private cargo?: THREE.Group; private boxes: THREE.Object3D[] = [];
  private loose?: { o: THREE.Object3D; p: XZ; off: () => void; age: number };
  private spilled = false; private fig: Figure | null = null; private pile?: THREE.Object3D; private wait = 0;
  private accel = 0; private lateral = 0; private sp = 0; private yaw = 0; private calm = 1; private rough = 0; private offRoad = false; private probe = 0; private show = 0; private rattle = 0; private creak = 0; private bump = 0; private fragile = false; private squash = 0;
  private scores: number[] = [];
  haul = new Haul(this);
  private guest: RideAlong | null = null;
  private tale?: string; private chats = 0; private dashed = 0;

  constructor(s: Session, c: Setup<Plan>, v: Vehicle, tale?: string) { super(s, c, v); this.verb = 'truck'; this.tale = tale;
    this.settleMovers(); }
  private settleMovers() {
    const taken = new Set(this.L.legs.map((g) => g.name));
    this.L.legs.forEach((g, i) => {
      const b = moversBack(g, g.from?.name ?? this.L.legs[i - 1]?.to.name, g.to.name, this.S.characters, taken);
      g.name = b.name; g.look = kept(g.look, b.look); g.friend = g.friend ? kept(g.friend, b.friend) : b.friend;
    });
  }
  get leg() { return this.L.legs[this.i]; }

  start() {
    this.settleMovers();
    const v = this.ride, pickup = v.kind === 'pickup';
    this.attach(this.bed, 0, pickup ? v.size.y * 0.62 : v.size.y, pickup ? v.size.z * 0.31 : v.size.z * 0.08);
    this.action({ label: () => 'Brace the load', ready: () => !!this.load && this.phase === 'haul' && this.wait <= 0 && this.load.cooldown <= 0, run: () => this.brace(),
      soon: () => !!this.load && this.load.cooldown <= 0.4 && this.wait <= 0.4,
      refusal: () => (!this.load || this.wait > 0 ? '' : this.load.braced ? 'The load is already braced' : `Brace ready in ${Math.ceil(this.load.cooldown)}s`) });
    const leg = this.leg;
    this.say(leg.name, leg.cargo.ask);
    this.goal(`Fetch the ${leg.cargo.name}`, leg.from!.lane);
    this.meet(leg.from!, leg.look);
    const yaw = kit.yawTo(leg.from!.curb, leg.from!.center);
    this.pile = this.put(leg.cargo.id, this.kerb(leg.from!), yaw + Math.PI);
    this.panel.bars([]); this.panel.say('Stop in the ring by the customer');
    this.progress();
  }

  private brace() {
    if (!this.load?.brace()) return;
    this.sound('handbrake', 1); this.sound('cloth', 0.9); this.sound('drop', 0.8); this.feel(0.35, 140); this.squash = 1; this.show = 0;
    this.panel.callout('Load braced', COOL);
    this.chat(this.leg.name, BRACED, 2);
  }

  takeIn(f: Figure, goal: XZ, speed: number, done: () => void) {
    this.guest = RideAlong.board(this, f, (sec) => { this.wait = Math.max(this.wait, sec); }, done);
    if (this.guest) this.addTime(2); else super.takeIn(f, goal, speed, done);
  }

  private progress() { this.s.step.progress = this.L.legs.length > 1 ? `${this.scores.length}/${this.L.legs.length} moved` : ''; }
  private kerb(st: Stop, other = false): XZ {
    const yaw = kit.yawTo(st.curb, st.center), free = (x: number) => { const q = local(st.curb, yaw, 0.4, x); return !this.s.sites.blocked(q, 0.7); };
    const side = free(1.7) ? 1.7 : -1.7;
    if (!other) return local(st.curb, yaw, 0.4, side);
    return local(st.curb, yaw, 0.4, free(-side) ? -side : side * 2);
  }
  private meet(st: Stop, look: Appearance) { this.fig = this.person(st.curb, kit.yawTo(st.curb, st.center), look, 'idle'); this.fig?.watch(this.ride); }

  tick(dt: number) {
    const leg = this.leg, f = this.fig;
    if (f && !f.moving && this.target) { const near = dist(f.p, this.here) < 45; if (near !== (f.anim === 'wave')) { f.play(near ? 'wave' : 'idle'); if (near) f.face(this.here); } }
    if (this.wait > 0) { this.wait -= dt; this.still(dt); return; }
    if (this.phase === 'fetch') { this.dashed += dt; if (this.parked(leg.from!.lane, 13, dt)) this.take(leg.cargo.line); return; }
    this.sense(dt);
    const L = this.load!, cooling = L.cooldown > 0, lost = L.tick(dt, this.accel, this.lateral, this.rough);
    if (cooling && L.cooldown <= 0) this.sound('toggle', 0.5);
    this.haul.tick(dt);
    this.bump = Math.max(0, this.bump - dt);
    this.rattle -= dt; this.creak -= dt;
    if (lost > 0 && this.rattle <= 0) {
      const hard = clamp(0.35 + (lost / Math.max(dt, 0.01)) * 4, 0.35, 1);
      this.rattle = 0.45;
      this.sound(KNOCK[leg.cargo.id][0], hard); this.feel(hard * 0.5, 150);
      this.remark('ouch', leg.name, this.rough > 6 && L.lean < 1 ? PAVEMENT : leg.cargo.ouch, 7);
    }
    else if (L.lean > 0.75 && this.creak <= 0) {
      this.creak = 1.2; this.sound(KNOCK[leg.cargo.id][0], 0.25, undefined, 0.8); this.feel(0.15, 80);
    }
    if (!this.spilled && L.condition < 0.65 && Math.abs(this.ride.speed) > 4) this.spill();
    if (!this.fragile && L.condition < 0.25 && L.condition > 0) { this.fragile = true; this.alarm('Barely holding together', 'Easy now, or it’s ruined'); }
    if (this.loose) {
      this.loose.age += dt;
      if (this.loose.age > 1.5 && dist(this.here, this.loose.p) < 5.5) {
        const o = this.loose.o;
        this.recover();
        const at0 = o.position.clone(), k = o.scale.x;
        this.root.add(o);
        this.stage.animate(0.35, (u) => { o.position.lerpVectors(at0, this.bed.getWorldPosition(tmp), ease(u)); o.position.y += Math.sin(u * Math.PI); o.scale.setScalar(k * (1 - 0.6 * u)); }, () => { o.removeFromParent(); for (const b of this.boxes) b.visible = true; });
        L.condition = clamp(L.condition + 0.12); this.fragile = false;
        this.sound('pickup'); this.panel.callout('Box recovered', GOOD, '+12% cargo'); this.feel(0.3);
      }
    }
    if (L.condition <= 0) { this.sound(KNOCK[leg.cargo.id][1]); this.s.fail(`The ${leg.cargo.name} is ruined`); return; }
    if (this.silence > 6 && this.chats < leg.cargo.chat.length && L.lean < 0.6 && dist(this.here, leg.to.lane) > 70 && this.chat(leg.name, leg.cargo.chat[this.chats])) this.chats++;
    this.panel.balance(L.x, L.z, L.braced);
    if ((this.show -= dt) <= 0) {
      this.show = 1 / 10;
      this.panel.bars(this.haul.bars([{ label: cap(leg.cargo.name), value: L.condition, urgent: L.condition < 0.25 },
        { label: L.braced ? 'Braced' : 'Brace', value: L.braced ? L.straps / 2.5 : 1 - L.cooldown / 9, color: L.braced ? COOL : L.cooldown > 0 ? GREY : GOOD, text: L.braced ? 'Holding' : L.cooldown > 0 ? `${Math.ceil(L.cooldown)}s` : 'Ready' }]));
      this.panel.say(this.haul.hint(this.loose ? 'Box down! Swing back for it' : L.lean > 0.75 && L.cooldown <= 0 ? 'Wobbling! Press [E] to brace' : this.novice ? `${TIP[leg.cargo.weak]}. [E] braces the load` : TIP[leg.cargo.weak]));
    }
    if (this.parked(leg.to.lane, 13, dt)) this.unload();
  }

  private sense(dt: number) {
    const v = this.ride;
    if (dt <= 0) return;
    const jump = Math.abs(v.speed - this.sp) > 6;
    let a = (v.speed - this.sp) / dt, lat = (wrapAngle(v.yaw - this.yaw) / dt) * v.speed;
    this.sp = v.speed; this.yaw = v.yaw;
    if (jump || (this.calm -= dt) > 0 || this.bump > 0) { a = 0; lat = 0; if (jump) this.calm = Math.max(this.calm, 0.4); }
    else if (v.handling) { a = v.handling.accel; lat = v.handling.lateral; }
    if (v.speed < -0.5) a = -a;
    const k = 1 - Math.exp(-dt * 8);
    this.accel += (clamp(a, -20, 20) - this.accel) * k; this.lateral += (clamp(lat, -20, 20) - this.lateral) * k;
    if ((this.probe -= dt) <= 0) {
      this.probe = 0.25;
      const s = this.S.world?.surfaceAt(v.position.x, v.position.z, v.position.y) ?? 'asphalt';
      this.offRoad = /grass|dirt|gravel|mud|mulch|soil|sand|field/.test(s);
    }
    this.rough = this.offRoad ? Math.abs(v.speed) : 0;
  }

  crashed(force: number) {
    if (!this.load || this.phase !== 'haul' || force < 3 || this.closing || this.wait > 0) return;
    const lost = this.load.crash(force), id = this.leg.cargo.id;
    this.bump = 0.4; this.accel = this.lateral = 0; this.show = 0;
    if (lost > 0.02) {
      this.sound(KNOCK[id][force > 8 ? 1 : 0], clamp(force / 14, 0.4, 0.9));
      if (lost > 0.08) this.panel.flash(BAD);
      this.feel(clamp(force / 14, 0.4, 0.9), 220);
      this.panel.callout('Crash!', BAD, `Cargo −${Math.round(lost * 100)}%`);
      this.remark('ouch', this.leg.name, this.leg.cargo.ouch, 3);
    }
  }

  private swing(g: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, turn: [number, number], delay: number, done: () => void) {
    const over = new THREE.Vector3(0, 1.6, 3), len = 0.7 + Math.min(0.4, from.distanceTo(to) / 30);
    if (g.parent !== this.bed) this.bed.localToWorld(over);
    const A = new THREE.Vector3(), B = new THREE.Vector3();
    this.stage.animate(len, (u) => {
      const e = ease(u);
      g.position.lerpVectors(A.lerpVectors(from, over, e), B.lerpVectors(over, to, e), e);
      g.rotation.y = turn[1] + (turn[0] - turn[1]) * (1 - e);
    }, done, delay);
  }

  private take(line: string, delay = 0, then?: [string, string]) {
    const leg = this.leg;
    this.phase = 'haul'; this.wait = 1.3 + delay; this.load = new Load(leg.cargo.weak, this.L.l); this.spilled = this.fragile = false; this.calm = 1.2;
    this.s.time = Math.min(this.time, 15) + leg.time;
    if (this.i) this.addTime(Math.ceil(delay));
    this.bed.rotation.set(0, 0, 0); this.bed.position.x = 0; this.ride.object.updateMatrixWorld(true);
    const g = (this.cargo = new THREE.Group());
    const main = prop(leg.cargo.id, !this.low); main.position.z = -0.2; main.scale.setScalar(this.ride.kind === 'pickup' ? 1.05 : 1.3); g.add(main);
    this.boxes = [-0.42, 0.42].map((x, n) => {
      const b = prop('box', false); b.position.set(x, 0, 0.62); g.add(b);
      this.stage.animate(0.3, (u) => b.scale.setScalar(Math.max(0.01, 0.85 * ease(u))), undefined, delay + 0.6 + n * 0.1);
      return b;
    });
    const src = leg.from ?? this.L.legs[this.i - 1].to, pile = this.pile;
    const from = pile ? pile.position.clone() : new THREE.Vector3();
    if (pile) { pile.removeFromParent(); this.pile = undefined; }
    else {
      const q = this.s.ground(this.kerb(src, true));
      from.set(q.x, q.y, q.z);
      const size = main.scale.x;
      this.stage.animate(0.35, (u) => main.scale.setScalar(size * Math.max(0.01, ease(u))), undefined, delay);
    }
    this.bed.add(g);
    this.swing(g, this.bed.worldToLocal(from), new THREE.Vector3(), [wrapAngle((pile?.rotation.y ?? 0) - this.ride.yaw), 0], delay, () => { this.sound('drop'); this.sound('bump_suspension', 0.8); this.squash = 1; this.feel(0.35, 150); this.pop(this.here); });
    this.chats = 0;
    if (!this.i) this.fig?.act('nod');
    if (then) { this.say(then[0], line); this.also(leg.name, then[1]); } else this.say(leg.name, line);
    if (this.tale && this.i === 0) this.also(leg.name, `Fun fact: ${this.tale}`);
    if (!this.i && leg.from && this.dashed < leg.from.leg / 11 + 6) this.award(5, 'Quick pickup', GOOD);
    this.goal(`Deliver the ${leg.cargo.name} gently`, leg.to.lane);
    this.panel.bars([]); this.panel.say(`Loading the ${leg.cargo.name}`);
    const f = this.fig;
    if (f && !this.i) {
      f.watch(null);
      const door = this.seatDoor(f.p, -0.3);
      this.wait = clamp(dist(f.p, door) / 4.6 + 0.8, 1.3, 3.4);
      this.takeIn(f, door, Math.max(3, dist(f.p, door) / 2), () => { this.sound('car_door', 0.8); this.wait = Math.min(this.wait, 0.1); });
    }
    this.meet(leg.to, leg.friend);
  }

  private spill() {
    this.spilled = true;
    const b = this.boxes[1];
    b.visible = false;
    const p = local(this.here, this.ride.yaw, -(this.ride.size.z / 2 + 4), this.rng() < 0.5 ? 1.5 : -1.5), o = this.put('box', p, this.rng() * 6), end = o.position.clone(), from = b.getWorldPosition(new THREE.Vector3());
    this.stage.animate(0.7, (u) => { o.position.lerpVectors(from, end, u); o.position.y += Math.sin(u * Math.PI) * 1.1; o.scale.setScalar(0.85 + 0.45 * u); o.rotation.x = u * Math.PI * 2; },
      () => { o.rotation.x = 0; this.burst('dust', end, { count: 10 }); this.sound('impact_wood', 0.8); });
    this.sound('impact_wood', 0.5); this.panel.callout('Box overboard!', WARN, 'Go back for +12%'); this.say(this.leg.name, 'My box of miscellaneous cables! Go back!'); this.touch('warn', 0.8, 180);
    this.loose = { o, p, age: 0, off: this.s.marker({ id: 'jobs-box', at: () => p, kind: 'parcel', label: 'Dropped box', color: WARN }) };
  }
  private recover() {
    if (!this.loose) return;
    this.loose.o.removeFromParent(); this.loose.off(); this.loose = undefined;
  }

  private unload() {
    this.haul.clear();
    const c = this.load!.condition, leg = this.leg, g = this.cargo!;
    this.scores.push(c);
    if (this.loose) { const o = this.loose.o; this.recover(); this.leaveProp(o); }
    this.cargo = undefined; this.ride.object.updateMatrixWorld(true); this.root.attach(g); g.rotation.set(0, g.rotation.y, 0);
    const spot = this.s.ground(this.kerb(leg.to));
    this.swing(g, g.position.clone(), new THREE.Vector3(spot.x, spot.y, spot.z), [g.rotation.y, g.rotation.y + 1], 0, () => this.S.audio?.play('drop', { at: g.position }));
    this.leaveProp(g);
    this.panel.hideBalance(); this.sound('pickup', 0.7); this.sound('checkpoint', 0.6); this.pop(leg.to.lane, GOOD); this.feel(0.3, 150);
    this.progress();
    const guest = this.guest; this.guest = null;
    guest?.leave((who) => { const to = local(leg.to.curb, leg.to.yaw, 1.8); who.walk(() => to, 2, () => this.dismiss(who, 'wave')); who.around(this.ride); });
    const thanks = c > 0.85 ? leg.cargo.happy : c > 0.5 ? this.any(OKAY) : leg.cargo.glum;
    const f = this.fig;
    if (f) { const bye = c > 0.85 ? 'cheer' : 'clap'; f.after(0.8, () => { if (c > 0.5) this.dismiss(f, bye, 3); else { this.dismiss(f, 'idle', 3.5); if (!f.act('shake_head')) f.act('shrug'); } }); }
    if (this.i === this.L.legs.length - 1) {
      const avg = this.scores.reduce((t, x) => t + x, 0) / this.scores.length;
      if (!this.i && !guest) {
        const out = this.seatDoor(leg.to.curb, -0.3), who = this.person(out, this.ride.yaw, leg.look), to = local(leg.to.curb, leg.to.yaw, 1.8);
        who?.leave(this.ride, () => { who.walk(() => to, 2, () => this.dismiss(who, 'wave')); who.around(this.ride); });
      }
      this.holdEnd = true; this.load = null;
      this.panel.callout(avg > 0.85 ? 'Pristine delivery' : 'Delivered', avg > 0.85 ? GOOD : avg > 0.5 ? '#fff' : WARN, `Cargo ${Math.round(avg * 100)}%`);
      moveJudged(this.s, avg);
      this.finish(`Cargo ${Math.round(avg * 100)}% intact`, [leg.name, thanks], (avg - 0.3) / 0.75, cargoPay(avg), 1.8);
      return;
    }
    if (c <= 0.85) this.panel.callout('Delivered', '#fff', `Cargo ${Math.round(c * 100)}%`);
    this.task(c > 0.85, 'Pristine');
    this.i++;
    this.take(thanks, 0.9, [leg.name, `My ${this.leg.cargo.name} next! ${this.leg.cargo.line}`]);
  }

  paint() {
    const L = this.load;
    this.squash = Math.max(0, this.squash - this.dt * 4);
    if (L && this.cargo) {
      this.bed.rotation.z = -clamp(L.x, -1.5, 1.5) * 0.16; this.bed.rotation.x = -clamp(L.z, -1.5, 1.5) * 0.14; this.bed.position.x = L.x * 0.08;
      this.cargo.scale.set(1 + this.squash * 0.04, 1 - this.squash * 0.08, 1 + this.squash * 0.04);
    }
    if (this.closing || !this.target || this.wait > 0) return;
    this.beacon(`${this.i}${this.phase}`, this.target, 4.5, this.s.color, this.s.icon);
    this.haul.paint();
    if (this.loose) this.cue(this.loose, this.loose.p, WARN, 'delivery');
  }
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
