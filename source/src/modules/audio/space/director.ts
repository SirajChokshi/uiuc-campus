import type { Building } from '../../../core/data.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import { clamp, smoothstep, type Rng } from '../dsp.ts';
import type { Ear } from '../action/model.ts';
import { isOpenAir } from '../engines.ts';
import { Murmur } from '../nsound/murmur.ts';
import { CarRain } from '../nbridge1/carrain.ts';
import { insideOf, openSeal } from '../nroad/mount.ts';
import { SOUNDS, type SoundDef } from '../library.ts';
import type { CoverDrive } from '../nroad/cover.ts';
import type { Loop, Mixer } from '../mixer.ts';
import { rainOf, type Surroundings } from '../model.ts';
import { turned } from '../nsound/opening.ts';
import { CROWD_REACH, groupLevel, readCrowd, type CrowdState, type Person } from './crowd.ts';
import { chooseDetail, type Cue } from './detail.ts';
import { DUCK_BUSES } from './duck.ts';
import { Roadside } from '../nsound/roadside.ts';
import type { Gender } from '../../characters/api.ts';
import { personGender } from '../../player/voice/gender.ts';
import { registerOf } from '../voice/register.ts';
import { groupGender, roomGender } from '../voice/speakers.ts';
import { Acoustics, openAir, type Probe } from './geometry.ts';
import { blankScene, districtMix, placedMix, reverbOf, sealOf, type Placed, type Reverb, type Scene } from './scene.ts';
import { Zones, dominant, type Source } from './zones.ts';

const BUDGET: Record<Quality, { groups: number; rays: number; placed: number; blocks: number; beds: number; every: number; probe: boolean; scale: number }> = {
  low: { groups: 2, rays: 8, placed: 4, blocks: 2, beds: 5, every: 0.5, probe: false, scale: 1.2 },
  medium: { groups: 2, rays: 8, placed: 6, blocks: 3, beds: 7, every: 0.4, probe: true, scale: 1.05 },
  high: { groups: 3, rays: 12, placed: 8, blocks: 4, beds: 9, every: 0.3, probe: true, scale: 1 },
  ultra: { groups: 4, rays: 16, placed: 10, blocks: 6, beds: 10, every: 0.25, probe: true, scale: 0.95 },
};

interface Emitter { loop: Loop; at: V3; to: V3; level: number; target: number; idle: number; gender?: Gender }

export class Emitters {
  readonly live = new Map<string, Emitter>();
  private m: Mixer;
  constructor(m: Mixer) { this.m = m; }

  set(list: Placed[], instant = false) {
    for (const e of this.live.values()) e.target = 0;
    for (const p of list) {
      const key = `${p.key}|${p.name}`;
      let e = this.live.get(key);
      if (e && e.gender !== p.gender) { e.loop.stop(0.3); this.live.delete(key); e = undefined; }
      if (!e) {
        const def = SOUNDS.get(p.name);
        if (!def) continue;
        const carry = /^(bar|patio|food|vent|window)/.test(p.key) || p.key === 'venue' || p.key === 'drumline' ? 1 : p.key.startsWith('group') ? 0.3 : 0.4;
        const level = instant ? p.level : 0;
        e = { at: { ...p.at }, to: { ...p.at }, level, target: 0, idle: 0, gender: p.gender, loop: this.m.loop(def, { at: p.at, volume: level, range: p.range ?? def.range, cutoff: p.cutoff ?? 20000, outside: true, bus: 'ambience', carry, cheap: true, ...(p.gender && { gender: p.gender }) }) };
        this.live.set(key, e);
      }
      e.target = p.level; e.to = { ...p.at };
      if (p.cutoff) e.loop.setCutoff(p.cutoff);
      if (instant) e.level = p.level;
    }
    if (instant) for (const e of this.live.values()) if (e.target) e.loop.setVolume(e.level);
  }

  update(dt: number) {
    const k = 1 - Math.exp(-dt * 1.8), g = 1 - Math.exp(-dt * 2.5);
    for (const [key, e] of this.live) {
      if (!this.m.takes || !e.loop.waiting || !e.target) e.level += (e.target - e.level) * k;
      if (Math.hypot(e.to.x - e.at.x, e.to.z - e.at.z) > 60) e.at = { ...e.to };
      else { e.at.x += (e.to.x - e.at.x) * g; e.at.y += (e.to.y - e.at.y) * g; e.at.z += (e.to.z - e.at.z) * g; }
      if (e.level > 0.005 || e.target > 0) { e.loop.setPosition(e.at); e.loop.setVolume(e.level); }
      e.idle = e.target === 0 && e.level < 0.02 ? e.idle + dt : 0;
      if (e.idle > 1.5) { e.loop.stop(0.4); this.live.delete(key); }
    }
  }
}

