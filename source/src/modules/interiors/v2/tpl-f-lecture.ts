import type { XZ } from '../../../core/data.ts';
import { approach } from '../gen/ease-clear.ts';
import { inwardOf } from '../gen/spacing.ts';
import { Ways } from '../gen/trades-ways.ts';
import { clamp, overlaps, rArea, rectOf, type Rect } from '../geom.ts';
import type { Side } from '../looks/site.ts';
import { foot, type Made, type Room } from './tpl-f-kit.ts';

const AISLE = 1.2, PER = 4;
const MOST = 80;
const RISERS = [0x4a4f5c, 0x5c4644, 0x4c5650];

interface Slot { u: number; v: number; row: number; box: Rect }
interface Scheme { n: XZ; front: number; pitch: number; slots: Slot[]; bias: number; score: number; rear: boolean }

const fit = (seats: number, want: number) => (Math.min(seats, want * 0.8) / want) * 12 + (Math.min(seats, want) / want) * 4 + (seats >= want * 0.72 ? 2 : 0);
const sq = ([x, z]: XZ, k: number): Rect => ({ x0: x - k, x1: x + k, z0: z - k, z1: z + k });
const listed = (R: Room, re: RegExp) => Array.isArray(R.r.src.furnishings) && R.r.src.furnishings.some((q) => re.test(q?.item ?? ''));

const frontWalls = (R: Room) => R.sides.filter((s) => s.n[0] * R.n[0] + s.n[1] * R.n[1] > 0.95 && Math.abs(R.UV(s.at(s.len / 2))[1]) < 1.6);

function longestClear(R: Room, walls: Side[]) {
  let best = 0;
  for (const s of walls) {
    let t = 0;
    for (const c of [...s.w.cuts].sort((a, b) => a.t0 - b.t0)) { best = Math.max(best, c.t0 - t); t = Math.max(t, c.t1); }
    best = Math.max(best, s.len - t);
  }
  return best;
}

