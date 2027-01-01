import { MODE, SURF, at, cloneStyle, shade, type City, type Door, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Reg, type Site, type Surf, type Wall, type Win } from './_api.ts';

const NAME = 'Blaisdell Hall';
const INNER = -1;

const PANEL: Surf = { s: SURF.concrete, c: 0x606c64 };
const BRICK: Surf = { s: SURF.brick, c: 0x8a5446 };
const ALU: Surf = { s: SURF.plain, c: 0xd9dcdc };
const FIN: Surf = { s: SURF.plain, c: 0xe2e4e3 };
const COPING: Surf = { s: SURF.metal, c: 0xc4c8ca };
const GROOVE: Surf = { s: SURF.plain, c: 0x7d8285 };
const MINT: Surf = { s: SURF.plain, c: 0x8fb5a2 };
const UNIT: Surf = { s: SURF.plain, c: 0xd6d5cf };
const GRILLE: Surf = { s: SURF.plain, c: 0x4a4c4c };
const FILL: Surf = { s: SURF.plain, c: 0x9a9d9d };
const SLOT: Surf = { s: SURF.glass, c: 0x2c3438 };

const LIFT = 0.35, FLOORS = 4, STOREY = 2.85, SILL = 1.1, TALL = 1.67, GAP = 0.2;
const FIN_W = 0.065, FIN_D = 0.28;
const END = [1.95, 2.75, 2.75, 1.95];

type Kind = 'room' | 'pair' | 'triple';
interface Cell { s0: number; s1: number; kind: Kind; win: Win; f: number; unit: number }
interface Face { wall: Wall; lines: number[]; cells: Cell[]; doors: Door[]; foot: number }
interface Plan { top: number; crown: number; faces: Face[] }

const plans = new WeakMap<Model, Plan>();

