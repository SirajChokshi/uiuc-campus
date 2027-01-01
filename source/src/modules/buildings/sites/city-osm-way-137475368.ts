import { forced, layout } from '../model.ts';
import { zoneMargin } from '../place.ts';
import { SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';

const STONE: Surf = { s: SURF.dressed, c: 0xe2d9c4 };
const SHADE: Surf = { s: SURF.dressed, c: 0xcfc5ae };
const GLASS: Surf = { s: SURF.glass, c: 0x2e3a40 };
const WHITE: Surf = { s: SURF.plain, c: 0xf0eee6 };
const BRONZE: Surf = { s: SURF.plain, c: 0x3a2c24 };
const IRON: Surf = { s: SURF.plain, c: 0x1c1c1c };
const LAMP: Surf = { s: SURF.lamp, c: 0xf0d8a0 };
const CENTRE = -160.05;
const BELT = 4.5;

interface Opening { s: number; hw: number; y0: number; y1: number; row: number; i: number; n: number }

function openings(k: MassSite, w: Wall): Opening[] {
  const out: Opening[] = [], st = w.style, g = st.ground, t = st.top, q = k.mass;
  const doors = k.doors.filter((o) => o.wall === w);
  for (const r of w.runs) {
    if (r.hide > q.y0 + 0.5 || r.s1 - r.s0 < 6) continue;
    const add = (win: Win, bay: number, margin: number, force: number, base: number, rows: number, row0: number) => {
      const [n, bw, a] = layout(r.s0, r.s1, bay, margin, win, force), hw = win.w / 2;
      for (let f = 0; f < rows; f++) for (let i = 0; i < n; i++) {
        const s = a + (i + 0.5) * bw, y0 = base + f * win.floorH + win.sill;
        if (doors.some((o) => o.ground + o.rise + o.h + 0.5 >= y0 && Math.abs(o.s - s) < o.w / 2 + 0.15 + hw - 0.1)) continue;
        out.push({ s, hw, y0, y1: y0 + win.h, row: row0 + f, i, n });
      }
    };
    const u0 = q.y0 + (g?.h ?? 0), r0 = g ? 1 : 0;
    if (g) add(g.win, g.bay, zoneMargin(st, g), forced(w, r, g), q.y0, 1, 0);
    add(st.win, st.bay, st.margin, forced(w, r), u0, st.floors, r0);
    if (t) add(t.win, t.bay, zoneMargin(st, t), forced(w, r, t), u0 + st.floors * st.floorH, 1, r0 + st.floors);
  }
  return out;
}

function slab(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, d: number) {
  if (y1 - y0 < 0.01) return;
  if (k.lod === 0) k.m.relief(e, a, b, y0, y1, d);
  else k.m.wall(e, a, b, y0, y1, 0, 0, Math.min(d, 0.25));
}

function block(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, d: number) {
  if (k.lod === 2) k.m.wall(e, a, b, y0, y1, 0, 0, Math.min(d, 0.3));
  else k.m.relief(e, a, b, y0, y1, d);
}

function extrude(k: MassSite, e: Edge, pts: [number, number][], d: number, sides = true) {
  const m = k.m;
  m.faceTo(pts.map(([s, y]) => at(e, s, y, d)), e.nx, 0, e.nz);
  if (!sides || k.lod > 0) return;
  let cs = 0, cy = 0;
  for (const [s, y] of pts) { cs += s / pts.length; cy += y / pts.length; }
  for (let i = 0; i < pts.length; i++) {
    const [a, ya] = pts[i], [b, yb] = pts[(i + 1) % pts.length];
    const ds = (a + b) / 2 - cs, dy = (ya + yb) / 2 - cy;
    m.faceTo([at(e, a, ya, 0), at(e, b, yb, 0), at(e, b, yb, d), at(e, a, ya, d)], e.tx * ds, dy, e.tz * ds);
  }
}

function rake(k: MassSite, e: Edge, a: number, ya: number, b: number, yb: number, t: number, d: number, back = 0) {
  const m = k.m;
  m.wall(e, a, b, ya - t, ya, 0, 0, d, yb, yb - t);
  if (k.lod > 1) return;
  m.faceTo([at(e, a, ya, back), at(e, b, yb, back), at(e, b, yb, d), at(e, a, ya, d)], 0, 1, 0);
  m.faceTo([at(e, a, ya - t, 0), at(e, b, yb - t, 0), at(e, b, yb - t, d), at(e, a, ya - t, d)], 0, -1, 0);
}

function ring(k: MassSite, e: Edge, s: number, y: number, r0: number, r1: number, o: number, n: number, depth = false) {
  const P = (r: number, t: number, q = o): P3 => at(e, s + Math.cos(t) * r, y + Math.sin(t) * r, q);
  if (r0 <= 0) { k.m.faceTo(Array.from({ length: n }, (_, i) => P(r1, (i / n) * Math.PI * 2)), e.nx, 0, e.nz); return; }
  for (let i = 0; i < n; i++) {
    const t0 = (i / n) * Math.PI * 2, t1 = ((i + 1) / n) * Math.PI * 2, tm = (t0 + t1) / 2, c = Math.cos(tm), h = Math.sin(tm);
    k.m.faceTo([P(r0, t0), P(r1, t0), P(r1, t1), P(r0, t1)], e.nx, 0, e.nz);
    if (!depth) continue;
    k.m.faceTo([P(r1, t0, 0), P(r1, t1, 0), P(r1, t1), P(r1, t0)], e.tx * c, h, e.tz * c);
    k.m.faceTo([P(r0, t0, 0), P(r0, t1, 0), P(r0, t1), P(r0, t0)], -e.tx * c, -h, -e.tz * c);
  }
}

function oculus(k: MassSite, e: Edge, s: number, y: number, r: number, big: boolean) {
  const m = k.m, near = k.lod === 0, n = near ? (big ? 24 : 14) : 8, w = big ? 0.3 : 0.16;
  m.paint(GLASS); ring(k, e, s, y, 0, r, 0.04, n);
  m.paint(STONE); ring(k, e, s, y, r, r + w, 0.16, n, near);
  if (!near) return;
  if (big) {
    ring(k, e, s, y, r + w, r + w + 0.12, 0.08, n);
    for (let i = 0; i < 4; i++) {
      const t = (i * Math.PI) / 2, c = Math.cos(t), h = Math.sin(t);
      const Q = (rr: number, u: number): [number, number] => [s + c * rr - h * u, y + h * rr + c * u];
      extrude(k, e, [Q(r - 0.02, -0.13), Q(r + w + 0.18, -0.22), Q(r + w + 0.18, 0.22), Q(r - 0.02, 0.13)], 0.24);
    }
  }
  m.paint(WHITE);
  ring(k, e, s, y, r - 0.08, r, 0.06, n);
  m.wall(e, s - 0.035, s + 0.035, y - r, y + r, 0, 0, 0.06);
  m.wall(e, s - r, s + r, y - 0.035, y + 0.035, 0, 0, 0.06);
  if (big) ring(k, e, s, y, r * 0.3, r * 0.3 + 0.06, 0.065, 12);
}

function pediment(k: MassSite, e: Edge) {
  const { m, lod, mass } = k, L = e.len, c = L / 2, y = mass.y1, top = k.detail.roof.top, g = (top - y) / c;
  const Y = (s: number) => top - Math.abs(s - c) * g;
  const both = (x: number, dy: number, t: number, d: number) => { rake(k, e, x, Y(x) + dy, c, top + dy, t, d); rake(k, e, c, top + dy, L - x, Y(L - x) + dy, t, d); };
  m.paint(STONE);
  both(-0.5, 0.45, 0.5, 0.7);
  block(k, e, -0.5, L + 0.5, y - 0.2, y + 0.25, 0.72);
  if (lod === 2) return;
  both(0.3, -0.05, 0.4, 0.2);
  block(k, e, -0.15, L + 0.15, y - 0.62, y - 0.2, 0.2);
  m.paint(SHADE);
  both(1.1, -0.45, 0.18, 0.1);
  slab(k, e, -0.1, L + 0.1, y - 0.8, y - 0.62, 0.14);
  if (lod === 0) {
    m.paint(STONE);
    for (let t = 0.4; t < L - 0.3; t += 0.75) m.relief(e, t - 0.1, t + 0.1, y - 0.5, y - 0.2, 0.55);
    for (let t = 1.8; t < L - 1.7; t += 0.75) {
      const a = t - 0.1, b = t + 0.1;
      extrude(k, e, [[a, Y(a) - 0.35], [b, Y(b) - 0.35], [b, Y(b) - 0.05], [a, Y(a) - 0.05]], 0.55);
    }
  }
  oculus(k, e, c, y + 2.45, 0.95, true);
  oculus(k, e, c - 3.9, y + 1.6, 0.48, false); oculus(k, e, c + 3.9, y + 1.6, 0.48, false);
}

function surround(k: MassSite, e: Edge, col: Opening[], foot: number) {
  if (!col.length) return;
  const m = k.m, { s, hw } = col[0], a = s - hw, b = s + hw, j = 0.45, last = col[col.length - 1], near = k.lod === 0;
  m.paint(STONE);
  slab(k, e, a - j, a, foot, last.y1, 0.18); slab(k, e, b, b + j, foot, last.y1, 0.18);
  if (near) { slab(k, e, a - 0.14, a, foot, last.y1, 0.24); slab(k, e, b, b + 0.14, foot, last.y1, 0.24); }
  let y = foot;
  for (const o of col) {
    if (o.y0 > y + 0.05) {
      m.paint(SHADE); slab(k, e, a, b, y, o.y0, 0.05); m.paint(STONE);
      if (near && o.y0 - y > 1.0) slab(k, e, a + 0.25, b - 0.25, y + 0.3, o.y0 - 0.45, 0.1);
    }
    if (near) slab(k, e, a - 0.2, b + 0.2, o.y0 - 0.18, o.y0, 0.3);
    y = o.y1;
  }
  slab(k, e, a - j, b + j, last.y1, last.y1 + 0.36, 0.2);
  block(k, e, a - j - 0.15, b + j + 0.15, last.y1 + 0.36, last.y1 + 0.54, 0.36);
  if (near) extrude(k, e, [[s - 0.16, last.y1 - 0.02], [s + 0.16, last.y1 - 0.02], [s + 0.26, last.y1 + 0.36], [s - 0.26, last.y1 + 0.36]], 0.3);
}

function lantern(k: MassSite, e: Edge, s: number, y: number, o: number) {
  const m = k.m;
  m.paint(IRON).ebox(e, s - 0.04, s + 0.04, y + 0.2, y + 0.28, o, o + 0.3);
  m.paint(LAMP).ebox(e, s - 0.12, s + 0.12, y, y + 0.5, o + 0.2, o + 0.44);
  m.paint(IRON).ebox(e, s - 0.16, s + 0.16, y + 0.5, y + 0.58, o + 0.16, o + 0.48);
  m.ebox(e, s - 0.13, s + 0.13, y - 0.06, y, o + 0.19, o + 0.45);
}

function portal(k: MassSite, o: Door, big: boolean) {
  const { m, lod } = k, e = o.wall.e, s = o.s, y = o.ground + o.rise, hw = o.w / 2 + 0.08;
  const j = big ? 0.8 : 0.5, d = big ? 0.85 : 0.4, cap = k.mass.y0 + BELT + 0.45, head = cap - (big ? 0.75 : 0.6);
  const A = s - hw - j, B = s + hw + j, near = lod === 0;
  m.paint(STONE);
  for (const [a, b] of [[A, s - hw], [s + hw, B]]) {
    block(k, e, a, b, y - 0.8, head, d);
    if (!near) continue;
    slab(k, e, a - 0.08, b + 0.08, y - 0.8, y + 0.55, d + 0.1);
    slab(k, e, a - 0.06, b + 0.06, head - 0.3, head, d + 0.08);
    if (big) {
      const [x, z] = pt2(e, (a + b) / 2, d);
      m.cyl(x, y + 0.55, z, 0.34, 0.3, 0.2, 12, false);
      m.cyl(x, y + 0.75, z, 0.28, 0.24, head - 0.6 - y - 0.75, 12, false);
      m.cyl(x, head - 0.6, z, 0.24, 0.36, 0.3, 12, false);
    }
  }
  block(k, e, A, B, head, cap - 0.22, d + (big ? 0.3 : 0));
  block(k, e, A - 0.2, B + 0.2, cap - 0.22, cap, d + (big ? 0.5 : 0.2));
  if (lod === 2) return cap;
  const t0 = y + o.h;
  m.paint(BRONZE).wall(e, s - hw, s + hw, t0, head, 0, 0, 0.15);
  m.paint(GLASS).wall(e, s - hw + 0.1, s + hw - 0.1, t0 + 0.16, head - 0.1, 0, 0, 0.17);
  if (near) {
    m.paint(BRONZE);
    m.relief(e, s - hw, s + hw, t0, t0 + 0.16, 0.22);
    for (let i = 0; i <= 4; i++) { const x = s - hw + (i * hw) / 2; m.wall(e, x - 0.04, x + 0.04, t0, head, 0, 0, 0.19); }
    m.paint(SHADE).relief(e, A + 0.3, B - 0.3, head + 0.12, cap - 0.32, d + (big ? 0.3 : 0) + 0.03);
    if (big) {
      m.paint(SHADE).ebox(e, A - 0.6, B + 0.6, y - 0.6, y + 0.04, 0, 2.2, 1);
      lantern(k, e, A - 0.35, y + 2.4, 0); lantern(k, e, B + 0.35, y + 2.4, 0);
    } else lantern(k, e, B + 0.6, y + 2.3, 0);
  }
  return cap;
}

function collide(k: MassSite) {
  if (k.mass.part !== 1) return;
  for (const o of k.doors) {
    const hw = o.w / 2 + 0.08, y = o.ground + o.rise;
    k.m.ebox(o.wall.e, o.s - hw - 0.8, o.s - hw, y - 0.5, y + 3, 0, 1.0);
    k.m.ebox(o.wall.e, o.s + hw, o.s + hw + 0.8, y - 0.5, y + 3, 0, 1.0);
  }
}

function hoods(k: MassSite, w: Wall) {
  const m = k.m, n = k.lod ? 4 : 8;
  for (const D of w.fit?.dormers ?? []) {
    if (D.kind !== 'flat') continue;
    const e = edgeAB(pt2(w.e, 0, -D.inset), pt2(w.e, w.e.len, -D.inset));
    const c = (D.s0 + D.s1) / 2, hw = (D.s1 - D.s0) / 2 + 0.2, y = D.head + 0.1, rise = hw * 0.5, back = D.back - D.inset + 1.0;
    const P = (i: number, grow = 0): [number, number] => { const u = (i / n) * 2 - 1; return [c + u * (hw + grow), y + (rise + grow) * (1 - u * u) + grow * 0.5]; };
    const arc = Array.from({ length: n + 1 }, (_, i) => P(i));
    m.paint(D.surf).faceTo(arc.map(([s, h]) => at(e, s, h, 0.22)), e.nx, 0, e.nz);
    m.paint(k.detail.style.roof);
    for (let i = 0; i < n; i++) {
      const [a, ya] = P(i, 0.06), [b, yb] = P(i + 1, 0.06);
      m.faceTo([at(e, a, ya, 0.36), at(e, b, yb, 0.36), at(e, b, yb, -back), at(e, a, ya, -back)], 0, 1, 0);
    }
    if (k.lod) continue;
    m.paint(WHITE);
    for (let i = 0; i < n; i++) {
      const [a, ya] = P(i, 0.08), [b, yb] = P(i + 1, 0.08);
      m.faceTo([at(e, a, ya - 0.16, 0.37), at(e, b, yb - 0.16, 0.37), at(e, b, yb, 0.37), at(e, a, ya, 0.37)], e.nx, 0, e.nz);
    }
    for (const s of [D.s0, D.s1 - 0.22]) m.relief(e, s, s + 0.22, D.y - 0.3, D.head, 0.08, true);
  }
}

function stack(k: MassSite) {
  if (k.lod > 0) return;
  const { m, mass, detail } = k, b = mass.box, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, w = b.maxX - b.minX, d = b.maxZ - b.minZ;
  const brick = detail.style.wall;
  m.paint({ s: brick.s, c: shade(brick.c, 0.9) }).box(cx, mass.y1 - 0.75, cz, w + 0.14, 0.5, d + 0.14, 1, 0, 2);
  m.paint(SHADE).box(cx, mass.y1 - 0.28, cz, w + 0.3, 0.34, d + 0.3, 1, 0, 0);
}

function trim(k: MassSite, w: Wall, o: Opening, full: boolean) {
  const { m } = k, e = w.e, a = o.s - o.hw, b = o.s + o.hw, s = o.s;
  const key = (h: number, d: number) => extrude(k, e, [[s - 0.12, o.y1 - 0.03], [s + 0.12, o.y1 - 0.03], [s + 0.2, o.y1 + h], [s - 0.2, o.y1 + h]], d, full);
  m.paint(STONE);
  if (o.row === 0) {
    extrude(k, e, [[a - 0.05, o.y1], [b + 0.05, o.y1], [b + 0.22, o.y1 + 0.38], [a - 0.22, o.y1 + 0.38]], 0.06, full);
    if (full) key(0.48, 0.12);
  } else if (o.row === 1 || k.mass.part === 2 || k.mass.part === 3) {
    const wall = w.style.wall;
    m.paint({ s: wall.s, c: shade(wall.c, 0.82) });
    extrude(k, e, [[a - 0.05, o.y1], [b + 0.05, o.y1], [b + 0.25, o.y1 + 0.4], [a - 0.25, o.y1 + 0.4]], 0.04, false);
    m.paint(STONE); key(0.5, 0.1);
  }
  if (full) m.relief(e, a - 0.15, b + 0.15, o.y0 - 0.16, o.y0, 0.16);
}

function draw(k: MassSite) {
  const { m, mass, detail, lod } = k, part = mass.part;
  if (mass.kind === 'chimney') return stack(k);
  if (part > 5) return;
  for (const w of detail.walls) {
    const e = w.e, north = e.nz < -0.9, outer = (part === 4 && e.nx < -0.9) || (part === 5 && e.nx > 0.9);
    if (part === 1 && north) pediment(k, e);
    if (lod === 2 && !(part === 1 && north)) continue;
    if (lod < 2 && (lod === 0 || north || outer || part === 0 && Math.abs(e.nx) > 0.9)) hoods(k, w);
    if (!w.runs.some((r) => r.hide < mass.y0 + 0.5 && r.s1 - r.s0 >= 6)) continue;
    const ops = openings(k, w), n = ops[0]?.n ?? 0, mid = (n - 1) / 2;
    const door = k.doors.find((o) => o.wall === w);
    const framed = north && part > 0, upto = part >= 4 ? 1 : 2;
    if (framed) {
      const col = ops.filter((o) => o.i === mid && o.row <= upto);
      const foot = door ? portal(k, door, part === 1) : mass.y0 + detail.style.plinthH;
      if (lod < 2) surround(k, e, col, foot);
    }
    if (lod > 0) continue;
    const full = north || outer;
    for (const o of ops) if (!(framed && o.i === mid && o.row <= upto)) trim(k, w, o, full);
    if (!full || part === 1) continue;
    m.paint(STONE);
    for (const r of w.runs) if (r.hide < mass.y1 - 1) for (let t = r.s0 + 0.5; t < r.s1 - 0.3; t += 0.9) {
      if (part === 0 && Math.abs(at(e, t, 0)[0] - CENTRE) < 11) continue;
      m.relief(e, t - 0.1, t + 0.1, mass.y1 - 0.62, mass.y1 - 0.3, 0.36, true);
    }
  }
}

export default { id: 'osm:way/137475368', keepCorrections: true, draw, collide } satisfies Site;
