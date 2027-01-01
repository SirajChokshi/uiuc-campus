
import { MODE, SURF, at, pt2, type City, type Door, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Site, type Surf, type Wall } from './_api.ts';
import { planRoof } from '../roof.ts';
import * as D from './_city-0-kit.ts';

const C = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const BRICK = C(0xc47a62, SURF.brick);
const STEEL = C(0x2c3036);
const WHITE = C(0xf8f7f3);
const LEAF = C(0xf3f2ed);
const LEAF_LINE = C(0xcac9c3);
const BRASS = C(0x6e6252);
const SHUTTER = C(0x2e2b29);
const SLAT = C(0x1f1d1c);
const WALK = C(0xbdb7aa, SURF.concrete);
const KERB = C(0xa39d90, SURF.concrete);
const DECKING = C(0xa8a296, SURF.concrete);
const SOFFIT = C(0xe8e6e0);
const RIB = C(0xc8c6bf);
const LAMP = C(0xffd9a0, SURF.lamp);
const STONE = C(0x9a9488, SURF.stone_rough);
const MAIL = C(0xb4b6b4, SURF.metal);
const MAIL_LINE = C(0x6f7272);
const RED = C(0xa8322c);

const DEPTH = 1.7, OVER = 0.45, PITCH = 2.4 / 7.07;
const THICK = 0.32, RUN = 3.0, LOW = 2.5;
const END = 29.6 - THICK, DECK0 = 3.7, DECK1 = 27.6;
const DOORS: number[] = [7.9, 9.3, 14.7, 16.1, 21.5, 22.9, 28.3];
const UPPER: number[] = [7.9, 9.3, 14.7, 16.1, 21.5, 22.9];
const WINS: number[] = [5.5, 11.7, 18.5, 25.2];
const POSTS: number[] = [3.8, 6.85, 10.35, 13.65, 17.15, 20.45, 23.95, 27.52];
const ACS: number[] = [13.2, 20.0, 26.85];

const deckOf = (w: Wall) => w.fit?.balconies.find((b) => b.access?.kind === 'gallery');
const front = (ws: Wall[]) => ws.find((w) => w.e.nx > 0.9 && deckOf(w));
const both = (m: MeshBuf, p: P3[], x: number, z: number) => { m.faceTo(p, x, 0, z); m.faceTo(p, -x, 0, -z); };
const flat = (m: MeshBuf, e: Edge, a: number, b: number, lo: number, hi: number, o: number) => m.wall(e, Math.min(a, b), Math.max(a, b), lo, hi, Math.min(a, b), lo, o);
const slab = (m: MeshBuf, e: Edge, a: number, b: number, y: number, o0: number, o1: number, up = 1) => m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, up, 0);
const solid = (m: MeshBuf, e: Edge, a: number, b: number, lo: number, hi: number, o0: number, o1: number, open = 0) => { const [x, z] = pt2(e, (a + b) / 2, (o0 + o1) / 2); m.box(x, lo, z, Math.abs(b - a), hi - lo, o1 - o0, e.tx, e.tz, open); };
const cheek = (m: MeshBuf, e: Edge, s: number, lo: number, hi: number, o0: number, o1: number, g: number) => m.faceTo([at(e, s, lo, o0), at(e, s, lo, o1), at(e, s, hi, o1), at(e, s, hi, o0)], e.tx * g, 0, e.tz * g);
const ground = (k: MassSite, e: Edge, s: number, o: number) => k.groundY(...pt2(e, s, o));
const soffitY = (k: MassSite) => k.mass.y1 - 0.3;

