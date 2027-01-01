export interface Face { d: number; nx: number; nz: number }

export interface Probe {
  height(x: number, z: number, top: number, depth: number): number;
  grindable(): boolean;
  face?(x: number, y: number, z: number, dx: number, dz: number, max: number): Face | null;
}

export interface Edge {
  x: number; y: number; z: number;
  dx: number; dz: number;
  nx: number; nz: number;
  rise: number;
  thin: boolean;
  curb: boolean;
  inset: number;
}

const STEP = 0.15, MIN_RISE = 0.085, SPAN = 3;
const INSET = 0.1;

interface Cut { o: number; rise: number; y: number; sign: number }
const H = new Float64Array(64);

function cuts(p: Probe, x: number, z: number, ax: number, az: number, reach: number, top: number, depth: number, minRise: number): Cut[] {
  const n = Math.min(60, Math.round((reach * 2) / STEP)), out: Cut[] = [];
  const floor = top - depth;
  const at = (o: number) => { const h = p.height(x + ax * o, z + az * o, top, depth); return Number.isNaN(h) ? floor : h; };
  for (let i = 0; i <= n; i++) H[i] = at(-reach + i * STEP);
  for (let i = 0; i + SPAN <= n; i++) {
    const d = H[i + SPAN] - H[i];
    if (Math.abs(d) < minRise) continue;
    const sign = Math.sign(d);
    let k = i;
    while (k + SPAN < n && k < i + 3 && (H[k + SPAN + 1] - H[k + 1]) * sign > (H[k + SPAN] - H[k]) * sign + 0.005) k++;
    const lo = Math.min(H[k], H[k + SPAN]), hi = Math.max(H[k], H[k + SPAN]), mid = (lo + hi) / 2, rise = hi - lo;
    const before = k >= 2 ? H[k - 2] : at(-reach + (k - 2) * STEP), after = k + SPAN + 2 <= n ? H[k + SPAN + 2] : at(-reach + (k + SPAN + 2) * STEP);
    const beyond = sign > 0 ? after - hi : before - hi;
    i = k + 1;
    if (beyond > (rise < 0.28 ? Math.min(0.06, rise * 0.4) : rise * 0.4)) continue;
    let j = k;
    while (j < k + SPAN - 1 && (H[j + 1] - mid) * sign < 0) j++;
    let o = -reach + (j + Math.min(1, Math.max(0, (mid - H[j]) / ((H[j + 1] - H[j]) || 1)))) * STEP;
    if (Math.abs(H[j + 1] - H[j]) > 0.25) {
      let a = -reach + j * STEP, b = a + STEP;
      for (let q = 0; q < 4; q++) { const m = (a + b) / 2; if ((at(m) - mid) * sign >= 0) b = m; else a = m; }
      o = (a + b) / 2;
    }
    out.push({ o, rise, y: rise < 0.28 ? Math.max(hi, sign > 0 ? after : before) : hi, sign });
  }
  return out;
}

function crest(p: Probe, x: number, z: number, e: Edge) {
  const d = e.curb ? 0.3 : 0;
  return p.height(x + e.nx * d, z + e.nz * d, e.y + 0.4, 0.9);
}

const near = (p: Probe, x: number, y: number, z: number, nx: number, nz: number, reach: number, rise: number) => {
  let best: Cut | null = null;
  for (const q of cuts(p, x, z, nx, nz, reach, y + 0.4, Math.min(1.6, rise + 0.5) + 0.4, Math.max(MIN_RISE * 0.8, Math.min(0.2, rise * 0.55))))
    if (q.sign > 0 && Math.abs(q.y - y) < 0.3 && (!best || Math.abs(q.o) < Math.abs(best.o))) best = q;
  return best;
};

const LEDGE = 0.28, WIDE = 0.85, SLIM = 0.03, TOL = 0.14;
const SIDES = [1, -1], ARC = [0, 0.3, -0.3, 0.6, -0.6, 0.95, -0.95];

const over = (p: Probe, x: number, z: number, y: number, tol = TOL) => { const h = p.height(x, z, y + 0.45, 0.9); return Math.abs(h - y) <= tol ? h : NaN; };
const on = (p: Probe, x: number, z: number, y: number, tol = TOL) => !Number.isNaN(over(p, x, z, y, tol));

