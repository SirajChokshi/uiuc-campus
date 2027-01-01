import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { AssetEntry, Assets } from '../../../core/assets.ts';
import { ALL_CLIPS, type Clip } from '../anims.ts';
import { withBystanders } from '../climb/bystand/load.ts';
import { isBystand } from '../climb/bystand/table.ts';
import { withReacts } from '../climb/react/load.ts';
import { readHeld } from '../held.ts';
import { addDances, readDances } from '../animcrowd/dances.ts';
import { addGreets, readGreets, readMoreGreets } from '../animcrowd/greetload.ts';
import { again } from '../locoroot/take.ts';
import { ACTION_CLIPS } from '../motionfx/clips.ts';
import { clamp, mix } from '../motionfx/pose.ts';
import { REACTIONS } from '../motionfx/reactions.ts';
import { Humanoid, retargetClip } from '../retarget.ts';
import { hand, type Rig } from '../rig.ts';
import { REACHES, seating, type SeatWay } from './seat.ts';
import { withSits } from '../climb/sit/load.ts';

type Meta = Readonly<Record<string, unknown>>;
type Got = { clip: Clip; meta: Meta; ahead?: number };

export const USED = new Set([
  'sit_down', 'stand_up', 'reach', 'pick_up_table', 'pick_up',
  'handoff', 'receive', 'high_five', 'throw', 'catch',
  'nod', 'shake_head', 'shrug', 'laugh',
  'clap', 'cheer_pump', 'cheer_jump', 'dance',
  'stumble', 'flinch', 'startle', 'check_watch', 'stretch', 'kneel',
  'sit_ground2', 'sit_ground3',
]);
const OUTDATED: Record<string, string> = { nod: 'Yes', shake_head: 'Idle_No_Loop', pick_up: 'PickUp_Table', dance: 'Dance_Loop' };

const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
const triple = (x: unknown) => (Array.isArray(x) && x.length === 3 && x.every((n) => num(n) !== undefined) ? (x as number[]) : undefined);
const metaOf = (e: AssetEntry) => { const c = e.extra?.clips; return (c && typeof c === 'object' && !Array.isArray(c) ? c : {}) as Record<string, Meta>; };
const usable = (n: string, m: Meta) => (USED.has(n) || isBystand(n)) && !(OUTDATED[n] && OUTDATED[n] === m.source);
const framesFor = (dur: number, loop: boolean) => Math.round(clamp(dur * (loop && dur > 3 ? 10 : 24), 8, loop ? 60 : 40));

function furthest(c: Clip, r: Rig) {
  let best = Infinity, at = c.dur / 2;
  for (let i = 2; i <= 28; i++) {
    c.pose(r.reset(), i / 30); r.fk();
    const d = Math.min(r.at[hand(0)].z, r.at[hand(1)].z);
    if (d < best - 0.005) { best = d; at = (c.dur * i) / 30; }
  }
  return at;
}

export function adapt(c: Clip, m: Meta, like: Clip | undefined, rig: Rig): Clip | null {
  if (!usable(c.name, m)) return null;
  if (c.name.startsWith('sit_ground')) return { ...c, loop: true, planted: false, fade: 0.8, frames: framesFor(c.dur, true) };
  if (!like) return null;
  const hold: Clip = { ...like, ...c, fade: like.fade ?? 0.2, held: readHeld(m) ?? like.held };
  if (like.loop) return m.loop === false ? null : { ...hold, loop: true, frames: framesFor(c.dur, true) };
  const dur = clamp(c.dur, like.dur * 0.8, like.dur * 1.15), out = { ...hold, dur, loop: false, frames: framesFor(dur, false) };
  if (like.impact === undefined) return out;
  const hit = num(m.impact_s);
  if (hit !== undefined && hit > 0 && hit < c.dur && Math.abs(c.dur - like.dur) < 0.05) return { ...out, dur: c.dur, impact: hit };
  const at = clamp(hit ?? furthest(c, rig), c.dur * 0.1, c.dur * 0.9), to = dur * clamp(at / c.dur, 0.2, 0.8);
  return { ...out, impact: to, pose(r, t) { const s = t * dur; c.pose(r, clamp((s < to ? mix(0, at, s / to) : mix(at, c.dur, (s - to) / (dur - to))) / c.dur)); } };
}

async function read(assets: Pick<Assets, 'find' | 'gltf'>, rig: Rig) {
  const got = new Map<string, Got>();
  const e = assets.find('animations').find((f) => /actions/.test(f.id) && Object.entries(metaOf(f)).some(([n, m]) => usable(n, m)));
  if (!e) return got;
  const g = await assets.gltf(e.id), h = g && Humanoid.read(clone(g.scene));
  if (!g || !h) return got;
  const meta = metaOf(e), k = h.ratio(rig);
  readDances(h, g.animations, meta, rig);
  readGreets(h, g.animations, meta, rig);
  for (const a of g.animations) {
    const m = meta[a.name] ?? {};
    if (!usable(a.name, m)) continue;
    try {
      const clip = retargetClip(h, a, a.name, { loop: m.loop === true }, undefined, rig);
      const o = triple(m.from) ?? triple(m.start_offset ?? m.end_offset);
      if (clip) got.set(a.name, { clip, meta: m, ahead: o && o[2] * k });
    } catch (err) { console.warn(`characters: cannot read ${a.name}`, err); }
  }
  return got;
}

export async function withActions(assets: Pick<Assets, 'find' | 'gltf'> | null, rig: Rig, list: Clip[]): Promise<Clip[]> {
  const own = again(rig), out = new Map([...(await withSits(assets, rig, list)), ...REACHES].map((c) => [c.name, c]));
  const got = assets ? await read(assets, own).catch((err) => { console.warn('characters: recorded actions', err); return new Map<string, Got>(); }) : new Map<string, Got>();
  const stock = new Set<Clip>([...Object.values(ACTION_CLIPS), ...Object.values(REACTIONS), ...REACHES]);
  const floor = out.get('sit_ground'), seated = !!floor && !ALL_CLIPS.includes(floor);
  for (const [n, { clip, meta }] of got) {
    const like = out.get(n);
    if (n.startsWith('sit_ground') ? !seated || like : !like || !stock.has(like)) continue;
    const c = adapt(clip, meta, like, own);
    if (c) out.set(n, c);
  }
  addDances(out, own);
  if (assets) await readMoreGreets(assets, own);
  addGreets(out);
  const idle = out.get('idle'), sit = out.get('sit');
  if (idle && sit) for (const n of ['sit_down', 'stand_up'] as SeatWay[]) out.set(n, seating(own, idle, sit, n, got.get(n)?.clip, got.get(n)?.ahead));
  return withBystanders(assets, own, await withReacts(assets, own, [...out.values()]), got);
}
