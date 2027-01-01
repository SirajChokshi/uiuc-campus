import type { Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { rayOf } from '../gen/exitseat.ts';
import { clamp, edgeDist, inPoly, overlaps, polyArea, rectOf, segDist, type Frame2, type Rect } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import type { Door, Exit, PRoom, Plan, Wall } from '../plan.ts';
import { Bay, breadth, carve, gap, join, off, onSeam, outOf, seam, short, total, trim } from './hallentry-shape.ts';
import { across, isCore, isHall, isHome, spread, type Host } from './hallentry-who.ts';

export const MARK = 'hallentry';
const FILLER = new Set<Kind>(['storage', 'mechanical']);
const BEDS = new Set<Kind>(['dorm', 'bedroom']);
const said = (r: InteriorRoom) => `${r.name ?? ''} ${r.use ?? ''}`;
const KEPT = /director|manager|caretaker|superintendent|guest|model|show|staff|faculty|penthouse|head resident/i;
const inner = (w: Wall): XZ => (w.left >= 0 ? [-w.dz, w.dx] : [w.dz, -w.dx]);
const outer = (w: Wall) => (w.left < 0) !== (w.right < 0);

const editable = (r: PRoom) => !r.src.verified && !r.src.home && !r.src.furniture?.length && !r.faces && !r.src.space?.stair && (r.src.space?.spanLevels ?? 1) <= 1;

export class Site {
  P: Plan; L: InteriorLayout; kind: Host; host: PRoom; front: boolean;
  home: boolean[];
    walk: boolean[];
    goal: number[];
    price: number[];
  body: Set<number>;
    keep: XZ[];
  constructor(P: Plan, L: InteriorLayout, kind: Host, host: PRoom, front: boolean, keep: XZ[]) {
    this.P = P; this.L = L; this.kind = kind; this.host = host; this.front = front; this.keep = keep;
    this.home = P.rooms.map((r) => isHome(r.src, r.kind, kind, L.kind));
    this.body = spread(P, [host.i]);
    const cores = new Set(P.links.filter((l) => l.room >= 0).map((l) => l.room));
    this.walk = P.rooms.map((r) => !this.home[r.i] && (isHall(r) || isCore(r) || (r.kind === 'lounge' && !r.src.tenant && !r.faces)));
    const walk = (i: number) => this.walk[i];
    const up = spread(P, [...cores].filter((i) => this.body.has(i)), (i) => !this.home[i]);
    const any = up.size > 0;
    const flats = P.rooms.filter((r) => this.home[r.i]).length;
    const serves = (i: number) => { const part = spread(P, [i], walk); let n = 0; for (const k of part) for (const d of P.rooms[k].doors) if (d.b >= 0 && this.home[across(d, k)]) n++; return n; };
    this.goal = P.rooms.map((r) => {
      if (r === host || !this.body.has(r.i) || !r.reached || !this.walk[r.i] || r.kind === 'elevator') return Infinity;
      if (any ? !up.has(r.i) : serves(r.i) < 2) return Infinity;
      if (isHall(r)) return short(r.box) < 0.95 || r.area < 3 ? Infinity : short(r.box) < 1.2 ? 6 : r.kind === 'lobby' ? 0 : 1;
      if (r.kind === 'stairs') return cores.has(r.i) ? 5 : Infinity;
      return r.area >= 25 ? 12 : Infinity;
    });
    this.price = P.rooms.map((r) => {
      if (!this.body.has(r.i) || !editable(r) || isCore(r) || this.walk[r.i] || cores.has(r.i)) return Infinity;
      if (r.src.unit && P.rooms.filter((q) => q.src.unit === r.src.unit).length > 1) return Infinity;
      if (r === host) return 0.8;
      if (FILLER.has(r.kind) && !r.src.tenant) return /garage|vault|trash|refuse/i.test(said(r.src)) ? 2.5 : 0.7;
      if (r.kind === 'mailroom' && r.area <= 30) return 1.5;
      if (r.src.tenant) return Infinity;
      if (this.home[r.i] && (r.kind === 'apartment' || BEDS.has(r.kind))) return KEPT.test(said(r.src)) || flats < 2 ? Infinity : 3;
      return Infinity;
    });
  }
  mayTake(r: PRoom) {
    if (FILLER.has(r.kind)) return r.area <= (this.front ? 80 : 45);
    if (r.kind === 'mailroom') return r.area <= 30;
    if (r !== this.host || KEPT.test(said(r.src))) return false;
    const alike = this.P.rooms.filter((q) => this.home[q.i]).length;
    if (BEDS.has(r.kind)) return r.area <= 32 && alike >= 6;
    return r.kind === 'apartment' && alike >= 4 && r.area <= (this.front ? 60 : 40);
  }
}

export interface Mouth { at: XZ; n: XZ; cost: number }
interface Shape { cut: Rect[]; to: number; cost: number; mouth: Mouth; whole?: boolean; grow?: boolean }
export interface Laid { way: Polygon; to: PRoom; left: Map<PRoom, Polygon[]>; cost: number; mouth: Mouth; grow?: boolean }

const CELL = 0.4;

class Field {
  S: Site; B: Bay; R: number; w: number; h: number; at: Int32Array;
  constructor(S: Site, B: Bay, R: number) {
    this.S = S; this.B = B; this.R = R; this.w = Math.round((2 * R) / CELL); this.h = Math.round((R + 3) / CELL);
    this.at = new Int32Array(this.w * this.h);
    const g = S.P.grid;
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      const [x, z] = B.pt((i + 0.5) * CELL - R, (j + 0.5) * CELL - 3), c = g.idx(x, z);
      this.at[j * this.w + i] = c < 0 ? -1 : S.P.cellRoom[c];
    }
  }
  room(s: number, t: number) { const i = Math.floor((s + this.R) / CELL), j = Math.floor((t + 3) / CELL); return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : this.at[j * this.w + i]; }
  free(q: number) { return q >= 0 && this.S.price[q] < Infinity; }
  ends(q: number) { return q >= 0 && this.S.goal[q] < Infinity; }
}