function eaves(k: MassSite, e: Edge) {
  const m = k.m, y = soffitY(k), top = k.mass.y1, lip = top - OVER * PITCH, L = e.len;
  m.paint(SOFFIT); slab(m, e, 0, L, y, -0.02, DEPTH + 0.02, -1);
  m.paint(WHITE);
  if (k.lod === 2) { flat(m, e, 0, L, y, top, DEPTH + 0.02); return; }
  const a = -OVER - 0.03, b = L + OVER + 0.03, o0 = DEPTH + OVER + 0.12, o1 = DEPTH + OVER + 0.19, lo = y - 0.04, hi = lip - 0.04, mid = (lo + hi) / 2;
  m.faceTo([at(e, a, lo, o0), at(e, b, lo, o0), at(e, b, mid, o1), at(e, a, mid, o1)], e.nx, 0, e.nz);
  flat(m, e, a, b, mid, hi, o1);
  slab(m, e, a, b, lo, DEPTH, o0, -1);
  slab(m, e, a, b, hi, DEPTH + OVER, o1);
  for (const [q, g] of [[a, -1], [b, 1]]) m.faceTo([at(e, q, lo, DEPTH), at(e, q, lo, o0), at(e, q, mid, o1), at(e, q, hi, o1), at(e, q, hi, DEPTH)], e.tx * g, 0, e.tz * g);
  m.faceTo([at(e, 0, lo, DEPTH), at(e, L, lo, DEPTH), at(e, L, y, DEPTH), at(e, 0, y, DEPTH)], -e.nx, 0, -e.nz);
  if (k.lod) return;
  for (const v of k.detail.roof.eaves) {
    if (!v.rake) continue;
    const [A, B, Cc, Dd] = v.q, dx = Dd[0] - A[0], dz = Dd[2] - A[2], l = Math.hypot(dx, dz) || 1, nx = dx / l, nz = dz / l;
    const Q = (p: P3, dy: number, out: number): P3 => [p[0] + nx * out, p[1] + dy, p[2] + nz * out];
    m.faceTo([Q(Dd, -0.26, 0.025), Q(Cc, -0.26, 0.025), Q(Cc, -0.03, 0.025), Q(Dd, -0.03, 0.025)], nx, 0, nz);
    m.faceTo([Q(A, -0.26, 0), Q(B, -0.26, 0), Q(Cc, -0.26, 0.025), Q(Dd, -0.26, 0.025)], 0, -1, 0);
  }
  for (const s of [8.6, 15.4, 22.2, 28.4]) {
    m.paint(STEEL); solid(m, e, s - 0.15, s + 0.15, y - 0.05, y, 0.7, 1.0, 2);
    m.paint(LAMP); solid(m, e, s - 0.11, s + 0.11, y - 0.1, y - 0.05, 0.74, 0.96, 2);
  }
  if (!k.close) return;
  m.paint(RIB);
  for (let s = 1; s < L - 0.5; s += 1) slab(m, e, s - 0.012, s + 0.012, y - 0.005, 0, DEPTH, -1);
}

function wing(k: MassSite, g: Edge, c: number, d: number) {
  const m = k.m, base = k.model.base, top = k.mass.y1, foot = base - 0.8, o = 0.06;
  const S = (u: number) => c + d * u, P = (u: number, y: number, out = o) => at(g, S(u), y, out);
  const u0 = -DEPTH, knee = -0.6, u1 = knee + RUN, hi = top + (DEPTH + knee) * PITCH - 0.12, h0 = top - 0.12, lo = base + LOW;
  m.paint(BRICK);
  m.faceTo([P(u0, foot), P(knee, foot), P(knee, hi), P(u0, h0)], g.nx, 0, g.nz);
  m.faceTo([P(knee, foot), P(u1, foot), P(u1, lo), P(knee, hi)], g.nx, 0, g.nz);
  m.faceTo([P(u0, foot, -THICK), P(0.02, foot, -THICK), P(0.02, hi - ((hi - lo) * (0.02 - knee)) / RUN, -THICK), P(u0, h0, -THICK)], -g.nx, 0, -g.nz);
  cheek(m, g, S(u0), foot, h0, -THICK, o, -d);
  cheek(m, g, S(u1), foot, lo, -0.02, o, d);
  m.paint(WHITE);
  const f = o + 0.12, t = 0.3, e1 = u1 + 0.2, y1 = lo - ((hi - lo) * 0.2) / RUN, up = 0.1;
  m.faceTo([P(u0 - 0.05, h0 - t + up, f), P(knee, hi - t + up, f), P(knee, hi + up, f), P(u0 - 0.05, h0 + up, f)], g.nx, 0, g.nz);
  m.faceTo([P(knee, hi - t + up, f), P(e1, y1 - t + up, f), P(e1, y1 + up, f + 0.06), P(knee, hi + up, f + 0.06)], g.nx, 0, g.nz);
  if (k.lod === 2) return;
  m.faceTo([P(knee, hi + up, -0.02), P(e1, y1 + up, -0.02), P(e1, y1 + up, f + 0.06), P(knee, hi + up, f + 0.06)], 0, 1, 0);
  m.faceTo([P(u0 - 0.05, h0 + up, -THICK), P(knee, hi + up, -THICK), P(knee, hi + up, f), P(u0 - 0.05, h0 + up, f)], 0, 1, 0);
  if (k.lod) return;
  m.faceTo([P(knee, hi - t + up, -0.02), P(e1, y1 - t + up, -0.02), P(e1, y1 - t + up, f), P(knee, hi - t + up, f)], 0, -1, 0);
  cheek(m, g, S(e1), y1 - t + up, y1 + up, -0.02, f, d);
}

