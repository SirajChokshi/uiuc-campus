import { SURF, at, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

type R = [number, number, number, number];
interface Column { s0: number; s1: number; wall: Surf; rects: R[] }

const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
const columns = new WeakMap<Wall, Column[]>();

function seam(k: MassSite, e: Edge, X: (u: number) => number, y0: number, c: number, a: number, b: number, th: number, o: number) {
  const m = k.m, flip = X(1) < X(0);
  const V = (u: number, v: number) => m.v(...at(e, X(u), y0 + v, o), e.nx, 0, e.nz, u, v);
  const i = V(c + a, a); V(c + a + th, a); V(c + b + th, b); V(c + b, b);
  if (flip) m.q(i, i + 3, i + 2, i + 1); else m.q(i, i + 1, i + 2, i + 3);
}

function seams(k: MassSite, e: Edge, [s0, s1, y0, y1]: R, dir: number, gap: number, th: number, least: number) {
  const w = s1 - s0, h = y1 - y0;
  if (w < 0.2 || h < 0.2) return;
  const X = (u: number) => (dir > 0 ? s0 + u : s1 - u);
  for (let c = -h + gap / 2; c < w; c += gap) {
    const a = Math.max(0, -c), b = Math.min(h, w - c - th);
    if (b - a >= least) seam(k, e, X, y0, c, a, b, th, 0.02);
  }
}

function bush(k: MassSite, e: Edge, s: number, o: number, r: number, h: number, i: number) {
  const [x, z] = pt2(e, s, o), g = k.groundY(x, z), n = k.lod ? 4 : 8;
  const q = (j: number, f: number, t: number): P3 => { const a = ((j % n) / n) * 6.2832 + i; return [x + Math.cos(a) * r * f, g + h * t, z + Math.sin(a) * r * f]; };
  const lv = k.lod ? [[1.1, -0.05], [0.9, 0.9]] : [[0.85, -0.05], [1, 0.4], [0.85, 0.85]];
  k.m.paint({ c: i % 2 ? 0x46632c : 0x4f6c30, s: SURF.foliage });
  for (let j = 0; j < n; j++) {
    for (let l = 0; l < lv.length - 1; l++) {
      const p = q(j, lv[l][0], lv[l][1]);
      k.m.faceTo([p, q(j + 1, lv[l][0], lv[l][1]), q(j + 1, lv[l + 1][0], lv[l + 1][1]), q(j, lv[l + 1][0], lv[l + 1][1])], p[0] - x, 0.2, p[2] - z);
    }
    const [f, t] = lv[lv.length - 1];
    k.m.faceTo([q(j, f, t), q(j + 1, f, t), [x, g + h, z]], 0, 1, 0);
  }
}

export default {
  id: 'osm:way/616176656',
  keepCorrections: true,
  arrange(city, model) {
    model.detail!.forEach((d) => {
      for (const w of d.walls) {
        const fit = w.fit;
        if (!fit?.panels.length || fit.cuts.length !== fit.panels.length) continue;
        const list = [...fit.panels].sort((a, b) => a.s0 - b.s0 || a.y0 - b.y0), out: typeof list = [], cuts: typeof fit.cuts = [], cols: Column[] = [];
        for (let i = 0; i < list.length;) {
          let j = i + 1;
          while (j < list.length && near(list[j].s0, list[i].s0) && near(list[j].s1, list[i].s1) && near(list[j].y0, list[j - 1].y1)) j++;
          const run = list.slice(i, j), first = run[0], last = run[run.length - 1];
          if (first.src.material === 'stucco') cols.push({ s0: first.s0, s1: first.s1, wall: first.wall,
            rects: run.filter((p) => p.win).flatMap((p): R[] => {
              const c = p.a + p.bw / 2, l = c - p.win!.w / 2 - 0.06, r = c + p.win!.w / 2 + 0.06, lo = p.base + p.win!.sill - 0.06, hi = lo + p.win!.h + 0.12;
              return [[p.s0, p.s1, p.y0, lo], [p.s0, p.s1, hi, p.y1], [p.s0, l, lo, hi], [r, p.s1, lo, hi]];
            }) });
          const merged: typeof list = [];
          for (const p of run) {
            const prev = merged[merged.length - 1];
            const below = merged[merged.length - 2];
            if (prev?.win && p.win && below?.win && prev.rows === 1 && near(prev.win.h, p.win.h) && near(prev.win.w, p.win.w) && p.win.rows === prev.win.rows && p.win.cols === prev.win.cols) {
              const pitch = p.base - prev.base, low = p.y1 - 2 * pitch, drop = prev.base - low;
              if (drop >= 0 && low > below.base + below.win.sill + below.win.h + 0.05 && drop + prev.win.sill + prev.win.h < pitch) {
                below.win = { ...below.win, floorH: low - below.base }; below.id = city.addStyle(below.win); below.y1 = low;
                prev.win = { ...prev.win, floorH: pitch, sill: prev.win.sill + drop }; prev.id = city.addStyle(prev.win);
                prev.base = prev.y0 = low; prev.y1 = p.y1; prev.rows = 2;
                continue;
              }
            }
            if (prev && !prev.win && p.win) {
              merged[merged.length - 1] = { ...p, y0: prev.y0 };
            } else merged.push({ ...p });
          }
          if (merged.some((p) => !p.win)) { out.push(...run); cuts.push(...run.map((p) => fit.cuts.find((c) => c.s0 === p.s0 && c.y1 === p.y1)!)); i = j; continue; }
                    cuts.push({ s0: first.s0, s1: first.s1, y0: first.y0, y1: last.y1 });
          out.push(...merged);
          i = j;
        }
        fit.panels = out; fit.cuts = cuts;
        columns.set(w, cols);
      }
    });
  },
  draw(k) {
    if (k.lod === 2) return;
    const gap = k.lod ? 1.0 : k.fine ? 0.24 : 0.4, th = k.lod ? 0.08 : 0.03, least = k.lod ? 0.45 : 0.08;
    for (const w of k.detail.walls) {
      const e = w.e, dir = e.a[0] < 1274 ? 1 : -1, cols = columns.get(w) ?? [];
      for (const C of cols) {
        const narrow = C.s1 - C.s0 < 2;
        k.m.paint({ c: shade(C.wall.c, 0.8), s: SURF.plain });
        const d = narrow ? ((C.s0 + C.s1) / 2 < e.len / 2 ? 1 : -1) : dir;
        for (const R of C.rects) seams(k, e, R, d, gap, th, least);
      }
      if (k.index > 0 && Math.abs(e.nz) > 0.9 && cols.length) {
        const H = (s: number) => k.detail.roof.heightAt(...pt2(e, s, -0.05)) - 0.12, y0 = k.detail.roof.eave, L = e.len;
        const h0 = H(0.05) - y0, h1 = H(L - 0.05) - y0, sl = (h1 - h0) / (L - 0.1), top = (s: number) => h0 + sl * (s - 0.05);
        const d = -dir, X = (u: number) => (d > 0 ? u : L - u), T = (u: number) => top(X(u));
        k.m.paint({ c: shade(cols[0].wall.c, 0.8), s: SURF.plain });
        const g = (T(L) - T(0)) / L;
        for (let c = -3; c < L; c += gap) {
          let a = Math.max(0, -c), b = Math.min(3, L - c - th);
          const r0 = T(c), r1 = T(c + th), den = 1 - g;
          const lim = Math.min(r0, r1) / den;
          if (den > 0.05) b = Math.min(b, lim);
          else if (den < -0.05) a = Math.max(a, lim);
          else if (Math.min(r0, r1) < 0) continue;
          if (b - a < Math.max(0.1, least)) continue;
          seam(k, e, X, y0, c, a, b, th, 0.03);
        }
      }
      if (e.nx < -0.9 && e.len > 10) {
        const o = k.doors[0];
        if (o) {
          k.m.paint({ c: 0x9a948a, s: SURF.gravel });
          const q = (s: number, d: number): P3 => at(e, s, k.groundY(...pt2(e, s, d)) + 0.05, d);
          for (const [s0, s1] of [[o.s - 5.6, o.s - 1.2], [o.s + 1.2, o.s + 5.6]]) k.m.faceTo([q(s0, 0), q(s1, 0), q(s1, 2.0), q(s0, 2.0)], 0, 1, 0);
        }
        if (o) [-4.6, -3.3, 3.3, 4.6].forEach((ds, i) => bush(k, e, o.s + ds, 1.1, 0.75, 1.1, i));
      }
    }
  },
} satisfies Site;
