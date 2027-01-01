import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { Trigger } from '../../keys-games/trigger.ts';
import type { Session } from '../../packs.ts';
import { basketballs, courtLines, hoop, rack, Scoreboard, ORANGE, type Halo } from './props.ts';
import { ball, clamp, gradeShot, HOOPS, METER, shoot, stepShot, type Hit, type Shot } from './rules.ts';
import { clock } from '../../store.ts';
import { Crew, freeSpot } from './cast.ts';
import { hostAt, HOSTS } from './hosts.ts';
import { jumpShot, swing, type Clip, type Holder } from './clips.ts';
import type { Sites } from '../../sites.ts';
import { Stage } from './stage.ts';
import { HOOP, toLocal, toWorld, type Court } from './venues.ts';
import { handDrop, hoopsEnd, onlooker } from '../../play-fix/pastimes/fixes.ts';

interface Loose { b: Shot; m: THREE.Mesh; told: boolean; spin: THREE.Vector3; slot: number; hit: Hit; off: number;
  lag?: { t: number; hold: number; gap: THREE.Vector3; on: boolean } }

const GAP = 0.2, STAND = 1.35;
const SHOT_RATE = 0.9, HASTY_RATE = 1.5;
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

function boardSide(sites: Sites, c: Court) { const x = c.half + 1.2; return freeSpot(sites, c.frame, toWorld(c.frame, 0, 6), x, 1)[0] === x ? 1 : -1; }
export function hoopsCrew(sites: Sites, c: Court): Crew {
  const side = -boardSide(sites, c), mid = toWorld(c.frame, 0, 6), spots = c.spots.map((p) => toLocal(c.frame, p));
  const open = (p: readonly [number, number]) => { const q = freeSpot(sites, c.frame, mid, p[0], p[1]); return q[0] === p[0] && q[1] === p[1]; };
  const [a, b] = [0, 1].map((i) => onlooker(side, c.half, i, spots, open));
  return new Crew(c.frame, mid, [{ x: 3.2, z: -1.2, look: { seed: 51221 }, who: hostAt(HOSTS.hoops, c.place) },
    { x: a[0], z: a[1], look: { seed: 3301, outfit: 'casual' } }, { x: b[0], z: b[1], look: { seed: 4278, outfit: 'casual' }, optional: true }], { x: c.half + 1, z0: -2, z1: c.arc + 3 });
}

export class Hoops extends Stage {
  override trigger = new Trigger(this.s.ctx);
  court: Court;
  rackNo = 0; n = 0; streak = 0;
  state: 'move' | 'set' | 'charge' | 'follow' = 'move';
  charge = 0; wait = 0; left = HOOPS.time; over = false;
  private balls: ReturnType<typeof basketballs>;
  private stock: { m: THREE.InstancedMesh; i: number }[] = [];
  private mark: Halo;
  private hand: THREE.Mesh | null = null; private stash: THREE.Vector3[] = [];
  private loose: Loose[] = [];
  private net: THREE.Mesh; private netT = 9;
  private board: Scoreboard;
  private hopT = 9; private marked = -1;
  private lastSound = new Map<string, number>();
  private spots: [number, number][];
  private misses = 0; private cued = false; private rise = 0; private drib = 1; private carry = false; private verdict = ''; private inZone = '#6dffae';
  private spare: THREE.Mesh[][] = [[], []]; private dribble = 0;
  private shotClip: Clip | null; private palm: THREE.Object3D | null = null;
  private until = -1; private swinging = false; private heldT = 0; private liftAt = 0; private meet = new THREE.Vector3();

