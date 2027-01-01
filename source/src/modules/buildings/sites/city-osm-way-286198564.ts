
import { MODE, SURF, at, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';

const pl = (c: number): Surf => ({ s: SURF.plain, c });
const WHITE = pl(0xb9bcbb);
const TAN = pl(0xa89a82);
const SLATE = pl(0x6c7a84);
const TEAL = pl(0x1c8f9c);
const WOOD = pl(0x4a332c);
const FRAME = pl(0x24272a);
const GLASS: Surf = { s: SURF.glass, c: 0x34424c };
const CAP = pl(0xa9acab);
const DARK = pl(0x2b3034);
const LAMP: Surf = { s: SURF.lamp, c: 0xfff0d0 };
const VENT: Surf = { s: SURF.louver, c: 0x8e9292 };
const RED = pl(0xb02a24);
const YELLOW = pl(0xd8b020);
const PAVE: Surf = { s: SURF.concrete, c: 0xb9b6ae };
const UBOX = pl(0xc0442c);
const PAPER = pl(0xe6e6e2);
const BARS = [pl(0x2c5a4c), pl(0x1f6f78), pl(0xa8452c), pl(0x4d6b45)];

const X0 = -691.8;
const SPLIT = -661.8;
const WOOD_TOP = 12.1;

type Hole = [number, number, number, number, number];
const dim = (S: Surf, k: number): Surf => ({ s: S.s, c: shade(S.c, k) });
const rnd = (i: number) => { const v = Math.sin(i * 12.9898) * 43758.5453; return v - Math.floor(v); };

class Face {
  k: MassSite; e: Edge; B: number; top: number; doors: Door[]; win: Win; holes: Hole[] = [];
  constructor(k: MassSite, w: Wall) {
    this.k = k; this.e = w.e; this.B = k.model.base; this.top = k.top - this.B;
    this.doors = k.doors.filter((o) => o.wall === w);
    this.win = { ...k.detail.style.win, frame: FRAME.c };
    for (const o of this.doors) this.holes.push(this.doorHole(o));
  }
  get L() { return this.e.len; }
  get near() { return this.k.lod === 0; }
  east(m: number) { return (X0 + m - this.e.a[0]) / this.e.tx; }
  p(s: number, y: number, o = 0) { return at(this.e, s, this.B + y, o); }
  rect(S: Surf, s0: number, s1: number, y0: number, y1: number, o: number) {
    if (s1 - s0 > 0.005 && y1 - y0 > 0.005) this.k.m.paint(S).wall(this.e, s0, s1, this.B + y0, this.B + y1, s0, y0, o);
  }
  box(S: Surf, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) { this.k.m.paint(S).ebox(this.e, s0, s1, this.B + y0, this.B + y1, o0, o1, 0); }
  ground(s: number) { const [x, z] = pt2(this.e, s, 0.6); return this.k.groundY(x, z) - this.B; }
  sill(o: Door) { return o.ground + o.rise - this.B; }
  doorHole(o: Door, pad = 0.12): Hole { return [o.s - o.w / 2 - pad, o.s + o.w / 2 + pad, -2, this.sill(o) + o.h + pad, 0]; }
  w(c: number, width: number, y0: number, y1: number, n = 1) { this.holes.push([c - width / 2, c + width / 2, y0, y1, n]); }

  pane(a: number, b: number, y0: number, y1: number, n: number, o = 0.03) {
    const { k, e, B } = this;
    if (k.lod === 2) { this.rect(GLASS, a, b, y0, y1, 0.1); return; }
    if (k.lod || n === 1) { k.pane(e, a, b, B + y0, B + y1, k.lod ? 0.08 : o, this.win, n > 1 ? undefined : MODE.punched, FRAME); return; }
    const w = (b - a) / n;
    for (let i = 0; i < n; i++) k.pane(e, a + i * w, a + (i + 1) * w, B + y0, B + y1, o, this.win, MODE.punched, FRAME);
    for (let i = 1; i < n; i++) this.box(FRAME, a + i * w - 0.04, a + i * w + 0.04, y0, y1, o, o + 0.05);
  }

  fill(S: Surf, s0: number, s1: number, y0: number, y1: number, o: number) {
    const H = this.holes.filter((h) => h[0] < s1 && h[1] > s0 && h[2] < y1 && h[3] > y0);
    if (!H.length) { this.rect(S, s0, s1, y0, y1, o); return; }
    const xs = [...new Set([s0, s1, ...H.flatMap((h) => [h[0], h[1]])].filter((x) => x >= s0 && x <= s1))].sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i++) {
      const a = xs[i], b = xs[i + 1], c = (a + b) / 2;
      let y = y0;
      for (const h of H.filter((h) => h[0] < c && h[1] > c).sort((p, q) => p[2] - q[2])) { this.rect(S, a, b, y, h[2], o); y = Math.max(y, h[3]); }
      this.rect(S, a, b, y, y1, o);
    }
  }
  side(s: number, c: number, f: number, d: number, k: number) { this.k.m.faceTo([this.p(s, c, 0), this.p(s, c, d), this.p(s, f, d), this.p(s, f, 0)], this.e.tx * k, 0, this.e.tz * k); }
  flat(a: number, b: number, y: number, d: number, k: number) { this.k.m.faceTo([this.p(a, y, 0), this.p(b, y, 0), this.p(b, y, d), this.p(a, y, d)], 0, k, 0); }

  skin(S: Surf, s0: number, s1: number, y0: number, y1: number, d = 0.14, layer = 0) {
    const { m, lod } = this.k;
    const H = this.holes.filter((h) => h[4] && !this.done.has(h) && h[0] >= s0 - 0.01 && h[1] <= s1 + 0.01 && h[2] >= y0 - 0.01 && h[3] <= y1 + 0.01);
    for (const h of H) this.done.add(h);
    if (lod) {
      if (S !== WHITE) this.rect(S, s0, s1, y0, y1, 0.03 + layer * 0.02);
      for (const [a, b, c, f, n] of H) this.pane(a, b, c, f, n);
      return;
    }
    this.fill(S, s0, s1, y0, y1, d);
    m.paint(dim(S, 0.85));
    this.side(s0, y0, y1, d, -1); this.side(s1, y0, y1, d, 1);
    if (y0 > 0.5) this.flat(s0, s1, y0, d, -1);
    if (y1 < this.top - 0.1) this.flat(s0, s1, y1, d, 1);
    if (S === WOOD) this.planks(s0, s1, y0, y1, d + 0.006);
    else if (this.k.close && s1 - s0 > 2) {
      const g = Math.max(y0, Math.min(this.ground(s0 + 0.1), this.ground(s1 - 0.1)));
      const n = Math.round((s1 - s0) / 1.1);
      for (let i = 1; i < n; i++) this.joint(dim(S, 0.9), s0 + ((s1 - s0) * i) / n, g, y1, d + 0.006);
    }
    for (const [a, b, c, f, n] of H) {
      m.paint(dim(S, 0.8));
      this.side(a, c, f, d, 1); this.side(b, c, f, d, -1); this.flat(a, b, f, d, -1); this.flat(a, b, c, d, 1);
      this.pane(a, b, c, f, n);
    }
  }
  done = new Set<Hole>();
  rest() {
    for (const h of this.holes) {
      if (!h[4] || this.done.has(h)) continue;
      const [a, b, c, f, n] = h;
      this.pane(a, b, c, f, n);
      if (!this.near) continue;
      const t = 0.08, d = 0.1;
      this.box(FRAME, a - t, b + t, f, f + t, 0, d); this.box(FRAME, a - t, b + t, c - t, c, 0, d + 0.03);
      this.box(FRAME, a - t, a, c, f, 0, d); this.box(FRAME, b, b + t, c, f, 0, d);
    }
  }
  joint(S: Surf, s: number, y0: number, y1: number, o: number) {
    let y = y0;
    for (const h of this.holes.filter((h) => h[0] - 0.1 < s && h[1] + 0.1 > s).sort((p, q) => p[2] - q[2])) { this.rect(S, s - 0.015, s + 0.015, y, Math.min(h[2] - 0.08, y1), o); y = Math.max(y, h[3] + 0.08); }
    this.rect(S, s - 0.015, s + 0.015, y, y1, o);
  }
  planks(s0: number, s1: number, y0: number, y1: number, o: number) {
    const step = this.k.close ? 0.15 : 0.45;
    let row = 0;
    for (let y = y0; y < y1 - 0.05; y += step, row++) {
      const t = Math.min(step, y1 - y);
      this.rect(dim(WOOD, 0.86), s0, s1, y, y + 0.012, o);
      let x = s0 - rnd(row) * 3;
      for (let i = 0; x < s1; i++) {
        const len = 2.4 + rnd(row * 7 + i) * 3.6, r = rnd(row * 13 + i * 3);
        if (r > 0.5) this.rect(dim(WOOD, r > 0.75 ? 1.05 : 0.96), Math.max(s0, x), Math.min(s1, x + len), y + 0.012, y + t, o);
        x += len;
      }
    }
  }
  pier(s: number, w = 1.2, y0 = -2, d = 0.4) {
    if (this.k.lod === 2) return;
    if (this.k.lod) this.rect(WHITE, s - w / 2, s + w / 2, y0, this.top, 0.07);
    else { this.box(WHITE, s - w / 2, s + w / 2, y0, this.top, 0, d); this.box(CAP, s - w / 2 - 0.03, s + w / 2 + 0.03, this.top - 0.12, this.top + 0.04, 0, d + 0.03); }
  }
  glazed(s0: number, s1: number, g: number) {
    const T = this.top - 0.5, n = 5, h = (T - g) / n, mid = (s0 + s1) / 2;
    if (this.k.lod === 2) { this.rect(SLATE, s0, s1, -2, T, 0.05); this.rect(GLASS, s0 + 0.8, s1 - 0.8, g + 0.5, T - 0.6, 0.1); return; }
    for (let i = 0; i < n; i++) {
      const y0 = g + i * h + (i ? 0.55 : 0.4), y1 = g + (i + 1) * h - 0.4;
      this.holes.push([s0 + 0.8, mid - 0.25, y0, y1, 3], [mid + 0.25, s1 - 0.8, y0, y1, 3]);
    }
    this.skin(SLATE, s0, s1, -2, T, 0.22, 1);
    const a = g + 2 * h, b = g + 4 * h;
    if (this.near) this.fill(TAN, s0, s1, a, b, 0.228);
    else this.rect(TAN, s0, s1, a, b, 0.065);
  }
  trio(c: number, rows: number[], h = 2.4) {
    for (const y of rows) { this.w(c - 3.3, 1.4, y, y + h); this.w(c, 3.4, y, y + h, 2); this.w(c + 3.3, 1.4, y, y + h); }
  }
  bars(s: number, y: number, seed: number, n = 5) {
    if (this.k.lod === 2) return;
    for (let i = 0; i < n; i++) {
      const x = s + i * 1.15, c = y + (rnd(seed + i) - 0.5) * 5, h = 2.2 + rnd(seed + i * 3.1) * 1.8;
      if (this.near) this.box(BARS[(i + seed) % 4 | 0], x, x + 0.4, c - h / 2, c + h / 2, 0.1, 0.18);
      else this.rect(BARS[(i + seed) % 4 | 0], x, x + 0.4, c - h / 2, c + h / 2, 0.08);
    }
  }
  coping() {
    if (this.k.lod === 2) return;
    if (this.k.lod) this.rect(CAP, 0, this.L, this.top - 0.2, this.top, 0.12);
    else this.box(CAP, -0.15, this.L + 0.15, this.top - 0.2, this.top + 0.05, -0.3, 0.18);
  }
  lamp(s: number, y: number, o = 0) {
    if (!this.near) return;
    this.box(FRAME, s - 0.2, s + 0.2, y, y + 0.24, o, o + 0.18);
    this.k.m.paint(LAMP).faceTo([this.p(s - 0.16, y - 0.01, o + 0.02), this.p(s + 0.16, y - 0.01, o + 0.02), this.p(s + 0.16, y - 0.01, o + 0.16), this.p(s - 0.16, y - 0.01, o + 0.16)], 0, -1, 0);
  }
  vent(s: number, y: number, o = 0) { if (this.near) this.box(VENT, s - 0.3, s + 0.3, y, y + 0.9, o, o + 0.05); }
  canopy(S: Surf, s0: number, s1: number, y: number, t: number, d: number) {
    if (this.k.lod === 2) this.rect(S, s0, s1, y, y + t, 0.12);
    else this.box(S, s0, s1, y, y + t, 0, d);
  }
  sign(text: string, s: number, y: number, w: number, h: number, o: number, fg: number, bg: number) {
    if (this.near) this.k.signs.push({ text, p: this.p(s, y, o), nx: this.e.nx, nz: this.e.nz, w, h, fg, bg, serif: false, lit: true });
  }
  on(s: number, o: number, h = 0.07): P3 { const [x, z] = pt2(this.e, s, o); return [x, this.k.groundY(x, z) + h, z]; }
  apron(D: number) {
    const { m, lod } = this.k;
    if (lod === 2) return;
    const n = Math.ceil(this.L / (lod ? 12 : 3)), rows = lod ? 1 : 3, w = this.L / n, r = D / rows;
    m.paint(PAVE);
    for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
      const a = i * w, b = a + w, o0 = j * r, o1 = o0 + r;
      m.faceTo([this.on(a, o0), this.on(b, o0), this.on(b, o1), this.on(a, o1)], 0, 1, 0);
    }
    if (lod || !this.k.close) return;
    m.paint(dim(PAVE, 0.8));
    for (let i = 1; i < n; i++) for (let j = 0; j < rows; j++) { const a = i * w, o0 = j * r, o1 = o0 + r; m.faceTo([this.on(a, o0, 0.085), this.on(a + 0.04, o0, 0.085), this.on(a + 0.04, o1, 0.085), this.on(a, o1, 0.085)], 0, 1, 0); }
    for (let i = 0; i < n; i++) for (let j = 1; j < rows; j++) { const a = i * w, o = j * r; m.faceTo([this.on(a, o, 0.085), this.on(a + w, o, 0.085), this.on(a + w, o + 0.04, 0.085), this.on(a, o + 0.04, 0.085)], 0, 1, 0); }
  }
  ubox(s: number, solid = false) {
    const { m, lod } = this.k, y = this.on(s + 1.2, 1.1, 0)[1] - this.B;
    if (solid) { m.ebox(this.e, s, s + 2.4, this.B + y - 0.3, this.B + y + 2.3, 0.3, 1.85, 1); return; }
    if (lod === 2) return;
    m.paint(UBOX).ebox(this.e, s, s + 2.4, this.B + y - 0.3, this.B + y + 2.3, 0.3, 1.85, 3);
    m.paint(FRAME).ebox(this.e, s - 0.03, s + 2.43, this.B + y + 2.25, this.B + y + 2.35, 0.27, 1.88, 0);
    this.rect(PAPER, s + 0.6, s + 1.8, y + 0.55, y + 2.05, 1.87);
    if (lod) return;
    this.rect(UBOX, s + 0.7, s + 1.7, y + 1.6, y + 1.7, 1.885);
    this.rect(UBOX, s + 0.7, s + 1.7, y + 0.75, y + 0.85, 1.885);
    if (s < 4) this.sign('U-BOX', s + 1.2, y + 1.25, 1.1, 0.5, 1.89, 0x1c1c1c, PAPER.c);
    else for (let i = 0; i < 2; i++) this.rect(FRAME, s + 0.8, s + 1.6 - i * 0.25, y + 1.3 - i * 0.28, y + 1.45 - i * 0.28, 1.885);
  }
}

