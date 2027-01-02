import { aoLen } from '../realism/facades-mesh.ts';
import { Frame } from '../realism/roofwork-kit.ts';
import * as gear from '../realism/roofwork-gear.ts';
import { offsetRing, edgesOf, type Ring } from '../poly.ts';
import { MODE, ROOM, SURF, cloneStyle, type Door, type Edge, type MassSite, type Site, type XZ } from './_api.ts';
import { BAY, BOT, CROWN, CX, CZ, DECK, Draw, L, MAT, PITCH, R, RECESS, SILL, SOFFIT, TOP, W, WIN, edge, hash, tone } from './_scott-hall-kit.ts';
import { acSide, glazing, lounge, ribbon, spandrel } from './_scott-hall-wall.ts';
import { JAMB, doorway, fittings, names } from './_scott-hall-fit.ts';
import { declareExits, type DeclaredExit } from './_declared-doors.ts';

const FOOT = -1.6, CAP = SILL + 2 * PITCH + WIN;
const GN = -6.1 + RECESS / BAY;

const COLUMNS: XZ[] = [];
for (const sx of [-1, 1]) {
  for (const x of [5.5, 6.5, 7.4]) for (const z of [-1, 0, 1]) COLUMNS.push([sx * x, z]);
  for (const z of [-2, -1, 0, 1, 2]) COLUMNS.push([sx * 8.72, z]);
}
for (const x of [-0.5, 0.5]) for (const z of [3, 4, 4.93, 5.95]) COLUMNS.push([x, z]);
for (let i = -7.5; i <= 7.5; i++) COLUMNS.push([i, -6.1 + 0.3 / BAY]);

const OPEN: number[][] = [[-1.5, 2.8, 1.5, 6.1]];
for (const sx of [-1, 1]) for (const [a, b, c, e] of [[7.45, 8.88, -3, 3], [5.3, 7.45, -1.6, 1.6]]) OPEN.push([Math.min(sx * a, sx * b), c, Math.max(sx * a, sx * b), e]);

const EXITS: DeclaredExit[] = [{ id: 'main', at: [-781.86, 598.34], off: -0.18 }, { id: 'west', at: [-832.74, 598.34], off: -0.18 }];

function brick(d: Draw, s0: number, s1: number, y0: number, y1: number, shade = 1) {
  if (s1 - s0 < 0.01 || y1 - y0 < 0.01) return;
  d.use(MAT.brick, true);
  if (d.q >= 2 && y1 - y0 > 1.2) {
    d.face(s0, s1, y0, y1 - 0.6, 0, shade, shade);
    d.face(s0, s1, y1 - 0.6, y1, 0, shade, shade * 0.7);
  } else d.face(s0, s1, y0, y1, 0, shade);
}

function clad(d: Draw, e: Edge, lead: number, n: number, seed: number, ac: (i: number) => number = (i) => acSide(seed, i)) {
  d.on(e);
  const s0 = lead, s1 = lead + n * BAY;
  brick(d, 0, s0, SOFFIT, CAP); brick(d, s1, e.len, SOFFIT, CAP);
  const g = glazing(d, 'room', {});
  let y = SOFFIT;
  for (let r = 0; r < 3; r++) {
    const sill = SILL + r * PITCH;
    spandrel(d, s0, s1, y, sill);
    if (d.q >= 2) {
      d.use(MAT.frame);
      if (d.q === 3) d.run(s0, s1, [[0, sill - 0.06], [0.035, sill - 0.06], [0.035, sill - 0.02], [0, sill]]);
      else d.face(s0, s1, sill - 0.05, sill, 0.02);
    }
    ribbon(d, g, s0, n, sill, r + 1, seed * 13, ac);
    y = sill + WIN;
  }
  if (d.q >= 2 && lead > 0.01) {
    d.use(MAT.brick, true);
    d.box(0, s0, SOFFIT, CAP, 0, 0.04, R | BOT);
    d.box(s1, e.len, SOFFIT, CAP, 0, 0.04, L | BOT);
  }
}

