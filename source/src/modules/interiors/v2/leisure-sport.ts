import { yawFromDir } from '../../../core/geo.ts';
import { clamp, inset, type Rect } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import { Frame, Room, type Dir, type Piece } from './leisure-kit.ts';
import type { Floor, Laid } from './pass.ts';

interface Court { F: Frame; u: number; v: number; L: number; B: number; half: boolean }

function courts(F: Frame, v0 = 0, u0 = 0): Court[] {
  const D = F.D - v0, W = F.W - u0, out: Court[] = [];
  if (D >= 17 && W >= 11) {
    const L = clamp(D - 5, 14, 28.6), B = Math.min(15.2, L * 0.56, W - 3);
    const n = clamp(Math.floor((W - 1) / (B + 2.5)), 1, 4), along = D > 2 * (L + 4) ? 2 : 1;
    for (let j = 0; j < along; j++) for (let i = 0; i < n; i++) out.push({ F, u: u0 + (W * (i + 0.5)) / n, v: v0 + (D * (j + 0.5)) / along, L, B, half: false });
  } else if (D >= 10 && W >= 10) {
    const L = Math.min(D - 2.5, 14), B = Math.min(W - 2.5, 15);
    out.push({ F, u: W / 2, v: v0 + 1.2 + L / 2, L, B, half: true });
  }
  return out;
}
const worth = (l: Court[]) => l.reduce((s, c) => s + (c.half ? 0.4 : 1) * Math.min(1, (c.L * c.B) / 300), 0);

export function courtPlan(b: Rect): Court[] {
  const a = courts(new Frame(b, [0, 1])), c = courts(new Frame(b, [1, 0]));
  return worth(c) > worth(a) ? c : a;
}

