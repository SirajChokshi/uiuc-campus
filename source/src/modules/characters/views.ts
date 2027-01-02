import { stepUpPose } from '../vehicles/entry-choose/stepup.ts';
import { drawnClimb, truckPose } from '../vehicles/entry-choose/pose.ts';
import { recovery, waitAfter } from '../../core/recovery.ts';
import { dissolvable } from './seamless/firstpipes-body.ts';
import { easeOut } from '../vehicles/entry-seats/letgo.ts';
import { busGround, busPose } from '../vehicles/entry-slide/buspose.ts';
import { easeRound } from '../player/entry-turnback/smooth.ts';
import { busPose as busClimbPose } from '../player/entry-seats/busclimb.ts';
import { poseMine } from '../vehicles/entry-hands/minepose.ts';
import { beforeHands, poseHands } from '../vehicles/entry-hands/pose.ts';
import { follow, type Worn } from './gameplay/worn.ts';
import * as THREE from 'three/webgpu';
import { keepPace } from './animseat/handoff.ts';
import { relayOf } from './animcarin/relay.ts';
import type { Anim, Appearance, Character, Crowd, RideFit } from './api.ts';
import { Bars } from './animseat/bars.ts';
import { drawArms, poseArms, seesArms, wholeBody } from './move-popin/arms.ts';
import type { Model, Piece } from './authored.ts';
import { resumed } from './animseat/resume.ts';
import { Occupant } from './cabinfit/occupant.ts';
import { carryOn } from './animseat/climbon.ts';
import { carryThrow } from './animseat/thrown.ts';
import { waitAstride } from './animseat/waiting.ts';
import { drawAcross } from './animcarinb/across.ts';
import { farBystander } from './climb/bystand/far.ts';
import { leaveAsPassenger } from './climb/carin/passenger.ts';
import { fitClimb } from './climb/carin/variants.ts';
import { mayFetchAlone } from './hillclimb/stpeak-hidden.ts';
import { castOwn } from './casting.ts';
import { bridgeFor } from './chain.ts';
import { Cover } from './popin/cost-cover.ts';
import { Frame, Standins, between, type Choice, type Crowds } from './crowds/index.ts';
import { unmirrored, type Stature, type Rider } from './identity/cabin.ts';
import { choose, holds, lodOf } from './identity/steady.ts';
import { batchOf, copied, drawnGenders, noteBatch, genderDrawn, genderOfMade, madeGender } from './identity/drawn.ts';
import type { Gender } from './gender/index.ts';
import { jackPose } from './climb/jack/jack.ts';
import { JumpPoser } from './jumpb/poser.ts';
import { lendCrowd } from './animcrowd/rain.ts';
import { coverRow } from './animcrowd/rainpose.ts';
import { Feed } from './hillclimb/walkA-feed.ts';
import { crossingsOf } from './traverse/index.ts';
import { agileOf } from './agility/index.ts';
import { Live, type Ground } from './live.ts';
import { falling, looseFor, noteDrawn, ragdollOf } from './wipeout/index.ts';
import { drawDive } from './animcarinb/bail.ts';
import { ROW } from './material.ts';
import { arrivals } from './popin/misc.ts';
import { Owed } from './popin/crowdpace.ts';
import { brawlOf, brawlPose, brawlStirred } from './melee/index.ts';
import { NB } from './rig.ts';
import { thinFor } from './thinner.ts';
import { drawFarRider } from './nbike/farrider.ts';
import type { KitFallback } from './kit/fallback.ts';
import { LIVE_ROWS, casterOnly, wide, type Drawable, type Member, type Roster } from './roster.ts';

export interface Tier { bands: [number, number, number][]; far: number; shadows: number; reach: number; hero: number; near: number; mid: number; held: number }

function drop(g: THREE.BufferGeometry, own?: string) {
  for (const k in g.attributes) if (k !== own) g.deleteAttribute(k);
  if (own) g.setIndex(null);
  g.dispose();
}

const plain = new THREE.Matrix4();
export type Shadows = ReturnType<Roster['shadows']>[];

const held = new Map<Model, number>();

export class Single implements Character {
  object = new THREE.Group();
  dist = 0; rank = 0;
  private holder = new THREE.Group();
  private R: Roster; private tier: Tier; private m: Member;
  private bands: THREE.Group[] = [];
  private groups = new Map<number, THREE.Group>();
  private fetched = new Map<number, { n: number; at: number }>();
  private shown?: THREE.Group;
  private driven = false;
  private dead = false;
  private ride: RideFit | null = null;
  private live: Live | null = null;
  private jumps: JumpPoser | null = null;
  private across: ReturnType<typeof crossingsOf> | null = null;
  private posed = false;
  private owed = 0;
  private cabin: Occupant | null = null;

