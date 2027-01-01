import type { Course } from '../../vehicles/entry-choose/path.ts';
import type { Takeover } from '../../vehicles/entry-strain/takeover.ts';
import type { Ascent } from '../../vehicles/entry-yieldpush/climb.ts';
import { FEET } from '../../vehicles/entry-yieldpush/cues.ts';

export type Tread = 'metal' | 'floor' | 'ground' | 'hop' | 'drop' | 'scuff';
export type Cue = readonly [number, Tread, number, boolean?];

const HIGH_UP: readonly Cue[] = [[FEET.highUp[0], 'metal', 1], [FEET.highUp[1], 'floor', 1]];
const HIGH_DOWN: readonly Cue[] = [[FEET.highDown[0], 'floor', 0.8], [FEET.highDown[1], 'metal', 1], [FEET.highDown[2], 'ground', 1]];
const LOW_UP: readonly Cue[] = [[FEET.lowUp[0], 'metal', 0.9]];
const LOW_DOWN: readonly Cue[] = [[FEET.lowDown[0], 'floor', 0.7], [FEET.lowDown[1], 'ground', 1]];

const RISE = 0.15, TOGETHER = 0.08;

export function truckCues(c: Course): Cue[] {
  const { sill, steps } = c.cab, out: Cue[] = [];
  if (!c.up) {
    const low = steps[0], touch = c.feet[0]?.moves.find((m) => m.to.y === low?.y);
    if (touch && low.y < sill - 0.05) out.push([touch.b, 'metal', 0.8]);
    out.push([c.land, sill - c.stand.y > 0.8 ? 'hop' : 'ground', 1]);
    return out;
  }
  const plants: { at: number; y: number }[] = [];
  for (const f of c.feet) {
    let from = f.from;
    for (const m of f.moves) { if (m.to.y - from.y > RISE) plants.push({ at: m.b, y: m.to.y }); from = m.to; }
  }
  plants.sort((a, b) => a.at - b.at);
  let floor = false;
  for (const p of plants) {
    const top = p.y >= sill - 0.05;
    if (top && floor) continue;
    if (out.length && p.at - out[out.length - 1][0] < TOGETHER) continue;
    out.push([p.at, top && out.length ? 'floor' : 'metal', 1]);
    floor ||= top;
  }
  return out;
}

export const treadsOf = (m: Pick<Ascent, 'cab' | 'up'>): readonly Cue[] => (m.cab.high ? (m.up ? HIGH_UP : HIGH_DOWN) : m.up ? LOW_UP : LOW_DOWN);

export class Treads {
  private cues: readonly Cue[];
  private way: number;
  private next = 0;

  constructor(cues: readonly Cue[], way: number, from: number) {
    this.cues = cues; this.way = way;
    while (this.next < cues.length && this.past(from, true)) this.next++;
  }
  private past(u: number, strict = false) { const d = (u - this.cues[this.next][0]) * this.way; return strict ? d > 0 : d >= 0; }
  due(u: number): Cue | null { return this.next < this.cues.length && this.past(u) ? this.cues[this.next++] : null; }
}

export function takeoverCues({ T, forced, afoot }: Pick<Takeover, 'T' | 'forced'> & { afoot?: boolean }): Cue[] {
  const off = forced ? T.down + 0.02 : T.grab - 0.05, down = (k: number) => T.down + (T.land - T.down) * k, away = (w: number) => T.land + (T.done - T.land) * w;
  if (afoot) return [[0.3, 'ground', 0.5], [off + 0.3, 'ground', 0.5], [down(0.95), 'hop', 1, true], [away(0.5), 'ground', 0.6, true]];
  const cues: Cue[] = [[0.24, 'metal', 1]];
  if (forced) cues.push(
    [off + 0.34, 'ground', 0.8], [T.land - 0.02, 'drop', 1, true], [away(0.4), 'scuff', 0.8, true],
  );
  else cues.push(
    [off + 0.34, 'ground', 0.7], [down(0.45), 'metal', 0.9, true], [down(0.85), 'ground', 1, true], [away(0.5), 'ground', 0.6, true],
  );
  return cues.sort((a, b) => a[0] - b[0]);
}