function stairGlass(d: Draw, e: Edge) {
  d.on(e);
  const w = 1.15, left = d.s(0, 0) < e.len / 2, s0 = left ? 0.08 : e.len - 0.08 - w, s1 = s0 + w;
  brick(d, 0, s0, SOFFIT, CAP); brick(d, s1, e.len, SOFFIT, CAP);
  brick(d, s0, s1, SOFFIT, 3.4);
  const g = glazing(d, 'stair', { bay: w, w, h: 2.4, sill: 0.2, pitch: 2.72, room: ROOM.hall, lit: 0.9, cols: 1, rows: 2, recess: 0.12 });
  const back = d.q >= 2 ? -0.12 : 0.02;
  for (let r = 0; r < 3; r++) {
    const y = 3.4 + r * 2.72;
    d.glass(g.id, w, s0, s1, y + 0.2, y + 2.6, back, s0, y);
    d.use(MAT.spandrel).face(s0, s1, y - (r ? 0.12 : 0), y + 0.2, d.q >= 2 ? -0.08 : 0.02);
    if (d.q >= 2) {
      d.use(MAT.frame);
      d.frame(s0, s1, y + 0.2, y + 2.6, 0.06, -0.07, back);
      d.rail(y + 1.4, 0.05, s0, s1, -0.08, back);
    }
  }
  d.use(MAT.spandrel).face(s0, s1, 3.4 + 2 * 2.72 + 2.6, CAP, d.q >= 2 ? -0.08 : 0.02);
  if (d.q >= 2) { d.use(MAT.brick, true); d.reveal(s0, s1, 3.4, CAP, 0, -0.12, L | R | BOT); }
}

function coping(d: Draw, rings: Ring[]) {
  const y = d.y0, m = d.m;
  for (const r of rings) {
    m.paint(MAT.frame);
    if (d.q === 0) { for (const e of edgesOf(r)) m.wall(e, 0, e.len, y + CAP, y + CROWN, 0, 0); continue; }
    const sec: [number, number][] = d.q === 1 ? [[0, y + CAP], [0.06, y + CAP], [0.06, y + CROWN], [-0.3, y + CROWN], [-0.3, y + DECK]]
      : [[-0.02, y + CAP], [0.05, y + CAP], [0.05, y + CAP + 0.12], [0.035, y + CAP + 0.13], [0.035, y + CAP + 0.16], [0.05, y + CAP + 0.17], [0.05, y + CAP + 0.28], [0.035, y + CAP + 0.29], [0.035, y + CAP + 0.32], [0.05, y + CAP + 0.33], [0.07, y + CAP + 0.35], [0.07, y + CROWN], [-0.3, y + CROWN]];
    m.sweep(r, sec);
    if (d.q >= 2) { m.paint(tone(0x6a6a6c, SURF.membrane)); for (const e of edgesOf([...offsetRing(r, -0.3)].reverse())) m.wall(e, 0, e.len, y + DECK, y + CROWN, 0, 0); }
  }
}

function column(d: Draw, x: number, z: number) {
  const m = d.m, X = CX + x * BAY, Z = CZ + z * BAY, g = d.k.groundY(X, Z), top = d.y0 + SOFFIT, r = 0.21;
  m.paint(MAT.column);
  if (d.q < 2) { m.cyl(X, g - 0.3, Z, r, r, top - g + 0.3, d.q ? 8 : 4, false); return; }
  const n = d.q === 3 ? 18 : 10, rows: [number, number][] = [[g - 0.3, 0.6], [g + 0.5, 1], [top - 0.7, 0.95], [top, 0.55]];
  const s = m.nv;
  for (let i = 0; i <= n; i++) {
    const a = (-i / n) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a);
    for (const [y, ao] of rows) { const k = aoLen(ao); m.v(X + c * r, y, Z + q * r, c * k, 0, q * k, (i / n) * 1.32, y); }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const a = s + i * 4 + j; m.q(a, a + 4, a + 5, a + 1); }
}

