
import { SURF, at, cloneStyle, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import { bend, drawn, onArc, type Arc } from '../curve.ts';
import { MeshBuf } from '../mesh.ts';
import { forced, layout } from '../model.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf6f6f4 };
const GOLD: Surf = { s: SURF.plain, c: 0xdcc89a };
const SLATE: Surf = { s: SURF.plain, c: 0x6f7c8c };
const RIM: Surf = { s: SURF.plain, c: 0x56606c };
const STONE: Surf = { s: SURF.dressed, c: 0xd2c4b0 };
const CASING: Surf = { s: SURF.stucco, c: 0xd6cabb };
const GREY: Surf = { s: SURF.panel, c: 0x7d868e };
const ROD: Surf = { s: SURF.metal, c: 0x8c9298 };
const SOFFIT: Surf = { s: SURF.plain, c: 0x9a9c9c };

type Q = [number, number][];
const H = 0.72, T = 0.11, Y = 7.8, O = 0.09;
const rect = (x0: number, y0: number, x1: number, y1: number): Q => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
function ring(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n: number, t = T, thin = t): Q[] {
  const out: Q[] = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + ((a1 - a0) * i) / n, b = a0 + ((a1 - a0) * (i + 1)) / n;
    const P = (u: number, k: number): [number, number] => [cx + Math.cos(u) * (rx - t * k), cy + Math.sin(u) * (ry - thin * k)];
    out.push([P(a, 0), P(b, 0), P(b, 1), P(a, 1)]);
  }
  return out;
}
const stem = (x: number, w = T): Q[] => [rect(x - w / 2, 0, x + w / 2, H), rect(x - 0.14, 0, x + 0.14, 0.04), rect(x - 0.14, H - 0.04, x + 0.14, H)];
function glyph(ch: string, n: number): Q[] {
  switch (ch) {
    case 'I': return stem(0);
    case 'L': return [rect(-0.24, 0, -0.24 + T, H), rect(-0.24, 0, 0.26, 0.07), [[0.2, 0.07], [0.26, 0.07], [0.3, 0.2], [0.27, 0.2]], rect(-0.32, H - 0.04, -0.05, H), rect(-0.32, 0, -0.24, 0.04)];
    case 'N': return [...stem(-0.25, 0.06), ...stem(0.25, 0.06), [[-0.28, H], [-0.28, H - 0.16], [0.28, 0], [0.28, 0.16]]];
    case 'O': return ring(0, H / 2, 0.37, H / 2, 0, Math.PI * 2, n, 0.13, 0.06);
    default: return [...ring(0, H * 0.74, 0.23, H * 0.26, 0.25, Math.PI * 1.5, n / 2, 0.1, 0.07), ...ring(0, H * 0.26, 0.25, H * 0.26, Math.PI / 2, -Math.PI + 0.25, n / 2, 0.1, 0.07)];
  }
}

const FONT: Record<string, string> = {
  A: '0,0 2,6 4,0|1,2 3,2', B: '0,0 0,6 3,6 4,5 4,4 3,3 0,3|3,3 4,2 4,1 3,0 0,0', C: '4,5 3,6 1,6 0,5 0,1 1,0 3,0 4,1',
  E: '4,6 0,6 0,0 4,0|0,3 3,3', F: '4,6 0,6 0,0|0,3 3,3', G: '4,5 3,6 1,6 0,5 0,1 1,0 3,0 4,1 4,3 2,3',
  H: '0,0 0,6|4,0 4,6|0,3 4,3', I: '2,0 2,6', L: '0,6 0,0 4,0', M: '0,0 0,6 2,2 4,6 4,0', N: '0,0 0,6 4,0 4,6',
  O: '1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0', P: '0,0 0,6 3,6 4,5 4,4 3,3 0,3', R: '0,0 0,6 3,6 4,5 4,4 3,3 0,3|2,3 4,0',
  S: '4,5 3,6 1,6 0,5 0,4 4,2 4,1 3,0 1,0 0,1', T: '0,6 4,6|2,6 2,0', U: '0,6 0,1 1,0 3,0 4,1 4,6', V: '0,6 2,0 4,6',
  Y: '0,6 2,3 4,6|2,3 2,0', '-': '0.5,3 3.5,3',
};

