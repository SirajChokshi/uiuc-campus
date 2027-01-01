
import { SURF, pt2, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import type { City, Wall } from '../model.ts';
import type { Lights } from '../place.ts';
import type { Edge } from '../poly.ts';
import type { RoofPlan } from '../roof.ts';
import { MODE, TRIM, type Win } from '../style.ts';
import type { Look, MassSite } from './pc-campus-site.ts';
import { Pen, archY, dim, fitOf, plain, type Q2 } from './pc-campus-kit.ts';

export const IRWIN = 'osm:way/137475332';

const HALF = 3.4, PIER = 1.0, PIER_TOP = 2.55, NECK = 1.3, SPRING = 4.25, CREST = 5.55, THICK = 0.45, FACE = 0.03;
const ROOF_EAVE = 1.5, ROOF_RISE = 4.6;
const IRON = plain(0x232222, SURF.metal);

interface Shaped { s0: number; s1: number; half: number; rise: number;   back: number; lights?: Lights }
const shaped = new WeakMap<Wall, Shaped[]>();
const cased = new WeakSet<Lights>();

function casements(city: City, like: Win, c: number, y: number, w: number, h: number, n: number): Lights {
  const pad = 0.3;
  const win: Win = { ...like, mode: MODE.punched, w, h, sill: pad, floorH: h + 2 * pad, group: 1, cols: 3 * n, rows: 6, trimBits: TRIM.sill, barred: true, band: 0, lift: 0, uneven: 0, fit: 0, recess: 0.1, deep: undefined, splay: undefined, slab: undefined, base: undefined };
  return { id: city.addStyle(win), win, pat: 'grouped', a: c - w / 2 - pad, n: 1, bw: w + 2 * pad, y: y - pad };
}

function arrange(city: City, w: Wall, west: boolean) {
  const fit = fitOf(w);
  for (const c of [...fit.crests]) {
    if (c.kind !== 'gable' || c.back <= 0) continue;
    const mid = (c.s0 + c.s1) / 2, half = (c.s1 - c.s0) / 2, k = half / HALF;
    shaped.set(w, [...(shaped.get(w) ?? []), { s0: c.s0, s1: c.s1, half, rise: c.rise, back: c.back, lights: west ? undefined : casements(city, w.style.win, mid, c.y + 0.75, 2.0 * Math.min(1, k), 2.3, 2) }]);
    fit.crests = fit.crests.filter((o) => o !== c); fit.crossings.push([c.s0, c.s1]);
  }
  for (const d of fit.dormers) {
    const L = d.lights;
    if (L?.id) { d.lights = { ...L, ...casements(city, L.win, L.a + (L.n * L.bw) / 2, L.y + L.win.sill, L.win.w, L.win.h, Math.max(1, L.win.group)) }; cased.add(d.lights); }
  }
}

function opened(R: RoofPlan, e: Edge, s0: number, s1: number): RoofPlan {
  const along = (q: P3) => (q[0] - e.a[0]) * e.tx + (q[2] - e.a[1]) * e.tz, off = (q: P3) => Math.abs((q[0] - e.a[0]) * e.nx + (q[2] - e.a[1]) * e.nz);
  const mix = (u: P3, v: P3, t: number): P3 => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t];
  return { ...R, eaves: R.eaves.flatMap((v) => {
    const a = along(v.q[0]), b = along(v.q[1]);
    if (v.rake || off(v.q[0]) > 0.5 || off(v.q[1]) > 0.5 || Math.abs(b - a) < 0.1 || Math.max(a, b) <= s0 || Math.min(a, b) >= s1) return [v];
    const [t0, t1] = [(s0 - a) / (b - a), (s1 - a) / (b - a)].sort((x, z) => x - z);
    const piece = (u: number, w: number) => ({ ...v, q: [mix(v.q[0], v.q[1], u), mix(v.q[0], v.q[1], w), mix(v.q[3], v.q[2], w), mix(v.q[3], v.q[2], u)] });
    return [...(t0 > 0.005 ? [piece(0, t0)] : []), ...(t1 < 0.995 ? [piece(t1, 1)] : [])];
  }) };
}

