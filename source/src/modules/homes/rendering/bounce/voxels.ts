
export interface Soup { pos: Float32Array; idx: ArrayLike<number> | null; mat: number }

const COVER = 0.3;

export class Voxels {
  readonly nx: number; readonly ny: number; readonly nz: number;
  readonly x0: number; readonly y0: number; readonly z0: number; readonly size: number; private inv: number;
  readonly solid: Uint8Array;
  readonly ground: Float32Array;
  private cover: Float32Array; private best: Float32Array;

  constructor(min: number[], max: number[], size: number) {
    this.size = size; this.inv = 1 / size; [this.x0, this.y0, this.z0] = min;
    this.nx = Math.max(1, Math.ceil((max[0] - min[0]) / size));
    this.ny = Math.max(1, Math.ceil((max[1] - min[1]) / size));
    this.nz = Math.max(1, Math.ceil((max[2] - min[2]) / size));
    const n = this.nx * this.ny * this.nz;
    this.solid = new Uint8Array(n); this.cover = new Float32Array(n); this.best = new Float32Array(n);
    this.ground = new Float32Array(this.nx * this.nz).fill(-1e4);
  }

  private put(x: number, y: number, z: number, a: number, m: number) {
    const s = this.inv, i = Math.floor((x - this.x0) * s), j = Math.floor((y - this.y0) * s), k = Math.floor((z - this.z0) * s);
    if (i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz) return;
    const c = (j * this.nz + k) * this.nx + i;
    this.cover[c] += a;
    if (a > this.best[c]) { this.best[c] = a; this.solid[c] = m; }
  }

  *fill(soup: Soup) {
    const { pos: P, idx } = soup, m = Math.min(255, soup.mat + 1), n = Math.floor((idx ? idx.length : P.length / 3) / 3), inv = 1 / (this.size * 0.6);
    let work = 0;
    for (let t = 0; t < n; t++) {
      if (work > 6000) { work = 0; yield; }
      work++;
      const a = (idx ? idx[t * 3] : t * 3) * 3, b = (idx ? idx[t * 3 + 1] : t * 3 + 1) * 3, c = (idx ? idx[t * 3 + 2] : t * 3 + 2) * 3;
      let ax = P[a], ay = P[a + 1], az = P[a + 2];
      let ux = P[b] - ax, uy = P[b + 1] - ay, uz = P[b + 2] - az, vx = P[c] - ax, vy = P[c + 1] - ay, vz = P[c + 2] - az;
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx, area = Math.sqrt(cx * cx + cy * cy + cz * cz) / 2;
      if (!(area > 1e-7)) continue;
      let lu = ux * ux + uy * uy + uz * uz, lv = vx * vx + vy * vy + vz * vz;
      const wx = vx - ux, wy = vy - uy, wz = vz - uz, lw = wx * wx + wy * wy + wz * wz;
      if (Math.max(lu, lv, lw) * inv * inv <= 1) { this.put(ax + (ux + vx) / 3, ay + (uy + vy) / 3, az + (uz + vz) / 3, area, m); continue; }
      if (lw > lu && lw > lv) { ax += ux; ay += uy; az += uz; vx = -ux; vy = -uy; vz = -uz; lv = lu; ux = wx; uy = wy; uz = wz; lu = lw; }
      else if (lv > lu) { [ux, vx] = [vx, ux]; [uy, vy] = [vy, uy]; [uz, vz] = [vz, uz]; [lu, lv] = [lv, lu]; }
      const len = Math.sqrt(lu), rows = Math.min(300, Math.ceil(((2 * area) / len) * inv) || 1), cols = Math.min(600, Math.ceil(len * inv));
      work += rows * cols;
      const each = (2 * area) / (rows * cols);
      for (let j = 0; j < rows; j++) {
        const r = (j + 0.5) / rows, left = Math.max(1, Math.round(cols * (1 - r))), w = (each * cols * (1 - r)) / left;
        const ox = ax + vx * r, oy = ay + vy * r, oz = az + vz * r;
        for (let i = 0; i < left; i++) { const s = ((i + 0.5) / left) * (1 - r); this.put(ox + ux * s, oy + uy * s, oz + uz * s, w, m); }
      }
    }
  }

  close(groundMat: number) {
    const least = COVER * this.size * this.size, { nx, ny, nz, solid } = this;
    for (let c = 0; c < solid.length; c++) if (this.cover[c] < least) solid[c] = 0;
    for (let q = 0; q < nx * nz; q++) {
      const top = Math.min(ny, Math.floor((this.ground[q] - this.y0) / this.size + 0.25));
      for (let j = 0; j < top; j++) if (!solid[j * nx * nz + q]) solid[j * nx * nz + q] = groundMat + 1;
    }
    this.cover = this.best = new Float32Array(0);
  }

  at(x: number, y: number, z: number) {
    const s = this.size, i = Math.floor((x - this.x0) / s), j = Math.floor((y - this.y0) / s), k = Math.floor((z - this.z0) / s);
    return i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz ? -1 : (j * this.nz + k) * this.nx + i;
  }

  hit = -1; face = 0; dist = 0;

  trace(x: number, y: number, z: number, dx: number, dy: number, dz: number, far = 1e9) {
    const { nx, ny, nz, size, solid } = this, layer = nx * nz;
    const fx = (x - this.x0) / size, fy = (y - this.y0) / size, fz = (z - this.z0) / size;
    let i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz);
    if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) { this.dist = 0; return false; }
    const si = dx > 0 ? 1 : -1, sj = dy > 0 ? 1 : -1, sk = dz > 0 ? 1 : -1;
    const ti = Math.abs(1 / dx), tj = Math.abs(1 / dy), tk = Math.abs(1 / dz);
    let mx = dx > 0 ? (i + 1 - fx) * ti : dx < 0 ? (fx - i) * ti : Infinity;
    let my = dy > 0 ? (j + 1 - fy) * tj : dy < 0 ? (fy - j) * tj : Infinity;
    let mz = dz > 0 ? (k + 1 - fz) * tk : dz < 0 ? (fz - k) * tk : Infinity;
    let c = (j * nz + k) * nx + i, t: number, face: number;
    const end = far / size;
    for (;;) {
      if (mx < my && mx < mz) { t = mx; i += si; if (i < 0 || i >= nx) break; c += si; mx += ti; face = si > 0 ? 1 : 0; }
      else if (my < mz) { t = my; j += sj; if (j < 0 || j >= ny) break; c += sj * layer; my += tj; face = sj > 0 ? 3 : 2; }
      else { t = mz; k += sk; if (k < 0 || k >= nz) break; c += sk * nx; mz += tk; face = sk > 0 ? 5 : 4; }
      if (t > end) break;
      if (solid[c]) { this.hit = c; this.face = face; this.dist = t * size; return true; }
    }
    this.dist = Math.min(t, end) * size;
    return false;
  }
}
