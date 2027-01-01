

export const Role = { Unknown: 0, Inside: 1, Base: 2, Finish: 3, Trim: 4, Mark: 5 } as const;
export type Role = (typeof Role)[keyof typeof Role];

export interface Layer {
  pos: Float32Array; idx: Uint32Array; role: Role;
  cut: boolean;
}

export interface Shift { at: Uint32Array; by: Float32Array; idx?: Uint32Array; adds?: Float64Array }
export interface Clash { a: number; b: number; front: number; area: number; at: [number, number, number]; n: [number, number, number] }

const NEAR = 0.0015;
const MEANT = 0.0005;
const STEP = 0.005, DEEPEST = 2, CELL = 2;
const RIM = 0.004;
const LEAST = 0.004;
const PIECES = 48;

const word = (s: string) => new RegExp(`(?:^|[^a-z])(?:${s})(?:$|[^a-z])`);
const MARK = word('signs?|signage|letters|lettering|inscription|decals?|logo|plaque|medallion|mural|poster|notices|vinyl|field_marks');
const INSIDE = word('interiors?|inside|lobby|rooms?|concourse|halls|sanctuary');
const TRIM = word('(?:hd)?trim|mou?lding|mou?lded|cornice|coping|sills?|dressed|carving|carved|ornament|relief|joinery');
const BASE = /brick|concrete|ashlar|sandstone|limestone|masonry|rockface|stucco|plaster|cladding|rainscreen|pav(?:e|er|ers|ing)|sidewalk|membrane|slate|shingle/;
const BASE2 = word('stone|cast|conc|render|marble|granite');
const FINISH = /paint|metal|coat|steel|alu|bronze|copper|iron|wood|panel|enamel/;

export function roleOf(name: string): Role {
  const n = name.toLowerCase().replace(/__c[0-9a-f]{6}/, '');
  if (/window|glass|glaz/.test(n)) return Role.Unknown;
  if (MARK.test(n)) return Role.Mark;
  const lit = n.startsWith('emissive');
  if (INSIDE.test(n)) return /light|lamp/.test(n) ? Role.Unknown : Role.Inside;
  if (lit) return Role.Unknown;
  if (TRIM.test(n)) return Role.Trim;
  if (BASE.test(n) || BASE2.test(n)) return Role.Base;
  return FINISH.test(n) ? Role.Finish : Role.Unknown;
}

export function order(a: Role, b: Role): number {
  if (a === b || a === Role.Unknown || b === Role.Unknown) return 0;
  const lo = a < b ? a : b, hi = a < b ? b : a;
  const clear = lo === Role.Inside || hi === Role.Mark || (lo === Role.Base && hi === Role.Trim);
  return !clear ? 0 : a > b ? 1 : -1;
}

type Poly = number[];

function areaOf(p: Poly) {
  let a = 0;
  for (let i = 0, n = p.length; i < n; i += 2) { const j = (i + 2) % n; a += p[i] * p[j + 1] - p[j] * p[i + 1]; }
  return a / 2;
}

function clip(p: Poly, x: number, y: number, dx: number, dy: number, off: number): Poly {
  const out: Poly = [], n = p.length;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n, ax = p[i], ay = p[i + 1], bx = p[j], by = p[j + 1];
    const da = dx * (ay - y) - dy * (ax - x) - off, db = dx * (by - y) - dy * (bx - x) - off;
    if (da >= 0) out.push(ax, ay);
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) { const t = da / (da - db); out.push(ax + (bx - ax) * t, ay + (by - ay) * t); }
  }
  return out.length >= 6 ? out : [];
}

interface Cutter { p: Poly; off: number[] }

function subtract(p: Poly, c: Cutter, out: Poly[]) {
  const q = c.p, n = q.length, lines: number[] = [];
  let inner = p;
  for (let i = 0; i < n && inner.length; i += 2) {
    const j = (i + 2) % n, l = Math.hypot(q[j] - q[i], q[j + 1] - q[i + 1]);
    if (l < 1e-7) continue;
    const dx = (q[j] - q[i]) / l, dy = (q[j + 1] - q[i + 1]) / l, off = c.off[i / 2];
    lines.push(q[i], q[i + 1], dx, dy, off);
    inner = clip(inner, q[i], q[i + 1], dx, dy, off);
  }
  if (!inner.length || areaOf(inner) < 1e-7) { out.push(p); return; }
  let rest = p;
  for (let k = 0; k < lines.length && rest.length; k += 5) {
    const piece = clip(rest, lines[k], lines[k + 1], -lines[k + 2], -lines[k + 3], -lines[k + 4]);
    if (piece.length && areaOf(piece) > 1e-8) out.push(piece);
    rest = clip(rest, lines[k], lines[k + 1], lines[k + 2], lines[k + 3], lines[k + 4]);
  }
}