function glaze(b: MeshBuf, p: Pen, L: Lights, wall: Surf, o: number) {
  b.paint(wall, L.id, L.bw).wall(p.e, L.a, L.a + L.bw, L.y, L.y + L.win.floorH, 0, 0, o);
}
function head(p: Pen, c: number, w: number, top: number, wall: Surf, stone: Surf, o: number, ring = 0.3) {
  const hw = w / 2;
  p.arch(c, hw, top, Math.min(0.38, hw * 0.26), ring, wall, stone, o + 0.025);
}

function quoins(p: Pen, edge: number, dir: number, y0: number, y1: number, o: number, stone: Surf) {
  p.paint(stone);
  let i = 0;
  for (let y = y0; y + 0.2 <= y1; y += 0.78, i++) {
    const len = i % 2 ? 0.42 : 0.62, a = dir > 0 ? edge : edge - len;
    p.block(a, a + len, y, y + 0.2, 0, o + 0.02);
  }
}

function cap(p: Pen, s0: number, s1: number, y: number, o: number, stone: Surf, t = 0.16) {
  p.paint(stone).b.ebox(p.e, s0 - 0.08, s1 + 0.08, y, y + t, o - THICK - 0.06, o + 0.09, 0);
}

function gable(k: MassSite, w: Wall, G: Shaped) {
  const p = new Pen(k, w.e), b = p.b, mid = (G.s0 + G.s1) / 2, y = k.mass.y1, sx = G.half / HALF, sy = G.rise / CREST, st = w.style;
  const X = (x: number) => mid + x * sx, Y = (h: number) => y + h * sy;
  const wall = st.wall, stone: Surf = { s: SURF.dressed, c: st.trim.c }, far = k.lod > 1;
  const n = far ? 4 : p.near ? 12 : 6, foot = y - 0.3;
  const left: Q2[] = [[-HALF, PIER_TOP], [-HALF + PIER, PIER_TOP], [-HALF + PIER, PIER_TOP - 0.12], [-NECK, SPRING - 0.75], [-NECK, SPRING]];
  for (let i = 1; i <= n / 2; i++) { const t = (i / n) * Math.PI; left.push([-NECK * Math.cos(t), SPRING + (CREST - SPRING) * Math.sin(t)]); }
  const line: Q2[] = [...left, ...left.slice(0, -1).reverse().map(([x, h]): Q2 => [-x, h])].map(([x, h]) => [X(x), Y(h)]);
  const back = Math.max(G.back, 1), rw = G.half - 0.25, r0 = Y(ROOF_EAVE), r1 = Y(ROOF_RISE), under = -THICK + FACE + 0.05;
  const outer = far ? [[X(-HALF), Y(PIER_TOP)], [X(-HALF + PIER), Y(PIER_TOP)], [X(-NECK), Y(SPRING - 0.5)], [X(-NECK * 0.7), Y(CREST - 0.3)], [X(NECK * 0.7), Y(CREST - 0.3)], [X(NECK), Y(SPRING - 0.5)], [X(HALF - PIER), Y(PIER_TOP)], [X(HALF), Y(PIER_TOP)]] as Q2[] : line;
  if (k.col) {
    b.ebox(w.e, X(-HALF), X(HALF), y, Y(PIER_TOP), -THICK, FACE, 1);
    b.wall(w.e, X(-NECK), X(NECK), Y(PIER_TOP), Y(CREST), 0, 0, 0);
    for (const sg of [-1, 1]) p.face([p.P(mid + sg * rw, r0, 0), p.P(mid, r1, 0), p.P(mid, r1, -back), p.P(mid + sg * rw, r0, -back)], sg, 1, 0);
    return;
  }
  p.paint(wall, k.gr);
  for (let i = 0; i < outer.length - 1; i++) {
    const [a, ha] = outer[i], [z, hz] = outer[i + 1];
    if (z - a > 1e-3) { b.wall(w.e, a, z, foot, ha, a, foot - k.mass.y0, FACE, hz); p.poly([[a, y], [z, y], [z, hz], [a, ha]], FACE - THICK, true); }
    p.rim(outer[i], outer[i + 1], FACE - THICK, FACE, ha - hz, z - a);
  }
  p.rim([outer[0][0], foot], outer[0], FACE - THICK, FACE, -1, 0);
  p.rim([outer[outer.length - 1][0], foot], outer[outer.length - 1], FACE - THICK, FACE, 1, 0);

  const roof = k.detail.style.roof;
  for (const sg of [-1, 1]) {
    const e0 = mid + sg * (rw + 0.4), e1 = r0 - ((r1 - r0) / rw) * 0.4;
    p.paint(roof).face([p.P(e0, e1, under), p.P(mid, r1, under), p.P(mid, r1, -back), p.P(e0, e1, -back)], sg * 0.6, 1, 0);
    p.paint(wall).poly([[mid + sg * HALF * sx, y], [mid + sg * HALF * sx, r0 - 0.1], [mid, r1], [mid, y]], -back, true);
    if (!far) p.paint(wall).rim([e0 - sg * 0.35, foot], [e0 - sg * 0.35, r0], -back, under, sg, 0);
  }
  if (far) return;

  p.paint(stone);
  for (let i = 0; i < line.length - 1; i++) {
    const [a, ha] = line[i], [z, hz] = line[i + 1], dx = z - a, dy = hz - ha, l = Math.hypot(dx, dy);
    if (dx < 1e-3 || Math.abs(dy) < 1e-3) continue;
    const ox = (-dy / l) * 0.05, oy = (dx / l) * 0.05, t = 0.14;
    const A: Q2 = [a + ox, ha + oy], Z: Q2 = [z + ox, hz + oy], a2: Q2 = [a - ox * 2, ha - t], z2: Q2 = [z - ox * 2, hz - t];
    p.poly([a2, z2, Z, A], FACE + 0.05);
    p.rim(A, Z, FACE - THICK - 0.04, FACE + 0.05, -dy, dx);
    if (p.near) p.rim(a2, z2, FACE, FACE + 0.05, 0, -1);
  }
  cap(p, X(-HALF), X(-HALF + PIER), Y(PIER_TOP), FACE, stone); cap(p, X(HALF - PIER), X(HALF), Y(PIER_TOP), FACE, stone);
  cap(p, X(-NECK) - 0.05, X(-NECK + 0.4), Y(SPRING - 0.45), FACE, stone); cap(p, X(NECK - 0.4), X(NECK) + 0.05, Y(SPRING - 0.45), FACE, stone);
  b.paint(stone).ebox(w.e, X(-0.45), X(0.45), Y(CREST) - 0.3, Y(CREST) + 0.12, FACE - THICK - 0.02, FACE + 0.02, 3);
  cap(p, X(-0.55), X(0.55), Y(CREST) + 0.1, FACE + 0.03, stone, 0.18);
  if (!G.lights) return;
  p.paint(stone);
  for (const sg of [-1, 1]) { const x = X(sg * (NECK - 0.2)); p.block(x - 0.14, x + 0.14, Y(SPRING - 1.35), Y(SPRING - 0.45), FACE, FACE + 0.04); }
  const L = G.lights, top = L.y + L.win.sill + L.win.h;
  glaze(b, p, L, wall, FACE + 0.015);
  head(p, mid, L.win.w, top, wall, stone, FACE + 0.04);
  p.paint(stone).block(mid - L.win.w / 2 - 0.15, mid + L.win.w / 2 + 0.15, L.y + L.win.sill - 0.14, L.y + L.win.sill, FACE, FACE + 0.12);
  for (const sg of [-1, 1]) quoins(p, X(sg * HALF), -sg, k.mass.y0 + st.plinthH + 0.35, Y(PIER_TOP) - 0.3, FACE, stone);
  const ah = Y(SPRING - 0.9);
  p.paint(IRON).block(mid - 0.06, mid + 0.06, ah, ah + 1.1 * sy, FACE, FACE + 0.07);
  if (p.near) for (const sg of [-1, 1]) {
    p.poly([[mid, ah + 1.0 * sy], [mid + sg * 0.3, ah + 1.25 * sy], [mid + sg * 0.22, ah + 1.35 * sy], [mid, ah + 1.15 * sy]], FACE + 0.06);
    p.poly([[mid, ah + 0.15 * sy], [mid + sg * 0.22, ah], [mid + sg * 0.18, ah - 0.08], [mid, ah + 0.05]], FACE + 0.06);
  }
}

