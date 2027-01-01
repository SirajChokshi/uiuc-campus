import { SURF, at, pt2, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const FRAME: Surf = { s: SURF.plain, c: 0x1a1a1a };
const GOLD: Surf = { s: SURF.stucco, c: 0xd6ac3c };
const DARK: Surf = { s: SURF.plain, c: 0x2a2c2f };
const STEEL: Surf = { s: SURF.metal, c: 0x9a9ea2 };
const CONC: Surf = { s: SURF.concrete, c: 0x9c9890 };

const quad = (k: MassSite, e: Edge, p: [number, number, number][], n: [number, number, number]) => k.m.faceTo(p.map(([s, y, o]) => at(e, s, y, o)), ...n);

function north(k: MassSite) {
  return k.mass.part === 0 ? k.detail.walls.find((w) => w.e.nz < -0.9 && w.fit?.portals.length) : undefined;
}

function grid(k: MassSite) {
  const { m, lod } = k, d = k.doors.find((o) => o.main), w = north(k);
  if (!d || !w || lod === 2) return;
  const e = w.e, B = k.model.base, lo = B + 0.1, hi = B + 3.2, t = 0.045, o = 0.07;
  const bar = (a: number, b: number, y0: number, y1: number, out = o) => (lod ? m.wall(e, a, b, y0, y1, 0, 0, out) : m.relief(e, a, b, y0, y1, out, true));
  const runs: [number, number][] = [];
  m.paint(FRAME);
  for (const p of w.fit!.panels) {
    if (p.pattern !== 'curtain' || p.y0 > B + 0.5) continue;
    for (let i = 0; i <= p.n; i++) { const s = p.a + i * p.bw; bar(s - t, s + t, lo, hi); }
    bar(p.s0, p.s1, B + 0.75, B + 0.82);
    bar(p.s0, p.s1, lo - 0.04, lo + 0.04);
    const r = runs.find((q) => p.s0 - q[1] < 1.3 && p.s0 > q[0]);
    if (r) r[1] = p.s1; else runs.push([p.s0, p.s1]);
  }
  for (const [a, b] of runs) bar(a, b, hi - 0.04, hi + 0.04);
  const a = d.s - d.w / 2, b = d.s + d.w / 2, y = d.ground + d.rise, top = y + d.h;
  bar(d.s - 0.6, d.s + 0.6, top, B + 2.33, 0.17);
  if (lod) return;
  m.ebox(e, a, b, y, y + 0.25, 0.1, 0.12, 1);
  m.ebox(e, a, b, y + 0.95, y + 1.05, 0.1, 0.12);
  m.ebox(e, a, a + 0.08, y, top, 0.1, 0.12, 3); m.ebox(e, b - 0.08, b, y, top, 0.1, 0.12, 3);
  m.paint({ s: SURF.plain, c: 0x55585a }).ebox(e, d.s - 0.1, d.s + 0.1, B + 3.75, B + 4.05, 0.25, 0.4);
}

function patio(k: MassSite) {
  const w = north(k);
  if (!w) return;
  const { m, lod } = k, e = w.e, p = w.fit!.portals[0], d = -p.vault, B = k.model.base, top = p.top;
  const h = k.detail.hollows?.find((q) => q.top === top);
  const fl = Math.max(B, h ? h.ground(...pt2(e, (p.s0 + p.s1) / 2, d / 2)) : B) + 0.04, mid = p.s0 + 2.9;
  m.paint(GOLD).wall(e, p.s0, mid, fl - 0.3, top, 0, 0, d + 0.03);
  if (lod === 2) return;
  m.paint(CONC); quad(k, e, [[p.s0, fl, d], [p.s1, fl, d], [p.s1, fl, 0], [p.s0, fl, 0]], [0, 1, 0]);
  m.paint(DARK); quad(k, e, [[p.s0, top - 0.03, d], [p.s1, top - 0.03, d], [p.s1, top - 0.03, 0], [p.s0, top - 0.03, 0]], [0, -1, 0]);
  const win = w.fit!.panels.find((q) => q.win)?.win;
  if (win) for (let i = 0; i < 2; i++) {
    const a = mid + 0.1 + i * 0.9;
    k.pane(e, a, a + 0.9, fl + 0.1, top - 0.15, d + 0.04, win, 1);
  }
  if (lod) return;
  m.paint(FRAME);
  for (let i = 0; i <= 2; i++) { const s = mid + 0.1 + i * 0.9; m.ebox(e, s - 0.04, s + 0.04, fl, top - 0.1, d, d + 0.08, 3); }
  m.ebox(e, mid + 0.06, mid + 1.94, top - 0.2, top - 0.1, d, d + 0.08);
  const [fx, fz] = pt2(e, p.s0 + 1.5, d / 2);
  m.paint(FRAME).cyl(fx, top - 0.5, fz, 0.03, 0.03, 0.5, 4, false);
  m.cyl(fx, top - 0.6, fz, 0.12, 0.12, 0.12, 6, false);
  m.box(fx, top - 0.58, fz, 1.4, 0.03, 0.14, 0.8, 0.6, 0); m.box(fx, top - 0.58, fz, 1.4, 0.03, 0.14, -0.6, 0.8, 0);
  m.paint({ s: SURF.lamp, c: 0xfff0d0 }).ebox(e, mid + 0.6, mid + 0.9, top - 0.06, top - 0.03, -1.0, -0.7, 2);
  m.paint(FRAME);
  for (let i = 0; i < 6; i++) m.ebox(e, p.s0 + 0.1, p.s0 + 3.0, fl + 0.15 + i * 0.17, fl + 0.27 + i * 0.17, -0.32, -0.27);
  for (const s of [p.s0 + 0.1, p.s0 + 1.55, p.s0 + 3.0]) m.ebox(e, s - 0.04, s + 0.04, fl, fl + 1.15, -0.34, -0.25, 1);
  for (const s of [p.s0 + 1.0, p.s0 + 2.5]) {
    m.paint(STEEL).ebox(e, s - 0.04, s + 0.04, fl, fl + 0.72, -1.84, -1.76, 3);
    m.paint(FRAME).ebox(e, s - 0.35, s + 0.35, fl + 0.72, fl + 0.76, -2.15, -1.45);
  }
}

function logo(k: MassSite) {
  const w = north(k);
  if (!w) return;
  const { m, lod } = k, e = w.e, cs = 4.6, cy = k.model.base + 5.85, S = 0.8;
  const P = (u: number, v: number, o: number): P3 => at(e, cs + (-u * 0.72 + v * 0.69) * S, cy + (u * 0.69 + v * 0.72) * S, o);
  const n = lod === 2 ? 6 : lod ? 10 : 16;
  const leaf = (len: number, wid: number, du: number, dv: number, o: number, c: number) => {
    const pts: P3[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI, u = Math.cos(a), v = Math.sin(a) * (1 - 0.35 * u);
      pts.push(P(du + u * len, dv + v * wid, o));
    }
    m.paint({ s: SURF.plain, c }).faceTo(pts, e.nx, 0, e.nz);
  };
  leaf(1.05, 0.8, 0, 0, 0.06, 0x3f6722);
  leaf(0.95, 0.7, 0.02, 0, 0.08, 0xddb142);
  if (lod === 2) return;
  leaf(0.78, 0.44, -0.08, -0.02, 0.1, 0x3f6722);
  if (lod) { leaf(0.6, 0.28, -0.08, -0.02, 0.12, 0xddb142); return; }
  m.paint({ s: SURF.plain, c: 0xddb142 });
  const rows = [2, 3, 3, 3, 2];
  rows.forEach((c, r) => {
    for (let j = 0; j < c; j++) {
      const u = 0.42 - r * 0.25, v = -0.02 + (j - (c - 1) / 2) * 0.22, pts: P3[] = [];
      for (let i = 0; i < 6; i++) { const a = (i / 6) * 2 * Math.PI; pts.push(P(u + Math.cos(a) * 0.1, v + Math.sin(a) * 0.09, 0.12)); }
      m.faceTo(pts, e.nx, 0, e.nz);
    }
  });
}

export default {
  id: 'osm:way/207257564',
  keepCorrections: true,
  draw(k) {
    const w = north(k);
    if (!w) return;
    grid(k); patio(k); logo(k);
  },
  collide(k) {
    const w = north(k);
    if (!w) return;
    const p = w.fit!.portals[0], B = k.model.base;
    k.m.ebox(w.e, p.s0, p.s0 + 3.0, B - 0.3, B + 1.15, -0.35, -0.25);
  },
} satisfies Site;
