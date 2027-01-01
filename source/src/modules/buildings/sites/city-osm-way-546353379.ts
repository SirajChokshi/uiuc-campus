import { SURF, at, edgeAB, mixc, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const BLOCK = paint(0xe4e3dc, SURF.block_split);
const RED = 0xb3202a;
const DARK = paint(0x26282a, SURF.metal);
const YELLOW = paint(0xe8c400);
const LAMP = paint(0xf4f6ff, SURF.lamp);
const STEEL = paint(0x6d7175, SURF.metal);

const F = edgeAB([-631.9, -948.1], [-653.2, -948.1]);
const DEPTH = 9.4, CLEAR = 3.3, TOP = 5.3;
const BAYS: [number, number][] = [[9.9, 13.1], [13.7, 16.9], [17.5, 20.7]];
const PIERS: [number, number][] = [[13.1, 13.7], [16.9, 17.5]];

type Q = [number, number, number];
function quad(k: MassSite, e: Edge, q: Q[], n: Q) {
  k.m.faceTo(q.map(([s, y, o]) => at(e, s, y, o)), e.tx * n[0] + e.nx * n[2], n[1], e.tz * n[0] + e.nz * n[2]);
}
const front = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number, d = 1) =>
  quad(k, e, [[a, y0, o], [b, y0, o], [b, y1, o], [a, y1, o]], [0, 0, d]);
const flat = (k: MassSite, e: Edge, a: number, b: number, y: number, o0: number, o1: number, d = 1) =>
  quad(k, e, [[a, y, o0], [b, y, o0], [b, y, o1], [a, y, o1]], [0, d, 0]);
const cheek = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, d: number) =>
  quad(k, e, [[s, y0, o0], [s, y0, o1], [s, y1, o1], [s, y1, o0]], [d, 0, 0]);
const ground = (k: MassSite, s: number, o: number) => k.groundY(...pt2(F, s, o));

function solid(k: MassSite, a: number, b: number, y0: number, y1: number, o0: number, o1: number, open = 0) {
  const [x, z] = pt2(F, (a + b) / 2, (o0 + o1) / 2);
  k.m.box(x, y0, z, b - a, y1 - y0, o1 - o0, F.tx, F.tz, open);
}

function piers(k: MassSite) {
  const y = k.model.base;
  k.m.paint(BLOCK);
  for (const [a, b] of PIERS) for (const o of [0, -DEPTH + 0.45]) solid(k, a, b, y - 0.6, y + CLEAR, o - 0.45, o, 3);
}

function parapet(k: MassSite, e: Edge) {
  const y = k.model.base, m = k.m, a = y + 4.95, b = y + TOP;
  m.paint(paint(RED, SURF.metal_corrugated));
  m.wall(e, -0.05, e.len + 0.05, a, b, 0, a, 0.05);
  m.paint(paint(0x8a8a86, SURF.metal));
  front(k, e, 0.2, e.len - 0.2, a, b, -0.2, -1);
  flat(k, e, -0.05, e.len + 0.05, b, -0.2, 0.05);
}

function fascia(k: MassSite) {
  const y = k.model.base, m = k.m;
  const runs: [Edge, number][] = [
    [F, CLEAR], [edgeAB([-653.2, -948.1], [-653.2, -938.7]), CLEAR], [edgeAB([-653.2, -938.7], [-637.7, -938.7]), CLEAR],
    [edgeAB([-637.7, -938.7], [-637.7, -935]), CLEAR], [edgeAB([-637.7, -935], [-631.9, -935]), 2.7], [edgeAB([-631.9, -935], [-631.9, -948.1]), 2.7],
  ];
  for (const [e, lo] of runs) {
    parapet(k, e);
    if (k.lod === 2) continue;
    m.paint(paint(shade(RED, 0.82), SURF.metal));
    m.relief(e, -0.1, e.len + 0.1, y + TOP - 0.1, y + TOP + 0.04, 0.1, k.lod > 0);
    if (k.lod === 0) m.relief(e, -0.08, e.len + 0.08, y + lo - 0.04, y + lo + 0.05, 0.08);
  }
}

