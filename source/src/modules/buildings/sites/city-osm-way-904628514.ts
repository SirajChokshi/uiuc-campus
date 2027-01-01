import { MODE, SURF, at, edgeAB, pt2, shade, type Door, type Edge, type Model, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

function pen(k: MassSite, e: Edge, o = 0) {
  const m = k.m;
  const P = (s: number, y: number, d = 0): P3 => at(e, s, y, o + d);
  const quad = (a: number, b: number, y0: number, y1: number, d: number) => m.wall(e, a, b, y0, y1, a, y0, o + d);
  const side = (s: number, y0: number, y1: number, d0: number, d1: number, g: number) => m.faceTo([P(s, y0, d0), P(s, y0, d1), P(s, y1, d1), P(s, y1, d0)], e.tx * g, 0, e.tz * g);
  const flat = (a: number, b: number, y: number, d0: number, d1: number, g: number) => m.faceTo([P(a, y, d0), P(b, y, d0), P(b, y, d1), P(a, y, d1)], 0, g, 0);
  const box = (a: number, b: number, y0: number, y1: number, d0: number, d1: number, mask = 7) => {
    quad(a, b, y0, y1, d1);
    if (k.lod > 0) return;
    if (mask & 1) flat(a, b, y1, d0, d1, 1);
    if (mask & 2) flat(a, b, y0, d0, d1, -1);
    if (mask & 4) { side(a, y0, y1, d0, d1, -1); side(b, y0, y1, d0, d1, 1); }
  };
  const along = (x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
  return { P, quad, side, flat, box, along };
}

function light(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number, frame: number, cols = 1, rows = 2) {
  const w = Math.round((b - a) * 20) / 20, h = Math.round((y1 - y0) * 20) / 20;
  const win: Win = { ...k.detail.style.win, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.05, cols, rows, trim: frame, trimBits: 0, frame, frameW: 0.06, band: 0, group: 1, shutter: 0, accent: 0, lift: h < 1.6 ? 0.9 : 0.25, barred: true, uneven: 0 };
  const id = k.kit.id(`s${k.model.id}|${w}|${h}|${frame}|${cols}|${rows}`, win);
  k.m.paint({ s: SURF.plain, c: frame }, id, b - a).wall(e, a, b, y0, y1, 0, 0, o);
}


function pave(k: MassSite, path: [number, number, number][], surf: Surf, lift = 0.05, end = lift) {
  if (k.col || k.lod > 1) return;
  const m = k.m, step = k.lod ? 6 : 2, pts: [number, number, number][] = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let j = 1; j <= n; j++) { const t = j / n; pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
  }
  const last = pts[pts.length - 1];
  const rows = pts.map(([x, z, w], i) => {
    const up = lift + (end - lift) * Math.max(0, 1 - Math.hypot(x - last[0], z - last[1]) / 2.5);
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
    const cols = w > 2.5 ? 2 : 1, row: P3[] = [];
    for (let c = 0; c <= cols; c++) { const o = (c / cols - 0.5) * w, px = x + nx * o, pz = z + nz * o; row.push([px, k.groundY(px, pz) + up, pz]); }
    return { row, nx, nz };
  });
  m.paint(surf);
  for (let i = 1; i < rows.length; i++) {
    const A = rows[i - 1].row, B = rows[i].row, n = A.length - 1;
    for (let c = 0; c < n; c++) m.faceTo([A[c], A[c + 1], B[c + 1], B[c]], 0, 1, 0);
    if (k.lod === 0) for (const [c, g] of [[0, -1], [n, 1]]) m.faceTo([A[c], B[c], [B[c][0], B[c][1] - 0.4, B[c][2]], [A[c][0], A[c][1] - 0.4, A[c][2]]], rows[i].nx * g, 0, rows[i].nz * g);
  }
}

function joinRoofs(model: Model, parts: number[]) {
  const det = model.detail;
  if (!det || model.masses.length !== (model.b.parts?.length ?? 0) || parts.some((i) => !det[i] || det[i].roof.shape !== 'gabled')) return;
  const inside = (j: number, x: number, z: number) => { const b = model.masses[j].box; return x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ; };
  const roofAt = (j: number, x: number, z: number) => { const R = det[j].roof; return R.shape === 'flat' ? model.masses[j].y1 : R.heightAt(x, z); };
  const covered = (i: number, x: number, y: number, z: number) => det.some((_, j) => j !== i && inside(j, x, z) && roofAt(j, x, z) > y - 0.05);
  for (const i of parts) {
    const R = det[i].roof, b = model.masses[i].box, ov = model.masses[i].roofIn.overhang ?? 0.35;
    const ew = Math.abs(R.ridges[0][0][0] - R.ridges[0][1][0]) > 0.1;
    const [u0, u1, v0, v1] = ew ? [b.minX, b.maxX, b.minZ, b.maxZ] : [b.minZ, b.maxZ, b.minX, b.maxX];
    const vc = (v0 + v1) / 2, y = R.eave, slope = (R.top - y) / (vc - v0);
    const P = (u: number, v: number): P3 => { const h = y + (vc - v0 - Math.abs(v - vc)) * slope; return ew ? [u, h, v] : [v, h, u]; };
    const free = (p: P3) => !covered(i, p[0], p[1], p[2]);
    const out: typeof R.eaves = [];
    const cut = (a: number, c: number, make: (s: number, t: number) => P3[], rake: boolean) => {
      const n = Math.ceil((c - a) / 0.1), ok: boolean[] = [];
      for (let q = 0; q < n; q++) { const m = a + ((q + 0.5) / n) * (c - a), Q = make(m, m); const I: P3 = [Q[0][0] + (Q[0][0] - Q[3][0]) * 0.5, Q[0][1], Q[0][2] + (Q[0][2] - Q[3][2]) * 0.5]; ok.push(rake ? free(Q[3]) : free(Q[3]) ? free(I) : free(Q[0])); }
      for (let q = 0; q < n; ) {
        if (!ok[q]) { q++; continue; }
        let e = q; while (e < n && ok[e]) e++;
        let s = a + (q / n) * (c - a), t = a + (e / n) * (c - a);

        const tuck = (m: number) => { const Q = make(m, m); return free(Q[3]) ? 0 : rake ? 0.05 : 0.4; };
        if (q > 0) s -= tuck(s - 0.2); if (e < n) t += tuck(t + 0.2);
        if (t - s > (rake ? 0.3 : 1.0)) out.push({ q: make(s, t), rake });
        q = e;
      }
    };
    const endFree = (u: number, g: number) => free(P(u + g * 0.1, vc));
    const ua = endFree(u0, -1) ? u0 - ov : u0, ub = endFree(u1, 1) ? u1 + ov : u1;
    cut(ua, ub, (s, t) => [P(s, v0), P(t, v0), P(t, v0 - ov), P(s, v0 - ov)], false);
    cut(ua, ub, (s, t) => [P(s, v1), P(t, v1), P(t, v1 + ov), P(s, v1 + ov)], false);
    for (const [u, g] of [[u0, -1], [u1, 1]]) {
      if (!endFree(u, g)) continue;
      cut(v0 - ov, vc, (s, t) => [P(u, s), P(u, t), P(u + g * ov, t), P(u + g * ov, s)], true);
      cut(vc, v1 + ov, (s, t) => [P(u, t), P(u, s), P(u + g * ov, s), P(u + g * ov, t)], true);
    }
    R.eaves = out;
    R.walls = R.walls.filter((w) => free([w.e.a[0] + (w.e.tx * w.e.len) / 2 + w.e.nx * 0.1, R.top - 0.3, w.e.a[1] + (w.e.tz * w.e.len) / 2 + w.e.nz * 0.1]));
  }
}

function strip(model: Model, i: number, x0: number, z0: number, x1: number, z1: number, nx: number, nz: number, slope: number, a = 0, b = 0) {
  const d = model.detail?.[i];
  if (!d) return;
  const R = d.roof, ov = model.masses[i].roofIn.overhang ?? 0.4, y = R.eave, L = Math.hypot(x1 - x0, z1 - z0), tx = (x1 - x0) / L, tz = (z1 - z0) / L;
  R.eaves.push({ q: [[x0, y, z0], [x1, y, z1], [x1 + nx * ov + tx * b, y - ov * slope, z1 + nz * ov + tz * b], [x0 + nx * ov - tx * a, y - ov * slope, z0 + nz * ov - tz * a]], rake: false });
}

function build(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  if (!D.porch(k, d, { s0: 0, s1: d.wall.e.len, depth: 2.3, height: 2.45, roof: 'hip', rise: 0.5, posts: 'square', spacing: 6, rail: 'picket', stair: 2.8 })) { D.stoop(k, d); D.hood(k, d); }
  D.entrance(k, d, { kind: 'casing' });
  pave(k, [[1514.4, -19.0, 1.6], [1514.4, -15.6, 1.6]], { s: SURF.concrete, c: 0xb0aba1 }, 0.06);
}

export default {
  id: 'osm:way/904628514',
  keepCorrections: true,
  arrange(city, model, reg) { joinRoofs(model, [1]); strip(model, 0, 1512.6, -21.6, 1517.0, -21.6, 0, 1, 0.92, 0, 0.5); strip(model, 0, 1508.0, -21.6, 1508.8, -21.6, 0, 1, 0.92, 0.5, 0); strip(model, 0, 1512.6, -32.2, 1517.0, -32.2, 0, -1, 0.92, 0, 0.5); strip(model, 0, 1508.0, -32.2, 1508.8, -32.2, 0, -1, 0.92, 0.5, 0); D.prepare(city, model, reg, { doors: 'main', noSign: true, noSteps: true }); },
  draw: build,
  collide: build,
} satisfies Site;
