import { MODE, SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall, type Win, type XZ } from './_api.ts';
import * as D from './_city-0-kit.ts';


const mk = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const dim = (s: Surf, k: number): Surf => ({ c: shade(s.c, k), s: s.s });
const FRAME = mk(0x1d1f22, SURF.metal), ALU = mk(0xb9bcbe, SURF.metal), STEEL = mk(0xc9ccce, SURF.metal);
const PAVE = mk(0xa8a398, SURF.concrete), SOIL = mk(0x4b4a33, SURF.foliage), LEAF = mk(0x3f5a2c, SURF.foliage), LEAF2 = mk(0x4d6630, SURF.foliage);
const LAMP = mk(0xffe2b0, SURF.lamp), SOLAR = mk(0x3a4250, SURF.solar), SOFFIT = mk(0xb5ada0, SURF.concrete);

const flat = (m: MeshBuf, e: Edge, a: number, b: number, y: number, o0: number, o1: number, up = 1) => m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, up, 0);
const face = (m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => m.wall(e, a, b, y0, y1, a, y0, o);
const side = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, g: number) => m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * g, 0, e.tz * g);
function blk(m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, o: number, skip = 0, back = 0) {
  face(m, e, a, b, y0, y1, o);
  if (!(skip & 1)) side(m, e, a, y0, y1, back, o, -1);
  if (!(skip & 2)) side(m, e, b, y0, y1, back, o, 1);
  if (!(skip & 4)) flat(m, e, a, b, y0, back, o, -1);
  if (!(skip & 8)) flat(m, e, a, b, y1, back, o);
}
const wallAt = (k: MassSite, nx: number, nz: number, long: boolean) => k.detail.walls.find((w) => w.e.nx * nx + w.e.nz * nz > 0.9 && (w.e.len > 12) === long);

function ribbon(m: MeshBuf, path: XZ[], y0: number, y1: number, out = 0) {
  for (let i = 1; i < path.length; i++) {
    const e = edgeAB(path[i - 1], path[i]);
    m.wall(e, -0.01, e.len + 0.01, y0, y1, 0, y0, out);
  }
}
function ledge(m: MeshBuf, path: XZ[], y: number, o0: number, o1: number) {
  for (let i = 1; i < path.length; i++) { const e = edgeAB(path[i - 1], path[i]); flat(m, e, -0.02, e.len + 0.02, y, o0, o1); }
}
const rnd = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
function shrub(m: MeshBuf, x: number, y: number, z: number, r: number, h: number, n: number, i: number) {
  m.paint(dim(i % 2 ? LEAF : LEAF2, 0.9 + rnd(i) * 0.2));
  const rings = n > 5 ? [[0.78, 0], [1.02, 0.36], [0.72, 0.82]] : [[1, 0], [0.8, 0.72]];
  const i0 = m.nv, R = rings.length;
  for (let a = 0; a <= n; a++) {
    const t = ((a % n) / n) * Math.PI * 2 + i, c = Math.cos(t), q = Math.sin(t);
    for (let b = 0; b < R; b++) {
      const [rr, hh] = rings[b], w = 0.85 + rnd(i * 31 + (a % n) * 7 + b) * 0.3, up = hh * 1.1 - 0.1, l = Math.hypot(rr, up);
      m.v(x + c * r * rr * w, y + h * hh, z - q * r * rr * w, (c * rr) / l, up / l, (-q * rr) / l, a * 0.7, hh * h);
    }
  }
  for (let a = 0; a < n; a++) for (let b = 0; b < R - 1; b++) { const p = i0 + a * R + b; m.q(p, p + R, p + R + 1, p + 1); }
  const top = m.v(x, y + h, z, 0, 1, 0, 0, 0);
  for (let a = 0; a < n; a++) m.tri(top, i0 + a * R + R - 1, i0 + (a + 1) * R + R - 1);
}

