import type { XZ } from '../../core/data.ts';
import { GROUP, RAPIER, type Physics } from '../../core/physics.ts';
import { triangulate } from './areas.ts';
import { deckGone } from './creek/held.ts';
import { creekOpenings } from './creek/openings.ts';
import { trimGround } from './cuts/collide.ts';
import { barrierRuns, usualCollider as colliderOf } from './nport1/footing.ts';
import { cornerRib, sample } from './build-roads.ts';
import { sectAt } from './fronts.ts';
import { CURB_H, PATH_Y, ROAD_Y, hwAt, isGap, isShared, keptAt, sideW, taperStops, type Street } from './layout.ts';
import { rp, type Rib } from './mesh.ts';
import type { Model } from './model.ts';
import { railDeck } from './nport1/decks.ts';
import type { Solid } from './library.ts';
import type { Barrier, Item } from './props.ts';
import { terraceFaces } from './terraces-build.ts';
import { terraceSolids } from './showcase/terraces.ts';
import { trailsRelief, trailsSolids } from './realism/trails-build.ts';
import { cellKey, dist, lerp, push } from './util.ts';
import { rampRib, sideCut } from './realism/curbs-plan.ts';
import { poolSolids } from './triage/pools.ts';

const CELL = 64, RADIUS = 110;
const RAMP_IN = 0.18;
type Make = (c: Soup, out: RAPIER.Collider[]) => void;
export interface Hooks {
  wants(it: Item): boolean;
  fence?(b: Barrier, ground: (x: number, z: number) => number): { x: number; z: number; make: () => RAPIER.Collider }[] | null;
  made(it: Item, c: RAPIER.Collider): void;
}

class Soup {
  v: number[] = []; i: number[] = [];
  quad(a: number[], b: number[], c: number[], d: number[]) { const k = this.v.length / 3; this.v.push(...a, ...b, ...c, ...d); this.i.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  up(a: number[], b: number[], c: number[], d: number[]) {
    if ((c[2] - a[2]) * (d[0] - b[0]) - (c[0] - a[0]) * (d[2] - b[2]) > 0) this.quad(a, b, c, d); else this.quad(a, d, c, b);
  }
}

export class Colliders {
  private cells = new Map<number, Make[]>();
  private live = new Map<number, RAPIER.Collider[]>();
  private ph: Physics; private M: Model;
  private last = { x: Infinity, z: Infinity };
  private lent = new Map<number, RAPIER.Collider>();