function under(d: Draw) {
  d.use(MAT.soffit);
  for (const [x0, z0, x1, z1] of OPEN) d.slab(x0 * BAY, z0 * BAY, x1 * BAY, z1 * BAY, SOFFIT - 0.02, false, 0.8);
  d.slab(-8.5 * BAY, -6.1 * BAY, 8.5 * BAY, GN * BAY, SOFFIT - 0.02, false, 0.8);
  if (d.q === 0) return;
  for (const [x, z] of COLUMNS) column(d, x, z);
  d.use(MAT.lamp);
  const lamp = (x: number, z: number) => d.slab(x * BAY - 0.2, z * BAY - 0.2, x * BAY + 0.2, z * BAY + 0.2, SOFFIT - 0.035, false);
  for (const sx of [-1, 1]) { for (const x of [6, 6.95, 8.1]) for (const z of [-0.5, 0.5]) lamp(sx * x, z); for (const z of [-2.3, 2.3]) lamp(sx * 8.1, z); }
  for (const x of [-1, 0, 1]) for (const z of [3.5, 4.47, 5.45]) lamp(x, z);
}

function roof(d: Draw) {
  const ex = 8.25 * BAY, ez = -4.35 * BAY;
  d.use(MAT.brick); d.block(ex, ez, DECK, 13.3, 2.6, 2.8, 3);
  d.use(MAT.frame); d.block(ex, ez, 13.2, 13.35, 2.72, 2.92, 0);
  const spots: XZ[] = [[-22, -10.5], [22, -10.5], [-22, 10.5], [22, 10.5]];
  spots.forEach(([x, z], i) => {
    if (d.q < 2) { d.use(tone(0xc8c8c2)); d.block(x, z, DECK, DECK + 1.1, 2.2, 1.3); return; }
    const f = new Frame(d.m, CX + x, d.y0 + DECK, CZ + z, 0, 1);
    f.lite = d.q < 3;
    gear.rtu(f, 2.2, 1.15, 1.3, MAT.deck, 0, 0.2 + i * 0.17, 0xd2d2cc);
    gear.condenser(f.at(1.9, 0, 0.3), 0.9, 0.4 + i * 0.1);
    gear.mushroom(f.at(-1.9, 0, -0.4), 0.35);
    gear.pipeRun(f, [[0.4, 0.7], [0.4, 1.6], [-1.5, 1.6]], 0x8c8e8c, 0.04, 0.2);
  });
  if (d.q < 2) return;
  for (let i = 0; i < 10; i++) {
    const x = -26 + i * 5.8, z = (i % 2 ? 1 : -1) * (15.5 + hash(i, 3) * 3), f = new Frame(d.m, CX + x, d.y0 + DECK, CZ + z);
    f.lite = true;
    if (i % 3 === 0) gear.mushroom(f, 0.3); else gear.stackVent(f, 0.5);
  }
}

function upper(d: Draw) {
  const lead = 0.17 * BAY;
  clad(d, edge(-8.67, 6.1, 8.67, 6.1), lead, 17, 1);
  clad(d, edge(8.67, -6.1, -8.67, -6.1), lead, 17, 2);
  clad(d, edge(8.88, 3, 8.88, -3), 0, 6, 3, (i) => (i === 5 ? -1 : 1));
  clad(d, edge(-8.88, -3, -8.88, 3), 0, 6, 4);
  clad(d, edge(-5.3, -2.8, 5.3, -2.8), 0.8 * BAY, 9, 5);
  clad(d, edge(5.3, 2.8, -5.3, 2.8), 0.8 * BAY, 9, 6);
  clad(d, edge(5.3, -2.8, 5.3, 2.8), 0.8 * BAY, 4, 7);
  clad(d, edge(-5.3, 2.8, -5.3, -2.8), 0.8 * BAY, 4, 8);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const out = (x0: number, z0: number, x1: number, z1: number) => (sx * sz < 0 ? edge(sx * x0, sz * z0, sx * x1, sz * z1) : edge(sx * x1, sz * z1, sx * x0, sz * z0));
    for (const e of [out(8.88, 3, 9.15, 3), out(9.15, 3, 9.15, 4), out(8.67, 4, 8.67, 6.1)]) { d.on(e); brick(d, 0, e.len, SOFFIT, CAP); }
    stairGlass(d, out(9.15, 4, 8.67, 4));
  }
  coping(d, d.k.mass.poly);
  under(d);
  roof(d);
  names(d);
}