const CANOPY = 3.5;

function corner(f: Face, s0: number, s1: number, c0: number, c1: number) {
  f.skin(WOOD, s0, s1, CANOPY + 0.3, WOOD_TOP, 0.06, 1);
  f.canopy(TEAL, c0, c1, CANOPY, 0.32, 0.9);
}

function westSide(f: Face) {
  const L = f.L, T = f.top, g = f.ground(L - 2), band = 14.2;
  f.glazed(0.6, 12, g);
  f.holes.push([16.6, 21.4, g + 0.6, g + 3.1, 4], [24.8, 29.8, g + 0.6, g + 3.1, 4]);
  for (const c of [18, 20.6, 26.1, 28.7]) f.w(c, 1.3, band + 0.6, T - 1.0);
  f.skin(TAN, 12, L, CANOPY + 0.3, band, 0.03);
  f.skin(WHITE, 12, L, -2, CANOPY + 0.3, 0.12);
  f.skin(WHITE, 12, L, band, T - 0.2, 0.12);
  corner(f, 15.6, L + 0.06, 15.0, L + 0.9);
  const c = L - 3.8, y = WOOD_TOP - 2.6;
  if (f.k.lod < 2) {
    if (f.near) {
      f.box(FRAME, c - 2.1, c + 2.1, y - 0.12, y + 2.42, 0.06, 0.3);
      f.sign('U-HAUL', c, y + 1.7, 4, 1.2, 0.32, 0x151515, 0xf2f2f0);
      f.sign('CENTER', c, y + 0.55, 4, 1.1, 0.32, 0xffffff, 0xe3402a);
    } else { f.rect(PAPER, c - 2, c + 2, y + 1.1, y + 2.3, 0.1); f.rect(pl(0xe3402a), c - 2, c + 2, y, y + 1.1, 0.1); }
  }
  f.lamp(c - 2.6, y - 1.2, 0.06);
}