function footing(k: MassSite, g: Edge, c: number, d: number) {
  const a = c + d * (RUN - 0.6), b = c + d * (g.len + 0.03), y = k.model.base + 0.36;
  k.m.paint(STONE).relief(g, Math.min(a, b), Math.max(a, b), k.model.base - 0.8, y, 0.09, true);
}

function window(k: MassSite, e: Edge, s: number, y: number) {
  const m = k.m, a = s - 0.48, b = s + 0.48, lo = y + 0.72, hi = lo + 1.38, mid = (lo + hi) / 2;
  k.pane(e, a, b, lo, hi, 0.03, k.detail.style.win, MODE.punched);
  if (k.lod === 2) return;
  if (k.lod) { m.paint(SHUTTER); flat(m, e, a - 0.4, a - 0.04, lo, hi, 0.03); flat(m, e, b + 0.04, b + 0.4, lo, hi, 0.03); return; }
  m.paint(WHITE);
  flat(m, e, a, b, mid - 0.035, mid + 0.035, 0.04);
  m.relief(e, a - 0.08, b + 0.08, lo - 0.06, lo, 0.09, !k.close);
  m.relief(e, a - 0.07, a, lo, hi, 0.07, true); m.relief(e, b, b + 0.07, lo, hi, 0.07, true);
  m.relief(e, a - 0.07, b + 0.07, hi, hi + 0.07, 0.08);
  for (const p of [a - 0.44, b + 0.09]) {
    m.paint(SHUTTER).relief(e, p, p + 0.35, lo, hi, 0.045, !k.close);
    if (k.close) { m.paint(SLAT); for (let v = lo + 0.14; v < hi - 0.1; v += 0.14) flat(m, e, p + 0.05, p + 0.3, v, v + 0.03, 0.049); }
  }
}

function ac(k: MassSite, e: Edge, s: number, y: number, dark: boolean) {
  const m = k.m, lo = y + 1.68, hi = y + 2.06;
  m.paint(C(dark ? 0x3a3a3a : 0xd2cfc6));
  if (k.lod) { flat(m, e, s - 0.32, s + 0.32, lo, hi, 0.25); return; }
  m.relief(e, s - 0.32, s + 0.32, lo, hi, 0.28);
  m.paint(C(dark ? 0x55575a : 0x8a8780, SURF.louver)); flat(m, e, s - 0.28, s + 0.16, lo + 0.04, hi - 0.04, 0.285);
}

function lantern(m: MeshBuf, e: Edge, s: number, y: number) {
  m.paint(STEEL); flat(m, e, s - 0.07, s + 0.07, y - 0.04, y + 0.3, 0.02);
  m.relief(e, s - 0.1, s + 0.1, y + 0.24, y + 0.29, 0.24);
  m.paint(LAMP); solid(m, e, s - 0.07, s + 0.07, y, y + 0.24, 0.06, 0.2, 2);
}

function door(k: MassSite, e: Edge, s: number, y: number, w: number, h: number, o: number, hand: number) {
  const m = k.m, a = s - w / 2, b = s + w / 2, f = o + 0.065, c = 0.12;
  m.paint(LEAF); flat(m, e, a, b, y, y + h, f);
  m.paint(WHITE);
  if (k.lod) { flat(m, e, a - c, b + c, y, y + h + c, f - 0.02); return; }
  const d = o + 0.12, lite = !k.close;
  m.relief(e, a - c - 0.01, a + 0.005, y - 0.1, y + h, d, lite); m.relief(e, b - 0.005, b + c + 0.01, y - 0.1, y + h, d, lite);
  m.relief(e, a - c - 0.01, b + c + 0.01, y + h - 0.005, y + h + c + 0.01, d + 0.01);
  const kx = hand > 0 ? b - 0.1 : a + 0.1;
  m.paint(BRASS);
  if (!k.close) { flat(m, e, kx - 0.03, kx + 0.03, y + 0.96, y + 1.02, f + 0.02); return; }
  solid(m, e, kx - 0.03, kx + 0.03, y + 0.96, y + 1.02, f, f + 0.06);
  m.paint(LEAF_LINE);
  const t = 0.018, p = a + 0.17, q = b - 0.17, z = f + 0.005;
  for (const [lo, hi] of [[y + 0.22, y + 0.78], [y + 1.0, y + h - 0.2]]) {
    flat(m, e, p, q, lo, lo + t, z); flat(m, e, p, q, hi - t, hi, z); flat(m, e, p, p + t, lo, hi, z); flat(m, e, q - t, q, lo, hi, z);
  }
}

