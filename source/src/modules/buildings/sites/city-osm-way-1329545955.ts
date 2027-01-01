import { SURF, at, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';


const S = (s: number, c: number): Surf => ({ s, c });
const STAIN = 0xb06c40, WOOD = S(SURF.wood, STAIN), DARK = S(SURF.wood, shade(STAIN, 0.78)), TREAD = S(SURF.wood, 0x9c5536);
const WHITE = S(SURF.plain, 0xebe9e2), DOOR = S(SURF.door, 0xebe9e2), PANE = S(SURF.glass, 0x59646a);
const SHINGLE = S(SURF.shingle, 0x555556), CONCRETE = S(SURF.concrete, 0xb4b0a8), GRAVEL = S(SURF.gravel, 0x8d857a);

const STOREY = 2.55, LAND = 1.3, DEEP = 2.1, LEN = 8.2, DOORU = 3.9;
const MODS: [number, number][] = [[21.4, -1], [21.8, 1]];
const CURB = 14.6, SIDEWALK = 34.2;
const LIFT = 0.05, MEET = 0.03;

class Frame {
  readonly k: MassSite; readonly e: Edge; readonly solid: boolean;
  constructor(k: MassSite, e: Edge, solid: boolean) { this.k = k; this.e = e; this.solid = solid; }
  P(s: number, y: number, o: number) { return at(this.e, s, y, o); }
  G(s: number, o: number) { const [x, z] = pt2(this.e, s, o); return this.k.groundY(x, z); }
  box(a: number, b: number, y0: number, y1: number, o0: number, o1: number, open = 0) { this.k.m.ebox(this.e, Math.min(a, b), Math.max(a, b), y0, y1, o0, o1, open); }
  flat(a: number, b: number, y: number, o0: number, o1: number, up = 1) { this.k.m.faceTo([this.P(a, y, o0), this.P(b, y, o0), this.P(b, y, o1), this.P(a, y, o1)], 0, up, 0); }
  front(a: number, b: number, y0: number, y1: number, o: number, dir = 1) { this.k.m.faceTo([this.P(a, y0, o), this.P(b, y0, o), this.P(b, y1, o), this.P(a, y1, o)], this.e.nx * dir, 0, this.e.nz * dir); }
  side(s: number, y0: number, y1: number, o0: number, o1: number, dir: number) { this.k.m.faceTo([this.P(s, y0, o0), this.P(s, y0, o1), this.P(s, y1, o1), this.P(s, y1, o0)], this.e.tx * dir, 0, this.e.tz * dir); }
  ribbon(a: [number, number, number], b: [number, number, number], h0: number, h1: number, both = true) {
    const q: P3[] = [this.P(a[0], a[1] + h0, a[2]), this.P(b[0], b[1] + h0, b[2]), this.P(b[0], b[1] + h1, b[2]), this.P(a[0], a[1] + h1, a[2])];
    const dx = q[1][0] - q[0][0], dz = q[1][2] - q[0][2];
    this.k.m.faceTo(q, -dz, 0, dx);
    if (both) this.k.m.faceTo(q, dz, 0, -dx);
  }

  rail(a: [number, number, number], b: [number, number, number], posts = true) {
    const { k } = this, m = k.m, L = Math.hypot(b[0] - a[0], b[2] - a[2]), h = 0.95;
    if (L < 0.15) return;
    const lerp = (t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    if (this.solid) { this.ribbon(a, b, 0, h); return; }
    m.paint(WOOD);
    if (k.lod === 2) return;
    if (k.lod) {
      if (L >= 2) this.ribbon(a, b, h - 0.22, h);
      return;
    }
    if (k.close) m.beam(this.P(a[0], a[1] + h, a[2]), this.P(b[0], b[1] + h, b[2]), 0.08);
    else this.ribbon(a, b, h - 0.08, h + 0.02);
    this.ribbon(a, b, 0.08, 0.15);
    const n = Math.max(1, Math.round(L / (k.close ? 0.2 : 0.32))), w = (k.close ? 0.05 : 0.07) / L / 2;
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; this.ribbon(lerp(t - w), lerp(t + w), 0.12, h - 0.03); }
    if (posts && k.close) for (const p of [a, b]) this.box(p[0] - 0.06, p[0] + 0.06, p[1] - 0.2, p[1] + h + 0.08, p[2] - 0.06, p[2] + 0.06, 1);
  }

  deck(a: number, b: number, y: number, o0: number, o1: number) {
    const { k } = this;
    if (this.solid) { this.box(a, b, y - 0.25, y, o0, o1); return; }
    k.m.paint(WOOD);
    if (k.lod) { this.flat(a, b, y, o0, o1); this.flat(a, b, y - 0.22, o0, o1, -1); this.front(a, b, y - 0.22, y, o1); return; }
    this.box(a, b, y - 0.22, y, o0, o1);
  }

  post(s: number, o: number, y: number) {
    if (this.k.lod === 2 && !this.solid) return;
    this.k.m.paint(DARK);
    if (this.k.lod && !this.solid) { this.front(s - 0.08, s + 0.08, this.G(s, o), y, o); return; }
    this.box(s - 0.07, s + 0.07, this.G(s, o) - 0.2, y, o - 0.07, o + 0.07, 3);
  }

  stair(a: number, b: number, o: number, top: number, tread: number) {
    const { k } = this, m = k.m, s0 = Math.min(a, b), s1 = Math.max(a, b), c = (s0 + s1) / 2;
    const n = Math.max(2, Math.round((top - this.G(c, o + 1.5)) / 0.2)), run = (n - 1) * tread, end = o + run;
    const g = this.G(c, end) + LIFT, r = (top - g) / n;
    const slope = (s: number, t: number, lift: number, drop: number): P3[] => [this.P(s, top - drop, t), this.P(s, g - drop + lift, end), this.P(s, g + lift, end), this.P(s, top, t)];
    if (this.solid) {
      for (let i = 1; i < n; i++) this.box(s0, s1, top - i * r - 0.3, top - i * r, o + (i - 1) * tread, o + i * tread);
    } else if (k.lod) {
      m.paint(TREAD).faceTo([this.P(s0, top, o), this.P(s1, top, o), this.P(s1, g, end), this.P(s0, g, end)], this.e.nx, 1, this.e.nz);
      if (k.lod === 1) m.faceTo([this.P(s0, top - 0.1, o), this.P(s1, top - 0.1, o), this.P(s1, g - 0.1, end), this.P(s0, g - 0.1, end)], -this.e.nx, -1, -this.e.nz);
    } else {
      for (let i = 1; i < n; i++) {
        const y = top - i * r, p = o + (i - 1) * tread;
        m.paint(TREAD);
        this.flat(s0, s1, y, p, p + tread + 0.02);
        if (k.close) this.front(s0, s1, y - 0.05, y, p + tread + 0.02);
        m.paint(DARK);
        this.front(s0, s1, y, y + r, p);
      }
    }
    if (!this.solid && k.lod < 2) {
      m.paint(DARK);
      for (const [s, d] of [[s0, -1], [s1, 1]] as const) {
        const q = slope(s, o, 0.12, 0.3);
        m.faceTo(q, this.e.tx * d, 0, this.e.tz * d);
        if (!k.lod) m.faceTo(q, -this.e.tx * d, 0, -this.e.tz * d);
      }
    }
    if (k.lod < 2 || this.solid) for (const s of [s0 + 0.05, s1 - 0.05]) this.rail([s, top, o], [s, g + r * 0.5, end - 0.1]);
    return end;
  }
}

function upperDoor(f: Frame, s: number, y: number) {
  const { k } = f, m = k.m, w = 0.47, h = 1.95;
  if (f.solid || k.lod === 2) return;
  m.paint(DOOR); f.front(s - w, s + w, y, y + h, 0.03);
  if (!k.lod) {
    m.paint(PANE); f.front(s - w + 0.1, s + w - 0.1, y + 0.08, y + 0.6, 0.04);
    m.paint(WHITE);
    m.relief(f.e, s - w - 0.1, s - w, y, y + h + 0.08, 0.07);
    m.relief(f.e, s + w, s + w + 0.1, y, y + h + 0.08, 0.07);
    m.relief(f.e, s - w, s + w, y + h, y + h + 0.08, 0.07);
  }
  const top = k.mass.y1, a = s - 0.8, b = s + 0.8, soffit = top - 0.3, lo = top - 0.1, hi = top + 0.42, d = 0.95, rear = -1.6;
  m.paint(SHINGLE).faceTo([f.P(a, lo, d), f.P(b, lo, d), f.P(b, hi, rear), f.P(a, hi, rear)], f.e.nx * 0.2, 1, f.e.nz * 0.2);
  m.paint(WHITE);
  f.front(a, b, soffit, lo, d);
  f.flat(a, b, soffit, 0, d, -1);
  for (const [x, dir] of [[a, -1], [b, 1]] as const) m.faceTo([f.P(x, soffit, 0), f.P(x, soffit, d), f.P(x, lo, d), f.P(x, hi, rear)], f.e.tx * dir, 0, f.e.tz * dir);
  if (k.close) for (const x of [a + 0.1, b - 0.1]) f.box(x - 0.05, x + 0.05, soffit - 0.3, soffit, 0, 0.55);
}

function module(f: Frame, s0: number, dir: number, low: number, up: number) {
  const U = (u: number) => s0 + dir * u, R = 0.06;
  if (f.k.lod === 2 && !f.solid) {
    f.k.m.paint(WOOD);
    for (const [u, y] of [[3.2, low], [0.1, up]]) { f.flat(U(u), U(LEN), y, 0, DEEP); f.front(U(u), U(LEN), y - 0.3, y, DEEP); }
  } else {
    f.deck(U(3.2), U(4.6), low, 0, LAND);
    f.deck(U(4.6), U(LEN), low, 0, DEEP);
    f.deck(U(0.1), U(4.6), up, 0, LAND);
    f.deck(U(4.6), U(LEN), up, 0, DEEP);
  }
  for (const [u, o] of [[0.18, LAND - 0.08], [3.2, LAND - 0.08], [4.68, DEEP - 0.08], [6.4, DEEP - 0.08], [LEN - 0.08, DEEP - 0.08]]) f.post(U(u), o, up - 0.2);
  const lowEnd = f.stair(U(3.3), U(4.5), LAND, low, 0.27);
  const upEnd = f.stair(U(0.15), U(1.25), LAND, up, 0.28);
  for (const y of [low, up]) {
    f.rail([U(4.6 + R), y, DEEP - R], [U(LEN - R), y, DEEP - R]);
    f.rail([U(LEN - R), y, DEEP - R], [U(LEN - R), y, 0.1], false);
    f.rail([U(4.6 + R), y, DEEP - R], [U(4.6 + R), y, LAND], false);
  }
  f.rail([U(3.2 + R), low, LAND], [U(3.2 + R), low, 0.1], false);
  f.rail([U(1.25), up, LAND - R], [U(4.6 + R), up, LAND - R]);
  f.rail([U(0.1 + R), up, LAND], [U(0.1 + R), up, 0.1], false);
  upperDoor(f, U(DOORU), up);
  return { lowEnd, upEnd };
}

function pave(f: Frame, a: number, b: number, o0: number, o1: number, surf: Surf, lift: (s: number) => number = () => LIFT) {
  const n = f.k.lod ? 1 : Math.max(1, Math.ceil((b - a) / 2.5)), P = (s: number, o: number) => f.P(s, f.G(s, o) + lift(s), o);
  f.k.m.paint(surf);
  for (let i = 0; i < n; i++) {
    const p = a + ((b - a) * i) / n, q = a + ((b - a) * (i + 1)) / n;
    f.k.m.faceTo([P(p, o0), P(q, o0), P(q, o1), P(p, o1)], 0, 1, 0);
  }
}

function build(k: MassSite, solid: boolean) {
  const door = k.doors[0];
  if (!door) return;
  const e = door.wall.e, f = new Frame(k, e, solid);
  const low = door.ground + door.rise, up = k.model.base + 1.0 + STOREY;
  const ends = MODS.map(([s, dir]) => module(f, s, dir, low, up));
  if (solid || k.lod === 2) return;
  const o = Math.max(...ends.map((x) => x.upEnd));
  const ease = SIDEWALK - 3;
  pave(f, CURB, ease, o, o + 1.4, CONCRETE);
  pave(f, ease, SIDEWALK, o, o + 1.4, CONCRETE, (s) => LIFT + ((MEET - LIFT) * (s - ease)) / 3);
  MODS.forEach(([s, dir], i) => {
    const c = s + dir * DOORU, t = s + dir * 0.7;
    pave(f, c - 0.7, c + 0.7, ends[i].lowEnd, o, CONCRETE);
    if (o - ends[i].upEnd > 0.02) pave(f, t - 0.6, t + 0.6, ends[i].upEnd, o, CONCRETE);
  });
  if (!k.lod) pave(f, 13.2, 30, 0, DEEP + 0.2, GRAVEL, () => 0.04);
}

export default {
  id: 'osm:way/1329545955',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'all', noSteps: true, bands: true, noSign: true }); },
  draw(k) { build(k, false); },
  collide(k) { build(k, true); },
} satisfies Site;
