import type { Action } from '../../../core/input.ts';
import type { Interaction } from '../../../core/interactions.ts';
import type { V3 } from '../../../core/physics.ts';

type Best = Map<Action, { item: Interaction; score: number }>;
type Judge = { reaches?(from: V3, to: V3, o?: object, key?: object): boolean; withhold?: ((i: Interaction) => boolean) | null };

const WIDE = 6, LOW = -1.1, HIGH = 1;
const PULL = 1.5, STAY = 0.35;
const LOOKED = 0.6, UNSEEN = 1.3;

const pos = (i: Interaction) => (typeof i.at === 'function' ? i.at() : i.at!);
const label = (i: Interaction) => (typeof i.label === 'function' ? i.label() : i.label);
const ordinary = (i: Interaction) => !!i.at && (i.action ?? 'interact') === 'interact' && (i.radius ?? 2.5) <= WIDE && (i.priority ?? 0) >= LOW && (i.priority ?? 0) <= HIGH;

export function offGaze(i: Interaction, at: V3, me: V3, yaw: number) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), dx = at.x - me.x, dz = at.z - me.z, n = Math.hypot(dx, dz);
  let c = n < 1e-3 ? 0 : (dx * fx + dz * fz) / n;
  const f = (i.reach as { face?: readonly [number, number] } | false | undefined) || undefined;
  if (f?.face && n < 1.2) c = Math.max(c, -(fx * f.face[0] + fz * f.face[1]));
  const off = Math.acos(Math.min(1, Math.max(-1, c))), sure = Math.min(1, Math.max(0, (n - 0.25) / 0.5));
  return f?.face ? off : Math.PI / 2 + (off - Math.PI / 2) * sure;
}

interface Seen { i: Interaction; at: V3; rank: number; off: number; cost: number }

export class EyeAim {
  private held: Interaction | null = null;
  private seen: Seen[] = [];

  drop() { this.held = null; }

  private open(j: Judge, me: V3, s: Seen) { return s.i.reach === false || !j.reaches || j.reaches(me, s.at, s.i.reach || undefined, s.i); }

  choose(items: Iterable<Interaction>, best: Best, me: V3, yaw: number, judge: Judge) {
    const won = best.get('interact');
    if (!won || !ordinary(won.item)) { this.held = null; return false; }
    const seen = this.seen;
    seen.length = 0;
    let top: Seen | undefined;
    for (const i of items) {
      if (!ordinary(i)) continue;
      const at = pos(i), d = Math.hypot(at.x - me.x, at.z - me.z);
      if (d > (i.radius ?? 2.5) || Math.abs(at.y - me.y) > 2.5) continue;
      if (i !== won.item && ((i.enabled && !i.enabled()) || judge.withhold?.(i))) continue;
      const off = offGaze(i, at, me, yaw);
      const s = { i, at, rank: i.priority ?? 0, off, cost: d * 0.6 + off * PULL - (i === this.held ? STAY : 0) };
      seen.push(s);
      if (i === won.item) top = s;
    }
    if (!top || seen.length < 2) { this.held = won.item; return true; }
    let pick = top;
    for (const s of seen) if (s !== top && s.rank === top.rank && s.cost < pick.cost && this.open(judge, me, s)) pick = s;
    const high = pick, kept = this.held && this.held !== high.i ? seen.find((s) => s.i === this.held && s.rank < high.rank) : undefined;
    let pass: Seen | undefined;
    for (const s of seen) {
      if (s.rank >= high.rank) continue;
      const slack = s === kept ? 0.2 : 0;
      if (s.off > LOOKED + slack || high.off < UNSEEN - slack) continue;
      if (s.rank < -1 && high.rank > -1) continue;
      if ((!pass || s.rank > pass.rank || (s.rank === pass.rank && s.cost < pass.cost)) && this.open(judge, me, s)) pass = s;
    }
    if (pass) pick = pass;
    if (pick.i !== won.item) {
      const name = label(pick.i), other = best.get('vehicle');
      if (name === label(won.item) || (other && label(other.item) === name)) pick = top;
      else best.set('interact', { item: pick.i, score: won.score });
    }
    this.held = pick.i;
    return true;
  }
}
