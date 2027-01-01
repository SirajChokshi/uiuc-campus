import { SURF, at, edgeAB, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const CREAM: Surf = { s: SURF.plain, c: 0xe2d8c2 };
const front = edgeAB([1436.3, -778.5], [1487.9, -775.0]);
const Q = (s: number, y: number, o = 0.05): P3 => at(front, s, y, o);
const U = (x: number) => (x - 1436.3) / front.tx;

function line(k: MassSite, e: Edge, a: [number, number], b: [number, number], w = 0.14) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), nx = (-dy / L) * w / 2, ny = (dx / L) * w / 2;
  k.m.faceTo([Q(a[0] + nx, a[1] + ny), Q(b[0] + nx, b[1] + ny), Q(b[0] - nx, b[1] - ny), Q(a[0] - nx, a[1] - ny)], e.nx, 0, e.nz);
}
function rect(k: MassSite, c: number, s0: number, s1: number, y0: number, y1: number, o = 0.04, sf: number = SURF.plain) { k.m.paint({ s: sf, c }).wall(front, s0, s1, y0, y1, 0, 0, o); }
function outline(k: MassSite, c: number, y: number, w: number, h: number) {
  const shape = (g: number): [number, number][] => {
    const hw = w / 2 - g, ch = 0.6 - g / 2, a = y + g, b = y + h - g;
    return [[c - hw + ch, a], [c + hw - ch, a], [c + hw, a + ch], [c + hw, b - ch], [c + hw - ch, b], [c - hw + ch, b], [c - hw, b - ch], [c - hw, a + ch]];
  };
  k.m.paint(CREAM).faceTo(shape(0).map(([s, v]) => Q(s, v, 0.04)), front.nx, 0, front.nz);
  k.m.paint({ s: SURF.plain, c: 0x9c463c }).faceTo(shape(0.16).map(([s, v]) => Q(s, v, 0.07)), front.nx, 0, front.nz);
}

export default {
  id: 'osm:way/650908957',
  keepCorrections: true,
  draw(k) {
    if (k.lod > 1 || k.mass.part !== 1) return;
    const y = k.model.base;
    outline(k, U(1440.2), y + 1.0, 4.6, 2.9);
    {
      outline(k, U(1456.2), y + 1.0, 5.0, 2.9);
      rect(k, 0xd8cfbd, U(1447.3), U(1448.05), y + 0.2, y + 3.4); rect(k, 0xd8cfbd, U(1450.55), U(1451.3), y + 0.2, y + 3.4);
    }
    {
      for (const x of [1462.4, 1465.2]) rect(k, 0x3a3c40, U(x) - 0.9, U(x) + 0.9, y + 1.0, y + 2.9);
    }
  },
} satisfies Site;
