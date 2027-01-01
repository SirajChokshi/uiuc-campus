import type { XZ } from '../../../core/data.ts';
import { cumulative, shortStreet } from '../util.ts';

export type Maneuver = 'left' | 'right' | 'bear-left' | 'bear-right' | 'uturn';
export interface Turn { kind: Maneuver;   at: number;   onto: XZ;   dir: XZ }

const ARM = 14;
const RAD = 180 / Math.PI;

export function pointAt(pts: readonly XZ[], cum: readonly number[], s: number): XZ {
  let i = 0;
  while (i < pts.length - 2 && cum[i + 1] < s) i++;
  const a = pts[i], b = pts[i + 1] ?? a, k = Math.min(1, Math.max(0, (s - cum[i]) / ((cum[i + 1] ?? 0) - cum[i] || 1)));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}
const heading = (a: XZ, b: XZ): XZ => { const x = b[0] - a[0], z = b[1] - a[1], l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
export const swing = (a: XZ, b: XZ) => Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]) * RAD;

export function kindOf(deg: number): Maneuver | null {
  const m = Math.abs(deg);
  if (m < 40) return null;
  if (m > 150) return 'uturn';
  return m < 60 ? (deg > 0 ? 'bear-right' : 'bear-left') : deg > 0 ? 'right' : 'left';
}

export function nextTurn(line: readonly XZ[], skip = 0, tail = 0): Turn | null {
  if (line.length < 3) return null;
  const cum = cumulative(line as XZ[]), end = cum[cum.length - 1] - tail;
  const bend = (s: number, arm = ARM) => swing(heading(pointAt(line, cum, Math.max(skip, s - arm)), pointAt(line, cum, s)), heading(pointAt(line, cum, s), pointAt(line, cum, Math.min(end, s + arm))));
  for (let i = 1; i < line.length - 1; i++) {
    const s = cum[i];
    if (s < skip + 4) continue;
    if (s > end - 8) break;
    if (Math.abs(bend(s)) < 30) continue;
    let at = s, deg = bend(s);
    for (let j = i + 1; j < line.length - 1 && cum[j] < s + ARM && cum[j] <= end - 8; j++) {
      const d = bend(cum[j]);
      if (Math.abs(d) > Math.abs(deg)) { deg = d; at = cum[j]; }
    }
    const wide = bend(at, 40);
    const kind = Math.abs(wide) < 30 ? null : kindOf(deg);
    if (!kind) { while (i + 1 < line.length - 1 && cum[i + 1] < s + ARM) i++; continue; }
    const onto = pointAt(line, cum, Math.min(end, at + 18));
    return { kind, at, onto, dir: heading(pointAt(line, cum, Math.min(end, at + 6)), pointAt(line, cum, Math.min(end, at + 24))) };
  }
  return null;
}

export interface Advice { cue: Maneuver;   dist: number; text: string }
export type StreetAt = (p: XZ, dir: XZ) => string | undefined;

const SAY: Record<Maneuver, string> = { left: 'Turn left', right: 'Turn right', 'bear-left': 'Bear left', 'bear-right': 'Bear right', uturn: 'Make a U-turn' };
const same = (a?: string, b?: string) => !!a && !!b && a.replace(/^(North|South|East|West) /, '') === b.replace(/^(North|South|East|West) /, '');

export function advise(line: readonly XZ[], facing: XZ, street: StreetAt, off = false): Advice | null {
  if (line.length < 2) return null;
  const cum = cumulative(line as XZ[]), total = cum[cum.length - 1];
  if (total < 60) return null;
  const skip = off && line.length > 2 ? cum[1] : 0, tail = line.length > 2 ? total - cum[cum.length - 2] : 0;
  const end = total - tail;
  if (end - skip < 30) return null;
  const along = (s: number): [XZ, XZ] => { const p = pointAt(line, cum, s); return [p, heading(pointAt(line, cum, Math.max(skip, s - 5)), pointAt(line, cum, Math.min(end, s + 5)))]; };
  if (swing(facing, along(skip + 10)[1]) ** 2 > 135 ** 2) return { cue: 'uturn', dist: 0, text: 'Turn around' };
  let from = skip;
  for (let n = 0; n < 6; n++) {
    const rest = from > skip ? [pointAt(line, cum, from), ...line.filter((_, i) => cum[i] > from)] : line;
    const t = nextTurn(rest, from > skip ? 0 : skip, tail);
    if (!t) break;
    const at = t.at + (from > skip ? from : 0), onto = street(t.onto, t.dir);
    const bends = (t.kind === 'bear-left' || t.kind === 'bear-right') && same(street(...along(Math.max(skip, at - 18))), onto);
    if (bends) { from = at + 10; continue; }
    return { cue: t.kind, dist: at, text: onto && t.kind !== 'uturn' ? shortStreet(onto) : SAY[t.kind] };
  }
  return null;
}