const front = (m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => m.wall(e, a, b, y0, y1, a, y0, o);
function cheek(m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, k: number) {
  m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * k, 0, e.tz * k);
}
function lid(m: MeshBuf, e: Edge, a: number, b: number, y: number, o0: number, o1: number, k: number) {
  m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, k, 0);
}
function block(m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, o0: number, o1: number, caps = true) {
  front(m, e, a, b, y0, y1, o1);
  cheek(m, e, a, y0, y1, o0, o1, -1);
  cheek(m, e, b, y0, y1, o0, o1, 1);
  if (caps) { lid(m, e, a, b, y1, o0, o1, 1); lid(m, e, a, b, y0, o0, o1, -1); }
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
    const sillY = doors.length ? Math.min(...doors.map((o) => o.ground + o.rise)) : base;
    const foot = inner ? Math.max(q.y0 - 1, Math.min(base, sillY)) : base;
    const fit = wall.fit!;
    fit.panels = []; fit.cuts = [];
    const F: Face = { wall, lines: [], cells: [], doors, foot };
    let index = wall.i * 5;
    const field = (s0: number, n: number, bw: number, f: number, rows: number, floorH: number, sill: number, h: number, kind: Kind, pale = false) => {
      const win: Win = { ...like.win!, mode: MODE.punched, floorH, w: bw - GAP, h, sill, recess: 0.1, deep: true, cols: 1, rows: 1, barred: true, trim: ALU.c, trimBits: 0, frame: ALU.c, frameW: 0.07, band: 0, glass: 0x3a4650, group: 1, fit: 1, uneven: 0 };
      delete win.lift; delete win.slab; delete win.splay; delete win.keep;
      const s1 = s0 + n * bw, y1 = f + rows * floorH;
      fit.panels.push({ ...like, index: index++, s0, s1, y0: f, y1, wall: { ...(pale ? ALU : PANEL) }, depth: 0, win, id: city.addStyle(win), rows, n, bw, a: s0, base: f, pattern: 'punched', blank: false });
      fit.cuts.push({ s0, s1, y0: f, y1 });
      for (let i = 0; i < n; i++) for (let r = 0; r < rows; r++) F.cells.push({ s0: s0 + i * bw, s1: s0 + (i + 1) * bw, kind, win, f: f + r * floorH, unit: i % 2 ? -1 : 1 });
    };
    const coat = (s0: number, s1: number, y0: number, y1: number, c: Surf) => { if (y1 - y0 > 0.01) fit.cuts.push({ s0, s1, y0, y1, coat: { ...c }, blank: true }); };
    let s = (e.len - span) / 2;
    F.lines.push(s);
    if (!end) {
      field(s, 15, widths[0], base, FLOORS, STOREY, SILL, TALL, 'room');
      for (let i = 1; i <= 15; i++) F.lines.push(s + i * widths[0]);
    } else {
      const next = base + STOREY, left = s, right = s + span;
      const taken = doors.map((o): [number, number] => [Math.max(left, o.s - o.w / 2 - 0.3), Math.min(right, o.s + o.w / 2 + 0.3)]).sort((p, r) => p[0] - r[0]);
      const lid = Math.min(next, Math.max(head, ...doors.map((o) => o.ground + o.rise + o.h + 0.12)));
      const fill = (s0: number, s1: number) => {
        if (s1 - s0 < 0.01) return;
        if (inner) { coat(s0, s1, foot, lid, MINT); coat(s0, s1, lid, next, PANEL); } else coat(s0, s1, base, next, PANEL);
      };
      widths.forEach((w, i) => {
        const s0 = s, s1 = (s += w), kind: Kind = i === 0 || i === 3 ? 'pair' : 'triple';
        F.lines.push(s1);
        field(s0, 1, w, next, FLOORS - 1, STOREY, SILL, TALL, kind);
        if (inner && kind === 'pair') { fill(s0, s1); return; }
        let p = s0;
        const open = (u: number, v: number) => {
          if (v - u < 1.1) { fill(u, v); return; }
          const kd: Kind = v - u < 2.2 ? 'pair' : kind;
          if (inner) field(u, 1, v - u, foot, 1, next - foot, 0.12, head - foot - 0.12, kd, true);
          else field(u, 1, v - u, base, 1, STOREY, SILL, TALL, kd);
        };
        for (const [g0, g1] of taken) {
          if (g1 <= p || g0 >= s1) continue;
          open(p, Math.max(p, g0));
          fill(Math.max(p, g0), Math.min(s1, g1));
          p = Math.min(s1, g1);
        }
        open(p, s1);
      });
    }
    faces.push(F);
  }
  plans.set(model, { top, crown, faces });
}

function fin(m: MeshBuf, e: Edge, s: number, y0: number, y1: number, lod: number) {
  m.paint(FIN);
  if (lod) { front(m, e, s - 0.1, s + 0.1, y0, y1, FIN_D * 0.8); cheek(m, e, s - 0.1, y0, y1, 0, FIN_D * 0.8, -1); cheek(m, e, s + 0.1, y0, y1, 0, FIN_D * 0.8, 1); return; }
  block(m, e, s - FIN_W, s + FIN_W, y0, y1, -0.05, FIN_D);
  m.faceTo([at(e, s + FIN_W, y1 - 0.3, 0), at(e, s - FIN_W, y1 - 0.3, 0), at(e, s - FIN_W, y1, 0), at(e, s + FIN_W, y1, 0)], -e.nx, 0, -e.nz);
}

