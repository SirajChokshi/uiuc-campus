import type { V3 } from '../../../../core/physics.ts';
import type { Fire, FireBurst, FirePatch, FirePose, FireService, Fuel } from '../api.ts';
import { FUELS } from '../fuels.ts';
import { FORMS, formPatches, isForm, type CarFrame, type MissionForm } from './forms.ts';

export interface MissionFire {
  form: MissionForm;
  src: V3;
  yaw?: number;
  size?: number | V3;
  owner?: object;
  follow?: (pose: FirePose) => boolean;
  heat?: number;
  lift?: number;
  room?: number;
  car?: CarFrame;
  fuel?: Fuel;
  grown?: boolean;
  lease?: number;
  fit?: (patches: FirePatch[]) => FirePatch[];
}

const MOST_LINGER = 12;
const clamp01 = (x: number) => (x > 0 ? (x < 1 ? x : 1) : 0);
const fin = (x: number | undefined, d: number) => (x !== undefined && Number.isFinite(x) ? x : d);

export const heatOf = (h: number) => 0.4 + 0.6 * Math.pow(clamp01(h), 0.75);
export const spreadOf = (h: number) => 0.3 + 0.7 * Math.pow(clamp01(h), 0.8);

interface Clock { t: number; driven: boolean; groups: Set<Group>; embers?: (at: V3, o: FireBurst) => void; over: number }
const clocks = new WeakMap<FireService, Clock>();
const groups = new WeakMap<FireService, Map<object, Group>>();
const clockOf = (s: FireService) => { let c = clocks.get(s); if (!c) clocks.set(s, (c = { t: 0, driven: false, groups: new Set(), over: 0 })); return c; };
const groupsOf = (s: FireService) => { let c = groups.get(s); if (!c) groups.set(s, (c = new Map())); return c; };

export function stepMissions(s: FireService, dt: number) {
  const c = clockOf(s);
  c.driven = true;
  c.t += dt;
  for (const g of c.groups) if (!g.step(dt)) c.groups.delete(g);
}
export function emberLayer(s: FireService, f: ((at: V3, o: FireBurst) => void) | undefined) { clockOf(s).embers = f; }
export function throwEmbers(s: FireService, at: V3, o: FireBurst) {
  const f = clockOf(s).embers;
  f?.(at, o);
  return !!f;
}
export function overFire(s: FireService, order?: number) { const c = clockOf(s); if (order !== undefined) c.over = order; return c.over; }
export function driveMissions(s: FireService) { clockOf(s).driven = true; }
export function clearMissions(s: FireService) { clockOf(s).groups.clear(); groupsOf(s).clear(); }

export class MissionBurn implements Fire {
  readonly form: MissionForm;
  readonly fuel: Fuel;
  readonly pose: FirePose = { x: 0, y: 0, z: 0, yaw: 0 };
  readonly m: MissionFire;
  patches: FirePatch[];
  shown = true;
  private mission = 0;
  private lit = false;
  private spreadSet: number | undefined;
  private smokeSet: number | undefined;
  private steamSet = 0;
  private wet = 0;
  private crept = 0.2;
  private left = 0;
  private ended = false;
  private soaked = 0;
  private puff = 0;
  private arc = 1;
  private embers = 0;
  private scale = 1;
  private smokeScale = 1;
  private linger: number;
  private creep: number;
  private radius: number;
  private clock: Clock;
  private group: Group;
  private lease: number;
  soot: number | undefined;
  clear = 0;
  heatNow = 0; spreadNow = 0; smokeNow = 0; steamNow = 0; douseNow = 0;

