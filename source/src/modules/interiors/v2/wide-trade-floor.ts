import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { itemRect, type Item, type Npc } from '../furnish.ts';
import { keepOut } from '../gen/ease-clear.ts';
import { isVehicle } from '../indoor-cars.ts';
import { clamp, inPoly, inset, overlaps, rArea, rCenter, rd, rw, type Rect } from '../geom.ts';
import { clearAt, type Side } from '../looks/site.ts';
import type { PRoom } from '../plan.ts';
import type { Floor, Laid } from './pass.ts';
import { gear, type Piece } from './rule-workshop-gear.ts';
import { ahead, bit, dist, facing, neg, pos, Shop, side, type Bit } from './shops-floor.ts';
import type { Trade as Goods } from './swap-goods-bench.ts';
import { isStocked, stocked, type Stocked } from './wide-trade-stock.ts';
import { KIT, kit, type Fitted, type Kit } from './wide-trade-gear.ts';

export type What = Piece | `!${Kit}` | `#${Stocked}`;

export const idOf = (it: Fitted) => it.fix ?? (it.model ? it.model.split('|')[0].replace(/^furn_/, '') : `${it.kind}/${it.src ?? ''}`);
export const cover = (l: Item[]) => l.reduce((s, i) => s + (i.y < 0.3 && i.h > 0.3 ? i.w * i.d : 0), 0);
export const SHELF = /^(work:shelving|util_storage_shelf)$/, LOAD = /^(work:load|util_pallet)$/, BENCH = /^(work:bench|util_workbench)$/;
const around = (p: XZ, k: number): Rect => ({ x0: p[0] - k, x1: p[0] + k, z0: p[1] - k, z1: p[1] + k });

export class Mend {
  f: Floor; r: PRoom; S: Shop; had: Fitted[]; npcs: Npc[];
  goods: Goods = 'general';
  changed = 0;
  k: number;
  walls: Side[];
  long: XZ;
  narrow: number;
  private used = new Map<string, number>();

  constructor(f: Floor, r: PRoom, laid: Laid) {
    this.f = f; this.r = r; this.had = laid.items.slice(); this.npcs = laid.npcs.slice();
    this.long = rw(r.inner) >= rd(r.inner) ? [1, 0] : [0, 1];
    this.narrow = Math.min(rw(r.inner), rd(r.inner));
    this.S = this.open(); this.k = Math.floor(this.S.R() * 12);
    this.walls = this.S.walls.filter((s) => !s.w.gap);
  }
  reopen() { this.S = this.open(); }
  private open() {
    const S = new Shop(this.f, this.r, this.had);
    for (const q of keepOut(this.r)) S.reserve(q);
    for (const l of this.f.plan.links) if (l.room === this.r.i) S.reserve(around(l.at, 1.2));
    for (const it of this.had) {
      if (isVehicle(it)) S.reserve(itemRect({ ...it, w: Math.max(it.w, 2.5) + 1.4, d: Math.max(it.d, it.kind === 'engine_truck' ? 10 : 6.8) + 1.6 }));
      else if (/car_lift|work:lift/.test(idOf(it))) S.reserve(itemRect({ ...it, w: it.w + 1.0, d: 6.4 }));
    }
    for (const n of this.npcs) if (n.role !== 'sit') S.reserve(around([n.x, n.z], 0.5));
    return S;
  }
  drop(drop: (it: Fitted) => boolean) {
    const gone = this.had.filter(drop);
    if (!gone.length) return 0;
    const under = gone.filter((g) => g.y < 0.3 && g.h > 0.3).map((g) => inset(itemRect(g), -0.05)), out = new Set(gone);
    this.had = this.had.filter((i) => !out.has(i) && !(i.y > 0.4 && i.y < 1.3 && !i.solid && under.some((q) => i.x > q.x0 && i.x < q.x1 && i.z > q.z0 && i.z < q.z1)));
    this.had.push(...this.S.items);
    this.reopen();
    return gone.length;
  }
  get all(): Fitted[] { return [...this.had, ...this.S.items]; }
  get cover() { return cover(this.all) / this.r.area; }
  find(re: RegExp) { return this.all.filter((i) => re.test(idOf(i))); }
  n(per: number, lo: number, hi: number) { return this.S.count(this.r.area / per, lo, hi); }

  make(what: What): Fitted | null {
    const t = this.k++, i = this.r.i;
    const it = what[0] === '!' ? kit(what.slice(1) as Kit, i, t) : what[0] === '#' ? stocked(what.slice(1) as Stocked, this.goods, i, t) : gear(what as Piece, i, t);
    return it.h > this.r.h - 0.15 ? null : it;
  }

