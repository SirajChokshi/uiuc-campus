import * as THREE from 'three/webgpu';
import type { Baked, Clip } from '../../anims.ts';
import type { Anim } from '../../api.ts';
import { readHeld } from '../../held.ts';
import { retargetClip, type Humanoid } from '../../retarget.ts';
import { HIPS, Rig, hand } from '../../rig.ts';

export type IdleClip = Clip & { idle?: string; onsets?: number[]; calm?: number[]; fine?: boolean };

type Role = 'idle' | 'listen' | 'talk' | 'phone' | 'phone_call';
const PREFIX = 'npc_idle_';
const SLOTS: Record<string, string> = { idle_look: 'idle2', idle_weight_shift: 'idle3', idle_arms_crossed: 'idle4' };

function roleOf(name: string): Role {
  if (!name.startsWith(PREFIX)) return 'idle';
  const k = name.slice(PREFIX.length);
  if (k.startsWith('talk')) return 'talk';
  if (k.startsWith('listen')) return 'listen';
  if (k.startsWith('phone')) return 'phone';
  if (k.startsWith('call')) return 'phone_call';
  return 'idle';
}

function finely(h: Humanoid, a: THREE.AnimationClip, name: string, twice: boolean, rig: Rig): Clip | null {
  const c = retargetClip(h, a, name, { loop: true }, undefined, rig);
  if (!c || !twice) return c;
  const by = a.duration / 300;
  const late = new THREE.AnimationClip(a.name, a.duration, a.tracks.map((t) => t.clone().shift(-by)));
  const d = retargetClip(h, late, name, { loop: true }, undefined, rig);
  if (!d) return c;
  const o = new Rig(rig.rest.flatMap((p) => p.toArray()));
  return { ...c, pose(r, t) {
    const x = Math.min(t * 150, 150), i = Math.min(Math.floor(x), 149), u = x - i;
    c.pose(r, (u < 0.5 ? i : i + 1) / 150);
    d.pose(o, i / 150);
    r.blend(o, u < 0.5 ? u * 2 : 2 - u * 2);
  } };
}

export function readIdles(h: Humanoid, list: readonly THREE.AnimationClip[], meta: Record<string, object>, rig: Rig): Clip[] {
  const out: Clip[] = [];
  for (const a of list) {
    const m = (meta[a.name] ?? {}) as { npc_idle?: boolean; calm_s?: unknown }, slot = SLOTS[a.name];
    if (!a.name.startsWith(PREFIX) && !(slot && m.npc_idle)) continue;
    try {
      const role = roleOf(a.name), talk = role === 'talk';
      const frames = Math.round(Math.min(talk ? 66 : 46, a.duration * (talk ? 9 : 4)));
      const c = finely(h, a, slot ?? a.name, a.duration * (talk ? 20 : 15) > 150, rig);
      if (!c) continue;
      const held = readHeld(m as Parameters<typeof readHeld>[0]);
      const clip: IdleClip = { ...c, fine: true, frames, fade: talk ? 0.5 : 0.7, held: held ?? (role === 'phone' || role === 'phone_call' ? { item: 'phone', side: 1 } : undefined) };
      if (role === 'talk') clip.onsets = onsets(clip, rig);
      if (Array.isArray(m.calm_s) && m.calm_s.every((v) => typeof v === 'number' && v >= 0 && v < clip.dur)) clip.calm = m.calm_s as number[];
      out.push(clip);
    } catch (err) { console.warn(`characters: cannot read ${a.name}`, err); }
  }
  return out;
}

function onsets(c: Clip, rig: Rig) {
  const n = Math.max(4, Math.round(c.dur * 4)), up: number[] = [];
  for (let i = 0; i < n; i++) {
    c.pose(rig.reset(), i / n); rig.fk();
    up.push(Math.max(rig.at[hand(0)].y, rig.at[hand(1)].y) - rig.at[HIPS].y);
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    let ahead = 0;
    for (let j = 1; j <= 12; j++) ahead += up[(i + j) % n] / 12;
    if (ahead > 0.08 && up[(i + 2) % n] > up[i] && (!out.length || (i / n) * c.dur - out[out.length - 1] > 2)) out.push((i / n) * c.dur);
  }
  return out;
}