export function gymnasium(f: Floor, r: PRoom): Laid | undefined {
  const R = new Room(f, r, 1.4), team = Math.floor(R.R() * 4);
  let list = courtPlan(r.inner);
  if (!list.length) return undefined;
  if (R.has.has('bleachers') && !list[0].half) {
    const kept = courts(list[0].F, 0, 3.2);
    if (kept.length === list.length && kept[0].B >= list[0].B * 0.85 && !kept[0].half) list = kept;
  }
  if (R.asks(/^stage/) && list.length === 1 && !list[0].half && list[0].F.D > 20) stage: {
    const F = R.facing((G) => (G.D > G.W ? 10 : 0));
    for (const w of [Math.min(F.W * 0.5, 10), 6, 4.5]) for (const k of [0, 1.5, -1.5, 3, -3, 4.5, -4.5]) {
      const c = F.W / 2 + k;
      if (c - w / 2 < 0.3 || c + w / 2 > F.W - 0.3) continue;
      if (R.one(R.put(F, R.own('dais', w, 0.6, 3.0), c, 1.6, 0, { tint: 2 }))) {
        R.add(R.put(F, R.own('drapes', w, Math.min(r.h - 0.8, 3.4), 0.5, true), c, 0.35, 0, { y: 0.6 }));
        list = courts(F, 3.0);
        break stage;
      }
    }
  }
  const hoop = R.get('hoop', 'basketball_hoop', 'furn_com_basketball_hoop'), tall = r.h >= hoop.h + 0.3;
  const top = Math.min(3.95, r.h - 0.15), bw = top < 3.6 ? 1.4 : 1.8;
  const floors: Rect[] = [];
  let hoops = 0;
  for (const C of list) {
    const { F, B } = C, k = Math.min(1, B / 15.2, (C.half ? C.L * 2 : C.L) / 25), sides = C.half ? [-1] : [-1, 1];
    const face = (s: number): Dir => (s < 0 ? 0 : 2);
    const rim = (s: number, L: number, v: number) => v + s * (L / 2 - 1.6 * k);
    const centre = (s: number, L: number, v: number) => v + s * (L / 2 + hoop.d * 0.1);
    const post = (s: number, u: number, L: number, v: number) => F.box(u - 0.7, v + s * L / 2, u + 0.7, centre(s, L, v) + s * hoop.d / 2);
    const inside = (u: number, L: number, v: number) => u - B / 2 > 0.5 && u + B / 2 < F.W - 0.5 && v - L / 2 > 0.3 && v + L / 2 < F.D - 0.3;
    const mount = (s: number, u: number, L: number, v: number) => {
      const w = R.wallAt(F, u, face(s), v);
      if (!w || Math.abs(rim(s, L, v) - w.v) > 5.5) return null;
      return R.clear(w.s, top - 1.2, top, 0.1).some(([p, q]) => w.t - bw / 2 >= p && w.t + bw / 2 <= q) ? w : null;
    };
    const shifts = list.filter((q) => q.v === C.v).length > 1 ? [0, 0.8, -0.8] : [0, 1, -1, 2, -2, 3, -3];
    let best = { u: C.u, v: C.v, L: C.L, score: -Infinity, portable: false };
    for (const cut of [0, 1.5, 3]) for (const du of shifts) for (const dv of [0, 1, -1, 2, -2]) {
      const u = C.u + du, v = C.v + dv, L = C.L - cut;
      if ((cut && L < 14) || !inside(u, L, v)) continue;
      const portable = tall && !C.half && sides.every((s) => R.free(post(s, u, L, v)));
      const score = (portable ? 10 : sides.filter((s) => mount(s, u, L, v)).length * 2) - cut * 0.3 - Math.abs(du) * 0.2 - Math.abs(dv) * 0.2;
      if (score > best.score) best = { u, v, L, score, portable };
    }
    const { u, v, L } = best;
    for (const s of sides) {
      if (best.portable) {
        R.items.push(R.put(F, hoop, u, centre(s, L, v), face(s)));
        R.taken.push(post(s, u, L, v));
      } else {
        const w = mount(s, u, L, v), d = w ? Math.abs(rim(s, L, v) - w.v) + 0.22 : 1.4;
        R.add(R.put(F, R.own(w ? 'board' : 'hungboard', bw, top, d, true), u, rim(s, L, v) + s * (d / 2 - 0.22), face(s), { tint: team }));
        if (w) R.claim(w.s.at(w.t), bw / 2 + 0.3);
      }
      hoops++;
    }
    if (C.half) R.add(R.put(F, R.own('halfcourt', L * 2, 0.01, B, true), u, v + L / 2, 1, { tint: team }));
    else R.add(R.put(F, R.own('court', L, 0.01, B, true), u, v, 1, { tint: team }));
    floors.push(F.box(u - B / 2, v - L / 2, u + B / 2, v + L / 2));
    Object.assign(C, { u, v, L });
  }
  if (!hoops) return undefined;
  R.taken.push(...floors.map((q) => inset(q, -0.8)));
  const F = list[0].F, flanks = R.sides.filter((s) => Math.abs(s.n[0] * F.n[0] + s.n[1] * F.n[1]) < 0.1), backs = R.sides.filter((s) => !flanks.includes(s));
  const mid = F.at(F.W / 2, F.D / 2);

  const bl = R.get('bleachers', 'bleachers', 'furn_com_bleachers');
  if ((R.has.has('bleachers') || (!R.has.size && r.area > 400)) && bl.h < r.h - 0.5) {
    let got = 0;
    for (const s of [...flanks, ...backs].sort((p, q) => q.len - p.len)) {
      if (got) break;
      for (let t = s.len / 2 - bl.w * 1.5; t < s.len; t += bl.w) if (got < 3 && t > bl.w / 2 && t < s.len - bl.w / 2 && R.clear(s, 0, 2).some(([p, q]) => t - bl.w / 2 >= p && t + bl.w / 2 <= q) && R.one(R.make(bl, s.at(t, bl.d / 2 + 0.15), s.n))) got++;
    }
    if (!got && !R.against(bl, mid, { front: 0.3, windows: true })) R.against(R.built('bleachers', 6, 1.2, 1.8), mid, { front: 0.3, windows: true });
  }
  const bench = R.get('bench');
  for (const s of [-1, 1]) R.against(bench, F.at(s < 0 ? 0 : F.W, F.D / 2 + s * 3), { front: 0.4, windows: true });
  if (R.has.has('floor_mat')) R.against(R.built('crash_pad', 3, 0.12, 2), F.at(F.W, 3), { front: 0.2, windows: true });
  R.against(R.own('balls', 1.2, 1.1, 0.45), F.at(1, 1), { front: 0.5 });
  if (R.has.has('lockers')) R.against(R.get('lockers'), R.door?.at);
  const sp = R.has.has('speaker') ? R.extra('furn_util_speaker', 'speaker') : null;
  if (sp) R.against(sp, F.at(F.W, F.D));

  const sb = R.extra('furn_com_scoreboard', 'scoreboard') ?? R.own('score', 3, 1.8, 0.2, true), k = Math.min(1, (r.h - 2.3) / sb.h);
  if (k > 0.45) {
    const o = { w: sb.w * k, h: sb.h * k }, y = Math.min(r.h - o.h - 0.2, r.h > 6 ? 3.4 : 2.2);
    let hung = false;
    for (const s of [...flanks, ...backs].sort((p, q) => q.len - p.len)) for (const q of [0.5, 0.35, 0.65, 0.2, 0.8]) if (!hung && R.hang(s, sb, s.len * q, y, o)) hung = true;
  }
  if (r.h >= 5 && (R.has.has('banner') || r.area > 400)) {
    const pen = R.own('pennant', 1.3, 2.2, 0.1, true), y = Math.min(r.h - 2.8, 3.6);
    let n = 0;
    for (const s of R.sides) for (const [p, q] of R.clear(s, y, y + 2.3, 1)) for (let t = p + 1.5; t < q - 1 && n < 10; t += 5) if (R.hang(s, pen, t, y, { tint: team * 4 + (n % 4) })) n++;
  }
  if (R.asks(/^(tv|display_screen)$/)) { const tv = R.get('wall_tv'); for (const s of flanks) if (R.hang(s, tv, s.len * 0.3)) break; }

  for (const C of list.slice(0, 3)) {
    const at = C.F.at(C.u + 1.5, C.v - C.L / 2 + 5);
    const n = C.F.dir(2);
    R.npcs.push({ x: at[0], z: at[1], yaw: yawFromDir(n[0], n[1]), role: 'guest', room: r.i });
  }
  return R.done();
}

