
import { CELL, LAYER, Patch, span, type Built } from '../../../nature/built.ts';
import { FLOOR, GAP, Shaper, place, raised, reachOf, type Hull, type Pose } from '../../../nature/canopy.ts';
import { FIT, reshape, side } from '../../../nature/fit.ts';
import type { Layout, Tree } from '../../../nature/layout.ts';
import { heroesFor, type Hero } from '../../../nature/realism/sctrees-area.ts';
import { clears, packLift, scaleOf, stemOf, unpackLift, type DressArgs, type Near, type Worn } from '../../../nature/roadside.ts';
import { hash2 } from '../../../nature/site.ts';
import { MIX, SPECIES, isConifer, pickSpecies, speciesIndex, type Mix } from '../../../nature/species.ts';
import { SUNK, depthIn, drawn, unraised, foliageOf, highest, kneeOf, liftWithin, packedStretch, poseOf, stretchOf, type Foliage, type Strain, type TreeModel } from './foliage.ts';
import type { Head, Surroundings } from './open-air.ts';

export const WALK_CLEAR = 2.4;
const BRUSH = 0.3;
const STRAY = 0.005;
const AIR = 0.9;
const SAPLING = 5;

const GENTLE: Strain = { stretch: 1.5, depth: 0.78, share: 0.5 };
const GENTLE_CONE: Strain = { stretch: 1.5, depth: 0.85, share: 0.35 };
const FIRM: Strain = { stretch: 2, depth: 0.68, share: 0.55 };
const FIRM_CONE: Strain = { stretch: 2.2, depth: 0.78, share: 0.4 };
export const STRETCHED = 1.8, SMEARED = 2;

const BROAD = MIX.street.filter(([id, w]) => w > 0 && !isConifer(id));

export interface Settled { worn: Worn[]; fits: Float32Array }
export interface Cleared { id: string; x: number; z: number; why: string; how: string }
export interface Tally { walks: number; heads: number; stretched: number; raised: number; pruned: number; swapped: number; retyped: number; moved: number; dropped: number; eased: number; left: number }

interface Cand { sp: number; radius: number; x: number; y: number; z: number; yaw: number; w: Worn; fit: Float32Array; how: keyof Tally; cost: number }
interface Fault { walk: number; head: number; dx: number; dz: number; top: number }

const conifer = (sp: number) => isConifer(SPECIES[sp].id);

export const headroom = (H: number) => (H < SAPLING ? 0 : Math.min(WALK_CLEAR, H * 0.4));

class Walks {
  private x0: number; private z0: number; private n: number; private y: number; private at: Float32Array; private S: Surroundings;
  any = false;
  constructor(S: Surroundings, x: number, y: number, z: number, r: number, look: boolean) {
    this.S = S; this.y = y; this.n = Math.ceil((2 * r) / 0.5); this.x0 = x - r; this.z0 = z - r;
    this.at = new Float32Array(look ? this.n * this.n : 0).fill(Infinity);
    if (look) for (let j = 0; j < this.n && !this.any; j += 2) for (let i = 0; i < this.n; i += 2) if (!Number.isNaN(this.cell(i, j))) { this.any = true; break; }
  }
  private cell(i: number, j: number) {
    const k = j * this.n + i;
    if (this.at[k] === Infinity) this.at[k] = this.S.walk(this.x0 + (i + 0.5) * 0.5, this.z0 + (j + 0.5) * 0.5, this.y);
    return this.at[k];
  }
  height(x: number, z: number) {
    if (!this.at.length) return NaN;
    const i = Math.floor((x - this.x0) * 2), j = Math.floor((z - this.z0) * 2);
    return i < 0 || j < 0 || i >= this.n || j >= this.n ? NaN : this.cell(i, j);
  }
}

export class CrownClearer {
  private a: DressArgs; private models: readonly TreeModel[]; private built: Built; private S: Surroundings;
  private ground: (x: number, z: number) => number;
  private leaves: (Foliage | null | undefined)[] = [];
  private shaper = new Shaper();
  private patch = new Patch();
  private heroes: Hero[];
  private drop = new Set<Tree>();
  readonly tally: Tally = { walks: 0, heads: 0, stretched: 0, raised: 0, pruned: 0, swapped: 0, retyped: 0, moved: 0, dropped: 0, eased: 0, left: 0 };
  readonly rows: Cleared[] = [];