const TRANSOM = 0.34, ARCH = 0.48, RING = 0.34;

function portal(k: MassSite, w: Wall) {
  const o = k.doors.find((d) => d.main && d.wall === w);
  if (!o || o.w < 3 || o.h > 2.8 || k.lod > 1) return;
  const p = new Pen(k, w.e), st = w.style, stone: Surf = { s: SURF.dressed, c: st.trim.c }, y = o.ground + o.rise, hw = o.w / 2 + 0.03;
  const foot = y + o.h - 0.04, top = foot + TRANSOM + ARCH, spring = top - ARCH, D = 0.24, O = D + 0.07, n = p.near ? 10 : 6;
  const Y = (x: number) => archY(hw, ARCH, top, x), S = (i: number) => -hw + (2 * hw * i) / n;
  const frame = plain(0xeee8da), glazing = plain(0x3a444c, SURF.glass);
  p.paint(frame).rect(o.s - hw, o.s + hw, foot, spring, D + 0.005);
  p.paint(glazing);
  for (let i = 0; i < n; i++) { const a = S(i), z = S(i + 1); p.poly([[o.s + a, foot + 0.12], [o.s + z, foot + 0.12], [o.s + z, Y(z)], [o.s + a, Y(a)]], D + 0.015); }
  p.paint(frame);
  const bars = 8;
  for (let i = 0; i <= bars; i++) {
    const x = Math.min(hw - 0.05, Math.max(-hw + 0.05, -hw + (2 * hw * i) / bars)), t = i % 2 ? 0.025 : 0.05;
    p.rect(o.s + x - t, o.s + x + t, foot + 0.1, Y(x) + 0.02, D + 0.03);
  }
  p.rect(o.s - hw, o.s + hw, spring - 0.03, spring + 0.03, D + 0.03);
  for (const sg of [-1, 1]) p.rim([o.s + sg * hw, foot], [o.s + sg * hw, spring], 0, D, sg, 0);
  p.rim([o.s - hw, foot], [o.s + hw, foot], 0, D + 0.005, 0, -1);
  p.arch(o.s, hw, top, ARCH, RING, dim(st.wall, 0.95), stone, D, false, true);
  p.paint(stone);
  const jw = 0.27;
  for (const sg of [-1, 1]) {
    const x = o.s + sg * (hw - 0.03), a = sg > 0 ? x : x - jw;
    p.b.ebox(w.e, a, a + jw, y, spring, 0, O - 0.02, 3);
    const j = o.s + sg * (hw + jw / 2);
    p.b.ebox(w.e, j - 0.3 + sg * 0.06, j + 0.3 + sg * 0.06, spring - 0.22, spring + 0.16, 0, O + 0.03, 0);
  }
  for (const [f, up] of [[0, 0.18], [-0.62, 0.04], [0.62, 0.04]]) {
    const x = f * hw, ya = Y(x);
    p.b.paint(stone).ebox(w.e, o.s + x - (f ? 0.1 : 0.13), o.s + x + (f ? 0.1 : 0.13), ya - 0.03, ya + RING + 0.06 + up, D, O + 0.05, 0);
  }
  const ly = top + 0.72, [lx, , lz] = p.P(o.s, ly, 0.55);
  if (ly + 0.5 < k.mass.y1 + 0.2) {
    p.paint(IRON).b.ebox(w.e, o.s - 0.04, o.s + 0.04, ly + 0.15, ly + 0.23, 0, 0.5, 0);
    p.b.paint(plain(0xe8d6a8, SURF.lamp)).cyl(lx, ly - 0.05, lz, 0.12, 0.15, 0.32, 6, false);
    p.paint(IRON).b.cyl(lx, ly + 0.27, lz, 0.19, 0.03, 0.16, 6); p.b.cyl(lx, ly - 0.13, lz, 0.05, 0.13, 0.08, 6, false);
  }
}

