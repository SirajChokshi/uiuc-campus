
import { outside, union } from '../carve.ts';
import { gapOf, isDeck } from '../fixes/city-decks.ts';
import { exactCoats } from '../fixes/fv3-coat-bays.ts';
import type { Cut, MeshBuf, Surf } from '../mesh.ts';
import type { Mass, Model } from '../model.ts';
import type { Edge } from '../poly.ts';
import type { Pen } from '../realism/facades-mesh.ts';
import { MODE, TRIM, type Win } from '../style.ts';
import { clipPen, less, meet, type Rect } from './flatwin-clip.ts';
import { Pierced } from './flatwin-pierce.ts';
import { LEAST, Room } from './flatwin-room.ts';

interface Row { w: Win; skin: number; pane: number; painted: number; lines: number; member: number; depth: number }

interface Grid {
  pen: Pen; row: Row; id: number; bay: number; wall: Surf;
    run: boolean;
  channel: number; depth: number;
  doors: Rect[];
  room(s0: number, s1: number, y0: number, y1: number): number;
  blocked(s0: number, s1: number, y0: number, y1: number): [number, number][];
  lay(s0: number, s1: number, y0: number, y1: number, coat: Surf, depth: number, fit?: Fit[]): boolean;
}

interface Fit { was: Rect; now: Rect | null }

const NICK = 0.01;
const TRIMMED = 0.25, SHARE = 0.15;
const SHORTEST = 0.6;
const FAR = 1e5;
const MOST = 6000;

function modellable(w: Win, bay: number, run: boolean) {
  if (!(bay > 0.1) || !(w.floorH > 0.1) || w.sill < 0.04 || w.floorH - w.sill - w.h < 0.04) return false;
  if (run) return true;
  return bay >= w.w + 0.08 && w.w / Math.max(1, w.group) - 2 * gapOf(w) >= 0.3 && w.h >= 0.3;
}

const onGrid = (a: number, b: number, pitch: number, off: number) => {
  const i = Math.round((a + off) / pitch), j = Math.round((b + off) / pitch);
  return j > i && Math.abs(i * pitch - off - a) < 0.01 && Math.abs(j * pitch - off - b) < 0.01;
};

interface Piece extends Rect { k: Cut | undefined }
const removes = (k: Cut | undefined) => !!k && (!k.coat || !!k.blank);

function pieces(r: Rect, cuts: Cut[]): Piece[] {
  const here = cuts.filter((k) => meet(k, r));
  if (!here.length) return [{ ...r, k: undefined }];
  const lines = (a: number, b: number, l: number[]) => [a, ...[...new Set(l)].filter((v) => v > a + 1e-4 && v < b - 1e-4).sort((p, q) => p - q), b];
  const ys = lines(r.y0, r.y1, here.flatMap((k) => [k.y0, k.y1])), out: Piece[] = [];
  let below: Piece[] = [];
  for (let j = 0; j < ys.length - 1; j++) {
    const y = (ys[j] + ys[j + 1]) / 2, row = here.filter((k) => k.y0 <= y && k.y1 >= y), now: Piece[] = [];
    const xs = lines(r.s0, r.s1, row.flatMap((k) => [k.s0, k.s1]));
    for (let i = 0; i < xs.length - 1; i++) {
      const x = (xs[i] + xs[i + 1]) / 2;
      let k: Cut | undefined;
      for (const c of row) if (c.s0 <= x && c.s1 >= x) k = c;
      const last = now[now.length - 1];
      if (last && last.k === k) last.s1 = xs[i + 1]; else now.push({ s0: xs[i], s1: xs[i + 1], y0: ys[j], y1: ys[j + 1], k });
    }
    below = now.map((p) => {
      const u = below.find((q) => q.k === p.k && q.s0 === p.s0 && q.s1 === p.s1);
      if (u) { u.y1 = p.y1; return u; }
      out.push(p); return p;
    });
  }
  return out;
}

const around = (r: Rect): Rect[] => [
  { s0: -FAR, s1: r.s0, y0: -FAR, y1: FAR }, { s0: r.s1, s1: FAR, y0: -FAR, y1: FAR },
  { s0: r.s0, s1: r.s1, y0: -FAR, y1: r.y0 }, { s0: r.s0, s1: r.s1, y0: r.y1, y1: FAR },
];
const inside = (a: Rect, b: Rect, pad = 0.005) => a.s0 >= b.s0 - pad && a.s1 <= b.s1 + pad && a.y0 >= b.y0 - pad && a.y1 <= b.y1 + pad;

