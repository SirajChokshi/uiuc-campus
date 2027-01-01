import { SURF, at, shade, type Edge, type MassSite, type MeshBuf, type Site, type Surf, type Wall, type P3 } from './_api.ts';

const STONE: Surf = { s: SURF.dressed, c: 0xcfc6b4 };
const RED: Surf = { s: SURF.lamp, c: 0xa80810 };
const GLOW: Surf = { s: SURF.lamp, c: 0xd8b890 };
const STEEL: Surf = { s: SURF.metal, c: 0x2a2a2c };
const CONC: Surf = { s: SURF.concrete, c: 0xa8a49a };
const SILL = 4.9, HEAD = 7.0, BAY = 6.2, HALF = 2.2, PROUD = 0.25;

function openings(w: Wall, y0: number): [number, number][] {
  const out: [number, number][] = [];
  for (const p of w.fit?.panels ?? []) {
    if (!p.win?.mode || p.y0 < y0 + 4) continue;
    for (let i = 0; i < p.n; i++) { const c = p.a + (i + 0.5) * p.bw; out.push([c - p.win.w / 2, c + p.win.w / 2]); }
  }
  return out.sort((a, b) => a[0] - b[0]);
}

function chevron(m: MeshBuf, e: Edge, s: number, y: number, o: number, lite: boolean) {
  m.paint(STONE).relief(e, s - 0.17, s + 0.17, y, y + 1.15, o + 0.03, lite);
  if (lite) return;
  m.paint({ s: SURF.plain, c: 0x8c7a6c });
  for (let i = 0; i < 3; i++) for (const k of [-1, 1]) {
    const v = y + 0.12 + i * 0.34, f = o + 0.04;
    m.faceTo([at(e, s, v, f), at(e, s + k * 0.14, v + 0.16, f), at(e, s + k * 0.14, v + 0.24, f), at(e, s, v + 0.08, f)], e.nx, 0, e.nz);
  }
}

function trim(k: MassSite, w: Wall, s0: number, s1: number, o: number, top = k.top) {
  const m = k.m, e = w.e, y0 = k.mass.y0, lite = k.lod > 0, brick = w.style.wall;
  m.paint(STONE).relief(e, s0, s1, y0 + SILL - 0.22, y0 + SILL, o + 0.07, lite);
  m.paint(RED).relief(e, s0, s1, top - 0.32, top - 0.22, o + 0.05, lite);
  if (lite) return;
  m.paint({ s: brick.s, c: shade(brick.c, 0.9) }).relief(e, s0, s1, y0 + HEAD + 0.03, y0 + HEAD + 0.3, o + 0.025);
  m.paint({ s: SURF.plain, c: shade(brick.c, 0.5) });
  let t = s0;
  for (const [a, b] of [...openings(w, y0), [s1, s1] as [number, number]]) {
    const p = Math.max(t, s0), q = Math.min(a, s1);
    if (q - p > 0.1) for (const h of [0.52, 1.05, 1.57]) m.wall(e, p, q, y0 + SILL + h, y0 + SILL + h + 0.045, p, h, o + 0.012);
    t = Math.max(t, b);
  }
}