  constructor(s: Session, court: Court, crew: Crew) {
    super(s, court.frame, court.base, HOOPS, HOOPS.racks * HOOPS.perRack, { at: toWorld(court.frame, 0, 6), r: 30 }, crew);
    this.court = court;
    const who = this.P.character as Holder;
    this.shotClip = who.handAnchor ? jumpShot(s.ctx.services.characters) : null;
    if (this.shotClip) this.palm = who.handAnchor!('right');
    this.spots = court.spots.map((p) => this.local(p));
    const P = this.props;
    const rig = P.group(this.field);
    this.net = hoop(P, rig); this.net.position.y = HOOPS.rimY;
    this.solid(0, -HOOP.pole, 0.4, 3, 0.4);
    this.balls = basketballs(P);
    if (court.own) courtLines(P, this.field, this.floor, court.arc, court.half);
    const parts = P.parts(), m4 = new THREE.Matrix4(), gear = P.group(this.field), plain = this.balls.many(false, HOOPS.racks * (HOOPS.perRack - 1), gear), gold = this.balls.many(true, HOOPS.racks, gear);
    this.spots.forEach(([x, z], i) => {
      const l = Math.hypot(x, z), ux = x / l, uz = z / l;
      const cx = x - uz * 1.6 + ux * 1.0, cz = z + ux * 1.6 + uz * 1.0;
      const seat = rack(P, HOOPS.perRack, parts, cx, this.floor(cx, cz), cz, Math.atan2(-uz, ux));
      for (let k = 0; k < HOOPS.perRack; k++) {
        const last = k === HOOPS.perRack - 1, slot = last ? { m: gold, i } : { m: plain, i: i * (HOOPS.perRack - 1) + k };
        slot.m.setMatrixAt(slot.i, m4.makeRotationY(k * 2 + i).setPosition(...seat(k)));
        this.stock.push(slot); const w = this.world(...seat(k)); this.stash.push(new THREE.Vector3(w.x, w.y, w.z));
      }
    });
    this.mark = P.halo(0.8, ORANGE, 0.1, this.field, 0.25);
    P.mesh(parts, P.paint, gear);
    const side = boardSide(s.sites, court), bx = side * (court.half + 1.2);
    this.board = new Scoreboard(P, this.field, 'Shootout', 0.9);
    const [px, pz] = this.spot(bx, 0.5);
    this.board.g.position.set(px, this.floor(px, pz), pz); this.board.g.rotation.y = -side * 0.9;
    this.lamp(0, 6, 4, 26, 10);
    this.refresh();
  }
  get racks() {
    const per = HOOPS.perRack;
    return Array.from({ length: HOOPS.racks }, (_, r) => this.stock.slice(r * per, r * per + per).map(({ m, i }) => ({ position: new THREE.Vector3().setFromMatrixPosition(m.getMatrixAt(i, this.at4)) })));
  }
  private at4 = new THREE.Matrix4();
  get goal(): XZ | null { return this.phase !== 'over' && this.rackNo < HOOPS.racks && this.state === 'move' ? this.court.spots[this.rackNo] : null; }
  private get rim() { return this.world(0, HOOPS.rimY, 0); }
  private get bonusBall() { return this.n === HOOPS.perRack - 1; }

  private refresh() {
    this.board.show(String(this.score), clock(Math.max(0, Math.ceil(this.left))), `BEST ${Math.max(this.ui.record, this.score)}`);
  }

  private take() {
    const i = this.rackNo * HOOPS.perRack + this.n;
    const q = this.stock[i];
    q.m.setMatrixAt(q.i, ZERO); q.m.instanceMatrix.needsUpdate = true;
    this.hand = this.spare[+this.bonusBall].pop() ?? this.balls.one(this.bonusBall);
    this.hand.visible = true; this.hand.scale.setScalar(1); this.rise = 0; this.dribble = 0; this.drib = 1;
    this.ui.pip(i, 'now');
    this.state = 'set'; this.wait = 0;
    this.pose('idle');
    this.swinging = false; this.until = -1;
    if (this.bonusBall) this.sound('hover', undefined, 0.8, 0.8);
    if (this.bonusBall) this.ui.setInfo('Gold ball · 2 points'); else this.ui.setInfo(this.streak >= 2 ? `${this.streak} in a row` : `Rack ${this.rackNo + 1} of ${HOOPS.racks}`);
  }

