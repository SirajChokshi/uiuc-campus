

const NX = 24, NY = 20, NZ = 64;
const ROWS = [0.12, 0.36, 0.56, 0.74, 0.9];
const ROOF = [0.6, 0.3], FLOOR = 0.8;
const RING = 2 * (1 + ROWS.length + ROOF.length), SEG = 10;
const WHEEL_TRIS = SEG * 4 - 4;

interface Hull { pos: number[]; idx: number[] }
interface Hub { x: number; y: number; z: number }

const cell = (v: number, d: number, n: number) => { const c = Math.floor(v / d); return c < 0 ? 0 : c >= n ? n - 1 : c; };

export function hullOf(pos: Float32Array, idx: Uint32Array, wheel: Uint8Array, hubs: readonly Hub[], radius: number, budget: number): Hull | null {
  const slices = Math.max(8, Math.floor((budget - hubs.length * WHEEL_TRIS) / (RING * 2)));
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let t = 0; t < idx.length; t++) {
    const i = idx[t];
    if (wheel[i]) continue;
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  if (!(x1 - x0 > 0.1 && y1 - y0 > 0.1 && z1 - z0 > 0.1)) return null;
  const dx = (x1 - x0) / NX, dy = (y1 - y0) / NY, dz = (z1 - z0) / NZ;
  const under = new Float32Array(NX * NZ).fill(Infinity), over = new Float32Array(NX * NZ).fill(-Infinity);
  const left = new Float32Array(NY * NZ).fill(Infinity), right = new Float32Array(NY * NZ).fill(-Infinity);
  const put = (x: number, y: number, z: number) => {
    const k = cell(z - z0, dz, NZ), a = k * NX + cell(x - x0, dx, NX), b = k * NY + cell(y - y0, dy, NY);
    if (y < under[a]) under[a] = y;
    if (y > over[a]) over[a] = y;
    if (x < left[b]) left[b] = x;
    if (x > right[b]) right[b] = x;
  };
  const span = (x: number, y: number, z: number) => Math.max(Math.abs(x) / dx, Math.abs(y) / dy, Math.abs(z) / dz);
  for (let t = 0; t + 2 < idx.length; t += 3) {
    if (wheel[idx[t]]) continue;
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, x = pos[a], y = pos[a + 1], z = pos[a + 2];
    const ux = pos[b] - x, uy = pos[b + 1] - y, uz = pos[b + 2] - z, vx = pos[c] - x, vy = pos[c + 1] - y, vz = pos[c + 2] - z;
    put(x, y, z);
    const wide = Math.max(span(ux, uy, uz), span(vx, vy, vz), span(ux - vx, uy - vy, uz - vz));
    if (wide < 0.6) continue;
    const n = Math.min(48, Math.ceil(wide * 1.25)), f = 1 / n;
    for (let i = 0; i <= n; i++) for (let j = i ? 0 : 1; j <= n - i; j++) put(x + (ux * i + vx * j) * f, y + (uy * i + vy * j) * f, z + (uz * i + vz * j) * f);
  }

  const centre = (x0 + x1) / 2, rings: Float32Array[] = [];
  const lo = new Float32Array(NX), hi = new Float32Array(NX), lf = new Float32Array(NY), rt = new Float32Array(NY);
  let first = -1, last = -1;
  for (let k = 0; k < NZ; k++) {
    const K0 = Math.max(0, k - 1), K1 = Math.min(NZ - 1, k + 1);
    const low = (g: Float32Array, n: number, i: number) => Math.min(g[K0 * n + i], g[k * n + i], g[K1 * n + i]);
    const high = (g: Float32Array, n: number, i: number) => Math.max(g[K0 * n + i], g[k * n + i], g[K1 * n + i]);
    let top = -Infinity, bot = Infinity, L = Infinity, R = -Infinity, shoulder = 0;
    for (let i = 0; i < NX; i++) {
      lo[i] = low(under, NX, i); hi[i] = high(over, NX, i);
      if (hi[i] > top) top = hi[i];
      if (lo[i] < bot) bot = lo[i];
    }
    for (let j = 0; j < NY; j++) {
      lf[j] = low(left, NY, j); rt[j] = high(right, NY, j);
      if (rt[j] - lf[j] > rt[shoulder] - lf[shoulder]) shoulder = j;
      if (lf[j] < L) L = lf[j];
      if (rt[j] > R) R = rt[j];
    }
    if (!(R - L > dx && top - bot > dy)) continue;
    if (first < 0) first = k;
    last = k;
    const mid = Math.min(R - dx / 2, Math.max(L + dx / 2, centre)), ring = new Float32Array(RING * 2);
    let fat = 0;
    ROWS.forEach((r, i) => { if (cell(bot + (top - bot) * r - y0, dy, NY) <= shoulder) fat = i; });
    for (const s of [1, -1]) {
      let q = 0;
      const add = (w: number, y: number) => { const o = (s > 0 ? q : RING - 1 - q) * 2; ring[o] = mid + s * w; ring[o + 1] = y; q++; };
      const far = s > 0 ? R - mid : mid - L, col = (w: number) => cell(mid + s * w - x0, dx, NX);
      const width = (y: number) => {
        const j = cell(y - y0, dy, NY);
        for (let d = 0; d < 3; d++) for (const jj of [j - d, j + d]) {
          if (jj < 0 || jj >= NY || !(rt[jj] >= lf[jj])) continue;
          const e = s > 0 ? Math.max(rt[jj], rt[Math.min(NY - 1, jj + 1)]) - mid : mid - Math.min(lf[jj], lf[Math.min(NY - 1, jj + 1)]);
          return Math.max(dx / 2, Math.min(far, e));
        }
        return dx / 2;
      };
      const yAt = (r: number) => bot + (top - bot) * r, w = ROWS.map((r) => width(yAt(r)));
      w[fat] = Math.max(w[fat], s > 0 ? rt[shoulder] - mid : mid - lf[shoulder]);
      const edge = Math.min(w[0], far * FLOOR), below = lo[col(edge * 0.9)];
      add(edge, below < Infinity ? Math.min(below, yAt(ROWS[0])) : bot);
      ROWS.forEach((r, i) => add(w[i], yAt(r)));
      let out = w[w.length - 1];
      for (const r of ROOF) {
        out = Math.min(out, far * r + dx / 2);
        const i = col(out);
        add(out, Math.max(yAt(ROWS[ROWS.length - 1]), Math.max(hi[i], hi[Math.min(NX - 1, Math.max(0, i - s))])));
      }
    }
    rings[k] = ring;
  }
  if (last <= first) return null;
  return finish(rings, first, last, z0, z1, dz, slices, pos, wheel, hubs, radius);
}
function finish(rings: Float32Array[], first: number, last: number, z0: number, z1: number, dz: number, slices: number, src: Float32Array, wheel: Uint8Array, hubs: readonly Hub[], radius: number): Hull {
  const worst = (a: number, b: number): [number, number] => {
    let at = -1, most = 0;
    const A = rings[a], B = rings[b];
    for (let i = a + 1; i < b; i++) {
      const C = rings[i];
      if (!C) continue;
      const t = (i - a) / (b - a);
      let e = 0;
      for (let q = 0; q < C.length; q++) { const d = Math.abs(C[q] - A[q] - (B[q] - A[q]) * t); if (d > e) e = d; }
      if (e > most) { most = e; at = i; }
    }
    return [at, most];
  };
  const gaps = [{ a: first, b: last, w: worst(first, last) }];
  while (gaps.length + 1 < slices) {
    let g = 0;
    for (let i = 1; i < gaps.length; i++) if (gaps[i].w[1] > gaps[g].w[1]) g = i;
    const { a, b, w: [m] } = gaps[g];
    if (m < 0) break;
    gaps.splice(g, 1, { a, b: m, w: worst(a, m) }, { a: m, b, w: worst(m, b) });
  }
  const cuts = [first, ...gaps.map((g) => g.b)];
  const pos: number[] = [], idx: number[] = [];
  cuts.forEach((k, s) => {
    const z = s === 0 ? z0 : s === cuts.length - 1 ? z1 : z0 + (k + 0.5) * dz;
    for (let i = 0; i < RING; i++) pos.push(rings[k][i * 2], rings[k][i * 2 + 1], z);
    if (s) tube(idx, (s - 1) * RING, s * RING, RING);
  });
  capAcross(idx, 0, false); capAcross(idx, (cuts.length - 1) * RING, true);
  if (radius > 0.05) for (const h of hubs) drum(pos, idx, src, wheel, h, radius);
  return { pos, idx };
}

