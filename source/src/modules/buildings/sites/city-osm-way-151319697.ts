import { MODE, SURF, at, cloneStyle, pt2, shade, type City, type Door, type Edge, type MassSite, type MeshBuf, type Model, type Reg, type Site, type Surf, type Wall, type Win } from './_api.ts';

const INNER = -1;
const COURT = -1;
const STAIR = 0.4;

const PANEL: Surf = { s: SURF.plain, c: 0x5c675f };
const BRICK: Surf = { s: SURF.brick, c: 0x8e5a4a };
const ALU: Surf = { s: SURF.plain, c: 0xd9dcdc };
const FIN: Surf = { s: SURF.plain, c: 0xe2e4e3 };
const COPING: Surf = { s: SURF.metal, c: 0xc4c8ca };
const GROOVE: Surf = { s: SURF.plain, c: 0x7d8285 };
const MINT: Surf = { s: SURF.plain, c: 0x9cc0b0 };
const UNIT: Surf = { s: SURF.plain, c: 0xf1f0ea };
const DECK: Surf = { s: SURF.concrete, c: 0xb3afa6 };
const GRILLE: Surf = { s: SURF.plain, c: 0x8a8c8c };
const FILL: Surf = { s: SURF.plain, c: 0xdfe0dc };
const FOOT: Surf = { s: SURF.concrete, c: 0x9c9890 };
const LETTER: Surf = { s: SURF.plain, c: 0xc9c6bd };
const SLOT: Surf = { s: SURF.glass, c: 0x2c3438 };

const LIFT = 0.35, FLOORS = 4, STOREY = 2.85, SILL = 1.1, TALL = 1.67, GAP = 0.2;
const FIN_W = 0.085, FIN_D = 0.36;
const END = [1.95, 2.75, 2.75, 1.95];

type Kind = 'room' | 'pair' | 'triple';
interface Cell { s0: number; s1: number; kind: Kind; win: Win; f: number; unit: number }
interface Deck { s0: number; s1: number; y: number; g: number; low: number; d: number; n: number; a: number; b: number; rails: [number, number][]; }
interface Face { inner: boolean; deck?: Deck; wall: Wall; lines: number[]; feet: number[]; cells: Cell[]; doors: Door[]; frames: [number, number, number, number][] }
interface Plan { top: number; crown: number; faces: Face[] }

const plans = new WeakMap<Model, Plan>();

const front = (m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => m.wall(e, a, b, y0, y1, a, y0, o);
function quad(m: MeshBuf, e: Edge, s: number, y: number, o: number, ds: number, dy: number, dO: number, us: number, uy: number, uo: number, ns: number, ny: number, no: number) {
  const x = e.a[0] + e.tx * s + e.nx * o, z = e.a[1] + e.tz * s + e.nz * o;
  const ax = e.tx * ds + e.nx * dO, az = e.tz * ds + e.nz * dO, bx = e.tx * us + e.nx * uo, bz = e.tz * us + e.nz * uo;
  const nx = e.tx * ns + e.nx * no, nz = e.tz * ns + e.nz * no;
  const flat = Math.abs(ny) > 0.99, tx = flat ? 1 : nz, tz = flat ? 0 : -nx;
  const cy = flat ? 0 : 1, cz = flat ? -ny : 0;
  const u0 = x * tx + z * tz, v0 = y * cy + z * cz;
  const ua = ax * tx + az * tz, va = dy * cy + az * cz, ub = bx * tx + bz * tz, vb = uy * cy + bz * cz;
  const i = m.v(x, y, z, nx, ny, nz, u0, v0);
  m.v(x + ax, y + dy, z + az, nx, ny, nz, u0 + ua, v0 + va);
  m.v(x + ax + bx, y + dy + uy, z + az + bz, nx, ny, nz, u0 + ua + ub, v0 + va + vb);
  m.v(x + bx, y + uy, z + bz, nx, ny, nz, u0 + ub, v0 + vb);
  if ((dy * bz - az * uy) * nx + (az * bx - ax * bz) * ny + (ax * uy - dy * bx) * nz < 0) m.q(i, i + 3, i + 2, i + 1);
  else m.q(i, i + 1, i + 2, i + 3);
}
const cheek = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, k: number) => quad(m, e, s, y0, o0, 0, 0, o1 - o0, 0, y1 - y0, 0, k, 0, 0);
const lid = (m: MeshBuf, e: Edge, a: number, b: number, y: number, o0: number, o1: number, k: number) => quad(m, e, a, y, o0, b - a, 0, 0, 0, 0, o1 - o0, 0, k, 0);
function block(m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, o0: number, o1: number, caps = true) {
  front(m, e, a, b, y0, y1, o1);
  cheek(m, e, a, y0, y1, o0, o1, -1);
  cheek(m, e, b, y0, y1, o0, o1, 1);
  if (caps) { lid(m, e, a, b, y1, o0, o1, 1); lid(m, e, a, b, y0, o0, o1, -1); }
}