  private hit(l: Loose): Hit {
    return (what, speed) => {
      if (what === 'net') { this.made(l); return; }
      const now = this.s.ctx.time, at = this.world(l.b.x, l.b.y, l.b.z);
      if (what === 'floor') { if (speed > 2.5 && l.b.age < 4) this.sound('ball_bounce', at, clamp(speed / 9, 0.2, 0.8)); return; }
      if (now - (this.lastSound.get(what) ?? -9) < 0.12) return;
      this.lastSound.set(what, now);
      if (what === 'rim') { this.sound('impact_metal', at, clamp(speed / 6, 0.3, 0.9), 1.25); if (!l.told) this.rumble(0.12, 50); }
      else this.sound('impact_wood', at, clamp(speed / 6, 0.3, 0.9), 0.8);
    };
  }
  private made(l: Loose) {
    l.told = true; this.streak++; this.misses = 0; this.netT = 0;
    this.sound('swish', this.rim, 1.6);
    this.ui.pip(l.slot, l.b.value > 1 ? 'bonus' : 'hit');
    const note = this.add(l.b.value), big = this.streak % 4 === 0 || l.b.value > 1;
    this.ui.shout(l.b.value > 1 ? 'Gold ball! +2' : this.streak >= 3 ? `${this.streak} straight!` : l.b.touched ? 'Rattles in +1' : 'Swish! +1', note, l.b.value > 1 ? '#ffcc33' : '#6dffae', 1.1);
    if (big || this.streak === 3) { this.react(true, this.streak >= 3); this.s.ctx.services.fx?.burst('confetti', this.rim, { count: 16 + Math.min(16, this.streak * 3), scale: 0.6 }); this.ui.flash(l.b.value > 1 ? 'gold' : 'good', 0.7); this.punch(0.35); }
    else { this.sound('clap', undefined, 0.4); if (!l.b.touched) this.host?.gesture('nod', 'idle', 0.8); }
    this.rumble(big ? 0.45 : Math.min(0.4, 0.22 + this.streak * 0.04), big ? 160 : 90);
  }
  private miss(l: Loose) {
    l.told = true; const was = this.streak; this.streak = 0; this.misses++;
    this.ui.pip(l.slot, 'miss');
    if (this.phase === 'play') this.ui.shout(l.b.touched ? 'Off the rim' : 'Airball', this.misses > 1 ? (l.off < 0 ? 'Hold a little longer' : 'Let go a little sooner') : '', '#ff8a80', 1);
    if (!l.b.touched) this.sound('whoosh_post', this.rim, 0.5, 0.8);
    if (was >= 3 || (l.b.touched && l.b.value > 1)) this.react(false, true);
  }

