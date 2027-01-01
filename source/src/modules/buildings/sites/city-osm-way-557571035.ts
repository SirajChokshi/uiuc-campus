import { SURF, at, mixc, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const WASH = 0xf6f4ee, BARE = 0x9a968e, TAN = 0xae9f88;
const COPING: Surf = { s: SURF.plain, c: 0x7a5e55 };
const SILL: Surf = { s: SURF.concrete, c: 0xbdb9b0 };
const RUST: Surf = { s: SURF.plain, c: 0x6a5446 };
const SPOUT: Surf = { s: SURF.plain, c: 0x7d4c3e };
const JOINT: Surf = { s: SURF.concrete, c: 0x9a978f };
const SKIN = 0.012;

interface Hole { s0: number; s1: number; y0: number; y1: number; kind: 'block' | 'sash' | 'door'; depth: number }

const MORE: [number, string, number, number, number, number][] = [
  [0, 'E', 3.0, 1.8, 1.8, 1.0], [0, 'E', 8.6, 1.8, 1.8, 1.0], [0, 'E', 3.0, 4.0, 1.0, 1.4], [0, 'E', 8.6, 4.0, 1.2, 1.2],
  [1, 'E', 3.0, 1.6, 1.6, 0.8], [1, 'E', 8.1, 1.6, 1.6, 0.8], [1, 'E', 13.2, 1.6, 1.6, 0.8], [1, 'S', 4.0, 1.6, 1.6, 0.8], [1, 'S', 9.0, 1.6, 1.6, 0.8],
];

const hash = (a: number, b: number, c = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };
function noise(x: number, y: number, seed: number) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const top = hash(i, j, seed) + (hash(i + 1, j, seed) - hash(i, j, seed)) * a, bot = hash(i, j + 1, seed) + (hash(i + 1, j + 1, seed) - hash(i, j + 1, seed)) * a;
  return top + (bot - top) * b;
}
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const sideOf = (e: Edge) => (e.nx < -0.9 ? 'W' : e.nx > 0.9 ? 'E' : e.nz < -0.9 ? 'N' : 'S');
const kindOf = (w: number, h: number) => (h > w + 0.05 ? 'sash' : 'block');

function holes(k: MassSite, w: Wall): Hole[] {
  const out: Hole[] = (w.fit?.panels ?? []).filter((p) => p.depth < 0).map((p) => ({ s0: p.s0, s1: p.s1, y0: p.y0, y1: p.y1, depth: p.depth, kind: kindOf(p.s1 - p.s0, p.y1 - p.y0) }));
  const side = sideOf(w.e);
  for (const [part, sd, c, y, W, H] of MORE) if (part === k.mass.part && sd === side) out.push({ s0: c - W / 2, s1: c + W / 2, y0: k.model.base + y, y1: k.model.base + y + H, depth: 0, kind: kindOf(W, H) });
  for (const d of k.doors) if (d.wall === w) out.push({ kind: 'door', s0: d.s - d.w / 2 - 0.1, s1: d.s + d.w / 2 + 0.1, y0: d.ground + d.rise - 1, y1: d.ground + d.rise + d.h + 0.1, depth: 0 });
  return out;
}

function lines(a: number, b: number, step: number, cuts: number[]) {
  const fixed = [a, b, ...cuts.filter((c) => c > a && c < b)].sort((p, q) => p - q), out = [a];
  for (let i = 1; i < fixed.length; i++) {
    const L = fixed[i] - fixed[i - 1];
    if (L < 1e-3) continue;
    const n = Math.max(1, Math.round(L / step));
    for (let j = 1; j <= n; j++) out.push(fixed[i - 1] + (L * j) / n);
  }
  return out;
}