interface Leg { deep: boolean; c: number; from: number; dir: number; w: number }
type Box = [number, number, number, number];

function shapes(S: Site, M: Mouth, widths: number[], R: number): Shape[] {
  const out: Shape[] = [], axes: XZ[] = [];
  if (Math.abs(M.n[0]) > 0.45) axes.push([Math.sign(M.n[0]), 0]);
  if (Math.abs(M.n[1]) > 0.45) axes.push([0, Math.sign(M.n[1])]);
  for (const n of axes) {
    const B = new Bay(M.at, n), F = new Field(S, B, R), base = M.cost + (1 - (n[0] * M.n[0] + n[1] * M.n[1])) * 6;
    const seen = new Set<string>();
    const near = S.P.rooms.filter((r) => off(r.poly, M.at) < R + 2);
    const pts = near.flatMap((r) => r.poly[0].map((p) => B.st(p)));
    const goals = near.filter((r) => S.goal[r.i] < Infinity);
    const at = (l: Leg, d: number, o = 0) => (l.deep ? F.room(l.c + o, l.from + l.dir * d) : F.room(l.from + l.dir * d, l.c + o));
    const box = (l: Leg, d0: number, d1: number): Box => {
      const a = l.from + l.dir * d0, b = l.from + l.dir * d1, lo = Math.min(a, b), hi = Math.max(a, b);
      return l.deep ? [l.c - l.w / 2, l.c + l.w / 2, lo, hi] : [lo, hi, l.c - l.w / 2, l.c + l.w / 2];
    };
    const fit = (l: Leg, d: number, to = -1): Leg => {
      const ax = l.deep ? 0 : 1, a0 = Math.min(l.from, l.from + l.dir * d), a1 = Math.max(l.from, l.from + l.dir * d);
      let lo = l.c - l.w / 2, hi = l.c + l.w / 2;
      const g = to >= 0 ? S.P.rooms[to] : undefined;
      if (g && (isHall(g) || g.kind === 'stairs')) {
        const q = B.box(g.inner), gl = q[ax * 2], gh = q[ax * 2 + 1];
        if (gh - gl <= 4.2 && gh - gl >= 1.8 && Math.abs(gl - lo) < 1.3 && Math.abs(gh - hi) < 1.3 && (!l.deep || l.from !== 0 || (gl < -0.7 && gh > 0.7))) { lo = gl; hi = gh; }
      }
      const lines = pts.filter((p) => p[1 - ax] > a0 - 0.5 && p[1 - ax] < a1 + 0.5).map((p) => p[ax]);
      const L = lines.filter((v) => v <= lo + 0.3 && v > lo - 1.5).sort((m, k) => k - m)[0], H = lines.filter((v) => v >= hi - 0.3 && v < hi + 1.5).sort((m, k) => m - k)[0];
      const nl = L !== undefined && (L < lo || hi - L >= 1.8) ? L : lo, nh = H !== undefined && (H > hi || H - nl >= 1.8) ? H : hi;
      return { ...l, c: (nl + nh) / 2, w: nh - nl };
    };
    const add = (boxes: Box[], to: number, cost: number, grow = false) => {
      const key = boxes.flat().map((v) => Math.round(v * 2)).join() + ':' + to;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ cut: boxes.map(([a, b, c, d]) => B.rect(a, b, c, d)), to, cost: base + cost + S.goal[to], mouth: M, grow });
    };
    const walk = (l: Leg, start: number, most: number, meet: (d: number, q: number, cost: number, along?: boolean) => void) => {
      const side = [-1, -1, -1];
      const offs = [-l.w / 2 + 0.3, -l.w / 4, 0, l.w / 4, l.w / 2 - 0.3];
      let cost = 0, d = start, met = -1;
      for (; d <= most; d += CELL) {
        const row = offs.map((o) => at(l, d, o));
        let ok = 0, end = 0, dear = 0;
        for (const q of row) { if (F.ends(q)) { ok++; end++; } else if (F.free(q)) { ok++; dear = Math.max(dear, S.price[q]); } }
        if (ok < 4 && !(l.deep && l.from === 0 && d < 1.6)) break;
        if (end >= 3) { const g = row.find((q) => F.ends(q) && row.filter((o) => o === q).length >= 3); if (g !== undefined && g !== met) { met = g; meet(d, g, cost); } }
        if (end >= 4) break;
        if (d >= start + 1.6) for (const sg of [-1, 1]) {
          const q = at(l, d, sg * (l.w / 2 + 0.4));
          if (F.ends(q) && q !== side[sg + 1] && at(l, d - 1.6, sg * (l.w / 2 + 0.4)) === q) { side[sg + 1] = q; meet(d + 0.2, q, cost + 3, true); }
        }
        cost += CELL * (1 + dear);
      }
      return d;
    };
    const back = -3;
    for (const g of goals) {
      const q = B.box(g.inner);
      if (q[2] > 0.1 && q[2] < 2.2 && q[0] < -0.6 && q[1] > 0.6 && g.kind !== 'lounge' && editable(g) && !g.src.space?.layout && !g.src.tenant) {
        const o = B.box(g.box), lo = Math.max(q[2] < 1.6 ? o[0] : q[0], -3.5), hi = Math.min(q[2] < 1.6 ? o[1] : q[1], 3.5);
        if (g.kind !== 'stairs' || q[2] < 1.6 || (q[1] - q[0] <= 4.5 && q[0] < -0.9 && q[1] > 0.9)) add(g.kind === 'stairs' && q[2] >= 1.6 ? [[q[0], q[1], back, q[2] + 0.6]] : [[lo, hi, back, q[2] + 0.6]], g.i, -8, true);
      }
      if (q[2] < 1.6 || q[2] > 6 || q[1] < -1.5 || q[0] > 1.5) continue;
      const lo = Math.min(q[0], -1.1), hi = Math.max(q[1], 1.1);
      if (hi - lo <= 5.5) add([[lo, hi, back, q[2] + 0.6]], g.i, q[2] * 1.5 - 4);
    }
    for (const w of widths) {
      const pen = (widths[0] - w) * 5, h = w / 2;
      const hb = B.box(S.host.box);
      const give = h - (S.front && w > 2.6 ? 1.15 : 0.9);
      const cs = [0, -give, give, hb[0] + h, hb[1] - h].filter((c, i, a) => Math.abs(c) <= Math.max(0, give) + 0.01 && a.findIndex((o) => Math.abs(o - c) < 0.15) === i);
      for (const c of cs) {
        const first: Leg = { deep: true, c, from: 0, dir: 1, w }, lean = Math.abs(c) * 1.5 + pen;
        const far = walk(first, 0, R, (d, q, cost, along) => add([box(fit(first, d, along ? -1 : q), back, along ? d : d + 1.2)], q, cost + lean));
        const turns: number[] = [h + 0.1, far - h];
        for (const g of goals) {
          const q = B.box(g.inner);
          turns.push(q[2] + h, q[3] - h, (q[2] + q[3]) / 2);
        }
        for (let t = h + 1.5; t < far - h; t += 1.5) turns.push(t);
        const used: number[] = [];
        for (const t of turns) {
          if (t < h - 0.05 || t > far - h + 0.3 || used.some((u) => Math.abs(u - t) < 0.3)) continue;
          used.push(t);
          for (const dir of [1, -1]) {
            const leg: Leg = { deep: false, c: t, from: c, dir, w };
            const head = (l2: Leg, end: number, to: number): Box[] => {
              const top = l2.c + l2.w / 2, b2 = box(l2, -h, end);
              if (b2[2] < 1.4) b2[2] = back;
              return [box(fit(first, top, to), back, top), b2];
            };
            const run = walk(leg, 0, R * 0.8, (d, q, cost, along) => add(head(fit(leg, d, along ? -1 : q), along ? d : d + 1.2, -1), q, cost + t * 1.8 + 5 + lean));
            if (c !== 0 && Math.abs(c) < give - 0.01 && w !== widths[0]) continue;
            const steps: number[] = [run - h];
            for (const g of goals) { const q = B.box(g.inner); for (const s of [q[0] + h, q[1] - h, (q[0] + q[1]) / 2]) steps.push((s - c) * dir); }
            for (let d = w; d < run - h; d += 2) steps.push(d);
            const tried: number[] = [];
            for (const d of steps) {
              if (d < 0.8 || d > run - h + 0.3 || tried.some((u) => Math.abs(u - d) < 0.4)) continue;
              tried.push(d);
              const on: Leg = { deep: true, c: c + dir * d, from: t, dir: 1, w };
              walk(on, 0, R * 0.7, (e, q, cost, along) => add([...head(fit(leg, d), d + h, -1), box(fit(on, e, along ? -1 : q), -h, along ? e : e + 1.2)], q, cost + (t + d) * 1.8 + 10 + lean));
            }
          }
        }
      }
    }
  }
  return out;
}

