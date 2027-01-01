import { porchFit, porchSpan } from '../fixes/porch-fit.ts';
import { SURF, at, edgeAB, pt2, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Win } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf1f1ee };
const SHADE: Surf = { s: SURF.plain, c: 0xdcdcd8 };
const BLUE: Surf = { s: SURF.plain, c: 0x6f9fd0 };
const DARKGLASS: Surf = { s: SURF.glass, c: 0x8a949c };

function casing(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, near: boolean) {
  const w = 0.15, d = o + 0.07;
  m.paint(WHITE);
  if (!near) {
    m.wall(e, s0 - w, s0, y0, y1, 0, 0, d); m.wall(e, s1, s1 + w, y0, y1, 0, 0, d);
    m.wall(e, s0 - w, s1 + w, y1, y1 + 0.2, 0, 0, d);
    return;
  }
  m.ebox(e, s0 - w, s0, y0, y1, o, d, 3);
  m.ebox(e, s1, s1 + w, y0, y1, o, d, 3);
  m.ebox(e, s0 - w, s1 + w, y1, y1 + 0.18, o, d);
  m.ebox(e, s0 - w - 0.05, s1 + w + 0.05, y1 + 0.18, y1 + 0.24, o, d + 0.06);
  m.ebox(e, s0 - w - 0.05, s1 + w + 0.05, y0 - 0.08, y0, o, d + 0.07);
  m.ebox(e, s0 - w, s1 + w, y0 - 0.2, y0 - 0.08, o, d - 0.02, 2);
}

function bracket(m: MeshBuf, e: Edge, s: number, y: number, o: number, reach: number) {
  m.paint(WHITE);
  m.ebox(e, s - 0.13, s + 0.13, y - 0.42, y, o, o + 0.08);
  m.ebox(e, s - 0.11, s + 0.11, y - 0.14, y, o, reach);
  m.ebox(e, s - 0.09, s + 0.09, y - 0.28, y - 0.14, o, o + (reach - o) * 0.55, 2);
}

function oval(m: MeshBuf, e: Edge, s: number, y: number, rx: number, ry: number, o: number) {
  const p: P3[] = [];
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; p.push(at(e, s + Math.cos(a) * rx, y + Math.sin(a) * ry, o)); }
  m.faceTo(p, e.nx, 0, e.nz);
}

function ledge(k: MassSite, e: Edge, s0: number, s1: number, out: number, near: boolean) {
  const m = k.m, y = k.top;
  m.paint(WHITE).ebox(e, s0, s1, y - 0.18, y + 0.04, -0.05, out);
  if (near) m.paint(SHADE).ebox(e, s0 + 0.05, s1 - 0.05, y - 0.24, y - 0.18, -0.05, out - 0.08, 2);
  m.paint(k.detail.style.roof);
  const a = at(e, s0 - 0.04, y + 0.04, out + 0.04), b = at(e, s1 + 0.04, y + 0.04, out + 0.04);
  const c = at(e, s1 - 0.5, y + 0.36, 0), d = at(e, s0 + 0.5, y + 0.36, 0);
  m.faceTo([a, b, c, d], 0, 1, 0);
  m.faceTo([a, d, at(e, s0 - 0.04, y + 0.04, -0.1)], 0, 1, 0);
  m.faceTo([b, c, at(e, s1 + 0.04, y + 0.04, -0.1)], 0, 1, 0);
}

function cornice(k: MassSite, e: Edge, near: boolean) {
  ledge(k, e, -0.3, 2.5, 0.62, near);
  ledge(k, e, 2.3, e.len + 0.3, 1.02, near);
  if (near) for (const s of [2.62, 4.42]) bracket(k.m, e, s, k.top - 0.24, 0, 0.6);
}