const TREAD = 0.3;

function arrival(city: City, e: Edge): number | undefined {
  for (const o of [2.5, 4]) {
    const [x, z] = pt2(e, e.len / 2, o);
    for (const h of city.geo.roadsNear(x, z, 6)) {
      if (Math.abs(h.dx * e.nx + h.dz * e.nz) < 0.7) continue;
      const s = (h.x - e.a[0]) * e.tx + (h.z - e.a[1]) * e.tz;
      if (Math.abs(s - e.len / 2) < 4.5) return s;
    }
  }
}

function arrange(city: City, model: Model, reg: Reg) {
  const q = model.masses[0], d = model.detail?.[0];
  if (!q || !d || model.masses.length !== 1 || d.walls.length !== 4) return;
  const top = q.y1 + LIFT, base = top - FLOORS * STOREY, crown = top + 0.55, head = base + SILL + TALL;
  const bare = cloneStyle(d.style);
  Object.assign(bare, { wall: { ...BRICK }, trim: { ...COPING }, plinth: { ...BRICK }, plinthH: 0, baseCourse: false, cornice: 0, parapet: LIFT + 0.55, bands: false, exact: true, second: undefined, ground: undefined, top: undefined, glass: undefined });
  bare.win = { ...d.style.win, mode: MODE.none };
  bare.feat = new Set(['no_sign', 'no_cornice', 'no_clutter']);
  d.style = bare;
  reg(d, bare);
  const faces: Face[] = [];
  for (const wall of d.walls) {
    const e = wall.e, end = e.len < 30, doors = model.doors!.filter((o) => o.wall === wall);
    wall.style = bare; wall.bays = undefined;
    const like = wall.fit?.panels.find((p) => p.win);
    if (!like) continue;
    const widths = end ? END : [(e.len - 0.2) / 15], span = end ? END.reduce((s, w) => s + w, 0) : e.len - 0.2;
    const inner = end && e.nx * INNER > 0.7;
    const ground = (x: number, o: number) => city.groundY(...pt2(e, x, o));
    let deck: Deck | undefined;
    if (doors.length) {
      const s0 = (e.len - span) / 2 - 0.25, s1 = s0 + span + 0.5, d = 1.5;
      const gs = [s0, e.len / 2, s1].map((x) => ground(x, d + 1));
      const y = Math.max(base, Math.max(...gs) + 0.3);
      for (const o of doors) o.rise = y - o.ground;
      model.terraces = [...(model.terraces ?? []), { at: pt2(e, e.len / 2, 1), tx: e.tx, tz: e.tz, hw: span / 2 + 1, hd: 1 }];
      const hw = 1.3, c = Math.min(s1 - hw, Math.max(s0 + hw, arrival(city, e) ?? e.len / 2 + (inner ? STAIR : 0)));
      let a = c - hw, b = c + hw;
      if (a - s0 < 0.8) a = s0;
      if (s1 - b < 0.8) b = s1;
      const g = Math.min(y - 0.15, ground(c, d + 1.5)), n = Math.max(1, Math.ceil((y - g) / 0.17));
      const rails = ([[s0, a], [b, s1]] as [number, number][]).filter(([p, r]) => r - p > 0.3);
      deck = { s0, s1, y, g, low: Math.min(g, ...gs) - 1.2, d, n, a, b, rails };
    }
    const foot = deck ? deck.y : base;
    const fit = wall.fit!;
    fit.panels = []; fit.cuts = [];
    const F: Face = { inner, deck, wall, lines: [], feet: [], cells: [], doors, frames: [] };
    let index = wall.i * 5;
    const field = (s0: number, n: number, bw: number, f: number, rows: number, floorH: number, sill: number, h: number, kind: Kind) => {
      const win: Win = { ...like.win!, mode: MODE.punched, floorH, w: bw - GAP, h, sill, recess: 0.1, deep: true, cols: 1, rows: 1, barred: true, trim: ALU.c, trimBits: 0, frame: ALU.c, frameW: 0.07, band: 0, glass: 0x3a4650, group: 1, fit: 1, uneven: 0 };
      delete win.lift; delete win.slab; delete win.splay; delete win.keep;
      const s1 = s0 + n * bw, y1 = f + rows * floorH;
      fit.panels.push({ ...like, index: index++, s0, s1, y0: f, y1, wall: { ...PANEL }, depth: 0, win, id: city.addStyle(win), rows, n, bw, a: s0, base: f, pattern: 'punched', blank: false });
      if (kind === 'room') fit.cuts.push({ s0, s1, y0: f, y1 });
      for (let i = 0; i < n; i++) for (let r = 0; r < rows; r++) F.cells.push({ s0: s0 + i * bw, s1: s0 + (i + 1) * bw, kind, win, f: f + r * floorH, unit: ((i * 7 + r * 13 + wall.i * 5) % 11 === 3 ? 0 : i % 2 ? -1 : 1) });
    };
    const coat = (s0: number, s1: number, y0: number, y1: number, c: Surf) => { if (y1 - y0 > 0.01 && s1 - s0 > 0.01) fit.cuts.push({ s0, s1, y0, y1, coat: { ...c }, blank: true }); };
    let s = (e.len - span) / 2;
    F.lines.push(s);
    if (!end) {
      field(s, 15, widths[0], base, FLOORS, STOREY, SILL, TALL, 'room');
      for (let i = 1; i <= 15; i++) F.lines.push(s + i * widths[0]);
      if (e.nz * COURT > 0.7) {
        const bw = widths[0], room = Array.from({ length: 15 }, (_, i) => base - Math.max(ground(s + i * bw, 0.8), ground(s + (i + 1) * bw, 0.8)));
        const h = Math.min(1.4, Math.max(...room) - 0.75);
        if (h >= 0.8) {
          const lo = base - h - 0.3;
          let i = 0;
          while (i < 15) {
            let j = i;
            while (j < 15 && room[j] >= h + 0.6) j++;
            if (j - i >= 3) {
              field(s + i * bw, j - i, bw, lo, 1, base - lo, 0.22, h, 'room');
              for (let q2 = i; q2 <= j; q2++) F.feet[q2] = lo;
            }
            i = j + 1;
          }
        }
      }
    } else {
      const next = base + STOREY;
      fit.cuts.push({ s0: s, s1: s + span, y0: base, y1: top });
      widths.forEach((w, i) => {
        const s0 = s, s1 = (s += w), kind: Kind = i === 0 || i === 3 ? 'pair' : 'triple';
        F.lines.push(s1);
        const here = doors.filter((o) => o.s > s0 && o.s < s1);
        if (here.length) {
          field(s0, 1, w, next, FLOORS - 1, STOREY, SILL, TALL, kind);
          const lid = Math.min(next, Math.max(head, foot + here[0].h + 0.2));
          coat(s0, s1, foot, lid, MINT); coat(s0, s1, lid, next, PANEL);
          F.frames.push([s0, s1, foot, lid]);
        } else field(s0, 1, w, base, FLOORS, STOREY, SILL, TALL, kind);
      });
    }
    F.lines.forEach((_, i) => { F.feet[i] ??= foot; });
    faces.push(F);
  }
  plans.set(model, { top, crown, faces });
}

