
import { SURF, at, edgeAB, pt2, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall, type XZ } from './_api.ts';

const plain = (c: number): Surf => ({ s: SURF.plain, c });
const CREAM: Surf = { s: SURF.stucco, c: 0xd2c09c }, BRICK: Surf = { s: SURF.brick, c: 0x8c5444 };
const NAVY = plain(0x222e52), SOFFIT = plain(0xcfc3a8), CAP = plain(0xc9c6bd);
const ROOF: Surf = { s: SURF.membrane, c: 0xd5d8dc }, GLASS = plain(0x1c222b), FRAME = plain(0x0f1216), LEAF = plain(0xe9ecec);
const LAMP: Surf = { s: SURF.lamp, c: 0xffe6c0 };

const LOW = 3.1, MID = 3.6, HIGH = 4.85;
const FACE = 3.6, HALF = 5.6, DEEP = 4.5, CHAMFER = 2.9;

const GLYPHS: Record<string, [number, number[], number[], number[]]> = {
  '0': [81, [70,83,59,97,47,101,32,101,21,96,13,87,6,63,7,32,18,7,28,1,47,-1,62,7,72,24,75,50,53,29,49,18,38,14,30,19,27,32,26,60,28,74,33,84,43,86,50,81,55,50], [6,19,20,6,20,21,18,19,6,18,6,7,18,7,8,18,8,9,9,10,11,9,11,12,12,13,0,12,0,1,12,1,2,2,3,4,2,4,5,2,5,6,2,6,21,2,21,22,2,22,23,2,23,24,17,18,9,12,2,24,12,24,14,12,14,15,12,15,16,16,17,9,16,9,12], [14,25]],
  '1': [81, [77,0,77,15,54,15,54,100,35,100,10,84,10,68,34,83,34,15,9,15,9,0], [9,10,0,0,1,2,2,3,4,4,5,6,4,6,7,4,7,8,8,9,0,8,0,2,8,2,4], [11]],
  '2': [81, [75,0,75,16,29,16,64,50,72,63,72,83,61,97,46,101,29,100,20,97,10,87,6,73,26,72,30,82,40,86,51,81,53,73,47,59,11,24,5,14,5,0], [19,20,0,19,0,1,19,1,2,19,2,3,19,3,4,19,4,5,5,6,7,5,7,8,5,8,9,9,10,11,9,11,12,9,12,13,9,13,14,9,14,15,17,18,19,17,19,5,5,9,15,5,15,16,5,16,17], [21]],
};

function letters(m: MeshBuf, e: Edge, text: string, s: number, y: number, cap: number, o: number, depth: number, fit = 1e9, track = 0.04) {
  const adv = (ch: string) => (GLYPHS[ch] ? GLYPHS[ch][0] / 100 : 0.36) + track;
  let w = -track;
  for (const ch of text) w += adv(ch);
  const k = Math.min(cap, fit / w);
  let x = s - (w * k) / 2;
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (g) {
      const [, P, T, E] = g, n = P.length / 2, i0 = m.nv;
      for (let i = 0; i < n; i++) {
        const u = x + (P[2 * i] / 100) * k, v = y + (P[2 * i + 1] / 100) * k;
        m.v(e.a[0] + e.tx * u + e.nx * o, v, e.a[1] + e.tz * u + e.nz * o, e.nx, 0, e.nz, u, v);
      }
      for (let i = 0; i < T.length; i += 3) m.tri(i0 + T[i], i0 + T[i + 1], i0 + T[i + 2]);
      if (depth > 0) {
        let a = 0;
        for (const b of E) {
          for (let i = a; i < b; i++) {
            const j = i + 1 < b ? i + 1 : a;
            const u0 = x + (P[2 * i] / 100) * k, v0 = y + (P[2 * i + 1] / 100) * k, u1 = x + (P[2 * j] / 100) * k, v1 = y + (P[2 * j + 1] / 100) * k;
            const du = u1 - u0, dv = v1 - v0, l = Math.hypot(du, dv) || 1, nu = dv / l, nv = -du / l;
            const nx = e.tx * nu, nz = e.tz * nu, q = m.nv;
            for (const [u, v, d] of [[u0, v0, o - depth], [u1, v1, o - depth], [u1, v1, o], [u0, v0, o]]) m.v(e.a[0] + e.tx * u + e.nx * d, v, e.a[1] + e.tz * u + e.nz * d, nx, nv, nz, u, v);
            m.q(q, q + 1, q + 2, q + 3);
          }
          a = b;
        }
      }
    }
    x += adv(ch) * k;
  }
}