function fitOf(q: Rect, r: Rect, gone: Rect[], trims: boolean): Rect | null {
  const hits = gone.filter((g) => meet(g, q, 1e-3));
  if (!hits.length && inside(q, r, 1e-3)) return q;
  if (!trims) return inside(q, r, NICK) && !hits.some((g) => meet(g, q, NICK)) ? q : null;
  const o = { s0: Math.max(q.s0, r.s0), s1: Math.min(q.s1, r.s1), y0: Math.max(q.y0, r.y0), y1: Math.min(q.y1, r.y1) };
  const W = q.s1 - q.s0, H = q.y1 - q.y0, mx = Math.min(TRIMMED, W * SHARE), my = Math.min(TRIMMED, H * SHARE);
  for (const g of hits) {
    if (!meet(g, o, 1e-3)) continue;
    const ways = [[g.s1 - q.s0, mx, 0], [q.s1 - g.s0, mx, 1], [g.y1 - q.y0, my, 2], [q.y1 - g.y0, my, 3]].filter(([d, most]) => d <= most).sort((a, b) => a[0] - b[0]);
    if (!ways.length) return null;
    const k = ways[0][2];
    if (k === 0) o.s0 = g.s1; else if (k === 1) o.s1 = g.s0; else if (k === 2) o.y0 = g.y1; else o.y1 = g.y0;
  }
  return o.s0 - q.s0 <= mx && q.s1 - o.s1 <= mx && o.y0 - q.y0 <= my && q.y1 - o.y1 <= my ? o : null;
}

interface Job extends Rect { coat: Surf; depth: number; out: Rect[]; keep: Rect; fit?: Fit[] }

