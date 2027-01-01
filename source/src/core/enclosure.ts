

const FACE = 64, HALF = FACE / 2;
const RES = FACE;
const G = FACE * 2 + 2, MID = RES + 1, WIDE = MID / RES;
const TN = FACE / 8;
const NEAR = 0.05;
const GAP = 0.15;
const SLACK = 0.05;

const AX = [0, 0, 1, 1, 2, 2], SG = [1, -1, 1, -1, 1, -1], UA = [2, 2, 0, 0, 0, 0], VA = [1, 1, 2, 2, 1, 1];

export interface Patch { t: Float32Array; box: Float64Array; two: boolean }

export interface Shell { patches: Patch[]; box: Float64Array; tris: number }

const inv = new Float32Array(G * G), row = new Float32Array(G * G);
const cut = new Float64Array(12), tri = new Float64Array(9), rel = new Float64Array(6), eye = new Float64Array(3);

class Face {
  built = -1; masked = -1;
  readonly far = new Float32Array(FACE * FACE);
  readonly seen = new Float32Array(FACE * FACE);
  readonly tiles = new Float32Array(TN * TN);
  most = Infinity;
}

export class Enclosure {
  readonly shell: Shell;
  x = NaN; y = NaN; z = NaN;
  drawn = 0;
  private at = 0; private turn = 0;
  private faces = AX.map(() => new Face());
  private dist: Float64Array; private order: Uint32Array;
  private planes = new Float64Array(12); private bounded = false;

  constructor(shell: Shell) {
    this.shell = shell;
    this.dist = new Float64Array(shell.patches.length);
    this.order = new Uint32Array(shell.patches.length).map((_, i) => i);
  }

  place(x: number, y: number, z: number) {
    if (x === this.x && y === this.y && z === this.z) return;
    this.x = x; this.y = y; this.z = z; this.at++;
    const D = this.dist, P = this.shell.patches;
    for (let i = 0; i < P.length; i++) {
      const b = P[i].box, dx = Math.max(b[0] - x, 0, x - b[3]), dy = Math.max(b[1] - y, 0, y - b[4]), dz = Math.max(b[2] - z, 0, z - b[5]);
      D[i] = dx * dx + dy * dy + dz * dz;
    }
    this.order.sort((i, j) => D[i] - D[j]);
  }

  face(normals: ArrayLike<number> | null) {
    this.turn++; this.bounded = !!normals;
    if (normals) for (let i = 0; i < 12; i++) this.planes[i] = normals[i];
  }

  private inView(f: number, u0: number, u1: number, v0: number, v1: number) {
    if (!this.bounded) return true;
    const P = this.planes, a = AX[f], u = UA[f], v = VA[f];
    for (let k = 0; k < 12; k += 3) {
      const pu = P[k + u], pv = P[k + v];
      if (P[k + a] * SG[f] + pu * (pu > 0 ? u1 : u0) + pv * (pv > 0 ? v1 : v0) < -SLACK) return false;
    }
    return true;
  }

  private get(f: number) {
    const s = this.faces[f];
    if (s.built !== this.at) { this.draw(f, s.far); s.built = this.at; s.masked = -1; }
    if (s.masked !== this.turn) {
      s.masked = this.turn;
      let most = 0;
      for (let ty = 0; ty < TN; ty++) for (let tx = 0; tx < TN; tx++) {
        const on = this.inView(f, tx / 4 - 1, (tx + 1) / 4 - 1, ty / 4 - 1, (ty + 1) / 4 - 1);
        let w = 0;
        for (let y = ty * 8; y < ty * 8 + 8; y++) for (let i = y * FACE + tx * 8, e = i + 8; i < e; i++) {
          const d = on ? s.far[i] : 0;
          s.seen[i] = d; if (d > w) w = d;
        }
        s.tiles[ty * TN + tx] = w;
        if (w > most) most = w;
      }
      s.most = most;
    }
    return s;
  }