  constructor(R: Roster, tier: Tier, m: Member) {
    this.R = R; this.tier = tier; this.m = m;
    this.object.name = 'character'; this.object.add(this.holder);
    this.build();
  }
  static make(R: Roster, tier: Tier, a: Appearance, seed: number) {
    const m = R.create(a, seed);
    return m && new Single(R, tier, m);
  }
  get height() {
    if (this.m.open && this.m.id?.waits && !this.dead) { if (this.object.parent) this.recast(this.cast(this.object.getWorldPosition(new THREE.Vector3()))); else this.R.fix(this.m); }
    return this.m.look.height;
  }
  get hero() { return !!this.m.guise; }
  get appearance() { return this.R.appearanceOf(this.m); }
  get member() { return this.m; }
  get gender() {
    if (this.m.open && this.m.id?.waits === 'post' && !this.dead && this.object.parent) this.recast(this.cast(this.object.getWorldPosition(new THREE.Vector3())));
    this.followHero();
    if (this.m.open && this.m.id && this.m.id.form.look.female !== this.m.look.female && !this.dead) this.recast(this.cast(this.object.getWorldPosition(new THREE.Vector3())));
    return this.R.genderOf(this.m);
  }
  private followHero() { if (!this.dead && !this.m.open && this.m.guise && this.R.stale(this.m)) this.recast(this.R.follow(this.m)); }
  drawnGenders() {
    this.followHero();
    if (this.m.open && this.m.id && this.m.id.form.look.female !== this.m.look.female && !this.dead) this.recast(this.cast(this.object.getWorldPosition(new THREE.Vector3())));
    const R = this.R, m = this.m, model = m.model, row = R.rowGender(m.slot);
    const of = (g: THREE.Group) => genderOfMade(R, m, (g.children[0] as THREE.Mesh | undefined)?.geometry);
    const levels = model ? model.levels.map((l) => { const g = this.groups.get(l); return g ? of(g) : genderDrawn(R, m, model); }) : this.bands.map(() => row);
    const now = this.shared ? madeGender(batchOf(m) ?? this.crowds?.entry(m)) ?? genderDrawn(R, m, model) : this.shown ? of(this.shown) : null;
    return drawnGenders(R, m, now, levels, this.shared);
  }

  setAppearance(a: Appearance) {
    const was = this.m.id;
    this.clear();
    this.m = this.R.create(a, 0, this.m)!; if (was && this.m.id?.who.seed !== was.who.seed) this.posed = false; this.refit(this.m.anim.anim);
    if (this.m.id !== was) { this.lod = -1; this.aboard.of = null; this.aboard.sought = 0; this.aboard.fit = undefined; }
    this.build();
  }
  private clear() {
    wholeBody(this.holder);
    for (const g of new Set([...this.bands, ...this.groups.values()])) if (g) for (const o of g.children) { const geo = (o as THREE.Mesh).geometry; if (!geo.userData.shared) drop(geo); }
    this.holder.clear(); this.bands = []; this.groups.clear(); this.fetched.clear(); this.shown = this.close = undefined;
  }
  private group(list: Drawable[]) {
    const g = new THREE.Group();
    for (const d of list) {
      const mesh = new THREE.Mesh(d.geometry, d.material);
      mesh.userData.slot = this.m.slot; mesh.receiveShadow = true;
      g.add(mesh);
    }
    return g;
  }
  private build() {
    const m = this.m, model = m.model;
    if (!model) { this.bands = [0, 1].map((l) => this.group([this.R.single(m.look.parts, l)])); this.show(this.bands[0]); return; }
    if (this.R.uncast(m)) this.R.defer(m, () => { if (!this.dead && this.m === m && m.open && this.object.parent) this.recast(this.cast(this.object.getWorldPosition(new THREE.Vector3()))); });
    if (m.awaited) return;
    const have = Math.min(...model.lods.keys());
    this.show(this.level(have, model.lods.get(have)!));
  }
  private level(level: number, p: Piece[]) {
    let g = this.groups.get(level);
    const list = this.R.wornModel(this.m, level, p);
    if (g && (g.children[0] as THREE.Mesh | undefined)?.material !== list[0]?.material) { if (this.shown === g) this.hide(); g = undefined; }
    if (!g) {
      if (this.m.guise && this.m.model!.role === 'player') for (const d of list) dissolvable(d.material as THREE.NodeMaterial);
      g = this.group(list);
      if (this.m.look.parts) g.add(this.group([this.R.single(this.m.look.parts, 1, true)]).children[0]);
      this.groups.set(level, g);
    }
    return g;
  }
  private show(g: THREE.Group | undefined) { if (!g) this.hide(); else if (g !== this.shown) { this.shown?.removeFromParent(); this.holder.add((this.shown = g)); g.updateMatrixWorld(true); } }
  wears(m: Model, level: number) { return this.m.model === m && !!this.shown && this.holder.visible && this.groups.get(level) === this.shown; }
  private hide() { this.shown?.removeFromParent(); this.shown = undefined; }

