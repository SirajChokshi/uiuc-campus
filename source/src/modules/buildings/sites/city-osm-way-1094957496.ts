import { SURF, at, type Edge, type MassSite, type P3, type Site, type Surf, type Win } from './_api.ts';

const RED: Surf = { s: SURF.plain, c: 0xa8302e };
const CLOTH: Surf = { s: SURF.plain, c: 0xb83a40 };
const DARK: Surf = { s: SURF.plain, c: 0x3a3030 };
const TILE: Surf = { s: SURF.plain, c: 0x9c4a44 };

type Q = [number, number, number];
function poly(k: MassSite, e: Edge, q: Q[], ds = 0, dy = 0, dout = 1) {
  k.m.faceTo(q.map(([s, y, o]): P3 => at(e, s, y, o)), e.tx * ds + e.nx * dout, dy, e.tz * ds + e.nz * dout);
}
function strip(k: MassSite, e: Edge, s0: number, y0: number, s1: number, y1: number, w: number, o: number) {
  const l = Math.hypot(s1 - s0, y1 - y0), ds = (-(y1 - y0) / l) * w / 2, dy = ((s1 - s0) / l) * w / 2;
  poly(k, e, [[s0 - ds, y0 - dy, o], [s1 - ds, y1 - dy, o], [s1 + ds, y1 + dy, o], [s0 + ds, y0 + dy, o]]);
}

function rake(k: MassSite, e: Edge, eave: number, peak: number, d: number) {
  const { m } = k, c = e.len / 2, t = 0.55, sl = (peak - eave) / c, drop = t * Math.hypot(1, sl) * 0.8;
  m.paint(k.detail.style.wall);
  for (const g of [-1, 1]) {
    const out = c + g * (c + 0.2), inn = c + g * (c - t);
    const A: [number, number] = [out, eave - 0.2 * sl + 0.15], B: [number, number] = [c, peak + 0.15], C: [number, number] = [c, peak + 0.15 - drop], D: [number, number] = [inn, eave - 0.2 * sl + 0.15 + (t + 0.2) * sl - drop];
    const E: [number, number] = [out, eave - 0.5], F: [number, number] = [inn, eave - 0.5];
    poly(k, e, [[A[0], A[1], d], [B[0], B[1], d], [C[0], C[1], d], [D[0], D[1], d]]);
    poly(k, e, [[E[0], E[1], d], [F[0], F[1], d], [D[0], D[1], d], [A[0], A[1], d]]);
    if (k.lod === 2) continue;
    poly(k, e, [[A[0], A[1], -0.3], [B[0], B[1], -0.3], [B[0], B[1], d], [A[0], A[1], d]], g, 1, 0);
    poly(k, e, [[C[0], C[1], 0], [D[0], D[1], 0], [D[0], D[1], d], [C[0], C[1], d]], -g, -1, 0);
    if (k.lod) continue;
    poly(k, e, [[E[0], E[1], -0.3], [A[0], A[1], -0.3], [A[0], A[1], d], [E[0], E[1], d]], g, 0, 0);
    poly(k, e, [[E[0], E[1], 0], [F[0], F[1], 0], [F[0], F[1], d], [E[0], E[1], d]], 0, -1, 0);
  }
}

function north(k: MassSite) {
  const w = k.detail.walls.find((x) => x.e.nz < -0.9);
  if (!w) return;
  const { m } = k, e = w.e, y = k.mass.y0, eave = k.mass.y1, peak = k.detail.roof.top, c = e.len / 2, t = 0.55;
  rake(k, e, eave, peak, 0.3);
  m.paint(k.detail.style.wall);
  for (const [a, b] of [[-0.2, t], [e.len - t, e.len + 0.2]]) {
    if (k.lod < 2) m.relief(e, a, b, y - 0.3, eave - 0.5, 0.25);
  }
  if (k.lod === 2) return;
  m.paint(RED);
  for (const [a, b] of [[-0.22, t + 0.02], [e.len - t - 0.02, e.len + 0.22]]) m.relief(e, a, b, y + 3.4, y + 4.0, 0.28, true);
  const o = 0.03, sl = (peak - eave) / c, top = (s: number) => eave + (c - Math.abs(s - c)) * sl - 0.3;
  strip(k, e, c, y + 0.2, c, y + 3.05, 0.13, o);
  for (const g of [-1, 1]) {
    const s = c + g * 0.75;
    strip(k, e, s, y + 0.2, s, top(s), 0.12, o);
    strip(k, e, c, y + 3.0, c + g * (c - t), y + 3.0 + (c - t) * 0.9, 0.13, o);
  }
  for (const h of [1.2, 2.3]) strip(k, e, t, y + h, e.len - t, y + h, 0.1, o);
  strip(k, e, t, eave, e.len - t, eave, 0.16, o + 0.01);
  m.paint(k.detail.style.wall).wall(e, t, e.len - t, y - 0.2, y + 0.25, 0, 0, 0.05);
}