type Cast = Record<Role, Baked[]>;
const casts = new WeakMap<Map<string, Baked>, Cast | null>();

function castOf(clips: Map<string, Baked>): Cast | null {
  let cast = casts.get(clips);
  if (cast !== undefined) return cast;
  cast = null;
  for (const [name, b] of clips) {
    if (!name.startsWith(PREFIX) && !(b.clip as IdleClip).fine) continue;
    cast ??= { idle: [], listen: [], talk: [], phone: [], phone_call: [] };
    const role = roleOf(name), as = role === 'listen' ? 'idle' : role;
    const clip: IdleClip = { ...b.clip, name: as, idle: name, upper: role === 'talk' || undefined };
    cast[role].push({ ...b, clip });
  }
  casts.set(clips, cast);
  return cast;
}

const hash = (seed: number, k: number) => (seed * k) % 1;

const decks = new WeakMap<Baked[], { next: number; of: Map<number, number> }>();
function dealt(list: Baked[], seed: number) {
  let d = decks.get(list);
  if (!d) decks.set(list, (d = { next: 0, of: new Map() }));
  let i = d.of.get(seed);
  if (i === undefined) {
    if (d.of.size > 4096) d.of.clear();
    d.of.set(seed, (i = d.next++ % list.length));
  }
  return i;
}

export function idleClip(clips: Map<string, Baked>, anim: Anim | string, seed: number, turn = 0): Baked | undefined {
  if (anim !== 'idle' && anim !== 'talk' && anim !== 'phone' && anim !== 'phone_call' && anim !== 'listen') return undefined;
  const cast = castOf(clips);
  if (!cast) return undefined;
  const list = cast[anim];
  if (!list.length) return undefined;
  const i = dealt(list, seed), n = list.length;
  const at = anim === 'talk' && n > 3 && n % 2 === 0 ? (i * 2) % n + (i >= n / 2 ? 1 : 0) : i;
  return list[(at + turn) % n];
}

export class IdleTurn {
  private wait: number; private r: number; private last: Baked | null = null;
  constructor(seed: number) { this.r = Math.floor(seed * 2 ** 30) + 1; this.wait = 6 + this.rand() * 6; }
  private rand() { return ((this.r = (this.r * 16807) % 2147483647) / 2147483647); }
  update(dt: number, idle: boolean, cur: Baked, clips: Map<string, Baked>, time = 0): { clip: Baked; seconds: number } | null {
    if (!idle || (this.wait -= dt) > 0) return null;
    const calm = (cur.clip as IdleClip).calm, at = time % cur.clip.dur;
    if (calm && this.wait > -8 && !calm.some((c) => Math.abs(c - at) < 0.15)) return null;
    this.wait = 10 + this.rand() * 8;
    const list = castOf(clips)?.idle;
    if (!list || list.length < 2) return null;
    const i = Math.max(0, list.indexOf(cur));
    let j = (i + 1 + Math.floor(this.rand() * (list.length - 1))) % list.length;
    if (list[j] === this.last && list.length > 2) j = (j + 1) % list.length === i ? (j + 2) % list.length : (j + 1) % list.length;
    this.last = cur;
    return { clip: list[j], seconds: 0 };
  }
}
export const hasIdles = (clips: Map<string, Baked>) => !!castOf(clips)?.idle.length;

export function sampleIdle(b: Baked, row: number, r: Rig) {
  if (!(b.clip as IdleClip).fine) return false;
  b.clip.pose(r.reset(), Math.min(1, Math.max(0, (row - b.start) / b.frames)));
  r.fk();
  return true;
}

export const isIdleClip = (b: Baked) => (b.clip as IdleClip).idle !== undefined;
export const isListening = (b: Baked) => !!(b.clip as IdleClip).idle?.startsWith('npc_idle_listen');

export function idleStart(b: Baked, seed: number, turn: number) {
  const u = (seed * 13.37 + turn * 0.381966) % 1, c = b.clip as IdleClip, o = c.onsets ?? c.calm;
  return o?.length ? o[Math.floor(u * o.length) % o.length] : u * b.clip.dur;
}
export const idlePace = (seed: number) => 0.92 + hash(seed, 2711) * 0.16;