function frontWing(f: Face) {
  const L = f.L, T = f.top, g = f.ground(3), band = 14.2;
  f.holes.push([1.2, 8.4, g + 0.05, g + 2.7, 5], [1.2, 4.08, g + 2.9, CANOPY - 0.3, 2]);
  if (f.near) { f.box(FRAME, 1.2, 8.4, g + 0.05, g + 0.3, 0.03, 0.09); f.box(CAP, 2.5, 2.56, g + 0.9, g + 1.5, 0.08, 0.14); f.box(CAP, 2.72, 2.78, g + 0.9, g + 1.5, 0.08, 0.14); }
  f.trio(24.6, [band + 0.6], T - 1.0 - band - 0.6);
  f.w(24.6, 3.4, g + 0.8, g + 3.2, 2);
  f.skin(TAN, 0, L, CANOPY + 0.3, band, 0.03);
  f.skin(WHITE, 0, L, -2, CANOPY + 0.3, 0.12);
  f.skin(WHITE, 0, L, band, T - 0.2, 0.12);
  corner(f, -0.06, 13, -0.9, 13.4);
  f.bars(15, 9.5, 1, 4);
}

const ROWS = [8.4, 12.0, 15.6];

function front(f: Face) {
  const T = f.top, E = (m: number) => f.east(m), band = 15.0;
  const main = f.doors.find((o) => o.main);
  for (const m of [34.5, 50, 67.5, 84.5, 100.5]) for (const y of ROWS) f.w(E(m), 1.4, y, y + 2.4);
  for (const m of [58.8, 93.4]) {
    const c = E(m), g = f.ground(c);
    f.trio(c, ROWS);
    if (main && Math.abs(main.s - c) < 3) {
      const y = f.sill(main), h = main.w / 2 + 0.12;
      f.holes.push([c - 4, main.s - h, y + 0.3, y + main.h + 0.12, 2], [main.s + h, c + 4, y + 0.3, y + main.h + 0.12, 2]);
    } else f.w(c, 8, g + 0.7, g + 3.3, 4);
    f.canopy(TEAL, c - 4.6, c + 4.6, g + 3.9, 0.3, 0.8);
  }
  const c = E(76), g = f.ground(c);
  f.w(c, 7, g + 0.7, g + 3.3, 4);
  f.canopy(TEAL, c - 4.1, c + 4.1, g + 3.9, 0.3, 0.8);
  f.glazed(E(105.5), f.L - 1.2, f.ground(f.L - 6));
  f.skin(TAN, 0, f.L, -2, band, 0.12);
  f.skin(WHITE, 0, f.L, band, T - 0.2, 0.12);
  for (const m of [30.6, 44, 52.6, 65, 81.5, 87.2]) f.pier(E(m));
  f.bars(E(37.5), 10.5, 2, 4);
  f.bars(E(73.5), 11, 5, 5);
}