function overlap(A: Float64Array, B: Float64Array, P: Float64Array, Q: Float64Array, out: Float64Array) {
  let n = 3, src = P, dst = Q;
  for (let i = 0; i < 6; i++) src[i] = A[i];
  const s = (B[2] - B[0]) * (B[5] - B[1]) - (B[3] - B[1]) * (B[4] - B[0]) < 0 ? -1 : 1;
  for (let e = 0; e < 3 && n; e++) {
    const ex = B[e * 2], ey = B[e * 2 + 1], f = ((e + 1) % 3) * 2, dx = B[f] - ex, dy = B[f + 1] - ey;
    let m = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = src[i * 2], ay = src[i * 2 + 1], bx = src[j * 2], by = src[j * 2 + 1];
      const da = s * (dx * (ay - ey) - dy * (ax - ex)), db = s * (dx * (by - ey) - dy * (bx - ex));
      if (da >= 0) { dst[m * 2] = ax; dst[m * 2 + 1] = ay; m++; }
      if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); dst[m * 2] = ax + (bx - ax) * t; dst[m * 2 + 1] = ay + (by - ay) * t; m++; }
    }
    n = m; const t = src; src = dst; dst = t;
  }
  if (n < 3) return 0;
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += src[i * 2] * src[j * 2 + 1] - src[j * 2] * src[i * 2 + 1]; cx += src[i * 2]; cy += src[i * 2 + 1];
  }
  out[0] = cx / n; out[1] = cy / n;
  return Math.abs(a) / 2;
}

