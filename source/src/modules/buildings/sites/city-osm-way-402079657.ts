import { SURF, at, edgeAB, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const E = edgeAB([1035.4, -699.8], [1028.3, -701.1]);
const WHITE: Surf = { s: SURF.plain, c: 0xf1f0ea };
const ROOF: Surf = { s: SURF.shingle, c: 0x55525a };
const DECK: Surf = { s: SURF.wood, c: 0x8a8478 };
const LATTICE: Surf = { s: SURF.plain, c: 0x8a877f };
const SHINGLE: Surf = { s: SURF.plain, c: 0xd3d8c6 };

const S1 = 5.2, S2 = 7.0, FRONT = 1.4, BACK = 2.1, EAST = 1.6, END = 7.4;
const P = (s: number, y: number, b: number): P3 => at(E, s, y, -b);
const box = (k: MassSite, s0: number, s1: number, y0: number, y1: number, b0: number, b1: number, open = 0) => {
  const [x, , z] = P((s0 + s1) / 2, 0, (b0 + b1) / 2);
  k.m.box(x, y0, z, s1 - s0, y1 - y0, b1 - b0, E.tx, E.tz, open);
};

function porch(k: MassSite) {
  const d = k.model.doors?.find((q) => q.main);
  if (!d) return;
  const { m } = k, [gx, , gz] = P(3.4, 0, -1), g = k.groundY(gx, gz), y = d.ground + d.rise + 0.03, foot = g - 0.6;
  const top = y + 2.55, eave = top + 0.2, high = eave + 0.6;
  if (k.lod === 2 && !k.col) {
    m.paint(LATTICE).faceTo([P(0, foot, 0), P(S2, foot, 0), P(S2, y, 0), P(0, y, 0)], E.nx, 0, E.nz);
    m.faceTo([P(0, foot, 0), P(0, foot, END), P(0, y, END), P(0, y, 0)], -E.tx, 0, -E.tz);
    m.paint(ROOF).faceTo([P(-0.3, eave, -0.3), P(S2 + 0.2, eave, -0.3), P(S2 + 0.2, high, BACK), P(EAST, high, BACK)], E.nx, 4, E.nz);
    m.faceTo([P(-0.3, eave, -0.3), P(EAST, high, BACK), P(EAST, high, END + 0.2), P(-0.3, eave, END + 0.2)], -E.tx, 3, -E.tz);
    return;
  }
  m.paint(LATTICE);
  box(k, 0, S1, foot, y, 0, BACK, 1);
  box(k, 0, EAST, foot, y, BACK, END, 1);
  box(k, S1, S2, foot, y, 0, FRONT, 1);
  const n = 3, tr = 0.32, a = 2.4, b = 4.4;
  m.paint(DECK);
  if (k.col) {
    m.faceTo([P(a, y, 0), P(b, y, 0), P(b, g, -n * tr), P(a, g, -n * tr)], 0, 1, 0);
  } else {
    m.faceTo([P(0, y + 0.01, 0), P(S1, y + 0.01, 0), P(S1, y + 0.01, BACK), P(0, y + 0.01, BACK)], 0, 1, 0);
    m.faceTo([P(S1, y + 0.01, 0), P(S2, y + 0.01, 0), P(S2, y + 0.01, FRONT), P(S1, y + 0.01, FRONT)], 0, 1, 0);
    m.faceTo([P(0, y + 0.01, BACK), P(EAST, y + 0.01, BACK), P(EAST, y + 0.01, END), P(0, y + 0.01, END)], 0, 1, 0);
    for (let i = 1; i < n; i++) box(k, a, b, foot, y - ((y - g) * i) / n, -i * tr, -(i - 1) * tr, 1);
    walk(k, E, 3.4, (n - 1) * tr, 8.6);
    if (!k.lod) {
      m.paint({ s: SURF.plain, c: 0xdcdad2 });
      const h = Math.min(0.7, y - g), y0 = y - h - 0.05;
      for (let s = 0.1; s < S2 - h; s += 0.25) if (s + h < a || s > b) for (const d of [1, -1]) {
        const u = d > 0 ? s : s + h, v = d > 0 ? s + h : s;
        m.faceTo([P(u, y0, -0.02), P(u + 0.05, y0, -0.02), P(v + 0.05, y0 + h, -0.02), P(v, y0 + h, -0.02)], E.nx, 0, E.nz);
      }
    }
  }
  const posts: [number, number][] = [[0.15, 0.15], [2.3, 0.15], [4.5, 0.15], [6.85, 0.15], [0.15, 2.6], [0.15, 5.0], [0.15, 7.25]];
  m.paint(WHITE);
  for (const [s, q] of posts) {
    box(k, s - 0.08, s + 0.08, y, top, q - 0.08, q + 0.08, 3);
    if (k.col || k.lod) continue;
    box(k, s - 0.11, s + 0.11, y, y + 0.5, q - 0.11, q + 0.11, 1);
    const tri = (p0: P3, p1: P3, p2: P3, nx: number, nz: number) => { m.faceTo([p0, p1, p2], nx, 0, nz); m.faceTo([p0, p1, p2], -nx, 0, -nz); };
    for (const dir of [-1, 1]) {
      if (q < 1 && s + dir * 0.5 > 0) tri(P(s, top, q), P(s + dir * 0.5, top, q), P(s, top - 0.5, q), E.nx, E.nz);
      if (s < 1 && q + dir * 0.5 > 0 && q + dir * 0.5 < END) tri(P(s, top, q), P(s, top, q + dir * 0.5), P(s, top - 0.5, q), E.tx, E.tz);
    }
  }
  if (k.col) return;
  box(k, 0.05, S2, top, eave, 0.05, 0.25, 2);
  box(k, 0.05, 0.25, top, eave, 0.25, END, 2);
  if (!k.lod) {
    for (let s = 0.15; s < S2 - 0.2; s += 0.24) for (const d of [1, -1]) m.faceTo([P(s, top, 0.15), P(s + 0.24, top, 0.15), P(s + 0.12, top - 0.13, 0.15)], E.nx * d, 0, E.nz * d);
  }
  const ov = -0.3;
  const c0 = P(ov, eave, ov), c1 = P(S2 + 0.2, eave, ov), c2 = P(S2 + 0.2, high, BACK), c3 = P(EAST, high, BACK), c4 = P(EAST, high, END + 0.2), c5 = P(ov, eave, END + 0.2);
  m.paint(ROOF).faceTo([c0, c1, c2, c3], E.nx, 4, E.nz);
  m.faceTo([c0, c3, c4, c5], -E.tx, 3, -E.tz);
  m.paint(WHITE).faceTo([c1, c2, P(S2 + 0.2, eave, BACK)], E.tx, 0, E.tz);
  m.faceTo([c5, c4, P(EAST, eave, END + 0.2)], -E.nx, 0, -E.nz);
  m.faceTo([c0, c1, P(S2 + 0.2, eave, BACK), P(ov, eave, BACK)], 0, -1, 0);
  m.faceTo([P(ov, eave, BACK), P(EAST, eave, BACK), P(EAST, eave, END + 0.2), c5], 0, -1, 0);
  m.wall(E, ov, S2 + 0.2, eave - 0.14, eave, 0, 0, -ov);
  m.faceTo([c0, c5, P(ov, eave - 0.14, END + 0.2), P(ov, eave - 0.14, ov)], -E.tx, 0, -E.tz);
}

function walk(k: MassSite, e: Edge, s: number, o0: number, o1: number, w = 1.3) {
  if (k.col || k.lod === 2 || o1 - o0 < 0.5) return;
  const n = k.lod ? 1 : Math.ceil((o1 - o0) / 2);
  const q = (i: number, d: number): P3 => { const p = at(e, s + d, 0, o0 + ((o1 - o0) * i) / n); p[1] = k.groundY(p[0], p[2]) + 0.07; return p; };
  k.m.paint({ s: SURF.concrete, c: 0xa8a59e });
  for (let i = 0; i < n; i++) k.m.faceTo([q(i, -w / 2), q(i, w / 2), q(i + 1, w / 2), q(i + 1, -w / 2)], 0, 1, 0);
}

function corners(k: MassSite, e: Edge, y0: number, y1: number) {
  k.m.paint(WHITE);
  k.m.relief(e, 0, 0.16, y0, y1, 0.03, true);
  k.m.relief(e, e.len - 0.16, e.len, y0, y1, 0.03, true);
}

function courses(k: MassSite) {
  for (const { end } of k.detail.gables ?? []) {
    const { e, s0, s1, base, top } = end;
    if (e.nz > -0.5) continue;
    const half = (s1 - s0) / 2, c = s0 + half, w = (h: number) => half * (1 - h / (top - base)) - 0.12;
    const strip = (h0: number, h1: number, col: number, gap: number) => {
      k.m.paint({ s: SURF.plain, c: col });
      const q = (l0: number, r0: number, r1: number, l1: number) => k.m.faceTo([at(e, l0, base + h0, 0.03), at(e, r0, base + h0, 0.03), at(e, r1, base + h1, 0.03), at(e, l1, base + h1, 0.03)], e.nx, 0, e.nz);
      if (!gap) q(c - w(h0), c + w(h0), c + w(h1), c - w(h1));
      else { q(c - w(h0), c - gap, c - gap, c - w(h1)); q(c + gap, c + w(h0), c + w(h1), c + gap); }
    };
    strip(0.15, 0.8, 0xe8dcae, 0);
    strip(0.8, 1.8, 0xe6bc98, 0.55);
    strip(1.8, 2.6, 0xe3b4a8, 0);
    k.m.paint(WHITE).relief(e, s0, s1, base - 0.1, base + 0.15, 0.12);
  }
}

function cap(k: MassSite) {
  const { m } = k, y = k.mass.y1, ov = 0.35, rise = 3.7, c = 3.4, mid = BACK + 1.8, h = 1.8 + ov;
  const apex = P(c, y + rise, mid);
  const ring: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const C = (i: number, dy = 0) => P(c + ring[i & 3][0] * h, y + dy, mid + ring[i & 3][1] * h);
  m.paint(ROOF);
  for (let i = 0; i < 4; i++) {
    const a = C(i), b = C(i + 1), o = P(c, y, mid);
    m.faceTo([a, b, apex], (a[0] + b[0]) / 2 - o[0], 1, (a[2] + b[2]) / 2 - o[2]);
  }
  if (k.col || k.lod === 2) return;
  m.paint(WHITE).faceTo([C(0), C(1), C(2), C(3)], 0, -1, 0);
  for (const w of k.detail.walls) {
    const e = w.e, s = e.len / 2;
    m.paint(WHITE).wall(e, -ov, e.len + ov, y - 0.16, y + 0.02, 0, 0, ov);
    m.relief(e, 0, e.len, y - 0.3, y, 0.04, true);
    if (!(e.nz < -0.5 || e.nx > 0.5)) continue;
    const g = 1.0, b = y + 0.12, t = y + 1.25, o = ov + 0.02, back = -0.9;
    m.paint(SHINGLE).faceTo([at(e, s - g, b, o), at(e, s + g, b, o), at(e, s, t, o)], e.nx, 0, e.nz);
    m.paint(ROOF);
    for (const d of [-1, 1]) m.faceTo([at(e, s + d * (g + 0.12), b - 0.08, o + 0.12), at(e, s, t + 0.06, o + 0.12), at(e, s, t + 0.06, back), at(e, s + d * (g + 0.12), b - 0.08, back)], e.tx * d, 1, e.tz * d);
    m.paint(WHITE).relief(e, s - g, s + g, b - 0.12, b, ov + 0.06, true);
    if (k.lod) continue;
    for (const d of [-1, 1]) m.beam(at(e, s + d * (g + 0.1), b - 0.1, o + 0.12), at(e, s, t + 0.02, o + 0.12), 0.1);
    for (const d of [-0.7, 0, 0.7]) m.relief(e, s + d - 0.05, s + d + 0.05, y - 0.45, b - 0.12, ov);
  }
}

function upper(k: MassSite) {
  const { m } = k, y = k.model.base + 3.75, top = y + 2.15, a = 0.1, b0 = 6.3, b1 = 8.9;
  m.paint(WHITE);
  box(k, a, EAST, y - 0.2, y, b0, b1, 0);
  box(k, a, a + 0.08, y, y + 0.9, b0, b1, 1);
  box(k, a, EAST, y, y + 0.9, b0, b0 + 0.08, 1);
  for (const q of [b0, b1 - 0.14]) box(k, a, a + 0.14, y, top, q, q + 0.14, 3);
  const c = (b0 + b1) / 2, pk = top + 0.9;
  m.faceTo([P(a, top, b0), P(a, top, b1), P(a, pk, c)], -E.tx, 0, -E.tz);
  m.faceTo([P(a, top, b0), P(EAST, top, b0), P(EAST, top, b1), P(a, top, b1)], 0, -1, 0);
  m.paint(ROOF);
  for (const [q, d] of [[b0 - 0.25, 1], [b1 + 0.25, -1]]) m.faceTo([P(a - 0.25, top - 0.15, q), P(EAST + 0.6, top - 0.15, q), P(EAST + 1.2, pk + 0.05, c), P(a - 0.25, pk + 0.05, c)], E.nx * d, 1.5, E.nz * d);
}

function drops(k: MassSite, wins: ReturnType<typeof D.windows>, foot: number) {
  k.m.paint(WHITE);
  for (const o of wins) if (o.y0 - foot > 0.15) for (const s of [o.s0 - 0.13, o.s1]) k.m.relief(o.wall.e, s, s + 0.13, foot, o.y0, 0.03, true);
}

function transom(k: MassSite, o: ReturnType<typeof D.windows>[number]) {
  const { m } = k, e = o.wall.e, y0 = o.y1 + 0.12, y1 = y0 + 0.32, n = 8, w = (o.s1 - o.s0) / n;
  m.paint(WHITE).relief(e, o.s0 - 0.13, o.s1 + 0.13, o.y1, y1 + 0.12, 0.04, true);
  const cols = [0x5d7a8c, 0xb08a4a, 0x6f8a5c, 0xa65a4a];
  for (let i = 0; i < n; i++) m.paint({ s: SURF.plain, c: cols[Math.min(i, n - 1 - i)] }).wall(e, o.s0 + i * w, o.s0 + (i + 1) * w, y0, y1, 0, 0, 0.05);
}

function build(k: MassSite) {
  const part = k.mass.part, b = k.model.base;
  if (part === 1) {
    porch(k);
    cap(k);
    if (k.lod === 2 && !k.col) return;
    if (!k.col) upper(k);
    D.entrance(k, D.mainDoor(k), { kind: 'casing', head: 'plain', width: 0.14, color: WHITE });
  }
  if (k.col || part === 4 || k.lod === 2) return;
  const walls = D.outerWalls(k).filter((w) => w.e.nz < 0.5), wins = D.windows(k, walls);
  if (part === 5) {
    const big = wins.find((o) => o.s1 - o.s0 > 1.3);
    D.surround(k, wins.filter((o) => o !== big), { head: 'cap', casing: 0.13, apron: true, color: WHITE });
    if (big) {
      D.surround(k, [big], { head: false, casing: 0.13, apron: true, color: WHITE });
      transom(k, big);
    }
  } else if (!k.lod) D.surround(k, wins, { head: 'cap', casing: 0.13, apron: part < 2, color: WHITE });
  if (part === 0) {
    courses(k);
    drops(k, wins, k.mass.y0);
    k.m.paint(WHITE);
    for (const w of walls) k.m.relief(w.e, 0, w.e.len, k.mass.y0 - 0.08, k.mass.y0 + 0.14, 0.05, true);
  }
  if (part === 1) drops(k, wins.filter((o) => o.y0 < b + 6), b + 3.5);
  if (part === 1 || part === 3) D.course(k, walls, { y: b + 3.45, h: 0.2, d: 0.04, color: WHITE });
  if (part !== 1 && part !== 5) D.eaves(k, walls, { frieze: 0.25, color: WHITE });
  if (!k.lod) for (const w of walls) corners(k, w.e, Math.max(b + 0.6, k.mass.y0, w.runs[0]?.hide ?? -Infinity), k.mass.y1 - 0.25);
}

export default {
  id: 'osm:way/402079657',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSteps: true }); },
  draw: build,
  collide: build,
} satisfies Site;