  constructor(a: DressArgs, built: Built, S: Surroundings, ground = a.ground) {
    this.a = a; this.models = a.models as readonly TreeModel[]; this.built = built; this.S = S; this.ground = ground;
    this.heroes = this.models.flatMap((m, model) => (m.authored?.haunt?.regions.length ? [{ model, height: m.height, weight: m.authored.weight, haunt: { ...m.authored.haunt, spots: [] } }] : []));
  }

  private foliage(k: number) {
    if (this.leaves[k] === undefined) { const m = this.models[k]; this.leaves[k] = m.hull && m.meshes ? foliageOf(m.meshes) : null; }
    return this.leaves[k];
  }

  run(d: Settled, within: (x: number, z: number) => boolean = () => true) {
    const L: Layout = this.a.L;
    L.trees.forEach((t, i) => { if (within(t.x, t.z)) this.one(t, i, d); });
    if (!this.drop.size) return;
    const worn: Worn[] = [], fits = new Float32Array((L.trees.length - this.drop.size) * FIT);
    L.trees.forEach((t, i) => { if (this.drop.has(t)) return; fits.set(d.fits.subarray(i * FIT, (i + 1) * FIT), worn.length * FIT); worn.push(d.worn[i]); });
    L.resettle(this.drop);
    d.worn = worn; d.fits = fits;
  }

  private pose(t: Tree, c: Cand, lift = c.w.lift): Pose { return poseOf(this.models[c.w.model].hull!, c.x, c.y, c.z, c.yaw, t.seed, { wide: c.w.wide, tall: c.w.tall, lift }); }

