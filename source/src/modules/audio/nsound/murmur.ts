import { inPolygon } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Ped } from '../../pedestrians/api.ts';
import { clamp, lerp, smoothstep, type Rng } from '../dsp.ts';
import { SOUNDS } from '../library.ts';
import type { Loop, Mixer } from '../mixer.ts';
import type { IndoorProfile, Surroundings } from '../model.ts';
import { voiceOf, type Gender } from '../../characters/api.ts';
import { knownGender, knownVoice, personGender, seedOf } from '../../player/voice/gender.ts';
import { groupLevel, readCrowd, type CrowdState, type Person } from '../space/crowd.ts';
import { groupGender, speakerOf } from '../voice/speakers.ts';

const REACH = 24;
const FULL = 5;
const EMPTY_BED = 0.45;
const SPREAD = 0.6;

type Dwelling = Ped & { anim?: string; npc?: { indoor: boolean; hidden?: boolean; anim?: string } | null };
interface Voice { loop: Loop; level: number; target: number; name: string; at: V3; gender?: Gender }

export const isLobby = (p: IndoorProfile | null | undefined): p is IndoorProfile => !!p && p.bed === 'amb_hallway' && p.crowd >= 0.3;

function isCommons(p: IndoorProfile | null, S: Ctx['services']) {
  const I = S.interiors, ins = I?.inside;
  return p?.bed === 'amb_classroom' && /student_cent|union/.test(ins?.interior?.kind ?? '') && !!ins?.room && (I.room?.(ins.room.id)?.kind || ins.room.kind) === 'lounge';
}

export function asPerson(p: Dwelling, gender: Gender | null = knownGender(p)): Person {
  const a = p.anim ?? p.npc?.anim ?? 'idle', v = p.velocity;
  const moving = /walk|run/.test(a) || (!!v && Math.hypot(v.x, v.z) > 0.4);
  const state = /down|cower|hit/.test(a) || p.state === 'down' ? 'down' : moving ? 'walk' : /talk|laugh|cheer/.test(a) ? 'chat' : /phone/.test(a) ? 'phone' : /sit/.test(a) ? 'sit' : 'idle';
  return { id: p.id, position: p.position, state, velocity: v, ...(gender && { gender, voice: knownVoice(p, gender) ?? voiceOf(gender, seedOf(p) ?? p.id) }) };
}

export const fullnessOf = (heard: number) => clamp((heard - 0.25) / FULL);

export class Murmur {
  full: number | null = null;
  private ctx: Ctx;
  private m: Mixer;
  private rng: Rng;
  private most: number;
  private crowd: CrowdState | null = null;
  private voices = new Map<number, Voice>();
  private open: Person[] = [];
  private scanT = 0;
  private talkT = 3;
  private where: IndoorProfile | null = null;

  constructor(ctx: Ctx, m: Mixer, rng: Rng, most = 3) { this.ctx = ctx; this.m = m; this.rng = rng; this.most = most; }

  update(dt: number, s: Surroundings) {
    const S = this.ctx.services, p = s.indoor;
    const on = (isLobby(p) || isCommons(p, S)) && !!S.interiors?.inside && !!S.pedestrians?.near && !S.homes?.current;
    if (!on) {
      this.full = null; this.crowd = null; this.open = []; this.where = null;
      for (const v of this.voices.values()) v.target = 0;
    } else if ((this.scanT -= dt) <= 0 || p !== this.where) {
      this.scanT = 0.5; this.where = p;
      this.scan();
    }
    const k = 1 - Math.exp(-dt * 1.8);
    for (const [slot, v] of this.voices) {
      if (!this.m.takes || !v.loop.waiting || !v.target) v.level += (v.target - v.level) * k;
      v.loop.setVolume(v.level);
      if (!v.target && v.level < 0.02) { v.loop.stop(0.4); this.voices.delete(slot); }
    }
    if (on && (this.talkT -= dt) <= 0) {
      this.talkT = 3 + this.rng() * 5;
      this.talk();
    }
  }

  shape(beds: Map<string, { target: number }>, s: Surroundings) {
    if (this.full === null || !s.indoor || s.indoor !== this.where) return;
    const bed = beds.get(`in:${s.indoor.bed}`), crowd = beds.get('in:amb_crowd');
    if (bed) bed.target = Math.min(bed.target, lerp(EMPTY_BED, 1, this.full));
    if (crowd && isLobby(s.indoor)) crowd.target = Math.min(crowd.target, s.indoor.crowd * SPREAD * this.full);
  }

