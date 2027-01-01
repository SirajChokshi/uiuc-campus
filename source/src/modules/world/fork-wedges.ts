
import type { Prop, XZ } from '../../core/data.ts';
import { armS, armSide, hwAt, isShared, type Arm, type Junction, type Layout, type Side, type Street } from './layout.ts';
import { Grid, Line, area, clamp, inRing, lerp, miters } from './util.ts';

const FORK = 1.1;
const ISLAND = 1.0;
const LONGEST = 40;
const STEP = 0.5;
const TUCK = 0.15;
const NONE: Side = { curb: false, verge: 0, walk: 0 };

interface Part { a: Arm; d0: number; si: number }

class Inner {
  parts: Part[] = [];
  own = new Set<Street>();
  from: number; to: number;
  through: boolean;
  constructor(arm: Arm, right: boolean) {
    let a: Arm | undefined = arm, d0 = 0;
    while (a && !this.own.has(a.st)) {
      this.parts.push({ a, d0, si: (a.end === 0) === right ? 1 : 0 });
      this.own.add(a.st);
      d0 += a.st.e.line.len;
      if (d0 > arm.st.end[arm.end].trim + LONGEST) break;
      a = a.st.end[1 - a.end].next;
    }
    const last = this.parts[this.parts.length - 1].a, far = last.st.end[1 - last.end];
    this.from = arm.st.end[arm.end].trim;
    this.to = Math.max(this.from, d0 - far.trim);
    this.through = !!far.junction;
  }
  at(d: number) {
    let k = 0;
    while (k < this.parts.length - 1 && d > this.parts[k + 1].d0) k++;
    const { a, d0, si } = this.parts[k];
    return { st: a.st, si, s: armS(a, clamp(d - d0, 0, a.st.e.line.len)) };
  }
  get key() { return this.parts[0].a.st.e.i * 2 + this.parts[0].si; }
  curbed(d: number) { const { st, s, si } = this.at(d); return st.side[si].curb && !isShared(st, s, si); }
  open() {
    for (const { a, si } of this.parts) {
      const st = a.st, lo = st.end[0].trim, hi = st.e.line.len - st.end[1].trim;
      if (hi > lo) (st.shared ??= [[], []])[si] = [[lo - 0.1, hi + 0.1]];
    }
  }
}

interface Row { p: XZ; q: XZ; gap: number; bend?: boolean }
interface Run { rows: Row[]; curbed: number; bare: number }

const forkArm = (st: Street) => st.e.rank >= 3 && !st.prof && !st.minor && !st.inLot;

function across(L: Layout, E: Inner, x: number, z: number, skip?: Junction) {
  for (const { st, k } of L.cover.at(x, z)) {
    const e = st.e;
    if (e.cls !== 'drive' || st.prof || st.minor || E.own.has(st)) continue;
    const h = e.line.probe(k, x, z);
    if (h.d < hwAt(st, h.s) && h.s >= st.end[0].trim - 0.05 && h.s <= e.line.len - st.end[1].trim + 0.05) return true;
  }
  for (const j of L.jGrid.at(x, z)) if (j !== skip && j.y === undefined && !j.fill && inRing(j.ring, x, z) && j.arms.some((a) => !a.st.minor)) return true;
  return false;
}

function probe(L: Layout, E: Inner, x: number, z: number, nx: number, nz: number, skip?: Junction): Row | null {
  const P = (o: number): XZ => [x + nx * o, z + nz * o], hit = (o: number) => across(L, E, x + nx * o, z + nz * o, skip);
  for (let o = 0.05; o < ISLAND + 0.1; o += 0.1) {
    if (!hit(o)) continue;
    let lo = Math.max(0, o - 0.1), gap = o > 0.06 ? o : 0;
    if (gap) for (let k = 0; k < 4; k++) { const m = (lo + gap) / 2; if (hit(m)) gap = m; else lo = m; }
    return gap < ISLAND ? { p: P(-TUCK), q: P(gap + TUCK), gap } : null;
  }
  return null;
}

function drawn(E: Inner) {
  const pts: XZ[] = [], ds: number[] = [];
  for (const { a, d0, si } of E.parts) {
    const st = a.st, len = st.e.line.len, lo = Math.max(0, E.from - d0), hi = Math.min(len, E.to - d0), g = si ? 1 : -1;
    if (hi < lo) continue;
    const ss = [lo];
    for (const s of st.e.line.s) { const l = a.end ? len - s : s; if (l > lo + 0.15 && l < hi - 0.15) ss.push(l); }
    ss.push(hi); ss.sort((p, q) => p - q);
    const mid = ss.map((l) => st.e.line.pt(armS(a, l))), m = miters(mid), k = a.end ? -g : g;
    ss.forEach((l, i) => {
      if (pts.length && d0 + l - ds[ds.length - 1] < 0.05) return;
      const hw = hwAt(st, armS(a, l)) * k;
      pts.push([mid[i][0] + m[i][0] * hw, mid[i][1] + m[i][1] * hw]); ds.push(d0 + l);
    });
  }
  return { line: new Line(pts), ds };
}

function walk(L: Layout, E: Inner): Run | null {
  if (!E.through || E.to - E.from > LONGEST) return null;
  const { line, ds } = drawn(E), run: Run = { rows: [], curbed: 0, bare: 0 };
  if (line.len < 0.1) return null;
  const g = (E.parts[0].si === 1) === (E.parts[0].a.end === 0) ? 1 : -1;
  for (let k = 0; k < ds.length - 1; k++) {
    const len = line.s[k + 1] - line.s[k], n = Math.max(1, Math.ceil(len / STEP)), step = len / n, last = k === ds.length - 2;
    const [ax, az] = line.p[k], [bx, bz] = line.p[k + 1], dx = (bx - ax) / (len || 1), dz = (bz - az) / (len || 1);
    for (let i = 0; i < n + (last ? 1 : 0); i++) {
      const u = i / n, r = probe(L, E, lerp(ax, bx, u), lerp(az, bz, u), -dz * g, dx * g);
      if (!r) return null;
      r.bend = i === 0;
      run.rows.push(r);
      if (i === n) break;
      if (E.curbed(lerp(ds[k], ds[k + 1], u + 0.5 / n))) run.curbed += step;
      if (r.gap > 0.1) run.bare += step;
    }
  }
  return run;
}