function eastSide(f: Face) {
  const L = f.L, T = f.top;
  f.glazed(1.2, 11.2, f.ground(6));
  f.glazed(L - 11.2, L - 1.2, f.ground(L - 6));
  f.skin(TAN, 0, L, -2, 15.0, 0.12);
  f.skin(WHITE, 0, L, 15.0, T - 0.2, 0.12);
  f.bars(L / 2 - 1.9, 10.5, 3, 4);
}

function loading(f: Face, o: Door, label: boolean) {
  const y = f.sill(o), h = y + o.h;
  if (f.k.lod === 2) { f.rect(DARK, o.s - o.w / 2, o.s + o.w / 2, y, h, 0.1); return; }
  if (!f.near) return;
  for (const d of [-1, 1]) { const [x, z] = pt2(f.e, o.s + d * (o.w / 2 + 0.3), 0.45); f.k.m.paint(YELLOW).cyl(x, f.B + y - 0.2, z, 0.09, 0.09, 1.3, 8); }
  f.rect(YELLOW, o.s - o.w / 2, o.s + o.w / 2, h + 0.02, h + 0.16, 0.04);
  for (let x = o.s - o.w / 2; x < o.s + o.w / 2 - 0.3; x += 0.4) f.k.m.paint(FRAME).faceTo([f.p(x, h + 0.02, 0.055), f.p(x + 0.18, h + 0.02, 0.055), f.p(x + 0.32, h + 0.16, 0.055), f.p(x + 0.14, h + 0.16, 0.055)], f.e.nx, 0, f.e.nz);
  f.rect(DARK, o.s - o.w / 2, o.s + o.w / 2, h + 0.25, h + 0.8, 0.16);
  if (label) f.sign('DRIVE-IN STORAGE', o.s, h + 0.52, o.w - 0.2, 0.5, 0.18, 0xf0f0f0, DARK.c);
}