function extent(p: Probe, x: number, y: number, z: number, ax: number, az: number, max: number) {
  let a = 0, b = Math.min(0.12, max);
  while (on(p, x + ax * b, z + az * b, y)) {
    if (b >= max) return Infinity;
    a = b; b = Math.min(max, b + 0.25);
  }
  for (let q = 0; q < 5; q++) { const m = (a + b) / 2; if (on(p, x + ax * m, z + az * m, y)) a = m; else b = m; }
  return (a + b) / 2;
}

interface Span { x: number; z: number; w: number }
function span(p: Probe, x: number, y: number, z: number, ax: number, az: number, max: number): Span | null {
  if (max <= 0) return null;
  const f = extent(p, x, y, z, ax, az, max);
  if (f === Infinity || max - f <= 0) return null;
  const b = extent(p, x, y, z, -ax, -az, max - f);
  return b === Infinity ? null : { x: x + (ax * (f - b)) / 2, z: z + (az * (f - b)) / 2, w: f + b };
}

function seek(p: Probe, x: number, y: number, z: number, ax: number, az: number, r: number, tol: number, w: number): number[] | null {
  const h0 = over(p, x, z, y, tol);
  if (!Number.isNaN(h0)) return [x, z, h0];
  const gap = Math.max(0.03, Math.min(0.15, w * 0.75));
  for (let o = gap; o <= r + gap / 2; o += gap) for (const s of SIDES) {
    const qx = x + ax * o * s, qz = z + az * o * s, h = over(p, qx, qz, y, tol);
    if (!Number.isNaN(h)) return [qx, qz, h];
  }
  return null;
}

function broad(p: Probe, x: number, y: number, z: number) {
  const E = on(p, x + WIDE, z, y), W = !E && on(p, x - WIDE, z, y);
  return (E || W) && (on(p, x, z + WIDE, y) || on(p, x, z - WIDE, y));
}

function guessWay(p: Probe, x: number, y: number, z: number, fx: number, fz: number) {
  let w = 1.2, way: number[] | null = null;
  for (let k = 0; k < 4; k++) {
    const c = Math.cos((k * Math.PI) / 4), s = Math.sin((k * Math.PI) / 4), dx = fx * c - fz * s, dz = fx * s + fz * c;
    const m = span(p, x, y, z, -dz, dx, w);
    if (m) { w = m.w; way = [dx, dz]; }
  }
  return way;
}

function ridge(p: Probe, x: number, y: number, z: number, way: number[] | null, gx: number, gz: number): Edge | null {
  if (broad(p, x, y, z)) return null;
  const rough = !way, [ux0, uz0] = way ?? guessWay(p, x, y, z, gx, gz) ?? [0, 0];
  if (!ux0 && !uz0) return null;
  const sg = ux0 * gx + uz0 * gz < 0 ? -1 : 1;
  let fx = ux0 * sg, fz = uz0 * sg, m = span(p, x, y, z, -fz, fx, rough ? 1.3 : WIDE + 0.1);
  for (let pass = rough ? 0 : 1; pass < 2 && m; pass++) {
    const c: Span = m, ux = fx, uz = fz;
    const other = (d: number): Span | null => {
      const tol = TOL + Math.abs(d) * 0.2;
      if (pass) { const q = seek(p, c.x + ux * d, y, c.z + uz * d, -uz, ux, 0.04 + Math.abs(d) * 0.2, tol, c.w); return q && span(p, q[0], q[2], q[1], -uz, ux, WIDE + 0.1); }
      for (const a of ARC) {
        const k = Math.cos(a), s = Math.sin(a), qx = c.x + (ux * k - uz * s) * d, qz = c.z + (ux * s + uz * k) * d, h = over(p, qx, qz, y, tol);
        if (!Number.isNaN(h)) return span(p, qx, h, qz, -uz, ux, 1.3);
      }
      return null;
    };
    const a = other(-0.5) ?? other(-0.2) ?? c, b = other(0.7) ?? other(0.4) ?? other(-1.1) ?? c, L = Math.hypot(b.x - a.x, b.z - a.z);
    if (L < 0.35) return null;
    const dir = (b.x - a.x) * ux + (b.z - a.z) * uz < 0 ? -L : L;
    fx = (b.x - a.x) / dir; fz = (b.z - a.z) / dir;
    const q = seek(p, c.x, y, c.z, -fz, fx, 0.3, TOL, c.w);
    m = q && span(p, q[0], y, q[1], -fz, fx, WIDE);
  }
  if (!m || m.w < SLIM) return null;
  const { x: mx, z: mz, w } = m, nx = -fz, nz = fx, o = w / 2 + 0.25;
  const drop = (s: number) => { const h = p.height(mx + nx * o * s, mz + nz * o * s, y + 0.3, 3.3); return Number.isNaN(h) ? 3 : y - h; };
  const l = drop(-1), r = drop(1);
  if (Math.min(l, r) < LEDGE * 0.85) return null;
  const h = over(p, mx, mz, y, 0.3);
  return Number.isNaN(h) || !p.grindable() ? null : { x: mx, y: h, z: mz, dx: fx, dz: fz, nx, nz, rise: Math.max(l, r), thin: true, curb: false, inset: w / 2 };
}

