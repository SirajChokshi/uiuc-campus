import type { V3 } from '../../../core/physics.ts';
import type { Gender, GenderVoice } from '../../characters/api.ts';
import { clamp, smoothstep } from '../dsp.ts';

export interface Person { readonly id: number; readonly position: V3; readonly state: string; readonly velocity?: V3; readonly reaction?: string; readonly gender?: Gender; readonly voice?: GenderVoice }
export interface Group { slot: number; x: number; y: number; z: number; weight: number; count: number; talkers: Person[]; members?: Person[] }
export interface CrowdState { level: number; moving: number; alarm: number; count: number; groups: Group[]; near: Person[] }

const TALK: Record<string, number> = { chat: 1.6, greet: 1.3, phone: 0.8, sit: 0.6, idle: 0.4, wait: 0.35, cross: 0.4, walk: 0.5, npc: 0.3, dodge: 0, flee: 0, cower: 0, hit: 0, down: 0 };
const REACT: Record<string, number> = { talk: 1.6, meet: 1.3, play: 1.2, gawk: 0.7, point: 0.9, report: 0.9, watch: 0.2 };
const ALARM = new Set(['flee', 'cower', 'down', 'hit', 'panic', 'fight']);

export const CROWD_REACH = 45;

const speedOf = (p: Person) => (p.velocity ? Math.hypot(p.velocity.x, p.velocity.z) : p.state === 'walk' || p.state === 'cross' ? 1.3 : 0);

export function readCrowd(people: readonly Person[], l: V3, maxGroups = 3, prev: readonly Group[] = [], scale = 1): CrowdState {
  const ps: { p: Person; d: number; w: number; paired: boolean }[] = [];
  let next = prev.reduce((m, g) => Math.max(m, g.slot + 1), 0);
  let moving = 0, alarm = 0, total = 0, n = 0;
  for (const p of people) {
    const d = Math.hypot(p.position.x - l.x, p.position.z - l.z);
    if (d > CROWD_REACH || Math.abs(p.position.y - l.y) > 8) continue;
    ps.push({ p, d, w: 0, paired: false });
  }
  if (ps.length > 90) { ps.sort((a, b) => a.d - b.d); n = ps.length; ps.length = 90; } else n = ps.length;

  for (let i = 0; i < ps.length; i++) {
    const a = ps[i];
    for (let j = i + 1; j < ps.length; j++) {
      const b = ps[j], dx = a.p.position.x - b.p.position.x, dz = a.p.position.z - b.p.position.z;
      if (dx * dx + dz * dz < 6.5) a.paired = b.paired = true;
    }
    const st = a.p.state, close = 1 / (1 + (a.d / 14) ** 2) * (1 - smoothstep(CROWD_REACH * 0.75, CROWD_REACH, a.d));
    if (ALARM.has(st) || ALARM.has(a.p.reaction ?? '')) { alarm += close; continue; }
    const social = st === 'chat' || st === 'greet' || st === 'phone' || a.paired ? 1 : 0.3;
    a.w = REACT[a.p.reaction ?? ''] ?? (TALK[st] ?? 0.4) * social;
    total += a.w * close;
    moving += close * clamp(speedOf(a.p) / 1.2);
  }

  const groups: Group[] = [], left = ps.filter((q) => q.w > 0 && q.d < 32);
  const R = 7;
  const take = (x: number, z: number, slot: number, least: number) => {
    const mem = left.filter((q) => Math.hypot(q.p.position.x - x, q.p.position.z - z) < R);
    const w = mem.reduce((s, q) => s + q.w, 0);
    if ((mem.length < 2 && w < 0.8) || w < least) return false;
    const g: Group = { slot, x: 0, y: 0, z: 0, weight: w, count: mem.length, talkers: [], members: mem.map((q) => q.p) };
    for (const q of mem) { g.x += (q.p.position.x * q.w) / w; g.y += ((q.p.position.y + 1.5) * q.w) / w; g.z += (q.p.position.z * q.w) / w; if (q.w >= 0.35) g.talkers.push(q.p); left.splice(left.indexOf(q), 1); }
    groups.push(g);
    return true;
  };
  for (const g of prev) if (groups.length < maxGroups) take(g.x, g.z, g.slot, 0.6);
  while (groups.length < maxGroups && left.length) {
    let best: (typeof left)[number] | null = null, top = 0;
    for (const q of left) {
      let s = 0;
      for (const o of left) if (Math.abs(o.p.position.x - q.p.position.x) < R && Math.hypot(o.p.position.x - q.p.position.x, o.p.position.z - q.p.position.z) < R) s += o.w;
      s /= 1 + (q.d / 12) ** 2;
      if (s > top) { top = s; best = q; }
    }
    if (!best) break;
    let slot = next;
    next++;
    if (!take(best.p.position.x, best.p.position.z, slot, 0.9)) break;
  }
  const m = total * scale;
  return {
    level: clamp(Math.log2(1 + m) / 4.4), moving: clamp(moving * scale / 6), alarm: clamp(alarm / 1.5), count: n, groups,
    near: ps.filter((q) => q.d < 10).map((q) => q.p),
  };
}

export const groupLevel = (g: Group) => clamp(0.6 + 0.3 * Math.log2(1 + g.weight), 0, 1.5);
export const isWalking = (p: Person) => speedOf(p) > 0.6;
