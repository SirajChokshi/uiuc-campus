
import type { SiteKit } from '../realism/mf-site-kit.ts';
import { SURF, shade, type MeshBuf, type P3, type Surf } from './_api.ts';

const metal = (c: number): Surf => ({ s: SURF.metal, c });
const flat = (c: number): Surf => ({ s: SURF.plain, c });
const tone = (s: Surf, k: number): Surf => ({ s: s.s, c: shade(s.c, k) });

const DUCT = metal(0x9da2a5), CASE = metal(0xb4b5ae), CURB = flat(0x3a3b3d), DARK = flat(0x1d1e1f);
const COIL: Surf = { s: SURF.louver, c: 0x45474a }, PIPE = flat(0xc4c3bd);

class Roof {
  readonly m: MeshBuf; readonly y: number; readonly near: boolean;
  constructor(m: MeshBuf, y: number, near: boolean) { this.m = m; this.y = y; this.near = near; }
  face(c: Surf, pts: P3[], d: P3) { this.m.paint(c).faceTo(pts.map(([x, y, z]): P3 => [x, y + this.y, z]), d[0], d[1], d[2]); }
  box(c: Surf, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, under = false, top = c) {
    this.face(top, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0]);
    this.face(c, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
    this.face(c, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1]);
    this.face(c, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]);
    this.face(c, [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0]);
    if (under) this.face(tone(c, 0.7), [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
  }
  lathe(c: Surf, x: number, z: number, prof: [number, number][], n = 12, lid = true) {
    this.m.paint(c);
    for (let i = 0; i < prof.length - 1; i++) {
      const [r0, y0] = prof[i], [r1, y1] = prof[i + 1];
      this.m.cyl(x, y0 + this.y, z, r0, r1, y1 - y0, this.near ? n : 6, lid && i === prof.length - 2);
    }
  }
  disc(c: Surf, x: number, y: number, z: number, r: number) {
    const n = this.near ? 12 : 6, pts: P3[] = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push([x + Math.cos(a) * r, y, z + Math.sin(a) * r]); }
    this.face(c, pts, [0, 1, 0]);
  }
  hood(c: Surf, x0: number, x1: number, y0: number, y1: number, top: number, z0: number, z1: number) {
    this.face(c, [[x0, top, z0], [x1, top, z0], [x1, top, z1], [x0, top, z1]], [0, 1, 0]);
    this.face(c, [[x0, y1, z0], [x1, y1, z0], [x1, top, z0], [x0, top, z0]], [0, 0, -1]);
    this.face(tone(c, 0.8), [[x0, y1, z0], [x1, y1, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, -0.5]);
    for (const [x, d] of [[x0, -1], [x1, 1]]) this.face(c, [[x, y0, z1], [x, top, z1], [x, top, z0], [x, y1, z0]], [d, 0, 0]);
  }
}

function upblast(g: Roof, x: number, z: number, y: number, r: number, h: number) {
  const neck = y + h * 0.3;
  g.box(tone(DUCT, 0.85), x - r * 0.8, x + r * 0.8, y - 0.05, neck, z - r * 0.8, z + r * 0.8);
  g.lathe(DUCT, x, z, g.near ? [[r * 0.65, neck], [r, y + h * 0.5], [r * 1.05, y + h * 0.85], [r * 0.7, y + h * 0.85], [r * 0.6, y + h]] : [[r * 0.8, neck], [r, y + h]]);
}

export function helper(k: SiteKit): void {
  if (k.lod > 1 || k.raw.col) return;
  const g = new Roof(k.raw.m, k.raw.model.base + (k.roofAt(-179, -290) || 10.4), k.lod === 0 && k.fine);
  const deck: Surf = { s: SURF.membrane, c: k.masses[0]?.roofFinish.c ?? 0x3a3b3e };

  const W1 = -182.0, W2 = -175.4, t = 0.2;
  for (const x of [W1, W2]) {
    g.box(deck, x - t, x + t, -0.05, 0.6, -300.8, -283.5, false, tone(deck, 1.25));
    g.box(deck, x - t, x + t, -0.05, 0.35, -283.5, -280.1, false, tone(deck, 1.25));
  }

  const a = W1 + t + 0.05, b = a + 1.1;
  g.box(DUCT, a, b, -0.05, 1.0, -292.0, -289.7);
  g.hood(DUCT, a + 0.2, b - 0.2, 0.1, 0.8, 0.95, -293.5, -292.0);
  upblast(g, (a + b) / 2, -288.9, 0, 0.55, 1.75);
  g.lathe(DUCT, a + 0.3, -281.0, [[0.16, -0.05], [0.16, 1.1], [0.3, 1.2], [0.3, 1.35], [0.05, 1.45]], 8);
  g.box(CURB, -177.0, -175.8, -0.05, 0.25, -292.0, -290.7);
  g.box(metal(0x7a5f5c), -177.05, -175.75, 0.25, 0.32, -292.05, -290.65);

  const x0 = -174.5, x1 = -171.9, z0 = -288.3, z1 = -286.7;
  g.box(CURB, x0 + 0.1, x1 - 0.1, -0.05, 0.2, z0 + 0.1, z1 - 0.1);
  g.box(CASE, x0, x1, 0.2, 1.25, z0, z1);
  g.face(COIL, [[x1 + 0.01, 0.3, z0 + 0.15], [x1 + 0.01, 0.3, z1 - 0.15], [x1 + 0.01, 1.12, z1 - 0.15], [x1 + 0.01, 1.12, z0 + 0.15]], [1, 0, 0]);
  g.disc(DARK, x1 - 0.7, 1.26, (z0 + z1) / 2, 0.45);
  g.box(DUCT, -170.6, -169.7, -0.05, 0.8, -288.5, -285.3);

  const d0 = -188.2, d1 = -187.3, lo = 0.5, hi = 1.2;
  g.box(DUCT, d0, d1, lo, hi, -285.0, -279.3, true);
  for (const z of [-284.6, -281.5]) g.box(tone(DUCT, 0.7), d0 + 0.3, d1 - 0.3, -0.05, lo, z, z + 0.15);
  upblast(g, (d0 + d1) / 2, -281.3, hi, 0.42, 0.75);
  g.box(tone(DUCT, 0.75), d0 + 0.1, d1 - 0.1, -2.0, lo, -279.95, -279.4, true);

  if (!g.near) return;
  for (const [x, z] of [[-181.2, -285.2], [-180.2, -285.6], [-179.4, -284.8], [-180.6, -286.4], [-179.8, -289.0], [-174.6, -282.0], [-174.2, -281.2], [-172.6, -283.6], [-174.8, -284.2]]) {
    g.lathe(PIPE, x, z, [[0.06, 0], [0.06, 0.45]], 6);
  }
}