function tube(idx: number[], a: number, b: number, n: number) {
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(a + i, a + j, b + j, a + i, b + j, b + i); }
}

function capAcross(idx: number[], o: number, front: boolean) {
  for (let i = 0; i < RING / 2 - 1; i++) {
    const r0 = o + i, r1 = r0 + 1, l0 = o + RING - 1 - i, l1 = l0 - 1;
    if (front) idx.push(r0, r1, l1, r0, l1, l0); else idx.push(r0, l1, r1, r0, l0, l1);
  }
}

function drum(pos: number[], idx: number[], src: Float32Array, wheel: Uint8Array, h: Hub, r: number) {
  let a = Infinity, b = -Infinity;
  for (let i = 0; i < wheel.length; i++) {
    if (!wheel[i] || Math.abs(src[i * 3 + 2] - h.z) > r * 1.1 || (src[i * 3] < 0) !== (h.x < 0)) continue;
    const x = src[i * 3];
    if (x < a) a = x; if (x > b) b = x;
  }
  if (a > b) { a = h.x - r * 0.35; b = h.x + r * 0.35; }
  const o = pos.length / 3;
  for (const x of [a, b]) for (let i = 0; i < SEG; i++) {
    const t = ((i + 0.5) / SEG) * Math.PI * 2;
    pos.push(x, h.y + Math.cos(t) * r, h.z + Math.sin(t) * r);
  }
  tube(idx, o, o + SEG, SEG);
  for (let i = 2; i < SEG; i++) idx.push(o, o + i, o + i - 1, o + SEG, o + SEG + i - 1, o + SEG + i);
}
