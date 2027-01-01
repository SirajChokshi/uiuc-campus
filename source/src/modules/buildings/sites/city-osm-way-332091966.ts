
import { SURF, at, edgeAB, type Edge, type MassSite, type P3, type Site, type Surf, type XZ } from './_api.ts';

const SALMON: Surf = { s: SURF.stucco, c: 0xb0705f };
const CREAM: Surf = { s: SURF.plain, c: 0xe4dccb };
const FRAME: Surf = { s: SURF.plain, c: 0x33261f };

const quad = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, o);

function bays(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o = 0) {
  if (k.lod === 2 || s1 - s0 < 1.5) return;
  const n = Math.max(1, Math.round((s1 - s0) / 2.7)), w = (s1 - s0) / n;
  k.m.paint(CREAM);
  for (let i = 0; i <= n; i++) {
    const s = Math.min(s1 - 0.13, Math.max(s0 + 0.13, s0 + i * w));
    if (k.lod === 0 && !o) k.m.relief(e, s - 0.13, s + 0.13, y0, y1, 0.06, true);
    else quad(k, e, s - 0.13, s + 0.13, y0, y1, o + 0.04);
  }
  if (k.lod === 0) for (let i = 0; i < n; i++) {
    const s = s0 + (i + 0.5) * w, y = y0 + (y1 - y0) * 0.58;
    quad(k, e, s - 0.3, s + 0.3, y - 0.2, y + 0.2, o + 0.04);
  }
}

function step(k: MassSite, e: Edge, s0: number, s1: number) {
  const b = k.model.base, top = k.top + 0.55;
  k.m.paint(SALMON).ebox(e, s0, s1, b + 6.5, top, -0.35, 0.16);
  k.m.paint(CREAM).ebox(e, s0 - 0.06, s1 + 0.06, top - 0.2, top + 0.04, -0.4, 0.26);
  if (k.lod < 2) k.m.ebox(e, s0, s1, top - 0.62, top - 0.48, 0.1, 0.22);
  bays(k, e, s0, s1, b + 5.12, top - 0.62, 0.16);
}

function glazing(k: MassSite, e: Edge, s0: number, s1: number, y: number) {
  const win = { ...k.detail.style.win, frame: FRAME.c };
  k.m.paint(FRAME);
  quad(k, e, s0, s1, y - 0.1, y + 2.95, 0.03);
  if (k.lod === 2) return;
  const n = Math.max(1, Math.round((s1 - s0) / 1.0)), w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w + 0.07, b = a + w - 0.14;
    k.pane(e, a, b, y + 0.15, y + 2.25, 0.06, win, 1);
    k.pane(e, a, b, y + 2.4, y + 2.85, 0.06, win, 1);
  }
}

const WHITE: Surf = { s: SURF.plain, c: 0xf0eee8 };
const SLAB: Surf = { s: SURF.concrete, c: 0xa8a59e };
const IRON: Surf = { s: SURF.plain, c: 0x1c1c1e };

const FENCE: [XZ, XZ][] = [
  [[-1644.95, 1330.1], [-1645.04, 1344.4]],
  [[-1645.04, 1344.4], [-1639.6, 1344.4]],
  [[-1639.5, 1330.1], [-1644.95, 1330.1]],
];

const bar = (k: MassSite, e: Edge, s: number, w: number, y0: number, y1: number, o: number) => {
  k.m.wall(e, s - w, s + w, y0, y1, 0, 0, o);
  k.m.faceTo([at(e, s - w, y0, o - 0.01), at(e, s + w, y0, o - 0.01), at(e, s + w, y1, o - 0.01), at(e, s - w, y1, o - 0.01)], -e.nx, 0, -e.nz);
};

function balustrade(k: MassSite, e: Edge, s0: number, s1: number, y: number) {
  const o = -0.3, m = k.m.paint(WHITE);
  if (k.lod === 2) { m.ebox(e, s0, s1, y, y + 0.85, o - 0.1, o + 0.1, 1); return; }
  m.ebox(e, s0, s1, y, y + 0.14, o - 0.14, o + 0.14, 1);
  m.ebox(e, s0 - 0.04, s1 + 0.04, y + 0.78, y + 0.92, o - 0.17, o + 0.17);
  const n = Math.max(1, Math.round((s1 - s0) / 1.9)), w = (s1 - s0) / n;
  for (let i = 0; i <= n; i++) { const s = s0 + 0.15 + ((s1 - s0 - 0.3) * i) / n; m.ebox(e, s - 0.16, s + 0.16, y, y + 0.95, o - 0.16, o + 0.16, 1); }
  const gap = k.lod === 0 ? 0.3 : 0.6;
  for (let s = s0 + 0.45; s < s1 - 0.4; s += gap) {
    if ((s - s0) % w < 0.3 || w - ((s - s0) % w) < 0.3) continue;
    if (k.lod === 0) m.ebox(e, s - 0.06, s + 0.06, y + 0.14, y + 0.78, o - 0.06, o + 0.06, 3);
    else bar(k, e, s, 0.1, y + 0.14, y + 0.78, o);
  }
}

