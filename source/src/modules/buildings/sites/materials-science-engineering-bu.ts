
import { yawFromDir } from '../../../core/geo.ts';
import { bare, fitOf } from '../fixes/foellinger-kit.ts';
import { seatStoop, stoop, stoopHead } from './_materials-science-engineering-bu-stoops.ts';
import { course } from '../realism/brickwork-ornament.ts';
import { claim } from '../realism/mf-craft-entry2-hook.ts';
import { SURF, cloneStyle, pt2, type City, type Door, type Edge, type MassSite, type Model, type Reg, type Site, type Surf, type Wall, type Win } from './_api.ts';
import { garland, rosette } from './_materials-science-engineering-bu-carving.ts';
import { FRONT_HALF, FRONT_LEAVES, FRONT_PITCH, SERVICE_LEAF, SIDE_LEAVES, VESTIBULE, VEST_HALF, VEST_LEAF, VEST_TOP, approach, mainFront, serviceDoor, serviceLeaves, sideDoor, urn, vestibuleDoor, vestibuleLamp, type Approach } from './_materials-science-engineering-bu-doors.ts';
import { ASHLAR, BRICK, EAVE, JOINT, LIME, NO, Pen, SLATE, WHITE, centres, erase, hash, joints, layBrick, outside, paint, shortenStep, weather, winOf, type Arch, type Worn, type Erasure, type Q2, type Rect, type Row, type Span } from './_materials-science-engineering-bu-kit.ts';
import { dormer, eave, plant, plantHouse, plantSolid, stackDormer, vent, type Eave } from './_materials-science-engineering-bu-roof.ts';

const PL = 1.35, GH = 2.5, ARCH = 0.58, BELT = 5.0, FH = 2.7, F3 = 9.45, W = 1.35;
const CORNICE = 13.5, DROP = 0.42, BAY_OUT = 0.5, BAY_HALF = 3.0;
const TW = 1.0, TP = 1.15, TH = TP + TW / 2;
const JACK = 0.025;
const PLINTH = 0.09;
const FLOOR = 0.66, REAR_PITCH = 2.9, PALE = paint(0xc4c6c2);
const VEST = 8;
const REAR_SHIFT = -0.35;
const soffit = (top: number) => top - DROP - 0.32;

type Kind = 'front' | 'pav' | 'side' | 'rear' | 'court' | 'annex' | 'plain' | 'pent';
interface Group { rows: Row[]; strip: boolean }
interface Elev {
  w: Wall; kind: Kind; top: number; groups: Group[]; attic: Row[];
    gaps: Span[]; beltGaps: Span[];
  doors: { d: Door; hw: number; top: number; own?: boolean }[];
  main?: Door; side?: { d: Door; rows: Row[]; attic: Row; top: number; belt: number; hw: number };
  cartouches: number[]; pipes: number[];
}
interface Plan { elevs: Elev[][]; eaves: Eave[][]; rear?: Approach }
const plans = new WeakMap<Model, Plan>();

const facing = (e: Edge) => (e.nz > 0.9 ? 'S' : e.nz < -0.9 ? 'N' : e.nx > 0.9 ? 'E' : 'W');

