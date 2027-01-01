import { storyWho } from './persona.ts';
import type { XZ } from '../../../core/data.ts';
import { wrapAngle, yawForward } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Anim } from '../../characters/api.ts';
import { dist } from '../graph.ts';
import type { Line } from '../packs/story/cast.ts';
import { pos } from '../packs/story/driver.ts';
import { anim, attempt, mover } from '../packs/story/hooks.ts';
import type { Person } from '../packs/story/person.ts';
import type { PropKind } from '../packs/story/props.ts';
import { clamp, segDist } from '../packs/story/rules.ts';
import { rehome } from '../play-real/story/index.ts';
import type { Char, Stage } from '../packs/story/stage.ts';
import { kit } from '../plan.ts';
import { passOn } from '../play-story/handover.ts';

type Placed = ReturnType<Stage['prop']>;

export interface Setpiece {
  at: XZ;
  prop?: PropKind;
  placed?: Placed;
  facing?: number;
  room?: number;
  guests?: Char[];
}

export interface Lineup { mid: XZ; centre: XZ; eye: XZ; yaw: number; spots: XZ[]; fov: number;   joined: boolean }

const rel = (c: XZ, [fx, fz]: XZ, f: number, r: number): XZ => [c[0] + fx * f - fz * r, c[1] + fz * f + fx * r];

function clearView(st: Stage, a: V3, b: V3) {
  const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, d = Math.hypot(x, y, z);
  return d < 0.5 || !attempt(() => st.ctx.physics.raycast(a, { x: x / d, y: y / d, z: z / d }, d - 0.4, GROUP.static | GROUP.prop));
}

export function surroundings(st: Stage, c: XZ) {
  const S = st.s.sites, sv = st.ctx.services;
  const things: { at: XZ; r: number }[] = [
    ...(attempt(() => sv.nature?.treesNear(c[0], c[1], 24)) ?? []).map((t) => ({ at: [t.x, t.z] as XZ, r: (t.trunk || 0.3) + 0.4 })),
    ...(attempt(() => sv.world?.propsNear?.(c[0], c[1], 20)) ?? []).filter((q) => !/crossing|manhole|power_line/.test(q.kind)).map((q) => ({ at: [q.x, q.z] as XZ, r: (q.radius ?? 0.3) + 0.3 })),
    ...(attempt(() => sv.vehicles?.near(c[0], c[1], 24)) ?? []).map((v) => ({ at: pos(v), r: (v.size?.z ?? 4) / 2 })),
  ];
  const y0 = st.s.ground(c, 0).y;
  return {
    free: (p: XZ, m = 0.5) => !S.blocked(p, m) && !S.onRoadway(p) && !things.some((t) => dist(t.at, p) < t.r + m) && Math.abs(st.s.ground(p, 0).y - y0) < 1.5,
    reach: (a: XZ, b: XZ) => S.clearLine(a, b) && !S.fenced(a, b),
    clutter: (eye: XZ, p: XZ) => things.filter((t) => segDist(t.at, eye, p) < t.r + 0.2).length,
  };
}

function marks(n: number, room: number, gap: number, front: number): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const k = i >> 1;
    return [front + k * 0.3, (i % 2 ? -1 : 1) * (room + k * gap)];
  });
}

function fovFor(st: Stage, half: number, d: number) {
  const aspect = clamp((st.ctx.camera as { aspect?: number } | undefined)?.aspect || 1.6, 1, 2.2);
  return clamp((2 * Math.atan(half / d / aspect) * 180) / Math.PI, 42, 68);
}