function boxes(f: Face) {
  return f.e.a[0] < SPLIT + 0.5 && f.e.nz < -0.9 ? [3, 5.8] : [];
}

function yard(f: Face) {
  const T = f.top, L = f.L, band = T > 19 ? 15.0 : 14.2;
  f.apron(7.6);
  const gates = f.doors.filter((o) => o.kind === 'garage').sort((a, b) => a.s - b.s);
  gates.forEach((o, i) => loading(f, o, i === 1));
  if (gates.length > 1) {
    const a = gates[0].s - gates[0].w / 2 - 1.0, b = gates[gates.length - 1].s + gates[gates.length - 1].w / 2 + 0.8;
    const y = f.sill(gates[1]) + gates[1].h + 0.9;
    f.trio((a + b) / 2, [10.0, 13.2], 2.5);
    f.skin(TAN, a, b, y, 16.2, 0.12);
    f.skin(WHITE, a, b, -2, y, 0.12);
    f.skin(WHITE, a, b, 16.2, T - 0.2, 0.12);
    f.pier(a - 0.6, 1.2, -2, 0.5); f.pier(b + 0.6, 1.2, 3.6, 0.5);
    f.skin(TAN, b + 2.2, L, -2, 15.0, 0.12); f.skin(WHITE, b + 2.2, L, 15.0, T - 0.2, 0.12); f.skin(TAN, b, b + 2.2, 3.6, 15.0, 0.12); f.skin(WHITE, b, b + 2.2, 15.0, T - 0.2, 0.12);
    f.lamp(gates[0].s + 2.6, y - 1.6, 0.12); f.lamp(gates[1].s + 2.6, y - 1.6, 0.12);
    f.skin(TEAL, b + 0.2, b + 2.2, -2, 3.6, 0.1);
    return;
  }
  f.skin(TAN, 0, L, -2, band, 0.12);
  f.skin(WHITE, 0, L, band, T - 0.2, 0.12);
  for (const s of boxes(f)) f.ubox(s);
  if (L > 40) {
    for (const s of [14, 32]) f.pier(s);
    f.bars(4, 10, 7, 6); f.bars(36, 10, 11, 6);
    for (const s of [10, 40]) { const g = f.ground(s); f.vent(s, g + 2.8, 0.12); f.lamp(s + 1.5, g + 4.2, 0.12); }
  } else {
    f.pier(12); f.bars(14, 9.5, 4, 6);
    const g = f.ground(2);
    if (f.near) for (const d of [0, 0.5]) { f.box(RED, 1.5 + d, 1.62 + d, g - 0.3, g + 1.3, 0.2, 0.32); f.box(RED, 1.44 + d, 1.68 + d, g + 1.0, g + 1.25, 0.16, 0.36); }
    f.vent(10, g + 2.8, 0.12); f.lamp(11, g + 4.2, 0.12); f.lamp(22, g + 4.2, 0.12);
  }
}