function entrance(k: MassSite) {
  const m = k.m, y0 = k.mass.y0;
  for (const d of k.doors) {
    const e = d.wall.e, s = d.s, y = y0 + 3.45, hw = 2.8, out = 1.7;
    m.paint(STEEL).ebox(e, s - hw, s + hw, y, y + 0.28, 0, out);
    m.paint(RED);
    m.ebox(e, s - hw + 0.2, s + hw - 0.2, y - 0.05, y, out - 0.25, out - 0.17);
    for (const k2 of [-1, 1]) m.ebox(e, s + k2 * (hw - 0.24) - 0.04, s + k2 * (hw - 0.24) + 0.04, y - 0.05, y, 0.2, out - 0.25);
    for (const k2 of [-1, 1]) {
      const c = s + k2 * 2.45;
      m.paint(STEEL).ebox(e, c - 0.1, c + 0.1, y0 + 1.85, y0 + 2.95, 0, 0.08);
      m.paint(GLOW).ebox(e, c - 0.07, c + 0.07, y0 + 1.92, y0 + 2.88, 0.08, 0.16);
      m.paint(STEEL).beam(at(e, s + k2 * 2.4, y + 0.28, out - 0.15), at(e, s + k2 * 2.4, y0 + 5.6, 0.02), 0.04);
    }
    if (d.rise > 0.02) {
      const top = d.ground + d.rise + 0.005, a = s - 2.3, b = s + 2.3;
      m.paint(CONC).faceTo([at(e, a, top, 0), at(e, b, top, 0), at(e, b, d.ground - 0.02, 2.2), at(e, a, d.ground - 0.02, 2.2)], 0, 1, 0);
      for (const [q, sg] of [[a, -1], [b, 1]]) m.faceTo([at(e, q, d.ground - 0.2, 0), at(e, q, d.ground - 0.2, 2.2), at(e, q, d.ground - 0.02, 2.2), at(e, q, top, 0)], e.tx * sg, 0, e.tz * sg);
    }
  }
}

function draw(k: MassSite) {
  if (k.mass.part !== 0 || k.lod === 2) return;
  const m = k.m, y0 = k.mass.y0, lite = k.lod > 0;
  for (const w of k.detail.walls) {
    const e = w.e;
    if (w.ring) continue;
    if (e.nz < -0.9) {
      trim(k, w, 0, e.len, 0);
      const door = k.doors.find((d) => d.wall === w)?.s ?? e.len + 3;
      m.paint(CONC).relief(e, 0, Math.min(e.len, door - 2.05), y0 - 0.7, y0 + 0.85, 0.06, lite);
      if (door + 2.05 < e.len) m.relief(e, door + 2.05, e.len, y0 - 0.7, y0 + 0.85, 0.06, lite);
      for (let i = 1; i < 6; i++) chevron(m, e, i * 5.5, y0 + HEAD + 0.25, 0, lite);
    } else if (e.nx > 0.9) {
      const a = BAY - HALF, b = BAY + HALF;
      trim(k, w, 0, a, 0);
      trim(k, w, b, e.len, 0);
      for (const [p, q] of [[a, a + 0.45], [b - 0.45, b]]) {
        m.paint(w.style.wall).relief(e, p, q, y0 - 0.7, k.top + 0.6, PROUD);
        m.paint(STONE).relief(e, p, q, y0 + SILL - 0.22, y0 + SILL, PROUD + 0.07, lite);
        m.paint(RED).relief(e, p, q, k.top + 0.28, k.top + 0.38, PROUD + 0.05, lite);
      }
      trim(k, w, a + 0.45, b - 0.45, 0, k.top + 0.6);
      chevron(m, e, 2.1, y0 + HEAD + 0.25, 0, lite);
      for (let i = 0; i < 3; i++) chevron(m, e, 8.7 + 2.6 * (i + 0.5), y0 + HEAD + 0.25, 0, lite);
    }
  }
  entrance(k);
}



interface LeanTile { i: number; s0: number; s1: number; y0: number; y1: number; u: number; w: number; key: string; paint: number; id: number; bay: number; flat?: boolean }
const LEAN_E = 0.004;

function leanStart(k: MassSite) {
  const { f, idx } = k.m, B = k.model.box, R = 13;
  let i = k.m.ni;
  while (i >= 3) {
    const q = idx[i - 3] * 10;
    if (f[q] < B.minX - R || f[q] > B.maxX + R || f[q + 2] < B.minZ - R || f[q + 2] > B.maxZ + R) break;
    i -= 3;
  }
  return i;
}