export function lineup(st: Stage, piece: Setpiece, n: number, from: XZ[] = []): Lineup | null {
  const me = st.here, W = surroundings(st, piece.at), stall = piece.facing !== undefined;
  const room = piece.room ?? 1.25, gap = stall ? 1.15 : 1.2;
  const view = st.P.cameraYaw + Math.PI;
  const tries: (Lineup & { cost: number })[] = [];
  const consider = (centre: XZ, yaw: number, turn: number, depth: number, front: number, mine: number, extra: number) => {
    const f = yawForward(yaw), m = marks(n + (mine >= 0 ? 1 : 0), room, gap, front);
    const spots = m.filter((_, i) => i !== mine).map(([a, b]) => rel(centre, f, a, b));
    const mid = rel(centre, f, front, 0), eye = rel(mid, yawForward(yaw + turn), depth, 0);
    const half = Math.max(...m.map(([, b]) => Math.abs(b))) + 1.1;
    let cost = extra + Math.abs(turn) * 4;
    const fov = fovFor(st, half * 1.3, depth);
    if (fov > 60) cost += (fov - 60) * 0.4;
    if (mine < 0) {
      const d = dist(eye, me), l = dist(eye, mid), ux = (mid[0] - eye[0]) / l, uz = (mid[1] - eye[1]) / l;
      const along = (me[0] - eye[0]) * ux + (me[1] - eye[1]) * uz, across = Math.abs((me[0] - eye[0]) * -uz + (me[1] - eye[1]) * ux);
      if (d < 2.5) return;
      if (along > 0 && along < l + 0.5 && across < along * (half / depth) + 0.6) {
        cost += [centre, ...spots].filter((q) => segDist(me, eye, q) < 0.8).length * 5;
        cost += along < l * 0.6 ? 8 : across < half * 0.5 ? 3 : -1;
      }
      if (spots.some((q) => dist(q, me) < 1)) { if (!stall) return; cost += 6; }
    } else cost += dist(centre, piece.at) * 0.4 + Math.abs(wrapAngle(yaw - view)) * 1.2;
    for (const q of from) cost += Math.min(20, dist(q, mid)) * 0.15;
    tries.push({ mid, centre, eye, yaw, spots, fov, joined: mine >= 0, cost });
  };
  const reachFor = (k: number) => 3.6 + (room + ((k - 1) >> 1) * gap) * 1.15;
  if (stall) {
    for (const front of [2.4, 3.4, 1.8]) for (const turn of [0, 0.3, -0.3, 0.55, -0.55, 0.8, -0.8]) for (const k of [1, 0.8, 1.25, 0.65]) consider(piece.at, piece.facing!, turn, reachFor(n) * k, front, -1, Math.abs(front - 2.4) * 1.5 + Math.abs(k - 1) * 4);
  } else {
    for (let i = 0; i < 16; i++) {
      const yaw = view + (i * Math.PI) / 8, f = yawForward(yaw);
      if (piece.placed) for (const turn of [0, 0.35, -0.35]) consider(piece.at, yaw, turn, reachFor(n), 0.2, -1, Math.abs(wrapAngle(yaw - view)) * 1.2);
      if (piece.prop || (piece.placed && !st.world)) {
        const m = marks(n + 1, room, gap, 0.2);
        for (const mine of [n, n - 1]) if (mine >= 0) consider(rel(me, f, -m[mine][0], -m[mine][1]), yaw, 0, reachFor(n + 1), 0.2, mine, piece.placed ? 6 : 0);
      }
    }
  }
  tries.sort((a, b) => a.cost - b.cost);
  let best: Lineup | null = null, low = Infinity, looked = 0;
  const g = (p: XZ, h: number) => st.s.ground(p, h);
  for (const t of tries) {
    if (t.cost >= low || looked > 24) break;
    if (!W.free(t.eye, 0.4) || !W.reach(t.eye, t.mid)) continue;
    if (stall) {
      const f = yawForward(t.yaw), ok = (q: XZ, i: number) => W.free(q, 0.4) && dist(q, me) > 0.9 && t.spots.every((o, j) => j >= i || dist(o, q) > 0.8);
      t.spots.forEach((q, i) => { if (!ok(q, i)) { t.spots[i] = [[0.9, 0], [-0.8, 0], [1.2, 0.6], [1.2, -0.6]].map(([a, b]) => rel(q, f, a, b)).find((o) => ok(o, i)) ?? q; t.cost += 2; } });
    }
    if (!t.spots.every((q) => W.free(q, stall ? 0.4 : 0.5) && W.reach(t.mid, q))) continue;
    if (!stall && (!W.free(t.centre, 0.7) || !W.reach(me, t.centre))) continue;
    looked++;
    const subjects = [t.centre, ...t.spots], eye = g(t.eye, 1.7);
    const cost = t.cost + subjects.reduce((c, q) => c + W.clutter(t.eye, q) * 3 + (clearView(st, eye, g(q, 1.3)) ? 0 : 8), 0);
    if (cost < low) { low = cost; best = t; }
  }
  return best;
}

 
export const centreFor = (sites: Stage['s']['sites'], at: XZ): XZ => sites.nearby(at, 2.5, 4, 0.8);

export function curtain(st: Stage, people: Char[], piece: Setpiece, cheer: (i: number) => Anim) {
  if (st.world && piece.prop && !piece.placed && piece.facing === undefined) {
    const at = centreFor(st.s.sites, piece.at);
    if (st.world.standing(piece.prop, at)) piece = { ...piece, at, placed: st.prop(piece.prop, at), prop: undefined };
  }
  const shown = stage(st, people, piece, cheer);
  if (!shown && piece.prop && !piece.placed) st.prop(piece.prop, st.s.sites.nearby(piece.at, 2.5, 4, kit.yawTo(st.here, piece.at)), kit.yawTo(piece.at, st.here));
  return shown;
}

