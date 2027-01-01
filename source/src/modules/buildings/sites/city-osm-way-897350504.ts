
import { MODE, SURF, at, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf1efe9 };
const GABLE = { c: 2.8, hw: 2.8, rise: 2.6, ov: 0.6 };

type Plan = MassSite['detail']['roof'];

function sash(k: MassSite, e: Edge, c: number, y0: number, w: number, h: number, n = 1) {
  const { m, lod } = k, st = k.detail.style, gap = 0.1, all = n * w + (n - 1) * gap, a = c - all / 2, b = c + all / 2, y1 = y0 + h;
  const id = k.kit.id(`so-${w}x${h}`, { ...st.win, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.05, cols: 1, rows: 2, frame: WHITE.c, frameW: 0.06, group: 1, band: 0, trimBits: 0, lift: 0, deep: undefined, splay: undefined, slab: undefined, base: k.model.base });
  for (let i = 0; i < n; i++) {
    const s = a + i * (w + gap);
    m.paint(WHITE, id, w).wall(e, s, s + w, y0, y1, 0, 0, 0.03);
    m.paint(WHITE);
    if (i) m.wall(e, s - gap, s, y0, y1, 0, 0, 0.05);
    if (lod === 0) for (const f of [1 / 3, 2 / 3]) m.wall(e, s + w * f - 0.018, s + w * f + 0.018, y0 + h / 2, y1 - 0.04, 0, 0, 0.045);
  }
  if (lod === 2) return;
  m.paint(WHITE);
  for (const x of [a - 0.06, b + 0.06]) m.relief(e, x - 0.06, x + 0.06, y0, y1, 0.07, true);
  m.relief(e, a - 0.14, b + 0.14, y1, y1 + 0.13, 0.08, lod > 0);
  m.relief(e, a - 0.15, b + 0.15, y0 - 0.08, y0, 0.11, lod > 0);
}

function tie(wing: Plan, main: Plan, x0: number, x1: number, z: number, dir: number, pitch: number): Plan {
  const cx = (x0 + x1) / 2, into = (y: number) => z - dir * (Math.max(0, y - main.eave) / pitch + 0.1);
  const end: P3 = [cx, wing.top, into(wing.top)];
  const from = z + dir * 0.05;
  const faces = [x0, x1].map((x): P3[] => [[x, wing.eave, from], [cx, wing.top, from], end, [x, wing.eave, into(wing.eave)]]);
  return {
    ...wing,
    faces: [...wing.faces, ...faces],
    walls: wing.walls.filter((w) => w.e.nz * dir > -0.9),
    ridges: wing.ridges.map(([p, q]): [P3, P3] => ((p[2] - q[2]) * dir > 0 ? [p, end] : [end, q])),
    eaves: wing.eaves.map((v) => (v.rake ? v : { ...v, q: v.q.map((p): P3 => ((p[2] - z) * dir < 0.05 ? [p[0], p[1], into(p[1])] : p)) })),
  };
}

function cut(eaves: Plan['eaves'], z: number, gaps: [number, number][]): Plan['eaves'] {
  return eaves.flatMap((v) => {
    const [a, b, c, f] = v.q;
    if (v.rake || Math.abs(a[2] - z) > 0.05 || Math.abs(b[2] - z) > 0.05) return [v];
    const L = (p: P3, q: P3, x: number): P3 => [x, p[1] + ((q[1] - p[1]) * (x - p[0])) / (q[0] - p[0]), p[2]];
    const xs = [Math.min(a[0], b[0]), ...gaps.flat(), Math.max(a[0], b[0])], out: Plan['eaves'] = [];
    for (let i = 0; i < xs.length; i += 2) {
      if (xs[i + 1] - xs[i] < 0.05) continue;
      const [x0, x1] = a[0] < b[0] ? [xs[i], xs[i + 1]] : [xs[i + 1], xs[i]];
      out.push({ ...v, q: [L(a, b, x0), L(a, b, x1), L(f, c, x1), L(f, c, x0)] });
    }
    return out;
  });
}

function build(k: MassSite) {
  const p = k.mass.part, { mass: q } = k, y = q.y0 + 1.0;
  const S = D.wallsFacing(k, 'S', { min: 1 })[0], W = D.wallsFacing(k, 'W', { min: 1 })[0];
  if (p === 0) {
    const d = D.mainDoor(k);
    D.stoop(k, d, { width: 1.8, landing: 0.8, rails: 'none' });
    if (k.col) return;
    D.hood(k, d, { kind: 'shed', width: 1.9, depth: 0.9, y: D.entrance(k, d, { kind: 'casing', head: 'plain', width: 0.14, color: WHITE }) ?? undefined, color: WHITE });
    if (S) {
      sash(k, S.e, GABLE.c, q.y1, 0.62, 1.4, 2);
      sash(k, S.e, 1.7, y, 0.9, 1.5);
      sash(k, S.e, 3.8, y, 0.9, 1.5);
      sash(k, S.e, 10.5, y, 0.85, 1.45);
    }
    if (W) {
      for (const s of [1.45, W.e.len - 1.45]) sash(k, W.e, s, y, 0.7, 1.45, 2);
      sash(k, W.e, W.e.len / 2, q.y1 + 0.25, 0.62, 1.3, 2);
    }
  }
  if (k.col) return;
  if (p === 1) {
    if (S) sash(k, S.e, S.e.len / 2, y, 0.72, 1.6, 2);
    if (W) sash(k, W.e, W.e.len / 2 + 0.15, y, 0.95, 1.5);
  }
  if (k.lod === 0) rafters(k);
}