function wash(k: MassSite, e: Edge, seed: number, y0: number, hs: Hole[], dx: number, dy: number) {
  const { m } = k, base = k.model.base, cut = hs.filter((h) => h.depth < 0 || h.kind === 'door');
  const xs = lines(-SKIN, e.len + SKIN, dx, cut.flatMap((h) => [h.s0, h.s1])), ys = lines(y0, k.top - 0.06, dy, cut.flatMap((h) => [h.y0, h.y1]));
  const fixedX = new Set([xs[0], xs[xs.length - 1], ...cut.flatMap((h) => [h.s0, h.s1])]), fixedY = new Set([ys[0], ys[ys.length - 1], ...cut.flatMap((h) => [h.y0, h.y1])]);
  m.paint({ s: SURF.block, c: WASH });
  const i0 = m.nv, W = xs.length;
  ys.forEach((Y, j) => xs.forEach((X, i) => {
    const s = fixedX.has(X) ? X : X + (hash(i, j, seed + 11) - 0.5) * 0.5 * Math.min(X - xs[i - 1], xs[i + 1] - X), y = fixedY.has(Y) ? Y : Y + (hash(i, j, seed + 12) - 0.5) * 0.5 * Math.min(Y - ys[j - 1], ys[j + 1] - Y), h = y - base;
    let d = (noise(s * 0.6, h * 0.8, seed) * 0.55 + noise(s * 1.9, h * 2.6, seed + 7) * 0.45 - 0.4) * 2.6 + (hash(i, j, seed + 5) - 0.5) * 0.35;
    d += noise(s * 1.6, 0.5, seed + 3) * clamp(1 - (k.top - y) / 2.4) * 0.5 + clamp(1 - h / 1.0) * 0.4;
    for (const q of hs) if (q.kind !== 'door' && y <= q.y0 + 0.01 && s > q.s0 - 0.15 && s < q.s1 + 0.15) d += clamp(1 - (q.y0 - y) / 1.4) * 0.6;
    if (e.nx < -0.9 && k.mass.part === 0 && s < 1.5 && h < 2.2) d = 0;
    m.col = mixc(WASH, mixc(BARE, TAN, noise(s * 0.8, h, seed + 9)), clamp(d) * 0.85);
    m.v(...at(e, s, y, SKIN), e.nx, 0, e.nz, s, y);
  }));
  for (let j = 0; j + 1 < ys.length; j++) for (let i = 0; i + 1 < W; i++) {
    const s = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2;
    if (cut.some((h) => s > h.s0 && s < h.s1 && y > h.y0 && y < h.y1)) continue;
    const a = i0 + j * W + i;
    if ((i + j) % 2) m.q(a, a + 1, a + W + 1, a + W); else m.q(a + 1, a + W + 1, a + W, a);
  }
}

function glassBlock(k: MassSite, e: Edge, h: Hole, o: number, fine: boolean) {
  const { m } = k, { s0, s1, y0, y1 } = h;
  if (k.lod > 0) { m.paint({ s: SURF.glass, c: 0x62686b }).wall(e, s0, s1, y0, y1, 0, 0, o); return; }
  const nx = Math.round((s1 - s0) / 0.2), ny = Math.round((y1 - y0) / 0.2), dx = (s1 - s0) / nx, dy = (y1 - y0) / ny, g = 0.013;
  if (fine) {
    m.paint(JOINT).wall(e, s0, s1, y0, y1, 0, 0, o);
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const a = s0 + i * dx + g, b = a + dx - 2 * g, c = y0 + j * dy + g, d = c + dy - 2 * g, col = shade(0x555c60, 0.85 + 0.3 * hash(i, j, s0));
      m.paint({ s: SURF.glass, c: col });
      const V = (s: number, y: number, u: number, v: number) => { m.col = v > 0 ? shade(col, 1.12) : shade(col, 0.9); return m.v(...at(e, s, y, o + 0.008), e.nx + e.tx * u * 0.12, v * 0.12, e.nz + e.tz * u * 0.12, u, v); };
      m.q(V(a, c, -1, -1), V(b, c, 1, -1), V(b, d, 1, 1), V(a, d, -1, 1));
    }
    return;
  }
  m.paint({ s: SURF.glass, c: 0x565e62 }).wall(e, s0, s1, y0, y1, 0, 0, o);
  m.paint(JOINT);
  for (let i = 1; i < nx; i++) m.wall(e, s0 + i * dx - g, s0 + i * dx + g, y0, y1, 0, 0, o + 0.01);
  for (let j = 1; j < ny; j++) m.wall(e, s0, s1, y0 + j * dy - g, y0 + j * dy + g, 0, 0, o + 0.013);
}

