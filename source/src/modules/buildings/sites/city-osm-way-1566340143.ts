import { SURF, at, type MassSite, type P3, type Site } from './_api.ts';

const ROOF = { s: SURF.shingle, c: 0x6f625b };
const SIDE = { s: SURF.siding, c: 0xc4bfb2 };
const TRIM = { s: SURF.plain, c: 0xcfc9bc };
const TAN = { s: SURF.plain, c: 0xa89478 };
const TANFAR = { s: SURF.plain, c: 0x8c7a62 };
const W = 10.8, L = 27.6, RISE = 2.7, RIDGE = 6.2, BACK = 10.6, MID = 6.6, O = 0.45;

function roof(k: MassSite) {
  const m = k.m, y0 = k.mass.y1;
  const P = (u: number, v: number, h: number): P3 => {
    const a = u / W, b = v / L;
    const nx = 723.7 + 10.8 * a, nz = 25.2 - 0.2 * a, sx = 724.2 + 10.8 * a, sz = 52.8 - 0.1 * a;
    return [nx + (sx - nx) * b, y0 + h, nz + (sz - nz) * b];
  };
  const up = (...p: P3[]) => m.faceTo(p, 0, 1, 0);
  const pitch = RISE / RIDGE, drop = -O * pitch;
  const u0 = -1 - O, u1 = W + 1 + O;
  for (const end of [0, 1]) {
    const V = (v: number) => (end ? L - v : v);
    const dir = end ? 1 : -1;
    m.paint(ROOF);
    up(P(u0, V(-O), drop), P(u1, V(-O), drop), P(u1, V(RIDGE), RISE), P(u0, V(RIDGE), RISE));
    up(P(u0, V(RIDGE), RISE), P(u1, V(RIDGE), RISE), P(u1, V(BACK), 0), P(u0, V(BACK), 0));
    m.paint(SIDE);
    for (const [u, sg] of [[-1, -1], [W + 1, 1]]) {
      m.faceTo([P(u, V(0), 0), P(u, V(RIDGE), RISE), P(u, V(7.4), RISE * (BACK - 7.4) / (BACK - RIDGE)), P(u, V(7.4), 0)], sg, 0, 0);
      m.faceTo([P(u - sg, V(7.4), 0), P(u - sg, V(7.4), RISE * (BACK - 7.4) / (BACK - RIDGE)), P(u - sg, V(BACK), 0)], sg, 0, 0);
      const h = RISE * (BACK - 7.4) / (BACK - RIDGE);
      m.faceTo([P(u, V(7.4), 0), P(u - sg, V(7.4), 0), P(u - sg, V(7.4), h), P(u, V(7.4), h)], 0, 0, -dir);
    }
    if (k.lod < 2 && !k.col) {
      m.paint(TRIM);
      const e = (u: number, h: number) => P(u, V(-O), drop - h);
      m.faceTo([e(u0, 0), e(u1, 0), e(u1, 0.2), e(u0, 0.2)], 0, 0, dir);
      m.faceTo([P(u0, V(-O), drop - 0.06), P(u1, V(-O), drop - 0.06), P(u1, V(RIDGE), RISE - 0.06), P(u0, V(RIDGE), RISE - 0.06)], 0, -1, 0);
      m.faceTo([P(u0, V(RIDGE), RISE - 0.02), P(u1, V(RIDGE), RISE - 0.02), P(u1, V(BACK), -0.02), P(u0, V(BACK), -0.02)], 0, -1, 0);
    }
  }
  m.paint(ROOF);
  const R2 = RISE - 0.1, a = -O, b = W + O;
  up(P(a, RIDGE, -O * R2 / MID), P(MID, RIDGE, R2), P(MID, L - RIDGE, R2), P(a, L - RIDGE, -O * R2 / MID));
  up(P(b, RIDGE, -O * R2 / (W - MID)), P(MID, RIDGE, R2), P(MID, L - RIDGE, R2), P(b, L - RIDGE, -O * R2 / (W - MID)));
  for (const [u, sg] of [[-0.8, -1], [W + 0.8, 1]]) {
    const c = L / 2, hw = 1.7, h = 1.1, inn = u - sg * 4, out = u + sg * 0.3;
    m.paint(SIDE).faceTo([P(u, c - hw, 0), P(u, c + hw, 0), P(u, c, h)], sg, 0, 0);
    m.paint(ROOF);
    for (const s of [-1, 1]) up(P(out, c + s * (hw + 0.2), -0.1), P(out, c, h + 0.03), P(inn, c, h + 0.03), P(inn, c + s * (hw + 0.2), -0.1));
  }
  if (k.lod < 2 && !k.col) {
    m.paint(TRIM);
    for (const [u, sg, r] of [[a, -1, MID], [b, 1, W - MID]] as const) {
      const h = -O * R2 / r;
      m.faceTo([P(u, 7.4, h), P(u, L - 7.4, h), P(u, L - 7.4, h - 0.2), P(u, 7.4, h - 0.2)], sg, 0, 0);
      m.faceTo([P(u, 7.4, h - 0.02), P(u - sg * O, 7.4, -0.02), P(u - sg * O, L - 7.4, -0.02), P(u, L - 7.4, h - 0.02)], 0, -1, 0);
    }
  }
}

function rails(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m;
  for (const w of k.detail.walls) {
    const e = w.e;
    const list = (w.fit?.balconies ?? []).filter((b) => b.kind === 'loggia').map(({ s0, s1, y }) => ({ s0, s1, y }));
    const d = k.doors.find((o) => o.wall === w);
    if (d) {
      m.paint(TAN).ebox(e, d.s - 1.8, d.s + 1.8, k.mass.y0 + 2.7, k.mass.y0 + 3.02, -0.2, 0.03);
      list.push({ s0: d.s - 1.8, s1: d.s - 0.7, y: k.mass.y0 + 0.25 }, { s0: d.s + 0.7, s1: d.s + 1.8, y: k.mass.y0 + 0.25 });
    }
    for (const b of list) {
      const { s0, s1, y } = b, o = -0.1;
      const strip = (a: number, c: number, lo: number, hi: number) =>
        m.faceTo([at(e, a, lo, o), at(e, c, lo, o), at(e, c, hi, o), at(e, a, hi, o)], e.nx, 0, e.nz);
      m.paint(TAN);
      strip(s0, s1, y - 0.25, y);
      if (k.lod === 1 || !k.fine) { m.paint(TANFAR); strip(s0, s1, y + 0.08, y + 1.05); continue; }
      m.ebox(e, s0, s1, y + 0.98, y + 1.08, o - 0.08, o + 0.05);
      strip(s0, s1, y + 0.08, y + 0.18);
      const n = Math.round((s1 - s0) / 0.17), step = (s1 - s0) / n;
      for (let i = 0; i < n; i++) { const c = s0 + (i + 0.5) * step; strip(c - 0.05, c + 0.05, y + 0.18, y + 0.98); }
    }
  }
}

export default { id: 'osm:way/1566340143', keepCorrections: true, draw(k) { roof(k); rails(k); }, collide: roof } satisfies Site;