function lobby(k: MassSite) {
  const y = k.model.base, m = k.m, a = 0, b = 9.3, d = 0.6, y0 = y + 2.58, y1 = y + 3.05, y2 = y + 3.72;
  m.paint(YELLOW); solid(k, a, b, y0, y1, 0, d);
  m.paint(paint(0x8d8b86));
  flat(k, F, a, b, y0 - 0.01, 0, d, -1);
  m.paint(paint(0xbc2632));
  quad(k, F, [[a, y1, d], [b, y1, d], [b, y2, 0.04], [a, y2, 0.04]], [0, 1, 1]);
  for (const [s, n] of [[a, -1], [b, 1]]) quad(k, F, [[s, y1, 0], [s, y1, d], [s, y2, 0.04], [s, y2, 0]], [n, 0, 0]);
  if (k.lod > 0) return;
  const door = k.doors.find((o) => o.main);
  const c = door?.s ?? 4.6, hw = (door?.w ?? 1.1) / 2, head = y + 2.5, sill = y + 0.9;
  m.paint(DARK);
  m.relief(F, 1.2, 8.0, head - 0.02, y0, 0.2);
  for (const [p, q] of [[1.2, c - hw - 0.1], [c + hw + 0.1, 8.0]]) {
    m.relief(F, p, q, sill - 0.08, sill + 0.03, 0.14);
    m.relief(F, p - 0.04, p + 0.08, sill, head, 0.1);
    m.relief(F, q - 0.08, q + 0.04, sill, head, 0.1);
  }
  m.relief(F, c - hw - 0.16, c - hw, y - 0.1, head, 0.2);
  m.relief(F, c + hw, c + hw + 0.16, y - 0.1, head, 0.2);
  m.relief(F, c - hw, c + hw, y + 1.0, y + 1.08, 0.16);
  m.paint(LAMP);
  for (const s of [2.2, 7.0]) flat(k, F, s - 0.3, s + 0.3, y0 - 0.02, 0.2, 0.4, -1);
}

function grid(k: MassSite, a: number, b: number, y0: number, y1: number, o: number) {
  const m = k.m, t = 0.05;
  const bar = (p: number, q: number, lo: number, hi: number, d: number) => {
    front(k, F, p, q, lo, hi, o + d, 1); front(k, F, p, q, lo, hi, o - d, -1);
  };
  const rows = Math.max(1, Math.round((y1 - y0) / 0.55)), cols = 4, rh = (y1 - y0) / rows;
  m.paint(DARK); solid(k, a, b, y0 - 0.06, y1, o - 0.04, o + 0.04, 2);
  const cw = (b - a) / cols;
  for (let i = 0; i < rows; i++) {
    m.paint(paint(mixc(0x46515a, 0x76838c, rows > 1 ? i / (rows - 1) : 0.7), SURF.metal));
    const lo = y0 + i * rh + t, hi = y0 + (i + 1) * rh - t;
    if (k.lod > 0) { bar(a + t, b - t, lo, hi, 0.07); continue; }
    for (let j = 0; j < cols; j++) bar(a + j * cw + t, a + (j + 1) * cw - t, lo, hi, 0.055);
  }
  if (k.lod > 0) { m.paint(DARK); for (let j = 1; j < cols; j++) bar(a + j * cw - t, a + j * cw + t, y0, y1, 0.1); }
}

function raised(k: MassSite, a: number, b: number, y: number, o0: number, o1: number) {
  const m = k.m;
  m.paint(paint(0x4a5156, SURF.metal));
  flat(k, F, a + 0.05, b - 0.05, y, o0, o1, -1);
  if (k.lod > 0) return;
  m.paint(DARK);
  for (let i = 0; i <= 4; i++) { const o = o0 + ((o1 - o0) * i) / 4; flat(k, F, a + 0.05, b - 0.05, y - 0.015, o - 0.05, o + 0.05, -1); }
  for (let i = 1; i < 4; i++) { const s = a + ((b - a) * i) / 4; flat(k, F, s - 0.05, s + 0.05, y - 0.015, o0, o1, -1); }
  m.paint(STEEL);
  for (const s of [a + 0.04, b - 0.04]) solid(k, s - 0.04, s + 0.04, y - 0.06, y + 0.02, o0, o1);
}

function checker(k: MassSite, e: Edge, a: number, b: number, y: number, o: number) {
  const n = Math.round((b - a) / 0.15), w = (b - a) / n;
  k.m.paint(paint(0xc4c4c0)); front(k, e, a, b, y, y + 0.3, o);
  k.m.paint(paint(0x2a2a2c));
  for (let i = 0; i < n; i++) { const h = y + (i % 2) * 0.15; front(k, e, a + i * w, a + (i + 1) * w, h, h + 0.15, o + 0.01); }
}

