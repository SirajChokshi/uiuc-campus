import type { P3, Site } from './_api.ts';

export default {
  id: 'osm:way/897350728',
  keepCorrections: true,
  arrange(_city, model) {
    const mi = model.masses.findIndex((q) => q.part === 0), wi = model.masses.findIndex((q) => q.part === 1);
    if (mi < 0 || wi < 0) return;
    const A = model.masses[mi].box, B = model.masses[wi].box, main = model.detail![mi].roof, wing = model.detail![wi].roof;
    const y = main.eave, pitch = (main.top - y) / ((A.maxZ - A.minZ) / 2), cx = (B.minX + B.maxX) / 2;
    const meet = A.minZ + (wing.top - y) / pitch, from = B.maxZ - 0.05;
    const end: P3 = [cx, wing.top, meet];
    const tie: P3[][] = [B.minX, B.maxX].map((x): P3[] => [[x, y, from], [cx, wing.top, from], [cx, wing.top, meet + 0.1], [x, y, A.minZ + 0.1]]);
    model.detail![wi].roof = {
      ...wing,
      faces: [...wing.faces, ...tie],
      walls: wing.walls.filter((w) => w.e.nz < 0.9),
      ridges: wing.ridges.map(([p, q]) => (p[2] > q[2] ? [end, q] : [p, end])),
      eaves: wing.eaves.map((e) => (e.rake ? e : { ...e, q: e.q.map((p): P3 => (p[2] > B.maxZ ? [p[0], p[1], A.minZ + (p[1] - y) / pitch] : p)) })),
    };
    model.detail![mi].roof = {
      ...main,
      eaves: main.eaves.map((e) => {
        if (!e.rake || !e.q.every((p) => p[0] < A.minX + 0.01 && p[2] < (A.minZ + A.maxZ) / 2 + 0.01)) return e;
        const hi = e.q.reduce((a, b) => (b[1] > a[1] ? b : a));
        return { ...e, q: e.q.map((p): P3 => (p[1] < hi[1] - 0.01 ? [p[0], y, A.minZ] : p)) };
      }),
    };
  },
} satisfies Site;