  constructor(s: FireService, m: MissionFire, group: Group) {
    this.m = m; this.group = group; this.clock = clockOf(s);
    this.form = isForm(m.form) ? m.form : 'bin';
    const look = FORMS[this.form], k = typeof m.size === 'number' ? Math.max(0.2, fin(m.size, 1)) : 1;
    const size = m.size && typeof m.size === 'object' ? { x: Math.max(0.1, fin(m.size.x, look.size.x)), y: Math.max(0.1, fin(m.size.y, look.size.y)), z: Math.max(0.1, fin(m.size.z, look.size.z)) }
      : { x: look.size.x * k, y: look.size.y * k, z: look.size.z * k };
    this.fuel = m.fuel ?? look.fuel;
    this.creep = look.creep; this.linger = Math.min(MOST_LINGER, look.linger);
    this.radius = Math.max(0.5, Math.min(3, Math.max(size.x, size.z) * 0.6));
    const made = formPatches(this.form, size, { lift: m.lift, room: m.room, car: m.car });
    this.patches = m.fit ? m.fit(made) : made;
    this.lease = m.lease ?? Infinity;
    this.mission = clamp01(fin(m.heat, 1));
    this.lit = this.mission > 0;
    if (m.grown || !this.clock.driven) this.crept = 1;
    this.place();
    this.reckon();
  }

  get id() { return this.group.fire.id; }
  get spec() { return this.group.fire.spec; }
  get heat() { return this.mission; }
  set heat(h: number) {
    h = clamp01(fin(h, 0));
    if (this.ended) return;
    if (h > 0 && !this.lit) {
      this.lit = true; this.crept = 0.3; this.left = 0; this.group.dirty = true;
      if (this.embers > 0) { this.embers = 0; this.group.fire?.flare(1); }
    }
    else if (h <= 0 && this.lit) this.out();
    this.mission = h;
    this.sync();
  }
  get spread() { return this.spreadNow; }
  set spread(x: number) { this.spreadSet = clamp01(fin(x, 1)); this.sync(); }
  get smoke() { return this.smokeSet; }
  set smoke(x: number | undefined) { this.smokeSet = x === undefined ? undefined : Math.max(0, fin(x, 0)); this.sync(); }
  get steam() { return this.steamSet; }
  set steam(x: number) { this.steamSet = clamp01(fin(x, 0)); this.sync(); }
  get douse() { return this.wet; }
  set douse(x: number) { this.wet = clamp01(fin(x, 0)); if (this.wet > 0) this.soaked = 1; this.sync(); }
  get burning() { return !this.ended && this.group.fire.burning; }
  get alive() { return this.group.fire.alive && !this.done; }
  get alight() { return (this.lit || this.embers > 0) && !this.ended; }
  get done() { return this.ended && this.left <= 0; }

  grow() { this.crept = 1; this.sync(); }
  swell(k: number, smoke = this.smokeScale) {
    if (k !== this.scale) { this.scale = k; this.group.dirty = true; }
    this.smokeScale = smoke;
    this.sync();
  }
  smoulder(k: number) {
    k = clamp01(fin(k, 0));
    if (k === this.embers) return;
    if (!k !== !this.embers) this.group.dirty = true;
    this.embers = k;
    this.sync();
  }
  get smouldering() { return this.embers > 0 && !this.lit && !this.ended; }
  get height() { return this.scale; }
  keep() { this.lease = this.m.lease ?? Infinity; this.group.fire.keep(); }
  reshape(p: readonly FirePatch[]) { this.patches = [...p]; this.group.dirty = true; this.sync(); }
  flare(power = 1) { this.group.fire.flare(power); }
  stop(now = false) {
    if (this.ended && !now) return;
    if (now) this.left = 0;
    else if (this.lit) this.out();
    this.smokeSet = undefined; this.steamSet = 0;
    this.ended = true; this.lit = false; this.mission = 0; this.wet = 0;
    this.group.dirty = true;
    if (now && this.group.members.every((q) => q.ended)) this.group.fire.stop(true);
    this.group.sync();
  }

  private out() {
    this.lit = false; this.left = this.clock.driven ? this.linger : 0; this.puff = 0.8;
    this.group.dirty = true;
    this.group.service.smoke(this.pose, { radius: this.radius, steam: 0.8, soot: 0.3, density: 1.2, linger: 1.5 });
  }

  place() {
    const p = this.pose, m = this.m;
    p.x = m.src.x; p.y = m.src.y; p.z = m.src.z; p.yaw = fin(m.yaw, 0);
    if (m.follow) this.shown = m.follow(p);
  }