  private one(t: Tree, i: number, d: Settled) {
    const w0 = d.worn[i], m0 = this.models[w0.model], f0 = this.foliage(w0.model);
    if (!f0) return;
    const h0 = m0.hull!, home: Cand = { sp: t.sp, radius: t.radius, x: t.x, y: t.y, z: t.z, yaw: t.yaw, w: w0, fit: d.fits.slice(i * FIT, (i + 1) * FIT), how: 'left', cost: 0 };
    const p0 = this.pose(t, home), H0 = h0.top * w0.tall, reach0 = f0.reach * w0.wide;
    const stretched = stretchOf(h0, f0, w0.tall, w0.lift) > STRETCHED || packedStretch(w0.lift) > SMEARED;
    const low = H0 >= SAPLING && raised(p0.bend, f0.pts[1] * w0.tall) < headroom(H0) + 0.8;
    const heads = this.S.heads(t.x, t.z, Math.min(16, reach0 * 1.15 + AIR)).filter((q) => q.y - t.y < H0 + AIR);
    if (!stretched && !low && !heads.length) return;
    const haunt = m0.authored?.haunt;
    if (this.a.L.site.grounds?.moved.has(t.id) || haunt?.spots.some(([x, z]) => Math.hypot(x - t.x, z - t.z) < 6)) return;

    const walks = new Walks(this.S, t.x, t.y, t.z, Math.min(14, reach0 + 1), low && this.S.walkNear(t.x, t.z, reach0));
    const buried = heads.filter((q) => this.buries(h0, f0, p0, home.fit, q, 0));
    const walk0 = walks.any ? this.fault(t, home, walks, []).walk : 0;
    const overWalk = walk0 > this.stray(f0);
    if (!stretched && !overWalk && !buried.length) return;
    if (overWalk) this.tally.walks++;
    if (buried.length) this.tally.heads++;
    if (stretched) this.tally.stretched++;
    const why = [overWalk && 'walk', buried.length && 'head', stretched && 'stretch'].filter(Boolean).join('+');
    const note = (how: string) => this.rows.push({ id: t.id, x: Math.round(t.x * 10) / 10, z: Math.round(t.z * 10) / 10, why, how });

    const real = !!t.known || !!t.taxon, named = !!t.taxon;
    const far = overWalk || stretched ? 6 : 4, R = Math.min(22, Math.max(reach0, H0 * 0.45) + far);
    const W = new Walks(this.S, t.x, t.y, t.z, R, H0 >= SAPLING && (walks.any || this.S.walkNear(t.x, t.z, R)));
    if (walks.any) W.any = true;
    const keep = this.S.heads(t.x, t.z, R).filter((q) => buried.includes(q) || !this.buries(h0, f0, p0, home.fit, q, AIR));
    const inside0 = this.inside(h0, p0, home.fit);
    const ok = (c: Cand) => { const f = this.fault(t, c, W, keep, true); return f.walk <= this.stray(this.foliage(c.w.model)!) && f.head === 0; };

    const ctx = { t, home, W, keep, ok, inside0 };
    let best = this.shape(ctx, home, false);
    const consider = (c: Cand | null) => { if (c && (!best || c.cost < best.cost)) best = c; return !!c; };
    const fixed = named || (!overWalk && !stretched && !conifer(t.sp));
    if (!best) {
      for (const c of this.others(t, home, fixed)) if (consider(this.shape(ctx, c, false)) && best!.cost < c.cost + 0.25) break;
    }
    if (!best) consider(this.aside(ctx, far, real, [home]));
    if (!best && (overWalk || stretched || !real)) {
      const rest = this.others(t, home, fixed, true);
      for (const c of rest) if (consider(this.shape(ctx, c, false))) break;
      if (!best && (overWalk || stretched)) {
        for (const c of [home, ...rest]) if (consider(this.shape(ctx, c, true))) break;
        const slim = rest.filter((c) => c.w.model === home.w.model).slice(-1), other = rest.filter((c) => c.how === 'retyped').slice(0, 2);
        if (!best) consider(this.aside(ctx, far, real, [home, ...slim, ...other], true));
      }
    }
    if (!best && !real) {
      if (conifer(t.sp) && overWalk) { this.drop.add(t); this.a.L.grid.remove(t, t.x, t.z); this.tally.dropped++; note('dropped'); return; }
    }
    if (!best) {
      best = this.ease(ctx);
      if (!best) { this.tally.left++; note('left'); return; }
    }
    const b: Cand = best;
    if (b === home) { this.tally.left++; note('left'); return; }
    note(b.how);
    this.tally[b.how]++;
    if (b.x !== t.x || b.z !== t.z) { this.a.L.grid.remove(t, t.x, t.z); t.x = b.x; t.y = b.y; t.z = b.z; this.a.L.grid.add(t, t.x, t.z); }
    t.sp = b.sp; t.radius = b.radius; t.yaw = b.yaw;
    d.worn[i] = { ...b.w, shaped: true };
    d.fits.set(b.fit, i * FIT);
  }

  private stray(f: Foliage) { return Math.max(2, Math.floor((f.pts.length / 3) * STRAY)); }

  private buries(h: Hull, f: Foliage, p: Pose, fit: Float32Array, q: Head, air: number) {
    const ox = q.x - p.x, y = q.y - p.y, oz = q.z - p.z;
    if (Math.hypot(ox, oz) > f.reach * p.wide * 1.25 + air) return false;
    const size = Math.min(1.4, Math.max(0.8, (f.reach * p.wide) / 3));
    if (!air) {
      const need = q.lamp ? 6 : 4, n = this.around(h, f, p, fit, q, size, need);
      return n >= need || (n >= 2 && depthIn(h, f, p, fit, ox, y, oz) > 0.4);
    }
    const need = 3;
    return this.around(h, f, p, fit, q, Math.max(air, 1) * size, need) >= need || depthIn(h, f, p, fit, ox, y, oz) > 0.3;
  }

  private around(h: Hull, f: Foliage, p: Pose, fit: Float32Array, q: Head, r: number, most: number) {
    const o = [0, 0, 0, 0], P = f.pts, qx = q.x - p.x, qy = q.y - p.y, qz = q.z - p.z;
    let n = 0;
    for (let i = 0; i < P.length / 3; i++) {
      const y = raised(p.bend, P[i * 3 + 1] * p.tall);
      if (y < qy - r) continue;
      if (y > qy + r) break;
      drawn(h, f, p, fit, i, o);
      if ((o[0] - qx) ** 2 + (o[1] - qy) ** 2 + (o[2] - qz) ** 2 < r * r && ++n >= most) break;
    }
    return n;
  }