function hall(k: MassSite) {
  const y = k.model.base, m = k.m, ceil = y + CLEAR, near = k.lod === 0;
  m.paint(paint(0x77756f, SURF.concrete));
  const N = near ? 6 : 2, P = (i: number, j: number): P3 => {
    const [x, z] = pt2(F, 9.9 + (10.8 * i) / N, (-DEPTH * j) / N);
    return [x, k.groundY(x, z) + 0.07, z];
  };
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) m.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
  m.paint(paint(0x747678));
  flat(k, F, 9.9, 20.7, ceil - 0.02, -DEPTH, 0, -1);

  const E = edgeAB(pt2(F, 9.9, 0), pt2(F, 9.9, -DEPTH)), W = edgeAB(pt2(F, 20.7, -DEPTH), pt2(F, 20.7, 0));
  for (const e of [E, W]) {
    m.paint(paint(0x939696, SURF.block)); front(k, e, 0.45, DEPTH - 0.45, y - 0.5, ceil, 0.02);
    m.paint(paint(0x66686a, SURF.block)); front(k, e, 0.45, DEPTH - 0.45, y - 0.5, y + 1.0, 0.03);
  }
  m.paint(BLOCK);
  cheek(k, F, 9.92, y - 0.6, ceil, -0.45, 0, 1); cheek(k, F, 9.92, y - 0.6, ceil, -DEPTH, -DEPTH + 0.45, 1);
  cheek(k, F, 20.68, y - 0.6, ceil, -0.45, 0, -1); cheek(k, F, 20.68, y - 0.6, ceil, -DEPTH, -DEPTH + 0.45, -1);

  BAYS.forEach(([a, b], i) => {
    const c = (a + b) / 2, g = ground(k, c, -DEPTH + 0.3);
    m.paint(DARK);
    solid(k, a, b, ceil - 0.14, ceil, -0.5, -0.1);
    solid(k, a, b, ceil - 0.14, ceil, -DEPTH + 0.1, -DEPTH + 0.5);
    if (i === 0) grid(k, a, b, ceil - 0.7, ceil - 0.14, -0.3);
    raised(k, a, b, ceil - 0.14, -3.3, -0.5);
    if (i === 0) {
      grid(k, a, b, ceil - 0.7, ceil - 0.14, -DEPTH + 0.3);
      raised(k, a, b, ceil - 0.14, -DEPTH + 0.5, -DEPTH + 3.2);
    } else {
      grid(k, a, b, g + 0.6, ceil - 0.14, -DEPTH + 0.3);
      m.paint(paint(0x3a3d40, SURF.metal)); solid(k, a, b, g - 0.3, g + 0.6, -DEPTH + 0.27, -DEPTH + 0.33, 1);
    }
    m.paint(LAMP);
    for (const o of i === 0 ? [-4.1, -5.4] : [-4.3, -7.0]) flat(k, F, c - 0.9, c + 0.9, ceil - 0.06, o - 0.1, o + 0.1, -1);
    if (!near) return;
    m.paint(STEEL);
    for (const s of [a + 0.05, b - 0.05]) for (const o of [-0.52, -DEPTH + 0.52]) solid(k, s - 0.05, s + 0.05, y - 0.3, ceil - 0.12, o - 0.05, o + 0.05, 3);
    const f = (s: number, o: number, h = 0.09): P3 => { const [x, z] = pt2(F, s, o); return [x, k.groundY(x, z) + h, z]; };
    const strip = (p: number, q: number, h: number) => {
      for (let j = 0; j < 3; j++) { const o0 = -2.2 - j * 1.7, o1 = o0 - 1.7; m.faceTo([f(p, o0, h), f(q, o0, h), f(q, o1, h), f(p, o1, h)], 0, 1, 0); }
    };
    m.paint(paint(0x1d1e20)); strip(c - 0.45, c + 0.45, 0.1);
    m.paint(paint(0xc9a227)); strip(c - 0.58, c - 0.48, 0.1); strip(c + 0.48, c + 0.58, 0.1);
  });

  m.paint(DARK);
  for (const [o, d] of [[0.02, 1], [-DEPTH - 0.02, -1]] as [number, number][]) {
    front(k, F, 9.78, 9.92, y - 0.3, ceil, o, d); front(k, F, 13.1, 13.24, y - 0.3, ceil, o, d);
  }
  const g = ground(k, 20.4, -4.7);
  m.paint(paint(0x3a3d40, SURF.metal));
  m.ebox(W, 1.4, 8.0, g, g + 2.0, 0.03, 0.1, 3);
  if (!near) {
    m.paint(paint(0x7a6a58)); m.ebox(W, 1.4, 8.0, g, g + 1.9, 0.1, 0.5, 1);
    return;
  }
  const stock = [0x9a7c58, 0x3a5478, 0x8e3a34, 0xb09a48, 0xb8b8b2, 0x4a6a52, 0x7a6048];
  for (let r = 0; r < 4; r++) {
    const h = g + 0.25 + r * 0.45;
    m.paint(STEEL).ebox(W, 1.4, 8.0, h, h + 0.04, 0.1, 0.55);
    let s = 1.5, n = r * 3;
    while (s < 7.6) {
      const w = 0.42 + ((n * 7) % 4) * 0.14, t = 0.22 + ((n * 5) % 3) * 0.06;
      m.paint(paint(stock[(n * 3 + r) % stock.length])).ebox(W, s, s + w, h + 0.04, h + 0.04 + t, 0.15, 0.48, 1);
      s += w + 0.08 + ((n * 11) % 3) * 0.08; n++;
    }
  }
  checker(k, W, 1.4, 8.0, y + 2.5, 0.04);
  checker(k, E, 3.4, 8.2, y + 2.6, 0.04);

  const ge = ground(k, 10.2, -5.5);
  m.paint(paint(0x9c2a26, SURF.metal)).ebox(E, 3.4, 5.4, ge - 0.2, ge + 0.95, 0.03, 0.5);
  m.paint(paint(0x2f4f7a, SURF.metal)).ebox(E, 6.6, 8.2, ge - 0.2, ge + 1.8, 0.03, 0.45);
  m.paint(paint(0x55585a, SURF.metal)).ebox(E, 3.4, 5.4, ge + 1.3, ge + 2.2, 0.03, 0.08, 3);

  PIERS.forEach(([a, b], i) => {
    const c = (a + b) / 2, o = i ? -5.6 : -4.2, h = ground(k, c, o);
    m.paint(paint(i ? 0x2c4f86 : 0x8e2420, SURF.metal)); solid(k, c - 0.28, c + 0.28, h + 0.15, h + 1.05, o - 0.45, o + 0.45, 0);
    m.paint(DARK); solid(k, c - 0.22, c + 0.22, h, h + 0.15, o - 0.38, o + 0.38, 3);
    m.paint(STEEL);
    for (let r = 0; r < 4; r++) solid(k, c - 0.29, c + 0.29, h + 0.35 + r * 0.17, h + 0.38 + r * 0.17, o - 0.35, o + 0.35, 3);
  });

  for (const [a, b] of PIERS) {
    const c = (a + b) / 2;
    m.paint(paint(0xe6c83a)); front(k, F, c - 0.18, c + 0.18, y + 1.25, y + 1.8, 0.015);
    m.paint(paint(0x222222)); front(k, F, c - 0.1, c + 0.1, y + 1.45, y + 1.65, 0.025);
  }
  m.paint(paint(0xf0efe8)); front(k, F, 20.78, 21.22, y + 1.3, y + 1.75, 0.015);
  const [dx, dz] = pt2(F, 10.25, -3.0), dh = k.groundY(dx, dz);
  m.paint(paint(0xb08a24, SURF.metal)).cyl(dx, dh, dz, 0.26, 0.26, 0.95, 8);
  m.paint(DARK).cyl(dx, dh + 0.95, dz, 0.06, 0.06, 0.3, 6);
  m.cyl(dx, dh + 1.25, dz, 0.08, 0.3, 0.18, 8);
  for (const [a, b] of PIERS) {
    const c = (a + b) / 2, [x, z] = pt2(F, c, -7.4), h = k.groundY(x, z);
    m.paint(paint(0x2e4a6e, SURF.metal)).cyl(x, h, z, 0.28, 0.28, 0.9, 8);
    m.paint(STEEL).cyl(x, h + 0.9, z, 0.05, 0.05, 0.45, 6);
    m.paint(paint(0xb08a24, SURF.metal)); solid(k, c - 0.16, c + 0.16, ceil - 0.75, ceil - 0.35, -7.6, -7.2);
    m.paint(DARK); solid(k, c - 0.02, c + 0.02, h + 1.5, ceil, -7.42, -7.38, 3);
  }
}

export default {
  id: 'osm:way/546353379',
  keepCorrections: true,
  draw(k) {
    if (k.mass.part !== 0) return;
    piers(k);
    fascia(k);
    if (k.lod === 2) {
      const y = k.model.base;
      k.m.paint(YELLOW); solid(k, 0, 9.3, y + 2.58, y + 3.05, 0, 0.6);
      k.m.paint(paint(0xbc2632));
      quad(k, F, [[0, y + 3.05, 0.6], [9.3, y + 3.05, 0.6], [9.3, y + 3.72, 0.04], [0, y + 3.72, 0.04]], [0, 1, 1]);
      return;
    }
    lobby(k); hall(k);
  },
  collide(k) {
    if (k.mass.part !== 0) return;
    piers(k);
    const y = k.model.base;
    solid(k, 20.15, 20.7, y - 0.5, y + 2, -8.0, -1.4, 3);
    for (const [a, b] of BAYS.slice(1)) solid(k, a, b, y - 0.5, y + CLEAR, -DEPTH + 0.25, -DEPTH + 0.35, 3);
  },
} satisfies Site;
