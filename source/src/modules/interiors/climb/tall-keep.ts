import type { XZ } from '../../../core/data.ts';
import type { Cut, Cuts } from '../hero-parts-plan.ts';
import type { HeroHop, HeroSpec } from '../hero-spec.ts';
import { doorKeeps, drumOrder, drumSeen, isDrumDoor, takeDrum } from './tall-core.ts';
import type { WalkStair } from './walkstair-spec.ts';

export interface OpenDoor { level: number; at: XZ; drum: boolean; keep: number[] }

export function openKeeps(spec: HeroSpec, list: readonly Pick<WalkStair, 'hop' | 'level'>[]) {
  const keep = new Set<number>(), more = new Set<number>(), doors: OpenDoor[] = [];
  const drum = drumSeen(spec).length > 0;
  for (const w of list) {
    const k: HeroHop = w.hop, l = k.at.level;
    if (!w.level) { keep.add(l); doors.push({ level: l, at: k.at.at, drum: false, keep: [l] }); continue; }
    const d = doorKeeps(spec, k);
    keep.add(l);
    for (const n of d.keep) (drum && n !== l ? more : keep).add(n);
    for (const n of d.more) more.add(n);
    doors.push({ level: l, at: k.at.at, drum: isDrumDoor(spec, k), keep: d.keep });
  }
  return { keep: [...keep], more: [...more].filter((n) => !keep.has(n)), doors };
}

export function drumHeld(spec: HeroSpec, cuts: Cuts, l: number, cap: number, must: Iterable<Cut>, walked: readonly number[], kept: readonly number[], rest: Iterable<Cut>, hurry = true) {
  const out = new Set(must);
  let used = cuts.main.bytes + [...out].reduce((t, c) => t + c.bytes, 0);
  const take = (n: number, always = false) => {
    const more = cuts.parts.filter((c) => c.levels.includes(n) && !out.has(c)), bytes = more.reduce((t, c) => t + c.bytes, 0);
    if (!always && bytes && used + bytes > cap) return false;
    for (const c of more) out.add(c);
    used += bytes;
    return true;
  };
  const drum = drumSeen(spec), order = drumOrder(spec, l);
  if (walked.length) take(walked[0], hurry);
  for (const n of walked.slice(1)) if (!drum.includes(n)) take(n);
  takeDrum(spec, l, (n) => take(n), order.filter((n) => kept.includes(n) || walked.includes(n)));
  for (const n of kept) if (!order.includes(n)) take(n);
  for (const c of rest) {
    if (out.has(c) || c.levels.some((n) => order.includes(n))) continue;
    if (used + c.bytes > cap) continue;
    out.add(c);
    used += c.bytes;
  }
  return out;
}