function piers(k: MassSite, w: Wall) {
  if (k.lod === 2) return;
  const { m } = k, e = w.e, wall = k.detail.style.wall, y0 = k.model.base - 0.4, top = k.mass.y1;
  const ups = (w.fit?.panels ?? []).filter((p) => p.win && p.y0 > k.model.base + 4).sort((p, q) => p.s0 - q.s0);
  for (let i = 1; i < ups.length; i++) {
    const a = ups[i - 1].s1, b = ups[i].s0, c = (a + b) / 2;
    m.paint(wall);
    if (k.lod) { blk(m, e, a, b, y0, top, 0.5, 12); continue; }
    m.relief(e, a, c - 0.05, y0, top, 0.55); m.relief(e, c + 0.05, b, y0, top, 0.55);
    m.paint(dim(wall, 0.6)); face(m, e, c - 0.05, c + 0.05, y0, top, 0.3);
  }
  for (const [a, b] of [[-0.3, 0.8], [e.len - 0.8, e.len + 0.3]]) {
    m.paint(wall);
    m.ebox(e, a, b, y0, top, -0.9, 0.3, 1);
    if (!k.lod) { m.paint(dim(wall, 0.7)); const c = (a + b) / 2; face(m, e, c - 0.04, c + 0.04, y0, top, 0.31); }
  }
}

function frames(k: MassSite, w: Wall) {
  if (k.lod) return;
  const { m } = k, e = w.e, wall = k.detail.style.wall;
  for (const p of w.fit?.panels ?? []) {
    if (!p.win) continue;
    const { s0, s1, y0, y1 } = p, t = 0.07;
    m.paint(FRAME);
    if (p.depth) continue;
    face(m, e, s0, s1, y0, y0 + t, 0.06); face(m, e, s0, s1, y1 - t, y1, 0.06);
    face(m, e, s0, s0 + t, y0 + t, y1 - t, 0.06); face(m, e, s1 - t, s1, y0 + t, y1 - t, 0.06);
    if (e.nz < 0.9) {
      m.paint(wall);
      blk(m, e, s0 - 0.2, s0, y0, y1, 0.16, 12); blk(m, e, s1, s1 + 0.2, y0, y1, 0.16, 12);
      blk(m, e, s0 - 0.2, s1 + 0.2, y1, y1 + 0.2, 0.16);
      if (!w.fit!.panels.some((q) => q.entered && Math.abs(q.y1 - y0) < 2.5)) blk(m, e, s0 - 0.2, s1 + 0.2, y0 - 0.2, y0, 0.16);
    }
  }
}

function joints(k: MassSite, w: Wall, lo: number, hi: number) {
  if (k.lod) return;
  const { m } = k, e = w.e, base = k.model.base;
  m.paint(dim(k.detail.style.wall, 0.8));
  const holes = (w.fit?.panels ?? []).filter((p) => p.win || p.depth);
  const cut = (a: number, b: number, y: number) => {
    let t = a;
    for (const p of holes.filter((q) => q.y0 - 0.3 < y && q.y1 + 0.3 > y).sort((p, q) => p.s0 - q.s0)) { if (p.s0 - 0.3 > t) face(m, e, t, p.s0 - 0.3, y, y + 0.035, 0.015); t = Math.max(t, p.s1 + 0.3); }
    if (b > t) face(m, e, t, b, y, y + 0.035, 0.015);
  };
  for (let y = 3.5; y < 19.5; y += 3.2) if (base + y > lo + 0.2 && base + y < hi - 0.2) cut(0.1, e.len - 0.1, base + y);
  const n = Math.round(e.len / 3);
  for (let i = 1; i < n; i++) {
    const s = (e.len * i) / n;
    let t = lo + 0.3;
    for (const p of holes.filter((q) => q.s0 - 0.3 < s && q.s1 + 0.3 > s).sort((p, q) => p.y0 - q.y0)) { if (p.y0 - 0.3 > t) face(m, e, s, s + 0.035, t, p.y0 - 0.3, 0.015); t = Math.max(t, p.y1 + 0.3); }
    if (hi - 0.2 > t) face(m, e, s, s + 0.035, t, hi - 0.2, 0.015);
  }
}

function sign(k: MassSite, text: string, e: Edge, s: number, y: number, o: number, w: number, h: number, fg: number, bg: number, lit: boolean) {
  blk(k.m.paint(mk(bg)), e, s - w / 2, s + w / 2, y - h / 2, y + h / 2, o + 0.06, k.lod ? 15 : 0, o);
  if (k.lod === 0) k.signs.push({ text, p: at(e, s, y, o + 0.08), nx: e.nx, nz: e.nz, w, h, fg, bg, serif: true, lit });
}