  private want(model: Model, want: number, fetch = true) {
    const level = model.levels[Math.min(want, model.levels.length - 1)], have = model.lods.get(level);
    const draws = (p: Piece[]) => !this.holder.visible || (this.R.wardrobe.images?.drawable(p) ?? true);
    if (have && draws(have)) return this.level(level, have);
    const f = fetch && !have ? this.fetched.get(level) : undefined;
    if (fetch && !have && (!f || recovery.now() >= f.at)) {
      const m = this.m, now = { n: f?.n ?? 0, at: Infinity };
      this.fetched.set(level, now);
      void model.load(level).then((p) => { if (this.m !== m) return; if (p) this.fetched.delete(level); else now.at = recovery.now() + waitAfter(++now.n); });
    }
    const other = [...model.lods.keys()].sort((a, b) => Math.abs(a - level) - Math.abs(b - level)).find((l) => draws(model.lods.get(l)!));
    return other === undefined ? undefined : this.level(other, model.lods.get(other)!);
  }
  private claim(model: Model) {
    const now = performance.now(), fine = model.levels[this.tier.near] ?? model.far;
    if (!this.tier.held || fine >= (model.levels[this.tier.mid] ?? model.far) || model.role === 'player') return true;
    if (!held.has(model) && held.size >= this.tier.held) {
      const [old, t] = held.entries().next().value!;
      if (now - t < 3000) return false;
      held.delete(old); this.R.unload(old, old.levels[this.tier.near]);
    }
    held.delete(model); held.set(model, now);
    return true;
  }

  fitRide(fit: RideFit | null) { this.ride = fit; this.refit(this.m.anim.anim); }
  followRide(other: Character, take?: 'on' | 'off') {
    if (!(other instanceof Single) || !keepPace(this.m.anim, other.m.anim) || !take || !other.posed || !other.live) return;
    (this.live ??= new Live(this.R.joints)).succeed(other.live, take === 'on');
    this.posed = true; this.owed = 0;
  }
  private refit(anim: Anim) { if (anim === 'ride' || anim === 'ride_stand') this.m.anim.fit(this.ride && this.R.fitted(anim, this.ride)); }
  private bars: Bars | null = null;
  steerRide(angle: number) { if (this.ride?.steer) (this.bars ??= new Bars()).set(this.ride, angle); }
  lean(turn: number, accel?: number) { this.m.anim.controls().lean(turn, accel); }
  crankTurn() { const a = this.m.anim, c = a.cur.clip; return c.name === 'ride' && c.dur < 2 && a.cur.frames > 1 ? (a.time / c.dur) % 1 : -1; }
  steer(speed: number | null, turn?: number) { this.m.anim.controls().steer(speed, turn); }
  lookAt(point: Parameters<NonNullable<Character['lookAt']>>[0]) { this.m.anim.controls().lookAt(point); }
  private worn: Worn | null = null;
  wear(o: THREE.Object3D, at: THREE.Vector3) { this.worn = { o, at }; }
  oneShot(anim: Anim | null, opts?: Parameters<NonNullable<Character['oneShot']>>[1]) { return this.m.anim.oneShot(anim, opts); }
  air(vy: number, opts?: Parameters<NonNullable<Character['air']>>[1]) { this.m.anim.flying().say(vy, opts); }
  jumper() { return (this.jumps ??= new JumpPoser(() => this.m.anim)); }
  crossings() { return (this.across ??= crossingsOf(this.R.joints, () => this.m.anim)); }
  traverse() { return this.jumps; }
  impact(from: Parameters<NonNullable<Character['impact']>>[0], strength?: number) { this.m.anim.controls().impact(from, strength); }
  brawl() { return brawlOf(this.R, this.object); }
  play(anim: Anim, speed?: number) { const u = this.jumps?.under(anim); if (u) return this.m.anim.play(u.under!, u.underPace); if (this.ride && anim !== this.m.anim.anim) this.refit(anim); this.m.anim.play(anim, speed); }
  ragdoll() { return ragdollOf(this.object, this.source()); }
  private lithe: ReturnType<typeof agileOf> | null = null;
  agile() { return (this.lithe ??= agileOf(this.R.joints, () => this.m.anim)); }
  private source = () => { const c = this; return { get live() { return c.live; }, get anim() { return c.m.anim; }, get posed() { return c.posed; } }; };
  update(dt: number) { this.driven = true; this.m.anim.update(dt); this.owed += dt; }
  idle(dt: number) { if (!this.driven && this.object.parent) { this.m.anim.update(dt); this.owed += dt; } }