function brackets(k: MassSite, w: Wall) {
  const st = w.style, out = st.overhang * 0.85, y = k.mass.y1 - 0.25, p = new Pen(k, w.e);
  if (out < 0.3) return;
  const gaps = [...(shaped.get(w) ?? []), ...w.fit!.dormers].map((g) => [g.s0, g.s1]).sort((a, b) => a[0] - b[0]);
  const wood = dim({ s: SURF.dressed, c: st.trim.c }, 0.95);
  let from = 0.25;
  for (const [a, z] of [...gaps, [w.e.len - 0.25, w.e.len]]) {
    if (a - from > 1.5) for (const c of [from + 0.45, a - 0.45]) for (const s of [c - 0.22, c + 0.22]) {
      const t = 0.07;
      p.paint(wood);
      const A = (o: number, h: number, d: number) => p.P(s + d, y + h, o);
      const prof: Q2[] = [[0, 0], [out, 0], [out, -0.18], [out * 0.45, -0.45], [0.12, -0.95], [0, -0.95]];
      for (const d of [-t, t]) p.face(prof.map(([o, h]) => A(o, h, d)), d, 0, 0);
      for (let i = 2; i < 5; i++) p.face([A(prof[i - 1][0], prof[i - 1][1], -t), A(prof[i - 1][0], prof[i - 1][1], t), A(prof[i][0], prof[i][1], t), A(prof[i][0], prof[i][1], -t)], 0, -1, 1);
    }
    from = z;
  }
}