function lay(S: Site, sh: Shape): Laid | null {
  const { P } = S, win = rectOf(sh.cut.flatMap((r): XZ[] => [[r.x0, r.z0], [r.x1, r.z1]]));
  const take: Polygon[] = [], left = new Map<PRoom, Polygon[]>();
  let cost = sh.cost;
  for (const r of P.rooms) {
    if (!overlaps(win, r.box) || (sh.whole && r !== S.host)) continue;
    const parts = sh.whole ? { inside: [r.poly], outside: [] as Polygon[] } : carve(r.poly, sh.cut, 1.6);
    if (!parts) continue;
    const got = total(parts.inside);
    if (S.price[r.i] === Infinity) {
      if (S.goal[r.i] === Infinity && parts.inside.some((p) => polyArea(p) > 0.8 && breadth(p) > 0.6)) return null;
      continue;
    }
    if (got < 0.4) continue;
    const flat = r.kind === 'apartment', filler = FILLER.has(r.kind);
    const least = flat ? Math.min(20, r.area * 0.8) : filler ? 6 : Math.min(10, r.area * 0.8);
    const thin = Math.min(flat ? 2.8 : 2.2, short(r.inner) * 0.85);
    const good = parts.outside.filter((p) => polyArea(p) >= least && breadth(p) >= thin);
    const twice = filler || (flat && !r.src.number && !KEPT.test(said(r.src)) && good[1] && polyArea(good[1]) >= 28);
    const keep = good.slice(0, twice ? 2 : 1);
    if (!keep.length && !S.mayTake(r)) return null;
    if (keep.length && flat && polyArea(keep[0]) < r.area * 0.45) return null;
    const scraps = parts.outside.filter((p) => !keep.includes(p));
    let waste = 0;
    const given: Polygon[] = [];
    for (const p of scraps) {
      const a = polyArea(p);
      if (a > 8 && keep.length && !filler) {
        const to = P.rooms.filter((q) => q !== r && q.kind === r.kind && editable(q) && !q.src.unit && !left.has(q) && !KEPT.test(said(q.src)) && (!overlaps(win, q.box) || !carve(q.poly, sh.cut, 1.6)))
          .map((q) => ({ q, len: seam(p, q.poly, 0.05)?.len ?? 0 })).filter((o) => o.len >= 2.2).sort((m, k) => k.len - m.len)[0];
        const u = to && join([to.q.poly, p]);
        if (to && u) { left.set(to.q, [u]); given.push(p); cost += a * 0.5; continue; }
      }
      waste += a;
    }
    if (keep.length && waste > (filler ? 40 : S.front ? 20 : 12)) return null;
    const stay = [...keep, ...given];
    const gone = r.area - total(stay);
    cost += gone * S.price[r.i] * 0.6 + waste * 1.2 + (keep.length ? 0 : filler ? 3 : r.kind === 'mailroom' ? 15 : S.front ? 30 : 45) + (keep.length > 1 && !filler ? 25 : 0);
    if (r !== S.host && S.home[r.i]) cost += 8;
    if (keep.length && S.home[r.i] && gone > r.area * 0.3) cost += (gone - r.area * 0.3) * 1.5;
    left.set(r, keep);
    if (!keep.length) take.push(r.poly);
    else if (stay.length === keep.length && !scraps.length) take.push(...parts.inside);
    else take.push(...parts.inside, ...scraps.filter((p) => !given.includes(p)));
  }
  if (!take.length) return null;
  let way = join(take);
  if (!way || way.length > 1) return null;
  const goal = P.rooms[sh.to], cutTails = sh.grow ? null : trim(way, 1.3, (t) => off(t, sh.mouth.at) < 1.2);
  if (cutTails && (seam(cutTails.body, goal.poly)?.len ?? 0) >= 1.5) {
    let ok = true;
    const moved = new Map(left);
    for (const t of cutTails.tails) {
      const to = [...moved].filter(([, l]) => l.length).map(([q, l]) => ({ q, len: seam(t, l[0], 0.05)?.len ?? 0 })).filter((o) => o.len > 0.3).sort((a, b) => b.len - a.len)[0];
      const u = to && join([moved.get(to.q)![0], t]);
      if (u) { moved.set(to.q, [u, ...moved.get(to.q)!.slice(1)]); continue; }
      const g = breadth(t) >= 0.8 ? undefined : P.rooms.filter((q) => (isHall(q) || q.kind === 'stairs') && editable(q) && !q.src.tenant && !q.src.space?.layout)
        .map((q) => ({ q, p: moved.get(q)?.[0] ?? q.poly })).map((o) => ({ ...o, len: seam(t, o.p, 0.05)?.len ?? 0 })).filter((o) => o.len > 0.5).sort((a, b) => b.len - a.len)[0];
      const v = g && join([g.p, t]);
      if (!v) { ok = false; break; }
      moved.set(g.q, [v]);
    }
    if (ok) { way = cutTails.body; for (const [q, l] of moved) left.set(q, l); }
  }
  if (S.keep.some((k) => off(way, k) < 0.8)) return null;
  const { at, n } = sh.mouth, to = P.rooms[sh.to];
  const inn = (d: number, o = 0): XZ => [at[0] + n[0] * d - n[1] * o, at[1] + n[1] * d + n[0] * o];
  const open = (p: XZ) => inPoly(way, p[0], p[1]) || S.goal[P.roomAt(p[0], p[1])] < Infinity;
  if (off(way, inn(0.5)) > 0.3) return null;
  for (const d of [0.6, 1.5]) for (const o of [-0.6, 0, 0.6]) if (!open(inn(d, o))) return null;
  if (sh.grow ? !join([to.poly, way]) : breadth(way) < 1.7) return null;
  const meet = seam(way, to.poly);
  if (!meet || meet.len < 1.5) return null;
  let clear = 0;
  for (const o of [-0.5, 0, 0.5]) { let d = 0.5; while (d < 6 && open(inn(d, o))) d += 0.5; clear += d / 3; }
  const ragged = Math.max(0, way[0].length - 8) * 1.5;
  let tail = 0;
  if (!sh.grow) for (const v of way[0]) tail = Math.max(tail, gap(v, at) - Math.max(gap(meet.a, at), gap(meet.b, at)) - 3);
  return { way, to, left, mouth: sh.mouth, grow: sh.grow, cost: cost + (meet.len < 1.9 ? 5 : 0) + (6 - clear) * (S.front ? 4 : 2.5) + ragged + tail * 3 };
}

