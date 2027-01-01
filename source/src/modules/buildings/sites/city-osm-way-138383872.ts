import { MODE, SURF, at, pt2, shade, type Edge, type MassSite, type P3, type Site, type Wall } from './_api.ts';

const SLOT = { s: SURF.plain, c: 0x2e2420 };
const SHADOW = { s: SURF.plain, c: 0x241d1a };

function free(k: MassSite, w: Wall, s0: number, s1: number): [number, number][] {
  const cuts: [number, number][] = [];
  for (const o of k.doors) {
    if (o.wall !== w) continue;
    const half = o.w / 2 + 0.4, e = w.e;
    let a = o.s - half - 0.8, b = o.s + half + 0.8;
    if (o.ramp && o.rise > 0.1) {
      const right = e.len - o.s >= o.s, from = o.s + (right ? half : -half);
      const L = Math.min(Math.min(o.rise * 8, 10), (right ? e.len - from : from) - 0.2);
      if (right) b = from + L + 1.2; else a = from - L - 1.2;
    }
    cuts.push([a, b]);
  }
  cuts.sort((p, q) => p[0] - q[0]);
  const out: [number, number][] = [];
  let t = s0;
  for (const [a, b] of cuts) { if (a - t > 1.5) out.push([t, a]); t = Math.max(t, b); }
  if (s1 - t > 1.5) out.push([t, s1]);
  return out;
}

function batter(k: MassSite, w: Wall, a: number, b: number) {
  const e = w.e, top = k.mass.y0 + w.style.win.sill - 0.04, n = Math.max(1, Math.ceil((b - a) / (k.lod || k.col ? 12 : 5)));
  const g = (s: number) => Math.min(top - 0.6, k.groundY(...pt2(e, s, 1.2)));
  const out = (s: number) => Math.min(2.4, 0.3 + (top - g(s)) * 1.15);
  const brick = w.style.wall;
  k.m.paint({ s: brick.s, c: shade(brick.c, 1.2) });
  for (let i = 0; i < n; i++) {
    const p = a + ((b - a) * i) / n, q = a + ((b - a) * (i + 1)) / n;
    const gp = g(p), gq = g(q), op = out(p), oq = out(q);
    k.m.faceTo([at(e, p, gp - 0.05, op), at(e, q, gq - 0.05, oq), at(e, q, top, 0.12), at(e, p, top, 0.12)], e.nx, 0.6, e.nz);
    k.m.faceTo([at(e, p, gp - 0.6, op), at(e, q, gq - 0.6, oq), at(e, q, gq - 0.05, oq), at(e, p, gp - 0.05, op)], e.nx, 0, e.nz);
  }
  k.m.faceTo([at(e, a, top, 0), at(e, b, top, 0), at(e, b, top, 0.12), at(e, a, top, 0.12)], 0, 1, 0);
  k.m.paint(brick);
  for (const [s, d] of [[a, -1], [b, 1]]) {
    const gs = g(s), os = out(s);
    k.m.faceTo([at(e, s, gs - 0.6, 0), at(e, s, gs - 0.6, os), at(e, s, gs - 0.05, os), at(e, s, top, 0.12), at(e, s, top, 0)], e.tx * d, 0, e.tz * d);
  }
}

function base(k: MassSite) {
  for (const w of k.detail.walls) {
    if (Math.abs(w.e.nz) < 0.95 || w.style.win.mode === MODE.none) continue;
    for (const r of w.runs) if (r.hide < k.mass.y0 + 0.5) for (const [a, b] of free(k, w, r.s0 + 0.05, r.s1 - 0.05)) batter(k, w, a, b);
  }
}

function seam(k: MassSite, e: Edge, s: number, y0: number, y1: number, o: number) {
  const P = (t: number, y: number, d: number): P3 => at(e, t, y, d);
  for (const d of [-1, 1]) k.m.faceTo([P(s + d * 0.03, y0, o), P(s, y0, o + 0.04), P(s, y1, o + 0.04), P(s + d * 0.03, y1, o)], e.nx + e.tx * d, 0, e.nz + e.tz * d);
}

export default {
  id: 'osm:way/138383872',
  keepCorrections: true,
  draw(k) {
    base(k);
    if (k.lod === 2) return;
    for (const w of k.detail.walls) {
      const e = w.e, bands = w.fit?.bands ?? [];
      for (const B of bands) {
        if (B.y1 < k.mass.y1 - 0.05) {
          if (!k.lod && w.style.win.mode !== MODE.none) k.m.paint(SHADOW).relief(e, B.s0, B.s1, B.y0 - 0.14, B.y0, 0.06);
          continue;
        }
        if (B.y1 - B.y0 < 1) continue;
        const n = Math.round((B.s1 - B.s0) / 0.75);
        k.m.paint({ s: B.surf.s, c: shade(B.surf.c, 0.8) });
        for (let i = 1; i < n; i++) {
          const s = B.s0 + ((B.s1 - B.s0) * i) / n;
          if (k.lod) k.m.wall(e, s - 0.05, s + 0.05, B.y0, B.y1, 0, 0, B.depth + 0.03);
          else seam(k, e, s, B.y0, B.y1, B.depth);
        }
      }
      const trim = bands.find((B) => B.y1 < k.mass.y1 - 0.05);
      if (!trim || Math.abs(e.nx) < 0.95 || k.doors.some((o) => o.wall === w)) continue;
      const g = Math.min(...w.runs.map((r) => r.g0)) - 0.5, h = 0.3, cuts = [e.len * 0.3, e.len * 0.7];
      k.m.paint(SLOT);
      for (const s of cuts) k.m.wall(e, s - h, s + h, g, trim.y0, 0, 0, k.lod ? 0.06 : 0.03);
      if (k.lod) continue;
      k.m.paint(w.style.wall);
      for (const [a, b] of [[0, cuts[0] - h], [cuts[0] + h, cuts[1] - h], [cuts[1] + h, e.len]]) k.m.relief(e, a, b, g, trim.y0, 0.22);
    }
  },
  collide: base,
} satisfies Site;