function draw(k: MassSite) {
  if (k.mass.part !== 0) return;
  for (const w of k.detail.walls) {
    for (const G of shaped.get(w) ?? []) gable(k, w, G);
    if (k.col || !w.fit || w.e.nx < 0.9 || k.lod > 1) continue;
    const p = new Pen(k, w.e), stone: Surf = { s: SURF.dressed, c: w.style.trim.c };
    for (const d of w.fit.dormers) {
      const L = d.lights;
      if (d.kind === 'wall' && L?.id && cased.has(L)) head(p, L.a + L.bw / 2, L.win.w, L.y + L.win.sill + L.win.h, d.surf, stone, 0.08);
    }
    for (const q of w.fit.panels) if (q.win && q.id && q.rows === 1) {
      if (k.bw) continue;
      for (let i = 0; i < q.n; i++) head(p, q.a + (i + 0.5) * q.bw, q.win.w, q.base + q.win.sill + q.win.h, q.wall, stone, 0.06, 0.34);
    }
    portal(k, w);
    if (p.near && shaped.has(w)) brackets(k, w);
  }
}

export const irwin: Look = {
  arrange(city, m) {
    const i = m.masses.findIndex((q) => q.part === 0);
    if (i < 0) return;
    const d = m.detail![i];
    for (const w of d.walls) {
      if (!w.fit || Math.abs(w.e.nx) < 0.9) continue;
      arrange(city, w, w.e.nx < 0);
      for (const G of shaped.get(w) ?? []) {
        d.roof = opened(d.roof, w.e, G.s0, G.s1);
        const want = (ROOF_RISE / CREST) * G.rise, mid = (G.s0 + G.s1) / 2;
        let back = 0.5;
        while (back < 6.5 && d.roof.heightAt(...pt2(w.e, mid, -back)) < m.masses[i].y1 + want) back += 0.25;
        G.back = Math.min(6.3, back + 0.25);
      }
    }
  },
  draw, collide: draw,
};