function layWhole(G: Grid, r: Rect, cuts: Cut[]): boolean {
  const { pen: P, row, bay } = G, w = row.w, m: MeshBuf = P.m, du = P.du, dv = P.dv, fh = w.floorH;
  const all = pieces(r, cuts), gone = all.filter((p) => removes(p.k));
  const coats = cuts.filter((k) => k.coat && !k.blank);
  const coatAt = (s: number, y: number) => { let c: Surf = G.wall; for (const k of coats) if (k.s0 <= s && k.s1 >= s && k.y0 <= y && k.y1 >= y) c = k.coat!; return c; };
  const paint = (c: Surf, id: number, b: number) => { m.col = c.c; m.surf = c.s; m.style = id; m.bay = b; P.grid = true; };
  const flat = (q: Rect) => {
    for (const p of pieces(q, cuts)) {
      if (p.k && !p.k.coat) continue;
      if (p.k?.blank) paint(p.k.coat!, 0, 0); else paint(p.k?.coat ?? G.wall, G.id, bay);
      P.front(p.s0, p.s1, p.y0, p.y1);
    }
  };
  const fill = (q: Rect) => { for (const p of gone) if (p.k?.coat && meet(p, q)) { paint(p.k.coat, 0, 0); P.front(Math.max(p.s0, q.s0), Math.min(p.s1, q.s1), Math.max(p.y0, q.y0), Math.min(p.y1, q.y1)); } };
  const j0 = Math.floor((r.y0 + dv) / fh + 1e-3), j1 = Math.ceil((r.y1 + dv) / fh - 1e-3);
  if ((j1 - j0) * (G.run ? 1 : (r.s1 - r.s0) / bay) > MOST) return false;
  const Y = (j: number) => j * fh - dv;
  const from = m.ni;

  const jobs: Job[] = [], rest: Rect[] = [];
  const clamp = (q: Rect): Rect => ({ s0: Math.max(q.s0, r.s0), s1: Math.min(q.s1, r.s1), y0: Math.max(q.y0, r.y0), y1: Math.min(q.y1, r.y1) });
  const job = (q: Rect, coat: Surf, depth: number, extra: Rect[] = [], fit?: Fit[]) => {
    const keep = clamp(q), out = [...gone.filter((g) => meet(g, q)), ...extra];
    jobs.push({ ...q, coat, depth, out, keep, fit });
  };

  if (G.run) {
    for (let j = j0; j < j1; j++) {
      const f = Y(j), lo = f + w.sill, hi = lo + w.h, band: Rect = { s0: r.s0, s1: r.s1, y0: f, y1: f + fh };
      const stop = lo < r.y0 - NICK || hi > r.y1 + NICK ? [[r.s0, r.s1] as [number, number]]
        : union([...gone.filter((g) => g.y0 < hi - NICK && g.y1 > lo + NICK).map((g): [number, number] => [g.s0, g.s1]), ...G.blocked(r.s0, r.s1, lo, hi)], SHORTEST);
      let x = r.s0;
      for (const [a, b] of outside(r.s0, r.s1, stop)) {
        if (b - a < SHORTEST) continue;
        const depth = G.room(a, b, lo, hi);
        if (depth < LEAST - 1e-6) continue;
        if (a > x) rest.push(clamp({ ...band, s0: x, s1: a }));
        job({ ...band, s0: a, s1: b }, coatAt((a + b) / 2, (lo + hi) / 2), depth);
        x = b;
      }
      if (r.s1 > x) rest.push(clamp({ ...band, s0: x }));
    }
  } else {
    const n = Math.max(1, w.group), gap = gapOf(w), gw = w.w / n, side = (bay - w.w) / 2;
    const sp = w.splay ? Math.max(0, Math.min(w.splay, side - 0.02)) : 0, sx = n > 1 ? Math.min(sp, gap) : sp;
    const apart = n > 1 && !w.splay && w.mode !== MODE.store && !(w.trimBits & (TRIM.shutters | TRIM.keystone));
    const trims = (w.mode === MODE.punched || w.mode === MODE.curtain) && !w.splay && !w.mulled && !isDeck(w) && cuts.length > 0;
    const i0 = Math.floor((r.s0 + du) / bay + 1e-3), i1 = Math.ceil((r.s1 + du) / bay - 1e-3);
    for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) {
      const c = i * bay - du, f = Y(j), lo = f + w.sill, hi = lo + w.h, cell: Rect = { s0: c, s1: c + bay, y0: f, y1: f + fh };
      const g0 = c + side, g1 = g0 + w.w, glass: Rect = { s0: g0, s1: g1, y0: lo, y1: hi };
      const near = gone.filter((g) => meet(g, cell));
      const fit: Fit[] = [];
      const ok = Array.from({ length: n }, (_, k) => {
        const a = g0 + k * gw + gap, q = { s0: a - sx, s1: a + gw - 2 * gap + sx, y0: lo - sp, y1: hi + sp }, now = fitOf(q, r, near, trims);
        if (now !== q) fit.push({ was: q, now });
        return !!now;
      }), count = ok.filter(Boolean).length;
      if (!count || (count < n && !apart) || G.doors.some((d) => meet(d, glass, 0)) || G.room(g0, g1, lo, hi) < LEAST) { rest.push(clamp(cell)); continue; }
      const extra: Rect[] = [];
      if (count < n) for (let k = 0; k < n; k++) if (!ok[k]) {
        const q = { s0: k ? g0 + k * gw : c, s1: k < n - 1 ? g0 + (k + 1) * gw : c + bay, y0: f, y1: f + fh };
        extra.push(q); rest.push(clamp(q));
      }
      const k0 = ok.indexOf(true);
      job(cell, coatAt(count < n ? g0 + (k0 + 0.5) * gw : c + bay / 2, (lo + hi) / 2), G.depth, extra, fit.length ? fit : undefined);
    }
  }
  if (!jobs.length) return false;

  const clean = (q: Job) => !q.out.length && !q.fit && inside(q, r);
  const merged: Job[] = [];
  for (const q of jobs) {
    const p = G.run ? merged.find((o) => Math.abs(o.y1 - q.y0) < 1e-4 && o.s0 === q.s0 && o.s1 === q.s1) : merged[merged.length - 1];
    if (p && clean(p) && clean(q) && p.s0 === q.s0 && p.s1 === q.s1 && Math.abs(p.y1 - q.y0) < 1e-4 && p.coat === q.coat && Math.abs(p.depth - q.depth) < 1e-3) { p.y1 = p.keep.y1 = q.y1; continue; }
    merged.push(q);
  }
  const edge = around(r);
  for (const q of merged) {
    if (clean(q)) { if (!G.lay(q.s0, q.s1, q.y0, q.y1, q.coat, q.depth)) flat(q.keep); continue; }
    const out = [...edge, ...q.out];
    if (!clipPen(P, out, () => G.lay(q.s0, q.s1, q.y0, q.y1, q.coat, q.depth, q.fit))) { flat(q.keep); continue; }
    for (const { was, now } of q.fit ?? []) if (now) for (const g of less(was, [now, ...out])) { paint(q.coat, row.skin, bay); P.front(g.s0, g.s1, g.y0, g.y1, -G.channel); }
    if (G.channel) closeChannel(G, q, q.keep, q.out, q.coat);
    for (const p of less(q.keep, q.out.filter((o) => !gone.includes(o as Piece)))) fill(p);
  }
  for (const q of rest) flat(q);
  paint(G.wall, G.id, bay);
  P.grid = false; P.reach = Infinity; P.member = 0;
  if (coats.length) exactCoats(m, P.e, coats, r.s0, r.s1, r.y0, r.y1, from, row);
  return true;
}

