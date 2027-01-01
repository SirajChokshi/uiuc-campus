import { SURF, edgeAB, type Edge, type MassSite, type Model, type P3, type Site, type Surf, type XZ } from './_api.ts';

const flat = (c: number, s: number = SURF.plain): Surf => ({ s, c });

function hollow(model: Model) {
  model.doors = [];
  model.columns = [];
  model.masses.forEach((q, i) => {
    const d = model.detail![i];
    d.walls = [];
    d.elements = [];
    d.gables = d.hollows = d.arcs = undefined;
    d.style.parapet = d.style.cornice = d.style.plinthH = 0;
    d.style.bands = false;
    d.style.trimGiven = false;
    d.style.feat = new Set();
    d.roof = { ...d.roof, shape: 'other', faces: [], walls: [], flat: [], eaves: [], ridges: [], grid: undefined, slab: undefined, skirt: undefined, backs: undefined, glazing: undefined };
    q.grounded = true;
  });
}

const WALL = flat(0xd9d8d2, SURF.panel_composite), BASE = flat(0xa8a59e, SURF.concrete), TRIM = flat(0x6f7375), ROOF = flat(0xc4c6c8, SURF.seam), DOOR = flat(0x5d6266), LAMP = flat(0xffe2b0, SURF.lamp);
const RING: XZ[] = [[-564.2, 1212.2], [-562.8, 1212.1], [-561.7, 1211.2], [-561.7, 1209.9], [-562.7, 1208.9], [-564, 1208.9], [-565, 1209.8], [-565, 1211.2]];
const EDGES: Edge[] = RING.map((p, i) => edgeAB(p, RING[(i + 1) % 8]));
const CX = RING.reduce((s, p) => s + p[0], 0) / 8, CZ = RING.reduce((s, p) => s + p[1], 0) / 8;
const grow = (p: XZ, d: number, y: number): P3 => { const l = Math.hypot(p[0] - CX, p[1] - CZ), f = (l + d) / l; return [CX + (p[0] - CX) * f, y, CZ + (p[1] - CZ) * f]; };

function band(k: MassSite, d: number, y0: number, y1: number) {
  EDGES.forEach((e) => k.m.faceTo([grow(e.a, d, y0), grow(e.b, d, y0), grow(e.b, d, y1), grow(e.a, d, y1)], e.nx, 0, e.nz));
}

export default {
  id: 'osm:way/899057262',
  arrange(_city, model) { hollow(model); },
  draw(k) {
    if (k.index !== 0) return;
    const m = k.m, B = k.model.base, top = B + 3.0, apex: P3 = [CX, top + 0.85, CZ];
    m.paint(WALL); band(k, 0, B - 0.6, top);
    m.paint(ROOF);
    for (const e of EDGES) m.faceTo([grow(e.a, 0.3, top + 0.05), grow(e.b, 0.3, top + 0.05), apex], e.nx, 1, e.nz);
    const e = EDGES[3], c = e.len / 2;
    m.paint(DOOR).wall(e, c - 0.45, c + 0.45, B + 0.1, B + 2.2, 0, 0, k.lod === 2 ? 0.1 : 0.07);
    if (k.lod === 2) return;
    m.paint(BASE); band(k, 0.05, B - 0.6, B + 0.3);
    m.cap([RING.map((p) => grow(p, 0.05, 0)).map((p): XZ => [p[0], p[2]])], B + 0.3);
    m.paint(TRIM); band(k, 0.3, top - 0.12, top + 0.05);
    m.cap([RING.map((p) => grow(p, 0.3, 0)).map((p): XZ => [p[0], p[2]])], top - 0.12, true);
    if (k.lod > 0) return;
    for (const e2 of EDGES) {
      m.paint(TRIM).relief(e2, -0.02, 0.05, B + 0.3, top - 0.12, 0.03);
      m.beam(grow(e2.a, 0.3, top + 0.07), apex, 0.05);
    }
    m.relief(e, c - 0.53, c - 0.45, B + 0.1, B + 2.28, 0.11);
    m.relief(e, c + 0.45, c + 0.53, B + 0.1, B + 2.28, 0.11);
    m.relief(e, c - 0.45, c + 0.45, B + 2.2, B + 2.28, 0.11);
    m.paint(flat(0xb0b3b5)).relief(e, c + 0.3, c + 0.36, B + 1.05, B + 1.2, 0.14);
    m.paint(LAMP).relief(e, c - 0.1, c + 0.1, B + 2.42, B + 2.62, 0.12);
    m.paint(BASE).ebox(e, c - 0.6, c + 0.6, B - 0.5, B + 0.1, 0, 0.7, 1);
  },
  collide(k) { if (k.index === 0) band(k, 0, k.model.base - 0.6, k.model.base + 3); },
} satisfies Site;
