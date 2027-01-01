import { MODE, SURF, at, mixc, type Door, type Edge, type MassSite, type MeshBuf, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const paint = (c: number): Surf => ({ s: SURF.plain, c });
const JOINT = paint(0xa89d88), JOINT_MID = paint(0xada28d), JOINT_FAR = paint(0xb5ab96), LIP = paint(0xe0d7c3), SEAM = paint(0xb9ae99);
const PIER = paint(0xd6cbb5), CAP = paint(0xf0efea), FRAME = paint(0xf4f5f3);
const BLUE = paint(0x005ce0), SKY = paint(0x006cf0), NAVY = paint(0x161b2e), WHITE = paint(0xffffff);
const ORANGE = paint(0xff7fb0), STEEL = paint(0x8d9296), GLOW = { s: SURF.lamp, c: 0xffe2b0 };
const PLINTH: Surf = { s: SURF.concrete, c: 0xa39d92 };

 
const COARSE: Record<string, [number, number[], number[], number[]]> = {
  'A': [113, [112,0,75,100,38,100,1,0,74,14,78,0,56,72,67,36,45,36], [3,8,6,7,8,3,7,3,4,4,5,0,4,0,1,1,2,3,1,3,6,1,6,7,1,7,4], []],
  'C': [113, [88,95,40,100,11,76,9,32,32,3,75,0,98,14,107,41,77,41,70,25,48,24,42,69,62,78,76,59,107,59], [13,14,0,0,1,2,2,3,4,4,5,6,4,6,7,7,8,9,12,13,0,12,0,2,4,7,9,4,9,10,4,10,11,11,12,2,11,2,4], []],
  'E': [105, [11,0,98,0,98,24,43,24,43,39,89,39,89,62,43,62,43,76,97,76,97,100,11,100], [0,1,2,0,2,3,0,3,4,4,5,6,4,6,7,8,9,10,8,10,11,8,11,0,0,4,7,0,7,8], []],
  'H': [121, [110,0,110,100,78,100,78,64,43,64,43,100,11,100,11,0,43,0,43,38,78,38,78,0], [10,11,0,10,0,1,1,2,3,4,5,6,4,6,7,7,8,9,10,1,3,10,3,4,4,7,9,4,9,10], []],
  'I': [57, [44,0,44,100,12,100,12,0], [2,3,0,2,0,1], []],
  'L': [97, [11,0,94,0,94,26,43,26,43,100,11,100], [4,5,0,0,1,2,0,2,3,0,3,4], []],
  'M': [137, [128,0,128,100,85,100,69,42,54,100,9,100,9,0,38,0,36,68,55,0,80,0,99,68,97,0], [11,12,0,11,0,1,11,1,2,11,2,3,3,4,5,5,6,7,5,7,8,8,9,10,10,11,3,3,5,8,3,8,10], []],
  'N': [121, [110,0,110,100,81,100,81,51,39,100,11,100,11,0,40,0,40,49,82,0], [8,9,0,0,1,2,0,2,3,0,3,4,0,4,5,5,6,7,5,7,8,5,8,0], []],
  'O': [121, [100,89,60,102,21,89,7,50,21,11,60,-2,100,11,115,50,47,74,71,76,81,59,78,31,50,24,39,55], [3,13,8,12,13,3,12,3,4,12,4,5,12,5,6,6,7,0,0,1,2,2,3,8,2,8,9,11,12,6,11,6,0,0,2,9,0,9,10,0,10,11], []],
  'P': [105, [77,98,11,100,11,0,43,0,43,32,83,37,99,67,43,76,65,73,63,57,43,56], [2,10,7,9,10,2,2,3,4,4,5,6,6,0,1,1,2,7,1,7,8,9,2,4,9,4,6,6,1,8,6,8,9], []],
  'R': [113, [105,66,93,94,11,100,11,0,43,0,43,36,55,36,73,0,109,0,86,42,69,60,43,59,43,77,64,77], [3,11,12,3,4,5,6,7,8,6,8,9,6,9,0,6,0,1,2,3,12,2,12,13,11,3,5,11,5,6,1,2,13,1,13,10,10,11,6,10,6,1], []],
  'S': [105, [73,99,21,94,8,76,12,55,67,26,47,22,37,34,6,34,11,14,47,-1,88,7,99,26,96,47,41,74,97,71], [13,14,0,13,0,1,13,1,2,13,2,3,13,3,4,5,6,7,5,7,8,5,8,9,5,9,10,5,10,11,11,12,13,11,13,4,11,4,5], []],
  'Y': [113, [73,39,112,100,77,100,57,67,38,100,1,100,41,39,41,0,73,0], [7,8,0,7,0,1,7,1,2,7,2,3,3,4,5,3,5,6,3,6,7], []],
  'f': [81, [30,0,30,38,70,38,70,55,30,55,30,83,75,83,75,100,9,100,9,0], [8,9,0,8,0,1,1,2,3,1,3,4,5,6,7,5,7,8,8,1,4,8,4,5], []],
  'g': [103, [89,15,97,53,55,53,55,38,77,38,65,19,34,26,27,56,41,80,96,68,80,93,53,101,18,86,6,50,18,14,53,-1], [14,15,0,1,2,3,1,3,4,1,4,5,8,9,10,8,10,11,8,11,12,8,12,13,0,1,5,7,8,13,7,13,14,14,0,5,14,5,6,14,6,7], []],
  'h': [103, [30,0,30,43,73,43,73,0,94,0,94,100,73,100,73,60,30,60,30,100,9,100,9,0], [10,11,0,10,0,1,2,3,4,2,4,5,5,6,7,8,9,10,8,10,1,8,1,2,2,5,7,2,7,8], []],
  'i': [39, [9,100,9,0,30,0,30,100], [2,3,0,2,0,1], []],
  'l': [78, [73,0,73,17,30,17,30,100,9,100,9,0], [5,0,1,5,1,2,5,2,3,5,3,4], []],
  'n': [105, [30,0,29,75,73,0,96,0,96,100,75,100,76,25,32,100,9,100,9,0], [8,9,0,8,0,1,1,2,3,3,4,5,3,5,6,6,7,8,6,8,1,6,1,3], []],
  't': [92, [36,83,36,0,56,0,56,83,87,83,87,100,5,100,5,83], [6,7,0,0,1,2,0,2,3,3,4,5,3,5,6,3,6,0], []],
};
let coarse = false;
const GLYPHS: Record<string, [number, number[], number[], number[]]> = {
  'A': [113, [112,0,75,100,38,100,1,0,34,0,39,14,74,14,78,0,56,72,67,36,45,36], [3,10,8,9,10,3,3,4,5,6,7,0,6,0,1,1,2,3,1,3,8,1,8,9,9,3,5,9,5,6,9,6,1], [8,11]],
  'C': [113, [102,80,88,95,67,101,40,100,20,89,11,76,7,60,9,32,15,17,32,3,49,-1,75,0,89,5,98,14,105,26,107,41,77,41,70,25,58,22,48,24,42,31,40,41,42,69,48,76,62,78,71,73,76,59,107,59], [26,27,0,26,0,1,26,1,2,2,3,4,2,4,5,2,5,6,2,6,7,7,8,9,7,9,10,7,10,11,7,11,12,12,13,14,12,14,15,12,15,16,12,16,17,12,17,18,12,18,19,25,26,2,7,12,19,7,19,20,7,20,21,7,21,22,7,22,23,24,25,2,2,7,23,2,23,24], [28]],
  'E': [105, [11,0,98,0,98,24,43,24,43,39,89,39,89,62,43,62,43,76,97,76,97,100,11,100], [0,1,2,0,2,3,0,3,4,4,5,6,4,6,7,8,9,10,8,10,11,8,11,0,0,4,7,0,7,8], [12]],
  'H': [121, [110,0,110,100,78,100,78,64,43,64,43,100,11,100,11,0,43,0,43,38,78,38,78,0], [10,11,0,10,0,1,1,2,3,4,5,6,4,6,7,7,8,9,10,1,3,10,3,4,4,7,9,4,9,10], [12]],
  'I': [57, [44,0,44,100,12,100,12,0], [2,3,0,2,0,1], [4]],
  'L': [97, [11,0,94,0,94,26,43,26,43,100,11,100], [4,5,0,0,1,2,0,2,3,0,3,4], [6]],
  'M': [137, [128,0,128,100,85,100,69,42,54,100,9,100,9,0,38,0,36,68,55,0,80,0,99,68,97,0], [11,12,0,11,0,1,11,1,2,11,2,3,3,4,5,5,6,7,5,7,8,8,9,10,10,11,3,3,5,8,3,8,10], [13]],
  'N': [121, [110,0,110,100,81,100,81,51,39,100,11,100,11,0,40,0,40,49,82,0], [8,9,0,0,1,2,0,2,3,0,3,4,0,4,5,5,6,7,5,7,8,5,8,0], [10]],
  'O': [121, [109,76,100,89,79,100,60,102,42,100,21,89,12,76,7,50,9,32,21,11,42,0,60,-2,87,3,100,11,112,32,115,50,41,66,47,74,57,78,71,76,78,69,81,59,78,31,68,23,50,24,41,34,39,55], [7,26,16,7,16,17,25,26,7,25,7,8,25,8,9,25,9,10,25,10,11,11,12,13,11,13,14,11,14,15,11,15,0,0,1,2,0,2,3,0,3,4,0,4,5,5,6,7,5,7,17,5,17,18,5,18,19,24,25,11,0,5,19,0,19,20,0,20,21,0,21,22,23,24,11,11,0,22,11,22,23], [16,27]],
  'P': [105, [93,87,77,98,11,100,11,0,43,0,43,32,70,32,83,37,95,48,99,67,43,76,58,76,65,73,66,64,63,57,43,56], [3,15,10,14,15,3,3,4,5,5,6,7,5,7,8,5,8,9,5,9,0,0,1,2,2,3,10,2,10,11,2,11,12,14,3,5,14,5,0,0,2,12,0,12,13,0,13,14], [10,16]],
  'R': [113, [99,50,105,66,103,82,93,94,76,100,11,100,11,0,43,0,43,36,55,36,73,0,109,0,86,42,73,71,69,60,43,59,43,77,64,77], [6,15,16,6,7,8,9,10,11,9,11,12,9,12,0,9,0,1,9,1,2,9,2,3,3,4,5,5,6,16,5,16,17,15,6,8,15,8,9,3,5,17,3,17,13,3,13,14,14,15,9,14,9,3], [13,18]],
  'S': [105, [92,87,73,99,45,101,21,94,12,86,8,76,12,55,25,44,64,33,67,26,61,22,47,22,39,25,37,34,6,34,11,14,25,3,47,-1,70,0,88,7,95,15,99,26,96,47,83,57,45,68,41,74,46,79,56,80,64,77,67,69,97,71], [29,30,0,29,0,1,1,2,3,1,3,4,1,4,5,1,5,6,6,7,8,12,13,14,12,14,15,12,15,16,12,16,17,12,17,18,18,19,20,18,20,21,18,21,22,18,22,23,28,29,1,11,12,18,27,28,1,10,11,18,26,27,1,26,1,6,9,10,18,9,18,23,25,26,6,25,6,8,8,9,23,8,23,24,8,24,25], [31]],
  'Y': [113, [73,39,112,100,77,100,57,67,38,100,1,100,41,39,41,0,73,0], [7,8,0,7,0,1,7,1,2,7,2,3,3,4,5,3,5,6,3,6,7], [9]],
  'f': [81, [30,0,30,38,70,38,70,55,30,55,30,83,75,83,75,100,9,100,9,0], [8,9,0,8,0,1,1,2,3,1,3,4,5,6,7,5,7,8,8,1,4,8,4,5], [10]],
  'g': [103, [72,2,89,15,96,31,97,53,55,53,55,38,77,38,74,28,65,19,49,17,34,26,28,39,27,56,32,71,41,80,59,82,75,68,96,68,90,82,80,93,53,101,33,97,18,86,9,68,6,50,8,32,18,14,33,3,53,-1], [27,28,0,27,0,1,27,1,2,2,3,4,4,5,6,15,16,17,15,17,18,15,18,19,15,19,20,15,20,21,15,21,22,22,23,24,22,24,25,22,25,26,22,26,27,2,4,6,2,6,7,2,7,8,14,15,22,27,2,8,27,8,9,27,9,10,27,10,11,13,14,22,22,27,11,22,11,12,22,12,13], [29]],
  'h': [103, [30,0,30,43,73,43,73,0,94,0,94,100,73,100,73,60,30,60,30,100,9,100,9,0], [10,11,0,10,0,1,2,3,4,2,4,5,5,6,7,8,9,10,8,10,1,8,1,2,2,5,7,2,7,8], [12]],
  'i': [39, [9,100,9,0,30,0,30,100], [2,3,0,2,0,1], [4]],
  'l': [78, [73,0,73,17,30,17,30,100,9,100,9,0], [5,0,1,5,1,2,5,2,3,5,3,4], [6]],
  'n': [105, [30,0,29,75,73,0,96,0,96,100,75,100,76,25,32,100,9,100,9,0], [8,9,0,8,0,1,1,2,3,3,4,5,3,5,6,6,7,8,6,8,1,6,1,3], [10]],
  't': [92, [36,83,36,0,56,0,56,83,87,83,87,100,5,100,5,83], [6,7,0,0,1,2,0,2,3,3,4,5,3,5,6,3,6,0], [8]],
};

function measure(text: string, track = 0.04) {
  let w = -track;
  for (const ch of text) w += (GLYPHS[ch] ? GLYPHS[ch][0] / 100 : 0.36) + track;
  return w;
}

function letters(m: MeshBuf, e: Edge, text: string, s: number, y: number, cap: number, o: number, track = 0.04, squeeze = 1, slant = 0) {
  const kx = cap * squeeze;
  let x = s - (measure(text, track) * kx + slant * cap) / 2;
  for (const ch of text) {
    const g = (coarse && COARSE[ch]) || GLYPHS[ch];
    if (g) {
      const [, P, T] = g, n = P.length / 2, i0 = m.nv;
      for (let i = 0; i < n; i++) {
        const h = (P[2 * i + 1] / 100) * cap, u = x + (P[2 * i] / 100) * kx + slant * h, v = y + h;
        m.v(e.a[0] + e.tx * u + e.nx * o, v, e.a[1] + e.tz * u + e.nz * o, e.nx, 0, e.nz, u, v);
      }
      for (let i = 0; i < T.length; i += 3) m.tri(i0 + T[i], i0 + T[i + 1], i0 + T[i + 2]);
    }
    x += ((g ? g[0] / 100 : 0.36) + track) * kx;
  }
}

const PENNANTS = [0xb5121b, 0xe84a27, 0x4e2a84, 0x00274c, 0xcc0000, 0x041e42, 0xbb0000, 0xf47321, 0x7a0019, 0xc5050c, 0x002d72, 0xe84a27];
const WORDS = 'CHAMPIONS PLAY HERE';
const BAYS = 8, WIDE = 8.5, BAY = WIDE / BAYS, TOP = 3.45, RAIL = 2.62;

type Rect = [s0: number, s1: number, y0: number, y1: number];
type Span = [number, number];


class Face {
  readonly e: Edge;
  readonly holes: Rect[] = [];
  readonly k: MassSite;
  readonly w: Wall;
  constructor(k: MassSite, w: Wall) {
    this.k = k; this.w = w; this.e = w.e;
    for (const p of w.fit?.panels ?? []) this.holes.push([p.s0, p.s1, p.y0 - k.model.base, p.y1 - k.model.base]);
    for (const o of k.doors) if (o.wall === w) this.holes.push([o.s - o.w / 2 - 0.15, o.s + o.w / 2 + 0.15, -1, o.ground + o.rise + o.h + 0.25 - k.model.base]);
  }
  z(z: number) { return (z - this.e.a[1]) / this.e.tz; }
  quad(s: Surf, a: number, b: number, y0: number, y1: number, o: number) {
    const B = this.k.model.base;
    this.k.m.paint(s).wall(this.e, a, b, B + y0, B + y1, a, y0, o);
  }
  box(s: Surf, a: number, b: number, y0: number, y1: number, d: number) {
    const B = this.k.model.base;
    if (this.k.lod === 0) this.k.m.paint(s).relief(this.e, a, b, B + y0, B + y1, d);
    else this.quad(s, a, b, y0, y1, Math.max(d, 0.08));
  }
  poly(s: Surf, pts: Span[], o: number) {
    const B = this.k.model.base, e = this.e;
    this.k.m.paint(s).faceTo(pts.map(([u, v]) => at(e, u, B + v, o)), e.nx, 0, e.nz);
  }
  disc(s: Surf, c: number, y: number, r: number, o: number) {
    const n = this.k.lod ? 12 : 24;
    this.poly(s, Array.from({ length: n }, (_, i): Span => [c + r * Math.cos((i / n) * 2 * Math.PI), y + r * Math.sin((i / n) * 2 * Math.PI)]), o);
  }
  get o() { return this.k.lod === 0 ? 0.02 : this.k.lod === 1 ? 0.05 : 0.12; }
  get gap() { return this.k.lod === 0 ? 0.012 : this.k.lod === 1 ? 0.03 : 0.06; }
  clear(a: number, b: number, y0: number, y1: number, each: (a: number, b: number, y0: number, y1: number) => void) {
    const B = this.k.model.base, flat = b - a > y1 - y0;
    for (const r of this.w.runs) {
      const s0 = Math.max(a, r.s0), s1 = Math.min(b, r.s1), lo = Math.max(y0, r.hide - B);
      if (s1 - s0 < 0.01 || y1 - lo < 0.01) continue;
      let spans: Span[] = [flat ? [s0, s1] : [lo, y1]];
      for (const h of this.holes) {
        if (h[0] >= s1 || h[1] <= s0 || h[2] >= y1 || h[3] <= lo) continue;
        const [c, d] = flat ? [h[0], h[1]] : [h[2], h[3]];
        spans = spans.flatMap(([p, q]): Span[] => (d <= p || c >= q ? [[p, q]] : ([[p, c], [d, q]] as Span[]).filter(([u, v]) => v - u > 0.05)));
      }
      for (const [p, q] of spans) if (flat) each(p, q, lo, y1); else each(s0, s1, p, q);
    }
  }
  h(a: number, b: number, y: number, wt = 1) {
    const lod = this.k.lod, t = [0.03, 0.055, 0.1][lod] * wt;
    const c = [JOINT, JOINT_MID, JOINT_FAR][lod];
    this.clear(a, b, y - t, y + t, (p, q, l, u) => {
      this.quad(c, p, q, l, u, this.o);
      if (!lod) this.quad(LIP, p, q, l - 0.035 * wt, l, this.o);
    });
  }
  v(s: number, y0: number, y1: number, wt = 1, c?: Surf) {
    const lod = this.k.lod, t = [0.028, 0.05, 0.1][lod] * wt;
    this.clear(s - t, s + t, y0, y1, (p, q, l, u) => this.quad(c ?? [JOINT, JOINT_MID, JOINT_FAR][lod], p, q, l, u, this.o + this.gap * 0.4));
  }
  grid(rows: number[], pitch: number) {
    if (this.k.lod > 1) return;
    const L = this.e.len, top = this.k.mass.y1 - this.k.model.base, n = Math.max(1, Math.round(L / pitch));
    for (const y of rows) this.h(0, L, y, 0.7);
    for (let i = 1; i < n; i++) this.v((i * L) / n, 0, top, 0.75);
  }
  text(c: Surf, text: string, s: number, y: number, cap: number, o: number, track = 0.04, squeeze = 1, slant = 0) {
    if (this.k.lod > 1) return;
    coarse = this.k.lod > 0;
    letters(this.k.m.paint(c), this.e, text, s, this.k.model.base + y - cap / 2, cap, o, track, squeeze, slant);
  }
  doors(d: Door) {
    if (this.k.lod > 1) return;
    const m = this.k.m, e = this.e, a = d.s - d.w / 2, b = d.s + d.w / 2, y = d.ground + d.rise, seat = d.seat ?? 0;
    const n = 4, lw = d.w / n;
    const bar = (p: number, q: number, y0: number, y1: number, o = 0.125) => {
      if (this.k.lod) m.wall(e, p, q, y + y0, y + y1, 0, 0, seat + o + 0.04);
      else m.ebox(e, p, q, y + y0, y + y1, seat + 0.1, seat + o, 0);
    };
    m.paint(FRAME);
    bar(a - 0.1, a, 0, d.h + 0.1, 0.19); bar(b, b + 0.1, 0, d.h + 0.1, 0.19); bar(a, b, d.h, d.h + 0.1, 0.19);
    for (let i = 0; i < n; i++) {
      const p = a + i * lw, q = p + lw;
      bar(p, p + 0.12, 0, d.h); bar(q - 0.12, q, 0, d.h);
      bar(p + 0.12, q - 0.12, 0, 0.3); bar(p + 0.12, q - 0.12, d.h - 0.13, d.h); bar(p + 0.12, q - 0.12, 0.95, 1.12);
      if (!this.k.lod) {
        const hx = i % 2 ? p + 0.06 : q - 0.06;
        m.paint(STEEL); bar(hx - 0.02, hx + 0.02, 0.85, 1.3, 0.18); m.paint(FRAME);
      }
    }
  }
  lamp(s: number, y: number) {
    if (this.k.lod > 1) return;
    this.box(CAP, s - 0.3, s + 0.3, y, y + 0.28, 0.2);
    if (!this.k.lod) {
      const Y = this.k.model.base + y - 0.005, e = this.e;
      this.k.m.paint(GLOW).faceTo([at(e, s - 0.25, Y, 0.03), at(e, s + 0.25, Y, 0.03), at(e, s + 0.25, Y, 0.18), at(e, s - 0.25, Y, 0.18)], 0, -1, 0);
    }
  }
}

function hall(k: MassSite, f: Face) {
  const B = k.model.base, e = f.e, w = f.w, ns = Math.abs(e.nx) > 0.7, foot = 0.65;
  if (k.lod < 2) D.course(k, w, { y: B + foot / 2 - 0.2, h: foot + 0.4, d: 0.07, color: PLINTH });
  else f.clear(0, e.len, -0.4, foot, (p, q, l, u) => f.quad(PLINTH, p, q, l, u, f.o));
  for (const d of D.doorsOn(k, w)) {
    D.stoop(k, d, { width: 1.9, landing: 1.2, rails: 'none', color: PLINTH });
  }
  const [t0, t1, n] = ns ? [1183, 1293, 12] : [0, e.len, 4];
  const S = (t: number) => (ns ? f.z(t) : t);
  const pitch = (t1 - t0) / n, top = k.top - B - 0.2, half = 0.7, course = 0.76;
  const piers: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = S(t0 + i * pitch + half), q = S(t0 + (i + 1) * pitch - half), a = Math.min(p, q), b = Math.max(p, q), c = (a + b) / 2;
    if (i) piers.push(S(t0 + i * pitch));
    if (b < 0 || a > e.len) continue;
    if (k.lod) continue;
    for (let j = 1; foot + j * course < top - 0.3; j++) {
      const y = foot + j * course;
      f.h(a, b, y);
    }
    if (k.lod < 2) { f.v(a, foot, top); f.v(b, foot, top); f.v(c, foot, top, 0.75, SEAM); }
  }
  if (k.lod) {
    const p = S(t0 + half), q = S(t1 - half), step = k.lod === 2 ? 2 : 1;
    for (let j = step; foot + j * course < top - 0.3; j += step) f.h(Math.max(0, Math.min(p, q)), Math.min(e.len, Math.max(p, q)), foot + j * course);
    if (k.lod === 1) for (let i = 0; i < n; i++) { const c = S(t0 + (i + 0.5) * pitch); if (c > 0 && c < e.len) f.v(c, foot, top, 0.75, SEAM); }
  }
  for (const s of piers) {
    const run = w.runs.find((r) => s > r.s0 && s < r.s1);
    if (!run) continue;
    const lo = Math.max(foot, run.hide - B);
    if (k.lod) f.clear(s - half, s + half, lo, top, (p, q, l, u) => f.quad(PIER, p, q, l, u, f.o + f.gap));
  }
}