  step(dt: number) {
    if ((this.lease -= dt) <= 0 && !this.ended) this.stop();
    if (this.lit) {
      this.crept = Math.min(1, this.crept + dt / this.creep);
      if (this.form === 'transformer' && (this.arc -= dt) <= 0) { this.arc = 0.8 + ((this.clock.t * 7.3) % 1.4); this.flare(0.5); }
    } else if (this.left > 0) {
      this.left = Math.max(0, this.left - dt);
      if ((this.puff -= dt) <= 0 && this.left > 1) {
        this.puff = 1.5;
        this.group.service.smoke(this.pose, { radius: this.radius * 0.7, steam: 0.6, soot: 0.35, density: 0.6 * this.left / this.linger + 0.2, linger: 1.4 });
      }
      if (!this.left) this.group.dirty = true;
    }
    if (this.lit && !this.wet) this.soaked = Math.max(0, this.soaked - dt * 0.2);
    this.reckon();
  }

  reckon() {
    const look = FUELS[this.fuel];
    if (this.lit) {
      const h = heatOf(this.mission);
      this.heatNow = h * (1 - 0.25 * this.wet);
      this.spreadNow = (this.spreadSet ?? Math.min(this.crept, spreadOf(this.mission))) * (1 - 0.15 * this.wet);
      this.smokeNow = (this.smokeSet ?? Math.max(0.25, look.smoke * Math.pow(h, 0.8))) * (1 - 0.3 * this.wet) * this.smokeScale;
      this.steamNow = Math.max(this.steamSet, this.wet * 0.2, this.soaked * 0.15);
      this.douseNow = this.wet;
      return;
    }
    const k = this.left / this.linger;
    this.heatNow = this.smouldering ? 0.12 + 0.12 * this.embers : 0;
    this.spreadNow = this.spreadSet ?? (this.smouldering ? 0.3 + 0.3 * this.embers : 0.6);
    this.smokeNow = Math.max(this.smokeSet ?? 0, 0.6 * k * (0.5 + 0.5 * look.smoke)) * Math.max(0.4, this.smokeScale);
    this.steamNow = Math.max(this.steamSet, 0.8 * Math.sqrt(k) * k, this.wet * 0.2);
    this.douseNow = this.wet;
  }

  private sync() {
    if (!this.clock.driven) this.crept = this.lit ? 1 : this.crept;
    this.reckon();
    this.group.sync();
  }
}

class Group {
  fire!: Fire;
  members: MissionBurn[] = [];
  dirty = true;
  readonly service: FireService;
  private lead: MissionBurn | null = null;
  private key = '';
  private owner: object | undefined;

  constructor(s: FireService, owner?: object) { this.service = s; this.owner = owner; }

  start(b: MissionBurn) {
    const look = FORMS[b.form];
    this.lead = b;
    this.members.push(b);
    this.fire = this.service.burn({
      fuel: b.fuel, pose: (p) => this.fill(p), patches: this.joined(), heat: b.heatNow, spread: b.spreadNow, smoke: b.smokeNow,
      height: look.height, embers: look.embers, light: look.light, owner: this.owner, priority: 2, age: b.m.grown ? 3 : 0, linger: 1.5,
    });
    this.dirty = false;
    this.sync();
  }

  private fill(p: FirePose) {
    const b = this.lead!;
    b.place();
    p.x = b.pose.x; p.y = b.pose.y; p.z = b.pose.z; p.yaw = b.pose.yaw; p.axes = b.pose.axes;
    return b.shown;
  }

