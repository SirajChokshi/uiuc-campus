// Placement and schedule of the sun cascades while the light moves. Writes the same rows and views as
// shade-csm.js and r-shadow-csm.js, but each cascade keeps the light basis its depth was drawn with.
import { CSM, NC } from '../shade-csm.js';

const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;
const copy = (o, a) => { o[0] = a[0]; o[1] = a[1]; o[2] = a[2]; };
/** Length of a telling shadow, in half widths of its cascade. */
const THROW = 1.5;
/** Texels such a shadow may drift before its cascade turns with the light. */
const DRIFT = 0.75;
/** A turn beyond this (about 3 degrees) redraws everything at once. */
const JUMP = Math.cos((3 * Math.PI) / 180);
/** Most cascades past the first that turn in one frame. */
const PER_FRAME = 1;

/** Fills X, Y, Z (z toward the light) as shade-csm.js does. */
export function basis(d, X, Y, Z) {
  const l = Math.hypot(d[0], d[1], d[2]) || 1, x = d[0] / l, y = d[1] / l, z = d[2] / l;
  const steep = Math.abs(y) > 0.99, uy = steep ? 0 : 1, uz = steep ? 1 : 0;
  let ax = uy * z - uz * y, ay = uz * x, az = -uy * x;
  const m = Math.hypot(ax, ay, az) || 1; ax /= m; ay /= m; az /= m;
  X[0] = ax; X[1] = ay; X[2] = az;
  Y[0] = y * az - z * ay; Y[1] = z * ax - x * az; Y[2] = x * ay - y * ax;
  Z[0] = x; Z[1] = y; Z[2] = z;
}

/** Metres along the light that a shadow from `height` travels (features/shadows/long-reach.ts). */
export function shadowLength(height, rise) {
  if (!(height > 0)) return 0;
  return Math.min(800, Math.ceil(((height + 10) / Math.max(rise, 0.1)) / 50) * 50);
}