export function crowdPlaced(c: CrowdState | null, real = false, of?: (l: readonly Person[]) => Gender | null): Placed[] {
  if (!c) return [];
  return c.groups.map((g) => {
    const gender = of?.(g.members ?? g.talkers);
    return { key: `group${g.slot}`, name: g.weight > 3.5 ? 'amb_crowd_group' : 'amb_group', at: { x: g.x, y: g.y, z: g.z }, level: groupLevel(g) * (1 - c.alarm), range: real ? 8 : 6, ...(gender && { gender }) };
  });
}

export class Director {
  readonly scene: Scene;
  readonly emitters: Emitters;
  readonly murmur: Murmur;
  crowd: CrowdState | null = null;
  reverb: Reverb | null = null;
  cover: CoverDrive | null = null;
  cost = 0;
  private ctx: Ctx;
  private m: Mixer;
  private rng: Rng;
  private b: (typeof BUDGET)['high'];
  private zones: Zones | null = null;
  private ac: Acoustics;
  private scanT = 0;
  private cueT = 2;
  private last = new Map<string, number>();
  private cache = new Map<string, number>();
  private cacheT = 0;
  private where: unknown = undefined;
  private roadside: Roadside;
  private surveyed: V3 | null = null;
  private rail: { x: number; z: number; src: Source | null } | null = null;
  private sealKey = '';
  seated: (() => boolean) | null = null;
  ear: Ear | null = null;
  private stressed = 0;
  readonly rain: CarRain;
  private real?: (name: string) => boolean;
  private trees: V3[] = [];
  private treeAt: V3 | null = null;

  constructor(ctx: Ctx, m: Mixer, rng: Rng) {
    this.ctx = ctx; this.m = m; this.rng = rng;
    this.b = BUDGET[ctx.config.quality] ?? BUDGET.high;
    this.ac = new Acoustics(ctx.geo);
    this.emitters = new Emitters(m);
    this.murmur = new Murmur(ctx, m, rng, this.b.groups);
    this.rain = new CarRain(m, rng, ctx);
    this.scene = blankScene({ recorded: (n) => m.hasClip(n) });
    if (m.takes) this.real = (n) => !!m.takes?.tuning(n);
    m.setBlockBudget(this.b.blocks);
    this.roadside = new Roadside(ctx, m);
    m.occluder = { occlude: (p) => this.occlude(p), outside: (p) => this.outside(p) };
    const pre = ['life_talk', 'life_laugh', 'campus_robin', 'campus_song', 'life_passer', 'city_pass'];
    const later = ctx.config.quality === 'low' ? pre.slice(0, 3) : [...pre, 'life_call', 'campus_sparrows', 'campus_chickadee'];
    m.prewarm(later.map((n) => SOUNDS.get(n)!).filter(Boolean));
  }

  get roomVoice() { return roomGender(this.ctx.services); }
  private get inside(): Building | null { return this.ctx.services.interiors?.inside?.building ?? null; }

  private occlude(p: V3) {
    const l = this.m.listener;
    const k = `${Math.round(p.x / 2)},${Math.round(p.y / 3)},${Math.round(p.z / 2)}`;
    let o = this.cache.get(k);
    if (o === undefined) {
      o = this.ac.occlusion(l, { x: p.x, y: Math.max(p.y, this.ctx.geo.height(p.x, p.z) + 0.8), z: p.z });
      this.cache.set(k, o);
    }
    return o;
  }
  private outside(p: V3) {
    const b = this.inside;
    if (b) return this.ctx.geo.buildingAt(p.x, p.z) !== b;
    return !!this.scene.cabin && this.m.dist(p) > 2.5;
  }

  mix(s: Surroundings) {
    const m = this.roadside?.beds(districtMix(s, this.scene)) ?? districtMix(s, this.scene), keep = /rain|wind/;
    for (const k of Object.keys(m).filter((q) => m[q] > 0.05 && !keep.test(q)).sort((x, y) => m[y] - m[x]).slice(this.b.beds)) m[k] = 0;
    return this.rain.outside(m);
  }