function closeChannel(G: Grid, q: Rect, keep: Rect, out: Rect[], coat: Surf) {
  const P = G.pen, w = G.row.w, side = (G.bay - w.w) / 2, gap = gapOf(w);
  const wide = w.trimBits & TRIM.surround ? Math.max(gap, Math.min(0.11, side - 0.02 + gap)) - gap : 0;
  const a = q.s0 + side - wide, b = q.s1 - side + wide, d = -G.channel;
  P.paint(coat);
  const stops: Rect[] = [...out, { s0: a, s1: b, y0: -FAR, y1: keep.y0 }, { s0: a, s1: b, y0: keep.y1, y1: FAR }];
  for (const o of stops) {
    const x0 = Math.max(a, o.s0, keep.s0), x1 = Math.min(b, o.s1, keep.s1);
    if (x1 - x0 < 1e-3) continue;
    for (const [y, dir] of [[o.y1, 1], [o.y0, -1]]) {
      if (y <= q.y0 + 1e-3 || y >= q.y1 - 1e-3 || y < keep.y0 - 1e-3 || y > keep.y1 + 1e-3) continue;
      const t = y + dir * 0.01;
      if (t < keep.y0 || t > keep.y1 || out.some((p) => p.s0 < (x0 + x1) / 2 && p.s1 > (x0 + x1) / 2 && p.y0 < t && p.y1 > t)) continue;
      P.quad([x0, y, 0, x1, y, 0, x1, y, d, x0, y, d], 0, dir, 0, 0.8, 0.7);
    }
  }
}

const isRun = (w: Win) => (w.mode === MODE.ribbon || w.mode === MODE.curtain) && (w.lift ?? 0) > -1.5;
const takes = (w: Win | undefined, bay: number): w is Win => !!w && !(w.mode === MODE.curtain && (w.lift ?? 0) > -0.5 && !(w.trimBits & TRIM.spandrel)) && modellable(w, bay, isRun(w));
const crowded = (behind: readonly Behind[], s0: number, s1: number, y0: number, y1: number) => behind.some((z) => z.room - 0.03 < LEAST && meet(z, { s0, s1, y0, y1 }, 0.05));

interface Behind extends Rect { room: number }

export interface Host {
  pen: Pen; row: Row; id: number; wall: Surf; depth: number; channel: number; doors: Rect[];
    onWall: boolean;
  room(s0: number, s1: number, y0: number, y1: number): number;
  behind(): readonly Behind[] | null;
  lay(s0: number, s1: number, y0: number, y1: number, coat: Surf): boolean;
}

export class Parts {
  readonly pierced = new Pierced();
  cuts: Cut[] | null = null;
  private done = false;
  fixed = 0;
  private fits: Fit[] | undefined;
  private model: Model;
  private mass: Mass | null = null;
  private drawn: Room | null = null;
  private asking: Win | undefined;
  private through = false;

  constructor(model: Model) { this.model = model; }

  begin(m: MeshBuf, i: number) { if (this.model.masses.length > 1 && !this.model.site) this.pierced.begin(m, i); }

  private walls(q: Mass) {
    if (this.mass !== q || !this.drawn) { this.mass = q; this.drawn = new Room(this.model, q); }
    return this.drawn;
  }
  private pierces(w: Win | undefined, m: MeshBuf) {
    return !!w && this.pierced.holds(m) && (w.mode === MODE.punched || w.mode === MODE.curtain || w.mode === MODE.ribbon) && !w.splay && !isDeck(w);
  }