function fin(m: MeshBuf, e: Edge, s: number, y0: number, y1: number, lod: number) {
  m.paint(FIN);
  if (lod) {
    const o = FIN_D * 0.8;
    quad(m, e, s - 0.13, y0, 0, 0.13, 0, o, 0, y1 - y0, 0, -0.6, 0, 0.8);
    quad(m, e, s, y0, o, 0.13, 0, -o, 0, y1 - y0, 0, 0.6, 0, 0.8);
    return;
  }
  block(m, e, s - FIN_W, s + FIN_W, y0, y1, -0.05, FIN_D, false);
  m.faceTo([at(e, s + FIN_W, y1 - 0.3, 0), at(e, s - FIN_W, y1 - 0.3, 0), at(e, s - FIN_W, y1, 0), at(e, s + FIN_W, y1, 0)], -e.nx, 0, -e.nz);
}

function dress(m: MeshBuf, e: Edge, b: Cell, seat: number, close: boolean) {
  const { win, f, unit } = b, a = b.s0 + GAP / 2, z = b.s1 - GAP / 2, w = z - a, y0 = f + win.sill, y1 = y0 + win.h, o = seat + 0.03;
  m.paint(ALU);
  const post = (x: number) => { if (b.kind === 'room') front(m, e, x - 0.055, x + 0.055, y0, y1, o); else front(m, e, x - 0.05, x + 0.05, y0, y1, o); };
  const rail = (p: number, r: number, y: number) => front(m, e, p, r, y - 0.03, y + 0.03, o - 0.008);
  if (b.kind === 'pair') { post((a + z) / 2); rail(a, z, y0 + win.h * 0.5); return; }
  if (b.kind === 'triple') { const k = w * 0.26; post(a + k); post(z - k); rail(a + k, z - k, y0 + win.h * 0.5); return; }
  const k = w * 0.3, yr = y0 + win.h * 0.55;
  post(a + k); post(z - k);
  rail(a, a + k, yr); rail(z - k, z, yr);
  front(m, e, a, z, f, f + 0.04, 0.015);
  if (!unit) return;
  const p = unit > 0 ? z - k : a, r = unit > 0 ? z : a + k, c = (p + r) / 2, hw = Math.min(0.4, k / 2 - 0.08), u0 = y0 + 0.06, u1 = u0 + 0.5, out = 0.45;
  m.paint(FILL); front(m, e, p + 0.05, r - 0.05, y0 + 0.04, yr - 0.03, seat + 0.005);
  m.paint(UNIT); block(m, e, c - hw, c + hw, u0, u1, seat - 0.04, out, false); lid(m, e, c - hw, c + hw, u0, seat - 0.04, out, -1);
  m.paint(GRILLE);
  front(m, e, c - hw + 0.08, c + 0.1, u0 + 0.11, u1 - 0.11, out + 0.008);
  if (!close) return;
  cheek(m, e, c - hw - 0.008, u0 + 0.12, u1 - 0.12, 0.12, out - 0.12, -1);
  cheek(m, e, c + hw + 0.008, u0 + 0.12, u1 - 0.12, 0.12, out - 0.12, 1);
}