function porch(k: MassSite, d: Door, src: Win | undefined) {
  const p = d.wall.fit?.panels.find((q) => q.entered && q.depth < 0);
  if (!p) return;
  const { m } = k, e = d.wall.e, wall = k.detail.style.wall, y = d.ground + d.rise, top = p.y1, back = p.depth, far = k.lod === 2;
  const splay = 0.9, a = p.s0 + splay, b = p.s1 - splay, foot = Math.min(d.ground, k.model.base) - 0.5;
  const cheek = (s0: number, s1: number, dir: number) => {
    const q: P3[] = [at(e, s0, foot, 0), at(e, s1, foot, back), at(e, s1, top, back), at(e, s0, top, 0)];
    m.faceTo(q, e.tx * dir + e.nx * 0.5, 0, e.tz * dir + e.nz * 0.5);
  };
  m.paint(dim(wall, 0.95)); cheek(p.s0, a, 1); cheek(p.s1, b, -1);
  if (k.col) return;
  const hw = d.w / 2, head = y + d.h, o = back + 0.03;
  if (src && !far) {
    const g = { ...src, frame: 0x8d9094 };
    k.pane(e, a, d.s - hw, y, top, o, g, MODE.punched);
    k.pane(e, d.s + hw, b, y, top, o, g, MODE.punched);
    k.pane(e, d.s - hw, d.s + hw, head, top, o, g, MODE.punched);
  }
  if (!far) { m.paint(SOFFIT); flat(m, e, p.s0, p.s1, top - 0.02, back, 0, -1); }

  const fh = d.main ? k.model.base + 6.6 : top + 1.9, out = d.main ? 0.9 : 0.25, f0 = d.main ? 0 : p.s0 - 0.3, f1 = p.s1 + (d.main ? 0.6 : 0.3);
  m.paint(wall).relief(e, f0, f1, top, fh, out, far);
  if (!far) {
    m.paint(SOFFIT); flat(m, e, f0, f1, top - 0.02, 0, out, -1);
    sign(k, 'Busey', e, d.s, (top + fh) / 2, out, 3.1, 1.3, 0xd4d6d8, 0x5a5e63, true);
  }
  if (k.lod) return;
  m.paint(ALU);
  for (const s of [a + 0.04, d.s - hw, d.s + hw, b - 0.04]) blk(m, e, s - 0.04, s + 0.04, y, top, back + 0.1, 12, back);
  blk(m, e, a, b, head - 0.02, head + 0.08, back + 0.1, 3, back);
  blk(m, e, a, b, top - 0.1, top, back + 0.1, 11, back);
  m.paint(LAMP);
  for (const t of [-1.8, 0, 1.8]) { const [x, , z] = at(e, d.s + t, 0, back / 2); m.faceTo([[x - 0.11, top - 0.04, z - 0.11], [x + 0.11, top - 0.04, z - 0.11], [x + 0.11, top - 0.04, z + 0.11], [x - 0.11, top - 0.04, z + 0.11]], 0, -1, 0); }
}

const arc = (cx: number, cz: number, r: number, a0: number, a1: number, n: number): XZ[] => Array.from({ length: n + 1 }, (_, i): XZ => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * r, cz + Math.sin(a) * r]; });

function bed(k: MassSite, outer: XZ[], inner: XZ[], top: number, fill: Surf) {
  const { m } = k, wall = mk(0xa39b8e, SURF.concrete), foot = k.model.base - 1.6;
  m.paint(wall);
  ribbon(m, outer, foot, top);
  const ring = [...outer, ...inner];
  if (k.col) { m.cap([ring], top); return; }
  m.paint(fill).cap([ring], top - 0.06);
  if (k.lod) return;
  m.paint(mk(0xb3ab9e, SURF.concrete));
  ribbon(m, outer, top - 0.14, top + 0.04, 0.05);
  ledge(m, outer, top + 0.04, -0.3, 0.05);
}