export function boxing(f: Floor, r: PRoom): Laid | undefined {
  const R = new Room(f, r, 1.8);
  const F = new Frame(r.inner, r.inner.x1 - r.inner.x0 > r.inner.z1 - r.inner.z0 ? [1, 0] : [0, 1]);
  const size = Math.min(6, Math.min(F.W, F.D) - 6);
  if (size < 4) return undefined;
  const ring = R.own('ring', size, 2.1, size);
  let at: [number, number] | null = null;
  for (const [a, b] of [[0, 0], [0, 0.15], [0, -0.15], [0.15, 0], [-0.15, 0], [0, 0.25], [0, -0.25]]) if (!at && R.one(R.put(F, ring, F.W * (0.5 + a), F.D * (0.5 + b), 0))) at = [F.W * (0.5 + a), F.D * (0.5 + b)];
  if (!at) return undefined;
  R.walks(1.4, R.taken.slice());
  const bags = R.own('bags', 5.6, 2.7, 1.0);
  bags.def.parts = [[-2.74, 0, 0.2, 2.7, 1], [2.74, 0, 0.2, 2.7, 1], [-1.87, 0, 0.4, 1.8, 0.4], [0, 0, 0.4, 1.8, 0.4], [1.87, 0, 0.4, 1.8, 0.4]];
  let n = 0;
  for (const v of [at[1] + size / 2 + 3.5, at[1] - size / 2 - 3.5, at[1] + size / 2 + 7, at[1] - size / 2 - 7]) for (const u of [F.W * 0.3, F.W * 0.7, F.W / 2]) if (n < 4 && R.one(R.put(F, bags, u, v, 0), 1.8)) n++;
  for (const u of [at[0] - size / 2 - 3.5, at[0] + size / 2 + 3.5]) if (n < 4 && R.one(R.put(F, bags, u, at[1], 1), 1.8)) n++;
  const row = (p: Piece, count: number, goal: [number, number]) => { for (let i = 0; i < count; i++) R.against(p, F.at(...goal), { gap: 0.5, front: 1.0 }); };
  if (!R.has.size || R.has.has('treadmill')) row(R.get('treadmill', 'treadmill', 'furn_com_treadmill'), 4, [F.W / 2, 0]);
  if (!R.has.size || R.has.has('dumbbell_rack')) row(R.get('weights', 'dumbbell_rack', 'furn_com_dumbbell_rack'), 2, [0, F.D / 2]);
  if (R.has.has('weight_machine')) { row(R.get('squat_rack', 'weight_machine', 'furn_hd_sport_chest_press'), 2, [F.W, F.D / 2]); row(R.get('squat_rack', 'weight_machine', 'furn_hd_sport_lat_pulldown'), 2, [F.W, F.D * 0.8]); }
  row(R.get('weight_bench', 'weight_bench', 'furn_util_weight_bench'), 2, [0, F.D * 0.2]);
  row(R.get('bench'), 2, [F.W / 2, F.D]);
  const kit = [R.get('treadmill', 'treadmill', 'furn_com_treadmill'), R.get('exercise_bike', 'exercise_bike', 'furn_com_exercise_bike'), R.get('weight_bench', 'weight_bench', 'furn_util_weight_bench'), R.get('squat_rack', 'weight_machine', 'furn_hd_sport_chest_press')];
  let more = 0;
  for (let v = 3; v < F.D - 2; v += 4) for (let u = 3; u < F.W - 2; u += 2.6) if (more < (R.low ? 6 : 14) && R.one(R.put(F, kit[Math.floor(v / 4) % kit.length], u, v, 0), 1.3)) more++;
  R.spread(() => R.get('art'), 6, 4);
  R.stand(F.at(at[0] + size / 2 + 1.2, at[1]), F.dir(3));
  R.stand(F.at(at[0] - size / 2 - 1.2, at[1] + 1), F.dir(1));
  return R.done();
}