  private cast(at: THREE.Vector3) {
    const here = { x: at.x, z: at.z, on: true }, o = this.object, p = new THREE.Vector3();
    return this.R.appear(this.m, at.x, at.z, () => { o.getWorldPosition(p); here.x = p.x; here.z = p.z; here.on = !!o.parent; return here; }, o);
  }
  private recast(m: Member) { if (m !== this.m) { this.clear(); this.m = m; this.build(); } }

  private aboard: Rider = { of: null, sought: 0 };
  private flipped: THREE.Matrix4 | null = null;
  steady() { return !!this.m.id?.detail && this.m.id.detail.step >= 0 && holds(this.m.id, this.m.anim.cur.clip.name, brawlStirred(this.object)); }

  private fit(C: Stature, at: THREE.Vector3, row: number, turn: number) {
    const R = this.R, a = this.m.anim, o = this.m.slot * ROW * 4;
    C.place(this.aboard, this.object, at, a, R.poses, R.livePoses, row, !!this.flipped);
    a.size = C.size; a.pivot = C.lift;
    R.data[o + 1] = a.pivot * (1 - a.size); R.data[o + 3] = turn; R.data[o + 7] = a.size;
  }

  sync(dist: number, at: THREE.Vector3, ground: Ground | null = null, shadows?: Shadows, crowds?: Crowds | null) {
    const R = this.R, T = this.tier;
    this.crowds = crowds ?? null;
    R.lineup?.settle();
    if (this.m.open) this.recast(this.cast(at));
    else if (R.stale(this.m)) this.recast(R.follow(this.m));
    if (this.m.awaited) this.recast(R.arrived(this.m));
    const a = this.m.anim, model = this.m.model, hero = this.hero;
    const far = crowds && !hero && !this.worn && !this.cabin?.active ? drawFarRider(R, crowds, this.m, this.object, dist, at, this.aboard, this.lod) : null;
    if (far !== null) { this.hide(); this.holder.visible = this.shared = true; this.full = null; this.posed = false; this.owed = 0; this.lod = far; return; }
    this.holder.visible = R.liveRows < LIVE_ROWS; this.shared = false;
    fitClimb(a, R.stature, this.object, at);
    leaveAsPassenger(a);
    if (!hero && beforeHands(this.object, a)) this.posed = false;
    const flung = hero && falling(this.object);
    const cabin = R.cabins.find && !flung && (this.cabin?.active || Occupant.concerns(a)) ? (this.cabin ??= new Occupant(R.cabins)) : null;
    if (cabin && this.holder.visible) this.holder.visible = cabin.update(this.m, this.object, R.poses, this.owed, hero || dist < 12);
    if (cabin && (cabin.active || a.alighting)) a.holdSeat(cabin.fitted);
    R.pose(this.m);
    if (!this.holder.visible) this.full = null;
    let fitted = false, own = false;
    wholeBody(this.holder);
    if (this.holder.visible) {
      const row = R.liveRow(this.m), world = (this.flipped = cabin?.active || !R.stature ? null : unmirrored(this.object.matrixWorld, plain)) ?? this.object.matrixWorld, e = world.elements, yaw = Math.atan2(e[8], e[10]);
      const turnX = this.flipped ? -1 : 1;
      if (this.holder.scale.x !== turnX) { this.holder.scale.x = turnX; this.holder.updateMatrixWorld(true); }
      let turn = 0;
      if (cabin?.own) this.posed = false;
      else if (hero || dist < (this.posed ? 30 : 26)) {
        const live = (this.live ??= new Live(R.joints));
        if (this.across) live.crossings = this.across;
        if (!this.posed || this.owed > 1) live.reset();
        if (a.hero && this.object.children.length > 1) live.carry();
        if (this.jumps) live.jumps = this.jumps;
        const loose = hero ? looseFor(this.object) : undefined; loose?.before(live);
        live.update(a, R.poses, this.owed, at.x, at.y, at.z, yaw, busGround(this.object, ground)); carryThrow(this.object, live, this.owed);
        brawlPose(this.object, live, this.owed, at, yaw, a.size, ground);
        this.lithe?.pose(live, this.owed, at, yaw, a.size, ground);
        loose?.pose(live, this.owed, at);
        if (!hero) waitAstride(live.rig, this.object, a, this.ride);
        live.rig.write(R.livePoses, row * NB * 8);
        if (hero) resumed(R.joints, this.object, R.livePoses, row, this.owed);
        R.data[this.m.slot * ROW * 4 + 3] = turn = live.yaw; this.posed = true;
      } else { if (farBystander(a, R.poses, R.livePoses, row)) coverRow(a, R.livePoses, row * NB * 8, true); else R.mixLive(this.m, row); this.posed = false; }
      this.bars?.apply(R.joints, this.object, a, R.livePoses, row);
      if (hero) drawDive(R.joints, this.object, R.livePoses, row, a.size, turn, a.pivot * (1 - a.size), this.owed);
      const size = a.size, pivot = a.pivot;
      if ((fitted = busPose(busClimbPose(easeRound(drawnClimb(easeOut(jackPose(truckPose(drawAcross(stepUpPose(!!cabin?.write(a, R.poses, R.livePoses, row, this.posed ? this.live!.rig : null, turn, dist < 30), this.object, a, R.joints, R.livePoses, row, turn, cabin, dist), this.object, R.livePoses, row, a.size, turn, a, R.joints, R.poses, cabin), this.object, a, R.joints, R.poses, R.livePoses, row, turn, cabin), this.object, a, R.joints, R.poses, R.livePoses, row, turn, cabin, dist), this.object, a, R.livePoses, row, turn), this.object, a, R.livePoses, row), this.object, a, R.joints, R.poses, R.livePoses, row, turn), this.object, a, R.joints, R.livePoses, row, turn), this.object, a, R.joints, R.poses, R.livePoses, row, turn))) {
        const o = this.m.slot * ROW * 4;
        R.data[o + 3] = turn = 0; R.data[o + 1] = a.pivot * (1 - a.size); R.data[o + 7] = a.size;
      } else if (!cabin?.active && R.stature && (this.flipped || (!flung && R.stature.wants(a)))) this.fit(R.stature, at, row, (turn = this.flipped ? -turn : turn));
      if (!hero && !this.flipped) carryOn(R.joints, this.object, R.livePoses, row, a.size, a.pivot * (1 - a.size), turn, this.owed);
      if (this.m.key && !hero && !this.flipped) relayOf(R).follow(this.m.key, this.object, a.cur, world, R.livePoses, row, R.data, this.m.slot * ROW * 4, this.owed, dist);
      if (!this.flipped) poseMine(R.joints, this.object, a, R.livePoses, row, turn);
      if (!hero && !this.flipped) poseHands(R.joints, this.object, a, R.livePoses, row, a.size, a.pivot * (1 - a.size), turn, this.owed, this.posed && !fitted ? this.live!.rig : null);
      if (crowds && !hero && !this.m.awaited) this.shared = this.share(crowds, dist, at, row, turn);
      own = !!this.ride && !this.flipped && seesArms(this.object);
      if (shadows && !own && !this.m.awaited && dist < T.shadows && !this.shared && !this.full && !castOwn(this.shown, dist, hero)) shadows[hero ? 0 : 1].push(this.m, at, Math.hypot(e[4], e[5], e[6]), row, yaw + turn);
      if (hero) noteDrawn(this.object, this.source, cabin?.active || (!flung && R.stature?.wants(a)) || this.flipped ? R.livePoses : null, row, a.size, a.pivot * (1 - a.size), turn, world);
      if (own) poseArms(R.joints, this.object, R.livePoses, row, R.data, this.m.slot * ROW * 4);
      if (this.worn && !follow(this.worn, this.object, R.livePoses, row * NB * 8, a.size, a.pivot * (1 - a.size), turn)) this.worn = null;
      a.size = size; a.pivot = pivot;
      if (this.m.worn) R.layers?.one(this.m, this.holder, dist);
    }
    const owed = this.owed;
    this.owed = 0;
    const reach = T.reach * (this.shown && this.shown === (model ? this.close : this.bands[0]) ? 1.15 : 1);
    const band = hero ? (dist > 45 ? 1 : 0) : dist < reach ? 0 : dist < reach * 4 ? 1 : 2;
    if (this.shared || this.m.awaited) this.hide();
    else if (this.full) this.show(this.level(this.full.level, this.full.pieces));
    else if (!model) this.show(this.bands[Math.min(band, 1)]);
    else if (hero) {
      const b = model.spare === undefined || model.role !== 'player' || band || T.hero ? undefined : bridgeFor(model, dist, !!this.shown && this.shown === this.groups.get(model.spare));
      this.show(b === undefined ? this.want(model, band ? T.mid : T.hero) : this.level(b, model.lods.get(b)!));
    }
    else {
      const fetch = mayFetchAlone(this.holder.visible, crowds, this.m);
      if (band === 0 && (!fetch || this.claim(model))) this.show((this.close = this.want(model, T.near, fetch)));
      else this.show(this.want(model, band === 2 ? model.levels.length - 1 : T.mid, fetch));
    }
    if (R.detail && model && this.live && this.posed && !fitted && this.holder.visible) R.detail.offer(this.object, this.m, this.live, dist, hero, owed, this.shown);
    const h = band < 2 && a.held && !this.m.awaited ? R.held(this.m, false) : null;
    if (h?.key !== this.item?.name) {
      this.item?.removeFromParent(); this.item = undefined;
      if (h) { this.item = this.items.get(h.key) ?? this.group(h.list); this.item.name = h.key; this.items.set(h.key, this.item); this.holder.add(this.item); this.item.updateMatrixWorld(true); }
    }
    if (this.item) this.item.visible = !arrivals.size || !arrivals.of(this.m)?.faint;
    if (this.shown && model) thinFor(this.shown, this.full && this.full.level >= 0 ? dist : 0);
    if (own) drawArms(R.joints, this.holder, this.shown);
  }
  private shared = false;
  private crowds: Crowds | null = null;
  private full: Choice | null = null;
  private cover = new Cover();
  private share(C: Crowds, dist: number, at: THREE.Vector3, row: number, turn: number) {
    const m = this.m, entry = C.entry(m), seen = dist < 4 || C.sees(at.x, at.y, at.z);
    const i = m.id;
    if (entry && C.covers) this.cover.recall(C.covers, m);
    this.full = !entry ? null : i ? choose(C.close, i, m.model!, dist, m.anim.cur.clip.name, seen, false, brawlStirred(this.object)) : seen ? C.close.take(m.model!, dist, this.full?.step) : null;
    if (entry) {
      if (arrivals.size && arrivals.meet(this, m, at)) this.full = null;
      if (C.covers) { if (this.full) this.full = this.cover.pick(C.covers, m, this.full, this.level(this.full.level, this.full.pieces), this.holder); else this.cover.batched(C.covers, m, seen); }
      if (this.full) this.show(this.level(this.full.level, this.full.pieces));
      const own = !!this.full && C.shadows && castOwn(this.shown, dist);
      if (i && this.lod < 0) this.lod = lodOf(i);
      this.lod = C.drawIn(frame.set(this.flipped ?? this.object.matrixWorld), m, entry, dist, seen, this.full, this.lod, 0, 0, 0, turn, row, own);
      if (i?.detail && seen) i.detail.lod = this.lod;
      noteBatch(m, entry);
      return !this.full;
    }
    const e = this.object.matrixWorld.elements;
    if (seen) C.ground(m, e[12], e[13], e[14], dist, C.shadows ? this.tier.shadows : 0, Math.hypot(e[4], e[5], e[6]));
    return false;
  }
  private lod = -1;
  private item?: THREE.Group;
  private items = new Map<string, THREE.Group>();
  private close?: THREE.Group;
  dispose() { if (this.dead) return; this.dead = true; this.object.removeFromParent(); this.clear(); this.R.release(this.m); }
}

