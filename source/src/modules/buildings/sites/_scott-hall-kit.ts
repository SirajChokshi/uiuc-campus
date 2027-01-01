import { ALL, B as BOT, L, Pen, R, T as TOP, aoLen } from '../realism/facades-mesh.ts';
import { SURF, at, edgeAB, type Edge, type MassSite, type MeshBuf, type P3, type Surf, type Win, type XZ } from './_api.ts';

export { ALL, BOT, L, R, TOP };

export const CX = -807.3, CZ = 604.2, BAY = 3.66;
export const SOFFIT = 2.8, PITCH = 2.85, SILL = 4.25, WIN = 1.6, DECK = 11.6, CROWN = 12.0;
export const RECESS = 0.7;

const paint = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export const MAT = {
  brick: paint(0xc2683f, SURF.brick),
  spandrel: paint(0xd3d6d5),
  ribs: paint(0xd3d6d5, SURF.metal_corrugated),
  frame: paint(0xe2e3df),
  ac: paint(0xd6d2c6),
  grille: paint(0x6f6d68, SURF.louver),
  column: paint(0xc4bba6),
  soffit: paint(0xd8d5cc),
  base: paint(0xc9c4b8, SURF.concrete),
  paving: paint(0xaaa69d, SURF.concrete),
  dark: paint(0x2c2e30),
  door: paint(0xb9bcbc),
  steel: paint(0x8e9295, SURF.metal),
  lamp: paint(0xffd9a8, SURF.lamp),
  deck: paint(0x4a4a4c, SURF.membrane),
};
export const tone = paint;

export const W = (x: number, z: number): XZ => [CX + x, CZ + z];
export const edge = (ax: number, az: number, bx: number, bz: number): Edge => edgeAB(W(ax * BAY, az * BAY), W(bx * BAY, bz * BAY));

export const hash = (a: number, b = 0, c = 0) => {
  let h = Math.imul(Math.round(a * 64) | 0, 374761393) ^ Math.imul(Math.round(b * 64) | 0, 668265263) ^ Math.imul(Math.round(c * 64) | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

export class Draw {
  k: MassSite; m: MeshBuf; p = new Pen(); y0: number;
  q: number;
  constructor(k: MassSite) {
    this.k = k; this.m = k.m; this.y0 = k.model.base;
    this.q = k.lod >= 2 ? 0 : k.lod === 1 ? 1 : k.close ? 3 : 2;
  }
  on(e: Edge) { this.p.on(this.m, e); return this; }
  use(s: Surf, ground = false) { this.p.paint(s); if (ground) this.m.bay = this.y0; return this; }
  get e() { return this.p.e; }
  at(s: number, y: number, o = 0): P3 { return at(this.p.e, s, this.y0 + y, o); }
  ground(s: number, o = 0.5) { const [x, , z] = this.at(s, 0, o); return this.k.groundY(x, z) - this.y0; }
  s(x: number, z: number) { const e = this.p.e; return (CX + x * BAY - e.a[0]) * e.tx + (CZ + z * BAY - e.a[1]) * e.tz; }

  face(s0: number, s1: number, y0: number, y1: number, o = 0, a0 = 1, a1 = a0) { this.p.front(s0, s1, this.y0 + y0, this.y0 + y1, o, a0, a1); }
  box(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, sides = ALL, ao = 1) {
    if (this.q === 0) { this.face(s0, s1, y0, y1, o1); return; }
    this.p.block(s0, s1, this.y0 + y0, this.y0 + y1, o0, o1, this.q === 3 ? 0.01 : 0, ao, sides);
  }
  post(s: number, w: number, y0: number, y1: number, o: number, g: number, ao = 1) {
    if (this.q === 3) this.p.post(s, w, this.y0 + y0, this.y0 + y1, o, g, ao);
    else this.face(s - w / 2, s + w / 2, y0, y1, o, ao);
  }
  rail(y: number, h: number, s0: number, s1: number, o: number, g: number, ao = 1) {
    if (this.q === 3) this.p.rail(this.y0 + y, h, s0, s1, o, g, ao);
    else this.face(s0, s1, y - h / 2, y + h / 2, o, ao);
  }
  reveal(s0: number, s1: number, y0: number, y1: number, o: number, g: number, sides = ALL, ao = 1) {
    this.p.ring(s0, s1, this.y0 + y0, this.y0 + y1, o, 0, g, true, ao * 0.95, ao * 0.6, sides, 0.75);
  }
  frame(s0: number, s1: number, y0: number, y1: number, w: number, o: number, g: number, sides = ALL, wb = w, ao = 1) {
    this.p.frame(s0, s1, this.y0 + y0, this.y0 + y1, w, o, g, ao, sides, wb, this.q === 3);
  }
  run(s0: number, s1: number, sec: [number, number][], caps = false, ao = 1) { this.p.run(s0, s1, sec.map(([o, y]) => [o, this.y0 + y]), caps, ao); }
  quad(pts: number[], ds: number, dy: number, dout: number, a = 1, b = a) {
    this.p.quad(pts.map((v, i) => (i % 3 === 1 ? v + this.y0 : v)), ds, dy, dout, a, b);
  }

  glass(id: number, bay: number, s0: number, s1: number, y0: number, y1: number, o: number, origin: number, floor: number, ao = 1) {
    const p = this.p;
    this.m.paint(MAT.frame, id, bay);
    p.grid = true; p.du = -origin; p.dv = -(this.y0 + floor);
    p.front(s0, s1, this.y0 + y0, this.y0 + y1, o, ao);
    p.grid = false; this.m.style = 0; this.m.bay = 0;
  }
  id(key: string, w: Win) { return this.k.kit.id(`scott-hall|${key}`, w); }

  slab(x0: number, z0: number, x1: number, z1: number, y: number, up = true, ao = 1) {
    const k = aoLen(ao) * (up ? 1 : -1), Y = this.y0 + y, m = this.m;
    const v = (x: number, z: number) => m.v(CX + x, Y, CZ + z, 0, k, 0, CX + x, -(CZ + z));
    const a = v(x0, z0), b = v(x0, z1), c = v(x1, z1), d = v(x1, z0);
    if (up) m.q(a, b, c, d); else m.q(a, d, c, b);
  }
  block(x: number, z: number, y0: number, y1: number, sx: number, sz: number, open = 1) { this.m.box(CX + x, this.y0 + y0, CZ + z, sx, y1 - y0, sz, 1, 0, open); }
}
