import type { XZ } from '../../../core/data.ts';
import type { Item } from '../furnish.ts';
import { clamp, inset, overlaps } from '../geom.ts';
import { clearAt, type Side } from '../looks/site.ts';
import type { PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';
import { ART, foot, type Made } from './tpl-f-kit.ts';
import { SHOWS } from './tpl-leisure-tpl-signs.ts';
import { GEAR, gearSrc, type Gear } from './wide-play-games.ts';
import { count, coverOf, nameOf, recorded, wordsOf, type Space } from './wide-play-room.ts';

export type Rec = 'games' | 'gym' | 'hall';

const gear = (R: Space, g: Gear, size?: [number, number, number], tint?: number): Made => {
  const [w0, h0, d0, solid] = GEAR[g], [w, h, d] = size ?? [w0, h0, d0];
  return { kind: 'custom', src: gearSrc(g), x: 0, z: 0, y: 0, yaw: 0, w, h, d, solid: !!solid, tint: tint ?? (R.seed % 89) + R.items.length, room: 0, top: h };
};

const TABLE = /^(pool_table|ping_pong) |foosball/;
const MACHINE = /^(treadmill|exercise_bike|squat_rack|weights|weight_bench|machine) /;
const ODD = /axe|escape|bowling|laser|karaoke|casino|slot|video gaming|gaming|vr\b|virtual|golf|simulat|kids|child|family|toy|play ?room|trampoline|climb/;

export function recOf(f: Floor, r: PRoom): Rec | undefined {
  const s = r.src;
  if (r.kind === 'hall') return f.opts.modelOf && s.unit && !s.home && !s.space && !Array.isArray(s.furniture) && r.area >= 4 ? 'hall' : undefined;
  if (r.kind !== 'game_room' && r.kind !== 'fitness') return undefined;
  if (!f.opts.modelOf || s.home || s.unit || s.space || r.look || Array.isArray(s.furniture) || s.furnishingSet || f.opts.local?.(r).length) return undefined;
  const w = wordsOf(f, r);
  if (r.kind === 'game_room') return s.kind === 'game_room' && !ODD.test(w) && !recorded(r, /toy|net|bowling|balcony/) && !/arcade/.test(w) && f.L.kind !== 'bar' && r.area >= 18 && r.area <= 400 ? 'games' : undefined;
  return s.kind === 'fitness_room' && !/yoga|pilates|cycle|spin|box|martial|dojo|karate|therapy|rehab|wheelchair|adapted|group|stretch|throw|golf|climb|crossfit|interval/.test(w) && !recorded(r, /yoga|net|mat$|wrestling/) && r.area >= 18 && r.area <= 600 ? 'gym' : undefined;
}

const places = (l: Item[]) => l.reduce((n, i) => n + (i.kind === 'sofa' ? 3 : i.kind === 'bench' ? 2 : i.seat ? 1 : 0), 0);
const games = (l: Item[]) => l.filter((i) => TABLE.test(nameOf(i))).length + Math.ceil(l.filter((i) => i.kind === 'arcade').length / 4);
const machines = (l: Item[]) => count(l, MACHINE);
const upTo = (most: number, least: number, v: number) => Math.min(most, Math.max(least, Math.floor(v)));

export function recSound(k: Rec, r: PRoom, l: Item[]) {
  const A = r.area;
  switch (k) {
    case 'games': return games(l) >= upTo(4, 1, A / 50) && places(l) >= upTo(12, 3, A / 11) && coverOf(l, A) >= 0.1;
    case 'gym': return machines(l) >= upTo(24, 3, A / 15);
    case 'hall': return Math.min(r.inner.x1 - r.inner.x0, r.inner.z1 - r.inner.z0) >= 1 && coverOf(l, A) < 0.12 && (A < 6 || l.length > 0);
    default: { const never: never = k; return never; }
  }
}

const ahead = (i: Item, b: number, a = 0): XZ => { const fx = -Math.sin(i.yaw), fz = -Math.cos(i.yaw); return [i.x + fx * b + fz * a, i.z + fz * b - fx * a]; };
const dirOf = (yaw: number): XZ => [-Math.sin(yaw), -Math.cos(yaw)];
const clone = (i: Item | undefined): Made | null => (i?.model ? { ...i, x: 0, z: 0, top: i.h } : null);

function clearAround(R: Space, i: Item, by: number) { R.hold(inset(foot(i), -by)); }

function openSpot(R: Space, w: number, d: number, gap: number): { p: XZ; yaw: number } | null {
  const b = R.r.box, step = clamp(Math.sqrt(R.r.area) / 14, 0.5, 1);
  const others = R.all().filter((i) => i.y < 0.3 && i.h > 0.3);
  let best: { p: XZ; yaw: number } | null = null, top = -1;
  for (let x = b.x0 + 1; x < b.x1 - 1; x += step) for (let z = b.z0 + 1; z < b.z1 - 1; z += step) for (const yaw of [0, Math.PI / 2]) {
    if (!R.free(foot({ x, z, w, d, yaw }), gap, 0.6, false)) continue;
    const near = others.reduce((m, i) => Math.min(m, Math.hypot(i.x - x, i.z - z)), 9);
    if (near > top) { top = near; best = { p: [x, z], yaw }; }
  }
  return best;
}

function cardTable(R: Space) {
  const s = openSpot(R, 2.1, 2.1, 0.3);
  if (!s) return false;
  const t = R.put(R.model('sc_dorm_round_table', 'round_table', 0.74) ?? 'smallTable', s.p, dirOf(s.yaw), { gap: 0.5 });
  if (!t) return false;
  const chair = R.model('uiuc_intermezzo_chair', 'chair') ?? R.get('plyChair');
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2, [dx, dz] = dirOf(t.yaw + a), q = t.w / 2 + 0.22;
    R.put(chair, [t.x + dx * q, t.z + dz * q], [-dx, -dz], { gap: -0.1 });
  }
  R.onto(t, gear(R, 'board'));
  return true;
}

