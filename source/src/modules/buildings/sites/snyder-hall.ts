
import { MODE, ROOM, SURF, type City, type MassSite, type Model, type Site, type Surf, type Win, type XZ } from './_api.ts';
import { edgesOf, offsetRing } from '../poly.ts';
import { AC, ALU, BRICK, BRONZE, CLAD, COLUMN, DEPTH, FRAME, GRILLE, INK, LAMP, LOUVER, PAVING, PLINTH, SOFFIT_C, Wall, shaft, type Glaze, type Kit, type Q } from './_snyder-hall-kit.ts';
import { BAY, CENTRE, COLUMNS, COURT_X, COURT_Z, CROWN, DECK, END_X, ENTRIES, FACE_X, NORTH_Z, OUT_Z, PASS_X, PAVED, SOFFIT, STOREY, T0, T1, VEST_X, VEST_Z, WIN_H, b, sillAt } from './_snyder-hall-plan.ts';

const PANE = 512;
const FOOT = -1.2, PAVE = 0.05;

interface Glazing { room: Glaze; roomFar: Glaze; lounge: Glaze; loungeFar: Glaze; door: Glaze; stair: Glaze; stairFar: Glaze }
const glazing = new WeakMap<Model, Glazing>();

function arrange(city: City, model: Model) {
  const make = (o: Partial<Win> & { h: number; sill: number }, modelled: boolean): Glaze => {
    const w: Win = { mode: MODE.punched, floorH: STOREY, w: BAY - 0.12, recess: DEPTH, cols: 1, rows: 1, trim: FRAME.c, trimBits: 0, frame: FRAME.c, frameW: 0.06, seed: 37, lit: 0.5, room: ROOM.home, band: 0, glass: 0x3a434a, group: 1, shutter: 0, accent: 0, base: model.base, ...o };
    if (modelled) { w.trimBits = PANE; w.cols = 1; w.rows = 1; }
    return { id: city.addStyle(w), h: w.h, sill: w.sill };
  };
  const room = { h: WIN_H, sill: 0.85, cols: 4, rows: 1, seed: 37, lit: 0.55 };
  const lounge = { h: 2.0, sill: 0.5, w: BAY - 0.1, floorH: 3.2, cols: 3, room: ROOM.office, lit: 0.8, seed: 13 };
  const stair = { h: 2.3, sill: 0.3, w: 1.0, room: ROOM.hall, lit: 0.8, seed: 0 };
  glazing.set(model, {
    room: make(room, true), roomFar: make(room, false), lounge: make(lounge, true), loungeFar: make(lounge, false),
    door: make({ h: 2.2, sill: 0.05, w: 1.8, floorH: 3.0, room: ROOM.hall, lit: 0.9, cols: 1, frameW: 0.02, seed: 0 }, false),
    stair: make(stair, true), stairFar: make(stair, false),
  });
  model.detail!.forEach((d, i) => {
    const q = model.masses[i];
    for (const st of d.ids.keys()) {
      Object.assign(st, { plinthH: 0, cornice: 0, parapet: 0, bands: false, trimGiven: true, exact: true, wall: { c: 0xffffff, s: SURF.plain } });
      st.feat.clear(); st.feat.add('no_clutter'); st.feat.add('no_sign');
    }
    for (const w of d.walls) {
      const fit = (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
      fit.cuts = [{ s0: -1, s1: w.e.len + 1, y0: q.y0 - 20, y1: q.y1 + 20 }];
    }
  });
  for (const o of model.doors!) { o.kind = 'flush'; o.seat = -1.0; o.rise = 0; o.ramp = false; }
  model.columns = [];
}

const near = (a: number, c: number) => Math.abs(a - c) < 0.02;
const local = ([x, z]: XZ): XZ => [x - CENTRE[0], z - CENTRE[1]];

function draw(k: MassSite) {
  const G = glazing.get(k.model);
  if (!G || k.index !== 0) return;
  const q: Q = k.lod >= 2 ? 0 : k.lod === 1 || !k.fine ? 1 : k.close ? 3 : 2;
  const K: Kit = { m: k.m, base: k.model.base, q };
  const room = q >= 2 ? G.room : G.roomFar, lounge = q >= 2 ? G.lounge : G.loungeFar;
  const ground = (x: number, z: number) => k.groundY(CENTRE[0] + x, CENTRE[1] + z) - K.base;
  let shift = 0;

  for (const ring of k.model.masses[3].poly) for (const e of edgesOf(ring)) {
    const A = local(e.a), C = local(e.b), w = new Wall(K, A, C, e.nx, e.nz), [mx, mz] = [(A[0] + C[0]) / 2, (A[1] + C[1]) / 2];
    let n = 0, half = 0;
    if (near(Math.abs(mz), OUT_Z)) { n = 17; half = 8.5; }
    else if (near(Math.abs(mx), FACE_X)) { n = 6; half = 3; }
    else if (near(Math.abs(mz), COURT_Z)) { n = 9; half = 4.5; }
    else if (near(Math.abs(mx), COURT_X)) { n = 4; half = 2; }
    if (n) {
      const [a, c] = e.nz ? w.span(-b(half), mz, b(half), mz) : w.span(mx, -b(half), mx, b(half));
      w.use(BRICK).front(0, a, SOFFIT, DECK); w.front(c, w.len, SOFFIT, DECK);
      shift += 7;
      let y = SOFFIT;
      for (let i = 0; i < 3; i++) {
        const s = sillAt(i);
        w.clad(a, c, y, s);
        w.ribbon(room, a, n, s, shift + i * 23);
        y = s + WIN_H;
      }
      w.use(FRAME).front(a, c, y, DECK);
      if (q >= 2) w.use(FRAME).box(a, c, SOFFIT - 0.04, SOFFIT + 0.04, -0.02, 0.04);
      if (n === 17 && mz > 0 && Math.abs(mz) > 20) w.name('SNYDER HALL', w.s(b(0.5), mz), SOFFIT + 0.28);
      if (n === 6 && mx > 0) w.name('SNYDER HALL', w.s(mx, -b(0.5)), SOFFIT + 0.28);
      continue;
    }
    if (near(mz, -T1) && mx > END_X) {
      const a = 0.3, c = 1.3, g = q >= 2 ? G.stair : G.stairFar;
      w.use(BRICK).front(0, a, SOFFIT, DECK); w.front(c, w.len, SOFFIT, DECK);
      let y = SOFFIT;
      for (let i = 0; i < 3; i++) {
        const s = 3.6 + i * STOREY, top = s + 2.3;
        w.use(i ? CLAD : BRICK).front(a, c, y, s);
        const o = q >= 2 ? -DEPTH : 0;
        w.glass(g, a, c, s, top, o, a, s - g.sill, 1.0, i);
        if (q >= 2) {
          w.use(FRAME).reveal(a, c, s, top, o, 0);
          w.rail(s + 1.15, 0.05, a, c, o, o + 0.04);
          w.front(a, a + 0.05, s, top, o + 0.04); w.front(c - 0.05, c, s, top, o + 0.04);
        }
        y = top;
      }
      w.use(BRICK).front(a, c, y, DECK);
      continue;
    }
    w.use(BRICK).front(0, w.len, SOFFIT, DECK);
    if (near(Math.abs(mx), END_X)) w.vent(w.s(mx, Math.sign(mz) * 16.4), 5.6, 0.6, 0.5);
  }
  coping(K, k);

  for (let i = 0; i < 3; i++) for (const e of edgesOf(k.model.masses[i].poly[0])) {
    const A = local(e.a), C = local(e.b), w = new Wall(K, A, C, e.nx, e.nz), [mx, mz] = [(A[0] + C[0]) / 2, (A[1] + C[1]) / 2];
    const gr = K.base;
    const doors = ENTRIES.filter((d) => d.out[0] * e.nx + d.out[1] * e.nz > 0.9 && Math.abs((d.at[0] - A[0]) * e.nx + (d.at[1] - A[1]) * e.nz) < 0.05)
      .map((d) => ({ d, s: w.s(...d.at) })).filter((d) => d.s > 0 && d.s < w.len);
    type Hole = { a: number; c: number; y0: number; y1: number };
    const holes: Hole[] = [];
    const under = near(mz, NORTH_Z) || near(mz, -COURT_Z) ? PLINTH : BRICK;
    const row = (x0: number, x1: number, tall: boolean) => {
      const pier = (x: number) => (Math.abs(x) === 1.5 ? b(x) + Math.sign(x) * 0.6 : b(x));
      const [a, c] = w.span(pier(x0), mz, pier(x1), mz), n = Math.round(x1 - x0), g = tall ? lounge : room, s = tall ? 0.6 : 1.1;
      holes.push({ a, c, y0: s, y1: s + g.h });
      shift += 5;
      if (tall) w.lounge(g, a, n, s, shift); else w.ribbon(g, a, n, s, shift, true, (c - a) / n);
    };
    if (near(mz, OUT_Z)) { if (mx > 0) row(1.5, 8.5, false); else row(-8.5, -1.5, false); }
    else if (near(mz, COURT_Z)) { if (mx > 0) row(1.5, 4.5, false); else row(-4.5, -1.5, false); }
    else if (near(mz, -COURT_Z)) row(-4.5, 4.5, true);
    else if (near(mz, NORTH_Z)) row(-5.5, 8.5, true);
    for (const { d, s } of doors) {
      const y = ground(d.at[0] + d.out[0] * 0.5, d.at[1] + d.out[1] * 0.5) + (d.service ? 0 : PAVE);
      const yy = Math.min(y, SOFFIT - 2.3);
      if (q >= 2) holes.push({ a: s - 0.96, c: s + 0.96, y0: yy - 0.3, y1: yy + 2.26 });
      w.door(G.door, s, yy, !!d.service, under);
    }
    skin(w, under, gr, holes, under === BRICK && (near(mz, OUT_Z) || near(mz, COURT_Z)));
    if (near(Math.abs(mx), VEST_X)) w.vent(w.len / 2, 1.9, 0.8, 0.6);
    if (near(mz, NORTH_Z)) w.vent(w.s(b(-7.5), mz), 1.6, 1.0, 0.7);
  }

  const slab = (x0: number, z0: number, x1: number, z1: number, y: number, d: number, ao = 1) => {
    const l = 0.5 + 0.5 * ao, P = [[x0, z0], [x0, z1], [x1, z1], [x1, z0]].map(([x, z]) => K.m.v(CENTRE[0] + x, K.base + y, CENTRE[1] + z, 0, d * l, 0, x, z));
    if (d > 0) K.m.q(P[0], P[1], P[2], P[3]); else K.m.q(P[3], P[2], P[1], P[0]);
  };
  for (const [x0, z0, x1, z1] of PAVED) {
    K.m.paint(SOFFIT_C); slab(x0, z0, x1, z1, SOFFIT - 0.03, -1, 0.85);
    if (q === 0) continue;
    K.m.paint(PAVING);
    const nx = Math.max(1, Math.round((x1 - x0) / 1.83)), nz = Math.max(1, Math.round((z1 - z0) / 1.83)), step = q >= 2 ? 1 : 3;
    const idx: number[][] = [];
    const cols = Math.ceil(nx / step), rows = Math.ceil(nz / step);
    for (let i = 0; i <= cols; i++) { idx.push([]); for (let j = 0; j <= rows; j++) { const x = x0 + ((x1 - x0) * i) / cols, z = z0 + ((z1 - z0) * j) / rows; idx[i].push(K.m.v(CENTRE[0] + x, K.base + ground(x, z) + PAVE, CENTRE[1] + z, 0, 0.95, 0, x, z)); } }
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) K.m.q(idx[i][j], idx[i][j + 1], idx[i + 1][j + 1], idx[i + 1][j]);
    if (q >= 2) {
      K.m.paint({ c: 0x77746d, s: SURF.plain });
      const joint = (ax: number, az: number, cx: number, cz: number) => {
        const n = Math.max(1, Math.round(Math.hypot(cx - ax, cz - az) / 1.83)), ox = ax === cx ? 0.012 : 0, oz = az === cz ? 0.012 : 0;
        for (let t = 0; t < n; t++) {
          const p = (u: number, s: number) => { const x = ax + ((cx - ax) * u) / n + ox * s, z = az + ((cz - az) * u) / n + oz * s; return K.m.v(CENTRE[0] + x, K.base + ground(x, z) + PAVE + 0.012, CENTRE[1] + z, 0, 1, 0, x, z); };
          if (ox) K.m.q(p(t, -1), p(t + 1, -1), p(t + 1, 1), p(t, 1)); else K.m.q(p(t, 1), p(t + 1, 1), p(t + 1, -1), p(t, -1));
        }
      };
      for (let i = 1; i < nx; i++) { const x = x0 + ((x1 - x0) * i) / nx; joint(x, z0, x, z1); }
      for (let j = 1; j < nz; j++) { const z = z0 + ((z1 - z0) * j) / nz; joint(x0, z, x1, z); }
    }
  }
  if (q >= 1) for (const [A, C, nx, nz] of [[[-PASS_X, OUT_Z], [PASS_X, OUT_Z], 0, 1], [[-PASS_X, COURT_Z], [PASS_X, COURT_Z], 0, -1], [[-b(8.5), -OUT_Z], [b(8.5), -OUT_Z], 0, -1],
    ...[-1, 1].flatMap((s) => [[[s * FACE_X, -T0], [s * FACE_X, T0], s, 0], [[s * COURT_X, -VEST_Z], [s * COURT_X, VEST_Z], -s, 0]])] as [XZ, XZ, number, number][]) {
    const w = new Wall(K, A, C, nx, nz), n = Math.ceil(w.len / 1.83);
    w.use(PAVING);
    const g = (s: number) => k.groundY(w.e.a[0] + w.e.tx * s, w.e.a[1] + w.e.tz * s) - K.base;
    for (let i = 0; i < n; i++) {
      const a = (i * w.len) / n, c = ((i + 1) * w.len) / n, ga = g(a) + PAVE, gc = g(c) + PAVE;
      K.m.q(w.v(a, ga - 0.12, 0.4, 0, 1, 0.3), w.v(c, gc - 0.12, 0.4, 0, 1, 0.3), w.v(c, gc, 0, 0, 1, 0.3), w.v(a, ga, 0, 0, 1, 0.3));
    }
  }
  const seg = [4, 8, 10, 16][q];
  for (const [x, z] of COLUMNS) {
    if (q === 0 && z < -20) continue;
    K.m.paint(COLUMN);
    const y = K.base, g = y + ground(x, z);
    shaft(K.m, CENTRE[0] + x, CENTRE[1] + z, 0.21, seg, q >= 2 ? [[g - 0.4, 0.5], [g + 0.5, 0.95], [y + SOFFIT - 0.6, 0.9], [y + SOFFIT, 0.55]] : [[y - 0.6, 0.9], [y + SOFFIT, 0.9]]);
  }
  if (q >= 1) {
    const lamps: XZ[] = [[0, 12.8], [0, 16.4], [0, 20], [-3.66, 15.3], [3.66, 15.3]];
    for (const s of [-1, 1]) for (const [x, z] of [[22, -1.8], [22, 1.8], [25.44, -4.6], [25.44, 4.6], [25.6, 0], [29.8, -5.5], [29.8, -1.8], [29.8, 1.8], [29.8, 5.5]]) lamps.push([s * x, z]);
    for (const [x, z] of lamps) {
      const o = 0.24, i = 0.19, y = SOFFIT - 0.06;
      K.m.paint(INK);
      if (q >= 2) K.m.box(CENTRE[0] + x, K.base + y, CENTRE[1] + z, 2 * o, 0.04, 2 * o, 1, 0, 3);
      slab(x - o, z - o, x + o, z - i, y, -1); slab(x - o, z + i, x + o, z + o, y, -1);
      slab(x - o, z - i, x - i, z + i, y, -1); slab(x + i, z - i, x + o, z + i, y, -1);
      K.m.paint(LAMP); slab(x - i, z - i, x + i, z + i, y, -1);
    }
  }
  if (q >= 2) for (const [x, z0, z1] of RAILS) {
    K.m.paint(BRONZE);
    const X = CENTRE[0] + x, P = (z: number, h: number): [number, number, number] => [X, K.base + ground(x, z) + h, CENTRE[1] + z];
    K.m.beam(P(z0, 0.9), P(z1, 0.9), 0.045); K.m.beam(P(z0, 0.5), P(z1, 0.5), 0.035);
    const n = Math.ceil((z1 - z0) / 1.6);
    for (let i = 0; i <= n; i++) { const z = z0 + ((z1 - z0) * i) / n; K.m.beam(P(z, 0), P(z, 0.9), 0.045); }
  }
  roof(K);
}