function notch(f: Face) {
  const o = f.doors[0], y = o ? f.sill(o) : 0, c = o ? o.s : f.L / 2;
  f.apron(10.3);
  if (o) f.holes.push([c - 4.2, c - o.w / 2 - 0.12, y + 0.4, y + o.h + 0.12, 2], [c + o.w / 2 + 0.12, c + 4.2, y + 0.4, y + o.h + 0.12, 2]);
  f.skin(WHITE, 0, f.L, -2, y + 5.2, 0.12);
  f.skin(TAN, 0, f.L, y + 5.2, 15.0, 0.12);
  f.skin(WHITE, 0, f.L, 15.0, f.top - 0.2, 0.12);
  f.canopy(DARK, 0.3, f.L - 0.3, y + 4.6, 0.6, 3.0);
  if (f.near) {
    f.rect(DARK, 0, f.L, 14.7, 15.0, 0.13);
    for (let s = 2; s < f.L - 1; s += 4.2) for (const d of [-1, 1]) f.k.m.paint(FRAME).faceTo([f.p(s, y + 5.2, 2.7), f.p(s, y + 5.28, 2.7), f.p(s, y + 7.68, 0.12), f.p(s, y + 7.6, 0.12)], f.e.tx * d, 0, f.e.tz * d);
  }
}

export default {
  id: 'osm:way/286198564',
  style(st) { st.wall = WHITE; st.bands = false; st.cornice = 0; },
  draw(k) {
    for (const w of k.detail.walls) {
      if (w.e.len < 5) continue;
      const f = new Face(k, w), { nx, nz } = w.e;
      if (w.runs.every((r) => r.hide > k.model.base + 5)) continue;
      if (nz > 0.9) { if (w.e.a[0] < SPLIT - 1) frontWing(f); else front(f); }
      else if (nx < -0.9) westSide(f);
      else if (nx > 0.9) eastSide(f);
      else if (w.e.a[1] > -1026) notch(f);
      else yard(f);
      f.rest(); f.coping();
    }
  },
  collide(k) {
    for (const w of k.detail.walls) if (w.e.len > 20) { const f = new Face(k, w); for (const s of boxes(f)) f.ubox(s, true); }
  },
} satisfies Site;