function lounge(R: Space, sofa: Made | null) {
  if (!sofa) return false;
  const tries: { s: Side; t: number; k: number }[] = [];
  for (const s of R.sides) for (let t = 1.6; t <= s.len - 1.6; t += 0.6) {
    if (!clearAt(s.w, t, 1.3, 0, 2.2)) continue;
    const yaw = Math.atan2(-s.n[0], -s.n[1]), c = s.at(t, 1.75);
    if (R.free(foot({ x: c[0], z: c[1], w: 2.8, d: 3.3, yaw }), 0.1, 0.02, false) && R.bare(s, t, 0.9, 1, 2)) tries.push({ s, t, k: Math.min(t, s.len - t) });
  }
  tries.sort((a, b) => a.k - b.k);
  for (const { s, t } of tries.slice(0, 6)) {
    const seat = R.put(sofa, s.at(t, 3.0), [-s.n[0], -s.n[1]], { gap: 0.1 });
    if (!seat) continue;
    R.put(gear(R, 'media'), s.at(t, 0.26), s.n, { gap: 0, edge: 0 });
    R.hangOn(s, t, gear(R, 'screen', undefined, SHOWS.game), 1.05);
    const c = R.put(R.model('sc_dorm_coffee_table', 'coffee_table', 0.45) ?? 'coffee', s.at(t, 1.95), [-s.n[0], -s.n[1]], { gap: 0 });
    const top = R.model('hd_clutter_living_coffee_table');
    if (c && top) R.onto(c, top);
    const rug = R.get('rug'), m = s.at(t, 2.0);
    if (rug) R.put(rug, m, s.n);
    return true;
  }
  return false;
}

function gameRoom(R: Space) {
  const A = R.r.area, was = R.kept, narrow = Math.min(R.W, R.D) < 5;
  R.low = 1.15;
  R.keepWays();
  for (const i of was) if (TABLE.test(nameOf(i))) clearAround(R, i, 0.9);
  const sofa = clone(was.find((i) => i.kind === 'sofa' && i.w > 1.6 && i.w < 2.6)) ?? R.get('couch');
  const wantGames = upTo(4, 1, A / 50);
  for (let n = games(was), i = 0; n < wantGames && i < 4; i++) {
    const m = (i + R.seed) % 2 ? R.model('com_foosball', 'pool_table') : clone(was.find((q) => q.kind === 'ping_pong')) ?? R.model('util_ping_pong_table', 'ping_pong');
    if (!m) break;
    const s = openSpot(R, m.w, m.d, 0.9), got = s && R.put(m, s.p, dirOf(s.yaw), { gap: 0.9, edge: 0.9 });
    if (!got) break;
    clearAround(R, got, 0.9); n++;
  }
  const want = upTo(12, 3, A / 11);
  if (!narrow && (!was.some((i) => i.kind === 'tv' || i.kind === 'wall_tv') || A > 120)) lounge(R, sofa);
  const old = was.find((i) => i.kind === 'sofa');
  if (old && !was.some((i) => i.kind === 'coffee_table')) {
    const c = R.put(R.model('sc_dorm_coffee_table', 'coffee_table', 0.45) ?? 'coffee', ahead(old, old.d / 2 + 0.7), dirOf(old.yaw), { gap: 0.05 });
    const top = R.model('hd_clutter_living_board_games');
    if (c && top) R.onto(c, top);
  }
  for (let i = 0; i < (A > 120 ? 2 : 1) && places(R.all()) < want; i++) if (!cardTable(R)) break;
  if (!narrow && places(R.all()) < want) R.wall(sofa, { front: 0.9, gap: 0.4 });
  for (let i = 0; i < 2 && places(R.all()) < want; i++) if (!R.wall('lounge', { front: 0.6, gap: 0.2 })) break;
  if (A > 40) R.wall(gear(R, 'shelf'), { front: 0.6, gap: 0.2 });
  const pool = was.find((i) => i.kind === 'pool_table' && !/foosball/.test(nameOf(i)));
  if (pool) R.hang(gear(R, 'cues'), [pool.x, pool.z], 0.5);
  const dart = R.model('com_dartboard', 'custom');
  if (dart && A > 35) R.hang(dart, R.P(R.W / 2, R.D * 0.7), 1.5);
  const set = ['bar_night_street', 'home_canyon', 'academic_nebula', 'bar_live_music', 'home_lake_dusk', 'academic_star_chart'];
  R.line(() => R.fresh(set, 1), 4, clamp(Math.round(A / 35), 1, 4));
}