  play(dt: number) {
    for (const l of this.loose) {
      stepShot(l.b, dt, this.floorAt(l.b), l.hit);
      if (!l.told && !l.b.live) this.miss(l);
    }
    if (this.loose.length > 5 && this.loose[0].told) this.loose[0].b.age = Math.max(this.loose[0].b.age, 4.7);
    while (this.loose[0]?.told && this.loose[0].b.age > 5) {
      const l = this.loose.shift()!;
      l.m.visible = false; this.spare[l.b.value - 1].push(l.m);
    }
    this.hopT += dt;
    if (this.until > 0) this.until = Math.max(0, this.until - dt);
    if (this.phase !== 'play') return;
    this.left -= dt;
    this.ui.setClock(clock(Math.max(0, Math.ceil(this.left))), this.left < 10);
    if (this.left < 10 && Math.ceil(this.left) !== Math.ceil(this.left + dt) && this.left > 0) {
      this.sound('timer_tick', undefined, this.left < 5 ? 0.9 : 0.6);
      if (this.left < 5) { this.rumble(0.08, 40); this.ui.flash('bad', 0.35); }
      if (Math.ceil(this.left) === 9) this.ui.shout('', '10 seconds left', '#fff', 1.2);
    }
    this.refresh();
    if (!this.over && this.left <= 0 && !(this.state === 'charge' && this.left > -0.25)) { this.over = true; this.sound('buzzer'); this.rumble(0.4, 300); this.drop(); }
    const flying = this.loose.some((l) => !l.told);
    if (this.over) { if (!flying) this.finish(hoopsEnd(this.left, this.rackNo >= HOOPS.racks)); return; }

    switch (this.state) {
      case 'move': {
        this.ui.setHint(['move', `Go to rack ${this.rackNo + 1}`]);
        const [x, z] = this.local(this.s.here), [sx, sz] = this.spots[this.rackNo], d = Math.hypot(x - sx, z - sz);
        if (d < STAND && this.P.grounded !== false && this.hold(this.face(this.rim))) { this.sound('ball_bounce', this.P.position, 0.5); this.rumble(0.1, 50); this.buffer.clear(); this.carry = false; this.take(); }
        else if (d > 3 && this.t > 1 && this.s.ctx.input.pressed('interact')) this.refuse(`Head to rack ${this.rackNo + 1}`);
        return;
      }
      case 'set':
        this.wait += dt;
        this.ui.setHint(['shoot', 'Hold, release in the green']);
        if (this.wait > GAP && (this.tapped() || (this.carry && this.down()))) {
          this.state = 'charge'; this.charge = 0; this.carry = false; this.cued = false;
          if (this.shotClip) this.gather(true); else this.pose('cheer'); this.sound('cloth', undefined, 0.6); this.rumble(0.06, 40);
        }
        return;
      case 'charge': {
        const before = this.charge;
        this.charge += dt;
        if (this.s.ctx.input.blocked) { this.state = 'set'; this.lower(); return; }
        if (this.shotClip && !this.swinging && this.charge >= METER.fill * METER.sweet - this.shotClip.hit / SHOT_RATE) this.jumper(SHOT_RATE);
        if (!this.cued && this.charge / METER.fill > METER.sweet - this.zone()) { this.cued = true; this.rumble(0.1, 35); }
        if (!this.down() || this.charge >= METER.fill) { if (!this.down()) this.charge = (before + this.charge) / 2; this.letGo(); }
        return;
      }
      case 'follow':
        if (this.pressed() && this.n < HOOPS.perRack - 1) this.carry = true;
        if ((this.wait -= dt) > 0) return;
        this.carry &&= this.down();
        if (++this.n < HOOPS.perRack) { this.take(); return; }
        this.n = 0; this.rackNo++; this.state = 'move';
        const pending = this.loose.reduce((a, l) => a + (l.told ? 0 : l.b.value), 0);
        if (this.score + pending + (HOOPS.racks - this.rackNo) * (HOOPS.perRack + 1) < HOOPS.pass) { this.over = true; this.ui.setInfo(''); this.ui.setHint(); return; }
        if (this.rackNo >= HOOPS.racks) { this.ui.setInfo(''); this.over = true; this.ui.setHint(); return; }
        this.release();
        this.ui.setInfo(`Move to rack ${this.rackNo + 1}`);
        this.sound('notify', undefined, 0.5);
        return;
      default: { const never: never = this.state; void never; }
    }
  }
  private ground = 0;
  private floorAt(b: Shot) { return b.y < this.ground + 0.6 ? this.floor(b.x, b.z) : this.ground - 1; }

