
import type { XZ } from '../../core/data.ts';
import type { Zone } from './areas.ts';
import type { Out } from './build-roads.ts';
import { hwAt, isShared, type Street } from './layout.ts';
import type { Model } from './model.ts';
import { driveSpans } from './storefronts/fuel-edges.ts';
import { L } from './surfaces.ts';
import { driveEnd } from './terrainfix/roads/aprons.ts';
import { Grid, bbox, clamp, lerp, segDist } from './util.ts';

const WIDEST = 1;
const STEP = 1, LOOK = 0.1, LEAST = 3, TUCK = 0.12;
const B_PATH = 3, TURF = 0.022;

const PAVED = new Set<number>([L.asphalt, L.concrete, L.sidewalk, L.pavers, L.pavers_grey]);
const isDrive = (st: Street) => st.e.cls === 'drive' && !st.prof && !st.e.hidden && !st.e.bridge && !st.ramp && PAVED.has(st.s.layer) && !driveEnd(st.e);
const isArea = (z: Zone) => z.hard && !z.water && !z.front && !z.laid && !z.bare && !z.sport && z.a.kind === 'parking' && PAVED.has(z.s.layer);
const shown = (st: Street, s: number) => !!st.vis?.some(([a, b]) => s >= a - 0.01 && s <= b + 0.01);
const flush = (st: Street, s: number, si: number) => !st.side[si].curb || isShared(st, s, si);

type Far = Zone;
interface At { s: number; gap: number; far: Far }
interface Run { side: number; at: At[] }
const runs = new WeakMap<Street, Run[]>();
const NONE: Run[] = [];
const pr = { s: 0, d: 0, off: 0 };

const fences = new WeakMap<Model, Grid<[XZ, XZ]>>();
function fenced(M: Model, x: number, z: number, r: number) {
  let G = fences.get(M);
  if (!G) {
    fences.set(M, (G = new Grid<[XZ, XZ]>(8)));
    for (const b of M.F.barriers) for (let i = 1; i < b.pts.length; i++) G.addB([b.pts[i - 1], b.pts[i]], bbox([b.pts[i - 1], b.pts[i]]));
  }
  return G.some(x, z, r, (f) => segDist(x, z, f[0], f[1]) < r);
}

const BLOCKED = Symbol('blocked');
function what(M: Model, own: Street, x: number, z: number): Far | null | typeof BLOCKED {
  const cs = M.L.cover.at(x, z);
  for (let i = 0; i < cs.length; i++) {
    const st = cs[i].st, e = st.e;
    if (st === own) continue;
    const p = e.line.probe(cs[i].k, x, z, pr);
    if (p.d > e.hw + 0.4) continue;
    if (e.cls === 'drive') {
      if (p.s < st.end[0].trim || p.s > e.line.len - st.end[1].trim) continue;
      const h = hwAt(st, p.s);
      if (p.d < h) return BLOCKED;
      if (!flush(st, p.s, p.off > 0 ? 1 : 0)) return BLOCKED;
    } else if (p.d < e.hw) {
      if (e.cls !== 'walk') return BLOCKED;
      if (shown(st, p.s)) return BLOCKED;
    }
  }
  if (M.L.onRoad(x, z) || M.L.band(x, z)) return BLOCKED;
  const q = M.zones.at(x, z);
  if (!q) return null;
  if (isArea(q)) return q;
  return q.s.layer === L.grass && !q.hard && !q.water && !q.patch && !q.sport && q.a.kind !== 'wood' ? null : BLOCKED;
}


function alongside(z: Zone, x: number, y: number, dx: number, dz: number) {
  let best = Infinity, par = 0;
  for (const r of z.poly) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[j], b = r[i];
    if (Math.min(a[0], b[0]) > x + 0.5 || Math.max(a[0], b[0]) < x - 0.5 || Math.min(a[1], b[1]) > y + 0.5 || Math.max(a[1], b[1]) < y - 0.5) continue;
    const d = segDist(x, y, a, b);
    if (d < best) { best = d; par = Math.abs((b[0] - a[0]) * dx + (b[1] - a[1]) * dz) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1); }
  }
  return par > 0.95;
}