function afar(m: MeshBuf, e: Edge, cells: Cell[]) {
  const o = 0.042;
  m.paint(ALU);
  for (const { s0, s1, kind, win, f, unit } of cells) {
    const a = s0 + GAP / 2, z = s1 - GAP / 2, w = z - a, y0 = f + win.sill, y1 = y0 + win.h;
    if (kind === 'pair') front(m, e, (a + z) / 2 - 0.06, (a + z) / 2 + 0.06, y0, y1, o);
    else if (kind === 'triple') for (const x of [a + w * 0.26, z - w * 0.26]) front(m, e, x - 0.06, x + 0.06, y0, y1, o);
    else {
      const x = unit > 0 ? a + w * 0.3 : z - w * 0.3;
      front(m, e, x - 0.09, x + 0.09, y0, y1, o);
    }
  }
  m.paint(UNIT);
  for (const { s0, s1, kind, win, f, unit } of cells) {
    if (kind !== 'room' || !unit) continue;
    const a = s0 + GAP / 2, z = s1 - GAP / 2, k = (z - a) * 0.3, c = unit > 0 ? z - k / 2 : a + k / 2, hw = Math.min(0.4, k / 2 - 0.08), u0 = f + win.sill + 0.06;
    front(m, e, c - hw, c + hw, u0, u0 + 0.5, 0.36);
  }
}