function leanDrop(m: MeshBuf, from: number, gone: Uint8Array) {
  const idx = m.idx;
  let o = from;
  for (let i = from; i < m.ni; i += 3) {
    if (gone[(i - from) / 3]) continue;
    idx[o++] = idx[i]; idx[o++] = idx[i + 1]; idx[o++] = idx[i + 2];
  }
  m.ni = o;
}

function leanWalls(k: MassSite, from: number, gone: Uint8Array) {
  const m = k.m, E = LEAN_E;
  if (m.facade) return;
  const walls = k.detail.walls.filter((w) => w.fit?.cuts.length && !w.arc);
  if (!walls.length) return;
  const lists: LeanTile[][] = walls.map(() => []);
  const f = m.f, idx = m.idx, c = m.c;
  const niches = walls.flatMap((w, j) => w.fit!.panels.filter((p) => p.depth < -0.01 && p.depth > -0.3 && !p.entered && !p.win).map((p) => ({ j, e: w.e, p })));
  if (niches.length) for (let i = from; i < m.ni; i += 3) {
    const A = idx[i] * 10;
    for (const { j, e, p } of niches) {
      let ok = true, deep = false;
      for (let h = 0; h < 3 && ok; h++) {
        const q = idx[i + h] * 10, dx = f[q] - e.a[0], dz = f[q + 2] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz;
        ok = s > p.s0 - E && s < p.s1 + E && o > p.depth - E && o < E && f[q + 1] > p.y0 - E && f[q + 1] < p.y1 + E;
        if (o < p.depth + E) deep = true;
      }
      if (!ok || !deep) continue;
      gone[(i - from) / 3] = 1;
      if (Math.abs(f[A + 3] - e.nx) < 1e-3 && Math.abs(f[A + 5] - e.nz) < 1e-3 && idx[i + 2] === idx[i] + 2) {
        const v = idx[i], C = A + 20, s0 = (f[A] - e.a[0]) * e.tx + (f[A + 2] - e.a[1]) * e.tz, s1 = (f[C] - e.a[0]) * e.tx + (f[C + 2] - e.a[1]) * e.tz;
        const paint = ((c[v * 4] << 16) | (c[v * 4 + 1] << 8) | c[v * 4 + 2]) * 256 + c[v * 4 + 3];
        lists[j].push({ i, s0, s1, y0: f[A + 1], y1: f[C + 1], u: f[A + 6] - s0, w: f[A + 7] - f[A + 1], paint, id: 0, bay: f[A + 8], key: `${paint}`, flat: true });
      }
      break;
    }
  }
  for (let i = from; i + 6 <= m.ni; i += 3) {
    const v = idx[i];
    if (gone[(i - from) / 3]) continue;
    if (idx[i + 1] !== v + 1 || idx[i + 2] !== v + 2 || idx[i + 3] !== v || idx[i + 4] !== v + 2 || idx[i + 5] !== v + 3) continue;
    i += 3;
    const A = v * 10, C = A + 20;
    if (f[A + 4] !== 0 || f[A + 9] < 0 || f[A + 1] !== f[A + 11] || f[C + 1] !== f[C + 11]) continue;
    for (let j = 0; j < walls.length; j++) {
      const e = walls[j].e;
      if (Math.abs(f[A + 3] - e.nx) > 1e-3 || Math.abs(f[A + 5] - e.nz) > 1e-3) continue;
      const dx = f[A] - e.a[0], dz = f[A + 2] - e.a[1];
      if (Math.abs(dx * e.nx + dz * e.nz) > E) continue;
      const s0 = dx * e.tx + dz * e.tz, s1 = (f[C] - e.a[0]) * e.tx + (f[C + 2] - e.a[1]) * e.tz, y0 = f[A + 1], y1 = f[C + 1];
      if (s0 < -E || s1 > e.len + E || s1 - s0 < 1e-3 || y1 - y0 < 1e-3 || y1 > k.top + E) continue;
      if (Math.abs(f[C + 6] - f[A + 6] - (s1 - s0)) > 0.02 || Math.abs(f[C + 7] - f[A + 7] - (y1 - y0)) > 0.02) continue;
      const p = v * 4, id = f[A + 9], paint = ((c[p] << 16) | (c[p + 1] << 8) | c[p + 2]) * 256 + c[p + 3], u = f[A + 6] - s0, w = f[A + 7] - y0;
      lists[j].push({ i: i - 3, s0, s1, y0, y1, u, w, paint, id, bay: f[A + 8], key: id ? `${paint},${id},${f[A + 8]},${Math.round(u * 50)},${Math.round(w * 50)}` : `${paint}` });
      break;
    }
  }
  const axis = (a: number[]) => { a.sort((p, q) => p - q); const o: number[] = []; for (const x of a) if (!o.length || x - o[o.length - 1] > E) o.push(x); return o; };
  const find = (a: number[], x: number) => { let lo = 0, hi = a.length - 1; while (lo < hi) { const h = (lo + hi) >> 1; if (a[h] < x - E) lo = h + 1; else hi = h; } return lo; };
  const put = (w: Wall, t: LeanTile, s0: number, s1: number, y0: number, y1: number) => m.paint({ c: Math.floor(t.paint / 256), s: t.paint % 256 }, t.id, t.bay).wall(w.e, s0, s1, y0, y1, s0 + t.u, y0 + t.w);
  walls.forEach((w, j) => {
    const L = lists[j], keep = () => { for (const t of L) if (t.flat) put(w, t, t.s0, t.s1, t.y0, t.y1); };
    if (L.length < 3) return keep();
    const xs = axis(L.flatMap((t) => [t.s0, t.s1])), ys = axis(L.flatMap((t) => [t.y0, t.y1])), nx = xs.length - 1, ny = ys.length - 1;
    if (nx < 1 || ny < 1 || nx * ny > 20000) return keep();
    const G: (LeanTile | undefined)[] = new Array(nx * ny);
    for (const t of L) {
      const a = find(xs, t.s0), b = find(xs, t.s1), p = find(ys, t.y0), q = find(ys, t.y1);
      for (let y = p; y < q; y++) for (let x = a; x < b; x++) { if (G[y * nx + x]) return keep(); G[y * nx + x] = t; }
    }
    const lay = (up: boolean) => {
      const used = new Uint8Array(nx * ny), out: [number, number, number, number, LeanTile][] = [];
      const N1 = up ? ny : nx, N2 = up ? nx : ny, cell = (a: number, b: number) => (up ? a * nx + b : b * nx + a);
      for (let b = 0; b < N2; b++) for (let a = 0; a < N1; a++) {
        const t = G[cell(a, b)];
        if (!t || used[cell(a, b)]) continue;
        const same = (a2: number, b2: number) => { const h = cell(a2, b2); return !used[h] && G[h]?.key === t.key; };
        let a1 = a + 1; while (a1 < N1 && same(a1, b)) a1++;
        let b1 = b + 1;
        grow: while (b1 < N2) { for (let h = a; h < a1; h++) if (!same(h, b1)) break grow; b1++; }
        for (let y = b; y < b1; y++) for (let x = a; x < a1; x++) used[cell(x, y)] = 1;
        out.push(up ? [b, b1, a, a1, t] : [a, a1, b, b1, t]);
      }
      return out;
    };
    const one = lay(false), two = lay(true), best = two.length < one.length ? two : one;
    if (best.length >= L.length) return keep();
    for (const t of L) { gone[(t.i - from) / 3] = 1; gone[(t.i - from) / 3 + 1] = 1; }
    for (const [a, b, p, q, t] of best) put(w, t, xs[a], xs[b], ys[p], ys[q]);
  });
}