  private draw(f: number, far: Float32Array) {
    this.drawn++;
    const a = AX[f], sg = SG[f], u = UA[f], v = VA[f];
    eye[0] = this.x; eye[1] = this.y; eye[2] = this.z;
    const oa = eye[a], ou = eye[u], ov = eye[v], ex = this.x, ey = this.y, ez = this.z;
    inv.fill(0);
    for (let n = 0; n < this.order.length; n++) {
      const { t, box: b, two } = this.shell.patches[this.order[n]];
      const wf = sg > 0 ? b[a + 3] - oa : oa - b[a];
      if (wf < NEAR) continue;
      const lim = wf * WIDE, u0 = b[u] - ou, u1 = b[u + 3] - ou, v0 = b[v] - ov, v1 = b[v + 3] - ov;
      if (u0 > lim || u1 < -lim || v0 > lim || v1 < -lim) continue;
      const wn = sg > 0 ? b[a] - oa : oa - b[a + 3];
      if (n > 1 && wn > NEAR && covered(wn, wf, u0, u1, v0, v1)) continue;
      for (let i = 0; i < t.length; i += 9) {
        const w0 = (t[i + a] - oa) * sg, w1 = (t[i + 3 + a] - oa) * sg, w2 = (t[i + 6 + a] - oa) * sg;
        if (w0 < NEAR && w1 < NEAR && w2 < NEAR) continue;
        const m0 = w0 * WIDE, m1 = w1 * WIDE, m2 = w2 * WIDE;
        const x0 = t[i + u] - ou, x1 = t[i + 3 + u] - ou, x2 = t[i + 6 + u] - ou;
        if ((x0 > m0 && x1 > m1 && x2 > m2) || (-x0 > m0 && -x1 > m1 && -x2 > m2)) continue;
        const y0 = t[i + v] - ov, y1 = t[i + 3 + v] - ov, y2 = t[i + 6 + v] - ov;
        if ((y0 > m0 && y1 > m1 && y2 > m2) || (-y0 > m0 && -y1 > m1 && -y2 > m2)) continue;
        if (!two) {
          const px = t[i], py = t[i + 1], pz = t[i + 2];
          const ux = t[i + 3] - px, uy = t[i + 4] - py, uz = t[i + 5] - pz, vx = t[i + 6] - px, vy = t[i + 7] - py, vz = t[i + 8] - pz;
          if ((uy * vz - uz * vy) * (px - ex) + (uz * vx - ux * vz) * (py - ey) + (ux * vy - uy * vx) * (pz - ez) >= 0) continue;
        }
        if (w0 >= NEAR && w1 >= NEAR && w2 >= NEAR) { fill(x0, y0, w0, x1, y1, w1, x2, y2, w2); continue; }
        tri[0] = x0; tri[1] = y0; tri[2] = w0; tri[3] = x1; tri[4] = y1; tri[5] = w1; tri[6] = x2; tri[7] = y2; tri[8] = w2;
        let c = 0;
        for (let k = 0; k < 3; k++) {
          const p = k * 3, q = ((k + 1) % 3) * 3, ia = tri[p + 2] >= NEAR, ib = tri[q + 2] >= NEAR;
          if (ia) { cut[c++] = tri[p]; cut[c++] = tri[p + 1]; cut[c++] = tri[p + 2]; }
          if (ia !== ib) {
            const r = (NEAR - tri[p + 2]) / (tri[q + 2] - tri[p + 2]);
            cut[c++] = tri[p] + (tri[q] - tri[p]) * r; cut[c++] = tri[p + 1] + (tri[q + 1] - tri[p + 1]) * r; cut[c++] = NEAR;
          }
        }
        fill(cut[0], cut[1], cut[2], cut[3], cut[4], cut[5], cut[6], cut[7], cut[8]);
        if (c === 12) fill(cut[0], cut[1], cut[2], cut[6], cut[7], cut[8], cut[9], cut[10], cut[11]);
      }
    }
    for (let r = 0; r < inv.length; r += G) for (let i = r + 1, e = r + G - 2; i < e; i += 2) {
      const a0 = inv[i], a1 = inv[i + 1], a2 = inv[i - 1], a3 = inv[i + 2], p = a0 < a1 ? a0 : a1, q = a2 < a3 ? a2 : a3, m = p < q ? p : q;
      row[i] = m;
    }
    for (let y = 0, o = 0; y < FACE; y++) for (let i = y * 2 * G + 1, e = i + FACE * 2; i < e; i += 2, o++) {
      const p = row[i] < row[i + G] ? row[i] : row[i + G], q = row[i + 2 * G] < row[i + 3 * G] ? row[i + 2 * G] : row[i + 3 * G], m = p < q ? p : q;
      far[o] = m > 0 ? 1 / m : Infinity;
    }
  }

  openness() {
    let n = 0;
    for (let f = 0; f < 6; f++) { const d = this.get(f).far; for (let i = 0; i < d.length; i++) if (d[i] === Infinity) n++; }
    return n / (6 * FACE * FACE);
  }

