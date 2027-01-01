

interface V3 { x: number; y: number; z: number }
interface Box { c: V3; s: V3; yaw: number }
export interface Soup { v: Float32Array; i: Uint32Array; boxes: readonly Box[] }
export interface Hit { dist: number; point: V3; normal: V3 }

const CELL = 1;
const BATCH = 6000;
const WIDE = 400;

function withBoxes({ v, i, boxes }: Soup) {
  if (!boxes.length) return { v, i };
  const V = new Float32Array(v.length + boxes.length * 24), I = new Uint32Array(i.length + boxes.length * 36);
  V.set(v); I.set(i);
  const F = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];
  boxes.forEach((b, n) => {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), base = v.length / 3 + n * 8;
    for (let k = 0; k < 8; k++) {
      const x = (k & 1 ? 0.5 : -0.5) * b.s.x, y = (k & 2 ? 0.5 : -0.5) * b.s.y, z = (k & 4 ? 0.5 : -0.5) * b.s.z;
      V.set([b.c.x + x * c + z * s, b.c.y + y, b.c.z - x * s + z * c], (base + k) * 3);
    }
    for (let k = 0; k < 36; k++) I[i.length + n * 36 + k] = base + F[k];
  });
  return { v: V, i: I };
}

export class Solid {
  private v: Float32Array; private i: Uint32Array;
  private x0 = 0; private z0 = 0; private w = 1; private h = 1; private cell = CELL;
  private start = new Int32Array(2); private list = new Int32Array(0); private wide: number[] = [];
  private seen = new Uint32Array(0); private stamp = 0;
  private job: Generator<void> | null;
  private nx = 0; private ny = 1; private nz = 0;

  constructor(soup: Soup) { ({ v: this.v, i: this.i } = withBoxes(soup)); this.job = this.build(); }

  get ready() { return !this.job; }
  work(ms = Infinity) {
    const end = performance.now() + ms;
    while (this.job) { if (this.job.next().done) this.job = null; else if (performance.now() >= end) break; }
    return !this.job;
  }