function mouths(S: Site, e: Entrance, x: Exit): Mouth[] {
  const { P } = S, ray = rayOf(P.frame, e), out: Mouth[] = [];
  const now = gap(x.door.at, ray.at);
  const cands: Mouth[] = [];
  for (const w of P.walls) {
    if (!outer(w) || w.len < 1.6) continue;
    const i = Math.max(w.left, w.right), n = inner(w), face = n[0] * ray.n[0] + n[1] * ray.n[1];
    if (face < 0.5 || S.price[i] === Infinity) continue;
    const s = segDist(ray.at[0], ray.at[1], w.a, w.b);
    if (s.d > Math.max(6, now + 1)) continue;
    const t = clamp(s.t * w.len, 0.8, w.len - 0.8), at: XZ = [w.a[0] + w.dx * t, w.a[1] + w.dz * t];
    cands.push({ at, n, cost: gap(at, ray.at) * 1.5 + (1 - face) * 4 });
  }
  cands.sort((a, b) => a.cost - b.cost);
  if (cands[0]) out.push(cands[0]);
  if (!out.some((m) => gap(m.at, x.door.at) < 0.8) && now < 12) out.push({ at: x.door.at, n: x.door.n, cost: now * 1.5 });
  const m0 = out[0];
  if (m0) for (const s of [-2.5, 2.5, -4, 4]) {
    const p: XZ = [m0.at[0] + m0.n[1] * s, m0.at[1] - m0.n[0] * s];
    for (const w of P.walls) {
      if (!outer(w) || w.len < 2) continue;
      const i = Math.max(w.left, w.right), n = inner(w);
      if (n[0] * m0.n[0] + n[1] * m0.n[1] < 0.95 || S.price[i] === Infinity) continue;
      const q = segDist(p[0], p[1], w.a, w.b);
      if (q.d > 1.5) continue;
      const t = clamp(q.t * w.len, 1, w.len - 1), at: XZ = [w.a[0] + w.dx * t, w.a[1] + w.dz * t];
      if (!S.keep.some((k) => gap(k, at) < 3)) out.push({ at, n, cost: gap(at, ray.at) * 2.5 + 4 });
      break;
    }
  }
  return out;
}

