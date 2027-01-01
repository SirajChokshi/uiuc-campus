import { MODE, SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const quad = (m: MeshBuf, p: P3[], n: P3) => m.faceTo(p, n[0], n[1], n[2]);
const flat = (m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up = 1) => quad(m, [at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], [0, up, 0]);
const side = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, k: number) => quad(m, [at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], [e.tx * k, 0, e.tz * k]);
const face = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);
function board(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (s1 - s0 < 0.01 || y1 - y0 < 0.01) return;
  if (k.lod === 0) k.m.relief(e, s0, s1, y0, y1, d); else face(k.m, e, s0, s1, y0, y1, d);
}
const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const outOf = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz;

function glaze(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, like: Win, cols = 1, rows = 2, frame = like.frame) {
  const w = Math.round((s1 - s0) * 20) / 20, h = Math.round((y1 - y0) * 20) / 20;
  const id = k.kit.id(`city|${w}|${h}|${frame}|${cols}|${rows}|${like.room}|${like.lit}`, { ...like, mode: MODE.punched, floorH: h, w, h, sill: 0, cols, rows, group: 1, trimBits: 0, trim: frame, frame, frameW: 0.06, band: 0, lift: 0, uneven: 0, barred: true, slab: undefined, splay: 0, recess: 0.05 });
  k.m.paint(paint(frame), id, s1 - s0).wall(e, s0, s1, y0, y1, 0, 0, o);
}

const wallTo = (k: MassSite, nx: number, nz: number) => k.detail.walls.filter((w) => !w.ring && w.e.nx * nx + w.e.nz * nz > 0.8).sort((a, b) => b.e.len - a.e.len)[0];

function slab(k: MassSite, p: P3[], top: Surf, under: Surf, th = 0.16) {
  const m = k.m;
  quad(m.paint(top), p, [0, 1, 0]);
  if (k.lod === 2) return;
  const q = p.map((v): P3 => [v[0], v[1] - th, v[2]]);
  quad(m.paint(under), q, [0, -1, 0]);
  if (k.lod > 0) return;
  const cx = p.reduce((a, v) => a + v[0], 0) / p.length, cz = p.reduce((a, v) => a + v[2], 0) / p.length;
  for (let i = 0; i < p.length; i++) {
    const j = (i + 1) % p.length;
    quad(m, [p[i], p[j], q[j], q[i]], [(p[i][0] + p[j][0]) / 2 - cx, 0, (p[i][2] + p[j][2]) / 2 - cz]);
  }
}

function xgable(k: MassSite, e: Edge, c: number, w: number, y0: number, eave: number, rise: number, o: number, back: number, wall: Surf, trim: Surf, over = 0.3) {
  const m = k.m, a = c - w / 2, b = c + w / 2, top = eave + rise, roofS = k.detail.style.roof, n: P3 = [e.nx, 0, e.nz];
  m.paint(wall);
  if (eave > y0 + 0.01) {
    face(m, e, a, b, y0, eave, o);
    side(m, e, a, y0, eave, o - back, o, -1); side(m, e, b, y0, eave, o - back, o, 1);
  }
  quad(m, [at(e, a, eave, o), at(e, b, eave, o), at(e, c, top, o)], n);
  const drop = (over * rise) / (w / 2), lift = 0.1;
  for (const d of [-1, 1]) {
    const s = c + d * (w / 2 + over);
    slab(k, [at(e, c, top + lift, o + over), at(e, s, eave + lift - drop, o + over), at(e, s, eave + lift - drop, o - back), at(e, c, top + lift, o - back)], roofS, trim, 0.14);
  }
}

function from(e: Edge, x: number, z: number, d: number) { const s = along(e, x, z); return s < e.len / 2 ? s + d : s - d; }

function win(k: MassSite, w: Wall, c: number, y: number, wd: number, h: number, col: number, n = 1, cw = 0.12, rows = 2) {
  if (k.col) return;
  const e = w.e, like = k.detail.style.win, a = c - wd / 2;
  if (k.lod === 0) for (let i = 0; i < n; i++) {
    const s = a + (i * wd) / n;
    glaze(k, e, s, s + wd / n, y, y + h, 0.03, like, 1, rows, col);
    if (i) k.m.paint(paint(col)).ebox(e, s - 0.05, s + 0.05, y, y + h, 0, 0.07, 3);
  } else glaze(k, e, a, a + wd, y, y + h, 0.04, like, n, rows, col);
  D.surround(k, D.opening(w, a, a + wd, y, y + h), { sill: 'wood', head: 'cap', casing: cw, color: col });
}

function onRoof(k: MassSite, x0: number, z0: number, x1: number, z1: number, surf: Surf, lift = 0.08) {
  const R = k.detail.roof, P = (x: number, z: number): P3 => [x, R.heightAt(x, z) + lift, z];
  quad(k.m.paint(surf), [P(x0, z0), P(x1, z0), P(x1, z1), P(x0, z1)], [0, 1, 0]);
}


