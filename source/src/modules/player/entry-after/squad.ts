
import type { Feet } from '../brawl/api.ts';
import { inView } from '../entry-tactics/inview.ts';
import { Wedge } from '../entry-tactics/wedge.ts';
import type { Field, Part } from '../fray/api.ts';
import type { Foe } from '../melee/foe.ts';
import { clamp, wrap, yawOf } from '../melee/rules.ts';
import { leftBehind, ordersOf, type Orders } from './orders.ts';

const BEAT = [1.5, 1.5, 1.4, 1.35, 1.1, 0.95];
const OPENING = 0.6;
const RING = 2.5;
const PATIENCE = 1.6;

const at = <T>(row: readonly T[], L: number) => row[clamp(Math.round(L), 0, row.length - 1)];

export function spread(angles: readonly number[], anchor: number): number[] {
  const n = angles.length;
  if (n < 2) return angles.slice();
  const a0 = angles[anchor], out = angles.slice();
  const rest = angles.map((a, i) => i).filter((i) => i !== anchor);
  if (n === 2) { out[rest[0]] = a0 + (wrap(angles[rest[0]] - a0) < 0 ? -2.1 : 2.1); return out; }
  rest.sort((i, j) => ((angles[i] - a0 + Math.PI * 4) % (Math.PI * 2)) - ((angles[j] - a0 + Math.PI * 4) % (Math.PI * 2)));
  rest.forEach((i, k) => { out[i] = a0 + ((k + 1) * Math.PI * 2) / n; });
  return out;
}