  constructor(M: Model, ph: Physics, shape: (it: Item) => Solid[] | undefined = () => undefined, hooks?: Hooks) {
    this.M = M; this.ph = ph;
    let of: Item | null = null;
    const add = (x: number, z: number, f: Make) => { const it = of; push(this.cells, cellKey(Math.floor(x / CELL), Math.floor(z / CELL)), it && hooks ? (c, out) => { f(c, out); hooks.made(it, out[out.length - 1]); } : f); };
    const cyl = (x: number, y: number, z: number, r: number, h: number, kind: string, id?: string) =>
      add(x, z, (_s, out) => out.push(ph.addStatic(RAPIER.ColliderDesc.cylinder(h / 2, r).setTranslation(x, y + h / 2, z), { kind, id })));
    for (const it of M.F.items) {
      of = hooks?.wants(it) ? it : null;
      const parts = it.off ? undefined : shape(it);
      if (parts) {
        const cs = Math.cos(it.yaw), sn = Math.sin(it.yaw);
        for (const q of parts) {
          const at = { x: it.x + q.x * cs + q.z * sn, y: it.y + q.y, z: it.z - q.x * sn + q.z * cs }, tag = { kind: it.kind, id: it.id };
          add(it.x, it.z, (_s, out) => out.push(q.round ? ph.addStatic(RAPIER.ColliderDesc.cylinder(q.h / 2, q.w).setTranslation(at.x, at.y, at.z), tag) : ph.addBox(at, { x: q.w, y: q.h, z: q.d }, it.yaw, tag)));
        }
        continue;
      }
      const c = it.off ? null : colliderOf(it);
      if (!c) continue;
      if (c.length === 2) cyl(it.x, it.y, it.z, c[0], c[1], it.kind, it.id);
      else add(it.x, it.z, (_s, out) => out.push(ph.addBox({ x: it.x, y: it.y + c[1] / 2, z: it.z }, { x: c[0], y: c[1], z: c[2] }, it.yaw, { kind: it.kind, id: it.id })));
    }
    of = null;
    for (const p of M.F.poles) if (!p.more?.mount) cyl(p.x, p.y, p.z, p.more?.post ? 0.14 : 0.22, p.more?.post && !p.more.lamp ? 4 : 6, 'signal');
    for (const p of M.F.peds) if (!p.more?.mount) cyl(p.x, p.y, p.z, p.more?.lamp ? 0.16 : 0.08, p.more?.lamp ? 6 : p.more?.button ? 1.3 : 3, 'signal');
    for (const b of M.F.barriers) if (!b.off) {
      const parts = hooks?.fence?.(b, (x, z) => M.t.at(x, z));
      if (parts) for (const q of parts) add(q.x, q.z, (_s, out) => out.push(q.make()));
      else for (let k = 0; k < b.pts.length - 1; k++) {
        const a = b.pts[k], c = b.pts[k + 1], l = dist(a, c);
        if (l < 0.05) continue;
        const yaw = Math.atan2(c[0] - a[0], c[1] - a[1]);
        for (const q of barrierRuns(a, c, b.h, (x, z) => M.t.at(x, z)))
          add(q.x, q.z, (_s, out) => out.push(ph.addBox({ x: q.x, y: (q.lo + q.hi) / 2, z: q.z }, { x: 0.25, y: q.hi - q.lo, z: q.len }, yaw, { kind: b.kind, id: b.id })));
      }
    }
    for (const q of trailsSolids(M)) if (M.cuts?.list.length && M.cuts.clears(q.x, q.z, 0.3)) continue; else if (q.tag) this.lent.set(q.tag, ph.addStatic(RAPIER.ColliderDesc.cylinder(q.h / 2, q.r).setTranslation(q.x, q.y + q.h / 2, q.z), { kind: 'prop' })); else if (q.len) add(q.x, q.z, (_s, out) => out.push(ph.addBox({ x: q.x, y: q.y + q.h / 2, z: q.z }, { x: q.len!, y: q.h, z: 0.15 }, q.yaw, { kind: q.kind ?? 'fence' }))); else cyl(q.x, q.y, q.z, q.r, q.h, 'prop');
    for (const q of poolSolids(M)) add(q.x, q.z, (_s, out) => out.push(ph.addBox({ x: q.x, y: q.y + q.h / 2, z: q.z }, { x: q.w, y: q.h, z: q.d }, q.yaw, { kind: q.kind, id: q.id })));
    const creek = creekOpenings(M);
    for (const q of trailsRelief(M)) add(q.x, q.z, (s) => {
      const o = s.v.length / 3, t = creek && trimGround(creek, q.x, q.z, 40, q.v, q.i);
      if (t) { for (const v of t.pos) s.v.push(v); for (const i of t.idx) s.i.push(o + i); return; }
      s.v.push(...q.v); for (const i of q.i) s.i.push(o + i);
    });
    for (const b of M.terraces.built) add(...b.st.e.line.pt((b.s0 + b.s1) / 2), (s) => terraceFaces(b, s));
    for (const q of M.raised?.soups() ?? []) add(q.x, q.z, (s) => { const o = s.v.length / 3; s.v.push(...q.v); for (const i of q.i) s.i.push(o + i); });
    for (const q of terraceSolids(M)) add(q.x, q.z, (s, out) => { const o = s.v.length / 3; for (const v of q.v) s.v.push(v); for (const i of q.i) s.i.push(o + i); if (q.ri.length) out.push(ph.addTrimesh(new Float32Array(q.rv), new Uint32Array(q.ri), { kind: 'railing', id: q.id })); });
    for (const st of M.L.streets) {
      const e = st.e;
      if (e.hidden || st.terraced || (!st.prof && !st.side[0].curb && !st.side[1].curb)) continue;
      const a = st.end[0].trim, b = e.line.len - st.end[1].trim;
      if (b - a < 0.5) continue;
      const n = Math.ceil((b - a) / 32);
      for (let k = 0; k < n; k++) {
        const s0 = lerp(a, b, k / n), s1 = lerp(a, b, (k + 1) / n), [x, z] = e.line.at((s0 + s1) / 2);
        add(x, z, (s, out) => this.street(st, s0, s1, s, out));
      }
    }
    for (const p of M.fronts.list) for (let i = 0; i < p.ribs.length - 1; i += 6) {
      const run = p.ribs.slice(i, i + 7);
      if (!run.some((r) => r.ease || (M.kerbs && r.lip))) continue;
      add(run[0].x, run[0].z, (s) => {
        const q = M.fronts.pieces(p, i, i + run.length - 1);
        const P = (r: typeof run[0], o: number, h: number) => { const [x, z] = sectAt(r, o); return [x, M.t.at(x, z) + h, z]; };
        for (let k = 0; k < q.length - 1; k++) s.up(P(q[k], 0, q[k].top), P(q[k + 1], 0, q[k + 1].top), P(q[k + 1], q[k + 1].ease + 0.2, -0.01), P(q[k], q[k].ease + 0.2, -0.01));
      });
    }
    for (const j of M.L.junctions) add(j.n.x, j.n.z, (s) => {
      const Y = (p: XZ) => (j.y ?? M.t.at(p[0], p[1])) + ROAD_Y;
      if (j.y !== undefined) { const t = triangulate([j.ring]), k = s.v.length / 3; for (const p of t.pts) s.v.push(p[0], Y(p), p[1]); for (const q of t.idx) s.i.push(k + q); }
      for (const c of j.corners) {
        let r = cornerRib(c);
        if (!r) continue;
        if (M.kerbs) r = rampRib(M.kerbs, r);
        const wa = sideW(c.sa), wb = sideW(c.sb), T = r.s[r.s.length - 1];
        this.slab(s, r, -1, () => 0, (i) => lerp(wa, wb, r!.s[i] / T), (i) => CURB_H * (1 - (M.kerbs?.cornerCut(c, r!.s[i]) ?? 0)), (_i, p) => Y(p), j.y === undefined);
      }
    });
  }