function posts(k: MassSite, e: Edge) {
  k.m.paint(STEEL);
  for (const s of POSTS) solid(k.m, e, s - 0.045, s + 0.045, k.model.base - 0.5, soffitY(k), DEPTH - 0.12, DEPTH - 0.03, 3);
}

const floorOf = (k: MassSite) => Math.max(k.model.base, ...k.doors.map((d) => d.ground + d.rise));

function walk(k: MassSite, e: Edge) {
  const m = k.m, y = floorOf(k) + 0.07, edge = DEPTH + 0.08, s0 = 3.7;
  m.paint(WALK); slab(m, e, s0, END, y, -0.02, edge);
  m.paint(KERB); flat(m, e, s0, END, y - 1, y, edge); cheek(m, e, s0, y - 1, y, 0, edge, -1);
  const g = ground(k, e, 28.6, edge + 0.5), rise = y - g;
  if (rise > 0.12) { m.paint(WALK); solid(m, e, 27.9, END, g - 0.4, y - rise / 2, edge, edge + 0.34, 1); }
  if (k.close) { m.paint(KERB); for (let s = s0 + 1.6; s < END - 0.5; s += 1.6) slab(m, e, s - 0.01, s + 0.01, y + 0.004, 0, edge); }
}

function mailboxes(k: MassSite, e: Edge, y: number) {
  const m = k.m, a = 26.25, b = 27.45, lo = y + 0.95, hi = y + 1.55;
  m.paint(MAIL);
  if (k.lod) { flat(m, e, a, b, lo, hi, 0.2); return; }
  m.relief(e, a, b, lo, hi, 0.22);
  if (!k.close) return;
  m.paint(MAIL_LINE);
  for (let i = 1; i < 10; i++) { const s = a + ((b - a) * i) / 10; flat(m, e, s - 0.006, s + 0.006, lo + 0.03, hi - 0.03, 0.224); }
  for (const v of [lo + 0.2, lo + 0.4]) flat(m, e, a + 0.02, b - 0.02, v - 0.006, v + 0.006, 0.224);
}

function sign(k: MassSite, e: Edge, s: number, y: number, w: number, h: number, lines: string[]) {
  const m = k.m;
  m.paint(WHITE);
  if (k.lod) { flat(m, e, s - w / 2, s + w / 2, y - h / 2, y + h / 2, 0.04); return; }
  m.relief(e, s - w / 2, s + w / 2, y - h / 2, y + h / 2, 0.04);
  k.signs.push({ text: lines[0], lines, p: at(e, s, y, 0.05), nx: e.nx, nz: e.nz, w: w - 0.08, h: h - 0.08, fg: RED.c, bg: 0xffffff, serif: false, lit: false });
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const w = front(k.detail.walls), b = w && deckOf(w);
  if (!w || !b) return;
  const m = k.m, e = w.e, lod = k.lod, base = k.model.base, deck = b.y + 0.06, fl = floorOf(k);
  eaves(k, e);
  for (const q of k.detail.walls) {
    if (Math.abs(q.e.tx) < 0.9) continue;
    const d = q.e.tx > 0 ? -1 : 1, c = d < 0 ? q.e.len : 0;
    wing(k, q.e, c, d);
    if (lod < 2) footing(k, q.e, c, d);
    if (lod < 2 && q.e.nz < 0) {
      sign(k, q.e, q.e.len - 1.6, base + 2.5, 1.5, 0.75, ['315 N ORCHARD', 'NOW LEASING']);
      if (!lod) {
        m.paint(MAIL).relief(q.e, q.e.len - 1.5, q.e.len - 1.15, base + 0.2, base + 1.0, 0.2);
        m.paint(WHITE); solid(m, q.e, q.e.len - 0.3, q.e.len - 0.21, base - 0.2, k.mass.y1 - 0.2, 0.04, 0.12, 3);
      }
    }
  }
  for (const s of WINS) { window(k, e, s, fl); window(k, e, s, deck); }
  m.paint(STEEL);
  if (lod === 2) {
    flat(m, e, b.s0, b.s1, b.y - 0.2, deck + 0.01, DEPTH + 0.02);
    for (const s of POSTS) flat(m, e, s - 0.05, s + 0.05, base - 0.5, soffitY(k), DEPTH - 0.07);
    return;
  }
  solid(m, e, b.s0, b.s1, b.y - 0.2, deck + 0.01, DEPTH - 0.14, DEPTH + 0.01);
  cheek(m, e, DECK1 + 0.01, b.y - 0.2, deck + 0.01, 0, DEPTH, 1);
  if (!lod) { m.paint(DECKING); slab(m, e, b.s0, b.s1, deck + 0.012, 0, DEPTH - 0.14); }
  posts(k, e);
  walk(k, e);
  m.paint(STEEL);
  const o = DEPTH - 0.075;
  for (const [h, t] of [[1.02, 0.045], [0.7, 0.03], [0.38, 0.03]]) {
    if (!lod) solid(m, e, b.s0, b.s1, deck + h - t, deck + h, o - 0.02, o + 0.02);
    else both(m, [at(e, b.s0, deck + h - t - 0.01, o), at(e, b.s1, deck + h - t - 0.01, o), at(e, b.s1, deck + h, o), at(e, b.s0, deck + h, o)], e.nx, e.nz);
    const r = DECK1 - 0.08;
    if (!lod) solid(m, e, r - 0.02, r + 0.02, deck + h - t, deck + h, 0, o);
    else both(m, [at(e, r, deck + h - t, 0), at(e, r, deck + h - t, o), at(e, r, deck + h, o), at(e, r, deck + h, 0)], e.tx, e.tz);
  }
  ACS.forEach((s, i) => { if (i !== 1) ac(k, e, s, fl, false); ac(k, e, s, deck, i % 2 === 1); });
  mailboxes(k, e, fl);
  sign(k, e, 20.0, fl + 1.15, 0.7, 0.55, ['NOW', 'LEASING']);
  const doors = k.doors.filter((d) => d.wall === w);
  DOORS.forEach((c, i) => {
    const hand = i % 2 ? -1 : 1, d: Door | undefined = doors.find((q) => Math.abs(q.s - c) < 0.5);
    if (d) {
      const y = d.ground + d.rise;
      door(k, e, d.s, y, d.w, d.h, 0.1, hand);
      if (!lod && i % 2 === 0 && i < 6) lantern(m, e, d.s - d.w / 2 - 0.32, y + 1.8);
    }
    if (UPPER.includes(c)) {
      door(k, e, c, deck, 0.95, 2.05, -0.04, hand);
      if (!lod) lantern(m, e, c - hand * 0.8, deck + 1.75);
    }
  });
  if (!lod) {
    m.paint(STEEL);
    const s = 29.2, y = soffitY(k), g = ground(k, e, s, DEPTH + 0.3);
    solid(m, e, s - 0.04, s + 0.04, g + 0.25, y - 0.3, DEPTH - 0.06, DEPTH + 0.02, 3);
    m.beam(at(e, s, y - 0.33, DEPTH - 0.02), at(e, s, y - 0.02, DEPTH + OVER + 0.1), 0.08);
    m.beam(at(e, s, g + 0.28, DEPTH - 0.02), at(e, s, g + 0.06, DEPTH + 0.45), 0.08);
  }
}