function fan(angles: readonly number[], anchor: number, W: Wedge): number[] {
  const out = angles.slice(), n = angles.length;
  if (n < 2) return out;
  const arc = Math.PI * 2 - 2 * W.half, from = W.at + W.half;
  const along = (a: number) => { const u = (((a - from) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2); return u <= arc ? u : u < arc + W.half ? arc : 0; };
  const order = angles.map((_, i) => i).sort((i, j) => along(angles[i]) - along(angles[j]));
  const k = order.indexOf(anchor), u0 = along(angles[anchor]);
  const gap = Math.min(1.9, arc / (n - 0.6)), least = W.eyes ? Math.min(0.8, gap * 0.8) : 0.8;
  const lay = (list: number[], room: number, way: number) => {
    const step = Math.min(gap, room / Math.max(1, list.length));
    list.forEach((i, j) => { out[i] = from + u0 + way * step * (j + 1); });
  };
  const before = order.slice(0, k).reverse(), after = order.slice(k + 1);
  while (before.length && u0 / before.length < least && arc - u0 > u0) after.push(before.pop()!);
  while (after.length && (arc - u0) / after.length < least && u0 > arc - u0) before.push(after.pop()!);
  lay(before, u0, -1); lay(after, arc - u0, 1);
  return out;
}

export function squad(F: Field): Part {
  const W = new Wedge();
  let men: Foe[] = [], O: Orders | null = null;
  let next: Foe | null = null, last: Foe | null = null, chosen = 0, calm = 0;
  let fallen: Foe | null = null, shield: Foe | null = null;
  const went = new Map<Foe, number>(), slot = new Map<Foe, number>();
  let checked: Foe | null = null, bolting = false;
  const now = () => F.ctx.time ?? 0;
  const mine = (f: Foe) => !!f.body.officer && !!ordersOf(f.body);
  const bearing = (f: Foe) => Math.atan2(f.position.x - F.player.position.x, f.position.z - F.player.position.z);
  const held = () => !!O && (O.won || O.fleeing || now() < O.lull);
  const up = () => men.filter((f) => f.up && !f.ended);
  const able = (f: Foe) => f.up && f.fights && f.exposed <= 0 && f.dist < 4 && (f.state === 'circle' || f.state === 'approach');

  function halt(f: Foe) {
    if (f.state === 'windup') { f.unsettle(); f.doll.play(null); } else if (f.answering) f.unsettle();
    if (f.closing && f.state === 'circle' && !f.passive && !checked) { checked = f; f.passive = true; }
  }

  function floor(f: Foe) {
    if (fallen === f) return;
    fallen = f; shield = null; next = null;
    let best = 7;
    for (const o of up()) {
      const d = Math.hypot(o.position.x - f.position.x, o.position.z - f.position.z);
      if (o !== f && d < best) { best = d; shield = o; }
    }
    for (const o of up()) halt(o);
    if (shield) O?.covered?.(shield.body.id);
  }

  function pick(group: Foe[]) {
    let best: Foe | null = null, top = -Infinity;
    const from = last ? bearing(last) : 0, V = inView(F);
    for (const f of group) {
      if (!able(f) || (f === shield && group.length > 2)) continue;
      let s = Math.min(8, now() - (went.get(f) ?? -8));
      if (f === last) s -= 6;
      else if (last) s += Math.abs(wrap(bearing(f) - from)) * 0.8;
      if (f === F.focus) s += 1.5;
      if (V) s += V.favours(f) ? 20 : V.sees(f) ? 0 : -8;
      const off = Math.abs(wrap(yawOf(f.position.x - F.player.position.x, f.position.z - F.player.position.z) - F.player.yaw));
      if (off > 1.8) s -= 3;
      if (s > top) { top = s; best = f; }
    }
    next = best; chosen = now();
    if (best) best.wait = Math.min(best.wait, Math.max(0, calm - now()));
  }

  return {
    joined(f) {
      if (!mine(f)) return;
      const o = ordersOf(f.body)!;
      if (o !== O || !men.length) { O = o; men = []; next = last = fallen = shield = null; calm = 0; went.clear(); }
      men.push(f);
      if (men.length > 1) { went.set(f, now() - 3); f.wait = Math.max(f.wait, 0.8); }
    },
    ended(f, why) {
      if (!mine(f)) return;
      if (why === 'ko') floor(f);
      if (next === f) next = null;
      if (shield === f) shield = null;
      if (last === f) last = null;
      calm = Math.max(calm, now() + 0.6);
      went.delete(f);
      if (why !== 'ko') men = men.filter((o) => o !== f);
    },
    struck(f, _m, r) {
      if (mine(f) && (r.outcome === 'knockdown' || r.outcome === 'ko')) floor(f);
    },
    tick(dt) {
      if (checked && (!checked.closing || checked.state !== 'circle' || checked.closed)) { checked.passive = false; checked = null; }
      if (O) for (const f of F.foes) if (!f.ended && f.body.officer && leftBehind(f.body)) F.end(f, 'escaped');
      if (!men.length) return;
      if (O && (O.won || now() < O.lull)) for (const f of men) if (f.up) halt(f);
      if (men.some((f) => f.closed)) men = men.filter((f) => !f.closed);
      if (fallen && (fallen.closed || fallen.up || fallen.state === 'rising')) { fallen = shield = null; }
      if (shield && !shield.up) shield = null;
      const group = up();
      slot.clear();
      if (group.length < 2) { next = null; return; }
      const anchor = F.focus ? Math.max(0, group.indexOf(F.focus)) : 0;
      W.look(F, dt);
      const angles = W.on ? fan(group.map(bearing), anchor, W) : spread(group.map(bearing), anchor);
      group.forEach((f, i) => slot.set(f, angles[i]));
      if (shield && fallen) {
        const a = bearing(fallen), side = wrap(bearing(shield) - a) < 0 ? -1 : 1;
        slot.set(shield, a + side * 0.45);
      }
      if (held() || F.owner) return;
      const V = inView(F), lost = !!V && !!next && now() - chosen > 0.3 && (V.calling ? !V.favours(next) : !V.sees(next) && group.some((f) => f !== next && able(f) && V.sees(f)));
      if (!next || !able(next) || lost || now() - Math.max(chosen, calm) > PATIENCE) {
        if (next && able(next)) went.set(next, now());
        pick(group);
      }
      if (next) next.wait = Math.min(next.wait, Math.max(0, calm - now()));
    },
    turn(f, counter) {
      if (!mine(f)) return undefined;
      if (held()) return false;
      if (F.owner && F.owner !== f) return false;
      if (F.foes.some((o) => o !== f && o.attacking)) return false;
      const group = up();
      if (group.length < 2) return undefined;
      if (counter) return now() > calm - 0.4 && !(last && last !== f && last.exposed > 0);
      if (now() < calm || (last && last !== f && last.up && last.exposed > 0 && last.went !== 'miss')) return false;
      if (!next) pick(group);
      return f === next;
    },
    rest(f, rest) {
      if (!mine(f) || !O) return rest;
      last = f; next = null;
      const open = f.went === 'evaded' || f.went === 'blocked';
      const hot = O.heat ?? 0;
      const r = at(BEAT, O.level) * (1 - 0.4 * hot) * (0.9 + f.rng() * 0.25) + (open ? OPENING * (1 - 0.5 * hot) : 0);
      calm = now() + r;
      went.set(f, now());
      return up().length > 1 ? r : rest;
    },
    focus(best) {
      if (!best || !O || !mine(best)) { bolting = false; return best; }
      const I = F.ctx.input, sprint = F.wish()[2] > 0 && (!!I?.held?.('sprint') || !!(F.player as { sprintLatch?: boolean }).sprintLatch);
      const a = F.melee.action;
      bolting = sprint && !O.won && a !== 'attack' && a !== 'dodge' && (bolting || now() < O.lull);
      return bolting ? null : best;
    },
    threw(f, _m, _went, again) { return again && !(mine(f) && held()); },
    feet(f, g): Feet | null {
      if (!mine(f) || !O) return g;
      const lull = now() < O.lull;
      if (f === shield && fallen) { f.cover = Math.max(f.cover, 0.3); f.guarding = true; }
      const goal = slot.get(f);
      if (goal === undefined) return lull ? { keep: 2.4, drift: 0, pace: 1 } : g;
      if (g && f === F.focus && f !== shield && !lull) return g;
      const here = bearing(f), hiding = f !== shield && W.into(here) > 0;
      const off = f === shield ? wrap(goal - here) : W.way(here, goal, 3);
      const most = f === shield || hiding ? 2.6 : 1.7;
      const drift = Math.abs(off) < 0.12 ? 0 : clamp(off * (hiding ? 4 : 2.2), -most, most);
      const keep = f === shield ? clamp((fallen?.dist ?? 2.5) - 1, 1.5, 2.4) : f === next ? 1.9 : f === F.focus && !lull ? 2.1 : RING;
      return { keep, drift, pace: 1.1 };
    },
  };
}