  private fault(t: Tree, c: Cand, W: Walks, heads: readonly Head[], quick = false): Fault {
    const h = this.models[c.w.model].hull!, f = this.foliage(c.w.model)!, p = this.pose(t, c), P = f.pts, o = [0, 0, 0, 0];
    const res: Fault = { walk: 0, head: 0, dx: 0, dz: 0, top: 0 }, stray = this.stray(f);
    if (W.any) {
      const clear = headroom(h.top * c.w.tall);
      for (let i = 0; i < P.length / 3; i++) {
        if (raised(p.bend, P[i * 3 + 1] * p.tall) > clear + 1.5) break;
        drawn(h, f, p, c.fit, i, o);
        const r = Math.hypot(o[0], o[2]);
        if (r < BRUSH + 0.2) continue;
        const k = (r - BRUSH) / r, gy = W.height(c.x + o[0] * k, c.z + o[2] * k);
        if (Number.isNaN(gy) || p.y + o[1] - gy >= clear || Number.isNaN(W.height(c.x + o[0], c.z + o[2]))) continue;
        res.walk++; res.dx += o[0]; res.dz += o[2]; res.top = Math.max(res.top, o[3]);
        if (quick && res.walk > stray) return res;
      }
    }
    for (const q of heads) {
      if (!this.buries(h, f, p, c.fit, q, AIR)) continue;
      const n = 10 + this.around(h, f, p, c.fit, q, AIR, 40);
      res.head += n; res.dx += (q.x - c.x) * n; res.dz += (q.z - c.z) * n;
      if (quick) return res;
    }
    return res;
  }

  private road(c: Cand): Near | null {
    const u = this.models[c.w.model].under;
    return u ? this.a.lanes.around(c.x, c.y, c.z, u.reach * c.w.wide + 0.5) : null;
  }
  private holds(c: Cand, near: Near | null) {
    const u = this.models[c.w.model].under;
    return !u || !near || clears(u, { x: c.x, y: c.y - SUNK, z: c.z, yaw: c.yaw, wide: c.w.wide, tall: c.w.tall, lift: c.w.lift, fit: c.fit, fitAt: 0 }, near);
  }

  private inside(h: Hull, p: Pose, fit: Float32Array) {
    const R = Math.min(24, reachOf(h, p.wide)) + 1;
    if (!this.built.any(p.x, p.z, R)) return 0;
    const P = this.built.patch(this.patch, p.x, p.y, p.z, R);
    if (!P.count) return 0;
    const o = [0, 0, 0, 0];
    let n = 0, hit = 0;
    for (let i = 0; i < h.pts.length; i += 3) {
      place(h, p, h.pts[i], h.pts[i + 1], h.pts[i + 2], o);
      if (o[1] < FLOOR + 0.7) continue;
      n++;
      const [x, z] = reshape(fit, 0, o[0], o[3], o[2]);
      if (P.hit(p.x + x, p.z + z, p.y + o[1], p.y + o[1])) hit++;
    }
    return n ? hit / n : 0;
  }