function leanPlant(k: MassSite, from: number, end: number, gone: Uint8Array) {
  const m = k.m, { ux, uz } = k.detail.roof.box;
  type U = { a0: number; a1: number; b0: number; b1: number; y0: number; y1: number; col: number; tris: number[] };
  const units: U[] = [];
  let U: U | undefined;
  for (let i = from; i < end; i += 3) {
    const f = m.f, v = m.idx[i], id = f[v * 10 + 9];
    if (id > -7101 || id < -7104 || gone[(i - from) / 3]) { U = undefined; continue; }
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let j = 0; j < 3; j++) {
      const q = m.idx[i + j] * 10, a = f[q] * ux + f[q + 2] * uz, b = f[q + 2] * ux - f[q] * uz;
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); y0 = Math.min(y0, f[q + 1]); y1 = Math.max(y1, f[q + 1]);
    }
    if (!U || a0 > U.a1 + 0.1 || a1 < U.a0 - 0.1 || b0 > U.b1 + 0.1 || b1 < U.b0 - 0.1) { U = { a0, a1, b0, b1, y0, y1, col: -1, tris: [] }; units.push(U); }
    U.a0 = Math.min(U.a0, a0); U.a1 = Math.max(U.a1, a1); U.b0 = Math.min(U.b0, b0); U.b1 = Math.max(U.b1, b1); U.y0 = Math.min(U.y0, y0); U.y1 = Math.max(U.y1, y1);
    if (U.col < 0 && id === -7101 && f[v * 10 + 4] > 0.9) U.col = (m.c[v * 4] << 16) | (m.c[v * 4 + 1] << 8) | m.c[v * 4 + 2];
    U.tris.push(i);
  }
  for (let i = 0; i < units.length; i++) for (let j = i + 1; j < units.length; j++) {
    const p = units[i], q = units[j];
    if (q.a0 > p.a1 + 0.1 || q.a1 < p.a0 - 0.1 || q.b0 > p.b1 + 0.1 || q.b1 < p.b0 - 0.1 || q.y0 > p.y1 || q.y1 < p.y0) continue;
    p.a0 = Math.min(p.a0, q.a0); p.a1 = Math.max(p.a1, q.a1); p.b0 = Math.min(p.b0, q.b0); p.b1 = Math.max(p.b1, q.b1); p.y0 = Math.min(p.y0, q.y0); p.y1 = Math.max(p.y1, q.y1);
    if (p.col < 0) p.col = q.col;
    p.tris.push(...q.tris); units.splice(j, 1); j = i;
  }
  for (const u of units) {
    if (u.col < 0 || u.tris.length <= 10 || u.a1 - u.a0 > 8 || u.b1 - u.b0 > 8) continue;
    for (const i of u.tris) gone[(i - from) / 3] = 1;
    const a = (u.a0 + u.a1) / 2, b = (u.b0 + u.b1) / 2;
    m.paint({ s: 0, c: u.col }, -7101).box(a * ux - b * uz, u.y0, a * uz + b * ux, u.a1 - u.a0, u.y1 - u.y0 - (k.lod === 1 ? 0.06 : 0), u.b1 - u.b0, ux, uz);
  }
}

