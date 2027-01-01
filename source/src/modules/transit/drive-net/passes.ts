
interface Poly { xs: Float64Array; zs: Float64Array; ss: Float64Array }
export interface Pass { s: number; d: number; side: number }

const RUN = 16;
const FAR = 400;
const PAD = 1e-6;

const boxes = new WeakMap<Poly, Float64Array>();

function boxesOf(L: Poly) {
  let B = boxes.get(L);
  if (B) return B;
  const { xs, zs } = L, n = xs.length - 1, runs = Math.ceil(Math.max(0, n) / RUN);
  B = new Float64Array(runs * 4);
  for (let r = 0; r < runs; r++) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = r * RUN, e = Math.min(n, i + RUN); i <= e; i++) {
      const x = xs[i], z = zs[i];
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    B[r * 4] = x0; B[r * 4 + 1] = z0; B[r * 4 + 2] = x1; B[r * 4 + 3] = z1;
  }
  boxes.set(L, B);
  return B;
}

let gap = new Float64Array(256), ds = new Float64Array(4096), ts = new Float64Array(4096);

export function passesNear(L: Poly, x: number, z: number, slack: number): Pass[] {
  const { xs, zs, ss } = L, n = ss.length - 1, out: Pass[] = [];
  if (n < 1) return out;
  const B = boxesOf(L), runs = B.length >> 2;
  if (gap.length < runs) gap = new Float64Array(runs * 2);
  if (ds.length < n) { ds = new Float64Array(n * 2); ts = new Float64Array(n * 2); }
  let first = 0, least = Infinity;
  for (let r = 0, o = 0; r < runs; r++, o += 4) {
    const gx = x < B[o] ? B[o] - x : x > B[o + 2] ? x - B[o + 2] : 0, gz = z < B[o + 1] ? B[o + 1] - z : z > B[o + 3] ? z - B[o + 3] : 0;
    const g = (gap[r] = Math.sqrt(gx * gx + gz * gz));
    if (g < least) { least = g; first = r; }
  }
  if (least >= FAR + PAD) return out;

  let best = Infinity;
  const measure = (r: number) => {
    gap[r] = -1;
    const lim = Math.min(FAR, best + slack) + PAD, l2 = lim * lim;
    for (let i = r * RUN, e = Math.min(n, i + RUN); i < e; i++) {
      const len = ss[i + 1] - ss[i] || 1e-6, dx = (xs[i + 1] - xs[i]) / len, dz = (zs[i + 1] - zs[i]) / len;
      const rx = x - xs[i], rz = z - zs[i], t = Math.min(Math.max(rx * dx + rz * dz, 0), len);
      const ex = rx - dx * t, ez = rz - dz * t;
      if (ex * ex + ez * ez > l2) { ds[i] = Infinity; continue; }
      const d = Math.hypot(ex, ez);
      ds[i] = d; ts[i] = t;
      if (d < best) best = d;
    }
  };
  measure(first);
  for (let r = 0; r < runs; r++) {
    const g = gap[r];
    if (g >= 0 && g < FAR + PAD && g <= best + slack + PAD) measure(r);
  }

  let last = -Infinity;
  for (let r = 0; r < runs; r++) {
    if (gap[r] >= 0) continue;
    for (let i = r * RUN, e = Math.min(n, i + RUN); i < e; i++) {
      const d = ds[i];
      if (!(d < FAR) || d > best + slack) continue;
      const len = ss[i + 1] - ss[i] || 1e-6, dx = (xs[i + 1] - xs[i]) / len, dz = (zs[i + 1] - zs[i]) / len;
      const s = ss[i] + ts[i], side = (x - xs[i]) * -dz + (z - zs[i]) * dx;
      if (out.length && s - last < 80) { if (d < out[out.length - 1].d) out[out.length - 1] = { s, d, side }; }
      else out.push({ s, d, side });
      last = s;
    }
  }
  return out;
}
