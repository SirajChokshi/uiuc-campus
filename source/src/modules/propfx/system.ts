import type { V3 } from '../../core/physics.ts';
import type { Ctx, GameEvents, Quality } from '../../core/types.ts';
import type { Vehicle } from '../vehicles/api.ts';
import { Air, HAZE, plainGround } from './air.ts';
import type { GroundInfo, PropFxStats, Rgb } from './api.ts';
import { Debris, TAPS, type Burst } from './debris.ts';
import type { Body, Break, Broken, Ear, Heard, Hit, Impact, Material, Outcome, Pose, Prop, PropEvent, Restore, Stand, Topple } from './events.ts';
import { Feel } from './feel.ts';
import { clamp, classify, exchanged, lerp, num, ramp, strengthOf, weightOf, type Kind, type Told } from './kinds.ts';
import { Pieces, type Pusher, type Wall } from './pieces.ts';
import { Voices, type Rub } from './sounds.ts';
import { Water, type Jet } from './water.ts';

export const TIERS: Record<Quality, { pieces: number; density: number; far: number; ear: number; tracked: number; jets: number; splits: number; shadows: boolean }> = {
  low: { pieces: 60, density: 0.45, far: 45, ear: 50, tracked: 4, jets: 1, splits: 0, shadows: false },
  medium: { pieces: 120, density: 0.7, far: 60, ear: 80, tracked: 6, jets: 2, splits: 2, shadows: false },
  high: { pieces: 200, density: 1, far: 75, ear: 80, tracked: 8, jets: 2, splits: 3, shadows: true },
  ultra: { pieces: 280, density: 1.15, far: 90, ear: 90, tracked: 10, jets: 3, splits: 4, shadows: true },
};

export interface Splitter {
  can(p: Prop, pending: number): boolean;
  split(P: Pieces, p: Prop, b: Burst): number;
}

const OUTCOMES = new Set<string>(['hold', 'shove', 'tip', 'bend', 'snap', 'fling']);
const DUSTY: Partial<Record<Material, Rgb>> = { wood: [0.5, 0.4, 0.28], stone: [0.5, 0.49, 0.47], cardboard: [0.5, 0.42, 0.32] };
const SOIL: Rgb = [0.36, 0.28, 0.2];
const POSTS = new Set<string>(['sign', 'meter', 'post', 'lamp', 'grill']);

type Queued = { hit?: Hit; brk?: Break; apart: boolean } | { plain: Broken; half?: V3; mid?: V3 } | { hitGround: Impact } | { down: Topple };

interface Track {
  o: Owner;
  K: Kind;
  body: Body | null;
  b: Burst;
  age: number; still: number;
  landed: boolean;
  landAt: number;
  due: number;
  at: { x: number; y: number; z: number };
  vy: number; spin: number;
  floor: number; probe: number;
  rub: Rub | null; rolling: boolean; idle: number;
  trail: number; more: number; shed: number;
}

interface Owner { id: number; key: string; K: Kind; stand?: Stand; prop?: Prop; spawned: boolean; glass: boolean; track?: Track; jet?: boolean }

const ok = (p: V3 | undefined | null): p is V3 => !!p && Number.isFinite(p.x + p.y + p.z);

export function turn(q: { qx: number; qy: number; qz: number; qw: number }, x: number, y: number, z: number, out: { x: number; y: number; z: number }) {
  const { qx, qy, qz, qw } = q;
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  out.x = x + qw * tx + qy * tz - qz * ty; out.y = y + qw * ty + qz * tx - qx * tz; out.z = z + qw * tz + qx * ty - qy * tx;
  return out;
}
const yawOf = (p: Pose) => Math.atan2(2 * (p.qw * p.qy + p.qx * p.qz), 1 - 2 * (p.qy * p.qy + p.qx * p.qx));
const validBody = (b: Body | null | undefined) => { try { return b?.isValid?.() ? b : null; } catch { return null; } };

export function kindOf(e: PropEvent): Kind {
  const p = e.prop, t: Told = { kind: p.kind, model: p.model, material: e.material, family: e.family, mass: e.mass, profile: p.profile ?? { fixing: 'loose', mass: num(e.mass, 20) } };
  return classify(t);
}

export function hitStrength(K: Kind, e: Hit, speed: number) {
  const shared = Math.max(0, num(e.energy, exchanged(K.mass, num(e.striker, 1400), speed)) - num(e.absorbed, 0));
  return strengthOf(Math.max(shared, exchanged(K.heft, num(e.striker, 1400), speed) * 0.8), speed);
}

export class PropFx {
  readonly ctx: Ctx;
  readonly tier: (typeof TIERS)[Quality];
  readonly pieces: Pieces;
  readonly air: Air;
  readonly debris: Debris;
  readonly voices: Voices;
  readonly water: Water;
  readonly feel: Feel;
  readonly counts: Record<string, number> = {};
  splitter: Splitter | null = null;
  rnd: () => number;

