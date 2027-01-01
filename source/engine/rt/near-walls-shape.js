

const MOST = 150;
const BEYOND = 90;
const MARK = 0.7;
const PER = 63, LOW = 1260, HIGH = 3360;
const ROUND = 0.75;
const SPREAD = 0.5, DIRS = 32;
const GREW = 2;
const GROWTH = 60;

const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

export function convex(flat) {
  const p = [];
  for (let i = 0; i + 1 < flat.length; i += 2) p.push([flat[i], flat[i + 1]]);
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p.flat();
  const lo = [], up = [];
  for (const q of p) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop();
    up.push(q);
  }
  lo.pop(); up.pop();
  return lo.concat(up).flat();
}

export function outlineOf(row) {
  if (!Array.isArray(row) || row.length < 8 || row.length % 2) return null;
  for (const v of row) if (!Number.isFinite(v)) return null;
  const h = convex(row.slice(2));
  return h.length >= 6 ? h : null;
}

export function gapTo(h, x, z) {
  let best = Infinity, pos = false, neg = false;
  for (let i = 0, j = h.length - 2; i < h.length; j = i, i += 2) {
    const ax = h[j], az = h[j + 1], dx = h[i] - ax, dz = h[i + 1] - az, px = x - ax, pz = z - az;
    const side = dx * pz - dz * px;
    if (side > 0) pos = true; else if (side < 0) neg = true;
    const l = dx * dx + dz * dz, t = l > 0 ? Math.max(0, Math.min(1, (px * dx + pz * dz) / l)) : 0;
    best = Math.min(best, Math.hypot(px - dx * t, pz - dz * t));
  }
  return h.length < 6 || (pos && neg) ? best : 0;
}

function within(h, x, z) {
  for (let i = 0, j = h.length - 2; i < h.length; j = i, i += 2) if ((h[i] - h[j]) * (z - h[j + 1]) - (h[i + 1] - h[j + 1]) * (x - h[j]) < 0) return false;
  return true;
}

export function ownSpots(g, L, users, radii = null) {
  const out = [], seen = new Set();
  for (const t of g.tex) {
    if (users.get(t) !== 1) continue;
    const w = L.textures?.[t]?.where;
    if (!Array.isArray(w) || !Array.isArray(w[0])) continue;
    for (const s of w) {
      if (!Array.isArray(s) || !Number.isFinite(s[0]) || !Number.isFinite(s[2])) continue;
      if (Math.hypot(s[0] - g.cx, s[2] - g.cz) >= MOST) continue;
      const k = `${s[0]},${s[2]},${s[3]}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(s[0], s[2]);
      radii?.push(Number.isFinite(s[3]) ? Math.max(0, s[3]) : 0);
    }
  }
  return out;
}

export const codeBuilt = (g) => !/^hero_/.test(g.id) && !g.list.some((e) => /^(o:)?h:hero_/.test(e.objects?.[0]?.[0] ?? ''));

export function reachRadius(g) {
  const far = g.far;
  if (codeBuilt(g) && far >= LOW && far <= HIGH + MARK * MOST) {
    const r = far < LOW + MARK * 20 + 14 ? (far - LOW) / MARK : far > HIGH + MARK * 20 ? (far - HIGH) / MARK : far / (PER + MARK);
    return Math.min(MOST, Math.max(0, r));
  }
  return Math.min(MOST, Math.max(0, g.reach - BEYOND));
}

export function guess(g, L, users) {
  const radii = [], spots = ownSpots(g, L, users, radii);
  let r = 0, top = 0;
  for (let i = 0; i < spots.length; i += 2) {
    const d = Math.hypot(spots[i] - g.cx, spots[i + 1] - g.cz);
    if (d > r) { r = d; top = i; }
  }
  const told = reachRadius(g);
  if (codeBuilt(g)) {
    let far = 0;
    for (let i = 0; i < radii.length; i++) far = Math.max(far, Math.hypot(spots[i * 2] - g.cx, spots[i * 2 + 1] - g.cz) + radii[i] * SPREAD);
    return { shape: null, r: Math.min(MOST, Math.max(far, told * ROUND)) };
  }
  if (!(r > 0)) return { shape: null, r: told * ROUND };
  const out = [g.cx, g.cz];
  for (let k = 0; k < DIRS; k++) {
    const dx = Math.cos((2 * Math.PI * k) / DIRS), dz = Math.sin((2 * Math.PI * k) / DIRS);
    let best = -Infinity, bx = 0, bz = 0;
    for (let i = 0; i < radii.length; i++) {
      const x = spots[i * 2] - g.cx, z = spots[i * 2 + 1] - g.cz, e = radii[i] * SPREAD;
      let u = x + dx * e, v = z + dz * e;
      const l = Math.sqrt(u * u + v * v);
      if (l > r) { u *= r / l; v *= r / l; }
      const d = u * dx + v * dz;
      if (d > best) { best = d; bx = u; bz = v; }
    }
    out.push(g.cx + bx, g.cz + bz);
  }
  out.push(spots[top], spots[top + 1]);
  return { shape: convex(out), r };
}

function push(h, d) {
  const out = [];
  for (let i = 0; i < h.length; i += 2) for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4, e = d / Math.cos(Math.PI / 8);
    out.push(h[i] + Math.cos(a) * e, h[i + 1] + Math.sin(a) * e);
  }
  return convex(out);
}

export function widen(h, was, g, L, users) {
  if (!was) return h;
  const spots = ownSpots(g, L, users), more = [];
  let before = null;
  for (let i = 0; i < spots.length; i += 2) {
    if (within(h, spots[i], spots[i + 1])) continue;
    before ??= convex(h.concat(was.slice(1)));
    const d = gapTo(before, spots[i], spots[i + 1]);
    if (d > GREW && d <= GROWTH) more.push(spots[i], spots[i + 1]);
  }
  const out = more.length ? convex(h.concat(more)) : h;
  const grew = reachRadius(g) - was[0];
  return grew > GREW && grew <= GROWTH && !more.length ? push(out, grew) : out;
}
