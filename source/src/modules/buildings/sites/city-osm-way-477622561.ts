
import { MODE, SURF, at, edgeAB, mixc, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type XZ } from './_api.ts';
import * as D from './_city-0-kit.ts';

const AQUA = 0x6f9fae, STONE = 0xcfc6b4, PYLON = 0xc9c1b1;
const TONES = [0x8dbccb, 0x6fa6bb, 0xa9cdd6, 0x5b93ab, 0x7fb0c2, 0x9cc3cf, 0x4f86a0];
const MEAN = TONES.reduce((c, t, i) => mixc(c, t, 1 / (i + 1)), TONES[0]);
const SOFT = TONES.map((t) => mixc(t, MEAN, 0.45));
const LIME: Surf = { s: SURF.plain, c: 0xc6bca8 };
const ALU: Surf = { s: SURF.plain, c: 0xc3c8cb };
const ALU_DARK: Surf = { s: SURF.metal, c: 0x8a9094 };
const FRAME: Surf = { s: SURF.metal, c: 0x30363a };
const LAMP: Surf = { s: SURF.lamp, c: 0xffd9a0 };

const G0 = 0.6, G1 = 3.95, BAND = 5;

interface R { s0: number; s1: number; y0: number; y1: number }
type Panel = NonNullable<Wall['fit']>['panels'][number];