interface Walker { m: Member; x: number; y: number; z: number; yaw: number; d: number; seen?: boolean; step?: number; lod?: number; due?: boolean; owed?: Owed | null; rests?: boolean; drew?: Gender; drewOf?: Member; batched?: boolean }
const frame = new Frame();
interface Batch { meshes: THREE.Mesh[]; slots: THREE.InstancedBufferAttribute; n: number; kit?: KitFallback | null }

export class Horde implements Crowd {
  object = new THREE.Group();
  private all: (Walker | undefined)[] = [];
  get walkers(): readonly (Walker | undefined)[] { return this.all; }
  private free: number[] = [];
  private seen: Walker[] = [];
  private batches = new Map<string, Batch>();
  private R: Roster; private tier: Tier; private max: number; private seed: () => number;
  readonly feed = new Feed<Walker & { fed?: number }>(this, this.all);
  private dress = (w: Walker) => { if (this.R.stale(w.m)) w.m = this.R.follow(w.m); };
  private frustum = new THREE.Frustum(); private pm = new THREE.Matrix4();
  private sphere = new THREE.Sphere(new THREE.Vector3(), 1.8); private eye = new THREE.Vector3();

  private C: Crowds | null = null; private near: Standins | null = null;
  constructor(R: Roster, tier: Tier, max: number, seed: () => number) {
    this.R = R; this.tier = tier; this.max = Math.max(0, Math.floor(max) || 0); this.seed = seed;
    this.object.name = 'crowd';
    lendCrowd(this.object, R, (i) => this.all[i]?.m, () => !!this.C);
    if (tier.shadows) this.shade = this.batch(null, 2, this.max, true);
  }
  private plain: Batch[] = [];
  private shade: Batch | null = null;
  private batch(model: Model | null, lod: number, cap: number, shade = false, item?: { key: string; list: Drawable[] }) {
    const key = item ? item.key : shade ? 'shade' : model ? model.id : String(lod);
    let b = this.batches.get(key);
    if (b) return b;
    const slots = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, Math.min(cap, this.max))), 1).setUsage(THREE.DynamicDrawUsage);
    const meshes = (item?.list ?? this.R.batch(lod, model)).map((d) => {
      const g = new THREE.InstancedBufferGeometry();
      for (const k in d.geometry.attributes) g.setAttribute(k, d.geometry.attributes[k]);
      g.setIndex(d.geometry.index); g.setAttribute('aSlot', slots); copied(d.geometry, g); g.instanceCount = 0;
      wide(g);
      const mesh = new THREE.Mesh(g, d.material);
      mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = !!model && !model.proxy && this.tier.shadows > 0; mesh.visible = false;
      if (shade) casterOnly(mesh, g, () => b!.n);
      this.object.add(mesh); mesh.updateMatrixWorld(true);
      return mesh;
    });
    this.batches.set(key, (b = { meshes, slots, n: 0, kit: model?.kit && !item ? this.R.kitBatch(model) : null }));
    return b;
  }
  add(a: Appearance = {}) {
    const id = this.free.length ? this.free[this.free.length - 1] : this.all.length;
    if (id >= this.max) return -1;
    const m = this.R.create(a, Math.floor(this.seed() * 2 ** 31));
    if (!m) return -1;
    m.anim.dropOwn();
    this.free.pop();
    this.all[id] = { m, x: 0, y: 0, z: 0, yaw: 0, d: NaN, owed: null, rests: false };
    return id;
  }
  appearance(id: number) { const w = this.all[id]; return w ? this.R.appearanceOf(w.m) : null; }
  gender(id: number) { const w = this.all[id]; if (w) this.dress(w); return w ? this.R.genderOf(w.m) : null; }
  drawnGenders(id: number) { const w = this.all[id]; if (w) this.dress(w); return w ? drawnGenders(this.R, w.m, w.drewOf === w.m ? w.drew ?? null : null, [], !!w.batched) : null; }
  remove(id: number) {
    const w = this.all[id];
    if (!w) return;
    w.owed?.pay(w.m.anim); this.R.release(w.m); this.all[id] = undefined; this.free.push(id);
  }
  set(id: number, x: number, y: number, z: number, yaw: number, anim: Anim, speed: number) {
    const w = this.all[id];
    if (!w) return;
    w.x = x; w.y = y; w.z = z; w.yaw = yaw; w.d = 0;
    if (w.rests && !w.m.open && !w.m.guise) { (w.owed ??= new Owed()).ask(w.m.anim, anim, speed); return; }
    w.m.anim.play(anim, speed);
    if (!w.m.open) return;
    if (w.due) return;
    w.due = true;
    const spot = { x, z, on: true };
    if (!this.R.uncast(w.m)) { w.m = this.R.appear(w.m, x, z, () => { spot.x = w.x; spot.z = w.z; return spot; }); return; }
    this.R.defer(w.m, () => { if (this.all[id] === w && w.m.open) w.m = this.R.appear(w.m, w.x, w.z, () => { spot.x = w.x; spot.z = w.z; return spot; }); });
  }
  update(dt: number) {
    this.owed += dt;
    for (const w of this.all) if (w) { if (w.rests && w.owed && dt > 0) w.owed.dt += dt; else w.m.anim.update(dt); }
  }
  private owed = 0;
  each(f: (who: object, m: Member, x: number, y: number, z: number, yaw: number) => void) { for (const w of this.seen) if (w.seen) f(w, w.m, w.x, w.y, w.z, w.yaw); }

  sync(cam: THREE.Camera, crowds: Crowds | null = null) {
    if (crowds && !this.C) { this.C = crowds; this.tier = { ...this.tier, bands: crowds.budget.bands }; this.plain = []; this.near = new Standins(this.R, this.object); }
    this.R.lineup?.settle();
    cam.updateMatrixWorld(); this.object.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem);
    this.eye.setFromMatrixPosition(cam.matrixWorld);
    for (const b of this.batches.values()) b.n = 0;
    const seen = this.seen, C = this.C, reach = C?.shadows ? Math.min(30, C.budget.shadows) : 15, casts = this.shade ? this.tier.shadows : 0, W = this.object.matrixWorld, c = this.sphere.center; seen.length = 0;
    this.near?.begin(); frame.set(W);
    this.feed.gather(this.frustum, this.eye, this.tier.far, reach, seen, this.dress);
    for (const w of this.all) {
      if (!w || Number.isNaN(w.d) || (w as { fed?: number }).fed !== undefined) continue;
      if (w.m.guise && this.R.stale(w.m)) w.m = this.R.follow(w.m);
      this.sphere.center.set(w.x, w.y + 0.9, w.z).applyMatrix4(this.object.matrixWorld);
      w.d = this.sphere.center.distanceTo(this.eye);
      w.seen = this.frustum.intersectsSphere(this.sphere);
      w.rests = !(w.d < this.tier.far && (w.d < (w.m.model ? reach : 15) || w.seen));
      if (!w.rests) { w.owed?.pay(w.m.anim); seen.push(w); }
    }
    this.feed.animate(seen, this.owed, cam);
    seen.sort((a, b) => a.d - b.d);
    const bands = this.tier.bands;
    let i = 0, used = 0;
    for (const w of seen) {
      if (w.m.awaited && (w.m = this.R.arrived(w.m)).awaited) continue;
      const e = C?.entry(w.m);
      if (e) {
        const m = w.m, R = this.R, i = m.id, open = !!w.seen && R.liveRows < LIVE_ROWS;
        let full = i ? choose(C!.close, i, m.model!, w.d, m.anim.cur.clip.name, open, true, false) : open ? C!.close.take(m.model!, w.d, w.step, true) : null;
        if (arrivals.size && arrivals.meet(w, m, c.set(w.x, w.y, w.z).applyMatrix4(W))) full = null;
        w.step = full?.step;
        w.lod = C!.drawIn(frame, m, e, w.d, !!w.seen, full, w.lod ?? (i ? lodOf(i) : -1), w.x, w.y, w.z, w.yaw);
        if (i?.detail && open) i.detail.lod = w.lod;
        w.batched = true; w.drewOf = m;
        w.drew = full ? genderOfMade(R, m, R.singleModel(m.model!, full.level, full.pieces)[0]?.geometry) : madeGender(e) ?? genderDrawn(this.R, m, m.model);
        if (full) { R.pose(m); R.mixLive(m, R.liveRow(m), between(m.anim)); this.near!.show(m, full, w.x, w.y, w.z, w.yaw, w.d); }
        else if (w.seen && this.hold(w)) R.pose(m, w.x, w.y, w.z, w.yaw);
        if (full) R.detail?.crowd(w, full.pieces, W, this.eye, this.owed, R.joints);
        continue;
      }
      if (!w.seen && w.d >= 15) continue;
      while (i < bands.length - 1 && (w.d > bands[i][0] || used >= bands[i][1])) { i++; used = 0; }
      used++;
      const model = w.m.model, own = !!model && (!w.m.proxy || i < bands.length - 1), ready = own && (this.R.wardrobe.images?.drawable(model.lods.get(model.far)!) ?? true) && (!model.kit || !!this.R.kitBatch(model));
      if (own && !ready && !w.m.proxy) continue;
      const b = ready ? this.batch(model, 1, this.max) : (this.plain[i] ??= this.batch(null, bands[i][2], bands[i][1]));
      b.slots.array[b.n++] = w.m.slot;
      w.drew = ready ? genderOfMade(this.R, w.m, b.meshes[0]?.geometry) : this.R.rowGender(w.m.slot); w.batched = false; w.drewOf = w.m;
      b.kit?.put(w.m);
      this.hold(w);
      if (this.shade && w.d < this.tier.shadows && (w.m.proxy || !model)) this.shade.slots.array[this.shade.n++] = w.m.slot;
      if (C && w.seen) { c.set(w.x, w.y, w.z).applyMatrix4(W); C.ground(w.m, c.x, c.y, c.z, w.d, casts); }
      this.R.pose(w.m, w.x, w.y, w.z, w.yaw);
    }
    this.owed = 0;
    for (const b of this.batches.values()) {
      if (b.n) { b.slots.needsUpdate = true; b.kit?.flush(); }
      for (const mesh of b.meshes) { (mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = b === this.shade ? 0 : b.n; mesh.visible = b.n > 0; }
    }
    this.R.layers?.many(this.object, seen);
  }
  private hold(w: Walker) {
    const h = w.m.anim.held && w.d < 30 ? this.R.held(w.m, true) : null;
    if (h) { const k = this.batch(null, 1, this.max, false, h); k.slots.array[k.n++] = w.m.slot; }
    return h;
  }
  dispose() {
    for (let i = 0; i < this.all.length; i++) this.remove(i);
    for (const b of this.batches.values()) for (const m of b.meshes) drop(m.geometry, 'aSlot');
    this.near?.dispose();
    this.R.layers?.forget(this.object);
    this.batches.clear(); this.object.removeFromParent();
  }
}
