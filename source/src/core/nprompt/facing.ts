import { theftBlocked } from '../peaceful-theft/guard.ts';
import type { Action } from '../input.ts';
import type { Interaction } from '../interactions.ts';
import type { V3 } from '../physics.ts';

type Best = Map<Action, { item: Interaction; score: number }>;
type Judge = { reaches?(from: V3, to: V3, o?: object, key?: object): boolean; withhold?: ((i: Interaction) => boolean) | null };
type Aimed = Interaction & { reach?: { also?: readonly V3[] } | false };

export interface Gaze {
  yaw(): number | null;
  indoors(): boolean;
  steering(): boolean;
  aim?(at: V3): { x: number; z: number } | undefined;
}

const WIDE = 6;
const PULL = 1.6;
const STAY = 0.45;
const LOW = -1.1, HIGH = 1;
const AHEAD = 0.75, BEHIND = -0.35;

interface Seen { i: Interaction; at: V3; rank: number; face: number; cost: number; vague: boolean }

const pos = (i: Interaction) => (typeof i.at === 'function' ? i.at() : i.at!);
const ordinary = (i: Interaction) => !!i.at && (i.action ?? 'interact') === 'interact' && (i.radius ?? 2.5) <= WIDE && (i.priority ?? 0) >= LOW && (i.priority ?? 0) <= HIGH;
const label = (i: Interaction) => (typeof i.label === 'function' ? i.label() : i.label);

function aim(i: Aimed, at: V3, gaze: Gaze) {
  const a = gaze.aim?.(at);
  if (a) return a;
  const land = i.reach && i.reach.also?.[0];
  if (land && typeof i.label === 'string' && i.label.startsWith('Leave ')) {
    const dx = at.x - land.x, dz = at.z - land.z, n = Math.hypot(dx, dz);
    if (n > 0.2) return { x: at.x + (dx / n) * 1.2, z: at.z + (dz / n) * 1.2 };
  }
  return at;
}

function mayPass(low: Seen, high: Seen) {
  if (low.rank < -1) return high.rank <= -1;
  if (low.rank <= -0.5 || (typeof low.i.label === 'string' && /^Sit\b/.test(low.i.label))) return high.rank <= 0;
  return true;
}

export class Facing {
  private gaze: Gaze;
  private held: Interaction | null = null;
  private last = { x: 0, y: 0, z: 0 };
  private awake = false;
  private seen: Seen[] = [];

  constructor(gaze: Gaze) { this.gaze = gaze; }

  private open(judge: Judge, from: V3, s: Seen) {
    const r = (s.i as Aimed).reach;
    return r === false || !judge.reaches || judge.reaches(from, s.at, r, s.i);
  }

  choose(items: Iterable<Interaction>, best: Best, me: V3, judge: Judge) {
    const won = best.get('interact'), yaw = this.gaze.yaw();
    const jump = Math.hypot(me.x - this.last.x, me.z - this.last.z) > 2 || Math.abs(me.y - this.last.y) > 1.5;
    this.last.x = me.x; this.last.y = me.y; this.last.z = me.z;
    if (jump) { this.awake = false; this.held = null; }
    else if (!this.awake && this.gaze.steering()) this.awake = true;
    if (!won || yaw === null || !this.awake || !ordinary(won.item)) { this.held = null; return; }

    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), seen = this.seen;
    seen.length = 0;
    let top: Seen | undefined;
    for (const i of items) {
      if (!ordinary(i)) continue;
      const at = pos(i), d = Math.hypot(at.x - me.x, at.z - me.z);
      if (d > (i.radius ?? 2.5) || Math.abs(at.y - me.y) > 2.5) continue;
      if (i !== won.item && ((i.enabled && !i.enabled()) || theftBlocked(i) || judge.withhold?.(i))) continue;
      const a = aim(i, at, this.gaze), ax = a.x - me.x, az = a.z - me.z, n = Math.hypot(ax, az);
      const face = n < 1e-3 ? 0 : ((ax * fx + az * fz) / n) * Math.min(1, Math.max(0, (n - 0.3) / 0.6));
      const vague = a === at && typeof i.label === 'string' && i.label.startsWith('Leave ');
      const s = { i, at, rank: i.priority ?? 0, face, vague, cost: d - (PULL / 2) * face - (i === this.held ? STAY : 0) };
      seen.push(s);
      if (i === won.item) top = s;
    }
    if (!top || seen.length < 2) { this.held = won.item; return; }

    let pick = top;
    for (const s of seen) if (s !== top && s.rank === top.rank && s.cost < pick.cost && this.open(judge, me, s)) pick = s;

    if (!pick.vague && this.gaze.indoors()) {
      const high = pick, kept = this.held && this.held !== high.i ? seen.find((s) => s.i === this.held && s.rank < high.rank) : undefined;
      let pass: Seen | undefined;
      for (const s of seen) {
        if (s.rank >= high.rank || !mayPass(s, high)) continue;
        const slack = s === kept ? 0.25 : 0;
        if (s.face < AHEAD - slack || high.face > BEHIND + slack) continue;
        if ((!pass || s.rank > pass.rank || (s.rank === pass.rank && s.cost < pass.cost)) && this.open(judge, me, s)) pass = s;
      }
      if (pass) pick = pass;
    }
    if (pick.i !== won.item) {
      const name = label(pick.i), other = best.get('vehicle');
      if (name === label(won.item) || (other && label(other.item) === name)) pick = top;
      else best.set('interact', { item: pick.i, score: won.score });
    }
    this.held = pick.i;
  }
}