function lobby(k: MassSite, f: Face, w: Wall) {
  const door = k.doors.find((o) => o.wall === w && o.main);
  if (door) {
    const d0 = door.s - door.w / 2, d1 = door.s + door.w / 2, e0 = 0, e1 = d1 + 0.62, g1 = e1 + WIDE;
    const over = Math.max(RAIL - 0.08, door.ground + door.rise + door.h + 0.1 - k.model.base), hi = TOP - 0.08;
    const o = f.o + 0.01, g = f.gap, t = o + 3 * g;
    f.holes.push([e0, g1 + 0.1, -1, TOP + 0.1]);
    f.quad(FRAME, e1, g1, -0.3, TOP, o);
    f.quad(FRAME, e0, e1, over - 0.14, TOP, o);
    f.quad(FRAME, e0, e1, -0.3, 0.12, o);
    for (const [a, b] of [[e0, e0 + 0.08], [d0 - 0.1, d1 + 0.1], [e1 - 0.06, e1]]) f.quad(FRAME, a, b, 0.12, over - 0.14, o);
    f.quad(BLUE, e1 + 0.04, g1 - 0.04, 0.08, RAIL, o + g);
    const B = k.model.base, glass = k.kit.id('atkins-transom', {
      ...w.style.win, mode: MODE.curtain, floorH: 8, w: 12, h: 7, sill: 0.5, recess: 0, cols: BAYS, rows: 1, trimBits: 0, frame: FRAME.c, frameW: 0,
      lit: 3, seed: 387, band: 0, glass: 0x3c8cc8, group: 1, lift: 0, uneven: 0, base: B - 5, slab: undefined, deep: undefined, splay: undefined,
    });
    k.m.paint(FRAME, glass, 12).wall(f.e, e1, g1, B + RAIL, B + TOP - 0.04, 0.73 * 12 - WIDE / 2, 0.5 + 0.82 * 7 - 0.4, o + g);
    f.quad(NAVY, e0 + 0.08, e1 - 0.06, over, hi, o + g);
    if (k.lod < 2) {
      const mark = e1 + BAY / 2;
      f.disc(SKY, mark, 1.6, 0.44, o + 2 * g);
      f.text(WHITE, 'NCAA', mark, 1.6, 0.17, t, 0.0, 0.95, 0.18);
      const track = 0.1, sq = 0.86, cap = Math.min(0.4, (WIDE - BAY - 0.5) / (measure(WORDS, track) * sq));
      f.text(WHITE, WORDS, e1 + (WIDE + BAY) / 2, 1.6, cap, t, track, sq);
      const word = 'fighting illini', cy = (over + hi) / 2, room = door.w / 2 - 0.16, lean = 0.18, wide = 0.72;
      const bc = Math.min((hi - over) * 0.62, room / (measure(word, 0.02) * wide + lean));
      for (const s of [door.s - door.w / 4, door.s + door.w / 4]) for (const dx of k.lod ? [0] : [0, 0.014]) f.text(ORANGE, word, s + dx, cy, bc, t, 0.02, wide, lean);
      for (const s of [(e0 + d0) / 2, (d1 + e1) / 2]) {
        const r = Math.min(0.17, (hi - over) * 0.36);
        f.poly(WHITE, [[s - r, cy + r], [s - r, cy - r * 0.2], [s, cy - r * 1.2], [s + r, cy - r * 0.2], [s + r, cy + r]], t);
        const q = r * 0.72;
        f.poly(NAVY, [[s - q, cy + q], [s - q, cy - q * 0.2], [s, cy - q * 1.2], [s + q, cy - q * 0.2], [s + q, cy + q]], t + g);
        f.quad(ORANGE, s - q * 0.3, s + q * 0.3, cy - q * 0.5, cy + q * 0.6, t + 2 * g);
      }
    }
    f.doors(door);
    if (k.lod < 2) {
      const m = t + 0.02, slim = k.lod ? 0.03 : 0.022;
      for (let i = 0; i <= BAYS; i++) { const s = e1 + i * BAY, hw = i === 0 || i === BAYS ? 0.045 : slim; f.box(FRAME, s - hw, s + hw, 0.05, TOP, m); }
      f.box(FRAME, e1, g1, RAIL - 0.03, RAIL + 0.03, m + 0.008);
      f.box(FRAME, e0, g1 + 0.045, TOP - 0.06, TOP + 0.02, m + 0.016);
      f.box(FRAME, e1, g1, 0, 0.1, m + 0.008);
      for (const s of [door.s, d0 - 0.05, d1 + 0.05]) f.box(FRAME, s - 0.035, s + 0.035, over - 0.02, hi + 0.02, m);
      f.box(FRAME, e0, e0 + 0.08, 0, TOP, m);
    }
    f.lamp(door.s, 3.7);
  }
  f.grid([1.3, 2.6, 4.1], 3.6);
}