export function candidates(S: Site, e: Entrance, x: Exit): Laid[] {
  const goals = S.P.rooms.filter((r) => S.goal[r.i] < Infinity);
  if (!goals.length) return [];
  const ms = mouths(S, e, x);
  if (!ms.length) return [];
  const far = Math.min(...goals.map((r) => off(r.poly, ms[0].at)));
  const most = S.front ? 26 : 18;
  if (far > most) return [];
  const R = clamp(Math.ceil(far + 10), 14, most + 2);
  const widths = S.front ? [clamp((Number(e.width) || 1.6) + 1.2, 2.8, 3.4), 2.4, 2.0] : [2.4, 2.0];
  const all: Laid[] = [];
  const tryFrom = (list: Mouth[], budget: number) => {
    const sh = list.flatMap((m) => shapes(S, m, widths, R)).sort((a, b) => a.cost - b.cost);
    const per = new Map<number, number>();
    let n = 0, tries = 0;
    for (const s of sh) {
      if (n >= budget || tries > budget * 8) break;
      const k = per.get(s.to) ?? 0;
      if (k >= budget * 3) continue;
      per.set(s.to, k + 1); tries++;
      const l = lay(S, s);
      if (l) { all.push(l); n++; }
    }
  };
  const first = ms.filter((m) => m === ms[0] || gap(m.at, x.door.at) < 0.01);
  tryFrom(first, 10);
  if (!all.length || Math.min(...all.map((l) => l.cost)) > 40) tryFrom(ms.filter((m) => !first.includes(m)), 6);
  if (S.mayTake(S.host)) for (const g of goals) if ((seam(S.host.poly, g.poly)?.len ?? 0) >= 1.5) {
    const l = lay(S, { cut: [S.host.box], to: g.i, cost: S.goal[g.i] + ms[0].cost, mouth: ms[0], whole: true });
    if (l) all.push(l);
  }
  const out: Laid[] = [];
  for (const l of all.sort((a, b) => a.cost - b.cost)) {
    const a = polyArea(l.way);
    if (out.some((o) => o.to === l.to && Math.abs(polyArea(o.way) - a) < 1.5 && gap(o.mouth.at, l.mouth.at) < 0.5 && o.left.size === l.left.size)) continue;
    out.push(l);
  }
  return out;
}


