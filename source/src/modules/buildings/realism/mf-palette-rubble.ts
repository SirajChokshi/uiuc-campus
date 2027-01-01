

type P = [number, number];

export interface Stone {
    tone: [number, number, number];
    du: number; dv: number;
    lift: number; lx: number; ly: number;
  cx: number; cy: number;
    rim: Float64Array;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function cut(q: P[], nx: number, ny: number, d: number): P[] {
  const out: P[] = [];
  for (let i = 0; i < q.length; i++) {
    const A = q[i], B = q[(i + 1) % q.length], a = nx * A[0] + ny * A[1] - d, b = nx * B[0] + ny * B[1] - d;
    if (a <= 0) out.push(A);
    if ((a < 0 && b > 0) || (a > 0 && b < 0)) { const t = a / (a - b); out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); }
  }
  return out;
}

const TONES: [number, number, number][] = [[1.07, 1.08, 1.1], [1.02, 1.02, 1.02], [1.0, 0.98, 0.94], [0.95, 0.93, 0.9], [1.04, 1.03, 1.0], [0.97, 0.97, 0.98]];

export function rubbleField(T: number) {
  const R = rng(907), NX = 12, NY = 14, wrap = (i: number, n: number) => ((i % n) + n) % n;
  const shift = Array.from({ length: NY }, () => [(R() - 0.5) * 0.35, (R() - 0.5) * 0.3]);
  const net: P[] = Array.from({ length: NX * NY }, (_, k) => { const [sx, sy] = shift[Math.floor(k / NX)]; return [(sx + (R() - 0.5) * 0.5) * (T / NX), (sy + (R() - 0.5) * 0.45) * (T / NY)]; });
  const id = (i: number, j: number) => wrap(j, NY) * NX + wrap(i, NX);
  const pt = (i: number, j: number): P => { const [x, y] = net[id(i, j)]; return [(i * T) / NX + x, (j * T) / NY + y]; };
  const used = new Uint8Array(NX * NY);
  const free = (i: number, j: number, w: number, h: number) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (used[id(i + x, j + y)]) return false; return true; };
  const order = Array.from({ length: NX * NY }, (_, k) => [k, R()]).sort((p, q) => p[1] - q[1]);
  const SIZES = [[2, 2], [2, 1], [1, 1], [2, 2], [1, 2], [2, 1], [1, 1], [3, 2], [2, 1], [1, 1]];
  const boxes: [number, number, number, number][] = [];
  for (const [k] of order) {
    if (used[k]) continue;
    const i = k % NX, j = Math.floor(k / NX);
    let [w, h] = SIZES[Math.floor(R() * SIZES.length)];
    while (!free(i, j, w, h)) { if (w >= h) w--; else h--; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) used[id(i + x, j + y)] = 1;
    boxes.push([i, j, w, h]);
  }
  const along = (i0: number, j0: number, i1: number, j1: number) => {
    const n = Math.max(i1 - i0, j1 - j0), A = net[id(i0, j0)], B = net[id(i1, j1)];
    for (let k = 1; k < n; k++) { const t = k / n; net[id(i0 + ((i1 - i0) * k) / n, j0 + ((j1 - j0) * k) / n)] = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]; }
  };
  for (let pass = 0; pass < 3; pass++) for (const [i, j, w, h] of boxes) { along(i, j, i + w, j); along(i, j + h, i + w, j + h); along(i, j, i, j + h); along(i + w, j, i + w, j + h); }
  const polys: P[][] = boxes.flatMap(([i, j, w, h]) => {
    const q: P[] = [];
    for (let x = 0; x < w; x++) q.push(pt(i + x, j));
    for (let y = 0; y < h; y++) q.push(pt(i + w, j + y));
    for (let x = w; x > 0; x--) q.push(pt(i + x, j + h));
    for (let y = h; y > 0; y--) q.push(pt(i, j + y));
    if (w * h < 2 || R() > 0.35) return [q];
    const A = pt(i, j), C = pt(i + w, j + h), ang = (w >= h ? 0 : Math.PI / 2) + (R() < 0.5 ? -1 : 1) * (0.25 + R() * 0.35);
    const nx = Math.cos(ang), ny = Math.sin(ang), d = (nx * (A[0] + C[0]) + ny * (A[1] + C[1])) / 2 + (R() - 0.5) * 0.12;
    return [cut(q, nx, ny, d), cut(q, -nx, -ny, -d)];
  });

  const G = 32, cell = T / G, cells: number[][] = Array.from({ length: G * G }, () => []);
  const stones: Stone[] = polys.map((q, i) => {
    let cx = 0, cy = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of q) { cx += x / q.length; cy += y / q.length; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    for (let y = Math.floor(y0 / cell); y <= Math.floor(y1 / cell); y++) for (let x = Math.floor(x0 / cell); x <= Math.floor(x1 / cell); x++) cells[wrap(y, G) * G + wrap(x, G)].push(i);
    const t = TONES[Math.floor(R() * TONES.length)], g = 0.98 + R() * 0.04;
    return { tone: [t[0] * g, t[1] * g, t[2] * g], du: R(), dv: R(), lift: 0.7 + R() * 0.3, lx: (R() - 0.5) * 0.012, ly: (R() - 0.5) * 0.012, cx, cy, rim: Float64Array.from(q.flat()) };
  });

  const hit = { stone: stones[0], edge: 0, x: 0, y: 0 };
  let last = 0;
  const find = (i: number, X: number, Y: number) => {
    const s = stones[i], px = X - T * Math.round((X - s.cx) / T), py = Y - T * Math.round((Y - s.cy) / T), E = s.rim, n = E.length;
    let inside = false, near = Infinity;
    for (let k = 0, m = n - 2; k < n; m = k, k += 2) {
      const ax = E[m], ay = E[m + 1], bx = E[k], by = E[k + 1];
      if (ay > py !== by > py && px < ax + ((py - ay) * (bx - ax)) / (by - ay)) inside = !inside;
    }
    if (!inside) return false;
    for (let k = 0, m = n - 2; k < n; m = k, k += 2) {
      const ex = E[k] - E[m], ey = E[k + 1] - E[m + 1], wx = px - E[m], wy = py - E[m + 1];
      const t = Math.min(1, Math.max(0, (wx * ex + wy * ey) / (ex * ex + ey * ey))), dx = wx - ex * t, dy = wy - ey * t;
      near = Math.min(near, dx * dx + dy * dy);
    }
    hit.stone = s; hit.edge = Math.sqrt(near); hit.x = px - s.cx; hit.y = py - s.cy; last = i;
    return true;
  };
  const tau = (2 * Math.PI) / T;
  return (x: number, y: number) => {
    const X = x + 0.003 * Math.sin(tau * (13 * y - 5 * x)), Y = y + 0.003 * Math.sin(tau * (11 * x + 6 * y) + 0.5);
    if (find(last, X, Y)) return hit;
    for (const i of cells[wrap(Math.floor(Y / cell), G) * G + wrap(Math.floor(X / cell), G)]) if (i !== last && find(i, X, Y)) return hit;
    hit.edge = 0;
    return hit;
  };
}