  private shape(ctx: Ctx, c0: Cand, firm: boolean): Cand | null {
    const { t, home } = ctx, m = this.models[c0.w.model], h = m.hull!, f = this.foliage(c0.w.model)!, cone = conifer(c0.sp);
    const strain = firm ? (cone ? FIRM_CONE : FIRM) : cone ? GENTLE_CONE : GENTLE;
    const same = c0.w.model === home.w.model && c0.x === home.x && c0.z === home.z && c0.w.wide === home.w.wide;
    const near = this.road(c0), stem = Math.min(1, stemOf({ height: t.height, sp: c0.sp }, m, c0.w.wide)), core = Math.max(0.15, Math.min(0.6, stem));
    if (near && !same && near.gap < stem + (c0.x === home.x && c0.z === home.z ? 0 : 0.3)) return null;
    const limit = Math.max(0.01, same ? ctx.inside0 + 0.005 : 0.01);
    const least = firm ? 0.45 : cone ? 0.7 : 0.6;

    const R = Math.min(24, reachOf(h, c0.w.wide)) + GAP + 0.5, walled = this.built.any(c0.x, c0.z, R);
    let P: Patch | null = null;
    if (walled) { P = this.built.patch(new Patch(), c0.x, c0.y - SUNK, c0.z, R); if (!P.count) P = null; }
    if (P && !same && P.nearest(c0.x, c0.z, Math.max(0.2, stem * 0.6), c0.y + FLOOR + 0.7, c0.y + 3.2)[0] < Infinity) return null;

    const fitted = (lift: number): Cand | null => {
      const c: Cand = { ...c0, w: { ...c0.w, lift }, fit: same ? c0.fit : new Float32Array(FIT) };
      if (P && !same) {
        const r = this.shaper.fit(h, this.pose(t, c), P, core, c.fit);
        if (r.roof < Infinity || r.keep < (firm ? 0.4 : 0.5)) return null;
      }
      return c;
    };
    const good = (c: Cand) => this.holds(c, near) && ctx.ok(c);
    const sound = (c: Cand) => this.inside(h, this.pose(t, c), c.fit) <= limit;
    const withLift = (c: Cand, lift: number): Cand => ({ ...c, w: { ...c.w, lift } });

    if (same && c0.w.lift > 0 && stretchOf(h, f, c0.w.tall, c0.w.lift) <= STRETCHED && packedStretch(c0.w.lift) <= SMEARED && good(c0)) return c0;
    const base = fitted(0);
    if (!base) return null;
    const lift = liftWithin(h, f, c0.w.tall, strain, (l) => good(withLift(base, l)));
    if (lift >= 0) {
      let c = lift && P && !same ? fitted(lift) : withLift(base, lift);
      if (c && !good(c)) c = null;
      if (c && sound(c)) return { ...c, how: same ? 'raised' : c0.how, cost: c0.cost + (lift ? (stretchOf(h, f, c.w.tall, lift) - 1) * 0.3 : 0) };
    }

    const knee = kneeOf(h, f, c0.w.tall), most = highest(h, c0.w.tall, knee, strain);
    const top = most > knee + 0.2 ? packLift(knee, Math.floor(most * 20) / 20, h.top * c0.w.tall) : 0;
    for (const l of top ? [0, top] : [0]) {
      const c = l && P && !same ? fitted(l) : withLift(base, l);
      if (!c) continue;
      const cut = this.prune(ctx, c, P, near, core, least);
      if (cut && good(cut.c) && sound(cut.c)) return { ...cut.c, how: same ? 'pruned' : c0.how, cost: c0.cost + 0.1 + (1 - cut.keep) };
    }
    return null;
  }