  private slab(s: Soup, r: Rib, d: number, o0: (i: number) => number, w: (i: number) => number, h: (i: number) => number, Y: (i: number, p: XZ) => number, ground: boolean, skip?: (s: number) => boolean) {
    const P = (i: number, o: number, up: number) => { const p = rp(r, i, d * (o0(i) + o)); return [p[0], Y(i, p) + up, p[1]]; };
    const sec = (k: number) => {
      const wide = w(k), up = h(k), bare = wide < 1, crest = Math.max(wide, 0.5);
      return [P(k, -RAMP_IN, -0.05), P(k, 0.16, up), P(k, crest, up), P(k, crest + (bare ? 0.9 : 0.4), -0.06)];
    };
    let A = sec(0);
    for (let i = 0; i < r.p.length - 1; i++) {
      const B = sec(i + 1), on = w(i) > 0.1 || w(i + 1) > 0.1;
      const flat = ground && on && (!!skip?.((r.s[i] + r.s[i + 1]) / 2) || this.M.L.onRoad((A[2][0] + B[2][0]) / 2, (A[2][2] + B[2][2]) / 2));
      if (on && !flat) for (let q = 0; q < 3; q++) s.up(A[q], A[q + 1], B[q + 1], B[q]);
      A = B;
    }
  }