  swap(it: Fitted, what: What, grow = 0.15): boolean {
    const m = this.make(what);
    if (!m || m.w > it.w + grow || m.d > it.d + grow) return false;
    const f = facing(it), back = this.walled(it), [x, z] = back ? ahead(pos(it), f, (m.d - it.d) / 2) : pos(it);
    const now = { ...m, x, z, yaw: it.yaw }, q = itemRect(now);
    const at = this.had.indexOf(it);
    if (at < 0 || !this.S.inside(q)) return false;
    const on = inset(itemRect(it), 0.02);
    if (this.had.some((o) => o !== it && o.y > 0.4 && o.y < it.h + 0.1 && o.x > on.x0 && o.x < on.x1 && o.z > on.z0 && o.z < on.z1)) return false;
    this.had[at] = now; this.changed++;
    return true;
  }
  swapSome(re: RegExp, list: What[], most: number, every = 1, grow = 0.15) {
    let n = 0, j = 0;
    this.had.filter((i) => re.test(idOf(i))).forEach((it, i) => {
      if (n >= most || i % every) return;
      for (let e = 0; e < list.length; e++) if (this.swap(it, list[(j + e) % list.length], grow)) { n++; j += e + 1; break; }
    });
    return n;
  }
  restock() {
    let n = 0;
    this.had = this.had.map((it) => {
      const p = it.fix?.startsWith('work:') ? it.fix.slice(5) : '';
      if (it.model || !isStocked(p)) return it;
      this.changed++;
      return { ...it, fix: `wt:stock:${p}:${this.goods}`, tint: (n++ * 5 + this.r.i) % 12 };
    });
    return n;
  }
  walled(it: Item) {
    const [x, z] = ahead(pos(it), facing(it), -(it.d / 2 + 0.45));
    return !inPoly(this.r.poly, x, z);
  }

  private group(what: What | What[], pair = false): Bit[] | null {
    const one = Array.isArray(what) ? what[0] : what, a = this.make(one);
    if (!a) return null;
    if (!pair && !Array.isArray(what)) return [bit(a)];
    const b = this.make(Array.isArray(what) ? what[1] : one) ?? a, o = a.w / 2 + 0.06, p = b.w / 2 + 0.06;
    return [bit(a, -p, 0), bit(b, o, 0)];
  }

  wall(what: What, goal?: XZ, o: { front?: number; gap?: number; glass?: boolean } = {}): Fitted | null {
    const g = this.group(what);
    if (!g) return null;
    const at = goal ?? this.spread(), it = g[0].it, half = it.w / 2 + 0.05;
    const opt = { front: o.front ?? (this.narrow < 4 ? 0.6 : 1.0), gap: o.gap ?? 0.15 };
    const spots: { s: Side; t: number; k: number }[] = [];
    for (const s of this.walls) {
      const step = Math.max(0.6, s.len / 30);
      for (let t = half; t <= s.len - half; t += step) if (this.S.backs(s, t, half, 0.3, true)) spots.push({ s, t, k: dist(s.at(t), at) });
    }
    spots.sort((a, b) => a.k - b.k);
    let got: Fitted[] | null = null;
    for (const glass of o.glass || it.h < 1.3 ? [false, true] : [false]) {
      let tries = 0;
      for (const { s, t } of spots) {
        if (!this.S.backs(s, t, half - 0.05, it.h, glass)) continue;
        const [x, z] = s.at(t, it.d / 2 + 0.03);
        if (!this.S.free(itemRect({ x, z, w: it.w, d: it.d, yaw: yawFromDir(s.n[0], s.n[1]) }))) continue;
        got = this.S.onWall(g, s, t, { ...opt, glass });
        if (got || ++tries > 12) break;
      }
      if (got) break;
    }
    if (got) { this.changed++; this.note(what); }
    return got?.[0] ?? null;
  }
  private turn = 0;
  spread(): XZ {
    const c = rCenter(this.r.inner), a = Math.atan2(c[1] - this.S.entry[1], c[0] - this.S.entry[0]) + this.turn++ * 2.4;
    return [c[0] + Math.cos(a) * rw(this.r.inner) * 0.5, c[1] + Math.sin(a) * rd(this.r.inner) * 0.5];
  }
  private note(w: What) { this.used.set(w, (this.used.get(w) ?? 0) + 1); }

  line(list: What[], most: number, o: { front?: number; cap?: number; upTo?: number } = {}) {
    let n = 0, miss = 0;
    for (let i = 0; n < most && miss < list.length && this.cover < (o.upTo ?? 1); i++) {
      const w = list[i % list.length];
      if ((this.used.get(w) ?? 0) < (o.cap ?? 99) && this.wall(w, undefined, o)) { n++; miss = 0; } else miss++;
    }
    return n;
  }

  stand(what: What | What[], goal: XZ, o: { gap?: number; edge?: number; reach?: number; pair?: boolean; fs?: XZ[] } = {}): Fitted[] | null {
    const g = this.group(what, o.pair);
    if (!g) return null;
    const q = this.S.span(g), w = rw(q), d = rd(q), cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2, edge = o.edge ?? 1.2;
    const to = (f: XZ): XZ => ((this.S.entry[0] - goal[0]) * f[0] + (this.S.entry[1] - goal[1]) * f[1] < 0 ? neg(f) : f);
    const fs = o.fs ?? [to(side(this.long)), to(this.long)];
    let tries = 0;
    for (const p of this.S.spots(goal, 0.8, o.reach ?? 6)) {
      if (!this.S.free(around(p, 0.3))) continue;
      for (const f of fs) {
        const [x, z] = ahead(p, f, cz, cx);
        if (!this.S.inside(inset(itemRect({ x, z, w, d, yaw: yawFromDir(f[0], f[1]) }), -edge))) continue;
        const got = this.S.put(g, p, f, o.gap ?? 1.2);
        if (got) { this.changed += got.length; return got; }
      }
      if (++tries > 14) break;
    }
    return null;
  }