  private prune(ctx: Ctx, c: Cand, P: Patch | null, near: Near | null, core: number, least: number): { c: Cand; keep: number } | null {
    const { t } = ctx, h = this.models[c.w.model].hull!, f = this.foliage(c.w.model)!, p = this.pose(t, c);
    const fault = this.fault(t, c, ctx.W, ctx.keep), H = h.top * c.w.tall;
    const roadBad = !this.holds(c, near);
    let dx = fault.dx, dz = fault.dz;
    if (roadBad) { const l = Math.hypot(dx, dz) || 1; dx += near!.ux * l; dz += near!.uz * l; }
    const len = Math.hypot(dx, dz);
    if (len < 1e-3) return null;
    const ux = dx / len, uz = dz / len;

    if (c.fit[7] && P) {
      const Q = this.built.patch(new Patch(), c.x, c.y - SUNK, c.z, Math.min(24, reachOf(h, c.w.wide)) + GAP + 0.5);
      const mark = (x: number, z: number, lo: number, hi: number) => {
        const k = Q.cell(x, z);
        if (k < 0) return;
        const a = Math.max(0, Math.floor((lo - Q.y0) / LAYER)), b = Math.min(63, Math.floor((hi - Q.y0) / LAYER));
        if (!Q.bits[k * 2] && !Q.bits[k * 2 + 1]) Q.list[Q.count++] = k;
        Q.bits[k * 2] |= span(a, b, 0); Q.bits[k * 2 + 1] |= span(a, b, 1);
      };
      if (fault.walk > this.stray(f)) for (let j = 0; j < Q.n; j++) for (let i = 0; i < Q.n; i++) {
        const x = Q.x0 + (i + 0.5) * CELL, z = Q.z0 + (j + 0.5) * CELL;
        if ((x - c.x) ** 2 + (z - c.z) ** 2 > (f.reach * c.w.wide + 1) ** 2) continue;
        const gy = ctx.W.height(x, z);
        if (!Number.isNaN(gy)) mark(x, z, c.y + FLOOR + 0.1, Math.max(c.y + FLOOR + 0.7, gy + headroom(H)));
      }
      for (const q of ctx.keep) if (this.buries(h, f, p, c.fit, q, AIR)) for (let a = -1; a <= 1; a += 0.5) for (let b = -1; b <= 1; b += 0.5) if (a * a + b * b <= 1.1) mark(q.x + a, q.z + b, q.y - 0.8, q.y + 0.8);
      const fit = new Float32Array(FIT), r = this.shaper.fit(h, this.pose(t, c), Q, core, fit);
      return r.roof < Infinity || r.keep < least ? null : { c: { ...c, fit }, keep: r.keep };
    }

    let ceil = fault.top;
    for (const q of ctx.keep) if (this.buries(h, f, p, c.fit, q, AIR)) ceil = Math.max(ceil, unraised(p.bend, q.y - p.y + AIR));
    if (roadBad) ceil = Math.max(ceil, unraised(p.bend, near!.most));
    ceil = Math.min(ceil + 0.3, H + 1);
    let full = 0;
    const o = [0, 0, 0, 0], none = new Float32Array(FIT);
    for (let i = 0; i < f.pts.length / 3 && f.pts[i * 3 + 1] * p.tall <= ceil; i++) { drawn(h, f, p, none, i, o); full = Math.max(full, o[0] * ux + o[2] * uz); }
    if (full < core + 0.5) return null;
    const at = (keep: number): Cand => {
      const want = full * keep, fit = new Float32Array(FIT);
      fit.set([side(Math.min(0.6, (full - want) / (full - core)), want + 0.1), 0, 0, 0, ux, uz, ceil, core], 0);
      return { ...c, fit };
    };
    const fine = (q: Cand) => this.holds(q, near) && ctx.ok(q);
    if (!fine(at(least))) return null;
    let lo = least, hi = 1;
    for (let k = 0; k < 4; k++) { const mid = (lo + hi) / 2; if (fine(at(mid))) lo = mid; else hi = mid; }
    return { c: at(lo), keep: lo };
  }

