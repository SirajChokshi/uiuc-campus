

const FORB = 3, BRAMBLE = 5;

const ease = (v: number, knee: number, most: number) => (v <= knee ? v : knee + (most - knee) * (1 - Math.exp((knee - v) / (most - knee))));

export function tuftSize(cell: number, h: number, wide: number): [number, number] {
  if (cell > BRAMBLE) return [h, wide];
  if (cell === BRAMBLE) return [ease(h, 1.1, 1.7), wide];
  return [ease(h, cell >= FORB ? 0.65 : 0.55, cell >= FORB ? 1.1 : 1.0), ease(wide, 1.1, 1.5)];
}

const F = 12;

export class Drawn {
  private d: Float64Array; private cols: number; private raised: number;
  private x0: number; private z0: number; private nx: number; private nz: number;
  private cells: number[][];
  constructor(sh: { d: Float64Array; cols: number; raised: number }, r0: number, r1: number) {
    const d = (this.d = sh.d), cols = (this.cols = sh.cols);
    this.raised = sh.raised;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let k = r0 * cols; k < (r1 + 1) * cols; k++) { const x = d[k * F], z = d[k * F + 2]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    this.x0 = x0; this.z0 = z0; this.nx = Math.floor((x1 - x0) / 2) + 1; this.nz = Math.floor((z1 - z0) / 2) + 1;
    this.cells = new Array(this.nx * this.nz);
    for (let i = r0; i < r1; i++) for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j, q = [a, a + cols, a + cols + 1, a + 1];
      const xs = q.map((k) => Math.floor((d[k * F] - x0) / 2)), zs = q.map((k) => Math.floor((d[k * F + 2] - z0) / 2));
      for (let u = Math.min(...xs); u <= Math.max(...xs); u++) for (let v = Math.min(...zs); v <= Math.max(...zs); v++) (this.cells[u * this.nz + v] ??= []).push(a);
    }
  }
  private tri(a: number, b: number, c: number, x: number, z: number) {
    const d = this.d; a *= F; b *= F; c *= F;
    const ux = d[b] - d[a], uz = d[b + 2] - d[a + 2], vx = d[c] - d[a], vz = d[c + 2] - d[a + 2], det = ux * vz - vx * uz;
    if (Math.abs(det) < 1e-9) return NaN;
    const px = x - d[a], pz = z - d[a + 2], s = (px * vz - vx * pz) / det, t = (ux * pz - px * uz) / det;
    return s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6 ? NaN : d[a + 1] + s * (d[b + 1] - d[a + 1]) + t * (d[c + 1] - d[a + 1]);
  }
  at(x: number, z: number, g: number) {
    const u = Math.floor((x - this.x0) / 2), v = Math.floor((z - this.z0) / 2);
    if (u < 0 || v < 0 || u >= this.nx || v >= this.nz) return g;
    const l = this.cells[u * this.nz + v], d = this.d;
    if (l) for (const a of l) {
      const b = a + this.cols, c = b + 1, e = a + 1;
      if (a % this.cols >= this.raised && Math.max(d[a * F + 7], d[b * F + 7], d[c * F + 7], d[e * F + 7]) <= 0.1) continue;
      let y = this.tri(a, b, c, x, z);
      if (y !== y) y = this.tri(a, c, e, x, z);
      if (y === y) return y;
    }
    return g;
  }
}

export function tuftSeat(at: (x: number, z: number) => number, x: number, y: number, z: number, h: number, wide: number, least = 0.08): [number, number] {
  const e = Math.max(0.1, 0.22 * h * wide), lo = Math.min(y, at(x + e, z), at(x - e, z), at(x, z + e), at(x, z - e));
  const base = Math.min(least, 0.25 * h), more = Math.min(0.8 * (y - lo), 0.3 * h);
  return [y - base - more, h + more];
}

export function rootOn(D: Drawn, t: { at(x: number, z: number): number }, x: number, z: number, cell: number, h: number, wide: number): [number, number, number] {
  const at = (u: number, v: number) => D.at(u, v, t.at(u, v)), [H, W] = tuftSize(cell, h, wide);
  const [y, tall] = tuftSeat(at, x, at(x, z), z, H, W);
  return [y, tall, (W * H) / tall];
}
