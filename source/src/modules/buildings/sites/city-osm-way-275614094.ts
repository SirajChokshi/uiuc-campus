
import { SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const P = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const TAN = P(0xc09a80, SURF.block), TANS = P(0xb08c72, SURF.dressed), TAND = P(0x94725c, SURF.dressed);
const CREAM = P(0xe8dfc8, SURF.dressed), CREAMD = P(0xcfc4aa, SURF.dressed), ROOF = P(0x6a5446, SURF.shingle);
const DARK = P(0x3a3430), LOUV = P(0xd8ceb8), IRON = P(0x2c2a28, SURF.metal), LAMP = P(0xffd9a0, SURF.lamp), BRASS = P(0xb89a50, SURF.metal);
const BELT = 2.05;

const S = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const free = (e: Edge): Edge => ({ ...e });
const moved = (e: Edge, o: number): Edge => edgeAB(pt2(e, 0, o), pt2(e, e.len, o));
const facing = (k: MassSite, nx: number, nz: number) => k.detail.walls.filter((w) => w.e.nx * nx + w.e.nz * nz > 0.9).sort((a, b) => b.e.len - a.e.len)[0];

function quad(k: MassSite, e: Edge, pts: [number, number, number][], ds: number, dy: number, dout: number) {
  k.m.faceTo(pts.map(([s, y, o]) => at(e, s, y, o)), e.tx * ds + e.nx * dout, dy, e.tz * ds + e.nz * dout);
}

function pier(k: MassSite, e: Edge, s: number, y0: number, top: number, w: number, d: number, back = -0.4, cap = true) {
  const m = k.m, a = s - w / 2, b = s + w / 2;
  if (k.lod === 2 && !k.col) { m.paint(TAN).ebox(e, a, b, y0, top + 0.3, back, d, 1); return; }
  m.paint(TAN).ebox(e, a, b, y0, top, back, d, cap ? 3 : 1);
  if (!cap) return;
  const sh = top + 0.28, pk = top + 0.5, t = w * 0.22;
  const prof: [number, number][] = [[a, top], [b, top], [b - t * 0.5, sh], [s, pk], [a + t * 0.5, sh]];
  for (const [o, dir] of [[d, 1], [back, -1]]) quad(k, e, prof.map(([x, y]) => [x, y, o]), 0, 0, dir);
  for (let i = 1; i < 5; i++) {
    const [x0, h0] = prof[i], [x1, h1] = prof[(i + 1) % 5];
    quad(k, e, [[x0, h0, d], [x1, h1, d], [x1, h1, back], [x0, h0, back]], h1 - h0, x0 - x1, 0);
  }
  if (k.lod) return;
  const c = top - 0.25, r = w * 0.24;
  const hex = (q: number, o: number): [number, number, number][] => [[0, 1.5], [1, 0.9], [1, -0.9], [0, -1.5], [-1, -0.9], [-1, 0.9]].map(([x, y]) => [s + x * r * q, c + y * r * q, o]);
  m.paint(P(0xcfae96, SURF.dressed)); quad(k, e, hex(1.25, d + 0.03), 0, 0, 1);
  m.paint(TAND); quad(k, e, hex(0.85, d + 0.045), 0, 0, 1);
  m.paint(TANS).ebox(e, a - 0.04, b + 0.04, top - 0.85, top - 0.75, d - 0.1, d + 0.04);
}

function cornerPier(k: MassSite, x: number, z: number, nx: number, nz: number, y0: number, top: number, w = 0.8, d = 0.28) {
  const l = Math.hypot(nx, nz), ux = nx / l, uz = nz / l;
  const tx = uz, tz = -ux;
  pier(k, edgeAB([x - tx, z - tz], [x + tx, z + tz]), 1, y0, top, w, d, -0.5);
}

function belt(k: MassSite, e: Edge, s0: number, s1: number, y: number) {
  k.m.paint(TANS).relief(e, s0, s1, y, y + 0.15, 0.16);
}

function eave(k: MassSite, e: Edge, s0: number, s1: number, y: number, d: number, t = 0.22, back = 0) {
  const m = k.m;
  m.paint(CREAM).ebox(e, s0, s1, y, y + t, back, d, 2);
  m.paint(ROOF); quad(k, e, [[s0, y + t, back], [s1, y + t, back], [s1, y + t, d], [s0, y + t, d]], 0, 1, 0);
  if (k.lod) return;
  m.paint(CREAMD);
  const n = Math.max(2, Math.round((s1 - s0) / 0.55));
  for (let i = 0; i < n; i++) { const s = s0 + ((i + 0.5) * (s1 - s0)) / n; m.ebox(e, s - 0.05, s + 0.05, y - 0.14, y, Math.max(0, back), d - 0.15, 2); }
}

function hood(k: MassSite, e: Edge, s0: number, s1: number, y: number, d: number, rise: number, back = 0) {
  const m = k.m, t = 0.16, f = y + t, inset = Math.min(d, (s1 - s0) / 3);
  m.paint(CREAM).ebox(e, s0, s1, y, f, back, d, 2);
  m.paint(ROOF);
  quad(k, e, [[s0, f, d], [s1, f, d], [s1 - inset, f + rise, 0], [s0 + inset, f + rise, 0]], 0, 1, 0.6);
  quad(k, e, [[s0, f, d], [s0 + inset, f + rise, 0], [s0, f, 0]], -0.6, 1, 0);
  quad(k, e, [[s1, f, d], [s1 - inset, f + rise, 0], [s1, f, 0]], 0.6, 1, 0);
}

function bracket(k: MassSite, e: Edge, s: number, y: number, d: number) {
  const m = k.m.paint(CREAM);
  m.ebox(e, s - 0.09, s + 0.09, y - 1.1, y, 0, 0.18);
  m.ebox(e, s - 0.09, s + 0.09, y - 0.18, y, 0, d);
  m.beam(at(e, s, y - 0.95, 0.1), at(e, s, y - 0.12, d * 0.8), 0.14);
}

function lantern(k: MassSite, e: Edge, s: number, y: number, o: number) {
  const m = k.m;
  m.paint(IRON).ebox(e, s - 0.015, s + 0.015, y - 0.35, y, o - 0.015, o + 0.015, 3);
  m.ebox(e, s - 0.13, s + 0.13, y - 0.4, y - 0.35, o - 0.13, o + 0.13);
  m.paint(LAMP).ebox(e, s - 0.1, s + 0.1, y - 0.72, y - 0.4, o - 0.1, o + 0.1);
}

function group(k: MassSite, w: Wall, deep: number) {
  const e = free(w.e), m = k.m;
  for (const p of w.fit?.panels ?? []) {
    if (!p.win || p.depth) continue;
    const { w: ww, h, sill, floorH } = p.win, a = p.a, b = p.a + p.n * p.bw, lo = p.base + sill, hi = lo + (p.rows - 1) * floorH + h;
    const gap = p.bw - ww;
    m.paint(CREAM);
    if (deep) {
      for (let i = 0; i <= p.n; i++) {
        const c = a + i * p.bw, half = gap / 2;
        m.relief(e, c - half, c + half, lo, hi, deep, k.lod > 0);
      }
      m.relief(e, a - gap / 2 - 0.08, b + gap / 2 + 0.08, hi, hi + 0.22, deep + 0.06);
      if (k.lod) continue;
      for (let r = 1; r < p.rows; r++) for (let i = 0; i < p.n; i++) {
        const c = a + (i + 0.5) * p.bw, y = lo + r * floorH;
        m.paint(CREAMD).relief(e, c - ww / 2, c + ww / 2, y - floorH + h, y, deep * 0.45, true);
        m.paint(TANS).relief(e, c - ww / 2 - 0.03, c + ww / 2 + 0.03, y - 0.08, y, deep * 0.8);
      }
    } else if (!k.lod) {
      m.paint(TANS);
      for (let r = 0; r < p.rows; r++) { const y = lo + r * floorH; m.relief(e, a + gap / 2 - 0.12, b - gap / 2 + 0.12, y - 0.12, y, 0.1); }
    }
  }
}

function basement(k: MassSite, e: Edge, c: number, n: number, gap: number, y: number) {
  if (k.lod) return;
  for (let i = 0; i < n; i++) {
    const s = c + (i - (n - 1) / 2) * gap;
    k.m.paint(P(0x6e6a60)).wall(e, s - 0.25, s + 0.25, y + 0.5, y + 0.9, 0, 0, 0.02);
    k.m.paint(TANS).relief(e, s - 0.29, s + 0.29, y + 0.43, y + 0.5, 0.07, true);
  }
}

function backing(k: MassSite, w: Wall) {
  if (k.lod === 2 || !w.fit?.panels.length) return;
  const e = w.e;
  const gaps = [...k.doors.filter((o) => o.wall === w).map((o) => [o.s - o.w / 2 - 0.4, o.s + o.w / 2 + 0.4]), ...w.fit.panels.filter((p) => p.depth < 0).map((p) => [p.s0 - 0.1, p.s1 + 0.1])].sort((a, b) => a[0] - b[0]);
  k.m.paint(w.style.wall);
  let s = 0.15;
  for (const [a, b] of [...gaps, [e.len - 0.15, e.len]]) { if (a - s > 2.5) k.m.wall(e, s, a, k.mass.y0, k.mass.y1 - 0.1, s, 0, -0.35); s = Math.max(s, b); }
}

function transom(k: MassSite, e: Edge, o: Door, y: number) {
  const m = k.m, a = o.s - o.w / 2, b = o.s + o.w / 2, t = y + o.h;
  m.paint(CREAM);
  m.relief(e, a - 0.2, a - 0.05, y, t + 0.5, 0.1);
  m.relief(e, b + 0.05, b + 0.2, y, t + 0.5, 0.1);
  m.relief(e, a - 0.2, b + 0.2, t + 0.5, t + 0.62, 0.12);
  m.relief(e, a - 0.05, b + 0.05, t + 0.08, t + 0.5, 0.05);
  m.paint(DARK);
  for (let i = 0; i < 3; i++) { const c = o.s + (i - 1) * (o.w / 3); m.wall(e, c - o.w / 6 + 0.08, c + o.w / 6 - 0.08, t + 0.15, t + 0.45, 0, 0, 0.06); }
}

function cheeks(k: MassSite, e: Edge, a: number, b: number, top: number, door?: Door) {
  const g = door?.ground ?? k.model.base, fl = g + (door?.rise ?? 1);
  for (const [s0, s1] of [[a, a + 0.8], [b - 0.8, b]]) {
    k.m.paint(TAN).ebox(e, s0, s1, g - 0.8, top, 0, 1.2, 3);
    if (k.col) continue;
    k.m.paint(TAN).ebox(e, s0 - 0.05, s1 + 0.05, g - 0.8, fl + 0.3, 1.2, 2.2, 3);
    k.m.paint(CREAM).ebox(e, s0 - 0.1, s1 + 0.1, fl + 0.3, fl + 0.44, 1.2, 2.26);
  }
}

function hall(k: MassSite) {
  const y = k.model.base, top = k.top, south = facing(k, 0, 1), east = facing(k, 1, 0);
  if (!south || !east) return;
  const f = free(south.e), e = free(east.e), X = (x: number) => S(f, x, -637), Z = (z: number) => S(e, 1330.2, z);
  const rec = south.fit?.panels.find((p) => p.depth < 0), door = k.doors.find((o) => o.wall === south);
  const mid = X(1323.05);
  pier(k, f, X(1320.25), y + BELT, top + 0.1, 0.75, 0.3);
  pier(k, f, X(1325.95), y - 0.8, top + 0.1, 0.85, 0.35);
  pier(k, f, f.len - 0.3, y - 0.8, top + 0.1, 0.85, 0.35, -0.6);
  pier(k, e, Z(-643.7), y + BELT, top + 0.1, 0.75, 0.3);
  pier(k, e, Z(-650.4), y + BELT, top + 0.1, 0.75, 0.3);
  pier(k, e, e.len - 0.3, y + BELT, top + 0.1, 0.6, 0.3);
  if (rec) {
    cheeks(k, f, rec.s0 - 0.8, rec.s1 + 0.6, rec.y1, door);
    eave(k, f, rec.s0 - 0.9, f.len + 0.5, rec.y1 - 0.1, 1.75, 0.3, rec.depth);
    hood(k, f, rec.s0 - 0.9, f.len + 0.5, rec.y1 + 0.2, 1.75, 0.4);
    eave(k, e, -1.75, Z(-641.4), rec.y1 - 0.1, 0.5, 0.3);
    hood(k, e, -1.75, Z(-641.4), rec.y1 + 0.2, 0.5, 0.4);
  }
  hood(k, f, mid - 2.5, mid + 2.5, y + 4.0, 0.75, 0.35);
  if (k.lod === 2) return;
  backing(k, south); backing(k, east);
  belt(k, f, 0, X(1325.6), y + BELT);
  belt(k, e, 0.2, e.len, y + BELT);
  group(k, south, 0.12); group(k, east, 0.16);
  const m = k.m, c = Z(-647);
  m.paint(CREAM);
  m.relief(e, c - 3.0, c + 3.0, y + 6.42, y + 6.6, 0.26);
  m.relief(e, c - 3.0, c + 3.0, y + 6.6, y + 6.75, 0.18);
  m.relief(f, mid - 2.2, mid + 2.2, y + 5.97, y + 6.1, 0.14);
  if (k.lod) return;
  m.paint(CREAMD);
  m.relief(f, mid - 2.4, mid + 2.4, y + 6.25, y + 6.35, 0.08);
  for (let i = 0; i <= 5; i++) {
    const s = c + (i - 2.5) * 1.1;
    m.paint(TANS).relief(e, s - 0.05, s + 0.05, y + 3.0, y + 6.2, 0.2);
    m.paint(CREAM).relief(e, s - 0.16, s + 0.16, y + 6.2, y + 6.6, 0.32);
    m.paint(TANS).relief(e, s - 0.12, s + 0.12, y + 7.3, y + 8.0, 0.05);
    m.paint(TAND).wall(e, s - 0.03, s + 0.03, y + 7.4, y + 7.9, 0, 0, 0.06);
  }
  m.paint(TANS);
  for (const d of [-1.6, -0.55, 0.55, 1.6]) m.relief(f, mid + d - 0.1, mid + d + 0.1, y + 7.2, y + 7.9, 0.05);
  basement(k, e, c, 5, 1.1, y);
  basement(k, f, mid, 3, 1.2, y);
  if (rec && door) {
    const inner = moved(f, door.seat ?? rec.depth);
    lantern(k, f, door.s, rec.y1 - 0.05, 0.6);
    m.paint(BRASS).ebox(inner, door.s - 0.12, door.s - 0.07, door.ground + door.rise + 1.0, door.ground + door.rise + 1.3, 0.02, 0.1);
  }
}

function chapel(k: MassSite) {
  const y = k.model.base, top = k.top;
  const walls = k.detail.walls.filter((w) => w.fit?.panels.length);
  for (const w of walls) {
    const e = free(w.e);
    if (k.lod < 2) { belt(k, e, -0.05, e.len + 0.05, y + BELT); group(k, w, 0.14); backing(k, w); }
    if (e.nz > -0.5) basement(k, e, e.len / 2, e.len > 5 ? 4 : 3, 0.8, y);
  }
  const ring: [number, number][] = [[1317.6, -652.0], [1311.3, -652.1], [1307.7, -650.2], [1306.1, -646.8], [1305.9, -642.9], [1308.2, -639.9], [1311.1, -638.4], [1314, -636.9]];
  for (let i = 1; i < ring.length - 1; i++) {
    const [px, pz] = ring[i - 1], [x, z] = ring[i], [qx, qz] = ring[i + 1];
    const u = edgeAB([px, pz], [x, z]), v = edgeAB([x, z], [qx, qz]);
    cornerPier(k, x, z, u.nx + v.nx, u.nz + v.nz, y + BELT, top + 0.15);
  }
}

function tower(k: MassSite) {
  const y = k.model.base, top = k.top, m = k.m, door = k.doors.find((o) => o.main);
  for (const [x, z, nx, nz] of [[1314.3, -637.25, 0, 1], [1318.1, -637.25, 0, 1], [1314.6, -640.8, -1, 0], [1317.8, -640.8, 1, 0]]) {
    const front = nz > 0;
    cornerPier(k, x, z, nx, nz, front || nx < 0 ? y - 0.8 : y + 8, top + 0.25, 1.15, 0.65);
  }
  for (const w of k.detail.walls) {
    const e = free(w.e), c = e.len / 2, ey = k.mass.y1 - 0.35;
    eave(k, e, c - 1.45, c + 1.45, ey, 1.25);
    if (k.lod === 2) continue;
    for (let i = -1; i <= 1; i++) {
      const s = c + i * 0.68, lo = ey - 1.75, hi = ey - 0.4;
      m.paint(DARK).wall(e, s - 0.28, s + 0.28, lo, hi, 0, 0, 0.02);
      if (k.lod) { m.paint(P(0x8a8274)).wall(e, s - 0.28, s + 0.28, lo, hi, 0, 0, 0.03); continue; }
      m.paint(LOUV);
      for (let h = lo + 0.05; h < hi - 0.1; h += 0.19) quad(k, e, [[s - 0.26, h, 0.1], [s + 0.26, h, 0.1], [s + 0.26, h + 0.13, 0.03], [s - 0.26, h + 0.13, 0.03]], 0, 0.5, 1);
      m.paint(CREAM);
      m.relief(e, s - 0.36, s - 0.28, lo - 0.06, hi + 0.06, 0.1);
      m.relief(e, s + 0.28, s + 0.36, lo - 0.06, hi + 0.06, 0.1);
      m.relief(e, s - 0.36, s + 0.36, lo - 0.08, lo, 0.12);
      m.relief(e, s - 0.36, s + 0.36, hi, hi + 0.08, 0.1);
    }
    if (e.nz > 0.9) {
      group(k, w, 0.1);
      if (!k.lod) { m.paint(CREAM); for (const d of [-1.05, -0.35, 0.35, 1.05]) m.relief(e, c + d - 0.08, c + d + 0.08, y + 6.47, ey - 1.85, 0.06); }
    }
  }
  if (!door) return;
  const e = free(door.wall.e), fl = door.ground + door.rise, cy = y + 4.35;
  eave(k, e, door.s - 1.6, door.s + 1.6, cy, 1.7, 0.28);
  if (k.lod) return;
  for (const d of [-1, 1]) bracket(k, e, door.s + d * 1.22, cy, 1.5);
  transom(k, e, door, fl);
  lantern(k, e, door.s, cy, 0.8);
}

function rear(k: MassSite) {
  const y = k.model.base, m = k.m;
  for (const x of [1323.4, 1327.3]) {
    m.paint(P(0xa89c8c, SURF.block)).box(x, y + 6, -653.9, 0.8, 3.6, 0.7);
    if (k.lod < 2) m.paint(TANS).box(x, y + 9.5, -653.9, 0.95, 0.2, 0.85);
  }
  if (k.lod === 2) return;
  for (const w of k.detail.walls) group(k, w, 0);
  const n = facing(k, 0, -1);
  if (k.lod || !n) return;
  const e = free(n.e), X = (x: number) => S(e, x, -654.45);
  m.paint(P(shade(0xd8d0c0, 1)));
  const run: P3[] = [at(e, X(1323.4), y + 6.3, 0.12), at(e, X(1323.4), y + 3.9, 0.12), at(e, X(1329.7), y + 3.4, 0.12), at(e, X(1329.7), y - 0.3, 0.12)];
  for (let i = 0; i < 3; i++) m.beam(run[i], run[i + 1], 0.12);
}

export default {
  id: 'osm:way/275614094',
  keepCorrections: true,
  arrange(_city, model) {
    model.b = { ...model.b, yearBuilt: 1990 };
  },
  collide(k) {
    if (k.mass.part !== 0) return;
    const o = k.doors.find((d) => d.wall.e.nz > 0.9), rec = o?.wall.fit?.panels.find((p) => p.depth < 0);
    if (o && rec) cheeks(k, free(o.wall.e), rec.s0 - 0.8, rec.s1 + 0.6, rec.y1, o);
  },
  draw(k) {
    [hall, chapel, tower, rear][k.mass.part]?.(k);
  },
} satisfies Site;