  update(dt: number, s: Surroundings) {
    const t0 = performance.now();
    const { ctx, scene: sc } = this, sv = ctx.services, me = sv.player;
    if (!me) return;
    const v = me.vehicle, cabin = v && !isOpenAir(v) ? v : null;
    const where = s.indoor ? this.inside ?? 'in' : cabin ?? 'out';
    if (where !== this.where) { sc.since = this.where === undefined ? 99 : 0; this.where = where; this.scanT = 0; this.surveyed = null; this.cache.clear(); }
    sc.since += dt;
    if (cabin) {
      const cam = ctx.camera?.position, near = this.seated?.() ?? (cam ? Math.hypot(cam.x - cabin.position.x, cam.z - cabin.position.z) < Math.max(1.5, (cabin.size?.x ?? 1.8) * 0.8) : false);
      const bus = sv.transit?.riding;
      sc.cabin = { kind: cabin.kind, speed: Math.abs(cabin.speed) || 0, inside: near, doors: !!bus && bus.vehicle === cabin && !!bus.atStop };
    } else sc.cabin = null;
    this.cacheT += dt;
    if (this.cacheT > 0.5) { this.cacheT = 0; this.cache.clear(); }

    if ((this.scanT -= dt) <= 0) { this.scanT = this.b.every; this.scan(s); }

    const seal = sc.cabin ? openSeal(sealOf(s, sc), this.ear) : sealOf(s, sc), key = `${seal.amb.toFixed(2)} ${seal.sfx.toFixed(2)}`;
    if (key !== this.sealKey) { this.sealKey = key; this.m.seal(seal.amb, seal.sfx, seal.tau); }
    this.emitters.update(dt);
    this.murmur.update(dt, s);
    this.cover?.update(dt, s.indoor ? null : v);
    this.rain.update(dt, s, cabin, sc.cabin);

    if (!s.indoor && (this.cueT -= dt) <= 0) {
      this.cueT = this.real ? 1.8 + this.rng() * 3.7 : 1.2 + this.rng() * 2.8;
      const cue = this.roadside.choose(chooseDetail, s, sc, this.crowd, this.rng, { real: this.real, l: this.m.listener, last: this.last, now: ctx.time, tree: () => (this.trees.length ? this.trees[Math.floor(this.rng() * this.trees.length)] : null), gender: (p) => personGender(p, ctx.services.characters) });
      if (cue) this.cue(cue, sc.cabin ? this.roadside.gain(cue, 0.7) : 1);
    }
    this.cost += (performance.now() - t0 - this.cost) * 0.02;
  }

  private cue(c: Cue, k: number) {
    const def: SoundDef | undefined = SOUNDS.get(c.name);
    if (!def) return;
    const o = { at: c.at, volume: c.volume * k, range: c.range ?? (this.real?.(c.name) ? undefined : def.range), pitch: c.pitch, voice: c.voice, gender: c.gender, cutoff: c.cutoff, carry: c.carry, outside: true, bus: 'ambience' as const };
    const t = this.ctx.time;
    this.m.load(def, () => { if (this.ctx.time - t < 2) this.m.play(def, o); }, false, c.gender ? registerOf(c.gender) : c.voice);
  }

  private probe: Probe = (from, dir, max) => {
    const h = this.ctx.physics.raycast(from, dir, max, GROUP.static | (dir.y > 0.5 ? GROUP.ground : 0));
    return h && !/tree|prop|trunk|post/.test(h.tag?.kind ?? '') ? h.dist : Infinity;
  };