function dress(m: MeshBuf, e: Edge, b: Cell, seat: number, lod: number) {
  const { win, f, unit } = b, a = b.s0 + GAP / 2, z = b.s1 - GAP / 2, w = z - a, y0 = f + win.sill, y1 = y0 + win.h, o = seat + 0.03;
  const post = (x: number) => { m.paint(ALU); if (lod) front(m, e, x - 0.06, x + 0.06, y0, y1, o); else block(m, e, x - 0.045, x + 0.045, y0, y1, seat - 0.06, o, false); };
  const rail = (p: number, r: number, y: number) => { m.paint(ALU); front(m, e, p, r, y - 0.03, y + 0.03, o - 0.008); };
  if (b.kind === 'pair') {
    const c = (a + z) / 2; post(c);
    if (!lod) rail(a, z, y0 + win.h * 0.5);
  } else if (b.kind === 'triple') {
    const k = w * 0.26; post(a + k); post(z - k);
    if (!lod) rail(a + k, z - k, y0 + win.h * 0.5);
  } else {
    const k = w * 0.3; post(a + k); post(z - k);
    if (!lod) { rail(a, a + k, y0 + win.h * 0.55); rail(z - k, z, y0 + win.h * 0.55); }
    const p = unit > 0 ? z - k : a, r = unit > 0 ? z : a + k, c = (p + r) / 2;
    if (lod) { m.paint(UNIT); front(m, e, c - 0.34, c + 0.34, y0 + 0.02, y0 + 0.46, 0.3); return; }
    m.paint(FILL); front(m, e, p + 0.05, r - 0.05, y0 + 0.05, y0 + win.h * 0.55 - 0.03, seat + 0.005);
    m.paint(UNIT); block(m, e, c - 0.32, c + 0.32, y0 + 0.04, y0 + 0.44, seat - 0.04, 0.36);
    m.paint(GRILLE);
    front(m, e, c - 0.27, c + 0.1, y0 + 0.1, y0 + 0.38, 0.368);
    cheek(m, e, c - 0.328, y0 + 0.12, y0 + 0.36, 0.08, 0.28, -1);
    cheek(m, e, c + 0.328, y0 + 0.12, y0 + 0.36, 0.08, 0.28, 1);
  }
}

function coping(k: MassSite, P: Plan) {
  const { m, lod } = k, ring = k.mass.poly[0], y0 = P.top - 0.06, y1 = P.crown + 0.05;
  m.paint(COPING);
  if (lod === 2) { m.sweep(ring, [[0.12, y0], [0.12, y1]]); return; }
  m.sweep(ring, [[0, y0], [0.09, y0], [0.09, y1 - 0.08], [0.12, y1 - 0.06], [0.12, y1], [-0.1, y1]]);
  if (lod) return;
  m.paint(GROOVE);
  for (const t of [0.3, 0.55]) { const y = y0 + (y1 - y0) * t; m.sweep(ring, [[0.1, y], [0.1, y + 0.035]]); }
}

function draw(k: MassSite) {
  const P = plans.get(k.model);
  if (!P || k.index) return;
  const { m, lod } = k, near = lod === 0 && k.fine;
  const seatOf = (w: Win) => (m.facade ? m.facade.seat(w) + 0.01 : 0.012);
  for (const F of P.faces) {
    const e = F.wall.e;
    if (lod === 2) continue;
    for (const s of F.lines) {
      const hit = F.doors.find((o) => Math.abs(o.s - s) < o.w / 2 + 0.25);
      fin(m, e, s, hit ? Math.max(F.foot, hit.ground + hit.rise + hit.h + 0.15) : F.foot, P.crown + 0.22, lod);
    }
    for (const c of F.cells) dress(m, e, c, seatOf(c.win), near ? 0 : 1);
    if (near) for (const o of F.doors) {
      if (o.leaf !== 'metal') continue;
      const y = o.ground + o.rise, n = o.w < 1.5 ? 1 : 2;
      m.paint(SLOT);
      for (let j = 0; j < n; j++) { const x = o.s - o.w / 2 + ((j + (n === 1 ? 0.3 : j ? 0.25 : 0.75)) * o.w) / n; front(m, e, x - 0.07, x + 0.07, y + 1.15, y + 1.9, 0.115); }
    }
    if (lod === 0 && F.doors.some((o) => o.main)) {
      const o = F.doors.find((d) => d.main)!, left = F.lines[0], s = o.s < e.len / 2 ? left / 2 : e.len - left / 2;
      const p: P3 = at(e, s, o.ground + o.rise + 3.2, 0.03);
      k.signs.push({ text: NAME.toUpperCase(), p, nx: e.nx, nz: e.nz, w: 2.6, h: 0.34, fg: 0xd8d2c4, bg: shade(BRICK.c, 0.8), serif: false, lit: false });
    }
  }
  coping(k, P);
}

export default { id: 'osm:way/151319706', arrange, draw } satisfies Site;