function fence(k: MassSite, a: XZ, b: XZ) {
  const e = edgeAB(a, b), g = k.groundY((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), m = k.m.paint(IRON);
  m.ebox(e, 0, e.len, g + 1.05, g + 1.12, -0.03, 0.03);
  if (k.lod === 0) m.ebox(e, 0, e.len, g + 0.12, g + 0.18, -0.03, 0.03);
  const gap = k.lod === 0 ? 0.22 : 0.7;
  for (let s = 0.1; s < e.len; s += gap) bar(k, e, s, k.lod === 0 ? 0.018 : 0.04, g + 0.12, g + 1.2, 0);
  if (k.lod === 0) for (let s = 0; s <= e.len + 0.01; s += e.len / Math.ceil(e.len / 3.6)) m.ebox(e, s - 0.05, s + 0.05, g - 0.3, g + 1.25, -0.05, 0.05, 1);
}


const PORCH: XZ[] = [[-1639.4, 1329.6], [-1645.3, 1329.5], [-1645.4, 1348.4], [-1641.3, 1352.7], [-1638.5, 1349.7], [-1602.8, 1350.1], [-1602.6, 1336.3], [-1603.4, 1336.1]];
const DECK: Surf = { s: SURF.gravel, c: 0x9a948c };
const SOFFIT: Surf = { s: SURF.plain, c: 0xbdbbb5 };

function porch(k: MassSite) {
  const y1 = k.model.base + 4.9, y0 = y1 - 1.0, m = k.m;
  const gap = (y: number): P3[] => [[-1639.6, y, 1344.6], [-1636.0, y, 1348.25], [-1639.6, y, 1348.25]];
  m.paint(DECK).faceTo(gap(y1 + 0.03), 0, 1, 0);
  m.paint(SOFFIT).faceTo(gap(y1 - 0.43), 0, -1, 0);
  for (let i = 0; i + 1 < PORCH.length; i++) {
    const e = edgeAB(PORCH[i], PORCH[i + 1]);
    if (k.lod === 2) { m.paint(SALMON).wall(e, 0, e.len, y0, y1 + 0.03, 0, 0, 0.06); continue; }
    m.paint(SALMON).ebox(e, 0, e.len, y0 + 0.16, y1 - 0.16, -0.2, 0.05, 3);
    m.paint(CREAM);
    if (k.lod === 1) { m.wall(e, 0, e.len, y1 - 0.16, y1 + 0.04, 0, 0, 0.08); m.wall(e, 0, e.len, y0, y0 + 0.16, 0, 0, 0.08); }
    else {
      m.ebox(e, -0.04, e.len + 0.04, y1 - 0.16, y1 + 0.04, -0.2, 0.12);
      m.ebox(e, -0.03, e.len + 0.03, y0, y0 + 0.16, -0.2, 0.09);
    }
  }
  const corner = edgeAB(PORCH[2], PORCH[3]);
  balustrade(k, corner, 0, corner.len, y1);
  if (k.lod === 2) return;
  m.paint(SLAB);
  const G = (x: number, z: number): P3 => [x, k.groundY(x, z) + 0.08, z];
  for (const [x0, z0, x1, z1] of [[-1645.3, 1329.6, -1639.4, 1348.3], [-1638.5, 1348.1, -1603, 1350], [-1606, 1336.1, -1602.8, 1348.4]]) {
    const nx = Math.ceil((x1 - x0) / 6), nz = Math.ceil((z1 - z0) / 6), X = (i: number) => x0 + ((x1 - x0) * i) / nx, Z = (j: number) => z0 + ((z1 - z0) * j) / nz;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) m.faceTo([G(X(i), Z(j)), G(X(i + 1), Z(j)), G(X(i + 1), Z(j + 1)), G(X(i), Z(j + 1))], 0, 1, 0);
  }
  m.faceTo([G(-1639.45, 1344.9), G(-1636.2, 1348.15), G(-1636.2, 1348.3), G(-1639.45, 1348.3)], 0, 1, 0);
  m.faceTo([G(-1645.3, 1348.3), G(-1638.5, 1348.3), G(-1638.5, 1349.7), G(-1641.3, 1352.6)], 0, 1, 0);
  for (const [a, b] of FENCE) fence(k, a, b);
}

export default {
  id: 'osm:way/332091966',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0) return;
    const b = k.model.base, y0 = b + 5.12, y1 = b + 6.6, door = k.doors[0];
    for (const w of k.detail.walls) {
      const e = w.e, L = e.len;
      if (door && w === door.wall) {
        step(k, e, 0, L);
        const y = door.ground + door.rise, a = door.s - door.w / 2, c = door.s + door.w / 2;
        glazing(k, e, 0.1, a, y); glazing(k, e, c, L - 0.1, y);
        k.m.paint(FRAME);
        quad(k, e, a, c, y + door.h, y + 2.95, 0.03);
        if (k.lod < 2) k.pane(e, a + 0.07, c - 0.07, y + door.h + 0.1, y + 2.85, 0.06, { ...k.detail.style.win, frame: FRAME.c }, 1);
        k.m.paint(FRAME).relief(e, 0.05, L - 0.05, y + 2.85, y + 3.0, 0.12);
      } else if (e.nz > 0.9 && L > 20) {
        step(k, e, 0, 3.2); bays(k, e, 3.2, L, y0, y1);
        if (door) glazing(k, e, 0.05, 1.6, door.ground + door.rise);
      } else if (e.nx < -0.9 && L > 10) {
        step(k, e, L - 3.2, L); bays(k, e, 0, L - 3.2, y0, y1);
        if (door) glazing(k, e, L - 1.6, L - 0.05, door.ground + door.rise);
      } else bays(k, e, 0, L, y0, y1);
    }
    porch(k);
  },
  collide(k) {
    if (k.index !== 0) return;
    for (const [a, b] of FENCE) {
      const e = edgeAB(a, b), g = k.groundY(a[0], a[1]);
      k.m.ebox(e, 0, e.len, g - 0.3, g + 1.2, -0.05, 0.05);
    }
  },
} satisfies Site;
