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


const SOL = paint(0x1f2a40, SURF.glass);
function build(k: MassSite) {
  const d = D.mainDoor(k);
  if (k.mass.part === 0) {
    if (!D.porch(k, d, { width: 7, depth: 2.4, height: 2.4, rise: 0.5, roof: 'hip', posts: 'craftsman', rail: 'picket' })) D.stoop(k, d);
    D.entrance(k, d, { kind: 'casing' });
    if (k.col) return;
    for (const [x0, x1, z0, z1] of [[1127.9, 1131.6, -158.4, -157.0], [1133.0, 1137.6, -158.4, -157.0], [1128.8, 1132.0, -156.6, -152.2], [1133.8, 1137.6, -156.6, -152.2]]) {
      if (k.lod) { onRoof(k, x0, z0, x1, z1, SOL); continue; }
      const nx = Math.round((x1 - x0) / 1.05), nz = Math.round((z1 - z0) / 1.6);
      for (let u = 0; u < nx; u++) for (let v = 0; v < nz; v++) onRoof(k, x0 + ((x1 - x0) * u) / nx + 0.03, z0 + ((z1 - z0) * v) / nz + 0.03, x0 + ((x1 - x0) * (u + 1)) / nx - 0.03, z0 + ((z1 - z0) * (v + 1)) / nz - 0.03, SOL);
    }
  } else if (!k.col) for (const x of [1129, 1130.8, 1132.6]) onRoof(k, x - 0.3, -149.6, x + 0.3, -148.6, SOL);
  D.eaves(k, D.outerWalls(k), { frieze: 0.2 });
  D.surround(k, D.windows(k, D.wallsFacing(k, 'N')), { head: 'cap', casing: 0.12 });
}
export default { id: 'osm:way/904628709', keepCorrections: true, arrange(city, model, reg) { D.prepare(city, model, reg); }, draw: build, collide: build } satisfies Site;