  clear(e: Edge, q: Mass, s0: number, s1: number, y0: number, y1: number, depth: number, m?: MeshBuf, hides = true) {
    const R = this.walls(q);
    if (hides && R.buried(e, s0, s1, y0, y1)) return 0;
    const got = R.at(e, s0, s1, y0, y1, depth);
    if (got >= LEAST || !m || !this.pierces(this.asking, m) || !R.pierces(e, s0, s1, y0, y1, depth)) return got;
    this.through = true;
    return depth;
  }

  cell(P: Pen, w: Win, mid: number, lo: number, hi: number, onWall: boolean, room: () => number) {
    this.asking = onWall ? w : undefined; this.through = false;
    const depth = room();
    this.asking = undefined;
    if (this.through) {
      this.through = false;
      const n = Math.max(1, w.group), gap = gapOf(w), gw = w.w / n;
      for (let k = 0; k < n; k++) {
        const a = mid - w.w / 2 + k * gw + gap, t = this.fitAt(a), o = t ? t.now : { s0: a, s1: a + gw - 2 * gap, y0: lo, y1: hi };
        if (o) this.pierced.add(P.e, o, depth);
      }
    }
    return depth;
  }
  private fitAt(a: number) { return this.fits?.find((t) => Math.abs(t.was.s0 - a) < 1e-3); }
  get fitted() { return !!this.fits; }
  fit(a: number) { return this.fitAt(a)?.now ?? undefined; }

  wants(w: Win | undefined, bay: number, cuts: Cut[], s0: number, s1: number, y0: number, y1: number, du: number, dv: number) {
    if (!cuts.length || !takes(w, bay)) return false;
    return !(cuts.every((k) => !removes(k)) && onGrid(y0, y1, w.floorH, dv) && (isRun(w) || onGrid(s0, s1, bay, du)));
  }
  under(cuts: Cut[], lay: () => unknown) {
    this.cuts = cuts; this.done = false;
    try { lay(); return this.done; } finally { this.cuts = null; }
  }

  lay(host: () => Host, P: Pen, w: Win, s0: number, s1: number, y0: number, y1: number, q: Mass): boolean {
    const cuts = this.cuts, bay = P.m.bay;
    if (!takes(w, bay)) return false;
    const run = isRun(w), whole = onGrid(y0, y1, w.floorH, P.dv);
    if (!cuts && !run) return false;
    const H = host(), m = P.m, e = P.e, depth = H.depth;
    const behind = run ? H.behind() : null;
    if (!cuts && whole && !(behind && crowded(behind, s0, s1, y0, y1))) return false;
    const R = behind ? this.walls(q) : null, pass: [number, number][] = [];
    return (this.done = layWhole({
      pen: P, row: H.row, id: H.id, bay, wall: H.wall, run, depth, channel: run ? 0 : H.channel, doors: H.doors,
      room: (a, b, lo, hi) => {
        if (!R) return H.room(a, b, lo, hi);
        this.asking = H.onWall ? w : undefined; this.through = false;
        const got = this.clear(e, q, a, b, lo, hi, depth, m, crowded(behind!, a, b, lo, hi));
        this.asking = undefined;
        if (this.through) { this.through = false; pass.push([a, lo]); }
        return got;
      },
      blocked: (a, b, lo, hi) => (!R || (H.onWall && this.pierces(w, m) && R.pierces(e, a, b, lo, hi, depth)) ? [] : R.blocked(e, a, b, lo, hi)),
      lay: (a, b, lo, hi, coat, deep, fit) => {
        this.fits = fit;
        m.col = coat.c; m.surf = coat.s; m.style = H.id; m.bay = bay;
        this.fixed = run ? Math.max(LEAST, deep) : 0;
        for (const [x, y] of pass) if (x === a && y > lo && y < hi) this.pierced.add(e, { s0: a, s1: b, y0: y, y1: y + w.h }, this.fixed);
        try { return H.lay(a, b, lo, hi, coat); } finally { this.fits = undefined; this.fixed = 0; }
      },
    }, { s0, s1, y0, y1 }, cuts ?? []));
  }
}