function arrange(city: City, m: Model, reg: Reg) {
  if (m.masses.length !== 9) return;
  layBrick();
  const ids = new Map<string, number>();
  let count = 0;
  const id = (w: Win) => { const key = JSON.stringify(w); let i = ids.get(key); if (i === undefined) ids.set(key, (i = city.addStyle(w))); return i; };
  const row = (c: number, n: number, pitch: number, y: number, win: Win, wall: Surf = BRICK): Row => ({ a: c - (n * pitch) / 2, n, bw: pitch, y, win, id: id(win), wall, k: (count++ * 7) % 20 });
  const lay = (w: Wall, r: Row) => {
    const fit = fitOf(w), y0 = m.base + r.y - r.win.sill, y1 = y0 + r.win.floorH, s0 = r.a, s1 = r.a + r.n * r.bw;
    fit.cuts.push({ s0, s1, y0, y1 });
    fit.panels.push({ src: {}, index: r.k, s0, s1, y0, y1, wall: r.wall, glass: r.win.glass, depth: 0, win: r.win, id: r.id, rows: 1, n: r.n, bw: r.bw, a: r.a, base: y0, pattern: 'punched', blank: false });
    return r;
  };
  const G = winOf(W, GH, { recess: 0.14 }), U = winOf(W, FH, { recess: 0.22 }), A = winOf(1.15, 0.95, { rows: 1, trimBits: 0, recess: 0.15, lit: 0.35 });
  m.columns = [];
  const plan: Plan = { elevs: [], eaves: [] };

  m.masses.forEach((q, i) => {
    const d = m.detail![i], top = q.y1 - m.base, st = cloneStyle(d.style);
    bare(st);
    st.wall = { ...BRICK }; st.trim = { ...LIME }; st.plinth = { ...ASHLAR };
    st.plinthH = 0; st.cornice = 0; st.bands = false; st.trimGiven = false;
    st.feat = new Set(['no_sign', 'no_clutter', 'no_chimney']);
    if (d.roof.shape !== 'flat') st.roof = { ...SLATE };
    reg(d, st);
    d.style = st; d.elements = [];
    d.roof = { ...d.roof, eaves: [] };
    const elevs: Elev[] = [], eaves: Eave[] = [];
    plan.elevs.push(elevs); plan.eaves.push(eaves);

    for (const w of d.walls) {
      w.style = st; w.fit = undefined; w.bays = undefined;
      const e = w.e, L = e.len, dir = facing(e), rear = (i === 4 || i === VEST) && dir === 'N';
      const doors = m.doors!.filter((o) => o.wall === w).map((o) => {
        if (!rear) return o;
        claim(o, { draw() {} });
        return Object.assign(o, { s: i === 4 ? L / 2 + REAR_SHIFT + REAR_PITCH / 2 : o.s, rise: m.base + FLOOR - o.ground, h: i === VEST ? VESTIBULE.h : 2.2, ramp: false });
      });
      const E: Elev = { w, kind: 'plain', top, groups: [], attic: [], gaps: [], beltGaps: [], doors: [], cartouches: [], pipes: [] };
      elevs.push(E);
      const f3 = i === 4 ? F3 + 0.4 : F3;
      const group = (c: number, n: number, pitch: number, strip: boolean, ground = true) => {
        const g: Group = { rows: [], strip };
        if (ground) {
          let run: number[] = [];
          const flush = () => {
            if (!run.length) return;
            const mid = (run[0] + run[run.length - 1]) / 2;
            g.rows.push(lay(w, row(mid, run.length, rear && i === 4 && run.length === 1 ? 1.8 : pitch, PL, G))); run = [];
          };
          for (let j = 0; j < n; j++) {
            const x = c + (j - (n - 1) / 2) * pitch, o = doors.find((o) => Math.abs(o.s - x) < o.w / 2 + W / 2 + 0.3);
            if (o) { flush(); if (!E.doors.some((t) => t.d === o) && o.w < 2.5) E.doors.push({ d: o, hw: Math.max(o.w, W) / 2, top: Math.max(PL + GH, o.ground + o.rise - m.base + o.h) }); } else run.push(x);
          }
          flush();
        }
        if (top > 10) g.rows.push(lay(w, row(c, n, pitch, BELT, U)), lay(w, row(c, n, pitch, f3, U)));
        E.groups.push(g);
        return g;
      };
      const even = (s0: number, s1: number, n: number, margin: number, strip = false) => { const p = (s1 - s0 - 2 * margin) / n; return group((s0 + s1) / 2, n, p, strip); };
      const eaveOn = (s0: number, s1: number, x0: number, x1: number) => eaves.push({ e, s0, s1, x0, x1, y: top, drop: DROP, over: 1.0 });

      if (i === 0) {
        if (dir === 'S') {
          E.kind = 'front';
          const o = doors[0], c = o.s, half = FRONT_PITCH * 1.5;
          E.main = o; E.gaps.push([c - FRONT_HALF, c + FRONT_HALF]); E.beltGaps.push([c - FRONT_HALF, c + FRONT_HALF]);
          even(0.3, c - half, 5, 0, true); group(c, 3, FRONT_PITCH, true, false); even(c + half, L, 4, 0, true);
          eaveOn(0, L, 0, 0);
        } else if (dir === 'N') { E.kind = 'court'; group(14.6, 7, 3.1, false, false); eaveOn(2.6, 26.1, 0, 0); }
      } else if (i === 1 || i === 2) {
        const west = i === 1;
        if (dir === 'S') {
          E.kind = 'pav';
          group(L / 2, 3, 3.0, true);
          E.attic.push(lay(w, row(L / 2, 5, 1.6, CORNICE + 0.3, A, LIME)));
          E.cartouches.push(1.45, L - 1.45);
          eaveOn(0, L, 1, 1);
        } else if (dir === (west ? 'W' : 'E')) {
          E.kind = 'side';
          seatStoop(city, m, doors[0], doors[0].w / 2 + 0.15);
          const o = doors[0], c = o.s, dt = stoopHead(m, o), belt = Math.max(5.5, dt + 1.1);
          E.gaps.push([c - BAY_HALF, c + BAY_HALF]); E.beltGaps.push([c - BAY_HALF, c + BAY_HALF]);
          const lo = winOf(TW, Math.round(Math.min(FH, 8.45 - belt) * 100) / 100, {}), hi = winOf(TW, FH);
          E.side = { d: o, hw: o.w / 2 + 0.15, top: dt, belt, rows: [row(c, 3, TP, belt, lo), row(c, 3, TP, F3 + 0.35, hi)], attic: row(c, 3, 1.6, CORNICE + 0.3, A, LIME) };
          for (const [s0, s1] of [[0, c - BAY_HALF], [c + BAY_HALF, L]]) {
            const len = s1 - s0, p = Math.min(3.0, (len - 1.6) / 2), outerLeft = s0 === 0;
            const mid = outerLeft ? s1 - 0.2 - p : s0 + 0.2 + p;
            group(mid, 2, p, true);
            E.attic.push(lay(w, row(mid, 2, p, CORNICE + 0.3, A, LIME)));
            if (len - 2 * p > 1.7) E.cartouches.push(outerLeft ? 1.05 : L - 1.05);
          }
          eaveOn(0, L, 1, 1);
        } else if (dir === (west ? 'E' : 'W')) {
          if (west) eaveOn(0, 1, 1, 0); else eaveOn(L - 1, L, 0, 1);
        } else if (west) eaveOn(L - 1.2, L, 0, 1);
        else if (w.runs.length === 1) {
          const jog = e.a[0] - Math.max(...m.masses[4].poly[0].map((p) => p[0])), r = w.runs[0];
          if (jog > 0.02 && jog < 1) w.runs = [{ ...r, s1: jog, hide: -Infinity, own: false, clear: 20 }, { ...r, s0: jog }];
        }
      } else if (i === 3) {
        if (dir === 'N') { E.kind = 'rear'; even(1.6, L, 4, 0.9); eaveOn(0, L, 1, 1); E.pipes.push(L - 0.5); }
        else if (dir === 'W') { E.kind = 'rear'; even(0, L, 6, 0.6); eaveOn(0, L, 1, 0); E.pipes.push(0.5, L - 0.45); }
        else if (dir === 'E') { E.kind = 'court'; group(8.5, 5, 3.1, false, false); eaveOn(0.5, L, 0, 1); }
      } else if (i === 4) {
        if (dir === 'N') {
          E.kind = 'rear';
          group(L / 2 + REAR_SHIFT, 4, REAR_PITCH, false); eaveOn(0, L, 1, 1); E.pipes.push(0.5);
          const V = m.masses[VEST].poly[0];
          plan.rear = { e, c: L / 2 + REAR_SHIFT + REAR_PITCH / 2, end: e.a[0] - Math.max(...m.masses[6].poly[0].map((p) => p[0])), y: FLOOR, run: 11, vest: e.a[0] - Math.max(...V.map((p) => p[0])), front: e.a[1] - Math.min(...V.map((p) => p[1])) };
        } else if (dir === 'E') { E.kind = 'rear'; even(0, L, 5, 0.8); eaveOn(0, L, 0, 1); E.pipes.push(0.45, L - 0.5); }
        else if (dir === 'W') { E.kind = 'court'; group(9.3, 6, 2.8, false, false); eaveOn(0, L - 0.5, 1, 0); }
      } else if (i === 6) {
        if (dir === 'N') { E.kind = 'annex'; group(doors[0].s - 8.1, 6, 3.24, false); }
        else if (dir === 'W') { E.kind = 'annex'; even(0, L, 3, 1.0); }
        else if (dir === 'E') { E.kind = 'annex'; even(4.2, L, 2, 0.6); }
      } else if (i === VEST) {
        if (dir === 'N' && doors[0]) {
          E.kind = 'annex';
          fitOf(w).cuts.push({ s0: doors[0].s - VEST_HALF, s1: doors[0].s + VEST_HALF, y0: m.base + FLOOR, y1: m.base + FLOOR + VEST_TOP });
        } else if (dir === 'E') { E.kind = 'annex'; E.groups.push({ rows: [lay(w, row(L / 2 - 0.1, 1, 1.6, PL, winOf(1.1, GH, { recess: 0.14 })))], strip: false }); }
      } else if (i === 7) {
        E.kind = 'pent';
        if (dir === 'N') {
          const P = { cols: 2, rows: 3, trimBits: 0, lit: 0.2, base: undefined };
          E.attic.push(lay(w, row(3.9, 3, 1.9, 16.9, winOf(1.0, 1.7, P))), lay(w, row(L - 1.3, 1, 1.6, 17.4, winOf(0.8, 1.5, P))));
        }
      }
      for (const o of doors) if (o.w < 2.5 && !E.doors.some((t) => t.d === o)) E.doors.push({ d: o, hw: o.w / 2 + 0.05, top: o.ground + o.rise - m.base + o.h + 0.05 });
      for (const t of E.doors) {
        if (rear) Object.assign(t, { own: true, hw: Math.max(t.d.w, W) / 2, top: PL + GH });
        if (i === VEST) Object.assign(t, { hw: VEST_HALF, top: FLOOR + VEST_TOP });
        E.gaps.push([t.d.s - t.hw, t.d.s + t.hw]);
      }
    }
  });
  declareDoors(m, plan);
  plans.set(m, plan);
}