  hides(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    if (!(x1 >= x0 && y1 >= y0 && z1 >= z0) || !Number.isFinite(x0 + x1 + y0 + y1 + z0 + z1)) return false;
    const R = rel;
    R[0] = x0 - this.x; R[1] = y0 - this.y; R[2] = z0 - this.z; R[3] = x1 - this.x; R[4] = y1 - this.y; R[5] = z1 - this.z;
    let asked = false;
    for (let f = 0; f < 6; f++) {
      const a = AX[f], sg = SG[f], wf = sg > 0 ? R[a + 3] : -R[a];
      if (wf <= 0) continue;
      const u = UA[f], v = VA[f], u0 = R[u], u1 = R[u + 3], v0 = R[v], v1 = R[v + 3];
      if (u0 > wf || u1 < -wf || v0 > wf || v1 < -wf || !this.inView(f, -1, 1, -1, 1)) continue;
      const s = this.get(f);
      if (s.most === 0) continue;
      asked = true;
      const wn = Math.max(0, sg > 0 ? R[a] : -R[a + 3]), near = wn - GAP;
      if (s.most < near) continue;
      const n = Math.max(wn, NEAR);
      const i0 = cell(u0 < 0 ? u0 / n : u0 / wf), i1 = cell(u1 > 0 ? u1 / n : u1 / wf);
      const j0 = cell(v0 < 0 ? v0 / n : v0 / wf), j1 = cell(v1 > 0 ? v1 / n : v1 / wf);
      for (let ty = j0 >> 3; ty <= j1 >> 3; ty++) for (let tx = i0 >> 3; tx <= i1 >> 3; tx++) {
        const top = s.tiles[ty * TN + tx];
        if (top === 0 || top < near) continue;
        let lim = near;
        if (top !== Infinity) {
          const tu = tx / 4 - 1, tv = ty / 4 - 1;
          let w = wn;
          if (u1 < 0) w = Math.max(w, u1 / tu); else if (u0 > 0) w = Math.max(w, u0 / (tu + 0.25));
          if (v1 < 0) w = Math.max(w, v1 / tv); else if (v0 > 0) w = Math.max(w, v0 / (tv + 0.25));
          lim = w - GAP;
          if (top < lim) continue;
        }
        const a0 = Math.max(i0, tx * 8), a1 = Math.min(i1, tx * 8 + 7), b1 = Math.min(j1, ty * 8 + 7);
        for (let j = Math.max(j0, ty * 8); j <= b1; j++) for (let i = j * FACE + a0, e = j * FACE + a1; i <= e; i++) if (s.seen[i] >= lim) return false;
      }
    }
    return asked;
  }
}

const cell = (p: number) => Math.min(FACE - 1, Math.max(0, Math.floor((p + 1) * HALF)));

function covered(wn: number, wf: number, u0: number, u1: number, v0: number, v1: number) {
  const px = (p: number) => Math.min(G - 1, Math.max(0, Math.floor(p * RES + MID)));
  const i0 = px(u0 < 0 ? u0 / wn : u0 / wf), i1 = px(u1 > 0 ? u1 / wn : u1 / wf), j0 = px(v0 < 0 ? v0 / wn : v0 / wf), j1 = px(v1 > 0 ? v1 / wn : v1 / wf);
  const lim = 1 / wn;
  if (inv[j0 * G + i0] <= lim || inv[j1 * G + i1] <= lim) return false;
  for (let j = j0; j <= j1; j++) for (let i = j * G + i0, e = j * G + i1; i <= e; i++) if (inv[i] <= lim) return false;
  return true;
}