function pierced(d: Draw, e: Edge, doors: Door[], shade: number, surf = MAT.brick, s0 = 0, s1 = e.len) {
  d.on(e);
  let s = s0;
  const fill = (a: number, b: number, y0: number, y1: number) => {
    if (surf === MAT.brick) brick(d, a, b, y0, y1, shade);
    else { d.use(surf, true); d.face(a, b, y0, y1, 0, shade); }
  };
  for (const o of doors.filter((o) => o.wall.e === e && o.s > s0 && o.s < s1).sort((a, b) => a.s - b.s)) {
    const hw = o.w / 2 + JAMB, top = o.ground + o.rise + o.h + JAMB - d.y0;
    if (d.q < 2) continue;
    fill(s, o.s - hw, FOOT, SOFFIT); fill(o.s - hw, o.s + hw, top, SOFFIT);
    d.use(surf, true); d.reveal(o.s - hw, o.s + hw, FOOT, top, 0, -0.2, L | R | TOP, shade);
    s = o.s + hw;
  }
  fill(s, s1, FOOT, SOFFIT);
}

function groundRun(d: Draw, e: Edge, doors: Door[], runs: [number, number, 'room' | 'lounge'][], z: number, seed: number) {
  d.on(e);
  const spans = runs.map(([a, b, kind]) => { const p = d.s(a, z), q = d.s(b, z); return { s0: Math.min(p, q), s1: Math.max(p, q), kind }; }).sort((p, q) => p.s0 - q.s0);
  const room = glazing(d, 'ground', { sill: 1.0 }), hall = glazing(d, 'lounge', { h: 2.0, sill: 0.5, room: ROOM.office, lit: 0.8, cols: 3 });
  let s = 0;
  for (const r of spans) {
    pierced(d, e, doors, 1, z < -5 ? MAT.base : MAT.brick, s, r.s0);
    const n = Math.round((r.s1 - r.s0) / BAY), isRoom = r.kind === 'room', g = isRoom ? room : hall, y = isRoom ? 1.1 : 0.6;
    d.use(isRoom ? MAT.brick : MAT.base, true).face(r.s0, r.s1, FOOT, y);
    d.use(MAT.spandrel).face(r.s0, r.s1, y + g.h, SOFFIT);
    const pier: [number, number] = [isRoom && r.s0 < 0.05 ? 0.1 : 0, isRoom && r.s1 > e.len - 0.05 ? 0.1 : 0], l = r.s0 + pier[0], q = r.s1 - pier[1];
    if (isRoom) ribbon(d, g, r.s0, n, y, 0, seed * 11, (i) => acSide(seed, i), 0, pier);
    else lounge(d, g, r.s0, n, y, seed * 11);
    if (d.q >= 2) {
      if (pier[0]) brick(d, r.s0, l, y, y + g.h);
      if (pier[1]) brick(d, q, r.s1, y, y + g.h);
      d.use(isRoom ? MAT.brick : MAT.base, true);
      d.reveal(l, q, y, y + g.h, 0, -0.1, L | R);
      d.use(isRoom ? MAT.frame : MAT.base).box(l, q, y - 0.06, y, 0, 0.04, TOP | BOT);
    }
    s = r.s1;
  }
  pierced(d, e, doors, 1, z < -5 ? MAT.base : MAT.brick, s, e.len);
}