export class Mover {
  /** `fit`: r-shadow's LAYOUT when that plugin places the cascades, else null for the baseline's spheres. */
  constructor(csm, fit) {
    this.csm = csm; this.fit = fit; this.L = fit ?? CSM;
    this.X = [1, 0, 0]; this.Y = [0, 1, 0]; this.Z = [0, 0, 1];
    this.B = new Float64Array(6);
    this.q = csm.slots.map(() => ({ X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1], x: 0, y: 0, rx: 0, ry: 0, z0: 0, z1: 0, live: false, reach: 0, pos: [0, 0, 0], fwd: [0, 0, 0], k2: 0 }));
    /** Cascades in use, multiplier of their refresh intervals, least reach toward the light. */
    this.count = NC; this.lazy = 1; this.reach = 0;
    /** Share of the last cascade's depth over which shadows fade out when fewer are in use. */
    this.tail = 0.35;
    this.anchor = [0, 0, 0]; this.anchored = false;
    /** Layers to clear to open sky. */
    this.clear = [];
    this.open = -1; this.spread = 0; this.tick = 0; this.all = true;
    this.fwd = [0, 0, 0];
  }

  aim(d) { basis(d, this.X, this.Y, this.Z); }

  reset() {
    for (const q of this.q) { q.live = false; q.rx = q.ry = 0; }
    this.open = -1; this.anchored = false; this.all = true;
  }

  /** Box of cascade i's slice of the view along X, Y, Z. */
  box(i, f, X, Y, Z) {
    const s = this.csm.slots[i], n = i === 0 ? 0 : s.near;
    this.span(0, X, f, n, s.far); this.span(2, Y, f, n, s.far); this.span(4, Z, f, n, s.far);
    return this.B;
  }
  span(k, A, f, n, fr) {
    const e = f.proj, v = f.view, eye = f.eye, B = this.B;
    const o = dot(A, eye[0], eye[1], eye[2]), w = -dot(A, v[2], v[6], v[10]);
    const ex = Math.abs(dot(A, v[0], v[4], v[8]) / e[0]) + Math.abs(dot(A, v[1], v[5], v[9]) / e[5]);
    B[k] = o + Math.min((w - ex) * n, (w - ex) * fr); B[k + 1] = o + Math.max((w + ex) * n, (w + ex) * fr);
  }

  /** Whether cascade i, as drawn, still serves the view. */
  holds(i, f) {
    const q = this.q[i], s = this.csm.slots[i], eye = f.eye;
    if (this.fit) {
      const B = this.box(i, f, q.X, q.Y, q.Z), b = (2 * this.fit.border) / this.csm.size, mx = q.rx * b, my = q.ry * b;
      return B[0] >= q.x - q.rx + mx && B[1] <= q.x + q.rx - mx && B[2] >= q.y - q.ry + my && B[3] <= q.y + q.ry - my && B[4] >= q.z0 && B[5] <= q.z1;
    }
    const w = this.fwd, moved = Math.hypot(q.pos[0] - eye[0], q.pos[1] - eye[1], q.pos[2] - eye[2]) + Math.sqrt(Math.max(0, 1 - dot(q.fwd, w[0], w[1], w[2]))) * 1.4 * s.far;
    return moved <= s.r * CSM.slack[i] * 0.8 && q.k2 === this.spread;
  }

  /** Whether the light has turned far enough since cascade i was drawn to show. */
  turned(i) {
    const q = this.q[i], c = dot(q.Z, this.Z[0], this.Z[1], this.Z[2]);
    const a = Math.sqrt(Math.max(0, 2 - 2 * c));
    return a * THROW * (this.csm.size / 2) > DRIFT || this.reachOf(i) !== q.reach;
  }
  reachOf(i) { return Math.max(this.L.reach[i], this.reach); }

  update(f) {
    const csm = this.csm, list = csm.list, e = f.proj, v = f.view, eye = f.eye, n = this.count;
    list.length = 0; this.tick++;
    this.fwd[0] = -v[2]; this.fwd[1] = -v[6]; this.fwd[2] = -v[10];
    if (!this.fit) {
      const view = 1 / (e[0] * e[0]) + 1 / (e[5] * e[5]);
      if (view > this.spread + 1e-6 || view < this.spread * 0.6) this.spread = 1.1 ** Math.ceil(Math.log(view * 1.0005) / Math.log(1.1));
    }
    let all = this.all || csm.dirty;
    for (let i = 0; i < n && !all; i++) if (this.q[i].live && dot(this.q[i].Z, this.Z[0], this.Z[1], this.Z[2]) < JUMP) all = true;
    // Texels snap around a point near the eye, so that turning the light barely shifts them there.
    const A = this.anchor;
    if (!this.anchored || Math.hypot(A[0] - eye[0], A[1] - eye[1], A[2] - eye[2]) > 64) { copy(A, eye); this.anchored = true; }
    if (this.open !== n) {
      for (const j of [this.open - 1, n - 1]) if (j >= 0 && j < NC) this.q[j].live = false;
      this.tailRows(n); this.open = n;
    }

    let turns = 0;
    for (let i = 0; i < n; i++) {
      const q = this.q[i], every = i === 0 ? 1 : Math.round(this.L.every[i] * this.lazy);
      const turn = (this.tick + every - (csm.phase[i] % every)) % every === 0;
      let due = all || !q.live || every <= 1 || !this.holds(i, f);
      const late = !due && this.turned(i);
      if (!due && turn) { due = true; if (late) turns++; }
      // A clock running fast outpaces the usual cycle.
      else if (late && turns < PER_FRAME && this.fast(i)) { due = true; turns++; }
      if (!due) continue;
      if (all || !q.live || this.turned(i)) { copy(q.X, this.X); copy(q.Y, this.Y); copy(q.Z, this.Z); q.reach = this.reachOf(i); }
      q.live = true;
      this.place(i, f);
      list.push(csm.slots[i].out);
    }
    this.all = false; csm.dirty = false; csm.drawn += list.length;
    return list;
  }

  fast(i) {
    const q = this.q[i], c = dot(q.Z, this.Z[0], this.Z[1], this.Z[2]);
    return Math.sqrt(Math.max(0, 2 - 2 * c)) * THROW * (this.csm.size / 2) > DRIFT * 6;
  }

  /** Cascades past the n in use read as open sky, so that the last one in use fades out. */
  tailRows(n) {
    const { rows, at, slots } = this.csm;
    for (let i = n; i < NC; i++) {
      const q = this.q[i], k = at + i * 16, s = slots[i];
      q.live = false;
      const texel = Math.max(slots[Math.max(0, n - 1)].out.texel, 0.01);
      if (i === n) {
        // Every point lands mid-map, in front of the cleared depth.
        rows.set([1e-7, 0, 0, 0.5, 0, 0, 1e-7, 0.5, 0, -1e-6, 0, 10, s.far, s.fade, texel, 1000], k);
        this.clear.push(i);
      } else rows.set([0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 0, -1e9, -2e9, texel, 1], k);
    }
  }

  place(i, f) {
    const { csm, fit } = this, q = this.q[i], s = csm.slots[i], size = csm.size, { X, Y, Z } = q, eye = f.eye, A = this.anchor;
    const ax = dot(X, A[0], A[1], A[2]), ay = dot(Y, A[0], A[1], A[2]);
    let top, range;
    if (fit) {
      const B = this.box(i, f, X, Y, Z), grow = (1 + fit.slack[i]) / (1 - (4 * (fit.border + 2)) / size), lg = Math.log(fit.step);
      let hx = ((B[1] - B[0]) / 2) * grow, hy = ((B[3] - B[2]) / 2) * grow;
      hx = Math.max(hx, hy / fit.stretch); hy = Math.max(hy, hx / fit.stretch);
      if (hx > q.rx || hx < q.rx / (fit.step * fit.step)) q.rx = fit.step ** Math.ceil(Math.log(hx) / lg);
      if (hy > q.ry || hy < q.ry / (fit.step * fit.step)) q.ry = fit.step ** Math.ceil(Math.log(hy) / lg);
      const dx = (2 * q.rx) / size, dy = (2 * q.ry) / size;
      q.x = ax + Math.round(((B[0] + B[1]) / 2 - ax) / dx) * dx; q.y = ay + Math.round(((B[2] + B[3]) / 2 - ay) / dy) * dy;
      const R = (s.r = Math.max(q.rx, q.ry)), spare = R * 0.25 + 2;
      top = Math.ceil((B[5] + spare + q.reach) / 8) * 8; range = Math.ceil((top - B[4] + spare) / 8) * 8;
      q.z0 = top - range + 0.5; q.z1 = top - q.reach * 0.5;
    } else {
      const k2 = this.spread, w = this.fwd, { near, far } = s, mid = Math.min(far, 0.5 * (far + near) * (1 + k2));
      const r = (s.r = Math.ceil(Math.sqrt(Math.max((far - mid) ** 2 + far * far * k2, (mid - near) ** 2 + near * near * k2)) * (1 + CSM.slack[i] + csm.pad) * 4) / 4);
      const d = (2 * r) / size, cx = eye[0] + w[0] * mid, cy = eye[1] + w[1] * mid, cz = eye[2] + w[2] * mid;
      q.rx = q.ry = r; q.k2 = k2; copy(q.pos, eye); copy(q.fwd, w);
      q.x = ax + Math.round((dot(X, cx, cy, cz) - ax) / d) * d; q.y = ay + Math.round((dot(Y, cx, cy, cz) - ay) / d) * d;
      top = Math.ceil((dot(Z, cx, cy, cz) + r + q.reach) / 8) * 8; range = 2 * r + q.reach + 8;
    }
    const m = s.out.viewProj, texel = (2 * Math.max(q.rx, q.ry)) / size;
    for (let a = 0; a < 3; a++) { m[a * 4] = X[a] / q.rx; m[a * 4 + 1] = Y[a] / q.ry; m[a * 4 + 2] = -Z[a] / range; m[a * 4 + 3] = 0; }
    m[12] = -q.x / q.rx; m[13] = -q.y / q.ry; m[14] = top / range; m[15] = 1;
    s.out.texel = texel;
    const o = csm.rows, k = csm.at + i * 16, sx = 0.5 / q.rx, sy = 0.5 / q.ry;
    for (let a = 0; a < 3; a++) { o[k + a] = X[a] * sx; o[k + 4 + a] = -Y[a] * sy; o[k + 8 + a] = -Z[a]; }
    o[k + 3] = 0.5 - q.x * sx; o[k + 7] = 0.5 + q.y * sy; o[k + 11] = top;
    const last = i === this.count - 1 && i < NC - 1;
    o[k + 12] = s.far; o[k + 13] = last ? s.far - (s.far - s.near) * this.tail : s.fade; o[k + 14] = texel; o[k + 15] = range;
    if (last) o[k + 16 + 14] = texel;
  }
}
