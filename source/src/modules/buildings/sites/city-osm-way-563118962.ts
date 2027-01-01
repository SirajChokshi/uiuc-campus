import { SURF, at, shade, type Door, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const TRIM: Surf = { s: SURF.plain, c: 0xc9cbc2 };
const CONC: Surf = { s: SURF.concrete, c: 0xa9a69e };
const WHITE: Surf = { s: SURF.plain, c: 0xeeeeea };

function gablet(k: MassSite, x: number, z: number, nx: number, nz: number, len: number) {
  const r = k.detail.roof, st = k.detail.style;
  const top = r.heightAt(x - nx * len, z - nz * len) + 0.03, y = r.heightAt(x, z) - 0.08;
  const rise = top - y;
  if (!(rise > 0.3)) return;
  const hw = rise * 2.7, tx = -nz, tz = nx;
  const p = (u: number, h: number, back = 0): P3 => [x + tx * u - nx * back, h, z + tz * u - nz * back];
  k.m.paint(st.wall).faceTo([p(-hw, y), p(hw, y), p(0, top)], nx, 0, nz);
  const lip = k.lod === 2 ? 0 : -0.3, o = hw + 0.3, lo = y - 0.1;
  k.m.paint(st.roof);
  for (const g of [-1, 1]) k.m.faceTo([p(g * o, lo, lip), p(0, top + 0.02, lip), p(0, top + 0.02, len), p(g * o, lo, len)], tx * g, 2, tz * g);
  if (k.lod === 0) {
    k.m.paint(TRIM);
    for (const g of [-1, 1]) k.m.faceTo([p(g * o, lo - 0.14, lip), p(0, top - 0.12, lip), p(0, top + 0.03, lip), p(g * o, lo + 0.01, lip)], nx, 0, nz);
  }
}

const RAIL: Surf = { s: SURF.metal, c: 0x5d6063 };

function ramp(k: MassSite, d: Door) {
  const e = d.wall.e, top = d.ground + d.rise, land = 1.6;
  const g = (s: number, o: number) => { const [x, , z] = at(e, s, 0, o); return k.groundY(x, z); };
  const a = d.s - 1.2, b = d.s + 1.2, right = b, mid = d.s;
  let len = 4;
  for (let i = 0; i < 3; i++) len = Math.min(7, Math.max(3, (top - g(mid, land + len)) * 12));
  const end = land + len, foot = top - 1.5;
  const lo = (s: number) => g(s, end) + 0.03;
  const m = k.m.paint(CONC);
  const P = (s: number, y: number, o: number) => at(e, s, y, o);
  m.ebox(e, a, right, foot, top, 0, land, 1);
  m.faceTo([P(a, top, land), P(b, top, land), P(b, lo(b), end), P(a, lo(a), end)], 0, 1, 0);
  m.faceTo([P(a, foot, land), P(a, foot, end), P(a, lo(a), end), P(a, top, land)], -e.tx, 0, -e.tz);
  m.faceTo([P(b, foot, land), P(b, foot, end), P(b, lo(b), end), P(b, top, land)], e.tx, 0, e.tz);
  if (!k.col) {
    const f = (s: number, o: number) => P(s, g(s, o) + 0.05, o);
    m.faceTo([f(a - 0.3, end - 0.4), f(b, end - 0.4), f(b, end + 1.2), f(a - 0.3, end + 1.2)], 0, 1, 0);
  }
  if (k.lod === 2 && !k.col) return;
  const y = (s: number, o: number) => top + (lo(s) - top) * Math.max(0, (o - land) / len);
  const rail = (pts: [number, number][]) => {
    const q = pts.map(([s, o]) => P(s, y(s, o), o));
    m.paint(RAIL);
    for (let i = 1; i < q.length; i++) {
      const A = q[i - 1], B = q[i];
      if (k.col) { m.faceTo([A, B, [B[0], B[1] + 0.9, B[2]], [A[0], A[1] + 0.9, A[2]]], 1, 0, 1); continue; }
      const up = (c: P3, h: number): P3 => [c[0], c[1] + h, c[2]];
      m.beam(up(A, 0.9), up(B, 0.9), 0.05);
      if (k.lod === 0) m.beam(up(A, 0.45), up(B, 0.45), 0.035);
      const n = Math.max(1, Math.round(Math.hypot(B[0] - A[0], B[2] - A[2]) / (k.lod ? 3 : 1.7)));
      for (let j = i === 1 ? 0 : 1; j <= n; j++) {
        const t = j / n, c: P3 = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t];
        m.beam(c, up(c, 0.9), 0.05);
      }
    }
  };
  rail([[a + 0.08, 0.1], [a + 0.08, land], [a + 0.08, end - 0.2]]);
  rail([[b - 0.08, 0.1], [b - 0.08, land], [b - 0.08, end - 0.2]]);
}