  private others(t: Tree, home: Cand, named: boolean, wide = false): Cand[] {
    const by = this.a.bySpecies, out: Cand[] = [], cost0 = this.foliage(home.w.model)!.cost || 1;
    const H = this.models[home.w.model].hull!.top * home.w.tall;
    const add = (sp: number, radius: number, extra: number, how: keyof Tally, most: number) => {
      const list = [...(by[sp] ?? [])];
      const hero = this.heroes.length ? heroesFor([{ x: home.x, z: home.z, sp, height: H, radius, roll: t.roll, taxon: t.taxon }], this.heroes).get(0) : undefined;
      if (hero !== undefined) list.unshift(hero);
      const opts: Cand[] = [];
      for (const k of list) {
        const m = this.models[k];
        if (k === home.w.model || !this.foliage(k)) continue;
        const off = Math.abs(Math.log(H / m.height));
        if (off > (wide ? 0.75 : 0.5)) continue;
        const [w, tall] = scaleOf({ height: H, radius }, m);
        const heavy = Math.max(0, Math.log(this.foliage(k)!.cost / cost0 || 1));
        const cost = extra + off * 0.5 + heavy * 0.4 - (k === hero ? 0.15 : 0);
        opts.push({ ...home, sp, radius, w: { model: k, wide: w, tall, lift: 0 }, fit: new Float32Array(FIT), how, cost });
        if (wide) opts.push({ ...home, sp, radius, w: { model: k, wide: Math.max(tall * 0.8 * 0.92, w * 0.8), tall: tall * 0.92, lift: 0 }, fit: new Float32Array(FIT), how, cost: cost + 0.3 });
      }
      out.push(...opts.sort((a, b) => a.cost - b.cost).slice(0, most));
    };
    add(home.sp, home.radius, 0.15, 'swapped', wide ? 8 : 4);
    if (wide) {
      const { wide: w, tall } = home.w;
      for (const [a, b] of [[0.82, 1], [0.78, 0.9]]) out.push({ ...home, w: { model: home.w.model, wide: Math.max(tall * b * 0.78, w * a), tall: tall * b, lift: 0 }, fit: new Float32Array(FIT), how: 'pruned', cost: 0.4 + (1 - a) });
    }
    if (!named) {
      const mix: Mix = BROAD.filter(([id]) => speciesIndex(id) !== home.sp && (H <= 9 || id !== 'redbud') && by[speciesIndex(id)]?.length);
      if (mix.length) {
        const first = pickSpecies(mix, hash2(t.roll, 5, 11));
        for (const [id] of mix) {
          const sp = speciesIndex(id);
          add(sp, Math.max(home.radius, Math.min(14, H * SPECIES[sp].spread * 0.85)), (conifer(home.sp) ? 0.3 : 0.6) + (sp === first ? 0 : 0.2), 'retyped', 2);
        }
      }
    }
    return out.sort((a, b) => a.cost - b.cost).slice(0, wide ? 20 : 8);
  }

  private aside(ctx: Ctx, far: number, real: boolean, as: Cand[], firm = false): Cand | null {
    if (!as.length) return null;
    const { t, home } = ctx, L = this.a.L, site = L.site, near = this.road(home);
    if (!site.soft(t.x, t.z) || site.grounds?.coverAt(t.x, t.z) || this.S.bedded?.(t.x, t.z) || Math.abs(t.y - this.ground(t.x, t.z)) > 0.4) return null;
    const fault = this.fault(t, { ...home, w: { ...home.w, lift: 0 } }, ctx.W, ctx.keep);
    let dx = fault.dx, dz = fault.dz;
    if (near && home.w.lift) { const l = Math.hypot(dx, dz) || 1; dx += near.ux * l; dz += near.uz * l; }
    const away = Math.atan2(-dz, -dx), zone = site.areaAt(t.x, t.z)?.item, wall = site.wallGap(t.x, t.z), keep = site.keepGap(t.x, t.z);
    const drive = site.roadGap(t.x, t.z, false, true);
    const roomy = (x: number, z: number) => {
      if (!site.inBounds(x, z, 1) || site.treeless(x, z) || site.onPrint(x, z, 0.6) || (!real && site.crowds(x, z))) return false;
      if (site.wallGap(x, z) < Math.min(2, Math.max(1, wall)) || site.keepGap(x, z) < Math.min(0.5, keep)) return false;
      if (site.roadGap(x, z, false, true) < Math.min(1, drive) || site.roadGap(x, z, false) < 0.6) return false;
      const g = site.areaAt(x, z);
      if (g && (g.item.kind === 'water' || ((g.ground === 'blocked' || g.ground === 'turf') && g.item !== zone))) return false;
      if (!site.soft(x, z, 0.6) || site.cleared(x, z, 0.5) || site.blocked(x, z, 0.8) || this.S.crosses?.(t.x, t.z, x, z)) return false;
      return !L.near(x, z, 5).some((o) => o !== t && Math.hypot(o.x - x, o.z - z) < Math.min(Math.hypot(o.x - t.x, o.z - t.z), Math.max(2.5, (o.radius + t.radius) * 0.6)));
    };
    const room = (x: number, z: number) => {
      let r = Math.min(6, this.a.lanes.around(x, t.y, z, 6)?.gap ?? 6);
      for (const q of ctx.keep) r = Math.min(r, Math.hypot(q.x - x, q.z - z));
      if (ctx.W.any) for (let e = 0.5; e < r; e += 0.5) for (let k = 0; k < 8; k++) if (!Number.isNaN(ctx.W.height(x + Math.cos(k * 0.785) * e, z + Math.sin(k * 0.785) * e))) { r = e; break; }
      return r;
    };
    const want = Math.min(5, this.foliage(home.w.model)!.reach * home.w.wide), spots: { x: number; y: number; z: number; d: number; v: number }[] = [];
    for (let d = 1; d <= far; d += 1) for (let k = 0; k < 12; k++) {
      const a = away + (k * Math.PI) / 6, x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d;
      if (!roomy(x, z)) continue;
      const y = this.ground(x, z);
      if (Math.abs(y - t.y) <= 1) spots.push({ x, y, z, d, v: Math.min(want, room(x, z)) - d * 0.35 });
    }
    spots.sort((p, q) => q.v - p.v);
    for (const { x, y, z, d } of spots.slice(0, 8)) for (const a of as) {
      const c = this.shape(ctx, { ...a, x, y, z, w: { ...a.w, lift: 0 }, fit: new Float32Array(FIT), how: 'moved', cost: 0.5 + d * 0.1 }, firm);
      if (c) return c;
    }
    return null;
  }