function shape(m: MeshBuf, e: Edge, s: number, y: number, q: Q, o: number, deep: boolean) {
  const f = q.map(([u, v]) => at(e, s + u, y + v, o));
  m.faceTo(f, e.nx, 0, e.nz);
  if (!deep) return;
  const cu = q.reduce((a, p) => a + p[0], 0) / q.length, cv = q.reduce((a, p) => a + p[1], 0) / q.length;
  for (let i = 0; i < q.length; i++) {
    const [u0, v0] = q[i], [u1, v1] = q[(i + 1) % q.length], du = (u0 + u1) / 2 - cu, dv = (v0 + v1) / 2 - cv;
    m.faceTo([f[i], f[(i + 1) % q.length], at(e, s + u1, y + v1, 0), at(e, s + u0, y + v0, 0)], e.tx * du, dv, e.tz * du);
  }
}

function subtitle(m: MeshBuf, e: Edge, text: string, s0: number, s1: number, y: number, h: number) {
  const adv = (s1 - s0) / text.length, k = h / 6, kw = Math.min(k, (adv * 0.72) / 4), t = h * 0.09;
  [...text].forEach((ch, i) => {
    const g = FONT[ch];
    if (!g) return;
    const x0 = s0 + (i + 0.5) * adv - 2 * kw;
    for (const line of g.split('|')) {
      const p = line.split(' ').map((v) => v.split(',').map(Number)).map(([u, v]) => [x0 + u * kw, y + v * k]);
      for (let j = 0; j + 1 < p.length; j++) {
        const [ax, ay] = p[j], [bx, by] = p[j + 1], l = Math.hypot(bx - ax, by - ay), ux = ((bx - ax) / l) * t, uy = ((by - ay) / l) * t;
        shape(m, e, 0, 0, [[ax - ux * 0.6 + uy, ay - uy * 0.6 - ux], [bx + ux * 0.6 + uy, by + uy * 0.6 - ux], [bx + ux * 0.6 - uy, by + uy * 0.6 + ux], [ax - ux * 0.6 - uy, ay - uy * 0.6 + ux]], 0.04, false);
      }
    }
  });
}

let flat: MeshBuf | undefined;
function on(k: MassSite, A: Arc | undefined, lay: (m: MeshBuf) => void) {
  if (!A) return lay(k.m);
  const tmp = (flat ??= new MeshBuf(2048));
  tmp.nv = tmp.ni = 0;
  lay(tmp);
  bend(A, tmp, k.m);
}

function bays(w: Wall, win: Win, bay: number, margin: number, force: (r: Wall['runs'][0]) => number) {
  const out: number[] = [];
  for (const r of w.runs) {
    const [n, bw, a] = layout(r.s0, r.s1, bay, margin, win, force(r));
    for (let i = 0; i < n; i++) out.push(a + (i + 0.5) * bw);
  }
  return out;
}