  private *build(): Generator<void> {
    const { v, i } = this, n = Math.floor(i.length / 3);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let k = 0; k < v.length; k += 3) { if (v[k] < x0) x0 = v[k]; if (v[k] > x1) x1 = v[k]; if (v[k + 2] < z0) z0 = v[k + 2]; if (v[k + 2] > z1) z1 = v[k + 2]; }
    if (!(x1 >= x0)) { x0 = z0 = x1 = z1 = 0; }
    this.cell = Math.max(CELL, (x1 - x0) / 256, (z1 - z0) / 256);
    this.x0 = x0; this.z0 = z0; this.w = Math.floor((x1 - x0) / this.cell) + 1; this.h = Math.floor((z1 - z0) / this.cell) + 1;
    const W = this.w, count = new Int32Array(W * this.h + 1), span = new Int32Array(n * 4);
    for (let t = 0; t < n; t++) {
      const a = i[t * 3] * 3, b = i[t * 3 + 1] * 3, c = i[t * 3 + 2] * 3;
      const ax = Math.floor((Math.min(v[a], v[b], v[c]) - x0) / this.cell), bx = Math.floor((Math.max(v[a], v[b], v[c]) - x0) / this.cell);
      const az = Math.floor((Math.min(v[a + 2], v[b + 2], v[c + 2]) - z0) / this.cell), bz = Math.floor((Math.max(v[a + 2], v[b + 2], v[c + 2]) - z0) / this.cell);
      span[t * 4] = ax; span[t * 4 + 1] = bx; span[t * 4 + 2] = az; span[t * 4 + 3] = bz;
      if ((bx - ax + 1) * (bz - az + 1) > WIDE) { this.wide.push(t); span[t * 4] = -1; }
      else for (let z = az; z <= bz; z++) for (let x = ax; x <= bx; x++) count[z * W + x + 1]++;
      if (t % BATCH === BATCH - 1) yield;
    }
    for (let k = 1; k < count.length; k++) count[k] += count[k - 1];
    const at = count.slice(0, -1), list = new Int32Array(count[count.length - 1]);
    for (let t = 0; t < n; t++) {
      if (span[t * 4] < 0) continue;
      for (let z = span[t * 4 + 2]; z <= span[t * 4 + 3]; z++) for (let x = span[t * 4]; x <= span[t * 4 + 1]; x++) list[at[z * W + x]++] = t;
      if (t % BATCH === BATCH - 1) yield;
    }
    this.start = count; this.list = list; this.seen = new Uint32Array(n);
  }

  private tri(t: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, best: number) {
    const { v, i } = this, a = i[t * 3] * 3, b = i[t * 3 + 1] * 3, c = i[t * 3 + 2] * 3;
    const e1x = v[b] - v[a], e1y = v[b + 1] - v[a + 1], e1z = v[b + 2] - v[a + 2], e2x = v[c] - v[a], e2y = v[c + 1] - v[a + 1], e2z = v[c + 2] - v[a + 2];
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
    if (det > -1e-12 && det < 1e-12) return best;
    const tx = ox - v[a], ty = oy - v[a + 1], tz = oz - v[a + 2], u = (tx * px + ty * py + tz * pz) / det;
    if (u < 0 || u > 1) return best;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, w = (dx * qx + dy * qy + dz * qz) / det;
    if (w < 0 || u + w > 1) return best;
    const d = (e2x * qx + e2y * qy + e2z * qz) / det;
    if (d < 0 || d >= best) return best;
    let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    const l = (Math.hypot(nx, ny, nz) || 1) * (nx * dx + ny * dy + nz * dz > 0 ? -1 : 1);
    this.nx = nx / l; this.ny = ny / l; this.nz = nz / l;
    return d;
  }

  dist(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number) {
    if (this.job) this.work();
    let best = max, hit = false;
    const test = (t: number) => { const d = this.tri(t, ox, oy, oz, dx, dy, dz, best); if (d < best) { best = d; hit = true; } };
    for (const t of this.wide) test(t);
    const C = this.cell, W = this.w, H = this.h, st = ++this.stamp;
    let cx = Math.floor((ox - this.x0) / C), cz = Math.floor((oz - this.z0) / C);
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const ddx = dx ? Math.abs(C / dx) : Infinity, ddz = dz ? Math.abs(C / dz) : Infinity;
    let tx = dx ? ((cx + (dx > 0 ? 1 : 0)) * C + this.x0 - ox) / dx : Infinity, tz = dz ? ((cz + (dz > 0 ? 1 : 0)) * C + this.z0 - oz) / dz : Infinity;
    for (let guard = 0; guard < 600; guard++) {
      if (cx >= 0 && cz >= 0 && cx < W && cz < H) {
        const k = cz * W + cx;
        for (let j = this.start[k]; j < this.start[k + 1]; j++) { const t = this.list[j]; if (this.seen[t] !== st) { this.seen[t] = st; test(t); } }
      } else if ((cx < 0 && dx <= 0) || (cx >= W && dx >= 0) || (cz < 0 && dz <= 0) || (cz >= H && dz >= 0)) break;
      const next = Math.min(tx, tz);
      if (next > best) break;
      if (tx < tz) { cx += sx; tx += ddx; } else { cz += sz; tz += ddz; }
    }
    return hit ? best : Infinity;
  }

  raycast(o: V3, d: V3, max: number): Hit | null {
    const t = this.dist(o.x, o.y, o.z, d.x, d.y, d.z, max);
    return t === Infinity ? null : { dist: t, point: { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t }, normal: { x: this.nx, y: this.ny, z: this.nz } };
  }
  floor(x: number, y: number, z: number, up = 0.6, down = 1.2) {
    const t = this.dist(x, y + up, z, 0, -1, 0, up + down);
    return t === Infinity ? undefined : y + up - t;
  }
}