function lower(d: Draw) {
  const doors = d.k.doors;
  for (const { e } of d.k.detail.walls) {
    const x = ((e.a[0] + e.b[0]) / 2 - CX) / BAY, z = ((e.a[1] + e.b[1]) / 2 - CZ) / BAY, long = e.len > 8;
    if (long && e.nz < -0.9 && z < -5) groundRun(d, e, doors, [[-8.5, 5.5, 'lounge']], GN, 9);
    else if (long && e.nz > 0.9 && Math.abs(z + 2.8) < 0.1) groundRun(d, e, doors, [[-4.5, 4.5, 'lounge']], -2.8, 10);
    else if (long && e.nz > 0.9 && z > 6) groundRun(d, e, doors, [x < 0 ? [-8.5, -1.5, 'room'] : [1.5, 8.5, 'room']], 6.1, x < 0 ? 11 : 12);
    else if (long && e.nz < -0.9 && Math.abs(z - 2.8) < 0.1) groundRun(d, e, doors, [x < 0 ? [-4.5, -1.5, 'room'] : [1.5, 4.5, 'room']], 2.8, x < 0 ? 13 : 14);
    else pierced(d, e, doors, Math.abs(z) < 6.05 && Math.abs(x) < 8.6 && !(Math.abs(Math.abs(x) - 5.3) < 0.05) ? 0.85 : 1);
  }
  for (const o of doors) doorway(d, o);
  fittings(d);
}

export default {
  id: 'osm:relation/1954674',
  style(st, { mass }) {
    st.exact = true; st.parapet = 0; st.cornice = 0; st.plinthH = 0; st.bands = false; st.overhang = 0;
    st.ground = undefined; st.top = undefined; st.second = undefined; st.trimGiven = mass.grounded;
    st.feat = new Set(['no_sign', 'no_clutter', 'no_cornice']);
    st.trim = { ...MAT.frame }; st.roof = { ...MAT.deck }; st.deck = { ...MAT.deck };
    st.win = { ...st.win, slab: undefined, deep: false };
  },
  arrange(city, model, reg) {
    model.columns = [];
    model.detail!.forEach((det, i) => {
      const q = model.masses[i];
      det.hollows = undefined; det.elements = [];
      if (q.grounded) det.roof = { ...det.roof, faces: [], flat: [] };
      for (const w of det.walls) w.fit = { cuts: [{ s0: -1, s1: w.e.len + 1, y0: -1e4, y1: 1e4 }], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] };
      if (!q.grounded) return;
      const st = cloneStyle(det.style);
      st.ground = { wall: { ...MAT.brick }, win: { ...st.win, mode: MODE.none, frame: MAT.door.c }, bay: BAY, h: SOFFIT, frontOnly: false, pattern: 'none' };
      reg(det, st);
      for (const o of model.doors!) if (o.mass === i) {
        const e = o.wall.e;
        o.s = (o.src.at[0] - e.a[0]) * e.tx + (o.src.at[1] - e.a[1]) * e.tz; o.w = o.src.width ?? o.w; o.span = o.w + 1.2;
        o.ground = city.groundY(e.a[0] + e.tx * o.s + e.nx * 2, e.a[1] + e.tz * o.s + e.nz * 2);
        o.kind = 'store'; o.rise = 0; o.h = Math.min(2.2, model.base + SOFFIT - 0.25 - o.ground); o.seat = -1.0; o.ramp = false; o.shade = undefined;
        o.wall = { ...o.wall, style: st };
      }
    });
    declareExits(model, EXITS);
  },
  draw(k: MassSite) {
    const d = new Draw(k);
    if (k.mass.grounded) lower(d); else upper(d);
    k.m.style = 0; k.m.bay = 0;
  },
  collide(k: MassSite) {
    if (k.mass.grounded) return;
    for (const [x, z] of COLUMNS) { const [X, Z] = W(x * BAY, z * BAY); k.m.box(X, k.model.base - 1, Z, 0.38, SOFFIT + 1, 0.38, 1, 0, 3); }
  },
} satisfies Site;