function leanDraw(k: MassSite, body: (k: MassSite) => void, thin: number) {
  const m = k.m, P = Object.getPrototypeOf(m) as MeshBuf, own = m as unknown as Record<string, unknown>;
  const both = (q: P3[], x: number, y: number, z: number) => { m.faceTo(q, x, y, z); m.faceTo(q, -x, -y, -z); };
  own.box = (cx: number, y0: number, cz: number, sx: number, sy: number, sz: number, ux = 1, uz = 0, open = 1) => {
    const d = [sx, sy, sz], big = Math.max(sx, sy, sz), mid = sx + sy + sz - big - Math.min(sx, sy, sz), y1 = y0 + sy;
    const Q = (a: number, y: number, b: number): P3 => [cx + ux * a - uz * b, y, cz + uz * a + ux * b];
    if (mid <= thin && big >= 3 * mid) {
      if (big === sy) {
        const r = mid * 0.62, R = (i: number, y: number): P3 => Q(Math.cos(i * 2.0944) * r, y, Math.sin(i * 2.0944) * r);
        for (let i = 0; i < 3; i++) { const o = Q(Math.cos((i + 0.5) * 2.0944), 0, Math.sin((i + 0.5) * 2.0944)); m.faceTo([R(i, y0), R(i + 1, y0), R(i + 1, y1), R(i, y1)], o[0] - cx, 0, o[2] - cz); }
      } else if (big === sx) both([Q(-sx / 2, y0, 0), Q(sx / 2, y0, 0), Q(sx / 2, y1, 0), Q(-sx / 2, y1, 0)], -uz, 0, ux);
      else both([Q(0, y0, -sz / 2), Q(0, y0, sz / 2), Q(0, y1, sz / 2), Q(0, y1, -sz / 2)], ux, 0, uz);
      return;
    }
    if (big >= 4 * mid && mid <= thin * 2.5) {
      const ax = d.indexOf(big);
      const F = (q: P3[], x: number, y: number, z: number) => m.faceTo(q, ux * x - uz * z, y, uz * x + ux * z);
      const hx = sx / 2, hz = sz / 2;
      for (const s of [-1, 1]) {
        if (ax !== 0) F([Q(s * hx, y0, -hz), Q(s * hx, y0, hz), Q(s * hx, y1, hz), Q(s * hx, y1, -hz)], s, 0, 0);
        if (ax !== 2) F([Q(-hx, y0, s * hz), Q(hx, y0, s * hz), Q(hx, y1, s * hz), Q(-hx, y1, s * hz)], 0, 0, s);
        if (ax !== 1 && !(open & (s > 0 ? 2 : 1))) { const y = s > 0 ? y1 : y0; F([Q(-hx, y, -hz), Q(hx, y, -hz), Q(hx, y, hz), Q(-hx, y, hz)], 0, s, 0); }
      }
      return;
    }
    P.box.call(m, cx, y0, cz, sx, sy, sz, ux, uz, open);
  };
  own.beam = (a: P3, b: P3, w: number) => {
    if (w > thin * 1.5) { P.beam.call(m, a, b, w); return; }
    const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz), h = w / 2;
    if (l < 0.05) { m.box(a[0], Math.min(a[1], b[1]), a[2], w, Math.abs(b[1] - a[1]), w, 1, 0, 3); return; }
    both([[a[0], a[1] - h, a[2]], [b[0], b[1] - h, b[2]], [b[0], b[1] + h, b[2]], [a[0], a[1] + h, a[2]]], -dz / l, 0, dx / l);
  };
  own.cyl = (cx: number, y0: number, cz: number, r0: number, r1: number, h: number, n = 8, top = true) => {
    const r = Math.max(r0, r1), s = Math.min(n, r < 0.2 ? 3 : r < 0.8 ? 4 : 6), g = s < n ? 1 + 0.5 / (s * s) * 2 : 1;
    P.cyl.call(m, cx, y0, cz, r0 * g, r1 * g, h, s, top && r1 > 0.2);
  };
  own.relief = (e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, lite = false) => {
    if (d <= 0.12 || Math.min(s1 - s0, y1 - y0) <= thin) m.wall(e, s0, s1, y0, y1, s0, y0, d); else P.relief.call(m, e, s0, s1, y0, y1, d, lite);
  };
  try { body(k); } finally { for (const n of ['box', 'beam', 'cyl', 'relief']) delete own[n]; }
}

function lean(k: MassSite, body: (k: MassSite) => void) {
  if (k.lod === 0 || k.col) { body(k); return; }
  const m = k.m, from = leanStart(k), end = m.ni, gone = new Uint8Array((end - from) / 3);
  leanWalls(k, from, gone);
  leanPlant(k, from, end, gone);
  leanDrop(m, from, gone);
  leanDraw(k, body, k.lod === 2 ? 0.4 : 0.16);
}

export default { id: 'osm:way/620958418', keepCorrections: true, draw: (k: MassSite) => lean(k, draw) } satisfies Site;