export interface FindOptions { reach?: number; curbs?: boolean; up?: number;   along?: number;   thorough?: boolean;   from?: { x: number; z: number } }

export function findEdge(p: Probe, x: number, y: number, z: number, dx: number, dz: number, base: number, opts: FindOptions = {}): Edge | null {
  const reach = opts.reach ?? 1.05, up = opts.up ?? 0.7, least = opts.along ?? 0.4, top = y + up, depth = Math.min(4, top - (Math.min(base, y) - 1.4));
  const minRise = opts.curbs ? MIN_RISE : LEDGE;
  const found: { e: Edge | null; score: number } = { e: null, score: Infinity };
  const fits = (h: number) => h <= top - 0.03 && h >= y - 1.4;
  const take = (e: Edge | null, far: number) => {
    if (!e) return;
    if (e.dx * dx + e.dz * dz < 0) { e.dx = -e.dx; e.dz = -e.dz; }
    const along = e.dx * dx + e.dz * dz;
    if (along < least) return;
    const sc = far + (1 - along) * 2 + (e.curb ? 0.8 : 0);
    if (sc >= found.score) return;
    const run = { ...e };
    if (track(p, run, 0.6) && track(p, run, 0.6)) { found.score = sc; found.e = e; }
  };
  const tried: { x: number; z: number; hit: boolean; way: number[] | null }[] = [];
  const narrow = (qx: number, qy: number, qz: number, way: number[] | null) => {
    const like = (w: number[] | null) => (!w || !way ? w === way : Math.abs(w[0] * way[0] + w[1] * way[1]) > 0.95);
    const seen = tried.find((t) => Math.hypot(t.x - qx, t.z - qz) < (t.hit ? 0.9 : like(t.way) ? 0.5 : 0));
    if (seen) return seen.hit;
    const e = ridge(p, qx, qy, qz, way, dx, dz);
    tried.push({ x: qx, z: qz, hit: !!e, way });
    if (e) {
      const o = (e.x - x) * e.nx + (e.z - z) * e.nz;
      if (o < 0) { e.nx = -e.nx; e.nz = -e.nz; }
      if (Math.abs(o) - e.inset <= reach + 0.1) take(e, Math.abs(o));
    }
    return !!e;
  };

  let odd = false;
  if (p.face) {
    const here = p.height(x, z, top, depth);
    const ground = Number.isNaN(here) ? Math.max(top - depth, Math.min(base, y)) : here;
    const meet = (ox: number, ly: number, oz: number, ax: number, az: number, len: number) => {
      let f = p.face!(ox, ly, oz, ax, az, len);
      if (!f || f.d < 0.01) return false;
      let d = f.d, hx = ox + ax * d, hz = oz + az * d, h = p.height(hx - f.nx * 0.02, hz - f.nz * 0.02, top, depth);
      if (h >= ly && h + 0.3 < top && (!p.grindable() || h - ly < 0.15)) {
        const g = p.face!(hx, h + 0.05, hz, ax, az, len - d);
        if (g && g.d > 0.01) { f = g; d += g.d; ly = h + 0.05; hx = ox + ax * d; hz = oz + az * d; h = p.height(hx - f.nx * 0.02, hz - f.nz * 0.02, top, depth); }
      }
      if (!(h >= ly)) { odd = true; return false; }
      if (!fits(h) || !p.grindable()) return false;
      const below = p.height(hx + f.nx * 0.25, hz + f.nz * 0.25, h + 0.2, 3.2), rise = Number.isNaN(below) ? 3 : h - below;
      odd = true;
      if (rise < LEDGE) return false;
      const far = Math.abs((hx - x) * f.nx + (hz - z) * f.nz);
      if (far > reach) return false;
      const beside = (x - hx) * -f.nz + (z - hz) * f.nx;
      let ex = hx - f.nz * beside, ez = hz + f.nx * beside;
      if (Math.abs(beside) > 0.05 && !on(p, ex - f.nx * 0.05, ez - f.nz * 0.05, h)) { ex = hx; ez = hz; }
      const way = [-f.nz, f.nx], sx = ex - f.nx * 0.02, sz = ez - f.nz * 0.02;
      const sh = ex === hx ? h : over(p, sx, sz, h);
      if (Number.isNaN(sh)) return false;
      if (Math.abs(way[0] * dx + way[1] * dz) < least - 0.25) narrow(sx, sh, sz, null);
      else if (!narrow(sx, sh, sz, way)) take(square(p, ex, sh, ez, -f.nx, -f.nz, rise), far);
      return true;
    };
    if (!Number.isNaN(here) && here - base >= LEDGE && fits(here) && p.grindable()) {
      const o = opts.from, came = !o || !(p.height(o.x, o.z, here + 0.1, 1) > here - 0.2) || !broad(p, x, here, z);
      if (came) for (const s of SIDES) for (const c of [1, 0.7]) {
        const ux = -dz * s * c + dx * (c < 1 ? 0.7 : 0), uz = dx * s * c + dz * (c < 1 ? 0.7 : 0), L = Math.hypot(ux, uz), r = reach + 0.05;
        if (meet(x + (ux / L) * r, here - 0.15, z + (uz / L) * r, -ux / L, -uz / L, r)) break;
      }
      if (found.e?.thin) return found.e;
    }
    for (const s of SIDES) for (const c of CROSS) {
      const k = Math.cos(c), q = Math.sin(c), ux = dx * k - dz * q, uz = dx * q + dz * k;
      let met = false;
      for (const ly of [ground + 0.24, ground + 0.7]) {
        if (ly > top - 0.05 || met) break;
        met = meet(x, ly, z, -uz * s, ux * s, reach / k);
      }
      if (found.e && c === 0) break;
    }
    if (found.e || (!opts.curbs && !opts.thorough && !odd)) return found.e;
  }

  for (const a of ANGLES) {
    const c = Math.cos(a), s = Math.sin(a), fx = dx * c - dz * s, fz = dx * s + dz * c, ax = -fz, az = fx;
    const list = cuts(p, x, z, ax, az, reach + 0.45, top, depth, minRise);
    for (const k of list) {
      if (Math.abs(k.o) > reach || !fits(k.y)) continue;
      const nx = ax * k.sign, nz = az * k.sign, ex = x + ax * k.o, ez = z + az * k.o;
      if (k.rise >= LEDGE) {
        if (p.face && !opts.thorough && !odd) continue;
        const qx = ex + nx * 0.05, qz = ez + nz * 0.05, h = over(p, qx, qz, k.y);
        if (!Number.isNaN(h) && (!p.grindable() || narrow(qx, h, qz, null))) continue;
      }
      take(align(p, ex, k.y, ez, fx, fz, nx, nz, k.rise), Math.abs(k.o));
    }
    if (found.e && !found.e.curb) break;
  }
  return found.e;
}
const ANGLES = [0, 0.75, -0.75], CROSS = [0, 0.8, -0.8];

