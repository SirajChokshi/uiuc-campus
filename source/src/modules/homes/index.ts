import { away as shownAway } from '../hud/move-guide/units.ts';
import * as THREE from 'three/webgpu';
import { lead, poseStage, stepStage } from './int-homes/play/stage.ts';
import type { Building, Entrance, Floor, Home, Interior, Polygon, Provenance, XZ } from '../../core/data.ts';
import { centroid, yawForward, yawFromDir } from '../../core/geo.ts';
import { carryHomeSeat } from '../player/nincam/homeseat.ts';
import { showRest, stepScene, withScenes } from './int-homes/play/scenes.ts';
import { hostIndoors } from '../../core/indoor-resume.ts';
import { alongside, arrive, trip } from '../../core/indoor-progress.ts';
import { rising } from './int-homes/play/rise.ts';
import { hintTrip } from '../../core/seamless/tripready-stash.ts';
import { stockFrame, stockHomes } from './seamless/tripready-bytes.ts';
import { companions } from './preload.ts';
import { placing, spawnGuard } from '../../core/spawn-guard.ts';
import type { RAPIER, V3 } from '../../core/physics.ts';
import { defineModule, type Ctx } from '../../core/types.ts';
import { recovery } from '../player/nsave/recovery.ts';
import { measured } from '../../core/portals.ts';
import type { Appearance } from '../characters/api.ts';
import type { MenuItem, Trip } from '../hud/api.ts';
import { openCloset } from '../activities/nsave/closet.ts';
import { onDemand, retired } from '../hud/places.ts';
import type { InsideState, InteriorsService } from '../interiors/api.ts';
import type { HomeExtras, HomesService, InteriorsUnitHook, InteriorsWalkInHook, ReservedUnit, } from './api.ts';
import { ContactHome } from './rendering/contact/index.ts';
import { readHomeFooting } from './int-homes/site/footing.ts';
import { planArrival, seatFor, watches } from './arrival.ts';
import { arrivalIn } from './int-homes/arrive/first-person.ts';
import { actOut } from './int-homes/play/actions.ts';
import { authoredPlan } from './authored.ts';
import { EarlyHomes } from './early-homes.ts';
import { DoorView } from './homes-entry/door-view.ts';
import { HomeMemory } from './memcap/index.ts';
import { Estate, readEstate } from './estate.ts';
import { MoveIn } from './move-in.ts';
import { holdLock } from '../../core/seamless/lock.ts';
import { shareWalks } from './int-homes/site/walks.ts';
import { buildUnit, type Built } from './build.ts';
import { cookSteam } from './int-homes/play/steam.ts';
import { centered, faceDoor, findFit, inside, polyArea, toLocal2, toWorld2, type Frame2 } from './fit.ts';
import { openFridge, swingFridges } from './int-homes/play/fridge.ts';
import { foreignColliders, foreignMeshes, Isolation, refresh, TAG } from './isolate.ts';
import { Library } from './library.ts';
import { houseResidents, sweepDishes, usableSpots } from './int-homes/residents/residents.ts';
import { CHANNELS, parts, TV } from './media.ts';
import { seatView } from './int-homes/play/seatview.ts';
import { clearSeat } from './int-homes/seat/clear.ts';
import { poseWatcher } from './int-homes/play/chores.ts';
import { remote, screenFor, screenOf } from './int-homes/seat/remote.ts';
import { bounds, SeatLook } from './int-homes/seat/view.ts';
import { findModel, readProvenance, type P3, type Spot } from './meta.ts';
import { keepLawnOffPaving } from './paving.ts';
import { routeToDoors } from './homes-entry/door-route.ts';
import { keepLawnOffFloors } from './int-homes/site/floors.ts';
import { FACE_YAW, obstacles, usePoint, walkable, type Act, type Nav, type Palette, type Profile } from './plan.ts';
import { choosePose, EYE, stageFor } from './posing.ts';
import { COMPACT, knownStyle, PROFILES, styleOf } from './profiles.ts';
import { TryOn } from './int-homes/play/tryon.ts';
import { flipLights, lightsHere, lightsOn } from './int-homes/switch/circuits.ts';
import { pickSpot } from './reach.ts';
import { followWaypoint, formerLayout, Grounds, keepLayout } from './rehome.ts';
import { studyItem } from './int-homes/play/study.ts';
import { homesHost } from './resume.ts';
import { offerOutdoorSeats, poseOutdoorSeats, stepOutdoorSeats } from './int-homes/outside/seats.ts';
import { ShaderTrigger } from './shader-trigger.ts';
import { arriveHome, shownHome } from './seamless/homedoor-arrive.ts';
import { noteHomes } from './seamless/near-homes-drive.ts';
import { startAhead } from './seamless/near-homes-start.ts';
import { chooseTrip, keepHomes } from './seamless/tripload-home.ts';
import { keepOcclusion } from './seamless/threshold.ts';
import { mayRest, restItems } from './int-homes/play/rest.ts';
import { keepOutfit, looksOf, savedOutfit, type Look } from './wardrobe.ts';
import { offerElevator } from './int-homes/elevator/ride.ts';

type H = Home & HomeExtras;
interface Site { estate?: Estate; home: H; b: Building; prof: Profile; door: Entrance; outside: XZ }
interface LiveSpot extends Spot { at: V3; label: string; room?: string; y?: number }

interface Unit {
  site: Site; f: Frame2; y: number; h: number; level: number;
  group: THREE.Group; nav: Nav; spawn: [number, number]; spawnYaw: number;
  door: [number, number];
  built?: Built; estate?: Estate; prov: Provenance;
  cols: RAPIER.Collider[]; off: (() => void)[]; spots: LiveSpot[]; lights: P3[]; lamp: string;
  iso: Isolation; conflict: boolean; held: boolean; standalone: boolean;
  tv?: TV; watching?: LiveSpot; channel: number; fan?: THREE.Object3D; fridge?: THREE.Object3D; steam?: P3;
  lampOff: (() => void)[]; lamps: number; lampsOn: boolean;
  back?: { x: number; y: number; z: number; yaw: number };
}

const LABEL: Record<Act, string> = {
  sleep: 'Sleep', wardrobe: 'Change outfit', fridge: 'Open fridge', cook: 'Cook a meal', coffee: 'Make coffee', desk: 'Use desk',
  tv: 'Watch TV', music: 'Play music', travel: 'Travel to another home', door: 'Leave home', sit: 'Sit down', shower: 'Take a shower',
  lights: 'Toggle lights', workout: 'Work out', plant: 'Water the plant', knock: "Knock on roommate's door",
};
const KNOCKS = ['(muffled) Busy! Catch you later.', "No answer. They're probably at Grainger.", "Go away, I'm studying!", 'Is that my food? …Never mind.'];

const isAct = (a: string): a is Act => Object.hasOwn(LABEL, a);
const clock = (h: number) => { const m = Math.floor((((h % 24) + 24) % 24) * 60), hr = Math.floor(m / 60); return `${hr % 12 || 12}:${String(m % 60).padStart(2, '0')} ${hr < 12 ? 'AM' : 'PM'}`; };
const until = (from: number, to: number) => (((to - from) % 24) + 24) % 24;
const away = (m: number) => `${shownAway(m, () => (m < 160 ? `${Math.round((m * 3.28) / 10) * 10} ft` : `${(m / 1609).toFixed(1)} mi`))} away`;
const isXZ = (v: unknown): v is XZ => Array.isArray(v) && v.length >= 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]);
const isPoly = (p: unknown): p is Polygon => Array.isArray(p) && Array.isArray(p[0]) && p[0].length >= 3 && p[0].every(isXZ);
const vec = (p: V3) => new THREE.Vector3(p.x, p.y, p.z);

class Homes {
  ctx: Ctx; sites: Site[] = []; unit: Unit | null = null; current: Site | null = null;
  busy = false; appearance: Appearance | null = null; ready = false;
  private looks: Look[] = looksOf([], () => undefined);
  private lobby: (() => void)[] = [];
  private markers: (() => void)[] = [];
  private waiters: { t: number; r: () => void }[] = [];
  private seat: { at: V3; yaw: number; off: () => void; rise: () => boolean } | null = null;
  private cam: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;
  private menuOpen = false;
  private arriving: Site | null = null;
  dead = false;
  private music: string | null = null;
  private told: Site | null = null;
  private tint = new THREE.Color();
  private rng: () => number;
  private preloadT = 0;
  private lib: Library;
  private estates: Estate[] = [];
  private streamT = 0;
  private cabs: ((dt: number, p: V3) => void)[] = [];
  private shaders: ShaderTrigger | null | undefined;
  private early: EarlyHomes | null | undefined;
  private doorView: DoorView | null | undefined;
  rehomed: Site | null = null;