function coping(k: MassSite, P: Plan) {
  const { m, lod } = k, ring = k.mass.poly[0], y0 = P.top - 0.06, y1 = P.crown + 0.05;
  m.paint(COPING);
  if (lod === 2) { m.sweep(ring, [[0.12, y0], [0.12, y1]]); return; }
  if (lod) { m.sweep(ring, [[0.11, y0], [0.11, y1], [-0.1, y1]]); return; }
  m.sweep(ring, [[0, y0], [0.09, y0], [0.09, y1 - 0.08], [0.12, y1 - 0.06], [0.12, y1], [-0.1, y1]]);
  if (lod) return;
  m.paint(GROOVE);
  for (const t of [0.3, 0.55]) { const y = y0 + (y1 - y0) * t; m.sweep(ring, [[0.1, y], [0.1, y + 0.035]]); }
}

function pickets(m: MeshBuf, e: Edge, A: [number, number, number], B: [number, number, number], lod: number, close = true) {
  const ds = B[0] - A[0], dO = B[2] - A[2], L = Math.hypot(ds, dO);
  if (L < 0.2) return;
  const us = ds / L, uo = dO / L, nx = e.tx * -uo + e.nx * us, nz = e.tz * -uo + e.nz * us;
  const P = (t: number, up: number, side = 0) => at(e, A[0] + us * t - uo * side, A[1] + ((B[1] - A[1]) * t) / L + up, A[2] + uo * t + us * side);
  const both = (t0: number, t1: number, h0: number, h1: number) => {
    m.faceTo([P(t0, h0, 0.004), P(t1, h0, 0.004), P(t1, h1, 0.004), P(t0, h1, 0.004)], nx, 0, nz);
    if (!lod) m.faceTo([P(t0, h0, -0.004), P(t1, h0, -0.004), P(t1, h1, -0.004), P(t0, h1, -0.004)], -nx, 0, -nz);
  };
  m.paint(FIN);
  if (lod) both(0, L, 0.9, 1.0);
  else {
    both(0, L, 0.94, 1.0); both(0, L, 0.12, 0.17);
    m.faceTo([P(0, 1.0, -0.035), P(L, 1.0, -0.035), P(L, 1.0, 0.035), P(0, 1.0, 0.035)], 0, 1, 0);
  }
  const k = Math.max(1, Math.round(L / (lod ? 1.6 : close ? 0.18 : 0.36)));
  for (let i = 0; i <= k; i++) {
    const t = (L * i) / k, end = i === 0 || i === k, w = end ? 0.03 : lod ? 0.05 : close ? 0.016 : 0.03;
    both(t - w, t + w, end ? 0 : 0.1, 0.97);
  }
}

const rng = (seed: number) => { let r = (seed * 9301 + 49297) % 233280; return () => ((r = (r * 9301 + 49297) % 233280) / 233280); };

const GLYPH: Record<string, string> = {
  A: '002640 1232', B: '00063645443303 3342413000', C: '4536160501103041', D: '00062644422000', E: '46060040 0333', H: '0006 4046 0343',
  I: '2026', K: '0006 4602 1340', L: '060040', N: '00064046', O: '100105163645413010', R: '00063645443303 2340', S: '453616050413334241301001', U: '060110304146',
};
function letters(m: MeshBuf, e: Edge, text: string, s0: number, y: number, h: number) {
  const u = h / 6, w = u * 0.55;
  m.paint(LETTER);
  let x = s0;
  for (const ch of text) {
    if (ch === ' ') { x += u * 4; continue; }
    const left = ch === 'I' ? x - u * 2 : x;
    for (const run of (GLYPH[ch] ?? '').split(' ')) for (let i = 0; i + 3 < run.length; i += 2) {
      const ax = left + +run[i] * u, ay = y + +run[i + 1] * u, bx = left + +run[i + 2] * u, by = y + +run[i + 3] * u;
      const l = Math.hypot(bx - ax, by - ay), dx = ((bx - ax) / l) * w, dy = ((by - ay) / l) * w;
      const P = (px: number, py: number, k1: number, k2: number) => at(e, px + dx * k1 * 0.6 - dy * k2, py + dy * k1 * 0.6 + dx * k2, 0.025);
      m.faceTo([P(ax, ay, -1, -1), P(bx, by, 1, -1), P(bx, by, 1, 1), P(ax, ay, -1, 1)], e.nx, 0, e.nz);
    }
    x += u * (ch === 'I' ? 3 : 6.5);
  }
}