function wing(k: MassSite, f: Face) {
  if (f.e.nx > 0.9) {
    const a = f.z(1260.6), n = 12, bay = 1.5, b = a + n * bay, o = f.o + 0.01;
    f.holes.push([a - 0.1, b + 0.1, 0.2, 3.4]);
    f.quad(FRAME, a, b, 0.3, 0.38, o); f.quad(FRAME, a, b, 2.62, 3.3, o);
    f.quad(NAVY, a + 0.06, b - 0.06, 2.7, 3.24, o + f.gap);
    if (k.lod < 2) for (let i = 0; i < n; i++) {
      const s = a + i * bay;
      f.quad(paint(mixc(PENNANTS[i], NAVY.c, 0.15)), s + 0.3, s + 1.2, 2.84, 3.1, o + 2 * f.gap);
      if (i) f.box(FRAME, s - 0.05, s + 0.05, 0.36, 3.26, o + 0.08);
    }
    if (k.lod < 2) {
      const B = k.model.base, win = D.opening(f.w, a, b, B + 0.38, B + 3.24);
      f.box(FRAME, a, b, 2.6, 2.71, o + 0.09);
      if (!D.surround(k, win, { color: FRAME, casing: { width: 0.1, d: 0.12 }, head: false, sill: { kind: 'stone', h: 0.14, d: 0.16, ext: 0.04 } })) {
        f.box(FRAME, a - 0.05, b + 0.05, 0.26, 0.4, o + 0.12); f.box(FRAME, a, b, 3.22, 3.32, o + 0.1);
      }
    }
    f.lamp(a - 2.5, 3.7); f.lamp(b - 2, 3.7);
  }
  f.grid([1.4, 2.85, 4.3], 3.8);
}