  constructor(ctx: Ctx) {
    this.ctx = ctx; this.rng = ctx.rng('homes'); this.lib = new Library(ctx.assets, ctx.config.quality);
    (Array.isArray(ctx.data.homes) ? ctx.data.homes : []).forEach((home: H, i) => {
      if (!home || typeof home.id !== 'string') return;
      let b = ctx.geo.buildings.get(home.buildingId) ?? (isXZ(home.spawn?.at) ? ctx.geo.buildingAt(home.spawn.at[0], home.spawn.at[1]) : undefined);
      if (!b) { console.warn(`[homes] no building for ${home.id}`); return; }
      const prof = PROFILES[styleOf(home, b, i)];
      let ents: Entrance[] = [];
      try { ents = ctx.services.buildings?.entrances(b) ?? []; } catch {   }
      if (!ents.length) ents = b.entrances ?? [];
      const asset = findModel(ctx.assets.entries.values(), home, knownStyle(home, b));
      const whole = asset && readEstate(asset, isAct), owned = whole && ctx.geo.buildings.get(String(asset!.extra?.buildingId ?? b.id));
      if (asset && whole && owned && ctx.services.buildings?.claim) {
        b = owned; ctx.services.buildings.claim(b.id);
        const estate = new Estate(ctx, asset, whole, b, readProvenance(asset) ?? prof.provenance);
        const d = estate.W(whole.door.p), o = estate.W(whole.outside.p);
        this.estates.push(estate);
        spawnGuard(ctx).useOpen(b, estate.interior.floors.flatMap((f) => f.rooms.flatMap((r) => r.polygon[0])), (x, y, z) => estate.holds({ x, y, z }));
        this.hook?.registerWalkIn?.(estate.walkIn());
        this.sites.push({ estate, home, b, prof, door: { at: [d.x, d.z], yaw: whole.door.yaw + whole.yaw, main: true }, outside: [o.x, o.z] });
        return;
      }
      const door = ents.find((e) => e.main) ?? ents[0] ?? this.guessDoor(b);
      const [fx, fz] = yawForward(door.yaw);
      this.sites.push({ home, b, prof, door, outside: [door.at[0] + fx * 2, door.at[1] + fz * 2] });
      this.hook?.reserveUnit?.({ buildingId: b.id, interiorId: home.interiorId, level: home.level ?? 0, roomIds: this.roomIds(home), at: isXZ(home.unit?.[0]?.[0]) ? centroid(home.unit![0]) : this.anchor(home, b), size: prof.sizes[0], homeId: home.id });
    });
    if (this.estates.length) {
      const bs = ctx.services.buildings, baked = bs.entrances.bind(bs), own = new Map(this.estates.map((e) => [e.b.id, e.entrances]));
      try { bs.entrances = (b) => own.get(b.id) ?? baked(b); } catch {   }
      try { this.rehome(); } catch (e) { console.error('[homes]', e); }
    }
    keepOcclusion(ctx, this.estates);
  }
  private rehome() {
    const { ctx } = this, st = ctx.state, at = ctx.config.params?.has('at') ? null : st?.position;
    if (!st) return;
    for (const s of this.sites) {
      const e = s.estate; if (!e) continue;
      const former = formerLayout(st.flags, s.home.id, e.spec);
      if (former) followWaypoint(st, former, [s.home.name, s.home.address, s.b.name ?? ''].filter(Boolean), s.door.at);
      if (!at || this.rehomed || (Math.hypot(at.x - e.spec.origin[0], at.z - e.spec.origin[2]) > 200 && !former)) continue;
      const inn = st.interior;
      if (inn) {
        if (inn.kind === 'walkin' && inn.building === e.b.id && (former || (inn.atHome && !e.holds(inn)))) { this.rehomed = s; st.position = null; st.interior = null; }
        continue;
      }
      const why = new Grounds(e.entry, e.spec, (x, z) => {
        const w = e.W([x, 0, z]);
        return (ctx.services.world?.cuts?.at(w.x, w.z)?.y ?? ctx.geo.height(w.x, w.z)) - w.y;
      }).unfit(at, former);
      if (why) { this.rehomed = s; st.position = null; }
    }
  }
  async resume() {
    for (const s of this.sites) if (s.estate) keepLayout(this.flags, s.home.id, s.estate.spec);
    const s = this.rehomed;
    if (!s) return false;
    await this.goHome(s.home.id).catch((e) => console.error('[homes]', e));
    if (this.current !== s) await s.estate!.goOut().catch((e) => console.error('[homes]', e));
    return true;
  }
  private reserved(s: Site, level?: number): ReservedUnit | null {
    const r = this.hook?.reservedUnit?.(s.home.id);
    return r && r.corners?.length === 4 && r.corners.every(isXZ) && (level === undefined || r.level === level) ? r : null;
  }
  private slot(s: Site, r: ReservedUnit) {
    const [c0, c1, c2, c3] = r.corners, len = (a: XZ, b: XZ) => Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) * 1000) / 1000;
    return faceDoor(centered((c0[0] + c2[0]) / 2, (c0[1] + c2[1]) / 2, Math.atan2(-(c1[1] - c0[1]), c1[0] - c0[0]), len(c0, c1), len(c0, c3)), r.door ?? s.door.at);
  }
  private guessDoor(b: Building): Entrance {
    const r = b.polygon[0], c = centroid(r), a = r[0], q = r[1], m: XZ = [(a[0] + q[0]) / 2, (a[1] + q[1]) / 2];
    return { at: m, yaw: yawFromDir(m[0] - c[0], m[1] - c[1]) };
  }
  get S() { return this.ctx.services; }
  get hook() { return this.S.interiors as (InteriorsService & InteriorsUnitHook & InteriorsWalkInHook) | undefined; }
  get flags() { return this.ctx.state.flags; }
  level(s: Site) { return s.home.level ?? 0; }
  roomIds(h: H) { return [...new Set([h.roomId, ...(Array.isArray(h.roomIds) ? h.roomIds : [])].filter((x): x is string => typeof x === 'string'))]; }
  anchor(h: H, b: Building): XZ { return isXZ(h.spawn?.at) ? h.spawn.at : centroid(b.polygon[0]); }
  site(id: unknown) { return this.sites.find((s) => s.home.id === id); }
  get last() { return this.site(this.flags['homes.last']) ?? null; }
  provenance(s: Site) { return s.estate ? s.estate.prov : s.prof.provenance; }

  get usesLibrary() { return this.lib.used || (!this.lib.ready && this.sites.some((s) => !s.estate)); }
  load(s: Site): Promise<void> { return s.estate ? s.estate.prepare().then(() => {}) : this.lib.load(); }

  wait(sec: number) { return this.ready ? new Promise<void>((r) => this.waiters.push({ t: this.ctx.time + sec, r })) : Promise.resolve(); }
  fade(to: number, sec: number) { return this.ready && this.S.hud ? this.S.hud.fade(to, sec) : Promise.resolve(); }
  toast(t: string, s = 3) { this.S.hud?.toast(t, s); }
  sfx(name: string, volume = 1, at?: V3) { this.S.audio?.play(name, { volume, at }); }
  menu(title: string, items: MenuItem[]) { this.menuOpen = true; this.S.hud?.menu(title, withScenes(this, title, items)); }

  start() {
    const { ctx } = this;
    this.looks = openCloset(ctx, looksOf(this.S.characters?.models?.('player') ?? [], (id) => ctx.assets.entries.get(id)), (a) => this.wear(a));
    try {
      const a = savedOutfit(this.looks, this.flags);
      if (a) this.wear(a, false);
    } catch {   }
    this.refreshMarkers();
    shareWalks(ctx.services.pedestrians, this.sites.flatMap((s) => s.estate ?? []));
    for (const s of this.sites) {
      const [fx, fz] = yawForward(s.door.yaw), [ex, ez] = s.door.at;
      const e = s.estate;
      if (e) {
        if (e.storey !== e.spec.floors[0]) ctx.interactions.add({ label: 'Go to my room', at: e.W(e.spec.inside.p), radius: 2.5, priority: -1, enabled: () => !!e.here && !this.current && this.idle(), run: () => void this.visit(s) });
        const cabs = offerElevator({
          ctx, idle: () => this.idle() && !this.dead, menu: (t, items) => this.menu(t, items), fade: (move, hold) => this.transition(move, hold),
          arrived: () => this.follow(this.S.player.position, 0, true), wait: (t) => this.wait(t), sfx: (n, v) => this.sfx(n, v), toast: (t) => this.toast(t, 2),
          hold: (on) => { this.busy = on; this.S.player.setLocked(on); if (!on && !this.dead) this.settle(); },
        }, e);
        if (cabs) this.cabs.push(cabs);
        continue;
      }
      let x = ex, z = ez;
      if (this.S.interiors?.canEnter(s.b.id)) for (const side of [4.5, -4.5, 6, -6, 3]) {
        const cx = ex + fx * 1 - fz * side, cz = ez + fz * 1 + fx * side;
        if (!ctx.geo.buildingAt(cx, cz)) { x = cx; z = cz; break; }
      }
      ctx.interactions.add({ label: x === ex && z === ez ? `Enter ${s.home.name}` : `Go straight home: ${s.home.name}`, at: () => ({ x, y: this.S.player.position.y, z }), radius: 1.8, priority: 1, enabled: () => Math.abs(this.S.player.position.y - s.b.baseY) < 4 && this.idle() && !this.S.interiors?.inside && !this.unit, run: () => void this.visit(s) });
    }
    ctx.events.on('interior:enter', (st) => this.safe(() => this.onInterior(st)));
    ctx.events.on('interior:room', (st) => this.safe(() => { if (!this.arriving && (!this.unit || this.unit.level !== st.level)) this.onInterior(st); }));
    ctx.events.on('interior:unload', () => { if (!this.arriving) { this.clearLobby(); if (!this.unit?.standalone && !this.unit?.estate) this.teardown(); } });
    ctx.events.on('interior:exit', () => { this.clearLobby(); this.told = null; if (!this.unit?.standalone && !this.unit?.estate) this.teardown(); });
    if (this.estates.length) {
      new HomeMemory(ctx, { homes: this.estates, busy: () => this.busy || this.dead, vacate: (e) => { if (this.unit?.estate === e) this.teardown(); } });
      ctx.events.on('player:teleport', (p) => this.safe(() => this.follow(p, 0, true)));
      this.follow(this.S.player.position, 0, true);
      offerOutdoorSeats(this);
    }
    ctx.events.on('player:died', () => void this.respawn());
    if (this.S.interiors?.inside) this.safe(() => this.onInterior(this.S.interiors!.inside!));
  }
  safe(f: () => void) { try { f(); } catch (e) { console.error('[homes]', e); this.teardown(); } }
  idle() { return !this.busy && this.S.player.mode === 'foot'; }

  refreshMarkers() {
    this.markers.forEach((f) => f());
    const last = this.last;
    this.markers = this.sites.map((s) => this.S.hud?.addMarker({ id: s.home.id, at: s.door.at, kind: 'home', label: s === last ? `${s.home.name} (current home)` : s.home.name, color: s.prof.color, icon: 'home' }) ?? (() => {}));
  }

  clearLobby() { this.lobby.forEach((f) => f()); this.lobby = []; }

  onInterior(st: InsideState) {
    const s = this.sites.find((q) => q.b.id === st.building?.id);
    if (!s || s.estate || this.arriving === s) return;
    if (this.unit && this.unit.site === s && this.unit.level === st.level) return;
    this.teardown(); this.clearLobby();
    if (!this.lib.ready) {
      void this.load(s).then(() => { const now = this.S.interiors.inside; if (now?.building.id === s.b.id) this.safe(() => this.onInterior(now)); });
      return;
    }
    const res = this.reserved(s);
    const floors = st.interior?.floors ?? [], lv = res?.level ?? this.level(s);
    const want = floors.find((f) => f.level === lv) ?? floors.reduce<Floor | undefined>((a, f) => (!a || Math.abs(f.level - lv) < Math.abs(a.level - lv) ? f : a), undefined);
    const here = floors.find((f) => f.level === st.level);
    const p = this.S.player.position, entry = { x: p.x, y: p.y, z: p.z };
    const near = (at: XZ): V3 => { const q = this.S.interiors.freeSpot?.(at); return q ? { x: q.at[0], y: q.y, z: q.at[1] } : entry; };
    const offer = (label: string, at: V3, radius: number, run: () => void) => this.lobby.push(this.ctx.interactions.add({ label, at, radius, priority: 1, enabled: () => this.idle() && !this.current, run }));
    if (want && here && want.level !== here.level) {
      if (!res) offer(`Go to ${s.home.name}`, near(this.anchor(s.home, s.b)), 3, () => void this.visit(s));
      if (!res || this.told !== s) this.toast(`Your place is on ${want.name ?? (want.level < 0 ? 'a lower floor' : `floor ${want.level + 1}`)}.`);
      this.told = s;
      return;
    }
    const u = this.build(s, st.interior, here, st.level, false);
    if (res) { this.show(u, false); return; }
    if (inside(u.f, entry.x, entry.z) && !u.conflict) { void this.place(u); return; }
    if (u.conflict || inside(u.f, entry.x, entry.z, 0.4)) this.show(u, false);
    const d = this.W(u, u.door[0], 0, u.door[1]);
    offer(`Enter ${s.home.name}`, near([d.x, d.z]), 2.5, () => { const b = { x: p.x, y: p.y, z: p.z, yaw: this.S.player.yaw + Math.PI }; void this.transition(async () => { u.back = b; await this.place(u); }); });
  }

   
  private follow(p: V3, dt: number, now = false) {
    if (!this.estates.length) return;
    const tick = (this.streamT -= dt) <= 0 || now;
    if (tick) { this.streamT = 0.5; for (const e of this.estates) { e.stream(p.x, p.z); if (!e.active) e.shine(); } if (this.unit?.estate && !this.unit.estate.active) this.teardown(); }
    const cur = this.estates.find((e) => e.here);
    for (const e of cur ? [cur, ...this.estates.filter((q) => q !== cur)] : this.estates) {
      if (!e.active && !e.here) continue;
      const before = e.here?.s, st = e.track(p);
      e.update(dt, p, now);
      if (st === undefined) { if (tick && !this.unit && !this.busy && !this.dead) this.moving.follow(e); continue; }
      const site = this.sites.find((q) => q.estate === e)!;
      if (!e.atHome && this.current === site && !this.busy) this.leaveUnit();
      if (this.hook?.setWalkIn) this.hook.setWalkIn(st); else this.S.env?.setIndoors(!!st);
      if (!st) { this.moving.forget(e); this.endMenu(); this.stand(); if (this.unit?.estate === e) { this.leaveUnit(); this.quiet(this.unit); } continue; }
      if (before !== e.here!.s) e.light();
      if (this.unit?.estate !== e) { if (!this.busy) void this.moving.ask(e); }
      else if (e.atHome && !this.busy) this.enterUnit(this.unit);
    }
    for (const move of this.cabs) try { move(dt, this.S.player.position); } catch (err) { console.warn('[homes]', err); }
  }
  private moving = new MoveIn<Estate>((e) => this.unit?.estate === e, (e) => this.safe(() => this.occupy(this.sites.find((q) => q.estate === e)!, e)));
  private occupy(s: Site, e: Estate) {
    this.moving.forget(e);
    this.teardown();
    const nav = e.nav(), at = e.arrival(), [sx, , sz] = e.U(at.p), group = new THREE.Group();
    group.name = 'home-unit'; group.position.set(e.f.x, e.spec.origin[1], e.f.z); group.rotation.y = e.f.yaw;
    this.ctx.scene.add(group);
    const u: Unit = { ...this.base(s, e.f, e.spec.origin[1], e.storey.level, nav, false, true), estate: e, group, h: e.storey.y + e.storey.clear, spawn: [sx, sz], spawnYaw: at.yaw, door: [sx, sz], lights: [], prov: e.prov, lampsOn: e.lampsOn };
    for (const q of usableSpots(e, at.p)) {
      const sp: LiveSpot = { ...q, label: q.act === 'fridge' && q.home && s.prof.style === 'weston' ? 'Grab a snack' : LABEL[q.act], at: this.W(u, q.x, q.y, q.z) };
      u.spots.push(sp);
      u.off.push(this.wire(u, sp, () => !!e.here && e.here.s.level === q.level && (!e.here.room || !q.room || e.here.room === q.room)));
    }
    this.unit = u;
    if (e.atHome) this.enterUnit(u);
    return u;
  }
  private wire(u: Unit, sp: LiveSpot, on: () => boolean) {
    return this.ctx.interactions.add({
      label: () => (sp.act === 'tv' && (!u.estate || u.watching === sp) && u.channel >= 0 ? 'Change channel' : sp.act === 'music' && this.music ? 'Change music' : sp.act === 'lights' ? (lightsOn(u, sp) ? 'Turn lights off' : 'Turn lights on') : sp.label),
      at: sp.at, radius: 1.3, priority: 2, enabled: () => this.unit === u && on() && this.idle(), run: () => this.act(u, sp),
    });
  }

  private fitFor(s: Site, floor: Floor | undefined, sizes: [number, number][]) {
    const { home, b } = s;
    let near = this.anchor(home, b);
    const outline = isPoly(floor?.outline) ? floor!.outline! : b.polygon;
    const links = (floor?.links ?? []).map((l) => l.at).concat((floor?.openings ?? []).filter((o) => o.kind === 'exit').map((o) => o.at)).filter(isXZ);
    const cost = (f: Frame2) => links.reduce((a, [x, z]) => a + (inside(f, x, z, 1.5) ? 50 : 0), 0);
    const ids = this.roomIds(home), rooms = (floor?.rooms ?? []).filter((r) => ids.includes(r.id) && isPoly(r.polygon));
    const tryIn = (poly: Polygon, list = sizes, margin = 0.25) => findFit({ poly, near, sizes: list, doorToward: s.door.at, cost, margin });
    let f: Frame2 | null = null;
    if (isPoly(home.unit)) { near = centroid(home.unit[0]); f = tryIn(home.unit, sizes, 0.05); }
    if (!f && rooms.length) {
      const big = rooms.reduce((a, r) => (polyArea(r.polygon) > polyArea(a.polygon) ? r : a));
      near = centroid(big.polygon[0]);
      f = tryIn(big.polygon, sizes.filter((z) => !COMPACT.includes(z)), 0.1);
    }
    f ??= tryIn(outline) ?? (outline !== b.polygon ? tryIn(b.polygon) : null);
    if (f) { const [mx, mz] = toWorld2(f, f.w / 2, f.d / 2); if (Math.hypot(mx - s.door.at[0], mz - s.door.at[1]) > 25) f = faceDoor(f, centroid(outline[0])); }
    return f;
  }

  W(u: { f: Frame2; y: number }, x: number, y: number, z: number): V3 { const [wx, wz] = toWorld2(u.f, x, z); return { x: wx, y: u.y + y, z: wz }; }

  private base(s: Site, f: Frame2, y: number, level: number, nav: Nav, standalone: boolean, reserved: boolean) {
    refresh(this.ctx);
    const conflict = !reserved && (foreignColliders(this.ctx, f, y, 2.5).length > 0 || foreignMeshes(this.ctx, s.b, f, y, 2.5, null).length > 0);
    return { site: s, f, y, h: 2.7, level, nav, spawnYaw: 0, cols: [], off: [], spots: [], iso: new Isolation(), conflict, held: reserved, standalone, channel: -1, lampOff: [], lamps: 1, lampsOn: true, lamp: '#ffd9a8' };
  }

  build(s: Site, interior: Interior | null, floor: Floor | undefined, level: number, standalone: boolean): Unit {
    const u = this.buildPlan(s, interior, floor, level, standalone);
    u.group.position.set(u.f.x, u.y, u.f.z); u.group.rotation.y = u.f.yaw;
    this.ctx.scene.add(u.group);
    for (const sp of u.spots) {
      u.off.push(this.wire(u, sp, () => this.current === s));
    }
    return u;
  }

  private box(u: Unit, c: P3, size: P3, yaw = 0) {
    u.cols.push(this.ctx.physics.addBox(this.W(u, ...c), { x: size[0], y: size[1], z: size[2] }, u.f.yaw + yaw, { kind: TAG, id: u.site.home.id }));
  }
  private shell(u: Unit, t: number, out: number) {
    const { w, d } = u.f, h = Math.max(u.h, 2.4), cy = h / 2;
    this.box(u, [w / 2, -0.25, d / 2], [w + 0.6, 0.5, d + 0.6]);
    this.box(u, [w / 2, h + out + 0.15, d / 2], [w + 0.6, 0.3, d + 0.6]);
    for (const z of [-out - t / 2, d + out + t / 2]) this.box(u, [w / 2, cy, z], [w + 2 * (t + out), h, t]);
    for (const x of [-out - t / 2, w + out + t / 2]) this.box(u, [x, cy, d / 2], [t, h, d]);
  }
  private floorY(s: Site, floor: Floor | undefined) { return s.b.baseY + (floor?.y ?? 0); }
  private above(f: Frame2, y: number) {
    let g = -Infinity;
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]]) {
      const [x, z] = toWorld2(f, f.w * a, f.d * b), t = this.ctx.geo.height(x, z);
      g = Math.max(g, t, Math.min(t + 0.6, this.S.world?.groundY(x, z, t) ?? t));
    }
    return y > g - 0.6 ? Math.max(y, g + 0.15) : y;
  }

  private doorstep(s: Site, r: ReservedUnit) {
    const f = this.slot(s, r), out = toWorld2(f, f.w / 2, f.d + 1.4), sp = this.S.interiors?.freeSpot?.(out), [x, z] = sp?.at ?? out;
    return { x, z, y: sp?.y ?? r.y, yaw: f.yaw + Math.PI };
  }
  private buildPlan(s: Site, interior: Interior | null, floor: Floor | undefined, level: number, standalone: boolean): Unit {
    const { ctx } = this, { home, prof } = s, pal: Partial<Palette> = {};
    if (home.palette && typeof home.palette === 'object') for (const k of ['wall', 'accent', 'floor', 'wood', 'fabric', 'bedding'] as const) if (/^#[0-9a-f]{6}$/i.test(home.palette[k] ?? '')) pal[k] = home.palette[k];
    const sizes = [...prof.sizes, ...COMPACT];
    const res = standalone ? null : this.reserved(s, level);
    let y = res?.y ?? this.floorY(s, floor) + 0.03, made = null as ReturnType<typeof authoredPlan>;
    if (!res && floor && interior && ctx.data.manifest.interiors?.includes(interior.id)) {
      const ids = this.roomIds(home), rooms = (floor.rooms ?? []).filter((r) => ids.includes(r.id) && isPoly(r.polygon));
      if (rooms.length) made = authoredPlan(prof.build(...prof.sizes[0], pal), floor, rooms, this.anchor(home, s.b));
    }
    if (!made) {
      const f = res ? this.slot(s, res) : this.fitFor(s, floor, sizes) ?? centered(...centroid(s.b.polygon[0]), 0, ...COMPACT[1]);
      const plan = prof.build(f.w, f.d, pal), cap = res ? res.height : floor?.height;
      if (cap && cap > 2.3) plan.h = Math.max(2.55, Math.min(plan.h, cap - 0.08));
      made = { plan, f: centered(...toWorld2(f, f.w / 2, f.d / 2), f.yaw, plan.w, plan.d) };
    }
    const { plan, f } = made;
    plan.items = plan.items.filter((it) => !it.model || this.lib.find(it.model, plan.style));
    if (!res) y = this.above(f, y);
    const base = this.base(s, f, y, level, walkable(plan), standalone, !!res), at = planArrival(plan, base.nav);
    const pins = this.sites.map((q) => ({ x: q.door.at[0], z: q.door.at[1], color: q.prof.color, here: q === s }));
    const num = /(?:apt|apartment|unit|#)\.?\s*#?(\w+)/i.exec(home.address ?? '')?.[1] ?? '';
    const built = buildUnit(plan, ctx.config.quality, ctx.rng(`home:${home.id}`), pins, num, !base.conflict && !standalone && !res, this.lib);
    const u: Unit = { ...base, back: res ? this.doorstep(s, res) : undefined, h: plan.h, group: built.group, built, prov: prof.provenance, spawn: [at.x, at.z], spawnYaw: at.yaw, door: [plan.door, plan.d + 0.8], lamp: plan.pal.lamp, lights: plan.zones.map((z) => [(z.x0 + z.x1) / 2, plan.h - 0.4, (z.z0 + z.z1) / 2]) };
    this.unit = u;
    this.shell(u, 0.3, 0);
    for (const o of obstacles(plan)) this.box(u, [(o.x0 + o.x1) / 2, o.h / 2, (o.z0 + o.z1) / 2], [o.x1 - o.x0, o.h, o.z1 - o.z0]);

    for (const a of built.anchors) {
      if (a.kind === 'steam') { u.steam = a.p; continue; }
      if (a.kind !== 'tv' && a.kind !== 'fan' && a.kind !== 'fridge') continue;
      const holder = new THREE.Group(); holder.position.set(...a.p); holder.rotation.y = a.yaw; u.group.add(holder);
      if (a.kind === 'tv' && !u.tv) { u.tv = new TV(a.w, a.h); holder.add(u.tv.mesh); }
      if (a.kind === 'fan') {
        u.fan = parts(built.partMat([a.p[0], a.p[1] - 0.3, a.p[2]]), [0, 1, 2, 3].map((i) => [0.5, 0.012, 0.13, 0.35, 0, 0, plan.pal.wood, (i * Math.PI) / 2]));
        holder.add(u.fan);
      }
      if (a.kind === 'fridge' && !u.fridge) {
        const mini = a.item.kind === 'microfridge', { w, h } = a, glowM = new THREE.MeshBasicNodeMaterial({ vertexColors: true });
        glowM.color.setScalar(0.8);
        const stock: Parameters<typeof parts>[1] = [[w - 0.08, h - 0.1, 0.004, 0, h / 2, -0.003, '#e6f2ff']];
        for (let i = 0; i < (mini ? 2 : 4); i++) {
          const sy = 0.15 + (i * (h - 0.3)) / (mini ? 2 : 4);
          stock.push([w - 0.1, 0.015, 0.006, 0, sy, -0.008, '#9fb0c0']);
          ['#d9a441', '#c0392b', '#f4f4f4', '#5b8f3a'].forEach((c, j) => stock.push([0.09, 0.12 + ((i + j) % 3) * 0.04, 0.006, -w / 2 + 0.14 + (j * (w - 0.28)) / 3, sy + 0.09, -0.009, c]));
        }
        holder.add(parts(glowM, stock)); u.off.push(() => glowM.dispose());
        u.fridge = new THREE.Group(); u.fridge.position.set(w / 2, 0, -0.04); holder.add(u.fridge);
        u.fridge.add(parts(built.partMat([a.p[0], 1, a.p[2]]), [
          [w, h - 0.04, 0.05, -w / 2, h / 2, 0, mini ? '#2a2c30' : a.item.v ? '#a9adb1' : '#e6e5df'],
          [0.03, Math.min(0.6, h * 0.4), 0.04, -w + 0.07, h * 0.55, -0.045, '#6a6e73'],
          ...(mini ? [] : [[w, 0.015, 0.055, -w / 2, h * 0.33, 0, '#55585c'] as [number, number, number, number, number, number, string]]),
        ]));
      }
    }
    const add = (act: Act, x: number, z: number, o: Partial<Spot> = {}) => {
      const [nx, nz] = u.nav.nearest(x, z);
      u.spots.push({ act, x: nx, z: nz, target: [x, 0, z], ...o, label: o.label ?? LABEL[act], at: this.W(u, nx, 0, nz) });
    };
    add('door', plan.door, plan.d - 0.4);
    for (const it of plan.items) {
      if (!it.act) continue;
      const a = built.anchors.find((q) => q.item === it);
      add(it.act, ...usePoint(it), { target: a?.p ?? [it.x, 1, it.z], yaw: FACE_YAW[it.face], label: it.act === 'fridge' && it.kind === 'microfridge' ? 'Grab a snack' : undefined });
    }
    return u;
  }

  freeSpot(at?: V3, away = 0, fits?: (p: V3) => boolean): V3 | null {
    const p = at ?? this.S.player.position, e = this.estates.find((q) => q.here);
    if (e) return e.freeSpot(p, away, fits);
    const u = this.unit;
    if (!u || !this.current || !u.group.visible) return null;
    const cells: { x: number; z: number }[] = [], { nav } = u, [x, z] = toLocal2(u.f, p.x, p.z);
    for (let k = 0; k < nav.seen.length; k++) if (nav.seen[k]) { const [cx, cz] = nav.at(k); cells.push({ x: cx, z: cz }); }
    const tight = (c: { x: number; z: number }) => [[0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]].filter(([a, b]) => !nav.reach(c.x + a, c.z + b)).length * 0.5;
    const c = pickSpot(cells, x, z, away, tight, fits && ((c) => fits(this.W(u, c.x, 0, c.z))));
    return c ? this.W(u, c.x, 0, c.z) : this.W(u, u.spawn[0], 0, u.spawn[1]);
  }

  sealed(u: Unit) { return u.conflict || !!u.held; }
  show(u: Unit, on: boolean) {
    u.group.visible = on; u.cols.forEach((c) => c.setEnabled(on));
    if (on && u.conflict && !u.iso.on) { refresh(this.ctx); u.iso.apply(foreignColliders(this.ctx, u.f, u.y, u.h, -0.4), foreignMeshes(this.ctx, u.site.b, u.f, u.y, u.h, u.group)); }
    if (!on) u.iso.release();
  }

  light(u: Unit, on: boolean) {
    u.lampOff.forEach((f) => f()); u.lampOff = [];
    if (on && this.S.env) for (const l of u.lights) u.lampOff.push(this.S.env.addLamp(this.W(u, ...l), u.lamp, 3, 7));
  }

  teardown() {
    const u = this.unit; if (!u) return;
    this.leaveUnit();
    this.seatLook?.release();
    if (u.estate) { this.quiet(u); u.group.removeFromParent(); u.tv?.mesh.removeFromParent(); }
    u.iso.release(); this.light(u, false);
    u.off.forEach((f) => f()); u.cols.forEach((c) => this.ctx.physics.remove(c));
    u.tv?.dispose(); u.built?.dispose();
    this.unit = null;
  }

  async transition(fn: () => Promise<void>, hold = 0.15, trip?: Trip) {
    const acted = showRest(this, fn, trip); if (acted) return acted;
    if (this.busy) return;
    this.busy = true; this.endMenu(); this.stand();
    const free = holdLock(this.ctx, 'home');
    const pl = this.S.player;
    pl.setLocked(true);
    const shown = lead(this, trip?.kind, hold); if (shown) hold = await shown;
    const cover = trip && this.ready ? this.S.hud?.trip?.(trip) : null;
    try { await this.fade(1, 0.4); pl.setLocked(false); await measured(this.ctx, fn); if (!cover || trip?.kind !== 'home') await this.wait(hold); }
    catch (e) { console.error('[homes]', e); cover?.cancel(); }
    finally { pl.setLocked(false); free(); await this.fade(0, 0.5); this.busy = false; this.settle(); }
  }

  private settle() {
    const u = this.unit;
    if (u?.estate && !u.estate.atHome) this.leaveUnit();
    else if (u?.estate) this.enterUnit(u);
    else for (const s of this.sites) if (s.estate?.here) { const e = s.estate; void e.prepare().then((ok) => { if (ok && e.here && !this.unit) this.safe(() => this.occupy(s, e)); else if (!ok && e.here) this.moving.owe(e); }); }
  }

  async exitAll() {
    const u = this.unit;
    if (u?.estate) {
      const e = u.estate; this.teardown();
      if (this.hook?.setWalkIn && this.S.interiors.inside?.building.id === e.b.id) await this.S.interiors.exit(); else await e.goOut();
      this.follow(this.S.player.position, 0, true); return;
    }
    if (u?.standalone) { this.teardown(); this.S.buildings?.setHidden(u.site.b.id, false); this.S.env?.setIndoors(false); await arrive(this.ctx, () => this.S.player.teleport(u.site.outside[0], u.site.outside[1], u.site.door.yaw)); return; }
    this.teardown(); this.clearLobby();
    if (this.S.interiors?.inside) await this.S.interiors.exit();
  }

  goHome(id: string) { const s = this.site(id); return s ? this.chosen(s, () => this.transition(() => this.arrive(s), 0.15, this.tripTo(s, 'home'))) : Promise.resolve(); }
  private async chosen(s: Site, go: () => Promise<void>) { const drop = this.ready && !this.busy ? chooseTrip(this.ctx, s.estate) : () => {}; try { await go(); } finally { drop(); } }
  private tripTo(s: Site, kind: Trip['kind'], hours = 0): Trip { const t = this.S.env?.time; return { kind, title: s.home.name, detail: s.home.address, to: s.door.at, icon: 'home', color: '#5fd39a', arrives: hours && t !== undefined ? (t + hours) % 24 : undefined }; }
  visit(s: Site) { this.sfx('unlock'); void this.load(s); return this.transition(() => this.arrive(s)); }

  async arrive(s: Site) {
    const pl = this.S.player, I = this.S.interiors;
    const inside = I?.inside?.building.id === s.b.id, stays = inside && this.unit?.site === s && !this.dead && !this.current && !!this.reserved(s);
    const t = s.estate ? trip<'estate' | 'home'>(this.ctx, 'estate', { inner: this.unit?.estate === s.estate || !(this.unit?.standalone || I?.inside) })
      : trip<'estate' | 'home'>(this.ctx, 'home', { layout: inside, inner: stays });
    if (this.S.transit?.riding) await this.S.transit.alight?.();
    if (pl.vehicle) { if (pl.vehicle.driver === 'player') this.S.vehicles?.exit(); if (pl.vehicle) pl.attach(null); }
    if (s.estate) {
      const e = s.estate;
      if (this.unit?.estate !== e) await t.host(() => this.exitAll());
      if (!(await arriveHome(this.ctx, e, t, () => arrivalIn(this.ctx, e)))) throw new Error(`${e.entry.id} failed to load`);
      this.follow(pl.position, 0, true);
      const u = this.unit?.estate === e ? this.unit : this.occupy(s, e);
      this.enterUnit(u); await shownHome(this.ctx); return;
    }
    await t.on('furniture', this.load(s));
    const can = !!I?.canEnter(s.b.id);
    if (can) await t.on('layout', I.layout(s.b.id).catch(() => {}));
    const same = I?.inside?.building.id === s.b.id && !this.unit?.standalone, res = this.reserved(s);
    if (same && res && !this.dead && !this.current && this.unit?.site === s && this.unit.level === res.level) {
      const u = this.unit;
      if (u.back && Math.hypot(pl.position.x - u.back.x, pl.position.z - u.back.z) < 2.5) u.back = { x: pl.position.x, y: pl.position.y, z: pl.position.z, yaw: u.back.yaw };
      this.sfx('unlock');
      await this.place(u); return;
    }
    this.arriving = s;
    try {
      const level = res?.level ?? this.level(s), at = res?.door ?? this.anchor(s.home, s.b), yaw = s.home.spawn?.yaw ?? 0;
      const old = this.unit; this.teardown(); this.clearLobby();
      if (same && res && I.goTo) await t.host(() => I.goTo(level, at, yaw));
      else {
        if (old?.standalone) { this.S.buildings?.setHidden(old.site.b.id, false); this.S.env?.setIndoors(false); }
        if (!can) await t.host(() => this.exitAll());
        else try { await t.host(() => I.enter(s.b.id, { level, at, yaw })); } catch (e) { console.warn('[homes] interiors.enter failed', e); }
      }
      const st = I?.inside;
      this.teardown();
      if (st && st.building.id === s.b.id) this.build(s, st.interior, st.interior?.floors?.find((f) => f.level === st.level), st.level, false);
      else {
        await alongside(() => this.ctx.chunks.settle(...s.outside));
        this.S.buildings?.setHidden(s.b.id, true);
        const lv = Math.max(0, Math.min(this.level(s), (s.b.levels || 1) - 1)), fh = Math.max(2.8, Math.min(4, s.b.height / Math.max(1, s.b.levels || 1)));
        this.build(s, null, { level: lv, y: lv * fh, height: fh, rooms: [], openings: [] }, lv, true);
      }
      await this.place(this.unit!);
    } finally { this.arriving = null; }
  }

  async place(u: Unit) {
    this.show(u, true); refresh(this.ctx);
    const p = this.W(u, u.spawn[0], 0, u.spawn[1]);
    await placing(this.ctx, 'indoor', p.x, p.z, () => arrive(this.ctx, () => this.S.player.teleport(p.x, p.z, u.f.yaw + u.spawnYaw, p.y)));
    this.enterUnit(u);
  }

  enterUnit(u: Unit) {
    const s = u.site; if (this.current === s) return;
    this.current = s;
    if (!u.estate) { this.S.env?.setIndoors(true); this.light(u, u.lampsOn); }
    if (this.flags['homes.last'] !== s.home.id) { this.flags['homes.last'] = s.home.id; this.ctx.state.save(); this.refreshMarkers(); }
    this.ctx.events.emit('home:enter', { home: s.home });
    if (!this.dead) this.S.hud?.banner(s.home.name, u.estate ? u.estate.spec.tagline ?? s.home.tagline ?? s.home.address : s.home.tagline ?? s.prof.tagline);
  }
  leaveUnit() {
    if (!this.current) return;
    const home = this.current.home;
    this.endMenu(); this.stand();
    if (!this.unit?.estate) this.quiet(this.unit);
    if (this.unit && !this.unit.estate) this.light(this.unit, false);
    this.current = null;
    this.ctx.events.emit('home:leave', { home });
  }
  private quiet(u: Unit | null) {
    if (this.music) { this.S.audio.setStation(null); this.music = null; }
    if (u) this.setTV(u, -1);
  }

  leave() {
    const u = this.unit; if (!u) return;
    this.sfx('door');
    const options: MenuItem[] = [{ label: 'Go outside', detail: 'Leave the building', run: () => void this.transition(() => this.exitAll()) }];
    const b = u.back;
    if (b && this.S.interiors?.inside) options.push({ label: 'Step out into the building', run: () => void this.transition(async () => { this.leaveUnit(); if (this.sealed(u)) this.show(u, false); await arrive(this.ctx, () => this.S.player.teleport(b.x, b.z, b.yaw, b.y)); }) });
    const hall = u.estate?.hallway();
    if (u.estate && hall) {
      const e = u.estate;
      options.push({ label: 'Step out into the building', run: () => void this.transition(async () => { await e.put(hall); this.follow(this.S.player.position, 0); }) });
    }
    options.push({ label: 'Travel to another home',  run: () => this.openTravel() });
    this.menu('Front door', options);
  }

  async respawn() {
    const s = recovery(this), pl = this.S.player;
    if (!s || this.dead) return;
    this.dead = true; void this.load(s);
    let free = () => {};
    try {
      this.endMenu(); this.stand();
      while (this.busy) await this.wait(0.2);
      this.busy = true;
      await this.wait(1.8);
      free = holdLock(this.ctx, 'respawn');
      if (this.ready) this.S.hud?.trip?.(this.tripTo(s, 'recover', 2));
      await this.fade(1, 0.7);
      this.leaveUnit();
      this.S.police?.clear();
      await this.arrive(s);
      this.advance(2);
      for (let i = 0; i < 80 && pl.dead; i++) await this.wait(0.1);
      if (this.current !== s) await this.arrive(s);
      this.restore();
      this.ctx.events.emit('home:respawn', { home: s.home });
    } catch (e) { console.error('[homes]', e); }
    finally { this.busy = false; this.dead = false; free(); }
    void this.fade(0, 1);
    this.toast(`You came to at ${s.home.name}.`);
  }
  restore() { this.S.player.heal(100); this.ctx.state.stamina = 100; }
  advance(hrs: number) { this.S.env?.setTime((this.S.env.time + hrs) % 24); }
  bump(k: string) { const n = (Number(this.flags[`homes.${k}`]) || 0) + 1; this.flags[`homes.${k}`] = n; return n; }

  private doSleep(u: Unit, hours?: number) {
    let span = hours ?? until(this.S.env.time, 8);
    if (hours === undefined && span < 1) span += 24;
    this.advance(span); this.restore();
    this.flags['homes.last'] = u.site.home.id; this.bump('slept');
    this.setTV(u, -1);
    this.ctx.state.save();
    this.ctx.events.emit('home:sleep', { home: u.site.home });
    this.toast(`Rested and saved. It's ${clock(this.S.env.time)}.`);
  }
  async sleep(hours?: number) { if (this.unit && this.current && !this.busy && mayRest(this.ctx)) this.doSleep(this.unit, hours); }
  private nap(u: Unit, hours?: number) { if (mayRest(this.ctx)) void this.transition(async () => { if (mayRest(this.ctx)) this.doSleep(u, hours); }, 1.2, { kind: 'rest' }); }

  openTravel() {
    const p = this.S.player.position, why = (this.S.police?.level ?? 0) > 0 ? 'Lose the police first' : this.S.activities?.holdsTravel ? 'Finish or abandon the timed activity first' : undefined;
    const list = this.sites.filter((s) => s !== this.current && !(s.estate && this.unit?.estate === s.estate));
    if (!list.length) return this.toast('You have no other homes.');
    if (!why) hintTrip(this.ctx);
    this.menu('Travel to another home', list.map((s) => {
      const dist = Math.hypot(s.door.at[0] - p.x, s.door.at[1] - p.z);
      if (!s.estate) void this.load(s);
      return { label: s.home.name, detail: why ?? away(dist), disabled: !!why, run: () => void this.chosen(s, () => this.transition(async () => { await this.arrive(s); this.advance(Math.max(0.1, dist / 1.4 / 3600)); }, 0.15, this.tripTo(s, 'home', Math.max(0.1, dist / 1.4 / 3600)))) };
    }));
  }

  wear(a: Appearance, save = true) {
    this.appearance = a;
    this.S.player.character.setAppearance(a);
    if (save) { keepOutfit(this.flags, a); this.ctx.state.save(); this.sfx('cloth'); this.ctx.events.emit('home:outfit', { appearance: a }); }
  }
  private pass(hours: number, done: () => string, loop?: string) {
    if (this.busy) return;
    const snd = loop ? this.S.audio?.loop(loop, { volume: 0.5 }) : null;
    void this.transition(async () => { this.advance(hours); this.toast(done()); }, 1, { kind: 'rest' }).then(() => snd?.stop());
  }

  act(u: Unit, sp: LiveSpot) {
    const st = this.ctx.state, env = this.S.env, prof = u.site.prof, pl = this.S.player, t = this.W(u, ...sp.target);
    actOut(this, u, sp);
    switch (sp.act) {
      case 'door': this.leave(); break;
      case 'travel': this.sfx('paper', 0.6); this.openTravel(); break;
      case 'sleep':
        this.menu('Bed: rest and save', [...restItems(this.ctx, [
          { label: 'Sleep until morning', detail: 'Wake at 8:00 AM', run: () => this.nap(u) },
          { label: 'Take a nap', detail: `Wake at ${clock(env.time + 2)}`, run: () => this.nap(u, 2) },
          { label: 'Sleep until evening', detail: 'Wake at 7:00 PM', run: () => this.nap(u, until(env.time, 19) || 24) }]),
          { label: 'Just save', run: () => { this.flags['homes.last'] = u.site.home.id; st.save(); this.sfx('save'); this.toast('Game saved.'); } },
        ]);
        break;
      case 'wardrobe': this.wardrobe(u, sp); break;
      case 'fridge':
        this.sfx('door_open', 0.5, t); openFridge(u, sp);
        this.menu(sp.label === 'Grab a snack' ? 'Microfridge' : 'Fridge', prof.snacks.map((sn) => ({
          label: sn.name, detail: `+${sn.heal} health${sn.stamina ? `, +${sn.stamina} stamina` : ''}`,
          run: () => { pl.heal(sn.heal); st.stamina = Math.min(100, st.stamina + (sn.stamina ?? 5)); this.sfx((sn.stamina ?? 0) >= 15 ? 'drink' : prof.style === 'weston' && sn.heal > 15 ? 'microwave' : 'eat'); this.bump('snacks'); this.toast(sn.line || `${sn.name}. Health ${Math.round(st.health)}.`); },
        })));
        break;
      case 'cook':
        cookSteam(this, u, sp);
        if (u.steam) this.S.fx?.burst('steam', this.W(u, ...u.steam), { count: 14, scale: 0.5 });
        this.pass(0.75, () => { pl.heal(50); st.stamina = 100; this.sfx('dishes'); return `${prof.meal}. That hit the spot.`; }, 'sizzle');
        break;
      case 'coffee': st.stamina = 100; pl.heal(5); this.sfx('drink'); this.toast('Fresh coffee. Stamina restored.'); break;
      case 'shower': this.pass(0.25, () => { pl.heal(10); st.stamina = 100; return 'You feel refreshed.'; }, 'faucet'); break;
      case 'workout': this.pass(0.5, () => { st.stamina = 100; return `Workout ${this.bump('workouts')} done.`; }); break;
      case 'plant': this.sfx('drip', 1, t); this.S.fx?.burst('splash', t, { count: 6, scale: 0.3 }); this.toast(this.rng() < 0.5 ? 'The plant perks right up.' : 'Still alive. Impressive.'); break;
      case 'knock': this.sfx('knock', 1, t); void this.wait(0.9).then(() => this.S.hud?.subtitle('Roommate', KNOCKS[Math.floor(this.rng() * KNOCKS.length)], 3)); break;
      case 'lights': flipLights(u, sp, (on) => this.light(u, on)); this.sfx('light_switch'); break;
      case 'desk': this.sfx('typing'); this.desk(); break;
      case 'tv': {
        const on = u.estate && u.watching !== sp ? -1 : u.channel;
        this.menu('TV', [
          ...CHANNELS.map((c, i) => ({ label: c, detail: i === on ? 'On now' : undefined, run: () => {
            const e = u.estate;
            this.tune(u, sp, i);
            const seats = u.spots.filter((q) => q.act === 'sit' && q.room === sp.room), sofa = e ? seatFor(seats, sp) : seats[0];
            if (sofa) this.sit(u, sofa);
            else if (e) {
              const [dx, dz] = yawForward(sp.yaw ?? 0), back = e.roam(sp.x, sp.y ?? 0, sp.z, dx, dz, 1.0, sp.room ?? ''), w = this.W(u, sp.x + dx * back, sp.y ?? 0, sp.z + dz * back);
              void pl.teleport(w.x, w.z, yawFromDir(t.x - w.x, t.z - w.z), w.y);
            }
          } })),
          ...(on >= 0 ? [{ label: 'Turn off', run: () => this.setTV(u, -1) }] : []),
        ]);
        break;
      }
      case 'music': {
        const all = [...(this.S.audio?.stations ?? [])];
        if (!all.length) { this.toast('The speakers only crackle.'); this.sfx('radio_tune'); break; }
        const rank = (id: string) => (prof.music.includes(id) ? prof.music.indexOf(id) : 99);
        all.sort((a, b) => rank(a.id) - rank(b.id));
        const set = (id: string | null) => { this.music = id; this.S.audio.setStation(id); this.ctx.events.emit('home:media', { home: u.site.home, kind: 'music', channel: id }); };
        this.menu('Music', [...all.map((r) => ({ label: r.name, detail: r.id === this.music ? 'Playing' : r.genre, run: () => set(r.id) })), ...(this.music ? [{ label: 'Turn off', run: () => set(null) }] : [])]);
        break;
      }
      case 'sit': this.sit(u, sp); break;
      default: { const never: never = sp.act; void never; }
    }
  }

  private tune(u: Unit, sp: LiveSpot, ch: number) {
    this.sfx('radio_tune', 0.4);
    const e = u.estate;
    if (e && u.watching !== sp && e.here) {
      this.setTV(u, -1); u.tv?.mesh.removeFromParent(); u.tv?.dispose();
      u.tv = e.screen(sp.target, sp.yaw ?? 0, e.here.s.level) ?? undefined; if (u.tv) u.tv.mesh.visible = false;
    }
    u.watching = sp; this.setTV(u, ch);
  }
  setTV(u: Unit, ch: number) {
    if (u.channel === ch) return;
    u.channel = ch; u.tv?.set(ch);
    if (u.estate && u.tv) u.tv.mesh.visible = ch >= 0;
    this.ctx.events.emit('home:media', { home: u.site.home, kind: 'tv', channel: CHANNELS[ch] ?? null });
  }

  desk() {
    const st = this.ctx.state, A = this.S.activities, p = this.S.player.position;
    const items: MenuItem[] = [
      studyItem(this.ctx, (hours, done) => this.pass(hours, done)),
      { label: 'Do a quick online gig', detail: '$20 for 2 hours', run: () => this.pass(2, () => { this.bump('gigs'); if (A) A.earn(20, 'Online gig'); else st.money += 20; return 'The gig paid out $20.'; }) },
    ];
    const gigs = (A?.list ?? []).filter((a) => isXZ(a.at) && !a.done && !retired(a) && !onDemand(a)).map((a) => ({ a, d: Math.hypot(a.at[0] - p.x, a.at[1] - p.z) })).sort((m, n) => m.d - n.d).slice(0, 5);
    for (const { a, d } of gigs) items.push({ label: a.name, detail: `Mark on map · ${away(d)}${a.reward ? ` · $${a.reward}` : ''}`, run: () => { st.waypoint = [a.at[0], a.at[1]]; this.flags['hud.waypoint'] = a.name; this.toast(`Waypoint set: ${a.name}`); } });
    if (A?.inventory?.some((i) => i.count > 0) && A.openBackpack) items.push({ label: 'Check your backpack', run: () => A.openBackpack!() });
    items.push({ label: 'Travel to another home', run: () => this.openTravel() });
    this.menu('Desk', items);
  }

  wardrobe(u: Unit, sp: LiveSpot) {
    const pl = this.S.player;
    this.sfx('drawer', 0.7);
    if (this.dressing) this.endMenu();
    const back = { x: pl.position.x, y: pl.position.y, z: pl.position.z, yaw: pl.yaw };
    const gy = sp.y ?? 0, pose = choosePose(stageFor(this.ctx, u, sp), [sp.x, sp.z], toLocal2(u.f, back.x, back.z), pl.yaw - u.f.yaw);
    const [dx, dz] = yawForward(pose.yaw), r = pose.dist;
    const d: NonNullable<Homes['dressing']> = (this.dressing = { back, at: this.W(u, pose.x, gy, pose.z) });
    void placing(this.ctx, 'indoor', d.at.x, d.at.z, () => pl.teleport(d.at.x, d.at.z, u.f.yaw + pose.yaw, d.at.y)).then(() => {
      const q = pl.position;
      if (this.dressing === d && Math.hypot(q.x - d.at.x, q.z - d.at.z) < 1) d.at = { x: q.x, y: q.y, z: q.z };
    });
    this.cam = { pos: vec(this.W(u, pose.x + dx * r, gy + EYE, pose.z + dz * r)), look: vec(this.W(u, pose.x + dz * r * 0.3, gy + 1.0, pose.z - dx * r * 0.3)) };
    d.tryOn = new TryOn({
      ctx: this.ctx, looks: this.looks, now: () => this.ctx.time, body: () => pl.character, yaw: () => pl.yaw,
      worn: () => this.appearance, wear: (a) => this.wear(a), menu: (t, items, o) => { this.menuOpen = true; this.S.hud?.menu(t, items, o); },
    });
  }
  private dressing: { back: V3 & { yaw: number }; at: V3; tryOn?: TryOn } | null = null;
  private endMenu() {
    this.menuOpen = false;
    const d = this.dressing; if (!d) return;
    this.dressing = null; this.cam = null; d.tryOn?.close();
    const pl = this.S.player, p = pl.position, b = d.back;
    if (pl.dead || pl.vehicle || Math.hypot(p.x - d.at.x, p.y - d.at.y, p.z - d.at.z) > 0.75) return;
    void placing(this.ctx, 'indoor', b.x, b.z, () => pl.teleport(b.x, b.z, b.yaw, b.y));
  }

  sit(u: Unit, sp: LiveSpot) {
    const pl = this.S.player, yaw = sp.yaw ?? 0, [dx, dz] = yawForward(yaw), floorY = sp.y ?? 0;
    const estate = u.estate, busy = estate ? (this.ctx.services.indoorlife?.dwellers() ?? []).filter((d) => d.role === 'seat' && !d.moving).map((d) => toLocal2(u.f, d.x, d.z)) : [];
    const [sx, sy, sz] = (estate && clearSeat(estate, sp, u.spots.filter((q) => q.act === 'sit').map((q) => q.target), busy)?.target) || sp.target;
    pl.setLocked(true); pl.character.play('sit'); this.sfx('sit');
    this.seat = { at: this.W(u, sx, u.estate ? Math.max(floorY, sy - 0.47) : sy, sz), yaw: u.f.yaw + yaw, off: this.ctx.interactions.add({ label: 'Stand up', at: null, priority: 5, run: () => this.stand() }), rise: rising(this.ctx) };
    const tv = u.estate ? u.watching && watches(sp, u.watching) ? u.watching : undefined : u.watching ?? u.spots.find((q) => q.act === 'tv');
    const c = this.W(u, sx - dz * 0.7 + dx * 0.5, floorY + 1.4, sz + dx * 0.7 + dz * 0.5);
    const l = tv && u.channel >= 0 ? this.W(u, tv.target[0], u.built || u.estate ? tv.target[1] - 0.15 : 1.1, tv.target[2]) : this.W(u, sx + dx * 3, floorY + 1.0, sz + dz * 3);
    this.cam = (!(tv && u.channel >= 0) && seatView(this.ctx, u, sp.room, this.W(u, sx, floorY, sz), u.f.yaw + yaw)) || { pos: vec(c), look: vec(l) };
    this.seatLook ??= new SeatLook(this.ctx);
    const on = !!tv && u.channel >= 0, screen = screenFor(u, sp), look = this.seatLook;
    const aim = (q: LiveSpot) => this.W(u, q.target[0], u.built || u.estate ? q.target[1] - 0.15 : 1.1, q.target[2]);
    look.sit({ at: this.seat.at, yaw: this.seat.yaw, tv: on ? l : null, screen: on ? screenOf(u.tv) : null, found: Math.hypot(this.cam.pos.x - c.x, this.cam.pos.z - c.z) > 0.01 ? this.cam.pos : null, ...bounds(u, sp.room) });
    if (screen) {
      const off = this.seat.off, drop = remote(this.ctx, u, screen, (ch) => { const was = u.channel >= 0 && (!u.estate || u.watching === screen); this.tune(u, screen, ch); if (!was) look.watch(aim(screen), screenOf(u.tv)); });
      this.seat.off = () => { off(); drop(); };
    }
  }
  private seatLook: SeatLook | null = null;
  stand() {
    if (!this.seat) return;
    this.seat.off(); this.seat = null; this.cam = null; this.seatLook?.stand(this.busy || this.dead);
    this.S.player.setLocked(false); this.S.player.character.play('idle');
  }

  update(dt: number) {
    const { ctx } = this, p = this.S.player.position;
    stepOutdoorSeats(this, dt);
    if (this.waiters.length) { const due = this.waiters.filter((w) => w.t <= ctx.time); if (due.length) { this.waiters = this.waiters.filter((w) => w.t > ctx.time); due.forEach((w) => w.r()); } }
    if ((this.preloadT -= dt) < 0) { this.preloadT = 2; for (const s of this.sites) if (!s.estate && !this.lib.ready && Math.hypot(p.x - s.door.at[0], p.z - s.door.at[1]) < 120) void this.load(s); }
    this.safe(() => this.follow(p, dt));
    if (this.shaders === undefined) this.shaders = ShaderTrigger.of(ctx, this.estates);
    this.shaders?.update(dt);
    if (this.early === undefined) this.early = EarlyHomes.of(ctx, this.estates);
    this.early?.update(dt);
    if (this.seat?.rise()) this.stand();
    if (this.doorView === undefined) this.doorView = DoorView.of(ctx, this.estates);
    this.doorView?.update(dt);
    const u = this.unit; if (!u) return;
    if (!this.busy && !u.estate) {
      const inU = u.group.visible && inside(u.f, p.x, p.z, 0.2) && Math.abs(p.y - u.y) < 2;
      if (inU && !this.current) this.enterUnit(u);
      else if (!inU && this.current) {
        this.leaveUnit();
        if (u.standalone) { this.teardown(); this.S.buildings?.setHidden(u.site.b.id, false); this.S.env?.setIndoors(false); return; }
        if (this.sealed(u)) this.show(u, false);
      }
    }
    const env = this.S.env, t = env?.time ?? 12, night = env?.night ?? 0;
    const el = env?.sunDirection?.y ?? 0.5, warm = THREE.MathUtils.clamp(1 - el / 0.4, 0, 1) * (1 - night);
    const dull = env && ['rain', 'storm', 'overcast', 'fog', 'snow'].includes(env.weather);
    this.tint.setRGB(0.95 + warm * 0.15, 0.97 - warm * 0.15, 1.05 - warm * 0.4);
    u.lamps += ((u.lampsOn ? 1 : 0) - u.lamps) * Math.min(1, dt * 12);
    const day = (1 - night) * (dull ? 0.6 : 1);
    u.built?.setLight(u.lamps * (0.85 - day * 0.4), day * 0.95, this.tint, dull ? 0 : day);
    stepStage(this, dt);
    u.tv?.update(dt, ctx.time, env);
    if (u.fan) u.fan.rotation.y += dt * 3;
    swingFridges(dt, this.menuOpen);
    if (u.fridge) u.fridge.rotation.y += (this.menuOpen && this.fridgeOpen ? 1.7 - u.fridge.rotation.y : -u.fridge.rotation.y) * Math.min(1, dt * 8);
  }
  private get fridgeOpen() { const p = this.S.player.position, f = this.unit?.spots.find((s) => s.act === 'fridge'); return !!f && Math.hypot(f.at.x - p.x, f.at.z - p.z) < 1.4; }

  lampsOn() { const e = this.estates.find((q) => q.here); return e ? lightsHere(e) : (this.current ? this.unit : null)?.lampsOn ?? null; }

  hookRender() {
    if (!this.estates.some((e) => e.hifiModel)) return;
    const ctx = this.ctx, render = ctx.render;
    ctx.events.on('game:ready', () => { if (this.early === undefined) this.early = EarlyHomes.of(ctx, this.estates) ?? undefined; });
    ContactHome.ahead(ctx);
    ctx.render = () => {
      const e = this.estates.find((q) => q.reflecting);
      if (e) this.safe(() => {
        ctx.camera.updateMatrixWorld();
        if (!Estate.reflectionsReady(ctx)) render();
        e.draw(() => (ctx.scene.onBeforeRender as (...a: unknown[]) => void).call(ctx.scene, ctx.renderer, ctx.scene, ctx.camera));
      });
      render();
    };
  }

  private lent = false;
  late(dt = 0) {
    if (this.menuOpen && !this.ctx.input.blocked) this.endMenu();
    this.dressing?.tryOn?.late();
    if (!this.unit || !(this.current || this.unit.estate)) this.seatLook?.release();
    if (this.lent && !this.cam) { this.lent = false; const P = this.S.player; if (P.firstPerson && !P.cameraShotActive) P.character.object.visible = false; }
    poseOutdoorSeats(this);
    const u = this.unit; if (!u || !(this.current || u.estate)) return;
    poseStage(this); stepScene(this);
    const cam = this.ctx.camera, o = this.S.player.character.object;
    if (this.seat) { o.position.set(this.seat.at.x, this.seat.at.y, this.seat.at.z); o.rotation.y = this.seat.yaw; poseWatcher(this); }
    if (this.seatLook?.late(dt)) return;
    if (this.cam && this.seat && this.S.player.firstPerson) {
      if (carryHomeSeat(this.seat.at, this.seat.yaw, this.cam.look)) { o.visible = false; this.lent = false; return; }
      const [dx, dz] = yawForward(this.seat.yaw);
      cam.position.set(this.seat.at.x + dx * 0.1, this.seat.at.y + 1.2, this.seat.at.z + dz * 0.1);
      cam.lookAt(this.cam.look); o.visible = false; this.lent = false; return;
    }
    if (this.cam) { cam.position.copy(this.cam.pos); cam.lookAt(this.cam.look); o.visible = true; this.lent = true; return; }
    if (u.estate) return;
    const [cx, cz] = toLocal2(u.f, cam.position.x, cam.position.z), cy = cam.position.y - u.y, m = 0.12, cl = THREE.MathUtils.clamp;
    if (cx < 0 || cz < 0 || cx > u.f.w || cz > u.f.d || cy > u.h) { const w = this.W(u, cl(cx, m, u.f.w - m), cl(cy, m, u.h - m), cl(cz, m, u.f.d - m)); cam.position.set(w.x, w.y, w.z); }
  }
}

export type { Homes };
let G: Homes;
export default defineModule({
  name: 'homes',
  order: 105,
  init(ctx) {
    G = new Homes(ctx);
    const svc: HomesService = {
      homes: G.sites.map((s) => s.home),
      get current() { return G.current?.home ?? null; },
      get last() { return G.last?.home ?? null; },
      get busy() { return G.busy || G.dead; },
      get usesLibrary() { return G.usesLibrary; },
      get appearance() { return G.appearance; },
      get lampsOn() { return G.lampsOn(); },
      goHome: (id) => G.goHome(id),
      respawn: () => G.respawn(),
      sleep: (h) => G.sleep(h),
      openTravel: () => G.openTravel(),
      provenance: (id) => { const s = G.site(id); return s && G.provenance(s); },
      freeSpot: (at, away, fits) => G.freeSpot(at, away, fits),
      footing: readHomeFooting(ctx, G.sites.flatMap((s) => s.estate ?? [])),
      spots: () => (G.unit?.spots ?? []).map((s) => ({ kind: s.act, label: s.label, ...s.at })),
    };
    ctx.services.homes = svc;
    hostIndoors(ctx, homesHost(ctx, G), true);
    ctx.events.on('game:ready', () => stockHomes(ctx, G.sites.flatMap(({ home, estate }) => (estate ? [{ id: home.id, home: estate, extra: companions(estate.dressing?.spec) }] : []))));
  },
  async start(ctx) {
    G.start();
    houseResidents(ctx, G.sites.flatMap((s) => s.estate ?? []));
    keepLawnOffPaving(ctx.services.nature, G.sites.flatMap((s) => s.estate ?? []));
    keepLawnOffFloors(ctx, G.sites.flatMap((s) => s.estate ?? []));
    startAhead(ctx, G.sites.flatMap((s) => s.estate ?? []));
    noteHomes(ctx, G.sites.flatMap((s) => (s.estate ? [{ id: s.home.id, home: s.estate }] : [])));
    keepHomes(ctx, G.sites.flatMap((s) => s.estate ?? []));
    routeToDoors(ctx, G.sites.flatMap((s) => s.estate ?? []));
    G.hookRender();
    const last = G.last;
    if (await G.resume()) return;
    if (last && !ctx.config.params.has('at') && !ctx.state.position && !ctx.state.interior) await G.goHome(last.home.id).catch((e) => console.error('[homes]', e));
  },
  update(dt, ctx) { G.ready = true; stockFrame(ctx); G.update(dt); sweepDishes(); },
  lateUpdate(dt) { G.late(dt); },
});