function landing(k: MassSite, e: Edge, D: Deck) {
  const { m, lod } = k, { s0, s1, y, g, low, d, n, a, b } = D, r = (y - g) / n, out = d + (n - 1) * TREAD;
  const slab = y - g > 0.7 && lod < 2 ? y - 0.22 : low;
  if (slab > low) { m.paint(BRICK); block(m, e, s0 + 0.04, s1 - 0.04, low, slab, 0, d - 0.04, false); }
  m.paint(DECK);
  block(m, e, s0, s1, slab, y, 0, d, false);
  if (lod === 2) return;
  lid(m, e, s0, s1, y, 0, d, 1);
  if (lod && n > 1) {
    const t = y - r / 2, u = g + r / 2, l = Math.hypot(out - d, t - u);
    quad(m, e, a, t, d, b - a, 0, 0, 0, u - t, out - d, 0, (out - d) / l, (t - u) / l);
    front(m, e, a, b, low, u, out);
    for (const [x, k] of [[a, -1], [b, 1]]) m.faceTo([at(e, x, low, d), at(e, x, low, out), at(e, x, u, out), at(e, x, t, d)], e.tx * k, 0, e.tz * k);
  } else for (let i = 1; i < n; i++) {
    const o0 = d + (i - 1) * TREAD, o1 = o0 + TREAD, t = y - i * r;
    block(m, e, a, b, low, t, o0, o1, false); lid(m, e, a, b, t, o0, o1, 1);
  }
  const o = d - 0.06;
  for (const [p, q] of D.rails) pickets(m, e, [p + 0.05, y, o], [q - 0.05, y, o], lod, k.close);
  for (const x of [s0 + 0.06, s1 - 0.06]) pickets(m, e, [x, y, 0.05], [x, y, o], lod, k.close);
  if (n > 2) for (const x of [a + 0.06, b - 0.06]) pickets(m, e, [x, y, o], [x, g + r, out - 0.05], lod, k.close);
}

function collide(k: MassSite) {
  const P = plans.get(k.model);
  if (!P || k.index) return;
  for (const F of P.faces) {
    const D = F.deck, e = F.wall.e, m = k.m;
    if (!D) continue;
    const { s0, s1, y, g, low, d, n, a, b } = D, out = d + Math.max(1, n) * TREAD;
    m.ebox(e, s0, s1, low, y, 0, d, 1);
    m.faceTo([at(e, a, y, d), at(e, b, y, d), at(e, b, g, out), at(e, a, g, out)], 0, 1, 0);
    for (const [p, q] of D.rails) m.ebox(e, p, q, y, y + 1, d - 0.1, d, 1);
    for (const x of [s0, s1 - 0.1]) m.ebox(e, x, x + 0.1, y, y + 1, 0, d, 1);
  }
}

function mottle(m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, seed: number, per: number, keep: number) {
  const rnd = rng(seed), n = Math.round((b - a) * (y1 - y0) * per);
  for (const [tone, share] of [[0.6, 0.45], [0.78, 0.3], [1.18, 0.25]] as const) {
    m.paint({ s: BRICK.s, c: shade(BRICK.c, tone) });
    for (let i = 0; i < n * share; i++) {
      const w = rnd() < 0.35 ? 0.2 : 0.1, x = a + 0.05 + rnd() * (b - a - 0.1 - w), y = Math.floor((y0 + rnd() ** 1.3 * (y1 - y0 - 0.1)) / 0.075) * 0.075;
      const up = (y - y0) / (y1 - y0);
      if (((i * 0.618034) % 1) < keep * (up < 0.25 ? 1 : 1 - (up - 0.25))) front(m, e, x, x + w, y, y + 0.062, 0.006);
    }
  }
}
function footing(k: MassSite, e: Edge, a: number, b: number) {
  const n = Math.max(1, Math.round((b - a) / 6));
  k.m.paint(FOOT);
  for (let i = 0; i < n; i++) {
    const p = a + ((b - a) * i) / n, q = a + ((b - a) * (i + 1)) / n, g0 = k.groundY(...pt2(e, p, 0.3)), g1 = k.groundY(...pt2(e, q, 0.3));
    k.m.faceTo([at(e, p, g0 - 0.5, 0.03), at(e, q, g1 - 0.5, 0.03), at(e, q, g1 + 0.22, 0.03), at(e, p, g0 + 0.22, 0.03)], e.nx, 0, e.nz);
  }
}