function declareDoors(m: Model, plan: Plan) {
  const put = (o: Door, id: string, out: number, size: { width: number; height: number; leaves: number; offsets?: number[] }, leaf: string, material: string, color: number, hinge: -1 | 1 = -1) => {
    const e = o.wall.e, { width, height, leaves, offsets } = size;
    const record = m.doors!.find((q) => q.src === o.src) ?? o;
    record.declared = { id, at: pt2(e, o.s, out), y: o.ground + o.rise, yaw: yawFromDir(e.nx, e.nz), width, height, leaves, ...(offsets && { offsets }), leaf, material, color, hinge };
  };
  plan.elevs.forEach((elevs, i) => {
    for (const E of elevs) {
      if (E.main) put(E.main, 'x0', FRONT_LEAVES.out, { ...FRONT_LEAVES, leaves: 2 }, 'glazed_wood', 'wood', FRONT_LEAVES.color);
      if (E.side) put(E.side.d, i === 2 ? 'x1' : 'x2', SIDE_LEAVES.out, { ...SIDE_LEAVES, leaves: 2 }, 'glazed_wood', 'painted', SIDE_LEAVES.color);
      for (const t of E.doors) {
        if (i === VEST) put(t.d, 'x3', -VESTIBULE.inset, { width: VESTIBULE.w, height: VESTIBULE.h, leaves: 1 }, 'glazed_wood', 'painted', VEST_LEAF.c, 1);
        else put(t.d, i === 4 ? 'x4' : i === 6 ? 'x5' : 'x6', serviceLeaves(t.d, t.hw).out, serviceLeaves(t.d, t.hw), 'metal', 'painted', (t.own ? PALE : SERVICE_LEAF).c);
      }
    }
  });
}