const RAILS: [number, number, number][] = [[3.75, 18.6, 22.0], [4.0, 10.6, 13.6]];

function skin(w: Wall, f: Surf, gr: number, holes: { a: number; c: number; y0: number; y1: number }[], cheeks: boolean) {
  w.use(f, gr);
  const xs = [...new Set([0, w.len, ...holes.flatMap((h) => [h.a, h.c]).map((x) => Math.max(0, Math.min(w.len, x)))])].sort((p, r) => p - r);
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], c = xs[i + 1], mid = (a + c) / 2;
    if (c - a < 1e-3) continue;
    let y = FOOT;
    for (const h of holes.filter((h) => h.a < mid && h.c > mid).sort((p, r) => p.y0 - r.y0)) {
      w.use(f, gr).front(a, c, y, h.y0);
      y = Math.max(y, h.y1);
      if (cheeks) { w.use(FRAME, gr).front(a, c, y, SOFFIT); y = SOFFIT; }
    }
    w.use(f, gr).front(a, c, y, SOFFIT);
  }
}

function coping(K: Kit, k: MassSite) {
  const m = K.m, y0 = K.base + DECK - 0.05, y1 = K.base + CROWN;
  for (const ring of k.model.masses[3].poly) {
    m.paint(FRAME);
    if (K.q >= 2) m.sweep(ring, [[0, y0], [0.06, y0], [0.06, y0 + 0.12], [0.04, y0 + 0.14], [0.04, y0 + 0.26], [0.06, y0 + 0.28], [0.06, y1], [-0.3, y1]]);
    else m.sweep(ring, [[0.05, y0], [0.05, y1], [-0.3, y1]]);
    const inner = offsetRing(ring, -0.3);
    m.paint({ c: 0x5a5a5c, s: SURF.membrane });
    for (const e of edgesOf([...inner].reverse())) m.wall(e, 0, e.len, K.base + DECK, y1, 0, 0);
  }
}