function faceAt(p: Probe, e: Edge, d: number, y: number, r: number) {
  const x = e.x + e.dx * d - e.nx * (e.inset + r), z = e.z + e.dz * d - e.nz * (e.inset + r);
  const f = p.face!(x, y - Math.min(0.2, e.rise * 0.5), z, e.nx, e.nz, r * 2);
  return f && f.d > 0.005 ? f.d - r : NaN;
}

function square(p: Probe, x: number, y: number, z: number, nx: number, nz: number, rise: number): Edge | null {
  const e: Edge = { x: x + nx * INSET, y, z: z + nz * INSET, dx: -nz, dz: nx, nx, nz, rise, thin: false, curb: false, inset: INSET };
  if (p.height(x + nx * 0.6, z + nz * 0.6, y + 1.5, 1.6) - y > Math.max(LEDGE, rise) * 0.4) return null;
  let d0 = -0.5, d1 = 0.6, a = faceAt(p, e, d0, y, 0.35), b = faceAt(p, e, d1, y, 0.4);
  if (Number.isNaN(a)) { d0 = 0; a = 0; }
  if (Number.isNaN(b)) { d1 = 0.3; b = faceAt(p, e, d1, y, 0.3); }
  if (Number.isNaN(b)) { d1 = 0; b = 0; }
  if (d1 - d0 < 0.35) return null;
  const tx = e.dx * (d1 - d0) + nx * (b - a), tz = e.dz * (d1 - d0) + nz * (b - a), L = Math.hypot(tx, tz);
  heading(e, tx / L, tz / L);
  e.x = x + e.nx * INSET; e.z = z + e.nz * INSET;
  const h = p.height(e.x, e.z, y + 0.4, 0.9);
  if (!(Math.abs(h - y) < 0.3) || !p.grindable()) return null;
  e.y = h;
  return e;
}