function grounds(k: MassSite) {
  const { m } = k, base = k.model.base, near = !k.col && k.lod === 0, far = !k.col && k.lod === 2;
  const east = k.doors.find((d) => d.main), west = k.doors.find((d) => !d.main && d.wall.e.nx < -0.9);
  const deck = east ? east.ground + east.rise : base + 1.28;
  const low = base + 0.4, zs = -990.0;
  bed(k, [[-1517.4, -1000.4], [-1521.6, -1000.4], [-1521.6, -992.4], ...arc(-1519.1, -992.4, 2.5, Math.PI, Math.PI / 2, far ? 1 : near || k.col ? 6 : 3).slice(1), [-1476, zs]], [[-1476, -993.1], [-1515.9, -993.1], [-1515.9, -1000.6], [-1517.4, -1000.6]], low, SOIL);
  if (!k.col && !far) {
    const n = near ? 8 : 5;
    let i = 0;
    for (let x = -1514.5; x < -1477; x += near ? 1.7 : 4) if (Math.abs(x + 1501) > 1.4 && Math.abs(x + 1484) > 1.4) shrub(m, x, low - 0.12, -991.5 + rnd(i + 3) * 0.6, 0.7 + rnd(i + 9) * 0.25, 0.6 + rnd(i + 5) * 0.35, n, i++);
    for (const [x, z] of [[-1518, -997.5], [-1519.6, -998.6], [-1518.2, -992.2], [-1516.5, -991.6]]) shrub(m, x, low - 0.1, z, 0.95, 1.0, n, i++);
  }
  const zn = -1004.9, xe = -1467.0;
  bed(k, [[-1476, -993.1], [-1476, zs], ...arc(-1469.6, -992.6, 2.6, Math.PI / 2, 0, far ? 1 : near || k.col ? 8 : 4), [xe, zn], [-1469.7, zn]], [[-1469.7, -1000.6], [-1471.4, -1000.6], [-1471.4, -993.1]], deck + 0.02, SOIL);
  if (!k.col && !far) {
    let i = 0;
    for (const [x, z] of [[-1470.2, -994.4], [-1470.0, -996.2], [-1470.2, -998], [-1470.3, -999.6], [-1468.5, -998.5], [-1468.5, -1001.8], [-1468.7, -1003.6], [-1472.5, -991.6], [-1474.6, -991.8]]) if (near || i % 2 === 0) shrub(m, x, deck - 0.1, z, near ? 0.9 : 1.1, 0.8, near ? 8 : 5, i);
      i++;
    sign(k, 'Busey BANK', edgeAB([xe, -993.2], [xe, zn]), 8.6, deck - 0.68, 0.0, 4.4, 0.75, 0x1f3a63, 0x9a9286, false);
  }
  for (const [i, z] of [-993.4, -995.6].entries()) {
    const x = -1468.4 + (i ? 0.3 : -0.6), h = 10;
    if (k.col || far) continue;
    m.paint(STEEL).cyl(x, deck, z, 0.09, 0.05, h, near ? 6 : 3, false);
    const y = deck + h - 0.3, f = (u0: number, u1: number, v0: number, v1: number, c: number, off = 0) => {
      const P = (u: number, v: number): P3 => [x + 0.05 + u * 0.8, y - v - u * 0.12, z + u * 0.6 + Math.sin(u * 2.2) * 0.12 + off];
      const q = [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)];
      m.paint(mk(c)); m.face(q); m.face([...q].reverse());
    };
    if (i) { f(0, 2.2, 0, 1.3, 0xe8e8e4); if (near) { f(0.8, 1.4, 0.4, 0.9, 0x1f3a63, 0.02); f(0.8, 1.4, 0.4, 0.9, 0x1f3a63, -0.02); } }
    else {
      const rows = near ? 7 : 3, hh = 1.3 / rows, canton = Math.ceil(rows / 2);
      f(0, 1.2, 0, canton * hh, 0x2a3560);
      for (let r = 0; r < rows; r++) for (let u = r < canton ? 2 : 0; u < 4; u += 2) f(u * 0.6, (u + 2) * 0.6, r * hh, (r + 1) * hh, r % 2 ? 0xeceae6 : 0xb22234);
    }
  }
  if (east) {
    const w = east.wall, e = w.e, s0 = -1000.6 - zn, s1 = 10.6;
    const [gx, gz] = pt2(e, east.s, 2.8);
    const g = k.groundY(gx, gz);
    const seat = east.seat ?? 0, [r0, r1] = east.room ?? [east.s - 2, east.s + 2];
    m.paint(PAVE);
    if (k.col) flat(m, e, r0, r1, deck + 0.01, seat, 0.05); else blk(m, e, r0, r1, g - 0.5, deck + 0.01, 0.05, far ? 7 : 4, seat);
    const f = D.steps(k, w, { s0, s1, top: deck + 0.01, ground: g, out: 0.02, landing: 1.0, tread: 0.3, rails: 'none', color: PAVE });
    if (f) for (const s of [s0 + 0.15, east.s + 1.8, s1 - 0.15]) {
      D.railing(k, w, { path: [[s, f.top, 0.15], [s, f.top, f.landing], [s, g + 0.17, f.end]], kind: 'cable', h: 0.92, pitch: 1.4, color: STEEL });
    }
  }
  if (west && !k.col) {
    const e = west.wall.e, a = west.s - 2.6, b = west.s + 2.6;
    m.paint(PAVE);
    const n = near ? 4 : 1, out = 6.2;
    for (let i = 0; i < n; i++) {
      const u0 = a + ((b - a) * i) / n, u1 = a + ((b - a) * (i + 1)) / n;
      const Y = (s: number, o: number): P3 => { const [x, , z] = at(e, s, 0, o); return [x, k.groundY(x, z) + 0.1, z]; };
      m.faceTo([Y(u0, 0), Y(u1, 0), Y(u1, out), Y(u0, out)], 0, 1, 0);
    }
  }
}