const beltProf = (y: number, x = 0): Q2[] => [[0, y - 0.58], [x + 0.1, y - 0.58], [x + 0.1, y - 0.44], [x + 0.16, y - 0.38], [x + 0.16, y - 0.24], [x + 0.24, y - 0.16], [x + 0.24, y - 0.03], [0, y + 0.01]];
const plinthProf = (x = 0): Q2[] => [[x + PLINTH, -2.5], [x + PLINTH, PL - 0.2], [x + 0.14, PL - 0.17], [x + 0.14, PL - 0.06], [0, PL]];
const corniceProf = (x = 0): Q2[] => { const y = CORNICE; return [[0, y - 0.75], [x + 0.16, y - 0.75], [x + 0.16, y - 0.42], [x + 0.24, y - 0.34], [x + 0.42, y - 0.24], [x + 0.42, y - 0.06], [0, y]]; };
const friezeProf = (top: number): Q2[] => { const y = soffit(top) - 0.28; return [[0, y - 0.62], [0.1, y - 0.62], [0.1, y - 0.5], [0.14, y - 0.46], [0.14, y - 0.2], [0.2, y - 0.16], [0.2, y + 0.05], [0, y + 0.05]]; };

const plainFrieze = (top: number): Q2[] => { const y = soffit(top) - 0.28; return [[0, y - 0.4], [0.08, y - 0.4], [0.08, y - 0.14], [0.14, y - 0.1], [0.14, y + 0.05], [0, y + 0.05]]; };

function around(k: MassSite, elevs: Elev[], prof: Q2[], surf: Surf, gapsOf: (E: Elev) => Span[] = () => [], unit = 1.4) {
  const b = k.model.base, y = prof[prof.length - 1][1] - 0.1;
  const open = elevs.map((E) => {
    const L = E.w.e.len;
    const seen = E.w.runs.filter((r) => r.hide - b < y - 0.3 && (r.clear > 0.6 || r.hide > -Infinity)).map((r): Span => [r.s0, r.s1]);
    const keep = seen.flatMap(([p, q]) => outside(p, q, gapsOf(E)));
    return outside(0, L, keep);
  });
  const skip = (i: number) => open[i].length === 1 && open[i][0][1] - open[i][0][0] > elevs[i].w.e.len - 0.01;
  let top = 0; for (const q of prof) top = Math.max(top, q[0]);
  const y0 = prof[0][1], y1 = prof[prof.length - 1][1];
  if (k.lod >= 2) {
    elevs.forEach((E, i) => { const P = new Pen(k, E.w.e).on(surf); for (const [p, q] of outside(0, E.w.e.len, open[i])) P.front(p, q, Math.max(y0, -1), y1, 0.12); });
    return;
  }
  const rich = k.lod === 0 && k.fine && k.index < 3;
  const P: Q2[] = rich ? prof : prof[0][0] ? [[top, y0], [top, y1 - 0.04], [0, y1]] : [[0, y0], [top, y0], [top, y1 - 0.04], [0, y1]];
  course(k.m, k.mass.poly[0], P.map(([o, h]): Q2 => [o, h + b]), surf, skip, (i) => open[i].map(([p, q]): Span => [p / elevs[i].w.e.len, q / elevs[i].w.e.len]), k.gr, unit);
}


function capital(P: Pen, s: number, hw: number, y: number) {
  if (P.far) return;
  const h = Math.min(hw, 0.55) + 0.06;
  P.on(LIME, 1.02);
  if (!P.near) { P.front(s - h, s + h, y - 0.4, y, 0.22); return; }
  if (!P.fine) {
    P.box(s - h - 0.04, s + h + 0.04, y - 0.28, y, 0.28, NO.top);
    P.box(s - h + 0.05, s + h - 0.05, y - 0.4, y - 0.28, 0.19, NO.top);
    P.box(s - 0.14, s + 0.14, y - 0.58, y - 0.14, 0.3, NO.top);
    return;
  }
  P.cut(s - h - 0.04, s + h + 0.04, y - 0.14, y + 0.04, 0.3, NO.top);
  P.box(s - h, s + h, y - 0.28, y - 0.14, 0.24, NO.top);
  P.box(s - h + 0.05, s + h - 0.05, y - 0.4, y - 0.28, 0.19, NO.top);
  P.cut(s - 0.14, s + 0.14, y - 0.52, y - 0.14, 0.28, NO.top);
  P.on(LIME, 0.9).front(s - 0.08, s + 0.08, y - 0.44, y - 0.22, 0.29);
  P.on(LIME).box(s - 0.1, s - 0.03, y - 0.62, y - 0.52, 0.22, NO.top); P.box(s + 0.03, s + 0.1, y - 0.62, y - 0.52, 0.22, NO.top);
}

function tablet(P: Pen, s: number, y: number) {
  if (P.far) return;
  P.on(LIME);
  if (!P.near) { P.front(s - 0.24, s + 0.24, y - 0.5, y, 0.2); return; }
  P.cut(s - 0.24, s + 0.24, y - 0.5, y, 0.2, NO.top);
  P.on(LIME, 0.88).front(s - 0.14, s + 0.14, y - 0.4, y - 0.1, 0.21);
  if (P.fine) P.on(LIME, 1.05).dome(s, y - 0.25, 0.1, 0.1, 0.06, 0.21, 8, 2);
}