  private street(st: Street, s0: number, s1: number, s: Soup, out: RAPIER.Collider[]) {
    if (st.prof && deckGone(st)) return;
    const L = this.M.L, e = st.e, len = e.line.len;
    const extra = [Math.min(10, len / 2), len - Math.min(10, len / 2), ...taperStops(st), ...(st.shared?.flat(2) ?? [])];
    if (this.M.kerbs) extra.push(...this.M.kerbs.stops(st, s0, s1)); else for (const c of st.cuts) extra.push(c.s0 - 1.2, c.s0, c.s1, c.s1 + 1.2);
    for (const [a, b] of st.level ?? []) extra.push(a - 4, a, b, b + 4);
    const ends = [0, 1].map((k) => !st.prof && !st.end[k].next && !st.end[k].junction && Math.abs(k ? s1 - len : s0) < 0.01);
    if (ends[0]) extra.push(1);
    if (ends[1]) extra.push(len - 1);
    const r = sample(st, s0, s1, st.prof ? 4 : L.t.flat ? 32 : 6, extra);
    const lift = e.cls === 'drive' ? ROAD_Y : PATH_Y;
    const Y = (i: number, p: XZ) => L.y(st, r.s[i], p[0], p[1]) + lift;
    for (const si of [0, 1]) {
      const w = sideW(st.side[si]);
      if (!w) continue;
      const open = (q: number) => Math.min(1, ends[0] ? q : 1, ends[1] ? len - q : 1);
      this.slab(s, r, si ? 1 : -1, (i) => hwAt(st, r.s[i]), () => w, (i) => CURB_H * (1 - sideCut(this.M.kerbs, L, st, r.s[i], si)) * open(r.s[i]), Y, !st.prof, st.shared && ((q) => isShared(st, q, si)));
    }
    if (!st.prof) return;
    const wl = e.hw + sideW(st.side[0]), wr = e.hw + sideW(st.side[1]), walls = new Soup();
    if (!railDeck(this.M, st, s0, s1, s, walls)) for (let i = 0; i < r.p.length - 1; i++) {
      const P = (k: number, o: number, up = 0) => {
        const p = rp(r, k, o), y = L.deck(st, r.s[k]) + lift + up;
        return [p[0], st.level ? lerp(L.t.at(p[0], p[1]) - 0.2, y, keptAt(st, r.s[k])) : y, p[1]];
      };
      s.quad(P(i, -wl), P(i, wr), P(i + 1, wr), P(i + 1, -wl));
      const c = L.deck(st, r.s[i]) - L.t.at(r.p[i][0], r.p[i][1]);
      if (e.cls === 'rail' && !e.bridge) {
        const toe = (k: number, d: number) => { const q = rp(r, k, d * L.toe(st, r.s[k], d)); return [q[0], L.t.at(q[0], q[1]) - 0.3, q[1]]; };
        for (const d of [-1, 1]) s.quad(P(i, d * 2), toe(i, d), toe(i + 1, d), P(i + 1, d * 2));
        const k = Math.abs(r.s[i]) < 0.01 ? i : Math.abs(r.s[i + 1] - e.line.len) < 0.01 ? i + 1 : -1;
        if (k >= 0) walls.quad(toe(k, -1), toe(k, 1), P(k, 2), P(k, -2));
        continue;
      }
      if (e.bridge || c > 0.8) for (const o of [-wl - 0.05, wr + 0.05]) if (!isGap(st, (r.s[i] + r.s[i + 1]) / 2, Math.sign(o))) walls.quad(P(i, o, e.bridge ? -0.5 : -c - 1), P(i + 1, o, e.bridge ? -0.5 : -c - 1), P(i + 1, o, 1.1), P(i, o, 1.1));
    }
    if (walls.i.length) out.push(this.ph.addTrimesh(new Float32Array(walls.v), new Uint32Array(walls.i), { kind: 'railing', id: e.road.id }));
  }

  made: (list: RAPIER.Collider[]) => void = () => {};
  standing() { return this.live.values(); }

  lend(tag: number) { for (const [t, c] of this.lent) c.setEnabled(t !== tag); }

  update(x: number, z: number, all = false) {
    if (!all && Math.hypot(x - this.last.x, z - this.last.z) < 8) return;
    let budget = all ? Infinity : 2, more = false;
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL), R = Math.ceil(RADIUS / CELL);
    for (const [k, list] of this.live) {
      const i = Math.floor(k / 16384) - 8192, j = (k % 16384) - 8192;
      if (Math.abs(i - ci) > R + 1 || Math.abs(j - cj) > R + 1) { list.forEach((c) => this.ph.remove(c)); this.live.delete(k); }
    }
    for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) {
      const k = cellKey(i, j), fs = this.cells.get(k);
      if (!fs || this.live.has(k)) continue;
      if (Math.hypot(Math.max(Math.abs(x - (i + 0.5) * CELL) - CELL / 2, 0), Math.max(Math.abs(z - (j + 0.5) * CELL) - CELL / 2, 0)) > RADIUS) continue;
      if (budget-- <= 0) { more = true; continue; }
      const out: RAPIER.Collider[] = [], s = new Soup();
      for (const f of fs) f(s, out);
      const cut = this.M.cuts?.list.length ? trimGround(this.M.cuts, (i + 0.5) * CELL, (j + 0.5) * CELL, CELL / 2 + 60, s.v, s.i) : undefined;
      if (cut) { if (cut.idx.length) out.push(this.ph.addTrimesh(cut.pos, cut.idx, { kind: 'ground' }, GROUP.ground)); }
      else if (s.i.length) out.push(this.ph.addTrimesh(new Float32Array(s.v), new Uint32Array(s.i), { kind: 'ground' }, GROUP.ground));
      this.live.set(k, out); this.made(out);
    }
    this.last = more ? { x: Infinity, z: 0 } : { x, z };
  }
}