  private queue: Queued[] = [];
  private open = new Map<Prop, { hit?: Hit; brk?: Break; apart: boolean }>();
  private owners = new Map<string, Owner>();
  private tracks: Track[] = [];
  private flows = new Map<Jet, Rub>();
  private arcs: { o: number; x: number; y: number; z: number; t: number; left: number }[] = [];
  private serial = 0;
  private budget = 3;
  private seen = 0;
  private sweep = 0; private sweeps = false;
  private pushed: Pusher = { x: 0, y: 0, z: 0, fx: 0, fz: -1, hw: 1, hl: 2, vx: 0, vz: 0 };
  private v = { x: 0, y: 0, z: 0 };
  private w = { x: 0, y: 0, z: 0 };
  private q = { x: 0, y: 0, z: 0, w: 1 };
  private eye: V3 = { x: 0, y: 0, z: 0 };
  ms = 0; peakMs = 0;
  drawn = 0;

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    this.tier = TIERS[ctx.config.quality] ?? TIERS.high;
    const r = (this.rnd = ctx.rng('propfx'));
    this.pieces = new Pieces(this.tier.pieces);
    this.air = new Air(r, this.tier.density);
    this.debris = new Debris(this.pieces, r, this.tier.density);
    this.voices = new Voices(r, ctx.config.quality !== 'low');
    this.water = new Water(this.air, this.tier.jets);
    this.feel = new Feel(ctx, r);
    this.pieces.floorAt = (x, y, z) => this.floor(x, y, z);
    this.pieces.landed = (p, speed) => { if (this.dist(p.x, p.z) < 25) this.voices.tap(TAPS[p.tap], speed, { x: p.x, y: p.y, z: p.z }); };
    this.water.wet = (x, y, z, size) => ctx.services.fx?.decal('wet', { x, y, z }, { size, opacity: 0.8 });
    this.listen();
  }

  private listen() {
    const ear = this.ctx.events as unknown as Ear;
    const on = <K extends keyof Heard>(k: K, f: (e: Heard[K]) => void) => ear.on(k, (e) => {
      if (!e || this.queue.length >= 96) return;
      try { f(e); } catch (err) { console.warn(`[propfx] ${k}`, err); }
    });
    on('world:prop-broken', (e) => {
      const p = e.prop;
      if (!p || !Number.isFinite(p.x + p.z)) return;
      const col = validBody(p.body)?.collider(0), half = col?.halfExtents?.() ?? undefined;
      this.queue.push(half ? { plain: e, half: { x: half.x, y: half.y, z: half.z }, mid: { ...col!.translation() } } : { plain: e });
    });
    on('propphys:hit', (e) => {
      if (!e.prop || e.outcome === 'hold') return;
      const q = { hit: e, apart: false };
      this.open.set(e.prop, q); this.queue.push(q);
    });
    on('propphys:break', (e) => {
      if (!e.prop) return;
      let q = this.open.get(e.prop);
      if (!q || q.brk) { q = { apart: false }; this.open.set(e.prop, q); this.queue.push(q); }
      q.brk = e;
      const at = e.pose ?? e.prop.home ?? e.at;
      if (e.fractured && !e.shatter && !e.gush && this.splitter && at && this.dist(at.x, at.z) < this.tier.far * 0.8) {
        let pending = 0;
        for (const o of this.open.values()) if (o.apart) pending++;
        if (this.splitter.can(e.prop, pending)) { q.apart = true; e.shatter = true; }
      }
    });
    on('propphys:impact', (e) => { if (e.prop) this.queue.push({ hitGround: e }); });
    on('propphys:topple', (e) => { if (e.prop) this.queue.push({ down: e }); });
    on('propphys:restore', (e) => { if (e.prop) this.restored(e); });
  }

  private floor(x: number, y: number, z: number) {
    if (this.air.port) { const f = this.air.port.floor(x, y, z); if (Number.isFinite(f)) return f; }
    const g = this.ctx.services.world?.groundY?.(x, z, y);
    return Number.isFinite(g) ? g! : this.ctx.geo?.height(x, z) ?? y;
  }
  private ground(x: number, z: number, y: number): GroundInfo {
    return this.air.port?.ground(x, z, y) ?? plainGround(this.ctx.services.world?.surfaceAt?.(x, z, y));
  }
  private dist(x: number, z: number) { return Math.hypot(x - this.eye.x, z - this.eye.z); }
  private tally(k: string, n = 1) { this.counts[k] = (this.counts[k] ?? 0) + n; }
  private mine(v: Vehicle | undefined) { return !!v && v === this.ctx.services.player?.vehicle; }

  private link() {
    const S = this.ctx.services, l: GameEvents['propfx:link'] = {};
    this.air.fx = S.fx; this.voices.plain = S.audio;
    this.ctx.events.emit('propfx:link', l);
    if (l.sprites) this.air.port = l.sprites;
    if (l.voices) this.voices.port = l.voices;
  }
  start() {
    this.eye = this.ctx.camera?.position ?? this.eye;
    this.link();
  }

  get busy() { return !!(this.queue.length || this.pieces.count || this.tracks.length || this.water.jets.length || this.flows.size || this.arcs.length || this.feel.waiting || this.sweeps); }

  update(dt: number) {
    const t = this.ctx.time;
    if (!this.busy) { this.ms = 0; return; }
    if (this.queue.length) {
      if (!this.voices.port) this.link();
      this.voices.warm();
    }
    this.budget = Math.min(3, this.budget + Math.max(0, t - this.seen) * 3); this.seen = t;
    if (!(dt > 0) && !this.queue.length) return;
    const t0 = performance.now();
    this.voices.now = t;
    const env = this.ctx.services.env;
    this.air.wet = Math.max(env?.wetness ?? 0, env?.rain ?? 0);
    this.pieces.windX = (env?.wind?.x ?? 2) * 0.5; this.pieces.windZ = (env?.wind?.z ?? -1.5) * 0.5;

    if (this.queue.length) this.drain();
    if (dt > 0) {
      for (let i = this.tracks.length - 1; i >= 0; i--) if (!this.follow(this.tracks[i], dt)) this.drop(i);
      this.pieces.step(dt, this.eye.x, this.eye.z, this.tier.far * 1.6, this.pusher());
      if (this.water.jets.length || this.flows.size) this.pour(dt);
      if (this.arcs.length) this.crackle(dt);
      if (this.feel.waiting) this.feel.update();
      if (this.sweeps && (this.sweep -= dt) <= 0) { this.sweep = 0.5; this.tidy(); }
    }
    const ms = performance.now() - t0;
    this.ms += (ms - this.ms) * 0.05;
    if (ms > this.peakMs) this.peakMs = ms;
    if (!this.busy) this.ms = 0;
  }

  private pusher() {
    const c = this.ctx.services.player?.vehicle;
    if (!c?.size || Math.abs(c.speed) < 1.5) return null;
    const p = this.pushed, s = c.speed < 0 ? -1 : 1;
    p.x = c.position.x; p.y = c.position.y; p.z = c.position.z;
    p.fx = -Math.sin(c.yaw) * s; p.fz = -Math.cos(c.yaw) * s;
    p.hw = c.size.x / 2; p.hl = c.size.z / 2;
    p.vx = -Math.sin(c.yaw) * c.speed; p.vz = -Math.cos(c.yaw) * c.speed;
    return p;
  }

  private drain() {
    const q = this.queue, claimed = new Set<unknown>();
    for (const o of this.open.keys()) { claimed.add(o.body ?? `w${o.id}`); }
    for (const e of q) {
      try {
        if ('plain' in e) {
          const p = e.plain.prop!;
          if (claimed.has(p.body ?? `w${p.id}`)) continue;
          this.plain(e.plain, e.half, e.mid);
        } else if ('hitGround' in e) this.impact(e.hitGround);
        else if ('down' in e) this.toppled(e.down);
        else this.hit(e.hit, e.brk, e.apart);
      } catch (err) { console.warn('[propfx]', err); }
      finally { this.pieces.behind(null); }
    }
    q.length = 0; this.open.clear();
  }

  private owner(key: string, K: () => Kind) {
    let o = this.owners.get(key);
    if (!o) {
      o = { id: ++this.serial, key, K: K(), spawned: false, glass: false };
      o.glass = o.K.glass && o.K.spill !== 'shards';
      this.owners.set(key, o);
    }
    return o;
  }
  private forget(o: Owner) {
    this.pieces.release(o.id); this.water.stop(o.id);
    this.arcs = this.arcs.filter((a) => a.o !== o.id);
    const i = o.track ? this.tracks.indexOf(o.track) : -1;
    if (i >= 0) this.drop(i);
    this.owners.delete(o.key);
  }
  private restored(e: Restore) { const o = this.owners.get(e.prop.key); if (o) this.forget(o); }
  private tidy() {
    this.sweeps = false;
    for (const o of this.owners.values()) {
      if (o.stand ? o.stand.down === false : o.prop?.down === false) { this.forget(o); continue; }
      if (!o.stand && !o.prop && !o.track) this.owners.delete(o.key);
      else if (!o.prop) this.sweeps = true;
    }
  }

  private share() {
    const s = clamp(this.budget, 0.25, 1);
    this.budget = Math.max(0, this.budget - 0.9);
    return s;
  }

  private sideOf(v: Vehicle | undefined, x: number, z: number, dx: number, dz: number) {
    if (!v?.position) return 0;
    const across = (z - v.position.z) * dx - (x - v.position.x) * dz;
    return clamp(across / Math.max(0.5, (v.size?.x ?? 1.8) / 2), -1, 1);
  }

  private wall(x: number, y: number, z: number, dx: number, dz: number, reach: number): Wall | null {
    if (!(dx || dz) || !this.ctx.physics?.raycast) return null;
    const hit = this.ctx.physics.raycast({ x, y: y + 0.9, z }, { x: dx, y: 0, z: dz }, clamp(reach, 2, 12), 2);
    if (!hit || Math.abs(hit.normal.y) > 0.5 || (hit.tag && /fence|wood|chain|post/.test(hit.tag.kind))) return null;
    const l = Math.hypot(hit.normal.x, hit.normal.z) || 1, nx = hit.normal.x / l, nz = hit.normal.z / l;
    return { nx, nz, d: -(hit.point.x * nx + hit.point.z * nz) };
  }

  private plain(e: Broken, half?: V3, mid?: V3) {
    const p = e.prop!, mine = this.mine(e.vehicle);
    if ((!mine && this.dist(p.x, p.z) > this.tier.ear) || this.inside()) return;
    let dx = num(e.vx, 0), dz = num(e.vz, 0);
    const l = Math.hypot(dx, dz), speed = clamp(Math.abs(num(e.speed, l)), 0, 60);
    if (l > 0.01) { dx /= l; dz /= l; } else { dx = 0; dz = 0; }
    const vx = num(e.vx, 0), vz = num(e.vz, 0);
    const K = classify({ kind: typeof p.kind === 'string' ? p.kind : undefined, material: p.material, heft: p.mass, post: p.post ?? /sign|meter|fence|^wood$|^chain$/.test(p.kind ?? '') });
    const key = `plain${this.serial + 1}`, o = this.owner(key, () => K);
    if (p.down !== undefined) o.stand = p;
    const floor = this.floor(p.x, num(p.y, this.eye.y) + 0.2, p.z);
    const centred = mid && Math.hypot(mid.x - p.x, mid.z - p.z) < 4;
    const b = this.burst(o, centred ? mid.x : p.x, centred ? mid.z : p.z, floor, half?.x ?? 0.3, half?.y ?? (K.fixed ? 1 : 0.5), half?.z ?? 0.3, num(p.yaw, 0), dx, dz, speed, strengthOf(exchanged(K.heft * 0.7, 1400, speed), speed), e.vehicle, 'snap');
    b.severed = K.fixed; b.broke = K.fixed || (K.material === 'wood' && b.k > 0.6);
    this.sweeps = true;
    this.answer(o, b, { foot: { x: p.x, y: floor, z: p.z }, at: { x: b.x, y: floor + Math.min(0.9, b.hy), z: b.z }, mine, gush: K.water !== 'none', body: validBody(p.body), side: this.sideOf(e.vehicle, p.x, p.z, dx, dz), again: false, drift: [vx, vz], dummy: !p.body });
  }

  private inside() { const S = this.ctx.services; return !!(S.interiors?.inside || S.env?.indoors); }

  private burst(o: Owner, x: number, z: number, floor: number, hw: number, hy: number, hd: number, yaw: number, dx: number, dz: number, speed: number, k: number, v: Vehicle | undefined, outcome: Outcome): Burst {
    const side = this.sideOf(v, x, z, dx, dz);
    return {
      kind: o.K, x, z, floor, hw: clamp(hw, 0.08, 2), hy: clamp(hy, 0.12, 3), hd: clamp(hd, 0.06, 2), yaw, dx, dz, speed, k, share: this.share(),
      flank: v?.size ? Math.min(1.3, v.size.x / 2) : 0.3, side: Math.abs(side) > 0.1 ? Math.sign(side) : this.rnd() < 0.5 ? -1 : 1,
      outcome, broke: false, severed: false, apart: false, ground: this.ground(x, z, floor), owner: o.id,
    };
  }

  private hit(h: Hit | undefined, brk: Break | undefined, apart: boolean) {
    const e = (h ?? brk)!, p = e.prop, pose = e.pose ?? p.pose ?? p.home, home = p.home ?? pose;
    if (!ok(pose) || !ok(home)) return;
    if (p.down === false) return;
    const mine = this.mine(e.vehicle);
    if (!mine && !apart && this.dist(pose.x, pose.z) > this.tier.ear) return;
    const known = this.owners.get(p.key);
    if (known && !h?.again && h) this.forget(known);
    const o = this.owner(p.key, () => kindOf(e)), K = o.K;
    o.prop = p;
    const size = e.size ?? p.size ?? { x: 0.6, y: 1, z: 0.6 };
    let dx = num(e.dir?.x, 0), dz = num(e.dir?.z, 0);
    const l = Math.hypot(dx, dz);
    if (l > 0.01) { dx /= l; dz /= l; } else dx = dz = 0;
    const sp = Math.hypot(num(e.velocity?.x, 0), num(e.velocity?.z, 0)), speed = clamp(Math.abs(num(h?.speed, sp)), 0, 60);
    const outcome = h?.band === 'topple' ? 'tip' : e.outcome && OUTCOMES.has(e.outcome) ? e.outcome : 'tip';
    const body = validBody(p.body);
    const com = body?.worldCom?.(this.v), c: V3 = ok(com) ? com : turn(pose, 0, size.y / 2, 0, this.v);
    const again = !!h?.again;
    const floor = again ? this.floor(c.x, c.y, c.z) : this.floor(home.x, home.y + 0.2, home.z);
    const b = this.burst(o, c.x, c.z, floor, size.x / 2, size.y / 2, size.z / 2, yawOf(pose), dx, dz, speed, h ? hitStrength(K, h, speed) : strengthOf(num(e.energy, 1000) * 0.3, speed), e.vehicle, outcome);
    b.broke = !!brk?.fractured; b.severed = !!brk?.severed; b.apart = apart;
    this.answer(o, b, { foot: { x: home.x, y: this.floor(home.x, home.y + 0.2, home.z), z: home.z }, at: ok(e.at) ? e.at : { x: b.x, y: floor + 0.6, z: b.z }, mine, gush: !!brk?.gush, body, side: this.sideOf(e.vehicle, b.x, b.z, dx, dz), again, drift: [dx * speed, dz * speed], dummy: false, prop: p });
  }

  private answer(o: Owner, b: Burst, a: { foot: V3; at: V3; mine: boolean; gush: boolean; body: Body | null; side: number; again: boolean; drift: [number, number]; dummy: boolean; prop?: Prop }) {
    const K = o.K, A = this.air, D = this.debris;
    const seen = this.dist(b.x, b.z) < this.tier.far * 1.1 || a.mine;
    this.tally(a.again ? 'again' : 'hit');
    const quiet = a.again && !b.broke && !b.severed;
    let n = 0;
    const glazed = o.glass && !quiet && D.glazes(b);
    if (glazed) o.glass = false;
    const wet = a.gush && !o.jet;

    if (a.mine && (!a.again || b.k > 0.4)) this.feel.hit(K, quiet ? b.k * 0.7 : b.k, b.outcome, a.side);
    this.voices.blow({ kind: K, k: quiet ? b.k * 0.75 : b.k, outcome: quiet ? 'shove' : b.outcome, broke: b.broke, severed: b.severed, glazed, mine: a.mine }, { x: a.at.x, y: a.at.y, z: a.at.z });

    if (seen) {
      if (b.share > 0.5) this.pieces.behind(this.wall(b.x, b.floor, b.z, b.dx, b.dz, b.speed * 0.6));
      if (b.apart && a.prop) {
        const parts = this.splitter!.split(this.pieces, a.prop, b);
        if (parts) { n += parts; this.tally('apart'); this.debris.spawned.parts = (this.debris.spawned.parts ?? 0) + parts; }
        else n += D.whole(b);
      }
      const spills = K.spill === 'litter' || K.spill === 'paper';
      if (!quiet && !(spills && o.spawned && !b.apart)) {
        n += D.burst(b.apart ? { ...b, share: b.share * 0.5 } : b.outcome === 'fling' && K.spill === 'litter' ? { ...b, share: b.share * 0.8 } : b);
        if (n) o.spawned = true;
      }
      if (n) A.port?.tally('debris', n);
      this.cloud(b, a.at, quiet);
      if (K.fixed && b.severed && !a.dummy && (POSTS.has(K.family) || K.family === 'hydrant') && (K.material === 'metal' || K.material === 'wood')) {
        const wide = K.family === 'hydrant' ? 0.13 : K.family === 'lamp' ? 0.09 : 0.045;
        D.stub({ ...b, x: a.foot.x, z: a.foot.z, floor: a.foot.y }, K, wide, 25);
      }
      if (K.live && K.fixed && b.outcome !== 'shove' && !quiet) {
        A.arc(a.foot.x, a.foot.y + 0.2, a.foot.z, a.foot.y, 1);
        if (this.arcs.length < 3) this.arcs.push({ o: o.id, x: a.foot.x, y: a.foot.y, z: a.foot.z, t: 0.25, left: 2 + ((this.rnd() * 2) | 0) });
      }
    }
    if (wet) {
      o.jet = true;
      const big = K.water !== 'spurt', j = this.water.start(o.id, a.foot.x, a.foot.y, a.foot.z, big, b.dx, b.dz), r = this.voices.water(big, a.foot);
      if (r) { this.flows.get(j)?.stop(); this.flows.set(j, r); }
      this.tally('gush');
    }
    if (a.mine && !a.again && b.outcome !== 'shove') this.feel.react(K, b.k, b.x, b.z, wet);
    if (!b.apart) this.track(o, b, a, quiet);
  }

  private cloud(b: Burst, at: V3, quiet: boolean) {
    const A = this.air, K = b.kind, go = Math.min(b.speed, 24) * 0.5, vx = b.dx * go, vz = b.dz * go;
    const k = (b.k * (b.outcome === 'shove' ? 0.5 : 1) + (b.apart ? 0.2 : 0)) * (0.5 + b.share * 0.5) * (quiet ? 0.5 : 1);
    const haze = K.spill === 'soil' ? SOIL : (K.material === 'stone' && K.tint) || DUSTY[K.material] || HAZE;
    const grit = K.spill === 'soil' || K.material === 'stone' ? 1 : K.material === 'wood' && (b.broke || b.severed) ? 0.7 : K.fixed ? 0.3 : 0.1;
    const wide = clamp(Math.max(b.hw, b.hd, b.flank * 0.8), 0.25, 1.2);
    if (k > 0.08 || (K.fixed && !quiet)) A.stir(b.ground, b.x + b.dx * 0.3, b.floor, b.z + b.dz * 0.3, vx, vz, Math.max(0.15, k), wide, grit, haze);
    if (!quiet && (b.apart || ((b.broke || b.severed) && grit > 0.5 && K.material !== 'metal'))) A.cloud(b.x, b.floor + Math.min(1, b.hy), b.z, b.floor, vx, vz, 0.4 + b.k * 0.6, haze, wide * 0.6);
    if (K.material === 'metal' && !quiet && b.k > 0.2 && (K.fixed || (b.k > 0.6 && K.mass > 50))) for (const s of [-1, 1]) {
      const svx = vx * 1.1 - b.dz * s * 2.2, svz = vz * 1.1 + b.dx * s * 2.2;
      A.sparks(at.x + b.dx * 0.3 - b.dz * s * 0.5, Math.max(b.floor + 0.4, Math.min(at.y, b.floor + 0.8)), at.z + b.dz * 0.3 + b.dx * s * 0.5, b.floor, b.dx * 0.6 - b.dz * s * 0.6, 0.8, b.dz * 0.6 + b.dx * s * 0.6, svx, svz, (5 + b.k * 16) * b.share * (s === b.side ? 1.2 : 0.8), 0.8 + b.k * 0.5);
    }
  }

  private track(o: Owner, b: Burst, a: { body: Body | null; drift: [number, number]; dummy: boolean }, quiet: boolean) {
    if (!a.body && !a.dummy) return;
    let t = o.track;
    if (t) { t.age = 0; t.still = 0; t.more = 0; t.b = b; if (!quiet) { t.landed = b.outcome === 'shove'; } return; }
    if (this.tracks.length >= this.tier.tracked) {
      if (b.share < 0.6) return;
      this.drop(0);
    }
    const falls = b.outcome !== 'shove' && !quiet;
    const due = b.kind.fixed && !o.prop ? clamp(2.4 / Math.max(3, b.speed), 0.15, 0.5) : 0.2 + (2 * clamp(b.speed * 0.14, 0.8, 3)) / 9.81;
    const go = a.body ? 0 : (b.kind.fixed ? 0.3 : 0.6) * due;
    const com = a.body?.worldCom?.(this.w);
    t = {
      o, K: o.K, body: a.body, b, age: 0, still: 0, landed: !falls, landAt: -9, due,
      at: { x: (com?.x ?? b.x) + a.drift[0] * go, y: com?.y ?? b.floor + 0.3, z: (com?.z ?? b.z) + a.drift[1] * go },
      vy: a.body?.linvel?.(this.v)?.y ?? 0, spin: 0, floor: b.floor, probe: 0.3, rub: null, rolling: false, idle: 0, trail: 0, more: 0, shed: b.outcome === 'fling' && o.K.family === 'bin' && o.spawned ? 0.08 : 0,
    };
    o.track = t; this.tracks.push(t);
  }

  private drop(i: number) {
    const t = this.tracks[i];
    t.rub?.stop(); t.o.track = undefined;
    this.tracks.splice(i, 1);
  }

  private impact(e: Impact) {
    const o = this.owners.get(e.prop.key), t = o?.track;
    if (!o || !t || !ok(e.at)) return;
    const sp = num(e.speed, 2), k = clamp(0.15 + strengthOf(num(e.energy, 100) * 3, sp * 2.2));
    if (e.surface === 'wall') {
      if (this.ctx.time - t.landAt < 0.15) return;
      t.landAt = this.ctx.time;
      this.voices.land(o.K, k * 0.8, HARD, { x: e.at.x, y: e.at.y, z: e.at.z }, false);
      return;
    }
    this.land(t, e.at.x, e.at.z, e.slide && t.landed ? k * 0.5 : k);
  }

  private toppled(e: Topple) {
    const t = this.owners.get(e.prop.key)?.track;
    if (!t || t.landed || !ok(e.at)) return;
    if (e.prop.held && num(e.lean, 1.5) < 1.1) { t.landed = true; return; }
    this.land(t, e.at.x, e.at.z, Math.max(0.2, t.b.k * 0.7), true);
  }

  private land(t: Track, x: number, z: number, k: number, sure = false) {
    const now = this.ctx.time;
    if (!sure && (t.age < 0.12 || now - t.landAt < 0.25 || (t.landed && (k < 0.45 || t.more >= 2)))) return;
    const first = !t.landed, o = t.o, K = t.K;
    if (!first) t.more++;
    t.landed = true; t.landAt = now;
    this.tally('land');
    const floor = (t.floor = this.floor(x, Math.max(t.at.y, t.floor) + 0.3, z)), g = (t.b.ground = this.ground(x, z, floor));
    const head = this.head(t, x, floor, z);
    const down = K.family !== 'lamp' || head[1] - floor < 0.8;
    const glazed = o.glass && down && (K.family === 'lamp' || (first && t.b.k > 0.4 && (sure || k > 0.25)));
    if (glazed) o.glass = false;
    this.voices.land(K, first || glazed ? k : k * 0.6, g, { x, y: floor + 0.3, z }, glazed);
    if (this.dist(x, z) > this.tier.far) return;
    const b: Burst = { ...t.b, x, z, floor, k, speed: Math.min(t.b.speed, 6) * 0.4, flank: 0, hy: 0.2, apart: false };
    const n = g.kind === 'water' ? 0 : this.debris.land(b, head, first, glazed);
    if (n) this.air.port?.tally('debris', n);
    if (first || glazed || k > 0.5) this.air.stir(g, x, floor, z, 0, 0, k * (first ? 1 : 0.6) * (0.5 + b.share * 0.5) * lerp(0.6, 1.1, weightOf(K.mass)), clamp(Math.max(t.b.hw, t.b.hy), 0.3, 1), K.material === 'stone' ? 0.8 : 0.2);
    if (K.material === 'metal' && g.kind === 'hard' && k > 0.35 && this.air.wet < 0.4) this.air.sparks(head[0], floor + 0.1, head[2], floor, 0, 0.8, 0, 0, 0, (3 + k * 8) * b.share, 0.6);
    if (glazed && K.live) this.air.sparks(head[0], floor + 0.2, head[2], floor, 0, 1, 0, 0, 0, 14, 0.7);
  }

  private head(t: Track, x: number, floor: number, z: number): [number, number, number] {
    let ux = t.b.dx, uz = t.b.dz;
    const reach = t.b.hy * 0.85;
    const b = validBody(t.body);
    if (b) {
      const q = b.rotation(this.q);
      ux = 2 * (q.x * q.y - q.w * q.z); uz = 2 * (q.y * q.z + q.w * q.x);
      const c = b.worldCom(this.v), uy = 1 - 2 * (q.x * q.x + q.z * q.z);
      return [c.x + ux * reach, uy > 0.3 ? Math.max(floor + 0.25, c.y + uy * reach) : floor + 0.25, c.z + uz * reach];
    } else if (!t.K.fixed) ux = uz = 0;
    return [x + ux * reach, floor + 0.25, z + uz * reach];
  }

  private follow(t: Track, dt: number) {
    t.age += dt;
    const b = validBody(t.body);
    if (!b) {
      if (t.o.stand?.down === false) return false;
      if (!t.landed && t.age < t.due) return true;
      if (!t.landed) this.land(t, t.at.x, t.at.z, Math.max(0.25, t.b.k * 0.8), true);
      return false;
    }
    const managed = !!t.o.prop;
    b.worldCom(t.at);
    const v = b.linvel(this.v), w = b.angvel(this.w), q = b.rotation(this.q);
    const run = Math.hypot(v.x, v.z), vy = v.y, spin = Math.hypot(w.x, w.z), up = 1 - 2 * (q.x * q.x + q.z * q.z);
    if ((t.probe -= dt) <= 0) { t.probe = 0.25; t.floor = this.floor(t.at.x, t.at.y, t.at.z); if (t.age > 0.2 && run > 1.5) t.b.ground = this.ground(t.at.x, t.at.z, t.floor); }
    const caught = t.vy < -1 && vy - t.vy > Math.max(0.8, -t.vy * 0.5);
    if (!t.landed) {
      if (!managed) {
        const post = t.K.fixed;
        const down = post ? t.age > 0.1 && (up < 0.25 || (t.age > 0.15 && spin < 1) || t.age > 1.1) : t.age > 1 || (t.age > 0.25 && (up < 0.2 || spin < 0.5 || caught));
        if (down) this.land(t, t.at.x, t.at.z, Math.max(t.b.k * 0.7, ramp(1, 6, -t.vy)), true);
} else if ((t.age > 1.2 && !t.o.prop?.held && Math.abs(vy) < 0.5) || t.o.prop?.asleep) {
        if (t.o.prop?.held && up > 0.45) t.landed = true;
        else this.land(t, t.at.x, t.at.z, 0.25 + t.b.k * 0.4, true);
      }
    ;
      } else if (!managed && caught && t.vy < -2.2) this.land(t, t.at.x, t.at.z, ramp(1.5, 8, -t.vy));
    t.vy = vy; t.spin = spin;
    if (t.shed > 0 && !t.landed && t.age > t.shed && run > 4 && this.dist(t.at.x, t.at.z) < this.tier.far) {
      t.shed = t.age > 0.4 ? 0 : t.age + 0.15;
      const n = this.debris.shed(t.b, t.at, v);
      if (n) this.air.port?.tally('debris', n);
    }
    if (t.landed && t.o.glass && t.K.family === 'lamp' && this.ctx.time - t.landAt > 0.2 && this.head(t, t.at.x, t.floor, t.at.z)[1] - t.floor < 0.8) this.land(t, t.at.x, t.at.z, Math.max(0.5, t.b.k * 0.8), true);

    const low = t.at.y - t.floor < Math.max(t.b.hw, t.b.hd, t.landed && up < 0.5 ? 0 : t.b.hy) + 0.35;
    const rubbing = !t.o.prop?.held && run > 1.4 && low && Math.abs(vy) < 1.2 && t.age > 0.12 && (t.landed || t.age > 0.5) && this.dist(t.at.x, t.at.z) < 45;
    if (rubbing) {
      t.idle = 0;
      const girth = Math.max(t.b.hw, t.b.hd);
      const roll = t.K.rolls ? (up > 0.7 ? t.o.prop?.profile?.anchor === 'wheeled' : spin > 2) : girth < 0.5 && t.b.hy > 0.25 && spin * Math.min(t.b.hw, t.b.hd) > run * 0.5;
      if (!t.rub) { t.rub = this.voices.rub(t.K, roll, t.b.ground, t.at); t.rolling = roll; if (t.rub) this.tally(roll ? 'roll' : 'scrape'); }
      const level = ramp(1.2, 12, run);
      t.rub?.set(level, t.at);
      if ((t.trail -= dt) <= 0 && this.dist(t.at.x, t.at.z) < this.tier.far) {
        t.trail = 0.12;
        const g = t.b.ground;
        if (t.K.material === 'metal' && g.kind === 'hard' && run > 4 && !t.rolling && this.air.wet < 0.4) this.air.sparks(t.at.x, t.floor + 0.05, t.at.z, t.floor, v.x / run, 0.3, v.z / run, v.x * 0.5, v.z * 0.5, 1.5 + level * 3, 0.5);
        else if (g.dust > 0 && t.K.mass > 8 && this.air.port && this.air.wet < 0.4 && this.rnd() < this.air.density) { this.air.put('dust', t.at.x, t.floor + 0.15, t.at.z, v.x * 0.2, 0.5, v.z * 0.2, 0.35, 1.1, 1.3, g.color, 0.1 + g.dust * 0.12, t.floor); this.air.go(); this.air.port.tally('dust', 1); }
      }
    } else if (t.rub) {
      t.rub.set(0.05, t.at);
      if ((t.idle += dt) > 0.4) { t.rub.stop(); t.rub = null; }
    }

    t.still = run + Math.abs(vy) + spin * 0.2 < 0.5 ? t.still + dt : 0;
    return t.age < 10 && !(t.age > 0.4 && ((t.still > 0.5 && t.landed) || (t.o.prop?.asleep ?? false) || (!managed && b.isSleeping?.())));
  }

  private pour(dt: number) {
    this.water.update(dt, this.eye.x, this.eye.z, Math.max(90, this.tier.far * 1.4));
    for (const [j, r] of this.flows) {
      if (!this.water.jets.includes(j)) { r.stop(); this.flows.delete(j); } else r.set(j.flow, j);
    }
  }

  private crackle(dt: number) {
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const a = this.arcs[i];
      if ((a.t -= dt) > 0) continue;
      this.air.arc(a.x, a.y + 0.2, a.z, a.y, 0.35 + a.left * 0.15);
      if (a.left === 2) this.voices.one('prop_arc', 0.6, 1.1, { x: a.x, y: a.y, z: a.z });
      a.t = 0.15 + this.rnd() * 0.6;
      if (--a.left <= 0) this.arcs.splice(i, 1);
    }
  }

  clear() {
    for (let i = this.tracks.length - 1; i >= 0; i--) this.drop(i);
    for (const r of this.flows.values()) r.stop();
    this.flows.clear(); this.water.clear(); this.pieces.clear(); this.feel.clear(); this.owners.clear();
    this.arcs.length = 0; this.queue.length = 0; this.open.clear();
  }

  stats(fragments = 0, calls = 0): PropFxStats {
    return {
      pieces: this.pieces.count, moving: this.pieces.moving, budget: this.pieces.budget, fragments, jets: this.water.jets.length, tracked: this.tracks.length, loops: this.voices.loops,
      drawCalls: (this.drawn ? 1 : 0) + calls, spawned: { ...this.debris.spawned }, counts: { ...this.counts, felt: this.feel.count, remarks: this.feel.remarks, sounds: this.voices.played },
      heard: [...this.voices.heard], ms: this.ms, peakMs: this.peakMs,
    };
  }
}

const HARD = plainGround();