const entry = (k: MassSite) => k.doors.find((d) => d.main);

function outline(c: number): XZ[] {
  return [[c - HALF, -1.6], [c - HALF, CHAMFER], [c - FACE, DEEP], [c + FACE, DEEP], [c + HALF, CHAMFER], [c + HALF, -1.6]];
}

function canopy(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, B = k.model.base, c = d.s, pts = outline(c);
  const ring = pts.map(([s, o]) => pt2(e, s, o));
  for (let i = 0; i + 1 < ring.length; i++) {
    const f = edgeAB(ring[i], ring[i + 1]);
    m.paint(NAVY).wall(f, 0, f.len, B + LOW, B + MID, 0, 0);
    m.paint(CREAM).wall(f, 0, f.len, B + MID, B + HIGH, 0, 0);
    if (k.lod < 2) m.paint(CAP).relief(f, 0, f.len, B + HIGH - 0.08, B + HIGH + 0.02, 0.04, k.lod > 0);
  }
  const flat = (y: number) => pts.map(([s, o]) => at(e, s, B + y, o));
  m.paint(SOFFIT).faceTo(flat(LOW), 0, -1, 0);
  const deck: XZ[] = [...pts, [e.len - 0.1, -0.1], [0.1, -0.1]];
  m.paint(ROOF).cap([deck.map(([s, o]) => pt2(e, s, o))], B + HIGH);
  if (k.lod) return;
  m.paint(LAMP);
  for (const s of [-2.4, 0, 2.4]) for (const o of [1.4, 3.4]) {
    const [x, , z] = at(e, c + s, 0, o);
    m.cyl(x, B + LOW - 0.02, z, 0.14, 0.14, 0.02, 10, false);
    m.faceTo(Array.from({ length: 10 }, (_, i): P3 => [x + 0.14 * Math.cos(i * 0.6283), B + LOW - 0.02, z + 0.14 * Math.sin(i * 0.6283)]), 0, -1, 0);
  }
}

function piers(k: MassSite, d: Door, solid = false) {
  const m = k.m, e = d.wall.e, B = k.model.base, top = k.top + 0.12;
  const box = (a: number, b: number, o0: number, o1: number) => {
    m.paint(BRICK).ebox(e, a, b, B - 0.6, top, o0, o1, 1);
    if (!solid && k.lod < 2) m.paint(CAP).ebox(e, a - 0.04, b + 0.04, top - 0.1, top + 0.03, o0 - 0.04, o1 + 0.04, 1);
  };
  box(d.s - HALF - 1.5, d.s - HALF + 0.05, -3.6, -0.8);
  box(d.s + HALF - 0.05, d.s + HALF + 1.8, -3.6, -0.6);
}

function leaf(m: MeshBuf, e: Edge, x: number, y: number, ang: number, len: number, wid: number, o: number, n: number) {
  const ux = Math.cos(ang), uy = Math.sin(ang), pts: P3[] = [];
  const P = (t: number, side: number) => {
    const w = side * wid * Math.sin(Math.PI * t) * (1.15 - 0.4 * t);
    pts.push(at(e, x + ux * len * t - uy * w, y + uy * len * t + ux * w, o));
  };
  for (let i = 0; i < n; i++) P(i / n, 1);
  for (let i = n; i > 0; i--) P(i / n, -1);
  m.faceTo(pts, e.nx, 0, e.nz);
}