function draw(k: MassSite) {
  const P = plans.get(k.model);
  if (!P || k.index) return;
  const { m, lod } = k, near = lod === 0 && k.fine;
  const seatOf = (w: Win) => (m.facade ? m.facade.seat(w) + 0.01 : 0.012);
  for (const F of P.faces) {
    const e = F.wall.e;
    if (F.deck) landing(k, e, F.deck);
    if (lod === 2) continue;
    F.lines.forEach((s, i) => fin(m, e, s, F.feet[i], P.crown + 0.22, lod));
    if (!lod) {
      if (F.deck) {
        const l = F.lines[0], r = F.lines[F.lines.length - 1];
        footing(k, e, 0, F.deck.s0); footing(k, e, F.deck.s1, e.len);
        if (k.close) for (const [p, q] of [[0, l - 0.1], [r + 0.1, e.len]]) mottle(m, e, p, q, k.groundY(...pt2(e, (p + q) / 2, 0.3)) + 0.3, P.top - 0.1, F.wall.i * 31 + Math.round(p), F.inner ? 5 : 1.5, F.inner ? 0.85 : 0.6);
        if (F.inner && k.close) letters(m, e, 'Saunders Hall'.toUpperCase(), r + 0.45, F.deck.y + 2.6, 0.14);
      } else footing(k, e, 0, e.len);
    }
    m.paint(ALU);
    for (const [s0, s1, y0, y1] of F.frames) {
      if (lod) { front(m, e, s0, s1, y1 - 0.1, y1, 0.03); continue; }
      front(m, e, s0, s1, y1 - 0.08, y1, 0.03);
      front(m, e, s0, s0 + GAP / 2 + 0.06, y0, y1 - 0.08, 0.03);
      front(m, e, s1 - GAP / 2 - 0.06, s1, y0, y1 - 0.08, 0.03);
    }
    if (near) for (const c of F.cells) dress(m, e, c, seatOf(c.win), k.close);
    else afar(m, e, F.cells);
    for (const o of F.doors) {
      const y = o.ground + o.rise, a = o.s - o.w / 2, b = o.s + o.w / 2, fr = F.frames.find((f) => o.s > f[0] && o.s < f[1]);
      if (!fr) continue;
      m.paint(ALU);
      front(m, e, fr[0], fr[1], y + o.h + 0.12, y + o.h + 0.2, 0.035);
      const [p, q] = a - fr[0] > fr[1] - b ? [fr[0] + 0.16, a - 0.06] : [b + 0.06, fr[1] - 0.16];
      if (q - p > 0.25) {
        if (near) { m.paint(GROOVE); front(m, e, p, q, y, y + o.h + 0.04, 0.02); }
        m.paint(MINT); front(m, e, p + 0.03, q - 0.03, y, y + o.h, 0.03);
        if (near) { m.paint({ s: MINT.s, c: shade(MINT.c, 0.8) }); front(m, e, p + 0.03, q - 0.03, y + o.h - 0.03, y + o.h, 0.04); }
      }
      if (near && o.leaf === 'metal') {
        const x = o.s - o.w * 0.22;
        m.paint(SLOT);
        front(m, e, x - 0.08, x + 0.08, y + 1.0, y + 2.0, 0.115);
        if (fr[3] - (y + o.h) > 0.4) { m.paint(SLOT); block(m, e, o.s - 0.1, o.s + 0.1, y + o.h + 0.23, y + o.h + 0.36, 0, 0.1); }
      }
    }
  }
  coping(k, P);
}

export default { id: 'osm:way/151319697', arrange, draw, collide } satisfies Site;