function arrange(city: City, model: Model) {
  D.prepare(city, model, undefined, { doors: 'none', noSign: true });
  const det = model.detail![0], q = model.masses[0], full = planRoof(model.poly, q.roofIn, q.y1, OVER, det.style.pitch);
  const gable = det.roof.walls[0]?.surf;
  if (gable) for (const g of full.walls) g.surf = gable;
  det.roof = full;
  for (const v of det.walls) if (v.fit) v.fit.crests = [];
  const w = front(det.walls), b = w && deckOf(w);
  if (!w || !b || b.access?.kind !== 'gallery') return;
  const a = b.access;
  b.s0 = DECK0; b.s1 = DECK1; b.depth = DEPTH;
  w.fit!.bands.push({ s0: 5, s1: 5.2, y0: model.base - 3, y1: model.base - 2.9, depth: 0.35, surf: WALK });
  a.gaps = []; a.ends = [false, false]; a.doors = [];
  model.columns = (model.columns ?? []).filter((c) => c.wall !== w);
  for (const t of w.fit!.balconies) if (t.access?.kind === 'stair') {
    Object.assign(t.access, { inline: true, foot: 0.5, dir: 1, run: 3.2, tail: 0, head: 0, o0: 0.3, o1: 1.4, frame: STEEL });
    t.s0 = 0.5; t.s1 = 3.7; t.depth = 1.4;
  }
}

function collide(k: MassSite) {
  if (k.index !== 0) return;
  const w = front(k.detail.walls);
  if (!w) return;
  posts(k, w.e);
  for (const [a, b] of [[0, THICK], [END, w.e.len]]) solid(k.m, w.e, a, b, k.model.base - 0.5, k.mass.y1, 0, DEPTH, 3);
  solid(k.m, w.e, 3.7, END, k.model.base - 1, floorOf(k) + 0.07, 0, DEPTH + 0.08, 1);
}

export default { id: 'osm:way/651220145', keepCorrections: true, arrange, draw, collide } satisfies Site;