const hash = (a: number, b: number, c = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };
const panelsOf = (w: Wall): Panel[] => w.fit?.panels ?? [];
const glassOf = (w: Wall): R[] => panelsOf(w).filter((p) => p.win?.mode === MODE.curtain).map((p) => ({ s0: p.s0, s1: p.s1, y0: p.base + p.win!.sill, y1: p.base + p.win!.sill + p.win!.h }));
const quad = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => { if (s1 - s0 > 0.01 && y1 - y0 > 0.01) k.m.wall(e, s0, s1, y0, y1, s0, y0, o); };
const face = (k: MassSite, p: P3[], x: number, y: number, z: number) => k.m.faceTo(p, x, y, z);
const flat = (k: MassSite, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) => face(k, [at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const side = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) => face(k, [at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * dir, 0, e.tz * dir);

function minus(r: R, holes: R[]): R[] {
  let out = [r];
  for (const h of holes) {
    const next: R[] = [];
    for (const q of out) {
      if (h.s0 >= q.s1 - 1e-3 || h.s1 <= q.s0 + 1e-3 || h.y0 >= q.y1 - 1e-3 || h.y1 <= q.y0 + 1e-3) { next.push(q); continue; }
      const a = Math.max(q.s0, h.s0), b = Math.min(q.s1, h.s1), c = Math.max(q.y0, h.y0), d = Math.min(q.y1, h.y1);
      if (c > q.y0 + 1e-3) next.push({ s0: q.s0, s1: q.s1, y0: q.y0, y1: c });
      if (d < q.y1 - 1e-3) next.push({ s0: q.s0, s1: q.s1, y0: d, y1: q.y1 });
      if (a > q.s0 + 1e-3) next.push({ s0: q.s0, s1: a, y0: c, y1: d });
      if (b < q.s1 - 1e-3) next.push({ s0: b, s1: q.s1, y0: c, y1: d });
    }
    out = next;
  }
  return out;
}

function tile(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, bevel: number) {
  const { m } = k;
  if (s1 - s0 < 0.02 || y1 - y0 < 0.02) return;
  if (s1 - s0 < 4 * bevel || y1 - y0 < 4 * bevel) { quad(k, e, s0, s1, y0, y1, o); return; }
  const b = bevel, back = o - b * 0.8;
  quad(k, e, s0 + b, s1 - b, y0 + b, y1 - b, o);
  const v = (s: number, y: number, d: number, ds: number, dy: number) => {
    const l = Math.hypot(1, ds, dy);
    return m.v(...at(e, s, y, d), (e.nx + e.tx * ds) / l, dy / l, (e.nz + e.tz * ds) / l, s, y);
  };
  const strip = (A: [number, number], B: [number, number], C: [number, number], Dd: [number, number], ds: number, dy: number) =>
    m.q(v(A[0], A[1], back, ds, dy), v(B[0], B[1], back, ds, dy), v(C[0], C[1], o, ds, dy), v(Dd[0], Dd[1], o, ds, dy));
  strip([s0, y0], [s1, y0], [s1 - b, y0 + b], [s0 + b, y0 + b], 0, -1.2);
  strip([s1, y0], [s1, y1], [s1 - b, y1 - b], [s1 - b, y0 + b], 1.2, 0);
  strip([s1, y1], [s0, y1], [s0 + b, y1 - b], [s1 - b, y1 - b], 0, 1.2);
  strip([s0, y1], [s0, y0], [s0 + b, y0 + b], [s0 + b, y1 - b], -1.2, 0);
}

function pylon(k: MassSite) {
  const { m } = k, base = k.model.base, top = k.mass.y1, H = (top - base) / 15, o = 0.03;
  if (k.lod > 0) return;
  const joint: Surf = { s: SURF.plain, c: shade(PYLON, 0.6) };
  for (const w of k.detail.walls) {
    const e = w.e, cols = e.len > 2.5 ? 3 : 1, W = e.len / cols;
    for (const r of w.runs) {
      const lo = Math.max(r.hide, base - H), a = r.s0 < 0.01 ? -o : r.s0, b = r.s1 > e.len - 0.01 ? e.len + o : r.s1;
      m.paint(joint); quad(k, e, a, b, lo, top, o - 0.02);
      for (let j = -1; j < 15; j++) {
        const y0 = Math.max(lo, base + j * H), y1 = base + (j + 1) * H;
        if (y1 - y0 < 0.05) continue;
        for (let i = 0; i < cols; i++) {
          const s0 = Math.max(a, i ? i * W : a), s1 = Math.min(b, i < cols - 1 ? (i + 1) * W : b);
          if (s1 - s0 < 0.05) continue;
          m.paint({ s: SURF.plain, c: shade(PYLON, 0.94 + 0.07 * hash(i + w.i * 7, j, k.index)) });
          tile(k, e, s0 + 0.01, s1 - 0.01, y0 + 0.012, y1 - 0.012, o, 0.02);
        }
      }
    }
  }
  m.paint({ s: SURF.plain, c: PYLON });
  const [x0, z0, x1, z1] = bounds(k.mass.poly[0]);
  m.box((x0 + x1) / 2, top - 0.08, (z0 + z1) / 2, x1 - x0 + 0.08, 0.1, z1 - z0 + 0.08, 1, 0, 0);
}

function bounds(r: readonly XZ[]): [number, number, number, number] {
  const xs = r.map((p) => p[0]), zs = r.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
}

function aqua(k: MassSite, w: Wall) {
  if (k.lod === 2) return;
  const { m } = k, e = w.e, list = panelsOf(w), glass = glassOf(w), o = 0.025;
  list.forEach((p, idx) => {
    if (p.win || p.src.color !== '#6f9fae') return;
    const later = list.slice(idx + 1).filter((q) => !q.win);
    for (const r of minus({ s0: p.s0, s1: p.s1, y0: p.y0, y1: p.y1 }, [...later, ...glass])) {
      if (k.lod === 0) { m.paint({ s: SURF.plain, c: shade(AQUA, 0.6) }); quad(k, e, r.s0, r.s1, r.y0, r.y1, o - 0.012); }
      const far = k.lod > 0, rows = Math.max(1, Math.round((r.y1 - r.y0) / (far ? 1.24 : 0.62))), h = (r.y1 - r.y0) / rows, g = far ? 0 : 0.016, wide = far ? 1.6 : 1;
      for (let j = 0; j < rows; j++) {
        const y0 = r.y0 + j * h, seed = Math.round(y0 * 10) + w.i * 31;
        let s = r.s0, i = 0, len = (0.7 + 1.3 * hash(seed, 1)) * wide;
        while (s < r.s1 - 0.01) {
          let end = s + len;
          if (r.s1 - end < 0.6 * wide) end = r.s1;
          m.paint({ s: SURF.plain, c: (far ? SOFT : TONES)[Math.floor(hash(seed, i, 3) * TONES.length)] });
          quad(k, e, s + g, end - g, y0 + g, y0 + h - g, o);
          s = end; i++; len = (1.4 + 1.4 * hash(seed, i, 5)) * wide;
        }
      }
    }
  });
}

function groundStorey(k: MassSite, w: Wall, s0: number, s1: number, band: [number, number]) {
  const { m } = k, e = w.e, base = k.model.base, d = 0.12;
  const holes = glassOf(w).filter((g) => g.y0 < base + 2 && g.s0 > s0 - 0.05 && g.s1 < s1 + 0.05);
  const doors = D.doorsOn(k, w).filter((q) => q.s > s0 && q.s < s1).map((q) => ({ s0: q.s - q.w / 2 - 0.2, s1: q.s + q.w / 2 + 0.2, y0: base - 2, y1: q.ground + q.rise + q.h + 1.4 }));
  const foot = base - 0.8;
  const rects = k.lod < 2 ? minus({ s0, s1, y0: foot, y1: base + G1 }, [...holes, ...doors]) : doors.length ? [] : [{ s0, s1, y0: foot, y1: base + G0 }];
  for (const r of rects) {
    m.paint(LIME);
    if (k.lod) quad(k, e, r.s0, r.s1, r.y0, r.y1, d);
    else m.relief(e, r.s0, r.s1, r.y0, r.y1, d);
    if (k.lod === 0) {
      m.paint({ s: SURF.plain, c: shade(LIME.c, 0.78) });
      const n = Math.max(1, Math.round((r.s1 - r.s0) / 1.5));
      for (let i = 1; i < n; i++) { const s = r.s0 + ((r.s1 - r.s0) * i) / n; quad(k, e, s - 0.012, s + 0.012, r.y0, r.y1, d + 0.005); }
      if (r.y1 - r.y0 > 2) {
        for (const y of [G0, 1.75, 2.85]) quad(k, e, r.s0, r.s1, base + y, base + y + 0.024, d + 0.005);
        if (r.s1 - r.s0 < 1.5 && !doors.length) {
          const c = (r.s0 + r.s1) / 2;
          m.paint(ALU_DARK).relief(e, c - 0.09, c + 0.09, base + 3.1, base + 3.55, d + 0.1);
          m.paint(LAMP); quad(k, e, c - 0.06, c + 0.06, base + 3.15, base + 3.5, d + 0.105);
        }
      }
    }
  }
  const [a, b] = band, y0 = base + G1, y1 = base + BAND;
  if (b <= a) return;
  if (k.lod === 2) return;
  D.course(k, w, { s0: a, s1: b, y: (y0 + y1) / 2, h: y1 - y0, d, color: LIME, avoid: false });
  if (k.lod === 0) {
    m.paint({ s: SURF.plain, c: shade(LIME.c, 0.78) });
    for (const s of D.spaced(a, b, 1.5)) quad(k, e, s - 0.012, s + 0.012, y0, y1 - 0.03, d + 0.008);
  }
}

function trellis(k: MassSite, e: Edge, s0: number, s1: number, y: number, deep: number, shallow: number, waves: number) {
  const { m } = k, L = s1 - s0, o0 = 0.14, t = 0.1;
  const out = (s: number) => shallow + (deep - shallow) * (0.5 - 0.5 * Math.cos(((s - s0) / L) * waves * 2 * Math.PI));
  m.paint(ALU);
  if (k.lod === 2) {
    const f = (deep + shallow) / 2;
    flat(k, e, s0, s1, y, o0, f, -1);
    flat(k, e, s0, s1, y + t, o0, f, 1);
    quad(k, e, s0, s1, y - 0.02, y + t + 0.02, f);
    return;
  }
  if (k.lod === 1) {
    const n = waves * 4, step = L / n;
    for (let i = 0; i < n; i++) {
      const a = s0 + i * step, b = a + step, A = out(a), B = out(b);
      const p = (h: number): P3[] => [at(e, a, h, o0), at(e, b, h, o0), at(e, b, h, B), at(e, a, h, A)];
      face(k, p(y), 0, -1, 0);
      face(k, p(y + t), 0, 1, 0);
    }
    return;
  }
  const n = Math.max(2, Math.round(L / 0.55)), step = L / n;
  for (let i = 0; i <= n; i++) {
    const s = s0 + i * step, f = out(s);
    side(k, e, s - 0.015, y, y + t, o0, f, -1);
    side(k, e, s + 0.015, y, y + t, o0, f, 1);
  }
  for (let o = o0; o < deep - 0.1; o += 0.5) {
    let start = -1;
    for (let i = 0; i <= n; i++) {
      const inside = i < n && out(s0 + (i + 0.5) * step) > o + 0.12;
      if (inside && start < 0) start = i;
      if (!inside && start >= 0) {
        const a = s0 + start * step, b = s0 + i * step;
        quad(k, e, a, b, y, y + t, o + 0.03);
        face(k, [at(e, a, y, o), at(e, b, y, o), at(e, b, y + t, o), at(e, a, y + t, o)], -e.nx, 0, -e.nz);
        start = -1;
      }
    }
  }
  for (let i = 0; i < n; i += 2) {
    const a = s0 + i * step, b = s0 + Math.min(n, i + 2) * step, A = out(a), B = out(b), lo = y - 0.02, hi = y + t + 0.02;
    face(k, [at(e, a, lo, A + 0.04), at(e, b, lo, B + 0.04), at(e, b, hi, B + 0.04), at(e, a, hi, A + 0.04)], e.nx, 0, e.nz);
    face(k, [at(e, a, lo, A - 0.04), at(e, b, lo, B - 0.04), at(e, b, hi, B - 0.04), at(e, a, hi, A - 0.04)], -e.nx, 0, -e.nz);
    face(k, [at(e, a, lo, A - 0.04), at(e, b, lo, B - 0.04), at(e, b, lo, B + 0.04), at(e, a, lo, A + 0.04)], 0, -1, 0);
  }
  m.paint(ALU_DARK);
  for (const s of D.spaced(s0, s1, 3)) {
    const f = out(s) * 0.8;
    flat(k, e, s - 0.03, s + 0.03, y - 0.05, 0, f, -1);
    side(k, e, s - 0.03, y - 0.05, y, 0, f, -1);
    side(k, e, s + 0.03, y - 0.05, y, 0, f, 1);
    quad(k, e, s - 0.06, s + 0.06, y - 0.08, y + t, o0);
    flat(k, e, s - 0.06, s + 0.06, y - 0.08, 0, o0, -1);
  }
}

function hood(k: MassSite) {
  const d = D.mainDoor(k), sh = d?.shade;
  if (!d || !sh) return;
  const { m } = k, e = d.wall.e, r = d.wall.runs.find((q) => q.s0 <= d.s && q.s1 >= d.s)!;
  const a = r.s0, b = r.s1, y = sh.y - 0.04, top = sh.y + sh.fascia + 0.08, f = sh.depth + 0.12, g = f - 0.6;
  m.paint(ALU);
  face(k, [at(e, a, y, g), at(e, b, y, g), at(e, b, top - 0.12, f), at(e, a, top - 0.12, f)], e.nx, -0.5, e.nz);
  quad(k, e, a, b, top - 0.12, top, f);
  flat(k, e, a, b, top, 0, f, 1);
  m.paint(ALU_DARK);
  flat(k, e, a, b, y, 0, g, -1);
  if (k.lod) return;
  m.paint({ s: SURF.metal, c: 0x6f7578 });
  for (const s of D.spaced(a, b, 0.6)) face(k, [at(e, s - 0.01, y, g + 0.01), at(e, s + 0.01, y, g + 0.01), at(e, s + 0.01, top - 0.12, f + 0.01), at(e, s - 0.01, top - 0.12, f + 0.01)], e.nx, -0.5, e.nz);
  m.paint(LAMP);
  for (const s of D.spaced(a + 0.5, b - 0.5, 1.7)) flat(k, e, s - 0.12, s + 0.12, y - 0.01, 0.8, 1.04, -1);
}

function mottle(k: MassSite, w: Wall, r: R) {
  if (k.lod > 0) return;
  const { m } = k, e = w.e, wins = D.windows(k, w).filter((q) => q.s > r.s0 && q.s < r.s1 && q.y0 > r.y0 && q.y1 < r.y1);
  const grid = (a: number, b: number, cuts: number[]) => {
    const fixed = [...new Set([a, b, ...cuts])].sort((p, q) => p - q), out = [a];
    for (let i = 1; i < fixed.length; i++) {
      const L = fixed[i] - fixed[i - 1];
      if (L < 1e-3) continue;
      const n = Math.ceil(L / 1.6);
      for (let j = 1; j <= n; j++) out.push(fixed[i - 1] + (L * j) / n);
    }
    return out;
  };
  const xs = grid(r.s0, r.s1, wins.flatMap((q) => [q.s0, q.s1])), ys = grid(r.y0, r.y1, wins.flatMap((q) => [q.y0, q.y1]));
  const noise = (x: number, y: number, c: number) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
    const p = hash(i, j, c) + (hash(i + 1, j, c) - hash(i, j, c)) * u, q = hash(i, j + 1, c) + (hash(i + 1, j + 1, c) - hash(i, j + 1, c)) * u;
    return p + (q - p) * v;
  };
  m.paint({ s: w.style.wall.s, c: shade(w.style.wall.c, 1.08) });
  const i0 = m.nv, W = xs.length;
  for (const y of ys) for (const s of xs) {
    const l = 0.8 + 0.2 * (0.6 * noise(s / 4, y / 3, 1) + 0.4 * noise(s / 1.3, y / 1.1, 2));
    m.v(...at(e, s, y, 0.008), e.nx * l, 0, e.nz * l, s, y);
  }
  for (let j = 0; j + 1 < ys.length; j++) for (let i = 0; i + 1 < W; i++) {
    const s = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2;
    if (wins.some((q) => s > q.s0 && s < q.s1 && y > q.y0 && y < q.y1)) continue;
    const a = i0 + j * W + i;
    m.q(a, a + 1, a + W + 1, a + W);
  }
}

function penthouse(k: MassSite) {
  const { m } = k, y0 = k.mass.y1 - 0.1, y1 = k.mass.y1 + 3.4;
  const ring: XZ[] = [[81, -799], [81, -789.5], [112, -789.7], [112, -799]];
  const skin: Surf = { s: SURF.plain, c: 0xb9bcbc };
  for (let i = 0; i < 4; i++) {
    const e = edgeAB(ring[i], ring[(i + 1) % 4]);
    m.paint(skin); quad(k, e, 0, e.len, y0, y1, 0);
    if (k.lod === 2) continue;
    m.paint(ALU_DARK);
    if (k.lod) quad(k, e, -0.05, e.len + 0.05, y1 - 0.15, y1 + 0.05, 0.06); else m.relief(e, -0.05, e.len + 0.05, y1 - 0.15, y1 + 0.05, 0.06);
    if (k.lod) continue;
    m.paint({ s: SURF.plain, c: 0x8e9293 });
    for (const y of [1.3, 2.3]) quad(k, e, 0, e.len, y0 + y, y0 + y + 0.04, 0.01);
    for (const s of D.spaced(0, e.len, 3)) quad(k, e, s, s + 0.03, y0, y1 - 0.15, 0.01);
    m.paint({ s: SURF.louver, c: 0x8d9294 });
    for (const s of D.spaced(1, e.len - 1, 10)) quad(k, e, s - 1.2, s + 1.2, y0 + 1.2, y0 + 2.8, 0.06);
  }
  m.paint({ s: SURF.membrane, c: 0xd6d6d2 });
  face(k, ring.map(([x, z]): P3 => [x, y1, z]), 0, 1, 0);
}

function addition(k: MassSite) {
  const base = k.model.base, walls = k.detail.walls;
  const south = walls.find((w) => w.e.nz > 0.9 && w.e.len > 40), east = walls.find((w) => w.e.nx > 0.9 && w.e.len > 12), west = walls.find((w) => w.e.nx < -0.9 && w.e.len > 12);
  penthouse(k);
  hood(k);
  if (!south || !east || !west) return;
  const L = south.e.len;
  groundStorey(k, south, 0, 7.4, [0, 5.4]);
  groundStorey(k, south, 18.3, L, [24, 48.5]);
  groundStorey(k, east, 0, 9, [0, 0]);
  for (const d of D.doorsOn(k, east)) D.entrance(k, d, { kind: 'modern', width: 0.2, d: 0.25, transom: 1.2, color: FRAME });
  const cap: Surf = { s: SURF.plain, c: 0x8fb2bd };
  if (k.lod < 2) D.cornice(k, [south, east, west], { kind: 'modern', y: k.top + 0.1, h: 0.3, d: 0.12, color: cap });
  else { k.m.paint(cap); for (const w of [south, east, west]) quad(k, w.e, 0, w.e.len, k.top - 0.11, k.top + 0.1, 0.12); }
  if (k.lod === 0) {
    const [x, , z] = at(south.e, L, 0, 0);
    k.m.paint({ s: SURF.plain, c: TONES[1] });
    for (const r of minus({ s0: L - 0.1, s1: L, y0: base + G1, y1: k.top }, glassOf(south))) k.m.box(x, r.y0, z, 0.07, r.y1 - r.y0, 0.07, 1, 0, 3);
    k.m.paint(LIME).box(x, base - 0.8, z, 0.26, G0 + 0.8, 0.26, 1, 0, 1);
    k.m.paint(FRAME).box(x, base + G0, z, 0.1, G1 - G0, 0.1, 1, 0, 3);
  }
  D.sill(k, D.windows(k, south), { kind: 'stone', h: 0.12, d: 0.1, ext: 0.06, color: LIME });
  for (const w of [south, east, west]) aqua(k, w);
  mottle(k, south, { s0: 24, s1: 48.5, y0: base + BAND, y1: base + 14.5 });
  trellis(k, south.e, 18.5, L - 0.2, base + G1 + 0.08, 2.1, 1.0, 4);
  trellis(k, south.e, 0.4, 7.6, base + G1 + 0.08, 1.8, 1.0, 1);
  for (const y of [10.9, 14.3]) trellis(k, south.e, 18.6, 24.3, base + y, 1.4, 0.9, 1);
  for (const y of [8.9, 13.9]) trellis(k, south.e, 48.3, L - 0.2, base + y, 1.4, 0.9, 1);
}

function box(k: MassSite) {
  if (k.lod === 2) return;
  const base = k.model.base;
  for (const w of k.detail.walls) {
    const g = glassOf(w)[0];
    for (const r of w.runs) {
      if (r.hide > k.mass.y0) continue;
      const a = r.s0 < 0.01 ? -0.05 : r.s0, b = r.s1 > w.e.len - 0.01 ? w.e.len + 0.05 : r.s1;
      k.m.paint({ s: SURF.metal, c: 0x4a4f53 });
      for (const y of [10.55, 10.95, 14.05, 14.45]) {
        quad(k, w.e, a, b, base + y, base + y + 0.08, 0.05);
        if (!k.lod) flat(k, w.e, a, b, base + y, 0, 0.05, -1);
      }
      if (g && !k.lod) { k.m.paint(ALU); k.m.relief(w.e, a, b, g.y0 - 0.08, g.y0, 0.06); k.m.relief(w.e, a, b, g.y1, g.y1 + 0.08, 0.06); }
    }
  }
  D.cornice(k, k.detail.walls, { kind: 'modern', h: 0.2, d: 0.06, color: ALU_DARK });
}

function older(k: MassSite) {
  const walls = k.detail.walls;
  for (const d of k.doors) D.entrance(k, d, { kind: 'casing', width: 0.2, d: 0.22, color: LIME });
  if (k.lod === 0) D.sill(k, D.windows(k, walls), { kind: 'stone', h: 0.12, d: 0.1, ext: 0.06, color: LIME });
  if (k.mass.part === 2 && k.lod < 2) D.cornice(k, walls, { kind: 'modern', h: 0.25, d: 0.08, color: LIME });
}

export default {
  id: 'osm:way/477622561',
  keepCorrections: true,
  draw(k) {
    switch (k.mass.part) {
      case 0: addition(k); break;
      case 1: case 2: older(k); break;
      case 3: box(k); break;
      case 5: case 6: pylon(k); break;
    }
  },
} satisfies Site;