export function separate(layers: Layer[], found?: Clash[]): Shift[] {
  const none = (): Shift[] => layers.map(() => ({ at: new Uint32Array(0), by: new Float32Array(0) }));
  if (!found && !layers.some((a) => layers.some((b) => order(a.role, b.role) > 0))) return none();
  let total = 0;
  for (const l of layers) total += Math.floor(l.idx.length / 3);
  const own = new Int32Array(total), tri = new Int32Array(total), nrm = new Float32Array(total * 3), dist = new Float64Array(total), area = new Float32Array(total);
  const bins = new Map<number, number[]>();
  let N = 0, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const { pos } of layers) for (let i = 0; i < pos.length; i += 3) { const x = pos[i], z = pos[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const midX = (x0 + x1) / 2, midZ = (z0 + z1) / 2;
  layers.forEach(({ pos, idx, role }, li) => {
    if (!found && role === Role.Unknown) return;
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (!(l > LEAST * 2)) continue;
      nx /= l; ny /= l; nz /= l;
      own[N] = li; tri[N] = t; nrm[N * 3] = nx; nrm[N * 3 + 1] = ny; nrm[N * 3 + 2] = nz; area[N] = l / 2;
      const key = ((Math.round(nx * 20) + 20) * 41 + Math.round(ny * 20) + 20) * 41 + Math.round(nz * 20) + 20;
      const bin = bins.get(key);
      if (bin) bin.push(N); else bins.set(key, [N]);
      N++;
    }
  });

  const moved = layers.map(() => new Map<number, [number, number, number]>());
  const cuts = layers.map(() => new Map<number, number[]>());
  const A = new Float64Array(6), B = new Float64Array(6), P = new Float64Array(32), Q = new Float64Array(32), O = new Float64Array(2);
  let budget = 3e6, grown = 0;
  const corner = (i: number, k: number) => layers[own[i]].idx[tri[i] + k] * 3;

  for (const bin of bins.values()) {
    if (bin.length < 2 || bin.every((i) => own[i] === own[bin[0]])) continue;
    let big = bin[0];
    for (const i of bin) if (area[i] > area[big]) big = i;
    const rx = nrm[big * 3], ry = nrm[big * 3 + 1], rz = nrm[big * 3 + 2];
    const ax = Math.abs(rx), ay = Math.abs(ry), az = Math.abs(rz), dom = ax > ay && ax > az ? 0 : ay > az ? 1 : 2;
    for (const i of bin) {
      const p = layers[own[i]].pos, a = corner(i, 0), b = corner(i, 1), c = corner(i, 2);
      dist[i] = (rx * (p[a] + p[b] + p[c]) + ry * (p[a + 1] + p[b + 1] + p[c + 1]) + rz * (p[a + 2] + p[b + 2] + p[c + 2])) / 3;
    }
    bin.sort((i, j) => dist[i] - dist[j]);
    for (let s = 0; s < bin.length && budget > 0;) {
      let e = s + 1, mixed = false;
      while (e < bin.length && dist[bin[e]] - dist[bin[e - 1]] < NEAR && dist[bin[e]] - dist[bin[s]] < NEAR * 3) { mixed ||= own[bin[e]] !== own[bin[s]]; e++; }
      if (mixed) plane(bin.slice(s, e), dom);
      s = e;
    }
  }

  function plane(F: number[], dom: number) {
    const I = (dom + 1) % 3, J = (dom + 2) % 3;
    const put = (i: number, T: Float64Array) => { const p = layers[own[i]].pos; for (let k = 0; k < 3; k++) { const v = corner(i, k); T[k * 2] = p[v + I]; T[k * 2 + 1] = p[v + J]; } };
    const depth = (i: number) => { const p = layers[own[i]].pos, v = corner(i, 0), n = i * 3; return p[v + dom] - (nrm[n + I] * (O[0] - p[v + I]) + nrm[n + J] * (O[1] - p[v + J])) / nrm[n + dom]; };
    const box = new Float64Array(F.length * 4), cells = new Int32Array(F.length * 4), grid = new Map<number, number[]>(), wide: number[] = [];
    const cell = (c: number, r: number) => (c + 32768) * 65536 + r + 32768;
    const isWide = (f: number) => (cells[f * 4 + 2] - cells[f * 4] + 1) * (cells[f * 4 + 3] - cells[f * 4 + 1] + 1) > 64;
    F.forEach((i, f) => {
      put(i, A);
      const o = f * 4;
      box[o] = Math.min(A[0], A[2], A[4]); box[o + 1] = Math.min(A[1], A[3], A[5]); box[o + 2] = Math.max(A[0], A[2], A[4]); box[o + 3] = Math.max(A[1], A[3], A[5]);
      for (let k = 0; k < 4; k++) cells[o + k] = Math.floor(box[o + k] / CELL);
      if (isWide(f)) { wide.push(f); return; }
      for (let c = cells[o]; c <= cells[o + 2]; c++) for (let r = cells[o + 1]; r <= cells[o + 3]; r++) { const k = cell(c, r), l = grid.get(k); if (l) l.push(f); else grid.set(k, [f]); }
    });

    interface Pair { c: Clash; against: number; hits: number[]; best: number }
    const pairs = new Map<number, Pair>(), seen = new Int32Array(F.length).fill(-1);
    const test = (f: number, g: number) => {
      if (g <= f || seen[g] === f) return;
      seen[g] = f;
      const i = F[f], j = F[g], li = own[i], lj = own[j];
      if (li === lj) return;
      let o = order(layers[li].role, layers[lj].role);
      if (!o && !found) return;
      budget--;
      if (box[g * 4] >= box[f * 4 + 2] || box[g * 4 + 2] <= box[f * 4] || box[g * 4 + 1] >= box[f * 4 + 3] || box[g * 4 + 3] <= box[f * 4 + 1]) return;
      if (nrm[i * 3] * nrm[j * 3] + nrm[i * 3 + 1] * nrm[j * 3 + 1] + nrm[i * 3 + 2] * nrm[j * 3 + 2] < 0.9999) return;
      put(j, B);
      const shared = overlap(A, B, P, Q, O) / Math.abs(nrm[i * 3 + dom]);
      if (shared < 2e-4 || shared < 0.02 * Math.min(area[i], area[j])) return;
      const di = depth(i), gap = (di - depth(j)) * nrm[i * 3 + dom];
      if (Math.abs(gap) > NEAR) return;
      if (o && (layers[li].role === Role.Inside || layers[lj].role === Role.Inside)) {
        const nx = nrm[i * 3], nz = nrm[i * 3 + 2], px = I === 0 ? O[0] : J === 0 ? O[1] : di, pz = I === 2 ? O[0] : J === 2 ? O[1] : di;
        if (Math.abs(nrm[i * 3 + 1]) > 0.3 || nx * (px - midX) + nz * (pz - midZ) <= 0) { if (!found) return; o = 0; }
      }
      const lo = Math.min(li, lj), hi = Math.max(li, lj), key = (lo * 65536 + hi) * 2 + (o ? 1 : 0);
      let p = pairs.get(key);
      if (!p) pairs.set(key, (p = { c: { a: lo, b: hi, front: o > 0 ? li : o < 0 ? lj : -1, area: 0, at: [0, 0, 0], n: [0, 0, 0] }, against: 0, hits: [], best: 0 }));
      p.c.area += shared;
      if (gap * o < -MEANT) p.against += shared;
      if (o > 0) p.hits.push(f, g); else if (o < 0) p.hits.push(g, f);
      if (found && shared > p.best) {
        p.best = shared; p.c.at[I] = O[0]; p.c.at[J] = O[1]; p.c.at[dom] = di; p.c.n = [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]];
      }
    };
    for (let f = 0; f < F.length && budget > 0; f++) {
      put(F[f], A);
      if (isWide(f)) { for (let g = f + 1; g < F.length; g++) test(f, g); continue; }
      for (const g of wide) test(f, g);
      const o = f * 4;
      for (let c = cells[o]; c <= cells[o + 2]; c++) for (let r = cells[o + 1]; r <= cells[o + 3]; r++) for (const g of grid.get(cell(c, r))!) test(f, g);
    }
    if (!pairs.size) return;

    const under = new Map<number, number[]>(), over = new Map<number, number[]>();
    for (const p of pairs.values()) {
      if (p.against > p.c.area * 0.5) p.c.front = -1;
      found?.push(p.c);
      const w = p.c.front;
      if (w < 0) continue;
      const l = w === p.c.a ? p.c.b : p.c.a, u = under.get(w);
      if (u) u.push(l); else under.set(w, [l]);
      if (layers[l].cut) for (let k = 0; k < p.hits.length; k += 2) { const h = over.get(p.hits[k + 1]); if (h) h.push(p.hits[k]); else over.set(p.hits[k + 1], [p.hits[k]]); }
    }
    if (!under.size) return;
    if (over.size) carve(F, over, put, under);

    const level = (w: number, left: number): number => { let m = 0; if (left) for (const l of under.get(w) ?? []) m = Math.max(m, 1 + level(l, left - 1)); return m; };
    const lift = new Map<number, number>();
    for (const w of under.keys()) lift.set(w, STEP * level(w, DEEPEST));
    for (const i of F) {
      const k = lift.get(own[i]);
      if (!k) continue;
      const m = moved[own[i]], idx = layers[own[i]].idx, x = nrm[i * 3] * k, y = nrm[i * 3 + 1] * k, z = nrm[i * 3 + 2] * k;
      for (let c = 0; c < 3; c++) {
        const v = idx[tri[i] + c], d = m.get(v);
        if (!d) m.set(v, [x, y, z]);
        else if (d[0] * x + d[1] * y + d[2] * z < 0.5 * k * k) { d[0] += x; d[1] += y; d[2] += z; }
      }
    }
  }

  function carve(F: number[], over: Map<number, number[]>, put: (i: number, T: Float64Array) => void, winners: Map<number, number[]>) {
    const shape = (f: number): Poly => { put(F[f], A); const p = Array.from(A); return areaOf(p) < 0 ? [p[0], p[1], p[4], p[5], p[2], p[3]] : p; };
    const spot = (p: Poly, k: number) => `${Math.round(p[k] * 2000)},${Math.round(p[k + 1] * 2000)}`;
    const edge = (l: number, p: Poly, k: number) => { const a = spot(p, k), b = spot(p, (k + 2) % 6); return a < b ? `${l}:${a}:${b}` : `${l}:${b}:${a}`; };
    const edges = new Map<string, number[]>(), shapes = new Map<number, Poly>();
    F.forEach((i, f) => {
      if (!winners.has(own[i])) return;
      const p = shape(f); shapes.set(f, p);
      for (let k = 0; k < 6; k += 2) { const e = edge(own[i], p, k), l = edges.get(e); if (l) l.push(f); else edges.set(e, [f]); }
    });
    const rim = (l: number, p: Poly, k: number) => (edges.get(edge(l, p, k))!.length > 1 ? 0 : RIM);

    for (const [f, list] of over) {
      if (grown > 60000) return;
      const i = F[f];
      put(i, A);
      const [ax, ay, bx, by, cx, cy] = A, det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(det) < 1e-9) continue;
      let left: Poly[] = [shape(f)];
      const todo = new Set(list);
      for (const g of todo) {
        if (!left.length || left.length > PIECES) break;
        todo.delete(g);
        const l = own[F[g]], p = shapes.get(g)!;
        let c: Cutter = { p, off: [rim(l, p, 0), rim(l, p, 2), rim(l, p, 4)] };
        for (let k = 0; k < 6; k += 2) {
          const e = edges.get(edge(l, p, k))!, h = e.length === 2 ? (e[0] === g ? e[1] : e[0]) : -1;
          if (h < 0 || !todo.has(h)) continue;
          const q = shapes.get(h)!;
          let m = 0;
          while (m < 6 && edge(l, q, m) !== edge(l, p, k)) m += 2;
          if (m === 6) continue;
          const k1 = (k + 2) % 6, k2 = (k + 4) % 6, m1 = (m + 2) % 6, m2 = (m + 4) % 6;
          const quad = [p[k1], p[k1 + 1], p[k2], p[k2 + 1], p[k], p[k + 1], q[m2], q[m2 + 1]];
          let convex = true;
          for (let s = 0; s < 8; s += 2) {
            const t = (s + 2) % 8, u = (s + 4) % 8;
            if ((quad[t] - quad[s]) * (quad[u + 1] - quad[t + 1]) - (quad[t + 1] - quad[s + 1]) * (quad[u] - quad[t]) <= 1e-9) convex = false;
          }
          if (!convex) continue;
          c = { p: quad, off: [rim(l, p, k1), rim(l, p, k2), rim(l, q, m1), rim(l, q, m2)] };
          todo.delete(h);
          break;
        }
        const next: Poly[] = [];
        for (const piece of left) subtract(piece, c, next);
        left = next;
      }
      if (left.length > PIECES) continue;
      const out: number[] = [];
      const bary = (p: Poly, k: number) => { const x = p[k] - ax, y = p[k + 1] - ay; out.push((x * (cy - ay) - y * (cx - ax)) / det, ((bx - ax) * y - (by - ay) * x) / det); };
      for (const p of left) for (let k = 2; k + 2 < p.length; k += 2) {
        if (Math.abs((p[k] - p[0]) * (p[k + 3] - p[1]) - (p[k + 1] - p[1]) * (p[k + 2] - p[0])) < 1e-9) continue;
        bary(p, 0);
        if (det > 0) { bary(p, k); bary(p, k + 2); } else { bary(p, k + 2); bary(p, k); }
      }
      grown += out.length / 6;
      cuts[own[i]].set(tri[i], out);
    }
  }

  return layers.map(({ pos, idx }, li) => {
    const m = moved[li], at = new Uint32Array(m.size), by = new Float32Array(m.size * 3);
    let n = 0;
    for (const [v, d] of m) { at[n] = v; by.set(d, n * 3); n++; }
    const cut = cuts[li];
    if (!cut.size) return { at, by };
    const base = pos.length / 3, next: number[] = [], adds: number[] = [];
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2], w = cut.get(t);
      if (!w) { next.push(a, b, c); continue; }
      const made = new Map<number, number>();
      for (let k = 0; k < w.length; k += 2) {
        const s = w[k], u = w[k + 1];
        if (s < 1e-6 && u < 1e-6) { next.push(a); continue; }
        if (s > 1 - 1e-6) { next.push(b); continue; }
        if (u > 1 - 1e-6) { next.push(c); continue; }
        const key = Math.round(s * 1e6) * 1e6 + Math.round(u * 1e6);
        let v = made.get(key);
        if (v === undefined) { made.set(key, (v = base + adds.length / 5)); adds.push(a, b, c, s, u); }
        next.push(v);
      }
    }
    return { at, by, idx: Uint32Array.from(next), adds: Float64Array.from(adds) };
  });
}