  private get ease() { return 1 + Math.min(2, Math.max(0, this.misses - 1)) * 0.12; }
  private zone() { const [x, z] = this.local(this.P.position); return gradeShot(0, Math.hypot(x, z), this.ease).zone; }
  private grip = new THREE.Vector3();
  private lowered() { return handDrop(this.P.character?.height ?? 0, this.hop); }
  private handAt(rise: number) {
    const o = this.P.position, yaw = this.wantYaw, f = 0.36 - rise * 0.26;
    return this.grip.set(o.x - Math.sin(yaw) * f, o.y + 1.15 + rise * 1.05 + (rise >= 1 ? 0.15 : this.hop), o.z - Math.cos(yaw) * f);
  }
  private letGo() {
    const h = this.handAt(1), [x, z] = this.local(h);
    const b: Shot = { ...ball(x, h.y - this.base, z), live: false, made: false, touched: false, value: this.bonusBall ? 2 : 1, age: 0 };
    const g = shoot(b, this.charge, this.rng() * 2 - 1, this.ease);
    const l = { b, told: false, m: this.hand!, off: g.off, slot: this.rackNo * HOOPS.perRack + this.n, spin: new THREE.Vector3(-b.vz, 0, b.vx).normalize().applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.field.rotation.y) } as Loose;
    l.hit = this.hit(l);
    if (this.shotClip) {
      if (!this.swinging) this.jumper(HASTY_RATE);
      this.gather(false);
      l.lag = { t: 0, hold: Math.min(0.2, Math.max(0, this.until - 0.04)), gap: this.unhold(this.hand!).sub(h), on: this.until > 0.04 };
    } else l.lag = { t: 0, hold: 0, gap: new THREE.Vector3(0, -this.lowered(), 0), on: false };
    this.hand = null; this.ground = this.floor(x, z);
    this.loose.push(l);
    this.verdict = g.label; this.inZone = g.good ? '#6dffae' : '#ffb36b';
    this.sound('cloth', undefined, 0.9, 1.2);
    if (g.label === 'Perfect') this.sound('hover', undefined, 0.7, 1.4);
    this.rumble(g.good ? 0.2 : 0.1, 60);
    this.hopT = 0;
    this.state = 'follow'; this.wait = this.shotClip ? 0.55 : 0.45;
  }
  private gather(on: boolean) { (this.P.character as Holder).grab?.(on ? () => this.hand?.position : null, 'both'); }
  private jumper(rate: number) {
    this.until = swing(this.P.character, this.shotClip!, rate);
    if (this.until < 0) { this.gather(false); this.shotClip = null; this.pose('cheer'); return; }
    this.liftAt = this.shotClip!.hit * 0.45 / rate;
    this.swinging = true; this.heldT = 0;
    if (this.hand) this.meet.copy(this.hand.position);
  }
  private inHand(out: THREE.Vector3) {
    const yaw = this.wantYaw;
    this.palm!.getWorldPosition(out);
    out.x -= Math.sin(yaw) * 0.03; out.y += 0.1; out.z -= Math.cos(yaw) * 0.03;
    return out;
  }
  private unhold(m: THREE.Mesh) {
    const at = m.getWorldPosition(new THREE.Vector3());
    if (m.parent !== this.props.root) { this.props.root.add(m); m.position.copy(at); m.rotation.set(0, 0, 0); }
    return at;
  }
  private lower() {
    if (!this.shotClip) return this.pose('idle');
    this.gather(false);
    if (this.swinging) this.P.character.oneShot?.(null);
    if (this.hand) this.unhold(this.hand);
    this.swinging = false; this.until = -1;
  }
  rest() {
    this.net.scale.set(1, 1, 1);
    const v = new THREE.Vector3();
    for (const o of this.props.late) {
      if (!o.visible) continue;
      if (o.parent !== this.props.root) { o.getWorldPosition(v); this.props.root.add(o); o.position.copy(v); }
      o.scale.setScalar(1); o.position.y = this.groundY(o.position.x, o.position.z) + 0.12;
    }
  }
  leave() {
    if (!this.palm) return;
    if (!this.P.dead) this.gather(false);
    if (this.hand) this.unhold(this.hand);
  }
  private drop() {
    if (this.state === 'charge' && this.shotClip) this.lower();
    if (this.hand) {
      const [x, z] = this.local(this.hand.position), b: Shot = { ...ball(x, this.hand.position.y - this.base, z), live: false, made: false, touched: false, value: this.bonusBall ? 2 : 1, age: 2 };
      this.loose.push({ b, m: this.hand, told: true, spin: new THREE.Vector3(1, 0, 0), slot: 0, off: 0, hit: () => {} });
      this.hand = null;
    }
    if (this.state === 'charge') this.pose('idle');
    this.state = 'move'; this.ui.gauge(false); this.ui.setHint();
  }

  view(dt: number) {
    this.netT += dt;
    const w = Math.exp(-this.netT * 5), k = Math.sin(Math.min(Math.PI, this.netT * 9)) * w;
    this.net.scale.set(1 - k * 0.12 + Math.sin(this.netT * 22) * 0.05 * w, 1 + k * 0.3, 1 - k * 0.12 + Math.cos(this.netT * 19) * 0.05 * w);
    const want = !!this.goal && !this.over;
    if (want && this.marked !== this.rackNo && this.mark.k <= 0) { this.marked = this.rackNo; const [x, z] = this.spots[this.rackNo]; this.mark.g.position.set(x, this.floor(x, z) + 0.06, z); }
    if (this.mark.show(want && this.marked === this.rackNo, dt)) {
      this.mark.g.scale.setScalar(1 + Math.sin(this.s.ctx.time * 6) * 0.1);
    }
    for (const l of this.loose) {
      const p = this.world(l.b.x, l.b.y, l.b.z);
      l.m.position.set(p.x, p.y, p.z);
      if (l.lag) {
        const L = l.lag;
        L.t += dt;
        if (L.on) { this.inHand(L.gap).sub(l.m.position); L.on = L.t < L.hold; }
        const u = clamp((L.t - L.hold) / 0.3, 0, 1);
        if (u >= 1) delete l.lag; else l.m.position.addScaledVector(L.gap, 1 - u * u * (3 - 2 * u));
      }
      l.m.rotateOnWorldAxis(l.spin, -9 * dt * (l.b.rest ? 0 : 1));
      l.m.scale.setScalar(clamp((5 - l.b.age) * 3, 0.01, 1));
    }
    if (!this.locked) return;
    const charging = this.state === 'charge';
    this.rise = charging ? clamp(this.charge / (METER.fill * METER.sweet), 0, 1) : Math.max(0, this.rise - dt * 4);
    const up = this.state === 'follow' ? (this.hopT < 0.35 ? 0.3 * Math.sin(Math.PI * (0.17 + (this.hopT / 0.35) * 0.83)) : 0) : Math.max(0, this.rise - 0.5) * 0.3;
    if (!this.shotClip) this.raise(this.hop + (up - this.hop) * Math.min(1, dt * 22));
    if (this.hand && this.swinging) {
      if (this.hand.parent !== this.palm) {
        this.heldT += dt;
        if (this.heldT > this.liftAt) {
          if (this.heldT - dt <= this.liftAt) this.gather(false);
          const k = 1 - clamp((this.heldT - this.liftAt) / 0.1, 0, 1);
          this.inHand(this.hand.position).lerp(this.meet, k);
          if (!k) { this.palm!.add(this.hand); this.hand.position.set(0, 0.1, -0.03); }
        }
      }
    } else if (this.hand) {
      const yaw = this.wantYaw, h = this.hand.position;
      this.drib = clamp(this.drib + (charging ? -9 : 5) * dt, 0, 1);
      if (!charging) {
        const was = Math.floor(this.dribble / Math.PI - 0.5);
        this.dribble += dt * 3.4;
        if (Math.floor(this.dribble / Math.PI - 0.5) > was) this.sound('ball_bounce', this.P.position, 0.3);
      }
      const d = Math.abs(Math.cos(this.dribble)), k = this.drib;
      h.copy(this.handAt(this.shotClip ? 0.08 : this.rise));
      if (!this.shotClip) h.y -= this.lowered() * this.rise;
      h.x += Math.cos(yaw) * 0.32 * k; h.z -= Math.sin(yaw) * 0.32 * k;
      h.y += (this.P.position.y + 0.13 + d * 0.85 - h.y) * k;
      if (this.state === 'set' && this.wait < GAP) {
        const u = this.wait / GAP;
        h.lerp(this.stash[this.rackNo * HOOPS.perRack + this.n], (1 - u) ** 2); h.y += Math.sin(Math.PI * u) * 0.3;
      }
    }
    this.behind(this.rim, 3.6, 2.3, 1.5, -0.8);
    if (this.phase === 'play' && this.state !== 'move') {
      const zone = this.zone(), lo = METER.sweet - zone, hi = METER.sweet + zone;
      if (this.state === 'follow') this.ui.gauge(true, this.charge / METER.fill, lo, hi, this.verdict, 0.76, 0.56, false, this.inZone);
      else this.ui.gauge(true, charging ? this.charge / METER.fill : 0, lo, hi, charging ? '' : this.bonusBall ? 'Gold ball' : 'Shoot', 0.76, 0.56, false, this.bonusBall ? '#ffcc33' : '');
    } else this.ui.gauge(false);
  }
}