function glazing(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, c = d.s, y = d.ground + d.rise, B = k.model.base;
  const half = 2.7, top = B + LOW, a = c - d.w / 2, b = c + d.w / 2, head = y + d.h;
  const o = k.lod === 2 ? 0.2 : 0.27, g = k.lod ? 0.03 : 0.012;
  const q = (s: Surf, p: number, r: number, y0: number, y1: number, off: number) => m.paint(s).wall(e, p, r, y0, y1, 0, 0, off);
  q(GLASS, c - half, a, B - 0.2, top, o);
  q(GLASS, b, c + half, B - 0.2, top, o);
  q(GLASS, a, b, head, top, o);
  if (k.lod === 2) return;
  const rx = 1.95, ry = 1.5, cy = y + 1.5, n = k.lod ? 2 : 5, steps = k.lod ? 7 : 9;
  const free = (p: number, r: number) => (Math.abs(p - c) > d.w / 2 + 0.08 || r > head + 0.08) && r < top + 0.05 && r > y && Math.abs(p - c) < half + 0.02;
  const put = (x: number, v: number, ang: number, len: number, wid: number, off: number) => {
    if (free(x, v) && free(x + Math.cos(ang) * len, v + Math.sin(ang) * len)) leaf(m, e, x, v, ang, len, wid, off, n);
  };
  m.paint(LEAF);
  for (const side of [-1, 1]) {
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1), th = -0.95 + t * 1.75;
      const px = c + side * rx * Math.cos(th), py = cy + ry * Math.sin(th);
      const dir = Math.atan2(ry * Math.cos(th), -side * rx * Math.sin(th));
      const len = 0.62 - 0.14 * t, wid = 0.115 - 0.02 * t;
      put(px, py, dir - 0.62, len, wid, o + g);
      put(px, py, dir + 0.62, len, wid, o + g * 1.3);
      if (i === steps - 1) put(px, py, dir, len, wid, o + g * 1.6);
    }
  }
  const f = o + g * 3, bar = (p: number, r: number, y0: number, y1: number) => {
    if (k.lod) q(FRAME, p, r, y0, y1, f); else m.paint(FRAME).ebox(e, p, r, y0, y1, 0, f + 0.03, 0);
  };
  for (const s of [c - half, a - 0.05, b + 0.05, c + half]) bar(s - 0.06, s + 0.06, B - 0.2, top);
  bar(a, b, head, head + 0.1);
  bar(c - half, a, B - 0.2, y + 0.12); bar(b, c + half, B - 0.2, y + 0.12);
  const cap = Math.min(0.36, (top - head) * 0.55);
  letters(m.paint(LEAF), e, '2201', c, (head + 0.1 + top) / 2 - cap / 2, cap, f, 0, 1.5, 0.08);
}

const isEntry = (w: Wall) => w.e.nx > 0.5 && w.e.nz > 0.5;

export default {
  id: 'osm:way/234138351',
  keepCorrections: true,
  arrange(_city, model) {
    const B = model.base;
    for (const w of model.detail![0].walls) {
      if (!w.fit) continue;
      if (isEntry(w) || (w.e.a[0] > -993 && w.e.a[0] < -990 && w.e.a[1] > 2309)) w.fit.bands = [];
      else if (Math.abs(w.e.a[0] + 981.5) < 0.2 && Math.abs(w.e.a[1] - 2305.4) < 0.2) for (const b of w.fit.bands) b.s0 = 3.0;
    }
    for (const c of model.columns ?? []) c.h = B + LOW - c.y0;
    for (const d of model.doors ?? []) if (d.main) d.kind = 'store';
  },
  draw(k) {
    const d = entry(k);
    if (!d) return;
    canopy(k, d);
    piers(k, d);
    glazing(k, d);
  },
  collide(k) {
    const d = entry(k);
    if (d) piers(k, d, true);
  },
} satisfies Site;
