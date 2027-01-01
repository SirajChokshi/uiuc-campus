export class Vertices {
  pos: number[]; nrm: number[]; uv: number[]; bind: number[]; look: number[] | null; more: number[];
  constructor(pos: Float32Array, nrm: Float32Array, uv: Float32Array, bind: Float32Array, look: Float32Array | null, more = new Float32Array(bind.length)) {
    this.more = Array.from(more);
    this.pos = Array.from(pos); this.nrm = Array.from(nrm); this.uv = Array.from(uv); this.bind = Array.from(bind); this.look = look && Array.from(look);
  }
  copy(v: number) {
    const j = this.pos.length / 3;
    for (let k = 0; k < 3; k++) { this.pos.push(this.pos[v * 3 + k]); this.nrm.push(this.nrm[v * 3 + k]); }
    this.uv.push(this.uv[v * 2], this.uv[v * 2 + 1]);
    for (let k = 0; k < 4; k++) { this.bind.push(this.bind[v * 4 + k]); this.more.push(this.more[v * 4 + k]); }
    if (this.look) this.look.push(this.look[v * 2], this.look[v * 2 + 1]);
    return j;
  }
}

const REACH = 0.04;
const STILL = 0.001, SAME = 0.9;

export function settle(V: Vertices, src: Uint32Array, cut: Uint32Array, lean: number): Uint32Array {
  const P = V.pos, N = V.nrm;
  const key = (v: number) => `${P[v * 3]},${P[v * 3 + 1]},${P[v * 3 + 2]}`;
  const ids = new Map<string, number>(), at: number[] = [], place = (v: number) => {
    const k = key(v);
    let i = ids.get(k);
    if (i === undefined) { ids.set(k, (i = at.length)); at.push(v); }
    return i;
  };
  const T = Uint32Array.from(cut, place), n = at.length;
  const X = new Float64Array(n * 3), O = new Float64Array(n * 3), F = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) X[i * 3 + k] = P[at[i] * 3 + k];
  const seen = new Set<number>();
  for (const v of src) {
    if (seen.has(v)) continue;
    seen.add(v);
    const i = ids.get(key(v));
    if (i !== undefined) for (let k = 0; k < 3; k++) O[i * 3 + k] += N[v * 3 + k];
  }
  const faces = new Float64Array(T.length);
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
    const ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2];
    let fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const agree = fx * (O[a] + O[b] + O[c]) + fy * (O[a + 1] + O[b + 1] + O[c + 1]) + fz * (O[a + 2] + O[b + 2] + O[c + 2]);
    if (agree < 0) { fx = -fx; fy = -fy; fz = -fz; }
    faces[t] = fx; faces[t + 1] = fy; faces[t + 2] = fz;
    for (const q of [a, b, c]) { F[q] += fx; F[q + 1] += fy; F[q + 2] += fz; }
  }
  const unit = (A: Float64Array, i: number) => { const l = Math.hypot(A[i], A[i + 1], A[i + 2]) || 1; A[i] /= l; A[i + 1] /= l; A[i + 2] /= l; };
  const D = new Float64Array(n * 3);
  for (let i = 0; i < n * 3; i += 3) {
    unit(O, i); unit(F, i);
    for (let k = 0; k < 3; k++) D[i + k] = O[i + k] * 0.3 + F[i + k];
    unit(D, i);
  }

  const move = new Float64Array(n);
  if (lean) {
    const pts: number[] = [], done = new Set<string>();
    for (const v of seen) { const k = key(v); if (!done.has(k)) { done.add(k); pts.push(v); } }
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t], b = T[t + 1], c = T[t + 2];
      const l = Math.hypot(faces[t], faces[t + 1], faces[t + 2]);
      if (l < 1e-12) continue;
      const fx = faces[t] / l, fy = faces[t + 1] / l, fz = faces[t + 2] / l;
      const ax = X[a * 3], ay = X[a * 3 + 1], az = X[a * 3 + 2];
      const ux = X[b * 3] - ax, uy = X[b * 3 + 1] - ay, uz = X[b * 3 + 2] - az, vx = X[c * 3] - ax, vy = X[c * 3 + 1] - ay, vz = X[c * 3 + 2] - az;
      const uu = ux * ux + uy * uy + uz * uz, vv = vx * vx + vy * vy + vz * vz, uv = ux * vx + uy * vy + uz * vz, det = uu * vv - uv * uv;
      if (det <= 1e-16) continue;
      let most = 0;
      for (const v of pts) {
        const px = P[v * 3] - ax, py = P[v * 3 + 1] - ay, pz = P[v * 3 + 2] - az;
        const h = (px * fx + py * fy + pz * fz) * Math.sign(lean);
        if (h <= most || h > REACH) continue;
        if (N[v * 3] * fx + N[v * 3 + 1] * fy + N[v * 3 + 2] * fz < 0.3) continue;
        const pu = px * ux + py * uy + pz * uz, pv = px * vx + py * vy + pz * vz;
        const s = (vv * pu - uv * pv) / det, r = (uu * pv - uv * pu) / det;
        if (s < 0 || r < 0 || s + r > 1) continue;
        most = h;
      }
      for (const q of [a, b, c]) move[q] = Math.max(move[q], most);
    }
  }

  const made = new Map<number, number>(), out = new Uint32Array(cut.length);
  for (let t = 0; t < cut.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const v = cut[t + e], i = T[t + e];
      let j = made.get(v);
      if (j === undefined) {
        const m = move[i] * lean, d = Math.abs(m) < STILL ? 0 : m, turn = N[v * 3] * D[i * 3] + N[v * 3 + 1] * D[i * 3 + 1] + N[v * 3 + 2] * D[i * 3 + 2];
        if (!d && turn > SAME) j = v;
        else {
          j = V.copy(v);
          for (let k = 0; k < 3; k++) {
            P[j * 3 + k] = X[i * 3 + k] + D[i * 3 + k] * d;
            N[j * 3 + k] = D[i * 3 + k];
          }
        }
        made.set(v, j);
      }
      out[t + e] = j;
    }
  }
  return out;
}