function cartouche(P: Pen, s: number, y: number) {
  P.on(LIME);
  const t = y - 0.12, f = y - 1.75;
  if (!P.near) { P.front(s - 0.62, s + 0.62, f, y, P.far ? 0.26 : 0.2); return; }
  P.cut(s - 0.62, s + 0.62, f, y, 0.2, NO.top, 0, 0.02);
  P.box(s - 0.74, s + 0.74, t - 0.3, y, 0.24, NO.top);
  P.box(s - 0.7, s + 0.7, f - 0.08, f + 0.12, 0.23, NO.top);
  const keep = P.o0; P.o0 = keep + 0.2;
  if (P.fine) P.on(LIME, 1.04).frame(s - 0.3, s + 0.3, f + 0.26, t - 0.5, 0.08, 0.05);
  else { P.on(LIME, 0.86).rim(s - 0.3, s + 0.3, f + 0.26, t - 0.5, 0.08, 0.01); P.on(LIME).front(s - 0.3, s + 0.3, f + 0.26, t - 0.5, 0.02); }
  for (const d of [-1, 1]) {
    garland(P, s + d * 0.5, f + 0.3, t - 0.45, 0.18, 0);
    P.box(s + d * 0.42 - 0.09, s + d * 0.42 + 0.09, f - 0.26, f - 0.08, 0.0, NO.top, -0.2);
  }
  P.o0 = keep;
  const n = P.fine ? 10 : 8, disc = Array.from({ length: n }, (_, i): Q2 => [s + Math.cos((i / n) * 2 * Math.PI) * 0.23, t - 0.28 + Math.sin((i / n) * 2 * Math.PI) * 0.23]);
  P.on(LIME, P.fine ? 1.02 : 0.84);
  if (P.fine) P.prism(disc, 0.28, 0.2, 0); else P.flat(disc, 0.26);
  rosette(P, s, t - 0.28, 0.18, P.fine ? 0.28 : 0.26);
  P.on(LIME).prism([[s - 0.12, f - 0.3], [s + 0.12, f - 0.3], [s + 0.24, f - 0.08], [s - 0.24, f - 0.08]], 0.2, 0, 0);
}

function spandrel(P: Pen, c: number, hw: number, a: number, b: number, laid: boolean) {
  const arch = Math.min(0.46, (b - a) * 0.32), top = b - 0.14;
  P.jack(c, hw, a, arch, 0.15, 0.03, laid);
  const room = top - (a + arch), h = Math.min(0.62, room - 0.24), y0 = a + arch + (room - h) / 2;
  P.panel(c, hw - 0.06, y0, y0 + h, true, laid);
}

function dress(P: Pen, g: Group, acs: number, seed: number, laid: boolean, south = laid) {
  if (P.far) return;
  const up = g.rows.filter((r) => r.y >= BELT - 0.01);
  for (const r of g.rows) {
    const hw = r.win.w / 2, ground = r.y < BELT - 0.01, back = P.seat(r.win);
    for (const c of centres(r)) {
      if (ground) P.jack(c, hw, r.y + r.win.h, ARCH, 0.3, JACK, south);
      else {
        if (back < 0 && !P.plain) P.on(LIME).lid(c - hw, c + hw, r.y + 0.01, back, 0, 1, 0.8, 1);
        const ext = g.strip ? 0.16 : 0.1;
        if (r.y > BELT + 1) P.sill(c - hw - ext, c + hw + ext, r.y);
      }
      const v = hash(c, r.y, seed);
      if (v < acs) P.ac(c, hw, r.y, r.win.h, r.win, !ground && hash(c, r.y, seed + 1) < 0.85, hash(r.y, c, seed + 2));
    }
  }
  if (up.length < 2) return;
  const [lo, hi] = up, a = lo.y + lo.win.h, b = hi.y - 0.13, hw = lo.win.w / 2;
  for (const c of centres(lo)) {
    if (g.strip) spandrel(P, c, hw, a, b, laid);
    else if (P.near) {
      P.soldiers(c - hw - 0.05, c + hw + 0.05, a, a + 0.28, 0.02);
      P.panel(c, hw - 0.1, b - 0.75, b - 0.2, false);
    }
  }
}

function piers(P: Pen, E: Elev, s0: number, s1: number, head: number, wrap0: boolean, wrap1: boolean) {
  if (P.far) return;
  const strips: Span[] = E.groups.flatMap((g) => { const r = g.rows[g.rows.length - 1]; return centres(r).map((c): Span => [c - r.win.w / 2 - 0.16, c + r.win.w / 2 + 0.16]); }).filter(([p, q]) => p >= s0 && q <= s1).sort((x, y) => x[0] - y[0]);
  for (const [p, q] of outside(s0, s1, strips)) {
    const l = wrap0 && p < 0.01, r = wrap1 && q > E.w.e.len - 0.01;
    P.on(BRICK).box(l ? p - 0.12 : p, r ? q + 0.12 : q, BELT, head, 0.12, NO.top | NO.bottom | (l ? NO.left : 0) | (r ? NO.right : 0));
  }
  strips.forEach(([p, q], i) => {
    const next = strips[i + 1];
    if (E.kind === 'front') {
      if (next) capital(P, (q + next[0]) / 2, (next[0] - q) / 2, head);
    } else if (next) tablet(P, (q + next[0]) / 2, head);
  });
}

function mullions(P: Pen, r: Row, y1: number) {
  if (!P.near) return;
  const gap = (r.bw - r.win.w) / 2;
  for (let i = 0; i <= r.n; i++) { const x = r.a + i * r.bw, h = Math.min(0.14, gap - 0.04); P.on(LIME, 1.03).F.slab(x - h, x + h, CORNICE + P.base, y1 + P.base, 0.07, NO.top | NO.bottom); }
}