function find(M: Model, st: Street): Run[] {
  const e = st.e, Ln = e.line, out: Run[] = [];
  const spans = driveSpans(st);
  const probe = (s: number, side: number): At | null => {
    if (!flush(st, s, side > 0 ? 1 : 0)) return null;
    const [x, z, dx, dz] = Ln.at(s), h = hwAt(st, s), nx = -dz * side, nz = dx * side;
    const at = (o: number) => what(M, st, x + nx * (h + o), z + nz * (h + o));
    let lo = 0, hi = 0.03, far = at(hi);
    if (far === BLOCKED) return null;
    if (far) hi = 0;
    else {
      for (;;) {
        lo = hi; hi = lo + LOOK;
        if (hi > WIDEST + LOOK) return null;
        far = at(hi);
        if (far === BLOCKED) return null;
        if (far) break;
      }
      for (let k = 0; k < 4; k++) { const m = (lo + hi) / 2, q = at(m); if (q && q !== BLOCKED) { hi = m; far = q; } else lo = m; }
    }
    if (hi > WIDEST) return null;
    if (hi > 0 && !alongside(far, x + nx * (h + hi), z + nz * (h + hi), dx, dz)) return null;
    if (!at(hi + 0.3)) return null;
    const mx = x + nx * (h + hi / 2), mz = z + nz * (h + hi / 2);
    if (M.F.inBuilding(mx, mz, 0.2) || M.cuts?.clears(mx, mz, 1) || fenced(M, mx, mz, hi / 2 + 0.15)) return null;
    return { s, gap: hi, far };
  };
  const any = (a: number, b: number) => {
    const m = Ln.pt((a + b) / 2), r = (b - a) / 2 + e.hw + 1;
    for (const q of M.zones.grid.box(m[0] - r, m[1] - r, m[0] + r, m[1] + r)) if (isArea(q) && q.b.maxX > m[0] - r && q.b.minX < m[0] + r && q.b.maxZ > m[1] - r && q.b.minZ < m[1] + r) return true;
    return false;
  };
  for (const [a, b] of spans) {
    if (b - a < LEAST || !any(a, b)) continue;
    for (const side of [-1, 1]) {
      if (st.side[side > 0 ? 1 : 0].curb && !st.shared?.[side > 0 ? 1 : 0].length) continue;
      const n = Math.ceil((b - a) / STEP);
      let run: At[] = [];
      const flushRun = () => {
        if (run.length > 1 && run[run.length - 1].s - run[0].s >= LEAST - 0.01) {
          const wide = Math.max(...run.map((q) => q.gap));
          if (wide > 0.03) out.push({ side, at: run });
        }
        run = [];
      };
      const edge = (good: number, bad: number) => {
        let hit: At | null = null;
        for (let i = 0; i < 3; i++) { const m = (good + bad) / 2, q = probe(m, side); if (q && q.far === run[0].far) { hit = q; good = m; } else bad = m; }
        return hit;
      };
      let prev = -1;
      for (let i = 0; i <= n; i++) {
        const s = clamp(lerp(a, b, i / n), a + 0.02, b - 0.02), q = probe(s, side), last = run[run.length - 1];
        if (last && (!q || q.far !== last.far || Math.abs(q.gap - last.gap) > 0.35)) {
          const end = edge(last.s, s);
          if (end) run.push(end);
          flushRun();
        }
        if (q) {
          if (!run.length && prev >= 0) { run.push(q); const start = edge(s, prev); if (start) run.unshift(start); }
          else run.push(q);
        }
        prev = s;
      }
      flushRun();
    }
  }
  return out.length ? out : NONE;
}

export function gapsBeside(M: Model, st: Street): readonly { side: number; at: readonly { s: number; gap: number }[] }[] {
  let list = runs.get(st);
  if (!list) runs.set(st, (list = isDrive(st) ? find(M, st) : NONE));
  return list;
}

export function closeGaps(o: Out, M: Model, st: Street, s0: number, s1: number) {
  if (o.lod > 1) return;
  const list = gapsBeside(M, st) as Run[];
  if (!list.length) return;
  const g = o.g, Ln = st.e.line, drive = st.e.cls === 'drive';
  for (const { side, at } of list) {
    if (at[at.length - 1].s <= s0 || at[0].s >= s1) continue;
    const area = at[0].far, h = Math.max(TURF, area.lift);
    g.use(area.s.layer, area.s.tint, 1, B_PATH);
    const V = (s: number, off: number) => { const [x, z] = Ln.pt(s, side * off); return [x, z, x, z, h]; };
    const gapAt = (p: At, q: At, s: number) => lerp(p.gap, q.gap, (s - p.s) / (q.s - p.s || 1));
    for (let i = 1; i < at.length; i++) {
      const p = at[i - 1];
      let j = i;
      while (j < at.length - 1 && at[j + 1].s - p.s < 6 && Ln.seg(p.s + 0.01) === Ln.seg(at[j + 1].s - 0.01)) {
        let ok = true;
        for (let k = i; k <= j && ok; k++) ok = Math.abs(gapAt(p, at[j + 1], at[k].s) - at[k].gap) < 0.02;
        if (!ok) break;
        j++;
      }
      const q = at[j];
      i = j;
      const a = Math.max(p.s, s0), b = Math.min(q.s, s1);
      if (b - a < 0.01 || (p.gap <= 0 && q.gap <= 0)) continue;
      const ha = hwAt(st, a), hb = hwAt(st, b);
      g.drape([V(a, ha - TUCK), V(a, ha + gapAt(p, q, a) + TUCK), V(b, hb + gapAt(p, q, b) + TUCK), V(b, hb - TUCK)], false);
    }
  }
}

interface Spot { x: number; z: number; yaw: number; sx: number; sy: number; sz: number }
const bare = new WeakMap<Street, Spot[]>();

export function gapCover(M: Model) {
  const of = (st: Street) => {
    let l = bare.get(st);
    if (l) return l;
    bare.set(st, (l = []));
    for (const { side, at } of gapsBeside(M, st)) for (let i = 1; i < at.length; i++) {
      const p = at[i - 1], q = at[i], gap = Math.max(p.gap, q.gap), s = (p.s + q.s) / 2;
      if (gap <= 0) continue;
      const [x, z, dx, dz] = st.e.line.at(s), o = side * (hwAt(st, s) + gap / 2);
      l.push({ x: x - dz * o, z: z + dx * o, yaw: Math.atan2(-dx, -dz), sx: gap + 0.5, sy: 0, sz: q.s - p.s + 0.3 });
    }
    return l;
  };
  return (x: number, z: number, r: number): Spot[] => {
    const out: Spot[] = [], seen = new Set<Street>();
    for (const { st } of M.L.cover.box(x - r - 1, z - r - 1, x + r + 1, z + r + 1)) {
      if (seen.has(st)) continue;
      seen.add(st);
      for (const b of of(st)) if (Math.abs(b.x - x) < r + 2 && Math.abs(b.z - z) < r + 2) out.push(b);
    }
    return out;
  };
}