const mm = (v: number) => Math.round(v * 1000) / 1000;
const world = (F: Frame2, p: XZ): XZ => { const w = F.toWorld(p[0], p[1]); return [mm(w[0]), mm(w[1])]; };
export const opening = (F: Frame2, at: XZ, n: XZ, width: number, kind: InteriorOpening['kind'], between: string[], height?: number): InteriorOpening =>
  ({ at: world(F, at), yaw: mm(yawFromDir(n[0], n[1]) + F.angle), width: mm(width), kind, between, ...(height ? { height } : {}) });
const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function written(P: Plan): InteriorOpening[] {
  const out = (P.floor.openings ?? []).map((o) => ({ ...o })), known = new Set<string>();
  for (const o of out) {
    if (!o?.at || o.kind === 'exit' || o.kind === 'window') continue;
    if (o.between?.length !== 2) {
      const at = P.frame.toLocal(o.at[0], o.at[1]), d = P.doors.filter((q) => q.b >= 0 && gap(q.at, at) < 1.6).sort((m, n) => gap(m.at, at) - gap(n.at, at))[0];
      if (d) o.between = [P.rooms[d.a].src.id, P.rooms[d.b].src.id];
    }
    if (o.between?.length === 2) known.add(pairKey(o.between[0], o.between[1]));
  }
  for (const d of P.doors) {
    if (d.b < 0) continue;
    const a = P.rooms[d.a].src.id, b = P.rooms[d.b].src.id, k = pairKey(a, b);
    if (known.has(k)) continue;
    known.add(k);
    out.push(opening(P.frame, d.at, d.n, d.w, d.kind, [a, b], d.kind === 'open' ? d.h : undefined));
  }
  return out;
}

function dress(S: Site, l: Laid, id: string, polygon: Polygon): InteriorRoom {
  const { P, L } = S, fin = L.finishes ?? {};
  const a = polyArea(l.way), wide = breadth(l.way);
  const roomy = S.front && a >= 18 && wide >= 3.4;
  const halls = (list: InteriorRoom[]) => list.filter((r) => !r.unit && !r.tenant && r.kind !== 'void' && isCirculation(normKind(r.kind, L.kind)) && (r.finish || r.space || r.floorMaterial));
  const here = halls(P.floor.rooms), any = here.length ? here : L.floors.flatMap((f) => halls(f.rooms));
  const want = (r: InteriorRoom) => (normKind(r.kind, L.kind) === 'lobby') === roomy;
  const like = (isHall(l.to) && (l.to.src.finish || l.to.src.space) && !roomy ? l.to.src : undefined) ?? any.find(want) ?? any[0];
  const room: InteriorRoom = { id, kind: roomy ? 'vestibule' : 'corridor', polygon };
  if (roomy) { room.name = 'Entry hall'; room.furnishings = [{ item: 'bench' }]; }
  const rough = (k: string | undefined) => !!k && /concrete|block/.test(`${fin[k]?.floor ?? ''} ${fin[k]?.wall ?? ''}`);
  if (like) {
    for (const k of ['finish', 'floorMaterial', 'wallMaterial', 'wallColor', 'ceilingMaterial'] as const) if (like[k]) room[k] = like[k];
    const s = like.space;
    if (s) { room.space = { name: s.name, kinds: [room.kind], look: s.look && { ...s.look, height: undefined, set: undefined }, surfaces: s.surfaces, ceilingShape: s.ceilingShape, light: s.light }; room.spaceOf = s.name; }
  } else {
    const own = L.looks?.spaces?.find((s) => !s.rooms?.length && !s.tenant && s.kinds?.some((k) => /corridor|lobby|vestibule|hall/.test(k)));
    if (own) { room.space = { name: own.name, kinds: [room.kind], look: own.look && { ...own.look, height: undefined, set: undefined }, surfaces: own.surfaces, ceilingShape: own.ceilingShape, light: own.light }; room.spaceOf = own.name; }
    const k = ['lobby', 'corridor', 'hall', 'common', 'public', 'residential', 'unit'].find((q) => fin[q] && !rough(q)) ?? (S.host.src.finish && !rough(S.host.src.finish) ? S.host.src.finish : undefined);
    if (k) room.finish = k;
    else Object.assign(room, { floorMaterial: 'ceramic_tile', wallMaterial: 'painted_drywall', wallColor: '#e6e0d4', ceilingMaterial: 'painted_drywall' });
  }
  return room;
}