function attic(P: Pen, r: Row, s0: number, s1: number, top: number) {
  if (P.far) return;
  const a = r.a, b = r.a + r.n * r.bw, y1 = soffit(top) - 0.2;
  for (const [p, q] of [[s0 + 0.5, a - 0.3], [b + 0.3, s1 - 0.5]]) {
    if (q - p < 1.0) continue;
    P.on(LIME).box(p, q, CORNICE, y1 + 0.2, 0.03, NO.bottom | NO.top);
    const mid = (p + q) / 2, hw = Math.min(1.0, (q - p) / 2 - 0.22), v0 = r.y - 0.02, v1 = r.y + r.win.h + 0.02, t = 0.2;
    if (hw < 0.4) continue;
    P.o0 += 0.03;
    P.on(BRICK).front(mid - hw, mid + hw, v0, v1, 0.012);
    P.on(LIME, 1.02).box(mid - hw + t, mid + hw - t, v0 + t, v1 - t, 0.04);
    if (P.fine) P.on(LIME, 1.04).frame(mid - hw, mid + hw, v0, v1, 0.09, 0.05);
    P.o0 -= 0.03;
  }
  mullions(P, r, y1 + 0.2);
}

function sideBay(k: MassSite, E: Elev) {
  const B = E.side!, c = B.d.s, s0 = c - BAY_HALF, s1 = c + BAY_HALF, y = B.d.ground + B.d.rise - k.model.base, head = CORNICE - 0.75, lid = soffit(E.top);
  const P = new Pen(k, E.w.e, BAY_OUT), hole: Rect = { s0: c - B.hw, s1: c + B.hw, y0: -2.5, y1: B.top };
  const sw = TH + 0.16;
  if (P.far) {
    P.on(BRICK).front(s0, s1, -1, lid, 0);
    P.cheek(s0, -1, lid, -BAY_OUT, 0, -1); P.cheek(s1, -1, lid, -BAY_OUT, 0, 1);
    for (const r of [...B.rows, B.attic]) P.glass(r.a + 0.1, r.a + r.bw * r.n - 0.1, r.y, r.y + r.win.h, 0.1, 0xe8e6de, 3, 1, 0.4);
    P.on(LIME).box(s0, s1, B.belt - 0.58, B.belt, 0.1); P.box(s0, s1, head, CORNICE, 0.1);
    sideDoor(P, c, y, B.hw, B.top, BAY_OUT);
    stoop(k, B.d);
    return;
  }
  P.glazed(s0, s1, -2.5, CORNICE, B.rows, BRICK, [hole]);
  P.glazed(s0, s1, CORNICE, lid + 0.1, [B.attic], LIME);
  P.on(BRICK).cheek(s0, -2.5, CORNICE, -BAY_OUT, 0, -1, 0.75, 0.95); P.cheek(s1, -2.5, CORNICE, -BAY_OUT, 0, 1, 0.75, 0.95);
  P.on(LIME).cheek(s0, CORNICE, lid + 0.1, -BAY_OUT, 0, -1); P.cheek(s1, CORNICE, lid + 0.1, -BAY_OUT, 0, 1);
  P.rusticate(s0, s1, PL, B.belt - 0.58, [{ s0: c - B.hw - 0.36, s1: c + B.hw + 0.36, y0: -3, y1: B.top + 0.36 }], [], true, true);
  const W0 = new Pen(k, E.w.e), wrap = (prof: Q2[], surf: Surf, a: number, b: number) => {
    const Q = prof.map(([o, h]): Q2 => [o || prof[0][0] ? o + BAY_OUT : 0, h]);
    const x = Math.max(...prof.map((q) => q[0])) * 0.6;
    W0.on(surf, 1, k.fine && !k.lod ? joints(JOINT.stone, 1.5) : 0);
    W0.run(a - (a === s0 ? x : 0), b + (b === s1 ? x : 0), Q, 3);
  };
  wrap(plinthProf(), ASHLAR, s0, c - B.hw - 0.4); wrap(plinthProf(), ASHLAR, c + B.hw + 0.4, s1);
  wrap(beltProf(B.belt), LIME, s0, s1); wrap(corniceProf(), LIME, s0, s1);
  sideDoor(P, c, y, B.hw, B.top, BAY_OUT);
  stoop(k, B.d);
  const [lo, hi] = B.rows;
  for (const r of B.rows) {
    const back = P.seat(r.win), y1 = r.y + r.win.h, face = back < 0 ? Math.min(-0.02, back + 0.07) : 0.03;
    if (back < 0) P.on(LIME).lid(c - TH, c + TH, r.y + 0.012, back, 0, 1, 0.8, 1);
    P.on(WHITE);
    for (const d of [-1, 1]) P.box(c + (d * TP) / 2 - 0.1, c + (d * TP) / 2 + 0.1, r.y, y1, 0.02, NO.top | NO.bottom, Math.min(back, 0));
    const ty = y1 - Math.min(0.62, r.win.h * 0.24);
    for (const x of centres(r)) P.box(x - TW / 2, x + TW / 2, ty - 0.05, ty + 0.05, face, NO.left | NO.right, Math.min(back, 0));
  }
  P.sill(c - TH - 0.16, c + TH + 0.16, hi.y);
  spandrel(P, c, TH, lo.y + lo.win.h, hi.y - 0.13, false);
  P.on(BRICK).box(s0 - 0.1, c - sw, B.belt, head, 0.1, NO.top | NO.bottom, -BAY_OUT); P.box(c + sw, s1 + 0.1, B.belt, head, 0.1, NO.top | NO.bottom, -BAY_OUT);
  mullions(P, B.attic, lid);
}