function dress(k: MassSite, w: Wall) {
  const st = w.style, g = st.ground, top = st.top, e = w.e, y0 = k.mass.y0;
  if (!g || !top || !st.floors) return;
  const near = k.lod === 0, A = w.arc;
  const u0 = y0 + g.h, uy = u0 + st.floors * st.floorH;
  const doors = k.doors.filter((o) => o.wall === w || (A && o.wall.arc === A));
  const cut = (s: number, hw: number, y: number) => (w.fit?.cuts ?? []).some((c) => (!c.coat || c.blank) && c.s0 < s + hw - 0.05 && c.s1 > s - hw + 0.05 && c.y0 < y + 1 && c.y1 > y);
  const box = (m: MeshBuf, a: number, b: number, p: number, q: number, d: number) => (near ? m.relief(e, a, b, p, q, d) : m.wall(e, a, b, p, q, a, p, d));
  on(k, A, (m) => {
    m.paint(STONE);
    const hw = st.win.w / 2, ys = u0 + st.win.sill, yh = ys + st.win.h;
    for (const s of bays(w, st.win, st.bay, st.margin, (r) => forced(w, r))) {
      if (cut(s, hw, ys)) continue;
      box(m, s - hw - 0.08, s + hw + 0.08, yh, yh + 0.24, 0.06);
      if (near) box(m, s - hw - 0.12, s + hw + 0.12, yh + 0.24, yh + 0.32, 0.11);
      box(m, s - hw - 0.06, s + hw + 0.06, ys - 0.24, ys, 0.1);
    }
    if (!w.taken.length) {
      const gw = g.win.w / 2, open = bays(w, g.win, g.bay, 0.1, (r) => forced(w, r, g)).filter((s) => !cut(s, gw, y0 + g.win.sill) && !doors.some((o) => Math.abs(o.s - s) < o.w / 2 + 0.05 + gw));
      const gaps = [...open.map((s) => [s - gw, s + gw]), ...doors.map((o) => [o.s - o.w / 2 - 0.2, o.s + o.w / 2 + 0.2]), ...(w.fit?.cuts ?? []).filter((c) => c.y0 < y0 + 0.5).map((c) => [c.s0, c.s1])].sort((a, b) => a[0] - b[0]);
      let s = 0;
      for (const [a, b] of [...gaps, [e.len, e.len]]) {
        if (a - s > 0.1) { box(m, s, a, y0 - 0.6, y0 + 0.55, 0.07); if (near) box(m, s, a, y0 + 0.55, y0 + 0.65, 0.1); }
        s = Math.max(s, b);
      }
    }
    if (!near) return;
    m.paint(WHITE);
    for (const s of bays(w, st.win, st.bay, st.margin, (r) => forced(w, r))) if (!cut(s, hw, ys)) m.relief(e, s - 0.06, s + 0.06, ys, yh, 0.02, true);
    for (const s of bays(w, top.win, top.bay, 0.1, (r) => forced(w, r, top))) if (!cut(s, top.win.w / 2, uy + top.win.sill)) m.relief(e, s - 0.06, s + 0.06, uy + top.win.sill, uy + top.win.sill + top.win.h, 0.02, true);
    m.paint(CASING);
    const tw = top.win.w / 2, ts = uy + top.win.sill, th = ts + top.win.h, c = 0.14;
    for (const s of bays(w, top.win, top.bay, 0.1, (r) => forced(w, r, top))) {
      if (cut(s, tw, ts)) continue;
      box(m, s - tw - c, s + tw + c, th, th + c, 0.06);
      box(m, s - tw - c, s + tw + c, ts - c, ts, 0.08);
      box(m, s - tw - c, s - tw, ts, th, 0.06);
      box(m, s + tw, s + tw + c, ts, th, 0.06);
    }
  });
}