  private joined(): FirePatch[] {
    const lead = this.lead!, live = this.members.filter((q) => !q.done), any = live.some((q) => q.alight);
    lead.place();
    const o = lead.pose, c = Math.cos(o.yaw), s = Math.sin(o.yaw), out: FirePatch[] = [];
    let top = 0;
    for (const q of live) top = Math.max(top, q.spreadNow);
    for (const q of live) {
      q.place();
      const dx = q.pose.x - o.x, dy = q.pose.y - o.y, dz = q.pose.z - o.z, turn = q.pose.yaw - o.yaw, k = Math.cos(turn), m = Math.sin(turn);
      const x = dx * c - dz * s, z = dx * s + dz * c;
      const alone = live.length === 1 || live.filter((r) => r.alight).length <= 1 && q.alight;
      const share = alone || top <= 0 ? 1 : q.spreadNow / top;
      const warns = any && !q.alight && (q.smokeNow > 0.02 || q.steamNow > 0.02);
      for (let i = 0; i < q.patches.length; i++) {
        const p = q.patches[i], a = p.at, d = p.out, catches = p.catches ?? 0;
        const vent = warns && i === 0;
        const off = any && !vent && (!q.alight || catches > share + 0.01);
        out.push({
          ...p, at: { x: x + a.x * k + a.z * m, y: dy + a.y, z: z - a.x * m + a.z * k }, yaw: (p.yaw ?? 0) + turn,
          ...(d ? { out: { x: d.x * k + d.z * m, y: d.y, z: -d.x * m + d.z * k } } : {}),
          catches: vent ? 0 : off ? 2 : alone ? catches : catches / Math.max(0.2, share),
          height: vent ? 0 : (p.height ?? 1) * (q.alight && !alone ? 0.7 + 0.3 * share : 1),
          smoke: vent ? Math.min(1, q.smokeNow / Math.max(0.2, this.fire?.smoke ?? 1)) : p.smoke,
        });
      }
    }
    return out;
  }

  sync() {
    if (!this.fire) return;
    const f = this.fire, live = this.members.filter((q) => !q.done);
    if (!live.length) { f.douse = 0; f.stop(); this.drop(); return; }
    let heat = 0, spread = 0, smoke = 0, steam = 0, douse = 0, n = 0;
    for (const q of live) {
      heat = Math.max(heat, q.heatNow); smoke = Math.max(smoke, q.smokeNow); steam = Math.max(steam, q.steamNow);
      if (q.alight) { spread = Math.max(spread, q.spreadNow); douse += q.douseNow; n++; }
    }
    if (n) douse /= n; else for (const q of live) { douse = Math.max(douse, q.douseNow); spread = Math.max(spread, q.spreadNow); }
    f.heat = heat; f.spread = spread; f.smoke = Math.min(1.5, smoke); f.steam = steam; f.douse = douse;
    f.soot = this.lead!.soot; f.clear = this.lead!.clear;
    f.spec.height = (FORMS[this.lead!.form].height ?? 1) * this.lead!.height;
    f.spec.embers = (FORMS[this.lead!.form].embers ?? 1) * (live.some((q) => q.smouldering) ? 3 : 1);
    if (live.some((q) => q.smouldering) && !live.some((q) => q.alight && !q.smouldering)) f.spec.height *= 0.5;
    if (live.length > 1) {
      const key = live.map((q) => (q.alight ? Math.round(q.spreadNow * 8) : q.smokeNow > 0.02 || q.steamNow > 0.02 ? -1 - Math.round(q.smokeNow * 5) : -20)).join();
      if (key !== this.key) { this.key = key; this.dirty = true; }
    }
    if (this.dirty) { this.dirty = false; f.reshape(this.joined()); }
    this.members = live.includes(this.lead!) ? live : [this.lead!, ...live];
  }

  step(dt: number) {
    if (!this.fire.burning) { this.drop(); return false; }
    for (const q of this.members) q.step(dt);
    this.fire.keep();
    this.sync();
    return this.fire.burning;
  }

  private drop() {
    const g = groupsOf(this.service);
    if (this.owner && g.get(this.owner) === this) g.delete(this.owner);
    clockOf(this.service).groups.delete(this);
  }
}

export function startMission(s: FireService, m: MissionFire): MissionBurn {
  const g = groupsOf(s);
  let group = m.owner ? g.get(m.owner) : undefined;
  if (group && !group.fire.burning) group = undefined;
  if (group) {
    const b = new MissionBurn(s, m, group);
    group.members.push(b);
    group.dirty = true;
    b.keep();
    b.reckon();
    group.sync();
    return b;
  }
  if (m.owner) s.of(m.owner)?.stop();
  group = new Group(s, m.owner);
  const b = new MissionBurn(s, m, group);
  group.start(b);
  if (m.owner) g.set(m.owner, group);
  clockOf(s).groups.add(group);
  return b;
}
