import type { XZ } from '../../../core/data.ts';
import type { ItemDef } from '../catalog.ts';
import type { Item, Npc } from '../furnish.ts';
import { clamp, inset, overlaps, rArea, rd, rw, segDist, type Rect } from '../geom.ts';
import type { Plan, PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';

type Dir = 0 | 1 | 2 | 3;
interface Part { k: string; u: number; v: number; f: Dir; w?: number; h?: number; d?: number; y?: number; t?: number }
export interface CourtSite {
  plan: Plan; room: PRoom; W: number; D: number; annex: boolean; wants: string[]; items: Item[]; hung: Rect[];
  at(u: number, v: number): XZ; back(p: XZ): XZ;
  def(k: string): ItemDef; spec(w: string, when: boolean): string | undefined; built(k: string): void;
  make(p: Part): Item; fits(it: Item): boolean; put(p: Part | Part[], all?: boolean): boolean;
  npc(u: number, v: number, f: number, role?: Npc['role']): boolean;
}

export const courtHall = (r: PRoom) => r.kind === 'gym' && !r.look?.set && !sportOf(r.src, r.kind) && Math.min(rw(r.inner), rd(r.inner)) >= 9 && rArea(r.inner) > 120;

const LONG = 28, WIDE = 15, RATIO = WIDE / LONG;
const RIM = 1.4;

const foot = (i: Item): Rect => {
  const c = Math.abs(Math.cos(i.yaw)), s = Math.abs(Math.sin(i.yaw)), x = (c * i.w + s * i.d) / 2, z = (s * i.w + c * i.d) / 2;
  return { x0: i.x - x, z0: i.z - z, x1: i.x + x, z1: i.z + z };
};

function axes(a: CourtSite, turned: boolean) {
  const uv = (l: number, c: number): XZ => (turned ? [c, l] : [l, c]);
  return {
    L: turned ? a.D : a.W, A: turned ? a.W : a.D, uv,
    fwd: (turned ? 0 : 1) as Dir, back: (turned ? 2 : 3) as Dir, up: (turned ? 1 : 0) as Dir, down: (turned ? 3 : 2) as Dir,
    part: (k: string, l: number, c: number, f: Dir, o: Partial<Part> = {}): Part => { const [u, v] = uv(l, c); return { k, u, v, f, ...o }; },
  };
}
type Axes = ReturnType<typeof axes>;
interface Court { l: number; c: number; len: number; wide: number }
interface Layout { q: Axes; courts: Court[]; score: number; c0: number; c1: number }

function clearWall(a: CourtSite, pts: XZ[], y0: number, y1: number, glass = false) {
  return pts.every(([x, z]) => a.room.walls.some((w) => {
    const s = segDist(x, z, w.a, w.b), t = s.t * w.len;
    return s.d < 0.7 && !w.cuts.some((k) => !(glass && k.kind === 'window') && t > k.t0 - 0.35 && t < k.t1 + 0.35 && k.y0 < y1 && k.y1 > y0);
  }));
}

export function layCourts(a: CourtSite, occupy: (it: Item) => boolean, raw: string): boolean {
  const r = a.room;
  if (a.annex || !courtHall(r) || Math.min(a.W, a.D) < 8.5) return false;
  const hd = a.def('hoop').size[2];
  const tail = Math.max(0.3, hd - 0.25 - RIM);
  const hoops = (q: Axes, k: Court): Part[] => {
    const off = k.len / 2 + tail - hd / 2;
    return [q.part('hoop', k.l - off, k.c, q.fwd), q.part('hoop', k.l + off, k.c, q.back)];
  };
  const fitsAll = (q: Axes, k: Court) => hoops(q, k).every((p) => a.fits(a.make(p)));

  const listed = Array.isArray(r.src.furnishings) ? r.src.furnishings.map((f) => String(f?.item)) : [];
  const asked = a.wants.includes('bleachers') || listed.includes('bleachers');
  const seating = asked || (!listed.length && raw !== 'court');
  const [bw, bh, bd] = a.def('bleachers').size;
  const bank = Math.min(bd, 2.9);

  let best: Layout | null = null;
  for (const turned of [false, true]) {
    const q = axes(a, turned), { L, A } = q;
    const run = L - 2 * (tail + 0.5);
    if (run < 10) continue;
    const most = clamp(Math.floor((A + 1) / 15.5), 1, 6);
    for (let n = 1; n <= most; n++) for (const keep of seating && n === 1 ? [bank + 0.8, 2.2, 0] : [0]) {
      const room = A - keep;
      const gap = n > 1 ? 2.5 : 0, side = n > 1 ? 1.2 : 1;
      const across = (room - 2 * side - (n - 1) * gap) / n;
      const full = Math.floor(Math.min(LONG, run, (across / RATIO) * 1.12) * 2) / 2;
      if (n > 1 && full < 20) continue;
      if (full < 10 || across < 6) continue;
      for (const shrink of n > 1 ? [1] : [1, 0.85]) {
        const len = full * shrink;
        if (len < 10) continue;
        const wide = Math.min(WIDE, across, len * (len < 22 ? 0.62 : 0.56)), span = n * wide + (n - 1) * gap;
        const shifts = n > 1 ? [0, -0.8, 0.8] : [0, -0.8, 0.8, -1.8, 1.8, -3, 3];
        for (const flip of keep ? [false, true] : [false]) for (const dl of [0, -0.8, 0.8, -1.6, 1.6]) for (const dc of shifts) {
          const l = L / 2 + dl;
          if (l - len / 2 - tail < 0.3 || l + len / 2 + tail > L - 0.3) continue;
          const mid = (flip ? 0 : keep) + room / 2 + dc;
          if (mid - span / 2 < (flip ? 0 : keep) + 0.6 || mid + span / 2 > A - (flip ? keep : 0) - 0.6) continue;
          const courts: Court[] = [];
          for (let i = 0; i < n; i++) {
            const c = mid - span / 2 + wide / 2 + i * (wide + gap), prev = courts[courts.length - 1];
            const k = (n > 1 ? [0, -1.5, 1.5, -2.5, 2.5, -3.5, 3.5] : [0]).map((o): Court => ({ l, c: c + o, len, wide })).find((m) =>
              (m.c === c || (m.c - wide / 2 >= 0.8 && m.c + wide / 2 <= A - 0.8 && (!prev || m.c - prev.c >= wide + 1.2))) && fitsAll(q, m));
            if (k && (!prev || k.c - prev.c >= wide + 1.2)) courts.push(k);
          }
          if (!courts.length) continue;
          const score = courts.reduce((t, k) => t + (k.len * k.wide) / (LONG * WIDE), 0) + (keep ? 0.12 + keep * 0.03 : 0) - (Math.abs(dl) + Math.abs(dc)) * 0.01;
          if (!best || score > best.score) best = { q, courts, score, c0: Math.min(...courts.map((k) => k.c - k.wide / 2)), c1: Math.max(...courts.map((k) => k.c + k.wide / 2)) };
        }
      }
    }
  }
  if (!best) return false;
  const { q, c0, c1 } = best;
  const laid: Court[] = [];
  for (const k of best.courts) {
    if (!a.put(hoops(q, k), true)) continue;
    a.items.push(a.make(q.part('court', k.l, k.c, q.up, { w: k.len, d: k.wide })));
    laid.push(k);
  }
  if (!laid.length) return false;

  let banks = 0, seatTop = 0;
  const mid = laid[0].l, reach = laid[0].len;
  const sides = [{ c: 0, f: q.up, free: c0, s: 1 }, { c: q.A, f: q.down, free: q.A - c1, s: -1 }].sort((m, n) => n.free - m.free);
  if (seating || (!listed.length && sides[0].free > bd + 1.5)) {
    for (const S of sides) {
      if (banks && S.free < bd + 1.5) continue;
      const depth = Math.min(bd, S.free - 0.7);
      if (depth < 1.5) continue;
      const real = depth >= bd * 0.75 && !a.items.some((i) => i.kind === 'bleachers' && !i.model && i.d < bd * 0.75);
      if (!real) a.built('bleachers');
      const d = real ? Math.min(bd, depth) : depth, h = real ? Math.min(bh, r.h - 0.6) : clamp(depth * 0.75, 1.2, 2.2);
      const wall = (l: number, w: number) => [-0.45, 0, 0.45].map((t) => a.at(...q.uv(l + t * w, S.c)));
      const piece = (l: number, w: number) => q.part('bleachers', l, S.c + S.s * (d / 2 + 0.05), S.f, real ? { w, d } : { w, d, h });
      const w = real ? bw : Math.min(8, reach * 0.6);
      const count = clamp(Math.floor((reach + 1) / (w + 1.5)), 1, 3);
      let here = 0;
      for (let i = 0; i < count; i++) {
        const at = mid + (i - (count - 1) / 2) * (w + 2);
        for (const ww of real ? [w, w * 0.7] : [w, w * 0.7]) {
          const ok = [0, 1, -1, 2, -2, 3, -3, 4.5, -4.5].some((o) => {
            const l = at + o;
            if (l - ww / 2 < 1 || l + ww / 2 > q.L - 1 || !clearWall(a, wall(l, ww), 0, 2, true)) return false;
            const it = a.make(piece(l, ww));
            return a.fits(it) && occupy(it);
          });
          if (ok) { here++; break; }
        }
      }
      if (here) { banks += here; seatTop = Math.max(seatTop, h); }
    }
  }
  if (!banks) {
    const S = sides[0];
    if (S.free > 1.6) for (const o of [-4, 4]) a.put(q.part('bench', mid + o, S.c + S.s * 0.5, S.f));
  }

  const k = a.spec('scoreboard', true) ?? 'wall_tv';
  const def = a.def(k).size, roof = r.h - (r.h > 5 ? clamp(r.h * 0.1, 0.35, 1.4) + 0.2 : 0.2);
  const scale = Math.min(1, (roof - 2.5) / (k === 'wall_tv' ? 1.6 : def[1]));
  if (scale >= 0.6) {
    const w = (k === 'wall_tv' ? 3 : def[0]) * scale, h = (k === 'wall_tv' ? 1.6 : def[1]) * scale, d = def[2];
    const spots: [number, number, Dir, number][] = [];
    const ends: [number, Dir, number][] = [[0, q.fwd, 1], [q.L, q.back, -1]];
    for (const [l, f, s] of ends) for (const o of [0, 0.25, -0.25, 0.35, -0.35]) spots.push([l + s * (d / 2 + 0.02), q.A * (0.5 + o), f, o ? 2.8 : 4.3]);
    for (const S of sides) for (const o of [0, 0.2, -0.2, 0.35, -0.35]) spots.push([q.L * (0.5 + o), S.c + S.s * (d / 2 + 0.02), S.f, Math.max(2.8, seatTop + 0.5)]);
    spots.some(([l, c, f, low]) => {
      const y = Math.max(2.5, Math.min(low, roof - h));
      if (y < low - 0.01 && low > 3) return false;
      const end = f === q.fwd || f === q.back;
      const pts = [-0.5, 0, 0.5].map((t) => a.at(...(end ? q.uv(l, c + t * w) : q.uv(l + t * w, c))));
      if (!clearWall(a, pts, y - 0.1, y + h + 0.1)) return false;
      const it = a.make(q.part(k, l, c, f, { w, h, d, y })), box = inset(foot(it), -0.2);
      if (a.items.some((i) => i.y + i.h > y - 0.2 && overlaps(foot(i), box))) return false;
      a.items.push(it); a.hung.push(box);
      return true;
    });
  }
  laid.slice(0, 3).forEach((c, i) => {
    for (const [dl, dc] of i ? [[0.2, 0.1]] : [[-0.25, 0.2], [0.15, -0.2], [0.3, 0.25]]) a.npc(...q.uv(c.l + dl * c.len, c.c + dc * c.wide), dl < 0 ? q.fwd : q.back);
  });
  return true;
}