function solar(k: MassSite, rects: [number, number, number, number][]) {
  if (k.col) return;
  const { m } = k, y = k.mass.y1;
  for (const [x0, z0, x1, z1] of rects) {
    if (k.lod) { m.paint(SOLAR).faceTo([[x0, y + 0.3, z0], [x1, y + 0.3, z0], [x1, y + 0.3, z1], [x0, y + 0.3, z1]], 0, 1, 0); continue; }
    const n = Math.max(1, Math.round((z1 - z0) / 2.2)), dz = (z1 - z0) / n;
    for (let i = 0; i < n; i++) {
      const a = z0 + i * dz, b = a + dz - 0.35;
      m.paint(SOLAR).faceTo([[x0, y + 0.6, a], [x1, y + 0.6, a], [x1, y + 0.2, b], [x0, y + 0.2, b]], 0, 1, 0.2);
      m.paint(ALU).faceTo([[x0, y, b], [x1, y, b], [x1, y + 0.2, b], [x0, y + 0.2, b]], 0, 0, 1);
    }
  }
}

function build(k: MassSite) {
  const part = k.mass.part;
  if (part === 0) {
    grounds(k);
    const src = k.detail.walls.flatMap((w) => w.fit?.panels ?? []).find((p) => p.win)?.win;
    for (const d of k.doors) porch(k, d, src);
    solar(k, [[-1514.6, -999.8, -1472.7, -994.0]]);
    if (k.col) return;
    const s = wallAt(k, 0, 1, true);
    if (s) piers(k, s);
    for (const w of k.detail.walls) {
      frames(k, w);
      if (Math.abs(w.e.nx) > 0.9 && w.e.len > 12) joints(k, w, k.mass.y0, k.mass.y1);
    }
  } else {
    if (part === 1) solar(k, [[-1516.2, -1014.6, -1508.2, -1001.8], [-1508.2, -1014.6, -1501.2, -1008.2]]);
    if (!k.col) for (const w of k.detail.walls) if (Math.abs(w.e.nx) > 0.9 && w.e.len > 12) joints(k, w, k.mass.y0 - 0.3, k.mass.y1);
  }
  k.m.style = 0;
}

export default {
  id: 'osm:way/284332668',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none', noSign: true });
    for (const d of model.detail ?? []) for (const w of d.walls) for (const p of w.fit?.panels ?? []) {
      if (!p.win || p.win.mode !== MODE.curtain) continue;
      const L = p.s1 - p.s0, n = Math.max(1, Math.round(L / 1.2)), H = p.y1 - p.y0, rows = Math.max(1, Math.round(H / 3.3)), fh = H / rows;
      p.n = n; p.bw = L / n; p.a = p.s0; p.rows = rows; p.base = p.y0;
      p.win = { ...p.win, w: p.bw, floorH: fh, h: fh, sill: 0, lift: 0, band: 0, trimBits: 0, cols: 1, rows: 2, frameW: 0.045 };
      p.id = city.addStyle(p.win);
    }
    const o = model.doors?.find((d) => d.main);
    if (o && o.rise > 0.5) model.terraces = [...(model.terraces ?? []), { at: pt2(o.wall.e, o.s, 1), tx: o.wall.e.tx, tz: o.wall.e.tz, hw: 2, hd: 1 }];
  },
  draw: build,
  collide: build,
} satisfies Site;