interface Part { id: string; poly: Polygon; r?: PRoom; way?: boolean }
export interface Edit { rooms: InteriorRoom[]; openings: InteriorOpening[]; id: string;}

export function write(S: Site, l: Laid, alt = 0): Edit | null {
  const { P } = S, F = P.frame, f = P.floor;
  const poly = (p: Polygon): Polygon => p.map((r) => r.map((q) => world(F, q)));
  const ids = new Set(f.rooms.map((r) => r.id));
  const fresh = (base: string) => { let id = base; for (let i = 2; ids.has(id); i++) id = `${base}-${i}`; ids.add(id); return id; };
  const src = new Map(f.rooms.map((r) => [r.id, r]));
  for (const r of l.left.keys()) if (!src.has(r.src.id)) return null;
  const roomy = S.front && polyArea(l.way) >= 18 && breadth(l.way) >= 3.4;
  const host = l.grow ? l.to : !roomy && l.to.kind === 'corridor' && editable(l.to) && !l.to.src.tenant && !l.to.src.space?.layout && src.has(l.to.src.id) && !P.links.some((k) => k.room === l.to.i) ? l.to : undefined;
  const grown = host && join([l.left.get(host)?.[0] ?? host.poly, l.way]);
  if (l.grow && (!grown || !src.has(l.to.src.id))) return null;
  const id = grown && host ? host.src.id : fresh(`${f.level}.${MARK}`);
  const way: Part = { id, poly: l.way, way: true };
  const parts = new Map<number, Part[]>(), swap = new Map<string, InteriorRoom[]>();
  for (const r of P.rooms) {
    const keep = l.left.get(r);
    if (!keep) { parts.set(r.i, [{ id: r.src.id, poly: r.poly, r }]); continue; }
    const list = keep.map((p, i): Part => ({ id: i ? fresh(`${r.src.id}b`) : r.src.id, poly: p, r }));
    parts.set(r.i, list);
    swap.set(r.src.id, list.map((p) => ({ ...src.get(r.src.id)!, id: p.id, polygon: poly(p.poly) })));
  }
  if (grown && host) swap.set(host.src.id, [{ ...src.get(host.src.id)!, polygon: poly(grown) }]);
  const rooms = f.rooms.flatMap((r) => swap.get(r.id) ?? [r]);
  if (!grown) rooms.push(dress(S, l, id, poly(l.way)));

  const byId = new Map(P.rooms.map((r) => [r.src.id, r]));
  const touched = (r: PRoom | undefined) => !!r && l.left.has(r) && S.price[r.i] < Infinity;
  const out: InteriorOpening[] = [], added: InteriorOpening[] = [], done = new Set<string>();
  const link = (a: Part, b: Part, at: XZ, n: XZ, width: number, kind: 'door' | 'open', h?: number) => {
    done.add(pairKey(a.id, b.id));
    if (a.id !== b.id) added.push(opening(F, at, n, width, kind, [a.id, b.id], h));
  };
  const meet = (a: Part, b: Part, width = 1.3, kind: 'door' | 'open' = 'door', want?: XZ, h?: number) => {
    if (done.has(pairKey(a.id, b.id))) return true;
    const s = seam(a.poly, b.poly, 0.3);
    if (!s || s.len < 1.3) return false;
    link(a, b, want ? onSeam(s, want, Math.min(width, s.len) / 2 + 0.1) : s.mid, outOf(s, a.poly), Math.min(width, s.len), kind, h);
    return true;
  };
  const onward = (r: PRoom) => {
    const g = parts.get(r.i)![0];
    if (isHall(r)) return meet(way, g, 12, 'open', undefined, P.height);
    if (r.kind === 'stairs') {
      const s = seam(way.poly, g.poly, 0.3);
      return meet(way, g, alt ? 1.3 : 1.5, 'door', alt && s ? (alt % 2 ? s.a : s.b) : undefined);
    }
    return meet(way, g, 3, 'open');
  };
  if (!l.grow && !onward(l.to)) return null;
  if (!l.grow) for (const r of P.rooms) if (r !== l.to && isHall(r) && S.goal[r.i] < Infinity && (seam(way.poly, r.poly)?.len ?? 0) >= 1.8) onward(r);

  const holder = (r: PRoom, at: XZ): Part | undefined => {
    const list = parts.get(r.i)!;
    if (!touched(r)) return list[0];
    return [...list, way].sort((a, b) => edgeDist(a.poly, at[0], at[1]) - edgeDist(b.poly, at[0], at[1]))[0];
  };
  const later: [PRoom, PRoom, InteriorOpening][] = [];
  for (const o of written(P)) {
    if (!o?.at) continue;
    const at = F.toLocal(o.at[0], o.at[1]);
    if (o.kind === 'exit' || o.kind === 'window') { out.push(o); continue; }
    const A = o.between?.length === 2 ? byId.get(o.between[0]) : undefined, B = o.between?.length === 2 ? byId.get(o.between[1]) : undefined;
    if (!A || !B) { if (off(way.poly, at) > 0.5) out.push(o); continue; }
    if (alt >= 3 && (A === l.to || B === l.to)) { const o2 = A === l.to ? B : A; if (S.home[o2.i]) { later.push([A, B, o]); continue; } }
    if (!touched(A) && !touched(B)) { done.add(pairKey(A.src.id, B.src.id)); out.push(o); continue; }
    const a = holder(A, at)!, b = holder(B, at)!;
    if (a === b) continue;
    const s = seam(a.poly, b.poly, 0.35);
    if (!s || s.len < 1.3) { later.push([A, B, o]); continue; }
    if ((a.way || b.way) && done.has(pairKey(a.id, b.id))) continue;
    const other = a.way ? B : b.way ? A : undefined;
    if (other && S.home[other.i] && !touched(other)) { later.push([A, B, o]); continue; }
    const p = onSeam(s, at, 0.75);
    if (gap(p, at) < 0.6 && !a.way && !b.way) { done.add(pairKey(a.id, b.id)); out.push({ ...o, between: [a.id, b.id] }); continue; }
    if (done.has(pairKey(a.id, b.id))) continue;
    const kind = o.kind === 'open' && !a.way && !b.way ? 'open' : 'door';
    link(a, b, p, outOf(s, a.poly), Math.min(kind === 'open' ? Number(o.width) || 1.6 : 1.3, s.len), kind, kind === 'open' ? o.height : undefined);
  }

  const pub = new Set([id, ...P.rooms.filter((r) => S.walk[r.i] && r.kind !== 'elevator' && r.kind !== 'lounge').map((r) => r.src.id)]);
  const edges = () => [...added, ...out].filter((o) => o.between?.length === 2 && o.kind !== 'exit' && o.kind !== 'window').map((o) => o.between!);
  const onPublic = (k: string) => edges().some(([a, b]) => (a === k && pub.has(b)) || (b === k && pub.has(a)));
  const reach = () => {
    const seen = new Set([id, ...P.rooms.filter((r) => S.goal[r.i] < Infinity).map((r) => r.src.id)]), es = edges();
    for (const k of seen) for (const [a, b] of es) { if (a === k) seen.add(b); else if (b === k) seen.add(a); }
    return seen;
  };
  for (const r of l.left.keys()) if (touched(r)) for (const p of parts.get(r.i)!) {
    if (onPublic(p.id)) continue;
    if (meet(way, p)) continue;
    for (const q of P.rooms) if (S.goal[q.i] < Infinity && meet(parts.get(q.i)![0], p)) break;
  }
  for (let pass = 0; pass < 3 && later.length; pass++) for (const [A, B] of later) {
    const seen = reach();
    const as = [...parts.get(A.i)!, ...(touched(A) ? [way] : [])], bs = [...parts.get(B.i)!, ...(touched(B) ? [way] : [])];
    outer: for (const a of as) for (const b of bs) if (a !== b && seen.has(a.id) !== seen.has(b.id) && meet(a, b)) break outer;
  }
  if (S.kind === 'flats') for (const r of P.rooms) {
    if (!S.home[r.i] || touched(r) || r.kind !== 'apartment' || onPublic(r.src.id)) continue;
    if ((seam(way.poly, r.poly)?.len ?? 0) >= 1.8) meet(way, parts.get(r.i)![0]);
  }
  return { rooms, openings: [...added, ...out], id };
}