function heading(e: Edge, dx: number, dz: number) {
  const side = Math.sign(-e.dz * e.nx + e.dx * e.nz) || 1;
  e.dx = dx; e.dz = dz; e.nx = -dz * side; e.nz = dx * side;
}

function align(p: Probe, x: number, y: number, z: number, fx: number, fz: number, nx: number, nz: number, rise: number): Edge | null {
  const at = (d: number) => {
    const qx = x + fx * d, qz = z + fz * d, k = near(p, qx, y, qz, nx, nz, 0.9, rise);
    return k ? [qx + nx * k.o, qz + nz * k.o] : null;
  };
  const a = at(-0.6) ?? [x, z], b = at(0.6) ?? [x, z], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L < 0.4) return null;
  const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
  let mx = -dz, mz = dx;
  if (mx * nx + mz * nz < 0) { mx = -mx; mz = -mz; }
  const e: Edge = { x: x + mx * INSET, y, z: z + mz * INSET, dx, dz, nx: mx, nz: mz, rise, thin: false, curb: rise < LEDGE, inset: INSET };
  const h = crest(p, e.x, e.z, e);
  if (!(Math.abs(h - y) < 0.3) || !p.grindable()) return null;
  e.y = h;
  return e;
}

export function track(p: Probe, e: Edge, d: number) {
  const x = e.x + e.dx * d, z = e.z + e.dz * d, slack = 0.12 + Math.abs(d) * 0.35, tol = 0.16 + Math.abs(d) * 0.3;
  let X: number, Z: number;
  if (e.thin) {
    const w = e.inset * 2, q = seek(p, x, e.y, z, e.nx, e.nz, Math.min(slack, 0.3), tol, w);
    const m = q && span(p, q[0], q[2], q[1], e.nx, e.nz, Math.min(WIDE + 0.3, w + 0.4));
    if (!m || Math.abs(m.w - w) > 0.25) return false;
    X = m.x; Z = m.z;
  } else {
    const o = !e.curb && p.face ? faceAt(p, e, d, e.y, slack + 0.05) : near(p, x - e.nx * e.inset, e.y, z - e.nz * e.inset, e.nx, e.nz, 0.75, e.rise)?.o ?? NaN;
    if (!(Math.abs(o) <= slack)) return false;
    X = x + e.nx * o; Z = z + e.nz * o;
  }
  const y = crest(p, X, Z, e);
  if (!(Math.abs(y - e.y) < tol)) return false;
  if (Math.abs(d) > 0.3) {
    const L = Math.hypot(X - e.x, Z - e.z), sg = Math.sign(d);
    const tx = e.dx + (((X - e.x) / L) * sg - e.dx) * 0.5, tz = e.dz + (((Z - e.z) / L) * sg - e.dz) * 0.5, T = Math.hypot(tx, tz);
    heading(e, tx / T, tz / T);
  }
  e.x = X; e.y = y; e.z = Z;
  return true;
}

export interface Ahead {   grade: number;   stairs: number;   lip: number }

export function readAhead(p: Probe, x: number, y: number, z: number, dx: number, dz: number, steepRamps: () => boolean, out: Ahead): Ahead {
  out.grade = out.stairs = out.lip = 0;
  let prev = y, steps = 0, total = 0, steep = 0, last = y, run = 0;
  const G = 0.35;
  for (let i = 1; i <= 6; i++) {
    const d = 0.1 + i * G, top = prev + 0.6, h = p.height(x + dx * d, z + dz * d, top, 1.3);
    if (Number.isNaN(h) || h > top - 0.01) break;
    const r = h - prev;
    if (i <= 2 && r > 0.07 && r < 0.45 && !out.lip) out.lip = r;
    if (Math.abs(r) > 0.08) { steps += Math.sign(r); total += r; }
    if (Math.abs(r) / G > 0.24 && steepRamps()) steep += Math.sign(r);
    prev = last = h; run = d;
  }
  if (Math.abs(steps) >= 2 && Math.abs(total) > 0.22) out.stairs = total;
  else if (Math.abs(steep) >= 2 && Math.abs(last - y) > 0.18) out.stairs = last - y;
  else if (run) out.grade = (last - y) / run;
  return out;
}