  private walled(from: V3, to: V3) {
    const I = this.ctx.services.interiors, ring = I.inside?.room?.polygon;
    if (ring?.[0]?.length && inPolygon(ring, to.x, to.z)) return false;
    const a = { x: from.x, y: from.y, z: from.z }, b = { x: to.x, y: to.y + 1.5, z: to.z };
    if (I.clearance) return I.clearance.crossesWall(a, b);
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz);
    return d > 1 && !!this.ctx.physics?.raycast(a, { x: dx / d, y: dy / d, z: dz / d }, d - 0.5, GROUP.static);
  }

  private scan() {
    const S = this.ctx.services, l = this.m.listener, feet = S.player?.position.y ?? l.y - 1.6;
    const here = (S.pedestrians.near(l.x, l.z, REACH) as Dwelling[])
      .filter((p) => p.npc?.indoor && !p.npc.hidden && Math.abs(p.position.y - feet) < 2.5)
      .map((q) => asPerson(q, personGender(q, S.characters))).filter((p) => p.state !== 'down');
    const far = (p: { x: number; z: number }) => Math.hypot(p.x - l.x, p.z - l.z);
    const scale = this.ctx.config?.quality === 'low' ? 2 : 1;
    this.crowd = readCrowd(here, l, this.most, this.crowd?.groups, scale);

    const shut = new Set<number>();
    for (const v of this.voices.values()) v.target = 0;
    const hidden: V3[] = [];
    for (const g of this.crowd.groups) {
      const d = far(g);
      if (d > REACH) continue;
      const blocked = this.walled(l, { x: g.x, y: g.y - 1.5, z: g.z }) && g.talkers.slice(0, 3).every((t) => this.walled(l, t.position));
      if (blocked) { shut.add(g.slot); hidden.push(g); }
      const level = groupLevel(g) * 0.5 * (blocked ? 0.3 : 1) * (1 - smoothstep(REACH * 0.6, REACH, d));
      let v = this.voices.get(g.slot);
      const gender = groupGender(S, g.members ?? g.talkers) ?? undefined;
      if (v && v.gender !== gender) { v.loop.stop(0.3); this.voices.delete(g.slot); v = undefined; }
      if (!v) {
        const name = g.weight > 3.5 ? 'amb_crowd_group' : 'amb_group', def = SOUNDS.get(name);
        if (!def) continue;
        v = { name, gender, level: 0, target: 0, at: { x: g.x, y: g.y, z: g.z }, loop: this.m.loop(def, { at: { x: g.x, y: g.y, z: g.z }, volume: 0, range: 5, cutoff: 20000, outside: false, bus: 'ambience', carry: 1, cheap: true, gender }) };
        this.voices.set(g.slot, v);
      }
      v.target = level; v.at = { x: g.x, y: g.y, z: g.z };
      v.loop.setPosition(v.at); v.loop.setCutoff(blocked ? 1200 : 20000);
    }

    let heard = 0;
    this.open = [];
    const ring = S.interiors.inside?.room?.polygon;
    for (const p of here) {
      const q = p.position, d = far(q);
      const same = !!ring?.[0]?.length && inPolygon(ring, q.x, q.z);
      const behind = !same && (hidden.some((g) => Math.hypot(g.x - q.x, g.z - q.z) < 7) || (!!ring && !this.crowd.groups.some((g) => !shut.has(g.slot) && Math.hypot(g.x - q.x, g.z - q.z) < 7)));
      const w = (p.state === 'chat' ? 1.5 : p.state === 'walk' ? 0.6 : 1) * (1 - smoothstep(8, REACH, d)) * (behind ? 0.3 : 1);
      heard += w;
      if (!behind && d < 16 && p.state !== 'walk') this.open.push(p);
    }
    this.full = fullnessOf(heard * scale);
  }

  private talk() {
    if (this.open.length < 2) return;
    const talkers = this.open.filter((p) => p.state === 'chat' || p.state === 'phone');
    const pool = talkers.length ? talkers : this.open;
    if (!talkers.length && this.rng() > (this.full ?? 0)) return;
    const p = pool[Math.floor(this.rng() * pool.length)], def = SOUNDS.get(this.m.takes?.tuning('life_talk') ? 'life_talk' : 'chatter');
    if (!def) return;
    const o = { at: { x: p.position.x, y: p.position.y + 1.5, z: p.position.z }, volume: 0.6, range: 5, outside: false, bus: 'ambience' as const, carry: 1,
      ...speakerOf(this.ctx.services, p, p.position, p.id) };
    const t = this.ctx.time;
    this.m.load(def, () => { if (this.full !== null && this.ctx.time - t < 2) this.m.play(def, o); }, false, o.voice);
  }
}