function worn(elevs: Elev[], y: number, seed: number): Worn[] {
  return elevs.filter((E) => E.groups.length && E.kind !== 'court').map((E) => {
    const drips: number[] = [];
    for (const g of E.groups) for (const r of g.rows) if (Math.abs(r.y - y) < 0.01) for (const c of centres(r)) {
      drips.push(c - W / 2 - 0.05, c + W / 2 + 0.05);
      if (hash(c, y, seed) < 0.5) drips.push(c + (hash(c, y, 2) - 0.5) * 0.6);
    }
    return { e: E.w.e, drips, seed: seed + E.w.i };
  });
}

function draw(k: MassSite) {
  const plan = plans.get(k.model);
  if (!plan) return;
  const elevs = plan.elevs[k.index], i = k.index, b = k.model.base, top = k.mass.y1 - b;
  if (!elevs) return;
  const gone: Erasure[] = [];
  for (const E of elevs) {
    const e = E.w.e, cut = (s0: number, s1: number, y0: number, y1: number, o1 = 0.4, o0 = -0.02) => gone.push({ e, s0, s1, y0, y1, o0, o1 });
    if (E.main && k.lod < 2) shortenStep(k.m, e, E.main.s, E.main.ground + E.main.rise, FRONT_HALF + 0.04);
    if (E.main) cut(E.main.s - 4.2, E.main.s + 4.7, E.main.ground + E.main.rise - 0.005, E.main.ground + E.main.rise + 3.9);
    if (E.side) {
      const o = E.side.d;
      cut(o.s - 1.5, o.s + 1.95, o.ground + o.rise - 0.005, o.ground + o.rise + 4.1);
      for (const s of [o.s - o.w / 2 - 0.3, o.s + o.w / 2 + 0.3]) cut(s - 0.08, s + 0.08, o.ground, o.ground + o.rise + 1, 8, 0.02);
    }
    for (const { d, own } of E.doors) {
      if (own) continue;
      cut(d.s - d.w / 2 - 0.2, d.s + d.w / 2 + 0.2, d.ground + d.rise - 0.005, d.ground + d.rise + d.h + 0.2);
      cut(d.s + d.w / 2 + 0.3, d.s + d.w / 2 + 0.6, d.ground + d.rise + 1.7, d.ground + d.rise + 2.3);
    }
  }
  erase(k.m, gone);

  if (k.lod < 2 && (i === 4 || i === 6 || i === VEST)) {
    k.m.paint(BRICK);
    for (const E of elevs) {
      const e = E.w.e, dir = facing(e), face = (s0: number, s1: number, y0 = -1) => k.m.wall(e, s0, s1, b + y0, b + top - 0.1, s0, 0, -0.4);
      if (i === 4 && dir !== 'S') face(0.2, e.len - 0.2);
      else if (i === 6 && dir === 'E') face(0.2, e.len - 0.2);
      else if (i === VEST && dir === 'E') face(0.2, e.len - 0.2);
      else if (i === VEST && E.doors[0]) face(0.2, e.len - 0.2, FLOOR + VEST_TOP);
    }
  }
  if (k.mass.grounded) {
    const aged = k.lod === 0 && k.fine && k.close && i < 3;
    const course1 = (prof: Q2[], surf: Surf, gaps: ((E: Elev) => Span[]) | undefined, y: number, deep: number) => {
      const i0 = k.m.ni;
      around(k, elevs, prof, surf, gaps);
      if (aged) weather(k.m, i0, worn(elevs, y, i * 13 + Math.round(y)), b + prof[prof.length - 1][1], b + Math.max(prof[0][1], 0.4), surf === ASHLAR ? 0 : 1.4, deep);
    };
    course1(plinthProf(), ASHLAR, (E) => E.gaps, PL, 0.4);
    if (i !== 5) course1(beltProf(BELT), LIME, (E) => E.beltGaps, BELT, 0.5);
    if (i === 1 || i === 2) course1(corniceProf(), LIME, (E) => E.beltGaps, CORNICE + 0.3, 0.3);
    else if (i === 0) course1(friezeProf(top), LIME, undefined, F3, 0.3);
    else if (i < 5) around(k, elevs, plainFrieze(top), LIME);
    else if (i === 6 || i === VEST) around(k, elevs, [[0, k.top - b - 0.16], [0.06, k.top - b - 0.16], [0.06, k.top - b + 0.03], [-0.32, k.top - b + 0.03]], LIME);
  }
  for (const E of elevs) {
    const street = E.kind === 'front' || E.kind === 'pav' || E.kind === 'side';
    const P = new Pen(k, E.w.e, 0, !street), L = E.w.e.len;
    const arches: Arch[] = [];
    for (const t of E.doors) {
      if (i === VEST) { vestibuleDoor(P, t.d.s, FLOOR); vestibuleLamp(P, L - 0.22, FLOOR + VEST_TOP - 0.1); } else serviceDoor(P, t.d, t.hw, t.top, t.own ? PALE : undefined);
      if (E.kind === 'plain' || t.top > PL + GH + 0.05) continue;
      const splay = Math.max(0, Math.min(0.3, Math.min(t.d.s, L - t.d.s) - t.hw - 0.1));
      P.jack(t.d.s, t.hw, t.top, ARCH, splay, JACK); arches.push({ s: t.d.s, hw: t.hw, y: t.top, h: ARCH, splay });
    }
    if (E.kind === 'pent' && !P.far) {
      for (const r of E.attic) for (const c of centres(r)) P.sill(c - r.win.w / 2 - 0.1, c + r.win.w / 2 + 0.1, r.y);
      const e = E.w.e;
      if (Math.abs(e.nx) > 0.9) { const s = (96 - e.a[0]) * e.tx + (-371 - e.a[1]) * e.tz; P.on(paint(0x4c4a48, SURF.louver)).front(s - 0.6, s + 0.6, 18.0, 18.8, 0.02); }
    }
    if (E.kind === 'plain' || E.kind === 'pent') continue;
    if (i === VEST && !E.doors.length) vestibuleLamp(P, L - 0.3, FLOOR + VEST_TOP - 0.1);
    if (!P.far) for (const s of E.pipes) {
      const [x, z] = pt2(E.w.e, s, 0.4), y0 = k.groundY(x, z) - b + 0.2, y1 = soffit(E.top);
      P.on(EAVE);
      if (P.near) P.box(s - 0.045, s + 0.045, y0, y1, 0.28, NO.top | NO.bottom, 0.15); else P.front(s - 0.045, s + 0.045, y0, y1, 0.28);
    }
    const holes: Rect[] = E.gaps.filter(([s0]) => !E.doors.some((t) => t.d.s - t.hw === s0)).map(([s0, s1]) => ({ s0, s1, y0: -3, y1: 9 }));
    for (const t of E.doors) { const a = t.d.s - t.hw, c = t.d.s + t.hw; holes.push({ s0: a < 0.4 ? -1 : a, s1: L - c < 0.4 ? L + 1 : c, y0: -3, y1: t.top }); }
    for (const g of E.groups) for (const r of g.rows) if (r.y < BELT) for (const c of centres(r)) {
      holes.push({ s0: c - r.win.w / 2, s1: c + r.win.w / 2, y0: r.y - 0.1, y1: r.y + GH });
      arches.push({ s: c, hw: r.win.w / 2, y: r.y + GH, h: ARCH, splay: 0.3 });
    }
    for (const r of E.w.runs) if (r.hide === -Infinity && r.clear > 1) P.rusticate(r.s0, r.s1, PL, BELT - 0.58, holes, arches, r.s0 < 0.01 && i !== 0 && !(i === VEST && E.doors.length === 0), r.s1 > L - 0.01 && i !== 0 && !(i === VEST && E.doors.length));
    const head = i === 1 || i === 2 ? CORNICE - 0.75 : soffit(top) - 0.9;
    const acs = E.kind === 'front' ? 0.4 : E.kind === 'court' || i === VEST ? 0 : E.kind === 'annex' ? 0.1 : 0.25;
    for (const g of E.groups) dress(P, g, acs, i * 7 + E.w.i, E.kind === 'front', E.kind !== 'side');
    if (E.kind === 'front') { piers(P, E, 0, L, head, false, false); mainFront(P, E.main!.s, E.main!.ground + E.main!.rise - b, BELT + 0.12); for (const d of [-1, 1]) urn(P, E.main!.s, d, E.main!.ground - b); }
    if (E.kind === 'pav') { piers(P, E, 0, L, head, true, true); attic(P, E.attic[0], 0, L, top); }
    if (E.side) {
      const c = E.side.d.s;
      piers(P, E, 0, c - BAY_HALF, head, true, false); piers(P, E, c + BAY_HALF, L, head, false, true);
      attic(P, E.attic[0], 0, c - BAY_HALF + 0.3, top); attic(P, E.attic[1], c + BAY_HALF - 0.3, L, top);
      sideBay(k, E);
    }
    for (const s of E.cartouches) cartouche(P, s, head);
  }
  for (const E of plan.eaves[i]) eave(k, E);
  if (i === 4 && plan.rear) approach(k, plan.rear);
  const on = (dir: string) => elevs.find((E) => facing(E.w.e) === dir)!.w.e;
  if (i === 0) {
    const c = elevs.find((E) => E.main)!.main!.s;
    for (const d of [-8.6, 0, 7.6]) dormer(k, on('S'), c + d, 4.0, 1.1, 1.5, 3, true);
    vent(k, 85, -366.55, 1.1); vent(k, 104, -366.55, 1.1);
  } else if (i === 1) vent(k, 72.25, -366.3);
  else if (i === 2) vent(k, 114.65, -366.3);
  else if (i === 3) {
    dormer(k, on('W'), 10.6, 8, 1.8, 1.5, 6, false); dormer(k, on('N'), 7.45, 4.8, 1.8, 1.4, 4, false);
    for (const z of [-384.6, -386.25, -387.9]) vent(k, 74.05, z);
  } else if (i === 4) {
    stackDormer(k, on('N'), on('N').len / 2); plantHouse(k, on('W'), 6.6, 16.4);
    vent(k, 112.95, -387.2, 1.1); vent(k, 112.95, -382.5, 1.1);
  }
  else if (i === 5) plant(k);
}

function collide(k: MassSite) {
  if (k.index === 5 && plans.has(k.model)) plantSolid(k);
  const rear = plans.get(k.model)?.rear;
  if (k.index === 4 && rear) approach(k, rear);
  for (const E of plans.get(k.model)?.elevs[k.index] ?? []) {
    if (!E.side) continue;
    const { d } = E.side, hw = d.w / 2, y = k.model.base;
    k.m.ebox(E.w.e, d.s - BAY_HALF, d.s - hw, y - 2, y + 14, 0, BAY_OUT, 3);
    k.m.ebox(E.w.e, d.s + hw, d.s + BAY_HALF, y - 2, y + 14, 0, BAY_OUT, 3);
    stoop(k, d);
  }
}

export default { id: 'osm:way/137624124', noPosters: true, arrange, draw, collide } satisfies Site;