function porch(k: MassSite, o: Door, near: boolean) {
  const m = k.m, e = o.wall.e, y = o.ground + o.rise, d = o.depth, win: Win = o.wall.style.win;
  const run = o.wall.runs.find((r) => o.s >= r.s0 && o.s <= r.s1) ?? o.wall.runs[0];
  const [pa, pb] = porchSpan(o, run), { ceiling, beam } = porchFit(k.model, o, pa, pb);
  const a = o.s - o.w / 2, b = o.s + o.w / 2;

  m.paint(WHITE).ebox(e, pa, pb, ceiling - 0.16, ceiling, d - 0.32, d - 0.1, 2);
  m.ebox(e, pa, pa + 0.25, ceiling - 0.16, ceiling, 0, d - 0.32, 2);
  m.ebox(e, pb - 0.25, pb, ceiling - 0.16, ceiling, 0, d - 0.32, 2);
  m.ebox(e, pa - 0.22, pb + 0.22, ceiling + beam - 0.06, ceiling + beam + 0.02, d + 0.1, d + 0.24);

  const n = Math.ceil(o.rise / 0.17), r = o.rise / n, t = 0.32, sa = a - 0.4, sb = b + 0.4;
  m.paint(BLUE);
  if (near || n <= 2) for (let i = 0; i < n; i++) {
    const o0 = i ? d + (i - 1) * t : d, o1 = d + i * t + 0.015, top = y - i * r + 0.012;
    if (i) m.ebox(e, sa - 0.015, sb + 0.015, o.ground - 0.3, top, o0, o1, 1);
    else m.ebox(e, sa - 0.015, sb + 0.015, y - r, top, o0 - 0.3, o1, 1);
  } else m.faceTo([at(e, sa, y + 0.02, d), at(e, sb, y + 0.02, d), at(e, sb, o.ground + r / 2 + 0.02, d + (n - 1) * t + 0.02), at(e, sa, o.ground + r / 2 + 0.02, d + (n - 1) * t + 0.02)], 0, 1, 0);

  m.paint(WHITE).ebox(e, a - 0.55, b + 0.55, y + o.h, y + o.h + 0.2, 0, 0.17);
  for (const [s0, s1] of [[a - 0.45, a - 0.12], [b + 0.12, b + 0.45]]) {
    m.paint(WHITE).ebox(e, s0 - 0.08, s1 + 0.08, y, y + 0.6, 0, 0.1, 1);
    m.ebox(e, s0 < a ? s0 - 0.1 : s1, s0 < a ? s0 : s1 + 0.1, y, y + o.h, 0, 0.13, 3);
    k.pane(e, s0, s1, y + 0.6, y + o.h, 0.06, win);
  }
  m.paint(SHADE); oval(m, e, o.s, y + 1.2, 0.33, 0.82, 0.115);
  m.paint(DARKGLASS); oval(m, e, o.s, y + 1.2, 0.27, 0.75, 0.125);

  const q0 = 8.75, q1 = 9.7;
  m.paint(WHITE).wall(e, q0, q1, y, y + 2.1, 0, 0, 0.05);
  m.ebox(e, q0 - 0.13, q0, y, y + 2.1, 0, 0.11, 3); m.ebox(e, q1, q1 + 0.13, y, y + 2.1, 0, 0.11, 3);
  m.ebox(e, q0 - 0.15, q1 + 0.15, y + 2.1, y + 2.28, 0, 0.13);
  k.pane(e, q0 + 0.2, q1 - 0.2, y + 1.0, y + 1.9, 0.06, win);

  if (!near) return;
  m.paint(WHITE);
  const fill = (s0: number, s1: number) => {
    const len = s1 - s0;
    for (let u = 0.075; u < len - 0.05; u += 0.35) {
      const [x, , z] = at(e, s0 + u, 0, d - 0.15);
      m.box(x, y + 0.15, z, 0.045, 0.75, 0.045, e.tx, e.tz, 3);
    }
  };
  if (k.fine) { fill(pa + 0.15, a - 0.45); fill(b + 0.45, pb - 0.15); }
  for (const s of [sa + 0.05, sb - 0.05]) {
    const foot = d + (n - 0.5) * t;
    m.ebox(e, s - 0.05, s + 0.05, o.ground, o.ground + r + 0.95, foot - 0.05, foot + 0.05, 1);
    m.ebox(e, s - 0.05, s + 0.05, y, y + 0.95, d - 0.2, d - 0.1, 1);
    m.beam(at(e, s, y + 0.9, d - 0.15), at(e, s, o.ground + r + 0.9, foot), 0.07);
  }
  for (const s of o.cols?.at ?? []) {
    const [x, , z] = at(e, s, 0, o.cols!.out);
    m.box(x, y, z, 0.28, 0.14, 0.28, e.tx, e.tz, 1);
    m.box(x, ceiling - 0.28, z, 0.28, 0.12, 0.28, e.tx, e.tz, 2);
  }
}

export default {
  id: 'osm:way/614573905',
  keepCorrections: true,
  arrange(_city, model) {
    for (const o of model.doors ?? []) if (o.kind === 'porch') o.fit = { ceiling: o.ground + o.rise + 2.62, beam: 0.22, pitch: 0.4, gable: 0 };
  },
  draw(k) {
    if (k.lod === 2) return;
    const w = k.detail.walls.find((q) => q.front && !q.ring);
    if (!w) return;
    const e = w.e, near = k.lod === 0, m = k.m;
    cornice(k, e, near);
    for (const p of w.fit?.panels ?? []) {
      if (!p.win || p.blank || !p.n) continue;
      const c = p.a + p.bw / 2, h = Math.min(p.win.w, p.bw) / 2, y0 = p.base + p.win.sill;
      casing(m, e, c - h, c + h, y0, y0 + p.win.h, 0, near);
    }
    for (const g of k.detail.gables ?? []) {
      const L = g.lights;
      if (!L || g.end.e.nx * e.nx + g.end.e.nz * e.nz < 0.9) continue;
      const c = L.a + L.bw / 2, h = L.win.w / 2, y0 = L.y + L.win.sill;
      casing(m, g.end.e, c - h, c + h, y0, y0 + L.win.h, 0.03, near);
      if (near) m.paint(WHITE).ebox(g.end.e, c - 0.06, c + 0.06, y0, y0 + L.win.h, 0.03, 0.09, 3);
    }
    if (near) for (const B of w.fit?.bows ?? []) {
      for (let i = 0; i + 1 < B.outline.length; i++) {
        const [s0, o0] = B.outline[i], [s1, o1] = B.outline[i + 1];
        const f = edgeAB(pt2(e, s0, o0), pt2(e, s1, o1)), F = B.faces[i];
        m.paint(WHITE).ebox(f, 0, 0.1, B.y0, B.y1, 0, 0.04, 3); m.ebox(f, f.len - 0.1, f.len, B.y0, B.y1, 0, 0.04, 3);
        if (F && i === 1 && f.len > 2) {
          const c = F.a + F.bw / 2, h = Math.min(F.win.w, F.bw) / 2, y0 = F.y + F.win.sill;
          casing(m, f, c - h, c + h, y0, y0 + F.win.h, 0, true);
        }
      }
    }
    for (const o of k.doors) if (o.kind === 'porch' && o.wall === w) porch(k, o, near);
  },
} satisfies Site;