  private ease(ctx: Ctx): Cand | null {
    const { t, home } = ctx, h = this.models[home.w.model].hull!, f = this.foliage(home.w.model)!, near = this.road(home);
    const strain = conifer(home.sp) ? FIRM_CONE : FIRM, knee = kneeOf(h, f, home.w.tall), H = h.top * home.w.tall;
    const bad = (c: Cand) => { const q = this.fault(t, c, ctx.W, ctx.keep); return q.walk + q.head; };
    const was = bad(home), roadOk = this.holds(home, near);
    const most = highest(h, home.w.tall, knee, strain);
    let best: Cand | null = null, score = was * 0.6;
    const take = (c: Cand) => {
      if ((roadOk && !this.holds(c, near)) || this.inside(h, this.pose(t, c), c.fit) > Math.max(0.01, ctx.inside0 + 0.005)) return;
      const s = bad(c);
      if (s < score) { score = s; best = { ...c, how: 'eased' }; }
    };
    const up = most > knee + 0.2 ? { ...home, w: { ...home.w, lift: packLift(knee, Math.floor(most * 20) / 20, H) } } : home;
    if (up !== home) take(up);
    if (!home.fit[7]) {
      const q = this.fault(t, up, ctx.W, ctx.keep), len = Math.hypot(q.dx, q.dz);
      if (len > 1e-3) {
        const p = this.pose(t, up);
        let ceil = q.top;
        for (const hd of ctx.keep) if (this.buries(h, f, p, up.fit, hd, AIR)) ceil = Math.max(ceil, unraised(p.bend, hd.y - p.y + AIR));
        const fit = new Float32Array(FIT);
        fit.set([0.45, 0, 0, 0, q.dx / len, q.dz / len, ceil + 0.3, 0.4]);
        take({ ...up, fit });
      }
    }
    if (!best && (stretchOf(h, f, home.w.tall, home.w.lift) > STRETCHED || packedStretch(home.w.lift) > SMEARED)) {
      const [b, to] = unpackLift(home.w.lift), old = to / Math.max(b, 0.05);
      for (const k of [knee, knee * 1.3, knee * 1.6]) {
        const bend = Math.round(Math.min(12, k) * 20) / 20;
        for (let q = Math.ceil(bend * 20); q <= Math.min(250, bend * Math.min(old, 3) * 20, (H - (H - bend) * 0.65) * 20); q += 2) {
          const c = { ...home, w: { ...home.w, lift: packLift(bend, q / 20, H) } };
          if (!this.holds(c, near)) continue;
          if (q / 20 / bend < old - 0.2 && bad(c) <= was + this.stray(f)) { score = Infinity; take(c); }
          break;
        }
        if (best) break;
      }
    }
    return best;
  }
}

interface Ctx { t: Tree; home: Cand; W: Walks; keep: Head[]; ok: (c: Cand) => boolean; inside0: number }