function onward(L: Layout, E: Inner, run: Run) {
  const { a, si } = E.parts[E.parts.length - 1], end = 1 - a.end, far = a.st.end[end].junction!;
  if (run.rows[run.rows.length - 1].gap < 0.05 || far.y !== undefined) return;
  const fwd = (si === 1) === (end === 0), c = far.corners.find((q) => { const m = fwd ? q.a : q.b; return m.st === a.st && m.end === end; });
  if (!c || c.sa.curb || c.sb.curb) return;
  const more: Row[] = [];
  for (let t = STEP; t < Math.min(c.line.len, 15); t += STEP) {
    const [x, z, dx, dz] = c.line.at(fwd ? t : c.line.len - t), r = probe(L, E, x, z, dz, -dx, far);
    if (!r) return;
    more.push(r);
    if (r.gap < 0.05) { run.rows.push(...more); return; }
  }
}

function occupied(L: Layout, props: Grid<XZ>, rows: Row[]) {
  return rows.some(({ p, q, gap }) => {
    if (gap < 0.3) return false;
    const x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2, zn = L.zones.at(x, z);
    return !!zn?.patch || !!zn?.water || props.some(x, z, 1, (o) => Math.hypot(o[0] - x, o[1] - z) < gap / 2 + 0.25);
  });
}

function outline(rows: Row[]): XZ[] {
  const kept: Row[] = [];
  rows.forEach((r, i) => {
    const last = i === rows.length - 1;
    if (!(i % 4 === 0 || r.bend || last || Math.abs(r.gap - rows[i - 1].gap) > 0.15 || Math.abs(r.gap - rows[i + 1].gap) > 0.15)) return;
    const nx = r.q[0] - r.p[0], nz = r.q[1] - r.p[1], o = rows[Math.max(0, i - 1)].p, w = rows[Math.min(rows.length - 1, i + 1)].p;
    const sg = (w[0] - o[0]) * -nz + (w[1] - o[1]) * nx < 0 ? -1 : 1, fx = -nz * sg, fz = nx * sg;
    const ahead = (u: XZ, v: XZ) => (v[0] - u[0]) * fx + (v[1] - u[1]) * fz > 0.01;
    const fits = () => !kept.length || (ahead(kept[kept.length - 1].p, r.p) && ahead(kept[kept.length - 1].q, r.q));
    while ((last || r.bend) && !fits()) kept.pop();
    if (fits()) kept.push(r);
  });
  return kept.length < 2 ? [] : [...kept.map((r) => r.p), ...kept.map((r) => r.q).reverse()];
}

export function paveForks(L: Layout, props: Prop[], file: (j: Junction) => void) {
  const done = new Set<number>();
  let standing: Grid<XZ> | undefined;
  for (const j of L.junctions) {
    if (j.y !== undefined) continue;
    for (const c of j.corners) {
      let ang = c.b.ang - c.a.ang; if (ang <= 0) ang += Math.PI * 2;
      if (ang > FORK || c.a.st === c.b.st || !forkArm(c.a.st) || !forkArm(c.b.st)) continue;
      const sa = armSide(c.a, true), sb = armSide(c.b, false);
      if (!sa.curb || !sb.curb || sa.walk || sb.walk || sa.verge || sb.verge) continue;
      if (c.a.st.s.layer !== j.s.layer || c.b.st.s.layer !== j.s.layer) continue;
      const A = new Inner(c.a, true), B = new Inner(c.b, false), ra = walk(L, A), rb = walk(L, B);
      if (!ra && !rb) continue;
      const worth = (r: Run | null) => (r ? r.curbed + r.bare : -1);
      const [G, run, O, rest] = worth(ra) >= worth(rb) ? [A, ra!, B, rb] : [B, rb!, A, ra];
      const sliver = worth(run) >= 1.5 && !done.has(G.key);
      const loose = (c.sa.curb || c.sb.curb) && (!A.curbed(A.from + 0.3) || !B.curbed(B.from + 0.3)) && (!!rest || !O.curbed(O.from + 0.3));
      if (!sliver && !loose) continue;
      if (!standing) {
        standing = new Grid<XZ>(16);
        for (const o of props) if (o.at && !/crossing|crosswalk|manhole|drain|inlet|signal|stop/.test(o.kind)) standing.add(o.at, o.at[0], o.at[1]);
      }
      if (sliver) onward(L, G, run);
      if (occupied(L, standing, run.rows)) continue;
      const strip = sliver && run.bare > 0 ? outline(run.rows) : null;
      if (strip && !strip.length) continue;
      const fill = (ring: XZ[]) => {
        if (ring.length < 3 || Math.abs(area(ring)) < 0.02) return;
        const f: Junction = { n: j.n, arms: j.arms, corners: [], ring, s: j.s, fill: true };
        (j.fills ??= []).push(f); file(f);
      };
      if (strip) fill(strip);
      if (c.pts.length > 2 && area(c.pts) * Math.sign(area(j.ring)) > 0) fill(c.pts);
      c.sa = c.sb = NONE;
      for (const E of rest ? [G, O] : [G]) { E.open(); done.add(E.key); }
    }
  }
}