  private scan(s: Surroundings) {
    const { ctx, scene: sc, m } = this, sv = ctx.services, l = m.listener, me = sv.player;
    sc.season = 'summer';
    if (!this.zones) this.zones = Zones.of(ctx.data, ctx.geo);
    if (turned(this, s.hour)) this.surveyed = null;
    const moved = this.surveyed ? Math.hypot(l.x - this.surveyed.x, l.y - this.surveyed.y, l.z - this.surveyed.z) : Infinity;
    if (moved > 1.5) {
      this.surveyed = { ...l };
      sc.at = this.zones.at(l.x, l.z, s.hour);
      if (sc.at.window) sc.at.window.name ??= ctx.geo.buildings?.get(sc.at.window.id)?.name;
      if (sc.at.pitch) sc.at.pitch.name ??= ctx.data?.areas?.find((q) => q.id === sc.at.pitch!.id)?.name;
      const w = sv.world;
      if (!s.indoor) sc.room = this.ac.survey(l, this.b.rays, 55, w && ((x, z, y) => w.groundY(x, z, y)), this.b.probe && ctx.physics ? this.probe : undefined);
      else sc.room = openAir();
      const rd = sc.at.road;
      sc.exposure = rd && !s.indoor ? clamp(1 - 0.45 * this.ac.occlusion(l, { x: rd.at.x, y: rd.at.y + 2, z: rd.at.z }) - 0.2 * sc.room.closed * (1 - sc.room.canyon), 0.4, 1) : s.indoor ? 0.8 : 1;
      if (!this.rail || Math.hypot(l.x - this.rail.x, l.z - this.rail.z) > 150) this.rail = { x: l.x, z: l.z, src: this.zones.hasRail ? this.zones.railNear(l.x, l.z) : null };
      if (!this.treeAt || Math.hypot(l.x - this.treeAt.x, l.z - this.treeAt.z) > 15) {
        this.treeAt = { ...l };
        this.trees = (sv.nature?.treesNear?.(l.x, l.z, 40) ?? []).filter((t) => Math.hypot(t.x - l.x, t.z - l.z) > 8).slice(0, 30).map((t) => ({ x: t.x, y: t.y + Math.min(10, t.height * 0.7), z: t.z }));
      }
    }
    sc.at.rail = this.rail?.src ?? null;

    const peds = sv.pedestrians;
    const b = this.inside;
    const ear = this.roadside.scan(s, sc, me.vehicle, l);
    let people: Person[] = peds ? peds.near(ear.x, ear.z, CROWD_REACH) ?? [] : [];
    if (s.indoor) people = people.filter((p) => !b || ctx.geo.buildingAt(p.position.x, p.position.z) !== b);
    this.crowd = peds ? readCrowd(this.roadside.coming(people), ear, this.b.groups, this.crowd?.groups, this.b.scale) : null;
    sc.crowd = this.crowd && { level: this.crowd.level, moving: this.crowd.moving, alarm: this.crowd.alarm, rush: !!peds?.classChange };

    sc.doorway = 0;
    if (s.indoor && b) {
      let d = Infinity;
      const ins = sv.interiors.inside!;
      if (Math.abs(me.position.y - b.baseY) < 3) {
        for (const e of b.entrances ?? []) d = Math.min(d, Math.hypot(e.at[0] - l.x, e.at[1] - l.z));
        const room = ins.room && sv.interiors.room?.(ins.room.id);
        for (const q of room?.doors ?? []) if (q.kind === 'exit') d = Math.min(d, Math.hypot(q.at[0] - l.x, q.at[1] - l.z));
      }
      sc.doorway = 1 - smoothstep(1.5, 7, d);
    }

    const placed = placedMix(s, sc, l).sort((x, y) => y.level - x.level).slice(0, this.b.placed);
    const groups = crowdPlaced(this.crowd, !!this.real, (l) => groupGender(sv, l));
    if (this.real) for (const g of groups) {
      const other = g.name === 'amb_group' ? 'amb_crowd_group' : 'amb_group', w = this.crowd!.groups.find((q) => `group${q.slot}` === g.key)!.weight;
      if (w > 2.5 && w < 5 && this.emitters.live.has(`${g.key}|${other}`)) g.name = other;
    }
    this.roadside.place(this.emitters, [...placed, ...groups]);

    this.reverb = reverbOf(s, sc);
    m.reflect(this.cover?.over(this.reverb) ?? this.reverb, sc.since < 1.5 ? 0.3 : 0.5);

    const police = sv.police?.level ?? 0, obj = sv.activities?.objective;
    const want = Math.max(police > 0 ? 0.2 + 0.06 * police : 0, obj?.timeLeft !== undefined ? 0.2 : 0);
    this.stressed += (want - this.stressed) * 0.3;
    const music = sv.audio?.station && sv.audio.getBusVolume('music') > 0.05 ? 0.2 : 0;
    const fast = sc.cabin ? 0.15 * smoothstep(12, 32, sc.cabin.speed) : 0;
    m.emphasis.ambience = 1 - (1 - this.stressed) * (1 - music) * (1 - fast);
    m.emphasis.music = ctx.state.health > 0 && ctx.state.health < 25 ? 0.3 : 0;
  }

  local(s: Surroundings): Record<string, number> {
    const c = this.scene.cabin;
    if (!c || s.indoor) return { amb_cabin: 0, amb_roof_patter: 0 };
    const k = (c.inside ? 1.2 : 0.8) * (this.ear ? insideOf(this.ear) : 1);
    return { amb_cabin: (0.2 + 0.9 * smoothstep(2, 35, c.speed)) * k, amb_roof_patter: 0 };
  }

  debug() {
    const r2 = (v: number) => Math.round(v * 100) / 100, sc = this.scene;
    return {
      zone: dominant(sc.at.zones), zones: Object.fromEntries(Object.entries(sc.at.zones).filter(([, v]) => v > 0.05).map(([k, v]) => [k, r2(v)])),
      crowd: this.crowd ? { people: this.crowd.count, level: r2(this.crowd.level), groups: this.crowd.groups.length } : null,
      space: { kind: this.reverb?.kind ?? 'street', wet: r2(this.reverb?.wet ?? 0), echoes: this.reverb?.taps.length ?? 0, closed: r2(sc.room.closed), canyon: r2(sc.room.canyon), cover: r2(sc.room.cover) },
      seal: Number(this.sealKey.split(' ')[0] || 0), cabin: !!sc.cabin,
      blocked: [...this.m.voices].filter((v) => v.blocked > 0.2).map((v) => ({ name: v.name, blocked: r2(v.blocked) })),
      duck: Object.fromEntries(DUCK_BUSES.map((b) => [b, r2(this.m.ducking.gain(b))])),
      costMs: Math.round(this.cost * 1000) / 1000,
    };
  }
}