export function lecture(R: Room) {
  const r = R.r, p = R.f.plan;
  if (Math.min(R.W, R.D) < 4.5) return;
  const want = r.src.capacity && r.src.capacity > 0 ? r.src.capacity : Math.round(r.area / 1.4);
  const doors = r.doors.filter((d) => d.kind !== 'window');
  const ways: XZ[] = [];
  for (const d of doors) {
    const n = inwardOf(d, r.i), k = p.nearest(d.at[0] + n[0] * 0.45, d.at[1] + n[1] * 0.45, 1.2, (q) => p.cellRoom[q] === r.i && !!p.reach[q]);
    if (k >= 0) ways.push(p.pt(k));
  }
  const hard: Rect[] = doors.flatMap((d) => [approach(d, r.i, d.gap + 1.1, 0.05, 2.4), ...(d.kind === 'open' && d.w > 4 ? [] : [approach(d, r.i, d.gap + 1.9, 0.2, 1.2)])]);
  for (const e of p.exits) if (e.door.a === r.i) { ways.push(e.spot); hard.push(sq(e.spot, 0.8)); }
  for (const l of p.links) if (l.room === r.i) { ways.push(l.spot); hard.push(sq(l.spot, 0.9), sq(l.at, 1.6)); }
  for (const k of R.f.keep) if (p.roomAt(k[0], k[1]) === r.i) { ways.push(k); hard.push(sq(k, 0.4)); }
  hard.push(...ways.map((q) => sq(q, 0.45)));
  R.clearOnly(hard);

  const demo = listed(R, /lab_bench/), most = Math.min(MOST, Math.ceil((want * 1.04) / PER));
  const irregular = rArea(r.inner) < r.area * 0.97;
  let seat = R.get(r.kind === 'theater' ? 'hallSeats' : 'seats');
  if (!seat) return;

  const plan = (m: Made) => {
    const sw = m.w, all: Scheme[] = [];
    for (const n of [[1, 0], [-1, 0], [0, 1], [0, -1]] as XZ[]) {
      R.face(n);
      const { W, D } = R;
      if (D < 5.5 || W > D * 2.8 || D > W * 3.2) continue;
      const outer = rectOf([R.UV([r.box.x0, r.box.z0]), R.UV([r.box.x1, r.box.z1])]);
      const lo = irregular ? Math.max(outer.x0, -W / 2 - sw * 3) : -W / 2, hi = irregular ? Math.min(outer.x1, W / 2 + sw * 3) : W / 2;
      const tail = irregular ? Math.min(outer.z1, D + 8) : D;
      const at = doors.map((d) => R.UV(d.at)), clear = longestClear(R, frontWalls(R));
      const onFront = at.filter((q) => q[1] < 0.5 && Math.abs(q[0]) < W * 0.35).length;
      const bias = (Math.min(clear, 6) / 6) * 3 - onFront * 3 - Math.abs(Math.log(D / W / 1.1)) * 1.5;
      for (const tight of [0, 1, 2]) {
        const pitch = tight === 2 ? Math.max(0.9, m.d + 0.02) : Math.max(0.95, m.d + 0.07);
        const front = [clamp(D * 0.27, 3, 4.5), clamp(D * 0.22, 2.5, 3.4), clamp(D * 0.2, 2.2, 3)][tight] + (demo ? 0.8 : 0);
        const behind = at.some((q) => q[1] > D - 0.5), end = (irregular && !behind ? tail : D) - (behind ? [1.3, 1.2, 0.1][tight] : [1.1, 0.1, 0.05][tight]);
        const rows = Math.floor((end - front) / pitch);
        if (rows < 2) continue;
        const sideDoor = (left: boolean) => at.some((q) => q[1] > front - 1 && (left ? q[0] < -W / 2 + 0.5 : q[0] > W / 2 - 0.5));
        const eL = sideDoor(true) ? AISLE : 0.1, eR = sideDoor(false) ? AISLE : 0.1;
        const rear = at.some((q) => q[1] > front + (D - front) * 0.5);
        for (const [L, Rt, inner, cost] of [[eL, eR, 1, 0], [AISLE, AISLE, 0, 0.1], [AISLE, eR, 0, 0.4], [eL, AISLE, 0, 0.4]]) {
          const span = W - L - Rt;
          let blocks = Math.max(inner ? 2 : 1, Math.ceil((span + AISLE) / (4 * sw + AISLE)));
          let k = Math.floor((span - (blocks - 1) * AISLE) / sw);
          if (k < blocks) { blocks = Math.max(1, k); k = Math.floor((span - (blocks - 1) * AISLE) / sw); }
          if (k < 1) continue;
          const used = k * sw + (blocks - 1) * AISLE, u0 = -W / 2 + L + (span - used) / 2, cols: number[] = [];
          let u = u0;
          for (let b = 0; b < blocks; b++, u += AISLE) for (let i = 0, c = Math.floor(k / blocks) + (b < k % blocks ? 1 : 0); i < c; i++, u += sw) cols.push(u + sw / 2);
          if (irregular) {
            for (let c = u0 - (L > 1 ? AISLE : 0) - sw / 2; c - sw / 2 > lo; c -= sw) cols.push(c);
            for (let c = u0 + used + (Rt > 1 ? AISLE : 0) + sw / 2; c + sw / 2 < hi; c += sw) cols.push(c);
          }
          const slots: Slot[] = [];
          for (let j = 0; j < rows; j++) for (const c of cols) {
            const v = front + (j + 0.5) * pitch, box = R.box(c - sw / 2, v - pitch / 2, c + sw / 2, v + pitch / 2);
            if (hard.some((q) => overlaps(q, box))) continue;
            if ((Math.abs(c) + sw / 2 > W / 2 || v + pitch / 2 > D) && !R.inside(box, 0.2)) continue;
            slots.push({ u: c, v, row: j, box });
          }
          const b = bias - (rear ? 1.6 : 0) - [0, 0.5, 1.6][tight] - cost;
          all.push({ n, front, pitch, slots, bias: b, score: fit(slots.length * PER, want) + b, rear });
        }
      }
    }
    return all.sort((a, b) => b.score - a.score);
  };

  let all = plan(seat);
  if (seat.src !== 'com_auditorium_seats' && Math.max(0, ...all.map((s) => s.slots.length)) * PER < want * 0.8) {
    const slim = R.get('hallSeats');
    if (slim) { const alt = plan(slim); if (alt[0] && (!all[0] || alt[0].score > all[0].score + 0.5)) { seat = slim; all = alt; } }
  }

  let best: Scheme | null = null, way: Ways | null = null;
  const tried = new Map<string, number>();
  for (const S of all) {
    if (best && S.score <= best.score) break;
    const key = S.n.join(), k = tried.get(key) ?? 0;
    if (k >= 3) continue;
    tried.set(key, k + 1);
    R.face(S.n);
    const w = new Ways(p, r, [...ways, R.P(0, 1.2)], 0.36), kept: Slot[] = [];
    for (const q of S.slots) {
      if (kept.length >= most) break;
      if (w.allows([q.box])) { w.stand([q.box]); kept.push(q); }
    }
    const sc = fit(kept.length * PER, want) + S.bias;
    if (!best || sc > best.score) { best = { ...S, slots: kept, score: sc }; way = w; }
  }
  if (!best || !way || best.slots.length < 3) return;
  const S = best, W2 = way;
  R.face(S.n);

  const walls = frontWalls(R), onFront = (s: Side) => walls.includes(s);
  const board = R.get(listed(R, /whiteboard/) && !listed(R, /chalkboard/) ? 'notes' : 'chalk');
  const sc = R.get('screen');
  let screen: Made | null = null;
  if (sc) for (const k of [1, 0.8, 0.65]) {
    const h = Math.min(r.h - 1.35, clamp(R.W * 0.22, 1.6, 3.4), Math.max(1.4, (longestClear(R, walls) - 3.2) / 1.43)) * k, w = h * 1.43;
    if (h < 1.1) break;
    screen = R.hang({ ...sc, w, h }, R.P(0, 0), Math.max(0.95, Math.min(1.3, r.h - h - 0.3)), onFront);
    if (screen) break;
  }
  screen ??= R.hang('tv', R.P(0, 0), 1.1, onFront);
  if (board) {
    const mid = screen ? R.UV([screen.x, screen.z])[0] : 0, off = (screen?.w ?? 0) / 2;
    let hung = 0;
    for (const sg of screen ? [-1, 1] : [0, -1, 1]) for (const w of [3.4, 2.6, 2.0]) {
      const b = { ...board, w: Math.min(w, board.w) };
      if (R.hang(b, R.P(mid + sg * (off + b.w / 2 + 0.4), 0), 0.85, onFront)) { hung++; break; }
    }
    if (!hung && screen && r.h - (screen.y + screen.h) > 1.5) R.hang({ ...board, w: Math.min(board.w, screen.w) }, R.P(mid, 0), screen.y + screen.h + 0.15, onFront);
    else if (!hung && !screen) R.hang(board, R.P(0, 0), 0.85);
  }
  const pj = R.get('projector');
  if (pj && screen?.kind === 'screen' && r.h >= 3 && r.h < 6) {
    const [u] = R.UV([screen.x, screen.z]);
    const it = R.fix(pj, R.P(u, Math.min(R.D - 1, 5)), R.dir(0, -1), r.h - pj.h);
    it.solid = false;
  }

  const first = S.slots[0].row, depth = S.slots[S.slots.length - 1].row - first + 1;
  let flat = depth >= 10 ? 2 : 1;
  while (flat < depth - 2 && S.slots.filter((q) => q.row < first + flat + 1).length * PER < 20) flat++;
  const top = Math.max(0, Math.min(S.rear ? 0.9 : 1.6, r.h - 2.4));
  const steps = Math.min(depth - flat, Math.floor(top / 0.07));
  flat = depth - steps;
  const rise = steps > 1 ? Math.floor(Math.min(r.h > 5 ? 0.22 : 0.16, top / steps) * 100) / 100 : 0;
  const back = R.dir(0, -1), c = RISERS[R.seed % 3], shift = (S.pitch - seat.d) / 2;
  for (const q of S.slots) {
    const k = q.row - first - flat + 1, y = rise >= 0.05 && k > 0 ? +(k * rise).toFixed(2) : 0;
    const it = R.fix(seat, R.P(q.u, q.v + shift), back, y);
    if (y > 0) { it.seat = true; R.deco.push({ t: 'riser', host: it, d: S.pitch, shift, c }); }
    else if (R.rand() < 0.35) {
      const [x, z] = R.P(q.u + (Math.floor(R.rand() * 4) - 1.5) * 0.56, q.v + shift);
      R.sit({ ...it, x, z });
    }
  }

  const put = (m: Made | null, u: number, v: number) => {
    if (!m || Math.abs(u) + m.w / 2 > R.W / 2 - 0.2 || v + m.d / 2 > S.front - 0.4) return null;
    const [x, z] = R.P(u, v), q = foot({ x, z, w: m.w, d: m.d, yaw: R.n[0] ? Math.PI / 2 : 0 });
    if (!R.free(q, 0.5) || !W2.allows([q])) return null;
    W2.stand([q]);
    return R.fix(m, [x, z], R.n);
  };
  const v = clamp(S.front - 1.4, 1.1, 2.2), spots = [0.2, -0.2, 0, 0.3, -0.3].map((f) => f * R.W);
  const desk = R.get(r.area > 150 ? 'podium' : 'teacher');
  if (!(demo && [0, -0.1, 0.1].some((f) => put(R.get('labBench'), f * R.W, v)))) spots.some((u) => put(desk, u, v));
  [-0.2, 0.2, 0, -0.35, 0.35].some((f) => put(R.get('lectern'), f * R.W, v));
  for (const f of [0, -0.08, 0.08, -0.25]) {
    const had = R.npcs.length;
    R.stand(R.P(f * R.W, Math.min(1.3, S.front - 0.8)), R.P(f * R.W, 8), 'staff');
    if (R.npcs.length > had) break;
  }
}
