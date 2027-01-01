import { MODE, SURF, at, edgeAB, type Edge, type MassSite, type P3, type Site } from './_api.ts';

const STEEL = { s: SURF.metal, c: 0x1c1d1e };
const GLASS = { s: SURF.glass, c: 0x23292b };
const FRAME = { s: SURF.metal, c: 0x26282a };
const POST = { s: SURF.plain, c: 0x1f2430 };
const GRAVEL = { s: SURF.gravel, c: 0x857a6c };
const INK = { s: SURF.plain, c: 0xf2f2ee };
const TOP = 5.5, FLOOR = 2.8;
const N = edgeAB([1370.5, 540.6], [1362.2, 540.6]);
const S = edgeAB([1362.2, 553.1], [1370.5, 553.1]);
const MARK = edgeAB([1370.6, 535.4], [1370.1, 535.2]);

const quad = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) =>
  k.m.faceTo([at(e, s0, y0, d), at(e, s1, y0, d), at(e, s1, y1, d), at(e, s0, y1, d)], e.nx, 0, e.nz);

function slot(k: MassSite, s0: number, s1: number, door: boolean) {
  const y = k.model.base, m = k.m, d = -0.13;
  m.paint(GLASS);
  quad(k, N, s0, s1, y - 0.3, y + TOP, d);
  if (k.lod === 2) return;
  m.paint(FRAME);
  const bar = (a: number, b: number, c: number, f: number, o = 0.03) => (k.lod ? quad(k, N, a, b, y + c, y + f, d + o) : m.ebox(N, a, b, y + c, y + f, d - 0.02, d + o));
  bar(s0, s0 + 0.04, -0.3, TOP); bar(s1 - 0.04, s1, -0.3, TOP);
  bar(s0, s1, TOP - 0.05, TOP); bar(s0, s1, -0.3, 0.14, 0.05);
  if (!door) { bar(s0, s1, FLOOR - 0.03, FLOOR + 0.03); return; }
  const head = 2.45, a = s0 + 0.04, b = s1 - 0.04;
  bar(a, a + 0.06, 0, head, 0.05); bar(b - 0.06, b, 0, head, 0.05); bar(a, b, head - 0.06, head, 0.05);
  m.paint({ s: SURF.plain, c: 0x8a8e92 }); bar(s0, s1, head, FLOOR + 0.05, 0.04);
  if (k.lod) return;
  m.paint({ s: SURF.metal, c: 0xc8c6c0 });
  m.ebox(N, a + 0.13, a + 0.165, y + 0.8, y + 1.9, d + 0.09, d + 0.12);
  for (const h of [0.9, 1.75]) m.ebox(N, a + 0.14, a + 0.155, y + h, y + h + 0.03, d + 0.04, d + 0.09);
}

function ground(k: MassSite, z0: number, z1: number, west: (z: number) => number, east: (z: number) => number) {
  if (k.lod === 2) return;
  const nz = Math.max(1, Math.ceil((z1 - z0) / (k.lod ? 5 : 1.5))), nx = k.lod ? 1 : 4;
  const P = (i: number, j: number): P3 => {
    const z = z0 + ((z1 - z0) * j) / nz, a = west(z), x = a + ((east(z) - a) * i) / nx;
    return [x, k.groundY(x, z) + 0.07, z];
  };
  k.m.paint(GRAVEL);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) k.m.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
}

function courts(k: MassSite) {
  const at_ = (x: number) => () => x;
  const west = (z: number) => 1360.0 + 0.35 * Math.sin(z * 0.45), east = (z: number) => 1372.2 - Math.max(0, 534 - z) * 0.22 + 0.35 * Math.sin(z * 0.38 + 1);
  ground(k, 522.0, 537.4, west, east);
  ground(k, 537.4, 540.6, west, at_(1364.2));
  ground(k, 537.4, 540.6, at_(1368.5), east);
  ground(k, 540.6, 553.1, west, at_(1362.2));
  ground(k, 540.6, 553.1, at_(1370.5), east);
  ground(k, 551.9, 553.1, at_(1362.8), at_(1369.9));
  ground(k, 553.1, 557.0, (z) => west(z) + (z - 553.1) * 0.6, (z) => east(z) - (z - 553.1) * 0.6);
}