const WH = 0xf1efe9, BL = paint(0x66788c);
const X0 = 1279.5, X1 = 1288.5, ZF = -195.95;
function pent(k: MassSite, e: Edge, a: number, b: number, y: number, out: number, rise: number) {
  const m = k.m, inset = 0.5;
  m.paint(BL).ebox(e, a, b, y - 0.16, y, 0, out, 2);
  m.paint(k.detail.style.roof);
  const A = at(e, a - 0.05, y, out + 0.05), B = at(e, b + 0.05, y, out + 0.05), C = at(e, b - inset, y + rise, 0), Dd = at(e, a + inset, y + rise, 0);
  quad(m, [A, B, C, Dd], [0, 1, 0]);
  quad(m, [A, Dd, at(e, a - 0.05, y, 0)], [0, 1, 0]); quad(m, [B, C, at(e, b + 0.05, y, 0)], [0, 1, 0]);
}
function chair(k: MassSite, e: Edge, s: number, y: number) {
  k.m.paint(paint(0xb3261e));
  k.m.ebox(e, s - 0.28, s + 0.28, y + 0.3, y + 0.36, 0.5, 1.0);
  k.m.ebox(e, s - 0.26, s + 0.26, y + 0.3, y + 1.0, 0.45, 0.5, 1);
  for (const d of [-0.3, 0.26]) k.m.ebox(e, s + d, s + d + 0.04, y, y + 0.55, 0.5, 1.0, 1);
}
function build(k: MassSite) {
  const m = k.m, y0 = k.mass.y0, S = wallTo(k, 0, 1), Wl = wallTo(k, -1, 0), E = wallTo(k, 1, 0), N = wallTo(k, 0, -1);
  const fl = y0 + 0.45, up = y0 + 3.75;
  if (k.mass.part === 0) {
    const o = D.mainDoor(k);
    const p = D.porch(k, o, { s0: 0, s1: 9, depth: 2.4, height: 2.45, roof: 'hip', rise: 0.3, posts: 'round', spacing: 8, rail: 'none', stair: 1.9, color: WH, deck: 0x6c7884, base: BL, steps: 0x9a9890 });
    if (!p) D.stoop(k, o);
    if (k.col || !o) return;
    const e = o.wall.e, F = (d: number) => from(e, X0, ZF, d);
    D.entrance(k, o, { kind: 'casing', head: 'plain', width: 0.15, color: WH });
    if (p) {
      if (k.lod < 2) m.paint(BL).ebox(e, p.s0 - 0.24, p.s1 + 0.24, p.ceiling - 0.02, p.ceiling + 0.3, 0, p.depth + 0.24);
        m.ebox(e, p.s0 - 0.02, p.s1 + 0.02, p.floor - 0.2, p.floor - 0.005, 0, p.depth + 0.02, 3);
      if (k.lod === 0) for (const d of [3.6, 6.0, 8.0]) chair(k, e, F(d), p.floor);
    }
    win(k, S, F(4.9), fl + 0.7, 0.95, 1.4, WH); win(k, S, F(7.1), fl + 0.7, 0.95, 1.4, WH);
    win(k, S, F(2.9), up, 0.95, 1.5, WH, 1, 0.15); win(k, S, F(6.1), up, 0.95, 1.5, WH, 1, 0.15);
    for (const q of [S, N]) { pent(k, q.e, -0.3, q.e.len + 0.3, k.top - 0.02, 0.4, 0.3); win(k, q, q.e.len / 2, k.top + 0.9, 1.2, 1.15, WH, 2, 0.12); }
    D.eaves(k, D.outerWalls(k), { frieze: 0.25, fascia: 0.2, color: BL });
    for (const q of [S, Wl]) D.pilasters(k, q, { at: [0.08, q.e.len - 0.08], width: 0.16, d: 0.04, color: BL });
    const Wd = (d: number) => from(Wl.e, X0, ZF, d), Ed = (d: number) => from(E.e, X1, ZF, d);
    win(k, Wl, Wd(4.2), up, 0.9, 1.5, WH); win(k, Wl, Wd(6.6), up, 0.9, 1.5, WH); win(k, Wl, Wd(4.2), fl + 0.8, 0.9, 1.5, WH); win(k, Wl, Wd(11.2), fl + 0.8, 0.9, 1.5, WH);
    win(k, N, N.e.len * 0.32, up, 0.9, 1.5, WH); win(k, N, N.e.len * 0.68, up, 0.9, 1.5, WH); win(k, N, N.e.len * 0.5, fl + 0.8, 0.9, 1.5, WH);
    win(k, E, Ed(2.0), up, 0.9, 1.5, WH); win(k, E, Ed(4.0), up + 0.8, 0.7, 0.7, WH); win(k, E, Ed(7.4), up, 0.9, 1.5, WH); win(k, E, Ed(11.4), fl + 1.0, 0.8, 1.0, WH);
    if (k.lod < 2) {
      const f = edgeAB([X0 - 3.2, ZF + 2.0], [X0, ZF + 2.0]), gy = o.ground;
      m.paint(paint(WH));
      if (k.lod === 0) {
        for (let t = 0.1; t < 1.1; t += 0.16) m.ebox(f, 0, f.len, gy + t, gy + t + 0.07, -0.02, 0.02);
        for (let t = 0.1; t < f.len; t += 0.2) m.ebox(f, t, t + 0.07, gy + 0.05, gy + 1.1, -0.03, 0.03, 3);
        for (const t of [0, 1.6]) m.ebox(f, t, t + 0.1, gy - 0.3, gy + 1.2, -0.05, 0.05, 1);
      } else m.ebox(f, 0, f.len, gy + 0.1, gy + 1.1, -0.03, 0.03, 3);
    }
  } else if (k.mass.part === 1) {
    win(k, S, S.e.len / 2, fl + 0.7, 2.0, 1.3, WH, 3, 0.1);
    win(k, E, from(E.e, 1291.3, -196.3, 1.9), fl + 0.7, 2.2, 1.3, WH, 3, 0.1);
    win(k, E, from(E.e, 1291.3, -196.3, 4.6), fl + 0.7, 1.6, 1.3, WH, 2, 0.1);
    win(k, E, from(E.e, 1291.3, -196.3, 7.0), fl + 1.1, 0.7, 0.8, WH, 1, 0.1);
  }
}
export default {
  id: 'osm:way/406516978', keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { cornice: true }); },
  draw: build, collide: build,
} satisfies Site;