function west(k: MassSite) {
  const w = k.detail.walls.find((x) => x.e.nx < -0.9);
  if (!w) return;
  const { m } = k, e = w.e, eave = k.mass.y1, peak = k.detail.roof.top, c = e.len / 2, t = 0.55, base = k.model.base + 5.05;
  const gw = e.len - 2 * t, gh = eave - base + 0.1, b = k.model.detail![0].style.win;
  const win: Win = { ...b, mode: 1, floorH: gh + 0.4, w: gw, h: gh, sill: 0.2, recess: 0.03, cols: 1, rows: 1, barred: true, trimBits: 0, frame: RED.c, group: 1, uneven: 0, lift: 0.9 };
  m.paint(RED, k.kit.id('arby2310w', win), gw + 0.4).wall(e, t, e.len - t, base, base + gh, 0.2, 0.2, 0.04);
  rake(k, e, eave, peak, 0.3);
  m.paint(k.detail.style.wall);
  if (k.lod === 2) return;
  for (const [a, bb] of [[-0.2, t], [e.len - t, e.len + 0.2]]) m.relief(e, a, bb, base, eave - 0.5, 0.3);
  m.paint(RED);
  strip(k, e, c, base, c, eave - 0.2, 0.12, 0.07);
  for (const g of [-1, 1]) {
    strip(k, e, c, eave - 0.25, c + g * 1.05, eave + 0.8, 0.12, 0.07);
    strip(k, e, c + g * 0.75, base, c + g * 0.75, eave, 0.1, 0.07);
  }
  strip(k, e, t, eave, e.len - t, eave, 0.12, 0.07);
}

function body(k: MassSite) {
  if (k.lod === 2) return;
  const { m } = k, y = k.mass.y0;
  for (const w of k.detail.walls) {
    const e = w.e;
    if (w.ring || w.taken.length || w.runs.every((r) => r.hide > y + 1)) continue;
    const front = e.nx < -0.5 || e.nz < -0.5;
    if (e.nz < -0.9 && e.len > 3) {
      const a = 0.45, b = e.len - 0.45, hi = y + 3.3, lo = y + 2.7, d = 0.9;
      m.paint(CLOTH);
      poly(k, e, [[a, hi, 0], [b, hi, 0], [b, lo, d], [a, lo, d]], 0, 1, 0.6);
      m.wall(e, a, b, lo - 0.2, lo, 0, 0, d);
      poly(k, e, [[a, hi - 0.05, 0], [b, hi - 0.05, 0], [b, lo - 0.05, d], [a, lo - 0.05, d]], 0, -1, -0.6);
      for (const [s, g] of [[a, -1], [b, 1]]) poly(k, e, [[s, hi, 0], [s, lo, d], [s, lo - 0.2, d], [s, lo - 0.2, 0]], g, 0, 0);
    }
    if (k.lod && !front) continue;
    m.paint(DARK);
    const n = Math.max(1, Math.round(e.len / 0.85));
    for (let i = 0; i < n; i++) {
      const s = ((i + 0.5) * e.len) / n, h = y + 4.45, r = 0.1;
      if (k.lod && i % 2) continue;
      poly(k, e, [[s, h + r, 0.03], [s + r, h, 0.03], [s, h - r, 0.03], [s - r, h, 0.03]]);
    }
    if (k.lod) continue;
    if (e.len > 3) m.paint(RED).wall(e, 0, e.len, y + 3.22, y + 3.3, 0, 0, 0.03);
    m.paint(TILE);
    const q = 0.18, cnt = Math.floor(e.len / q);
    for (let i = 0; i < cnt; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2 === 0) m.wall(e, i * q, (i + 1) * q, y + j * q, y + (j + 1) * q, 0, 0, 0.1);
  }
}

export default {
  id: 'osm:way/1094957496',
  keepCorrections: true,
  draw(k) {
    if (k.mass.part === 1) north(k);
    else if (k.mass.part === 2) west(k);
    else if (k.mass.part === 0) body(k);
  },
} satisfies Site;