function fill(ax: number, ay: number, aw: number, bx: number, by: number, bw: number, cx: number, cy: number, cw: number) {
  let A = 1 / aw, B = 1 / bw, C = 1 / cw, s: number;
  let x0 = ax * A * RES + MID, y0 = ay * A * RES + MID, x1 = bx * B * RES + MID, y1 = by * B * RES + MID, x2 = cx * C * RES + MID, y2 = cy * C * RES + MID;
  const lo = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - 0.5)), hi = Math.min(G - 1, Math.floor(Math.max(x0, x1, x2) - 0.5));
  if (lo > hi) return;
  if (y1 < y0) { s = x0; x0 = x1; x1 = s; s = y0; y0 = y1; y1 = s; s = A; A = B; B = s; }
  if (y2 < y1) { s = x1; x1 = x2; x2 = s; s = y1; y1 = y2; y2 = s; s = B; B = C; C = s; }
  if (y1 < y0) { s = x0; x0 = x1; x1 = s; s = y0; y0 = y1; y1 = s; s = A; A = B; B = s; }
  const top = Math.max(0, Math.ceil(y0 - 0.5)), bot = Math.min(G - 1, Math.floor(y2 - 0.5));
  if (top > bot) return;
  const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (Math.abs(area) < 1e-6) return;
  const r = 1 / area, gx = ((B - A) * (y2 - y0) - (C - A) * (y1 - y0)) * r, gy = ((C - A) * (x1 - x0) - (B - A) * (x2 - x0)) * r;
  const bias = (Math.abs(gx) + Math.abs(gy)) * 0.5, floor = Math.min(A, B, C);
  const k02 = (x2 - x0) / (y2 - y0), k01 = y1 > y0 ? (x1 - x0) / (y1 - y0) : 0, k12 = y2 > y1 ? (x2 - x1) / (y2 - y1) : 0;
  for (let y = top; y <= bot; y++) {
    const py = y + 0.5, xa = x0 + (py - y0) * k02, xb = py < y1 ? x0 + (py - y0) * k01 : x1 + (py - y1) * k12;
    const l = Math.max(lo, Math.ceil((xa < xb ? xa : xb) - 0.5)), h = Math.min(hi, Math.floor((xa < xb ? xb : xa) - 0.5));
    let d = A + gx * (l + 0.5 - x0) + gy * (py - y0) - bias;
    for (let o = y * G + l, e = y * G + h; o <= e; o++, d += gx) { const q = d > floor ? d : floor; if (q > inv[o]) inv[o] = q; }
  }
}

const empty = () => Float64Array.of(Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity);
function grow(b: Float64Array, t: Float32Array) {
  for (let i = 0; i < t.length; i += 3) for (let d = 0; d < 3; d++) { const v = t[i + d]; if (v < b[d]) b[d] = v; if (v > b[d + 3]) b[d + 3] = v; }
}

const SIZE = 6, HIGH = 4;

export class ShellBuilder {
  private t = new Float32Array(9 * 1024); private q = new Float32Array(1024); private two = new Uint8Array(1024);
  private n = 0;
  add(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, two: boolean, least: number) {
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, q = nx * nx + ny * ny + nz * nz;
    if (!(q >= least)) return;
    if (this.n === this.q.length) {
      const t = new Float32Array(this.t.length * 2), a = new Float32Array(this.n * 2), w = new Uint8Array(this.n * 2);
      t.set(this.t); a.set(this.q); w.set(this.two); this.t = t; this.q = a; this.two = w;
    }
    const i = this.n++, o = i * 9, t = this.t;
    t[o] = ax; t[o + 1] = ay; t[o + 2] = az; t[o + 3] = bx; t[o + 4] = by; t[o + 5] = bz; t[o + 6] = cx; t[o + 7] = cy; t[o + 8] = cz;
    this.q[i] = q; this.two[i] = two ? 1 : 0;
  }
  build(most: number): Shell {
    const { t, q, two, n } = this, floor = n > most ? q.slice(0, n).sort()[n - most] : 0;
    const groups = new Map<number, number[]>();
    let tris = 0;
    for (let i = 0; i < n && tris < most; i++) {
      if (q[i] < floor) continue;
      const o = i * 9;
      const key = ((Math.floor((t[o] + t[o + 3] + t[o + 6]) / (3 * SIZE)) + 4096) * 8192 + Math.floor((t[o + 2] + t[o + 5] + t[o + 8]) / (3 * SIZE)) + 4096) * 2048
        + (Math.floor((t[o + 1] + t[o + 4] + t[o + 7]) / (3 * HIGH)) + 512) * 2 + two[i];
      let g = groups.get(key);
      if (!g) groups.set(key, (g = []));
      g.push(i); tris++;
    }
    const patches: Patch[] = [], box = empty();
    for (const g of groups.values()) {
      const out = new Float32Array(g.length * 9), b = empty();
      g.forEach((i, k) => out.set(t.subarray(i * 9, i * 9 + 9), k * 9));
      grow(b, out); grow(box, out);
      patches.push({ t: out, box: b, two: two[g[0]] === 1 });
    }
    return { patches, box, tris };
  }
}