function stage(st: Stage, people: Char[], piece: Setpiece, cheer: (i: number) => Anim) {
  if (!mover(st.ctx).cameraShot || st.P.vehicle || st.d(piece.at) > 25) return null;
  const all = [...people, ...(piece.guests ?? []).filter((w) => st.get(w))];
  const L = lineup(st, piece, all.length, all.map((w) => st.get(w)?.at).filter((q): q is XZ => !!q));
  if (!L) return null;
  st.unload();
  const face = kit.yawTo(L.centre, L.eye);
  const moved = !!piece.placed && dist(L.centre, piece.at) > 0.1;
  if (piece.placed) {
    const o = piece.placed.o;
    if (!st.world) {
    o.position.set(L.centre[0], st.set.crowd.height(L.centre), L.centre[1]); o.rotation.y = face; rehome(o); }
  } else if (piece.prop && piece.facing !== undefined) st.prop(piece.prop, rel(L.mid, yawForward(L.yaw), 0.5, 0), face);
  else if (piece.prop) st.set.prop(piece.prop, L.centre, face);
  const d = dist(L.eye, L.mid), back: XZ = [(L.eye[0] - L.mid[0]) / d, (L.eye[1] - L.mid[1]) / d];
  const from = st.s.ground(L.eye, piece.facing !== undefined ? 1.9 : 1.6), at = st.s.ground(rel(L.mid, back, 0, d * 0.1), piece.facing !== undefined ? 1.35 : 1.05);
  let t = 0, rest: XZ | null = null, joined = false;
  const look: XZ = [(L.eye[0] * 2 + L.centre[0]) / 3, (L.eye[1] * 2 + L.centre[1]) / 3];
  if (!st.shoot({ from, at: () => at, fov: L.fov }, moved || (piece.prop && piece.facing === undefined) ? 0 : 1, (dt) => {
    t += dt;
    const k = (dt / 60) * clamp(1 - t / 12, 0, 1) * (piece.facing !== undefined ? 1.2 : 0.6);
    from.x += (at.x - from.x) * k; from.z += (at.z - from.z) * k;
    const v = st.P.velocity, still = Math.hypot(v.x, v.z) < 0.6;
    if (!rest && (still || t > 1.2)) rest = [st.here[0], st.here[1]];
    if (st.P.vehicle || (rest && st.d(rest) > 2.5)) { st.cut(0.6); return; }
    if (!joined && still && t > 0.3) { joined = true; st.emote(anim(st.ctx, 'clap', 'cheer'), 2.5, L.joined ? look : L.mid); }
  })) return null;
  const left = [...L.spots];
  const crew: Person[] = all.map((w, i) => {
    const p = st.get(w), a = p?.at ?? L.mid, q = left.reduce((m, o) => (dist(o, a) < dist(m, a) ? o : m));
    left.splice(left.indexOf(q), 1);
    if (!p) return st.enter(storyWho(w, st.ctx.services.characters), q, cheer(i), L.eye);
    st.send(p, q, cheer(i), L.eye, clamp(dist(p.at, q) / 2, 4.5, 8), true);
    return p;
  });
  return { mid: L.mid, ready: () => t > 5 || crew.every((p) => p.mode === 'stand') };
}

export { claimTable as saveTable } from './claim.ts';

export function handOver(st: Stage, item: Placed | undefined, to: Char, sound: string) {
  const p = st.get(to);
  if (item && !passOn(st, p, 'guitar', { lying: item })) item.remove(p ? () => p.at : undefined);
  st.sound(sound, 0.8, p?.at);
}

const TUBA: Record<string, Line> = {
  Junie: 'Junie: I came last? Fine, the tuba’s mine!',
  Arlo: 'Arlo: Last. I’m invoicing the club for this tuba.',
  Sal: 'Sal: Last again. I should stop suggesting the tuba.',
  Chip: 'Chip: Last place! I’ll carry the tuba. Great for networking.',
};

export function lastPlace(st: Stage, racers: Char[], to: XZ): { who: Char; line: Line } | null {
  let last: { who: Char; line: Line } | null = null, far = -1;
  for (const who of racers) {
    const p = st.get(who), line = p && TUBA[p.who.name];
    if (p && line && dist(p.at, to) > far) { far = dist(p.at, to); last = { who, line }; }
  }
  return last;
}