export default {
  id: 'osm:way/512612026',
  keepCorrections: true,
  style(st) {
    st.wall = { s: SURF.brick, c: 0xe0947a };
    if (st.ground) st.ground.wall = { s: SURF.brick, c: 0xe0947a };
  },
  arrange(_city, model) {
    for (const d of model.detail!) {
      const st = d.style, ids = d.ids.get(st);
      if (!st.ground || !st.top || !ids) continue;
      const shell = cloneStyle(st);
      shell.ground!.frontOnly = true;
      shell.win.floorH = shell.win.sill + shell.win.h;
      d.ids.set(shell, ids);
      d.style = shell;
      for (const A of d.arcs ?? []) {
        const c = cloneStyle(A.wall.style);
        c.ground!.bays = c.top!.bays = 5;
        d.ids.set(c, d.ids.get(A.wall.style)!);
        A.wall.style = c; A.wall.bays = 5;
        for (const f of A.facets) f.style = c;
      }
    }
  },
  draw(k) {
    const A = k.detail.arcs?.[0];
    if (!A) return;
    const base = k.mass.y0, L = A.s[A.s.length - 1], yb = base + 8.74, near = k.lod === 0;
    k.m.paint(STONE).sweep(k.mass.poly[0], k.lod ? [[0.1, yb], [0.1, yb + 0.22]] : [[0, yb], [0.1, yb], [0.1, yb + 0.22], [0, yb + 0.25]]);
    const seg = k.lod === 2 ? 5 : k.lod ? 10 : 24, y0 = base + 3.5, y1 = y0 + 0.4, D = 1.3, c0 = 0.1, c1 = L - 0.1;
    const Q = (s: number, y: number, o: number): P3 => { const [x, z] = onArc(A, s, o); return [x, y, z]; };
    const dir = (s: number): [number, number] => { const a = onArc(A, s, 0), b = onArc(A, s, 1); return [b[0] - a[0], b[1] - a[1]]; };
    for (let i = 0; i < seg; i++) {
      const u = c0 + ((c1 - c0) * i) / seg, v = c0 + ((c1 - c0) * (i + 1)) / seg, [nx, nz] = dir((u + v) / 2);
      k.m.paint(GREY).faceTo([Q(u, y0, D), Q(v, y0, D), Q(v, y1, D), Q(u, y1, D)], nx, 0, nz);
      k.m.faceTo([Q(u, y1, 0), Q(v, y1, 0), Q(v, y1, D), Q(u, y1, D)], 0, 1, 0);
      k.m.paint(SOFFIT).faceTo([Q(u, y0, 0), Q(v, y0, 0), Q(v, y0, D), Q(u, y0, D)], 0, -1, 0);
    }
    k.m.paint(GREY);
    for (const [s, sg] of [[c0, -1], [c1, 1]]) { const [nx, nz] = dir(s); k.m.faceTo([Q(s, y0, 0), Q(s, y0, D), Q(s, y1, D), Q(s, y1, 0)], nz * sg, 0, -nx * sg); }
    if (k.lod === 2) return;
    if (near) {
      k.m.paint(ROD);
      for (let i = 0; i <= 5; i++) { const s = 0.4 + ((L - 0.8) * i) / 5; k.m.beam(Q(s, y1, D - 0.15), Q(s, y1 + 0.75, 0), 0.035); }
    }
    for (const w of drawn(k.detail)) if (!w.ring && (w.arc || w.front || w.e.nx > 0.7 || (near && w.e.nz > 0.7))) dress(k, w);

    on(k, A, (m) => {
      const e = A.wall.e, pitch = 1.08, word = 'ILLINOIS', c = L / 2 + 1.6;
      const s0 = c - (pitch * (word.length - 1)) / 2, a = s0 - 0.35, z = s0 + pitch * 7 + 0.35;
      m.paint(WHITE);
      [...word].forEach((ch, i) => { for (const q of glyph(ch, near ? 16 : 8)) shape(m, e, s0 + i * pitch, base + Y, q, O, near); });
      m.relief(e, a, z, base + Y - 0.17, base + Y, O, !near);
      if (near) subtitle(m, e, 'UNIVERSITY OF ILLINOIS AT URBANA - CHAMPAIGN', a + 0.1, z - 0.1, base + Y - 0.45, 0.2);
      const si = a - 0.85, y = base + Y - 0.4;
      m.paint(RIM); shape(m, e, si, y, rect(-0.45, 0, 0.45, 1.14), 0.06, near);
      m.paint(SLATE); shape(m, e, si, y, rect(-0.4, 0.05, 0.4, 1.09), 0.08, false);
      m.paint(GOLD);
      for (const q of [rect(-0.1, 0.2, 0.1, 0.94), rect(-0.24, 0.2, 0.24, 0.34), rect(-0.24, 0.8, 0.24, 0.94)]) shape(m, e, si, y, q, 0.11, near);
    });
  },
} satisfies Site;