function rear(k: MassSite) {
  const y = k.model.base, a = 0.68, b = 7.62, d = -1.18, n = 4, w = (b - a) / n;
  const win = { ...k.detail.style.win, frame: 0x1c1d1e };
  for (const [y0, y1] of [[0.1, FLOOR - 0.06], [FLOOR + 0.06, 5.5]]) {
    if (k.lod === 2) k.pane(S, a, b, y + y0, y + y1, d, win, MODE.curtain);
    else for (let i = 0; i < n; i++) k.pane(S, a + i * w, a + (i + 1) * w, y + y0, y + y1, d, win, MODE.curtain);
  }
  k.m.paint(STEEL);
  quad(k, S, a, b, y - 0.5, y + 0.12, d + 0.02);
  quad(k, S, a, b, y + 5.48, y + 5.62, d + 0.02);
  if (k.lod === 2) { quad(k, S, a, b, y + FLOOR - 0.07, y + FLOOR + 0.07, d + 0.02); return; }
  k.m.ebox(S, a, b, y + FLOOR - 0.07, y + FLOOR + 0.07, d, d + 0.06);
  for (let i = 1; i < n; i++) k.m.ebox(S, a + i * w - 0.035, a + i * w + 0.035, y, y + 5.5, d, d + 0.05);
  const r = d + 0.45;
  k.m.ebox(S, a, b, y + FLOOR + 0.95, y + FLOOR + 1.0, r, r + 0.05);
  if (k.lod === 0) for (let i = 0; i <= n; i++) k.m.ebox(S, a + i * w - 0.02, a + i * w + 0.02, y + FLOOR, y + FLOOR + 0.95, r, r + 0.04);
  k.m.ebox(S, a, b, y + FLOOR - 0.06, y + FLOOR + 0.04, d, r + 0.05);
}

const FONT: Record<string, number[][]> = {
  E: [[4, 6, 0, 6, 0, 0, 4, 0], [0, 3, 3, 3]], R: [[0, 0, 0, 6, 4, 6, 4, 3, 0, 3], [2, 3, 4, 0]],
  L: [[0, 6, 0, 0, 4, 0]], A: [[0, 0, 2, 6, 4, 0], [1, 2.5, 3, 2.5]], N: [[0, 0, 0, 6, 4, 0, 4, 6]],
  G: [[4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0, 4, 0, 4, 3, 2, 3]], H: [[0, 0, 0, 6], [4, 0, 4, 6], [0, 3, 4, 3]],
  O: [[1, 0, 0, 1, 0, 5, 1, 6, 3, 6, 4, 5, 4, 1, 3, 0, 1, 0]], U: [[0, 6, 0, 1, 1, 0, 3, 0, 4, 1, 4, 6]],
  S: [[4, 6, 0, 6, 0, 3, 4, 3, 4, 0, 0, 0]],
};

function letters(k: MassSite, text: string, s: number, y: number, u: number) {
  const t = u * 0.5;
  [...text].forEach((ch, i) => {
    for (const line of FONT[ch]) for (let j = 0; j + 3 < line.length; j += 2) {
      const ax = s - line[j + 1] * u, ay = y + (i * 6 + line[j]) * u, bx = s - line[j + 3] * u, by = y + (i * 6 + line[j + 2]) * u;
      const l = Math.hypot(bx - ax, by - ay), dx = ((bx - ax) / l) * t, dy = ((by - ay) / l) * t;
      const P = (x: number, z: number): P3 => at(MARK, x, z, 0.09);
      k.m.faceTo([P(ax - dx - dy, ay - dy + dx), P(bx + dx - dy, by + dy + dx), P(bx + dx + dy, by + dy - dx), P(ax - dx + dy, ay - dy - dx)], MARK.nx, 0, MARK.nz);
    }
  });
}

function post(k: MassSite) {
  const g = k.groundY(1370.35, 535.3);
  k.m.paint(POST).ebox(MARK, 0.08, 0.46, g - 0.4, g + 1.9, -0.08, 0.08, 1);
  if (k.col || k.lod > 0) return;
  k.m.paint(INK);
  letters(k, 'ERLANGER', 0.28, g + 0.62, 0.024);
  letters(k, 'HOUSE', 0.39, g + 1.35, 0.012);
}

export default {
  id: 'osm:way/402081524',
  keepCorrections: true,
  draw(k) {
    if (k.mass.part !== 0) return;
    slot(k, 1.3, 2.0, false);
    slot(k, 6.3, 7.3, true);
    courts(k);
    rear(k);
    post(k);
  },
  collide(k) {
    if (k.mass.part === 0) post(k);
  },
} satisfies Site;