function sash(k: MassSite, e: Edge, h: Hole, o: number) {
  const { m } = k, { s0, s1, y0, y1 } = h, H = y1 - y0, W = s1 - s0;
  m.paint({ s: SURF.glass, c: 0x2c3135 }).wall(e, s0, s1, y0, y1, 0, 0, o);
  if (k.lod > 0) return;
  const bar = (a: number, b: number, c: number, d: number) => m.ebox(e, a, b, c, d, o, o + 0.035);
  const f = 0.05, mid = y0 + H * 0.4;
  m.paint(RUST);
  bar(s0, s0 + f, y0, y1); bar(s1 - f, s1, y0, y1); bar(s0 + f, s1 - f, y1 - f, y1); bar(s0 + f, s1 - f, y0, y0 + f);
  bar(s0 + f, s1 - f, mid - 0.03, mid + 0.03);
  for (let i = 1; i < 4; i++) { const y = mid + ((y1 - mid) * i) / 4; bar(s0 + f, s1 - f, y - 0.015, y + 0.015); }
  for (const t of [0.25, 0.75]) bar(s0 + W * t - 0.015, s0 + W * t + 0.015, y0 + f, mid);
}

function trim(k: MassSite, e: Edge, h: Hole) {
  const { m } = k, back = Math.min(0, h.depth);
  if (!h.depth) {
    m.paint(JOINT);
    for (const [a, b, c, d] of [[h.s0 - 0.04, h.s0, h.y0, h.y1], [h.s1, h.s1 + 0.04, h.y0, h.y1], [h.s0 - 0.04, h.s1 + 0.04, h.y1, h.y1 + 0.04]]) m.relief(e, a, b, c, d, 0.07, true);
  }
  if (h.kind === 'sash') m.paint(SILL).ebox(e, h.s0 - 0.1, h.s1 + 0.1, h.y0 - 0.12, h.y0 + 0.01, back, h.depth ? 0.07 : 0.1);
  else m.paint(JOINT).ebox(e, h.s0 - 0.04, h.s1 + 0.04, h.y0 - 0.06, h.y0 + 0.01, back, h.depth ? 0.035 : 0.07);
}

function walk(k: MassSite, e: Edge, s: number) {
  const P = (a: number, o: number, h: number): P3 => { const [x, z] = pt2(e, a, o); return [x, k.groundY(x, z) + h, z]; };
  k.m.paint({ s: SURF.concrete, c: 0xaaa69e });
  const os: [number, number][] = [[0, 0.03], [0.9, 0.03], [1.4, -0.03]];
  for (let i = 0; i < 2; i++) {
    const [a, ha] = os[i], [b, hb] = os[i + 1];
    k.m.faceTo([P(s - 0.7, a, ha), P(s + 0.7, a, ha), P(s + 0.7, b, hb), P(s - 0.7, b, hb)], 0, 1, 0);
  }
}

export default {
  id: 'osm:way/557571035',
  keepCorrections: true,
  draw(k) {
    if (k.lod === 2) return;
    const { m } = k, base = k.model.base, near = k.lod === 0;
    k.detail.walls.forEach((w, wi) => {
      const { e } = w;
      if (w.ring || !w.runs.length) return;
      const hide = Math.max(...w.runs.map((r) => r.hide));
      if (hide >= k.mass.y1 - 0.1) return;
      const hs = holes(k, w), side = sideOf(e), front = k.mass.part === 0, seed = k.index * 10 + wi;
      if (near) {
        const [dx, dy] = front && side === 'W' ? [0.5, 0.36] : front && side === 'N' ? [0.75, 0.55] : [1.8, 1.4];
        wash(k, e, seed, Math.max(hide, base - 0.4), hs, dx, dy);
      }
      for (const h of hs) {
        if (h.kind === 'door') { walk(k, e, (h.s0 + h.s1) / 2); continue; }
        const o = h.depth ? h.depth + 0.015 : 0.025;
        if (h.kind === 'block') glassBlock(k, e, h, o, side === 'W'); else sash(k, e, h, o);
        if (near) trim(k, e, h);
      }
      if (near) m.paint(COPING).ebox(e, -0.08, e.len + 0.08, k.top - 0.09, k.top + 0.05, -0.32, 0.08);
      if (front && side === 'W') {
        const s = e.len - 0.3;
        m.paint(SPOUT).ebox(e, s - 0.05, s + 0.05, base, k.top - 0.3, 0.05, 0.14, 3);
        if (near) m.ebox(e, s - 0.14, s + 0.14, k.top - 0.45, k.top - 0.15, SKIN, 0.22);
      }
    });
  },
} satisfies Site;