  fill(list: (What | What[])[], most: number, o: { per?: number; gap?: number; edge?: number; upTo?: number; pair?: boolean; fs?: XZ[] } = {}) {
    if (most <= 0) return 0;
    const b = this.r.box, step = clamp(Math.sqrt(o.per ?? 25), 3, 8), nx = Math.max(1, Math.round(rw(b) / step)), nz = Math.max(1, Math.round(rd(b) / step)), cells: XZ[] = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const p: XZ = [b.x0 + ((i + 0.5) / nx) * rw(b), b.z0 + ((j + 0.5) / nz) * rd(b)]; if (inPoly(this.r.poly, p[0], p[1])) cells.push(p); }
    cells.sort((p, q) => dist(p, this.S.entry) - dist(q, this.S.entry));
    let n = 0, fi = 0, fails = 0;
    for (const p of cells) {
      if (n >= most || fails > 6 || this.cover >= (o.upTo ?? 1)) break;
      let ok = false;
      for (let e = 0, tried = 0; e < list.length && tried < 2; e++) {
        const w = list[(fi + e) % list.length];
        tried++;
        if (this.stand(w, p, { ...o, reach: step * 0.5 })) { fi += e + 1; n++; ok = true; break; }
      }
      fails = ok ? 0 : fails + 1;
    }
    return n;
  }

  hang(it: Fitted | null, y: number, goal?: XZ): Fitted | null {
    if (!it) return null;
    y = Math.min(y, this.r.h - it.h - 0.2);
    if (y < 0.3) return null;
    const half = it.w / 2, near = this.all.filter((o) => o.y + o.h > y - 0.1 && o.y < y + it.h + 0.1).map((o) => ({ o, q: itemRect(o) }));
    const cands: { s: Side; t: number; k: number }[] = [];
    for (const s of this.walls) {
      const step = Math.max(0.5, s.len / 40), face = -(s.n[0] * this.S.inward[0] + s.n[1] * this.S.inward[1]);
      for (let t = half + 0.3; t <= s.len - half - 0.3; t += step) {
        if (!clearAt(s.w, t, half + 0.2, y - 0.1, y + it.h + 0.1) || s.w.cuts.some((c) => c.kind !== 'window' && c.t0 < t + half + 0.6 && c.t1 > t - half - 0.6)) continue;
        const p = s.at(t);
        cands.push({ s, t, k: goal ? -dist(p, goal) : face * 2 - Math.abs(t - s.len / 2) * 0.2 - Math.abs(dist(p, this.S.entry) - 10) * 0.3 });
      }
    }
    cands.sort((a, b) => b.k - a.k);
    for (const { s, t } of cands.slice(0, 200)) {
      const yaw = yawFromDir(s.n[0], s.n[1]), [cx, cz] = s.at(t, 0.4), q = itemRect({ x: cx, z: cz, w: it.w + 0.5, d: 0.9, yaw });
      if (near.some((o) => overlaps(o.q, q))) continue;
      const [x, z] = s.at(t, it.d / 2 + 0.03);
      if (!inPoly(this.r.poly, x, z)) continue;
      const got = { ...it, x, z, y, yaw };
      this.S.items.push(got); this.changed++;
      return got;
    }
    return null;
  }
  hangAll(list: [What, number][], most: number) {
    let n = 0;
    for (let i = 0, miss = 0; n < most && miss < list.length; i++) { const [w, y] = list[i % list.length]; if (this.hang(this.make(w), y, this.spread())) { n++; miss = 0; } else miss++; }
    return n;
  }
  sign(text: string, bg: number, fg: number, rustic = false) {
    const w = this.r.area < 60 ? 1.5 : this.r.area < 200 ? 2.4 : 3.2, e = `${bg.toString(16)},${fg.toString(16)},${text}`;
    const it = rustic ? gear('nameboard', this.r.i, 0, e, [w, w / 5, 0.04]) : kit('plate', this.r.i, 0, e, [w, w / 5, 0.04]);
    return this.hang(it, this.r.h > 4 ? 2.5 : 2.1) ?? this.hang(it, 1.6);
  }
  lay(what: Kit, q: Rect) {
    if (!this.S.inside(q) || rArea(q) < 1) return;
    const [x, z] = rCenter(q);
    this.S.items.push({ ...kit(what, this.r.i, this.k++, '', [+rw(q).toFixed(1), KIT[what][1][1], +rd(q).toFixed(1)]), x, z });
  }
  done(): Laid { return { items: this.all, npcs: this.npcs }; }
}