function gymRoom(R: Space) {
  const A = R.r.area, was = R.kept, weights = /weight|strength/.test(wordsOf(R.f, R.r));
  R.keepWays();
  const want = upTo(24, 3, A / 15), target = Math.min(upTo(28, 4, A / 12), machines(was) + 8);
  const own = was.filter((i) => MACHINE.test(nameOf(i)) && i.model && i.kind !== 'machine');
  const stock: [string, string][] = weights
    ? [['com_dumbbell_rack', 'weights'], ['com_weight_bench', 'weight_bench'], ['hd_sport_leg_press', 'squat_rack'], ['util_weight_bench', 'weight_bench']]
    : [['com_treadmill', 'treadmill'], ['com_dumbbell_rack', 'weights'], ['com_exercise_bike', 'exercise_bike'], ['hd_sport_leg_press', 'squat_rack'], ['com_rowing_machine', 'exercise_bike']];
  const list = [...new Map(own.map((i) => [i.model, clone(i)!])).values()];
  for (const [id, kind] of stock) { const m = R.model(id, kind); if (m && list.length < 5 && !list.some((q) => q.model === m.model)) list.push(m); }
  let n = machines(was);
  const used = new Map<string, number>();
  for (let i = 0, miss = 0; n < target && miss < list.length && i < 20; i++) {
    const m = list[(i + R.seed) % list.length], key = m.model!;
    if ((used.get(key) ?? 0) >= 3) { miss++; continue; }
    let got: Made | null = null;
    for (const o of R.all()) {
      if (got || o.model !== m.model) continue;
      for (const s of [1, -1]) got ??= R.put(m, ahead(o, 0, s * (m.w + 0.6)), dirOf(o.yaw), { gap: 0.45, edge: 0.2 });
    }
    got ??= m.kind === 'weights' || m.d < 1.3 ? R.wall(m, { front: 0.9, gap: 0.5, off: 0.15 }) : R.anywhere(m, dirOf(own[0]?.yaw ?? 0), 0.7, 0.6) ?? R.wall(m, { front: 0.8, gap: 0.5, off: 0.3 });
    if (got) { n++; miss = 0; used.set(key, (used.get(key) ?? 0) + 1); } else miss++;
  }
  if (n < want) return;
  if (A > 30) R.wall(gear(R, 'bells'), { front: 0.7, gap: 0.3 });
  if (A > 50) R.wall(gear(R, 'mats'), { front: 0.5, gap: 0.2 });
  if (!was.some((i) => /tv/.test(i.kind)) && R.r.h > 2.6) R.hang(gear(R, 'screen', [1.3, 0.73, 0.06], SHOWS.workout), R.P(0, 0), Math.min(1.7, R.r.h - 0.9));
}

function hallway(R: Space) {
  if (R.W > R.D) R.face([R.n[1], -R.n[0]]);
  const A = R.r.area;
  R.low = 1.2;
  if (R.D > 3 && R.W > 1.1 && R.W <= 2.2 && R.D > R.W * 2 && A < R.W * R.D * 1.25) R.at(gear(R, 'runner', [Math.min(0.9, R.W - 0.5), 0.01, Math.min(6, R.D - 1.4)]), 0, R.D / 2, 0, 1);
  if (R.W >= 1.7) R.wall(gear(R, 'console'), { front: 0.9, gap: 0.2 });
  const set = ['home_lake_dusk', 'home_cove', 'home_cranes', 'home_monstera', ...ART.calm.slice(0, 1)];
  R.line(() => R.fresh(set, 0.6), 3, clamp(Math.round(A / 5), 1, 3));
  if (!R.items.some((i) => i.kind === 'art')) R.hang(gear(R, 'hooks'), R.entry, 0.95);
}

export function mendRec(R: Space, k: Rec) {
  if (k === 'games') gameRoom(R); else if (k === 'gym') gymRoom(R); else hallway(R);
  return (p: { x: number; z: number; role: string }) => p.role === 'sit' || !R.items.some((i) => i.solid && overlaps(inset(foot(i), -0.2), { x0: p.x, x1: p.x, z0: p.z, z1: p.z }));
}