function west(k: MassSite, f: Face, w: Wall) {
  const B = k.model.base;
  for (const p of w.fit?.panels ?? []) {
    f.holes.push([p.s0 - 0.12, p.s1 + 0.12, p.y0 - B - 0.14, p.y1 - B + 0.12]);
    D.surround(k, D.opening(w, p.s0, p.s1, p.y0, p.y1), { color: FRAME, casing: { width: 0.1, d: 0.08 }, head: false, sill: { kind: 'stone', h: 0.12, d: 0.13, ext: 0.03 } });
  }
  f.grid([0.9, 2.6, 4.1, 5.6, 7.2, 8.7], 3);
}

export default {
  id: 'osm:relation/8728230',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'none', noSign: true }); },
  draw(k) {
    const part = k.mass.part;
    D.cornice(k, D.outerWalls(k, { min: 1.5 }), { kind: 'modern', h: 0.24, d: 0.1, color: CAP });
    for (const w of k.detail.walls) {
      if (w.ring || w.e.len < 1.5 || w.runs.every((r) => r.hide > k.mass.y1 - 0.3)) continue;
      const f = new Face(k, w);
      if (part === 0) hall(k, f);
      else if (part === 1) lobby(k, f, w);
      else if (part === 2) west(k, f, w);
      else if (part === 3) wing(k, f);
    }
  },
  collide(k) {
    if (k.mass.part === 0) for (const d of k.doors) D.stoop(k, d, { width: 1.9, landing: 1.2, rails: 'none' });
  },
} satisfies Site;