function rafters(k: MassSite) {
  const { m, detail: d } = k;
  m.paint(WHITE);
  for (const w of d.walls) {
    const e = w.e;
    for (const v of d.roof.eaves) {
      if (v.rake) continue;
      const [a, b, c] = v.q, out = (p: P3) => (p[0] - e.a[0]) * e.nx + (p[2] - e.a[1]) * e.nz, on = (p: P3) => (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz;
      const dep = out(c);
      if (Math.abs(out(a)) > 0.05 || Math.abs(out(b)) > 0.05 || dep < 0.3) continue;
      const lo = Math.max(0.15, Math.min(on(a), on(b))), hi = Math.min(e.len - 0.15, Math.max(on(a), on(b)));
      if (hi - lo < 0.8) continue;
      for (const s of D.spaced(lo, hi, 0.75)) {
        const y0 = a[1] - 0.2, y1 = c[1] - 0.22, t = dep - 0.04, h = 0.18;
        for (const g of [-1, 1]) { const x = s + g * 0.05; m.faceTo([at(e, x, y0, 0), at(e, x, y1, t), at(e, x, y1 - h, t), at(e, x, y0 - h, 0)], e.tx * g, 0, e.tz * g); }
        m.faceTo([at(e, s - 0.05, y0 - h, 0), at(e, s + 0.05, y0 - h, 0), at(e, s + 0.05, y1 - h, t), at(e, s - 0.05, y1 - h, t)], 0, -1, 0);
        m.wall(e, s - 0.05, s + 0.05, y1 - h, y1, 0, 0, t);
      }
    }
  }
}

export default {
  id: 'osm:way/897350504',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'main', bands: true });
    const ix = [0, 1, 2].map((n) => model.masses.findIndex((q) => q.part === n));
    if (ix.some((i) => i < 0)) return;
    const [A, B, N] = ix.map((i) => model.masses[i].box), [dm, ds, dn] = ix.map((i) => model.detail![i]);
    const R = dm.roof, y = R.eave, pitch = (R.top - y) / ((A.maxZ - A.minZ) / 2);
    ds.roof = tie(ds.roof, R, B.minX, B.maxX, A.maxZ, 1, pitch);
    dn.roof = tie(dn.roof, R, N.minX, N.maxX, A.minZ, -1, pitch);

    const w = dm.walls.find((v) => v.e.nz > 0.9);
    if (!w) return;
    const { c, hw, rise, ov } = GABLE, x = A.minX + c, z = A.maxZ, top = y + rise, k = rise / hw;
    const meet = z - rise / pitch - 0.15, drop = ov * k;
    const faces: P3[][] = [], eaves: Plan['eaves'] = [];
    for (const g of [-1, 1]) {
      const f = x + g * hw, o = f + g * ov;
      faces.push([[f, y, z], [x, top, z], [x, top, meet], [f, y, z - 0.15]]);
      const lo: P3 = g < 0 ? [f, y, z] : [o, y - drop, z], out: P3 = [o, y - drop, z + ov];
      eaves.push({ q: [lo, [x, top, z], [x, top, z + ov], out], rake: true });
    }
    w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] };
    w.fit.crossings.push([c - hw, B.maxX - A.minX]);
    dm.roof = {
      ...R,
      faces: [...R.faces, ...faces],
      walls: [...R.walls, { e: w.e, pts: [[x - hw, y, z], [x + hw, y, z], [x, top, z]] }],
      ridges: [...R.ridges, [[x, top, z], [x, top, meet]]],
      eaves: [...cut(R.eaves, z, [[A.minX - 2, B.maxX]]).map((v) => {
        if (!v.rake || !v.q.every((p) => p[0] < A.minX + 0.01 && p[2] > (A.minZ + A.maxZ) / 2 - 0.01)) return v;
        return { ...v, q: v.q.map((p): P3 => (p[1] >= y ? p : p[0] > A.minX - 0.01 ? [p[0], y, z] : [x - hw - ov, y - drop, z + ov])) };
      }), ...eaves],
    };
  },
  draw: build,
  collide: build,
} satisfies Site;