function build(k: MassSite) {
  if (k.index !== 0) return;
  for (const d of k.doors) {
    if (d.ramp && d.rise > 0.1 && !d.seat) ramp(k, d);
    if (!d.seat || d.seat > -0.5) continue;
    const cut = (d.wall.fit?.panels ?? []).filter((q) => q.depth < -0.5);
    const s0 = Math.min(...cut.map((q) => q.s0)), s1 = Math.max(...cut.map((q) => q.s1));
    D.steps(k, d.wall, { s0: s0 - 0.1, s1: s1 + 0.1, out: d.seat, top: d.ground + d.rise + 0.02, landing: -d.seat + 0.9, tread: 0.5, rails: 'none', color: CONC });
  }
  if (k.col) return;
  gablet(k, -1303.25, 1482.2, 0, -1, 7);
  gablet(k, -1325.9, 1489.9, -1, 0, 6);
  gablet(k, -1293.4, 1490, 1, 0, 6);
  const walls = D.outerWalls(k);
  D.eaves(k, walls, { fascia: 0.3, frieze: 0, color: TRIM });
  D.surround(k, D.windows(k, walls, { where: (o) => !o.o }), { casing: { width: 0.08, d: 0.05, closed: true }, sill: false, head: false, color: WHITE });
  for (const o of D.windows(k, walls, { all: true, where: (q) => q.o < -0.5 })) {
    const e = o.wall.e, cut = o.wall.fit!.panels.find((q) => q.depth < -0.5)!;
    k.m.paint({ s: o.wall.style.wall.s, c: shade(o.wall.style.wall.c, 0.9) });
    for (const [s, g] of [[cut.s0 + 0.02, 1], [cut.s1 - 0.02, -1]]) k.m.faceTo([at(e, s, o.y0 - 0.5, o.o), at(e, s, o.y0 - 0.5, 0), at(e, s, cut.y1, 0), at(e, s, cut.y1, o.o)], e.tx * g, 0, e.tz * g);
    if (k.lod > 0) continue;
    k.m.paint(WHITE);
    for (let i = 0; i <= 4; i++) { const s = o.s0 + (o.width * i) / 4; k.m.ebox(e, s - 0.07, s + 0.07, o.y0, o.y1, o.o - 0.2, o.o + 0.04, 3); }
  }
}

export default {
  id: 'osm:way/563118962',
  arrange(city, model, reg) {
    for (const d of model.doors ?? []) if (d.wall.e.nx < -0.9) d.rise = 0;
    for (const d of model.doors ?? []) for (const q of d.wall.fit?.panels ?? []) {
      if (!q.entered || !q.win) continue;
      q.n = 1; q.bw = q.win.w + 0.2; q.a = d.s - d.w / 2 - 0.25 - q.bw;
    }
    D.prepare(city, model, reg, { doors: 'none', trim: true, noSteps: (d) => d.ramp });
  },
  draw: build,
  collide: build,
} satisfies Site;