function roof(K: Kit) {
  const m = K.m, y = K.base + DECK, X = CENTRE[0], Z = CENTRE[1];
  m.paint(BRICK).box(X - b(8.25), y, Z - b(4.35), 2.6, 1.7, 2.8);
  m.paint(FRAME).box(X - b(8.25), y + 1.7, Z - b(4.35), 2.75, 0.12, 2.95, 1, 0, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = X + sx * 21.8, z = Z + sz * 10.5;
    m.paint(AC).box(x, y, z - sz * 0.6, 1.3, 1.1, 1.5);
    m.box(x + sx * 0.2, y, z + sz * 1.0, 1.0, 0.8, 1.1);
    if (K.q < 2) continue;
    m.paint(LOUVER).box(x, y + 0.25, z - sz * 0.6, 1.34, 0.6, 1.1, 1, 0, 3);
    m.paint(GRILLE).cyl(x, y + 1.1, z - sz * 0.6, 0.4, 0.4, 0.06, 10);
    m.paint(ALU).box(x + sx * 1.6, y, z + sz * 1.0, 2.0, 0.45, 0.5);
    m.box(x + sx * 2.6, y, z + sz * 2.0, 0.5, 0.45, 2.5);
  }
  if (K.q >= 2) {
    m.paint({ c: 0x6b6a66, s: SURF.concrete });
    for (let i = 0; i < 26; i++) m.box(X - 2 + i * 1.2, y, Z - 17, 0.6, 0.04, 0.6);
    m.paint(ALU);
    for (const [x, z] of [[-12, -16], [8, -15], [-14, 16], [10, 17], [-26, 2], [26, -3]]) m.cyl(X + x, y, Z + z, 0.12, 0.12, 0.5, 6);
  }
}

function collide(k: MassSite) {
  if (k.index !== 0) return;
  const m = k.m, y = k.model.base;
  for (const [x, z] of COLUMNS) m.box(CENTRE[0] + x, y - 0.5, CENTRE[1] + z, 0.4, SOFFIT + 0.5, 0.4, 1, 0, 3);
  for (const [x, z0, z1] of RAILS) m.box(CENTRE[0] + x, y - 0.3, CENTRE[1] + (z0 + z1) / 2, 0.08, 1.4, z1 - z0);
}

export default { id: 'osm:relation/1956136', arrange, draw, collide } satisfies Site;
