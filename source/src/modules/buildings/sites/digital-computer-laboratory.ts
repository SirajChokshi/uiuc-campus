
import { isConvex } from '../poly.ts';
import { craftDoor, hideGeneratedDoor } from '../realism/mf-craft-doors.ts';
import * as Garage from '../realism/mf-craft-garage.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import * as Parts from '../realism/mf-parts.ts';
import { SiteKit } from '../realism/mf-site-kit.ts';
import { MODE, SURF, TRIM, at, pt2, type City, type Door, type MassSite, type MeshBuf, type Model, type P3, type Reg, type Site, type Surf } from './_api.ts';
import { Layout, NO, Pen, S, along, dim, each, edge, fitOf, hash, heightOn, notices, off, outside, reader, type Elev, type Q2, type Span } from './_digital-computer-laboratory-kit.ts';

const DARK = S(0x343b44), NAVY = S(0x3a4556), ALU = S(0x8b96a3), LEAF = S(0xa3acb6);
const PANEL = S(0x8a97a6), JOINT = S(0x56606b), COURT = S(0x1c1f22), FIN = S(0x4a5056), FRAME = S(0x3c444d);
const GRILLE = S(0x686d72), CONC = S(0xa8a194, SURF.concrete), SOIL = S(0x6f6252, SURF.concrete), VAULT = S(0xa9b0b6, SURF.seam);
const CLAD = S(0x8f9aa5), MEMBRANE = S(0x3c3d40, SURF.membrane), INFILL = 4.2;
const UNIT = S(0xb4b6b3, SURF.metal), UNITD = S(0x5d6163, SURF.louver), GLOW = S(0xffd6a0, SURF.lamp);

const VX0 = 9.45, VX1 = 111.7, VZ0 = -616.05, VZ1 = -610.55, VZM = (VZ0 + VZ1) / 2, EAVE = 13.3;
const PAIRS = { west: -613.8, east: -614.1, aside: 1.05, width: 1.8 };
const EAST = { recess: 3.9, sill: 1.65, height: 2.3 }, JAMB = 0.06;
const W = 2.25, H = 2.15, Y2 = 4.9, PITCH = 4.15, GW = 1.05, GH = 1.2, GY = 1.0;

const plans = new WeakMap<Model, Layout>();
interface VaultEnd { lights?: unknown; kit?: { sheet?: { id: number; s0: number; s1: number; cols: number; foot: number; top: [number, number][]; gaps: { s0: number; s1: number; y0: number; y1: number }[] } } }

function arrange(city: City, m: Model, reg: Reg) {
  if (m.masses.length !== 3 || m.masses.some((q, i) => q.part !== i)) return;
  const L = new Layout(city, m, reg, m.detail![0].style.win);
  const brick = { ...m.detail![0].style.wall };
  const prof: Q2[] = Array.from({ length: 13 }, (_, i): Q2 => { const t = (i / 12) * Math.PI; return [-2.75 * Math.cos(t), EAVE + 1.9 * Math.sin(t)]; });

  for (const g of (m.detail![2].gables ?? []) as VaultEnd[]) {
    const sh = g.kit?.sheet;
    if (sh) g.kit = { ...g.kit, sheet: { ...sh, id: 0, s1: sh.s0, cols: 1, gaps: [], top: sh.top.map(([s]): [number, number] => [s, sh.foot]) } };
    else g.lights = undefined;
  }

  for (const i of [0, 1]) L.restyle(i, (st) => { st.wall = { ...brick }; st.trim = S(0x4a4f55); st.trimGiven = true; if (i) st.deck = { ...MEMBRANE }; });
  L.restyle(2, (st) => { st.wall = { ...NAVY }; st.roof = { ...VAULT }; st.trim = { ...NAVY }; });

  const look = { frame: 0x3c444d, frameW: 0.13, glass: 0x3a4c62 };
  const up = L.win(W, H, { ...look, floorH: PITCH, sill: 0.3, recess: 0.4 });
  const tall = L.win(1.85, 2.3, { ...look, floorH: PITCH, sill: 0.3, recess: 0.4 });
  const low = L.win(GW, GH, { ...look, frameW: 0.1, floorH: GH + 0.2, sill: 0.1, recess: 0.25, lit: 0.35 });
  const ribbon = (E: Elev, c: number, w: number, y: number, wall?: Surf) => {
    const n = Math.max(2, Math.round(w / 1.15)), bw = Math.round((w / n) * 100) / 100;
    E.grid(c, n, bw, y, 1, L.win(bw, 1.7, { mode: MODE.ribbon, deep: false, floorH: 2.1, sill: 0.2, recess: 0.15, frame: 0x8d9296, frameW: 0.06, lit: 0.35 }), wall);
  };

  const group = (E: Elev, c: number, n: number, pitch: number, rows = 2, ground = true, y = Y2, win = up) => {
    const bw = pitch;
    E.grid(c, n, bw, y, rows, win);
    if (ground) E.row(Array.from({ length: n }, (_, i) => c + (i - (n - 1) / 2) * bw), bw, GY, low);
  };

  const main = L.walls(0);
  const courts: Elev[] = [];
  for (const E of main) {
    const [x, z] = E.mid, len = E.len, gaps: Span[] = [...E.doorGaps(0.14)];
    let mainDoor: Door | undefined;
    let banded = true;
    const inCourt = z > -607 && z < -598.5 && x > 20 && x < 92;
    if (inCourt && E.dir === 'S' && z < -604) {
      courts.push(E);
      courtBack(L, E);
      continue;
    }
    if (inCourt && (E.dir === 'E' || E.dir === 'W')) { courtSide(L, E); continue; }
    if (E.dir === 'W' && x < 10) {
      const [a, b] = E.span(VZ0, VZ1), p0 = a - 3.7;
      gaps.push([p0, b + 0.3]);
      entry(L, E, a, b, prof, [p0, a]);
      mainDoor = E.doors[0];
      group(E, (b + len) / 2 + 0.1, 3, 3.3);
      const run = p0 - 1.5, step = run / 3;
      for (let i = 0; i < 3; i++) group(E, 0.75 + step * (i + 0.5), 3, 2.9, 2, true, Y2, tall);
    } else if (E.dir === 'E' && Math.abs(x - 111.75) < 0.5) {
      const [a, b] = E.span(VZ0, VZ1);
      entry(L, E, Math.max(0, a), b, prof, [b, b + 2.6], true);
      gaps.push([0, b + 2.6]);
      mainDoor = E.doors[0];
    } else if (E.dir === 'S' && z > -600) {
      if (len < 15) group(E, len / 2, 2, 4.4);
      else { group(E, 7.6, 3, 3.3); group(E, 19.6, 3, 3.3); }
    } else if (E.dir === 'E' && x > 117) {
      if (len < 15) group(E, len / 2, 3, 3.2);
      else { group(E, len * 0.27, 3, 3.2); group(E, len * 0.73, 3, 3.2); }
    } else if (x > 111 && len < 7) {
      banded = false;
    } else if (E.dir === 'N' && x > 90) {
      group(E, len / 2, 6, 4.3);
    } else if (E.dir === 'N' && x < 25) {
      group(E, len / 2, 3, 4.3);
    } else if (E.dir === 'W' && Math.abs(x - 89.55) < 0.3) {
      E.coat(0, len, 0, E.crown, CLAD);
      continue;
    } else {
      for (const [s0, s1, y] of E.runs()) if (y > 5) clad(L, E, s0, s1, y, E.dir === 'N' && z > -618);
      banded = E.runs().some((r) => r[2] < 1) && len > 4;
    }
    for (const o of E.doors) if (o !== mainDoor) serviceDoor(L, E, o);
    dress(L, E, brick, gaps, banded);
  }

  for (const E of L.walls(1)) {
    const len = E.len, dock = E.dir === 'N' && E.mid[1] > -640;
    if (dock) {
      const w = len - 0.8, skin = S(0x8b9096);
      E.coat(0, len, 0, 5.2, skin); E.coat(0, len, 7.3, E.crown, skin);
      E.coat(0, 0.45, 5.2, 7.3, skin); E.coat(len - 0.45, len, 5.2, 7.3, skin);
      ribbon(E, len / 2, w, 5.4, skin);
      loadingDock(L, E);
    } else {
      const n = Math.max(1, Math.round(len / 11.6)), pitch = len / n, w = pitch - 2.6;
      for (let i = 0; i < n; i++) {
        const c = (i + 0.5) * pitch;
        ribbon(E, c, w, 5.3);
        for (const [a, b] of outside(c - w / 2, c + w / 2, E.doorGaps(0.8))) if (b - a >= 2) ribbon(E, (a + b) / 2, b - a, 1.2);
      }
    }
    for (const o of E.doors) serviceDoor(L, E, o);
    dress(L, E, brick, E.doorGaps(0.14), false);
  }

  for (const E of courts) {
    crossVault(L, E.mid[0], E.mid[1] - 0.45, prof);
    crossVault(L, E.mid[0], VZ0 - 0.35, prof, true);
    if (filled(E.mid[0])) infill(L, E);
  }
  vaultDressing(L, courts.map((E) => E.mid[0]), prof);
  roofPlant(L);
  monument(L, 36.5, -592.6);
  plans.set(m, L);
}


function clad(L: Layout, E: Elev, s0: number, s1: number, y: number, posts: boolean) {
  E.coat(s0, s1, y - 0.3, E.crown, CLAD);
  if (!posts) return;
  L.on(E.i, (k) => {
    if (k.lod > 1) return;
    const P = new Pen(k, E.e);
    P.on(DARK);
    for (const w of E.d.walls) {
      const x = (w.e.a[0] + w.e.b[0]) / 2, z = w.e.a[1];
      if (w.e.nz < 0.9 || z > -604 || z < -607) continue;
      for (const d of [-2.6, 2.6]) { const c = E.s(x + d); if (c > s0 && c < s1) P.bar(c - 0.12, c + 0.12, y, E.crown, 0.08); }
    }
  });
}

function dress(L: Layout, E: Elev, brick: Surf, gaps: Span[], banded: boolean) {
  const runs = E.runs().filter((r) => r[2] < 1);
  if (!runs.length && !E.grids.length) return;
  const ws = E.d.walls, n = ws.length, prev = ws[(E.w.i + n - 1) % n].e, next = ws[(E.w.i + 1) % n].e;
  const out0 = isConvex(prev, E.e), out1 = isConvex(E.e, next);
  const lows: Span[] = [];
  for (const g of E.grids) if (g.y < 3) each(g, (c) => lows.push([c - g.win.w / 2 - 0.02, c + g.win.w / 2 + 0.02]));
  const lowY = E.grids.find((g) => g.y < 3);
  const foot = Math.min(...runs.map((r) => Math.min(E.ground(r[0] + 0.2), E.ground(r[1] - 0.2))), 0);
  L.on(E.i, (k) => {
    if (k.lod > 1) return;
    const P = new Pen(k, E.e);
    for (const [s0, s1] of runs) {
      for (const [a, b] of outside(s0, s1, gaps)) {
        const l = a < 0.01 && out0, r = b > E.len - 0.01 && out1;
        const A = l ? a - 0.04 : a, B = r ? b + 0.04 : b;
        if (!P.near) { P.on(CONC).run(A, B, [[0.04, foot - 0.6], [0.04, 0.26], [0, 0.3]], (l ? 0 : 1) | (r ? 0 : 2)); continue; }
        const n = Math.max(1, Math.round((B - A) / (P.close ? 0.9 : 3))), F = P.on(CONC).F, Y = P.b, clean = F.col;
        let prev = 0;
        for (let i = 0; i <= n; i++) {
          const u = A + ((B - A) * i) / n, g = Math.max(-0.12, Math.min(0.1, E.ground(u, 0.3))), h1 = hash(u, E.w.i), h2 = hash(u, 3);
          const lo = Math.min(0.17, g + 0.07 + h1 * 0.07), mid = Math.min(0.235, lo + 0.08 + h2 * 0.08);
          F.col = SOIL.c;
          const v = F.v(u, Y + foot - 0.6, 0.04, 0, 0, 1, 0.8);
          F.v(u, Y + lo, 0.04, 0, 0, 1, 0.95 + h2 * 0.2);
          F.col = clean;
          F.v(u, Y + mid, 0.04, 0, 0, 1, 0.78 + h1 * 0.12); F.v(u, Y + 0.26, 0.04, 0, 0, 1, 0.92 + h2 * 0.08);
          if (i) for (let j = 0; j < 3; j++) P.m.q(prev + j, v + j, v + j + 1, prev + j + 1);
          prev = v;
        }
        P.on(CONC).run(A, B, [[0.04, 0.26], [0, 0.3]], 0);
        if (!l) P.cheek(A, foot - 0.6, 0.26, 0, 0.04, -1);
        if (!r) P.cheek(B, foot - 0.6, 0.26, 0, 0.04, 1);
      }
      if (!banded) continue;
      if (P.near) for (const [a, b] of outside(s0, s1, gaps.filter(([u, v]) => v - u > 3))) P.on(brick, 0.62).front(a, b, E.crown - 0.55, E.crown - 0.49, 0.015);
      for (let y = 0.55; y < 3.0; y += 0.4) {
        const cut = lowY && y > lowY.y - 0.12 && y < lowY.y + lowY.win.h + 0.2 ? [...gaps, ...lows] : gaps;
        for (const [a, b] of outside(s0, s1, cut)) {
          if (P.close) {
            P.on(brick, 0.6).front(a, b, y, y + 0.07, 0.012);
            P.on(brick, 1.03).run(a, b, [[0, y + 0.07], [0.025, y + 0.075], [0.025, y + 0.14], [0, y + 0.15]], 0);
          } else if (P.near) P.on(brick, 0.7).front(a, b, y, y + 0.075, 0.02);
        }
      }
    }
    for (const g of E.grids) {
      if (E.i === 1) break;
      const hw = g.win.w / 2, h = g.win.h, back = P.seat(g.win), big = g.win.w > 1.5 && g.win.cols === 1;
      each(g, (c, y) => {
        const t = y + h;
        if (!P.near) {
          if (big) { P.on(DARK).front(c - hw - 0.1, c + hw + 0.1, t, t + 0.2, 0.04); P.front(c - hw - 0.06, c + hw + 0.06, y - 0.12, y, 0.04); }
          return;
        }
        P.on(DARK);
        const hh = big ? 0.2 : 0.1, d = big ? 0.14 : 0.06, ext = big ? 0.2 : 0.04, l = c - hw - ext, r = c + hw + ext;
        if (big && P.close) {
          const L0 = l + 0.05, R0 = r - 0.05;
          P.run(L0, R0, [[0, t - 0.03], [d, t - 0.03], [d, t + 0.02], [0, t + 0.02]], 0);
          P.on(DARK, 0.85).front(L0, R0, t + 0.02, t + 0.13, d * 0.6, 0.8, 0.95);
          P.on(DARK).run(L0, R0, [[0, t + 0.12], [d, t + 0.12], [d, t + 0.17], [0, t + hh]], 0);
          for (const x of [l, R0]) P.F.block(x, x + 0.05, t - 0.03 + P.b, t + hh + P.b, d + 0.008, 0.008);
        } else P.run(l, r, [[0, t - 0.02], [d, t - 0.02], [d, t + hh * 0.8], [0, t + hh]]);
        if (back < 0) P.lid(c - hw, c + hw, t - 0.02, back, 0, -1, 0.6, 0.8);
        P.run(c - hw - 0.06, c + hw + 0.06, [[0, y - 0.13], [0.07, y - 0.13], [0.07, y - 0.03], [0, y + 0.01]]);
        if (back < 0) {
          P.quad([c - hw, y + 0.05, back], [c + hw, y + 0.05, back], [c + hw, y + 0.01, 0], [c - hw, y + 0.01, 0], 0, 1, 0.2, 0.75, 1);
          const f = big ? 0.15 : 0.11, o = back + 0.09, A = c - hw, B = c + hw, lo = y + f + 0.04, hi = t - f - 0.04;
          P.on(FRAME);
          const side = (x0: number, x1: number, y0: number, y1: number, skip: number) => P.F.slab(x0, x1, y0 + P.b, y1 + P.b, o, skip, back);
          side(A, A + f, y, t, NO.left | NO.top | NO.bottom); side(B - f, B, y, t, NO.right | NO.top | NO.bottom);
          side(A + f, B - f, y, lo, NO.left | NO.right | NO.bottom); side(A + f, B - f, hi, t, NO.left | NO.right | NO.top);
          if (P.close) {
            const q = 0.035, ob = back + 0.04;
            P.on(FRAME, 0.7);
            P.F.slab(A + f, A + f + q, lo + P.b, hi + P.b, ob, NO.left | NO.top | NO.bottom, back);
            P.F.slab(B - f - q, B - f, lo + P.b, hi + P.b, ob, NO.right | NO.top | NO.bottom, back);
            P.F.slab(A + f + q, B - f - q, lo + P.b, lo + q + P.b, ob, NO.left | NO.right | NO.bottom, back);
            P.F.slab(A + f + q, B - f - q, hi - q + P.b, hi + P.b, ob, NO.left | NO.right | NO.top, back);
          }
        }
      });
    }
  });
}

function serviceDoor(L: Layout, E: Elev, o: Door) {
  const b = L.m.base, y = o.ground + o.rise - b, a = o.s - o.w / 2, c = o.s + o.w / 2, t = y + o.h;
  const hooded = E.i === 0;
  L.on(E.i, (k) => {
    if (k.lod > 1) return;
    hideGeneratedDoor(k, o, hooded ? 0.8 : 0);
    craftDoor(k, o, { kind: 'storefront', color: 0x6d7680, frame: 0x454d57, frameW: 0.08, depth: 0.14, stile: 0.11, bottom: 0.28, mid: 1.0, closer: true, keep: true, threshold: S(0x7c8086) });
    const P = new Pen(k, E.e);
    P.on(DARK).box(a - 0.14, c + 0.14, t + 0.08, t + 0.26, 0.2, 0, -0.02);
    if (c + 0.6 < E.len) reader(P, c + 0.45, y + 1.1);
  });
}

function fittings(k: MassSite) {
  if (k.lod > 1 || k.index !== 0) return;
  const K = new SiteKit(k);
  for (const { wall: w, door: d } of K.doors) {
    const [x, , z] = w.at(d.s);
    if ((x < 10 && Math.abs(z + 613.3) < 1) || (Math.abs(x - 111.8) < 0.5 && Math.abs(z + 614) < 1)) continue;
    const lo = Math.max(0.05, d.s0 - 0.3), hi = Math.min(w.length - 0.05, d.s1 + 0.3);
    Parts.canopy(w, lo, hi, d.y1 + 0.34, { depth: 0.85, thick: 0.14, surf: DARK, under: S(0x6d7278), over: true });
    if (d.s1 + 0.7 < w.length) Parts.sconce(w, d.s1 + 0.45, d.floor + 2.0, { kind: 'cylinder', size: 1.3, surf: DARK });
  }
  for (const [x, z] of [[100, -604], [108, -630], [16, -640], [16, -628]]) Parts.condenser(K, x, z);
  for (const [x, z] of [[46, -624.5], [49.5, -624.5], [53, -624.5], [63, -632], [63, -627], [66, -639]]) Parts.condenser(K, x, z);
  for (const [x, z] of [[57, -646], [54, -651], [30, -630], [80, -628]]) Parts.roofVent(K, x, z, { kind: 'mushroom' });
}


const filled = (x: number) => x > 30 && x < 80;

function courtWall(L: Layout, E: Elev, s0: number, s1: number) {
  const foot = filled(E.mid[0]) ? INFILL : 0;
  E.coat(s0, s1, foot, E.crown, COURT);
  const len = s1 - s0, n = Math.max(2, Math.round(len / 2.7)), bw = len / n, fh = 2.05, sill = 0.35, h = 1.35, rows = 6, top = rows * fh;
  const gl = L.curtain(n, bw, rows, fh, { h, sill, rows: 2, frame: 0x3b4046, frameW: 0.08, glass: 0x20252a, lit: 0.2, trimBits: TRIM.spandrel, accent: 0x22262a, trim: 0x22262a });
  L.on(E.i, (k) => {
    if (k.lod > 1) return;
    const P = new Pen(k, E.e), A = s0 > 0.01 ? s0 - 0.05 : s0, B = s1 < E.len - 0.01 ? s1 + 0.05 : s1;
    P.glass(gl, s0, s1, foot, top, 0.03, 0, foot);
    if (!foot) P.on(COURT).front(A, B, -0.8, 0, 0.03);
    P.front(A, B, top, E.crown, 0.03);
    const pitch = fh / 3;
    for (let i = 2; i * pitch < top + 0.1; i++) {
      const y = i * pitch + sill;
      if (y > E.crown - 0.3) break;
      if (y < foot + 0.3) continue;
      P.on(FIN);
      if (!P.near) { if (i % 3 === 2) P.front(s0, s1, y - 0.07, y + 0.07, 0.2); continue; }
      P.front(s0, s1, y - 0.04, y + 0.04, 0.26, 0.95, 1.1);
      P.lid(s0, s1, y - 0.04, 0.03, 0.26, -1, 0.45, 0.7);
      if (P.close) {
        P.lid(s0, s1, y + 0.04, 0.03, 0.26, 1, 0.7, 0.95);
        P.on(COURT);
        for (let j = 1; j < n; j++) P.F.slab(s0 + j * bw - 0.03, s0 + j * bw + 0.03, y - 0.14 + P.b, y - 0.04 + P.b, 0.2, NO.top, 0.03);
      }
    }
    if (!P.near) return;
    P.on(COURT);
    for (let i = 1; i < n; i++) P.bar(s0 + i * bw - 0.05, s0 + i * bw + 0.05, foot, top, 0.09, 0.03);
  });
}

function courtBack(L: Layout, E: Elev) { courtWall(L, E, 0, E.len); }

function courtSide(L: Layout, E: Elev) {
  const south0 = E.e.a[1] > E.e.b[1], ret = 0.7, s0 = south0 ? ret : 0, s1 = south0 ? E.len : E.len - ret, mouth = south0 ? 0.4 : E.len - 0.4;
  const g = E.ground(mouth, 1), brick = E.w.style.wall, j = south0 ? s0 : s1, foot = filled(E.mid[0]) ? INFILL : g - 0.5;
  courtWall(L, E, s0, s1);
  L.on(E.i, (k) => {
    if (k.lod > 1) return;
    const P = new Pen(k, E.e);
    P.on(DARK).box(j - 0.06, j + 0.06, foot, E.crown, 0.29, NO.bottom, -0.05);
    if (!P.near) return;
    const [a, b] = south0 ? [0, j - 0.06] : [j + 0.06, E.len];
    P.on(brick, 0.62);
    for (let y = 0.55; y < E.crown - 0.4; y += y < 3 ? 0.4 : 0.8) if (y > foot) P.front(a, b, y, y + 0.07, 0.015);
    if (foot < 1) { P.on(CONC).front(a, b, g - 0.6, 0.26, 0.04, 0.5, 0.95); P.run(a, b, [[0.04, 0.26], [0, 0.3]], 0); }
  });
  if (E.dir !== 'E' || filled(E.mid[0])) return;
  const other = E.d.walls.find((w) => w.e.nx < -0.9 && w.e.a[0] > E.mid[0] && w.e.a[0] < E.mid[0] + 7 && w.e.b[1] > -600);
  if (!other) return;
  const A = pt2(E.e, mouth), B = pt2(other.e, along(other.e, A[0], A[1]));
  const se = edge(A, B), span = se.len, top = g + 2.5;
  L.solid(E.i, (b) => b.ebox(se, 0, span, L.m.base + g - 0.5, L.m.base + top, -0.1, 0.1));
  L.on(E.i, (k) => {
    if (k.lod > 1) return;
    const P = new Pen(k, se), lo = g + 0.22, rows = 6, dy = (top - 0.3 - lo) / rows, D = 0.09, n = 8, bw = span / n;
    if (!P.near) {
      P.on(GRILLE);
      for (let i = 0; i <= rows; i += 2) P.front(0, span, lo + i * dy - 0.04, lo + i * dy + 0.04, 0);
      P.front(0, span, top - 0.05, top + 0.05, 0);
      for (let i = 2; i < n; i += 2) P.front(i * bw - 0.04, i * bw + 0.04, g, top, 0.01);
      return;
    }
    const seg = P.close ? 10 : 5, post = dim(GRILLE, 0.88);
    for (let i = 1; i < n; i++) P.solid(post, i * bw - 0.018, i * bw + 0.018, g - 0.3, i % 2 ? lo + rows * dy + 0.08 : top, -D, D, 1);
    for (const x of [0, span - 0.025]) {
      P.solid(post, x, x + 0.025, g - 0.3, top + 0.15, -D - 0.02, D + 0.02, 1);
      if (!P.close) continue;
      const f = x ? x - 0.015 : x + 0.025;
      for (let i = 0; i <= rows + 1; i++) for (const z of [-0.075, 0.075]) P.solid(dim(GRILLE, 1.25), f, f + 0.015, lo + i * dy + 0.12, lo + i * dy + 0.15, z - 0.015, z + 0.015);
    }
    for (let i = 0; i <= rows; i++) {
      const y = lo + i * dy;
      P.on(GRILLE).tube(0, span, y, 0.03, 0.032, seg);
      if (P.close) for (let q = 1; q < n; q++) P.solid(dim(GRILLE, 1.2), q * bw - 0.012, q * bw + 0.012, y - 0.012, y + 0.012, D, D + 0.012);
    }
    P.on(GRILLE, 1.05).tube(0, span, top, 0, 0.045, seg + 2);
    if (P.close) for (let i = 2; i < n; i += 2) P.solid(post, i * bw - 0.03, i * bw + 0.03, g - 0.3, g + 0.03, -D - 0.04, D + 0.04, 1);
    for (let i = 0; i < n; i++) for (const u of P.close ? [1 / 3, 2 / 3] : [0.5]) {
      const s = (i + u) * bw;
      if (P.close) P.solid(dim(GRILLE, 0.8), s - 0.012, s + 0.012, lo, lo + rows * dy, -0.05, -0.005, 1);
      else { P.on(GRILLE, 0.8).front(s - 0.015, s + 0.015, lo, lo + rows * dy, -0.02); P.quad([s - 0.015, lo, -0.03], [s + 0.015, lo, -0.03], [s + 0.015, lo + rows * dy, -0.03], [s - 0.015, lo + rows * dy, -0.03], 0, 0, -1, 0.8); }
    }
  });
}

function infill(L: Layout, E: Elev) {
  const ws = E.d.walls, n = ws.length, ends = [ws[(E.w.i + n - 1) % n].e, ws[(E.w.i + 1) % n].e].map((e) => (e.a[1] > e.b[1] ? e.a : e.b)).sort((p, q) => p[0] - q[0]);
  const e = edge(ends[0], ends[1]), span = e.len, depth = -off(e, E.mid[0], E.mid[1]) + 0.3, top = INFILL + 0.4, band = 3.2, grey = S(0x6a6864), b = L.m.base;
  const brick = E.w.style.wall, roof = E.w.style.deck;
  L.solid(E.i, (m) => m.ebox(e, -0.2, span + 0.2, b - 1, b + top, -depth, 0, 1));
  L.on(E.i, (k) => {
    const P = new Pen(k, e);
    k.m.paint(brick).ebox(e, -0.2, span + 0.2, b - 1, b + band, -0.3, 0, 1);
    k.m.paint(grey).ebox(e, -0.2, span + 0.2, b + band, b + top, -0.3, 0, 1);
    k.m.paint(roof).ebox(e, -0.5, span + 0.5, b + INFILL - 0.3, b + INFILL, -depth, -0.25, 1);
    P.on(S(0x4a4f55)).box(0, span, top - 0.08, top + 0.04, 0.04, 0, -0.34);
    if (P.far) return;
    P.on(CONC).run(0, span, [[0.04, -1], [0.04, 0.26], [0, 0.3]], 0);
    if (P.near) for (let y = 0.55; y < 3.0; y += 0.4) {
      P.on(brick, P.close ? 0.6 : 0.7).front(0, span, y, y + 0.07, 0.015);
      if (P.close) P.on(brick, 1.03).run(0, span, [[0, y + 0.07], [0.025, y + 0.075], [0.025, y + 0.14], [0, y + 0.15]], 0);
    }
  });
}


function entry(L: Layout, E: Elev, a: number, b: number, prof: Q2[], strip: Span, clipped = false) {
  const o = E.doors[0];
  if (!o) return;
  o.kind = 'store';
  if (clipped) { o.rise = EAST.sill - o.ground; o.h = EAST.height + 0.1; }
  const base = L.m.base, fy = o.ground + o.rise - base, dt = fy + o.h;
  const c = E.s(VZM), full0 = c - 2.75, full1 = c + 2.75, back = -0.5, J = 0.13;
  const vx = E.dir === 'W' ? VX0 : VX1, lean = Math.max(off(E.e, vx, VZ0), off(E.e, vx, VZ1)), G = Math.max(0.7, lean + 0.1);
  const head: Q2[] = prof.map(([u, y]): Q2 => [c + u, y]);
  const inner: Q2[] = prof.map(([u, y]): Q2 => [c + u * 0.955, EAVE + (y - EAVE) * 0.93]);
  const g0 = clipped ? Math.max(a, 0) + J : full0 + J, g1 = full1 - J, mid = (g0 + g1) / 2;
  E.coat(a, b, 0, E.crown, JOINT);
  fitOf(E.w).crossings.push([a, b]);
  const ceil = dt + 0.45, T = ceil + 1.0, fh = (EAVE - T) / 4, lite = clipped ? 0.4 : 0.45, l0 = g0 + lite, l1 = g1 - lite;
  const gl = L.curtain(1, 12, 1, 18, { frame: 0x59616b, frameW: 0.01, glass: 0x3a4e68, lit: 0.95, lift: 0.6 });
  const distant = { frame: 0x7f8a97, frameW: 0.1, glass: 0x3a4e68, lit: 0.95, lift: 0.6 }, wide = (l1 - l0) / 2;
  const fWide = L.curtain(2, wide, 4, fh, distant), fEdge = L.curtain(1, lite, 4, fh, distant), fLow = L.curtain(4, wide / 2, 1, T - ceil, distant);
  const fCap = L.curtain(2, wide, 1, 4, distant), fCapE = L.curtain(1, lite, 1, 4, distant);
  const [p0, p1] = strip;
  E.coat(p0, p1, 0, E.crown, JOINT);
  const ground = Math.min(E.ground(c, 0.5), 0);
  const pairs = E.s(clipped ? PAIRS.east : PAIRS.west), reach = PAIRS.aside + PAIRS.width / 2 + 0.07;
  const R = clipped ? pairs - EAST.recess / 2 : g0, Q = clipped ? pairs + EAST.recess / 2 : Math.max(g1, pairs + reach), count = 2;
  const bury = clipped ? JAMB : 0;
  o.s = pairs; o.w = clipped ? EAST.recess : 4 * PAIRS.aside;

  L.on(E.i, (k) => {
    const P = new Pen(k, E.e), U = g0 - 2, V = fy - 1;
    const glass = (x0: number, x1: number, y0: number, y1: number) => P.glass(gl, x0, x1, y0, y1, G, x0 - U, y0 - V);
    const cap: Q2[] = inner.filter(([s]) => s >= g0 - 1e-3);
    if (cap[0][0] > g0 + 1e-3) cap.unshift([g0, EAVE], [g0, heightOn(inner, g0)]);
    const shaded = !P.close && !P.far;
    if (shaded) {
      P.glass(fWide, l0, l1, T, EAVE, G); P.glass(fEdge, g0, l0, T, EAVE, G); P.glass(fEdge, l1, g1, T, EAVE, G);
      P.glass(fLow, l0, l1, ceil, T, G); P.glass(fCapE, g0, l0, ceil, T, G); P.glass(fCapE, l1, g1, ceil, T, G);
      const cut = (x0: number, x1: number): Q2[] => [[x0, EAVE], [x1, EAVE], [x1, heightOn(inner, x1)], ...cap.filter(([s]) => s > x0 + 0.01 && s < x1 - 0.01).reverse(), [x0, heightOn(inner, x0)]];
      P.glassPoly(fCap, cut(l0, l1), G, l0, EAVE); P.glassPoly(fCapE, cut(g0, l0), G, g0, EAVE); P.glassPoly(fCapE, cut(l1, g1), G, l1, EAVE);
    } else { glass(g0, g1, ceil, EAVE); P.glassPoly(gl, cap, G, U, V); }
    if (!P.far) hideGeneratedDoor(k, o, 0.8);
    if (R > g0 + 0.05) glass(g0, R, fy + 0.1, ceil);
    if (P.far) P.on(NAVY).front(R, Q, fy, ceil, 0.1);
    if (P.near) {
      const O = 0.12;
      P.on(JOINT).front(p0, p1, ground - 0.5, E.crown, O - 0.02);
      P.on(PANEL).box(p0, p1, ground - 0.5, 0, O, NO.bottom);
      for (let y = 0; y < E.crown - 0.05; y += 1.083) P.box(p0, p1, y + 0.008, Math.min(E.crown, y + 1.075), O, 0, O - 0.02);
    } else P.on(PANEL).box(p0, p1, ground - 0.5, E.crown + 0.02, 0.12, NO.bottom);
    if (P.far) return;
    if (!P.near) for (let y = 2.166; y < E.crown - 0.3; y += 2.166) P.on(JOINT).front(p0, p1, y - 0.015, y + 0.015, 0.13);
    if (P.near) { P.on(NAVY).box(p0 - 0.03, p1, E.crown - 0.1, E.crown + 0.05, 0.15); const x = clipped ? p1 : p0; P.box(x - 0.05, x + 0.05, ground - 0.5, E.crown, 0.15, NO.bottom); }

    const F = G + 0.12;
    P.on(NAVY);
    P.box(clipped ? g0 - J : full0 - 0.06, g0, ground - 0.5, clipped ? heightOn(head, g0 - J) : EAVE, F, NO.bottom | (clipped ? 0 : NO.top), -0.05);
    if (Q > g1) {
      P.box(g1, full1 + 0.06, ceil, EAVE, F, NO.top, -0.05);
      P.box(Q, Q + 0.12, ground - 0.5, ceil + 0.12, F, NO.bottom, -0.05);
    } else P.box(g1, full1 + 0.06, ground - 0.5, EAVE, F, NO.bottom | NO.top, -0.05);
    if (!clipped) P.box(full0 - 0.4, full0 + 0.05, E.crown - 0.3, EAVE + 0.8, F - 0.05, 0, back);
    P.box(full1 - 0.05, full1 + 0.4, E.crown - 0.3, EAVE + 0.8, F - 0.05, 0, back);
    const outer: Q2[] = head.map(([s, y]): Q2 => [c + (s - c) * 1.025, y + 0.07]);
    for (let i = 1; i < head.length; i++) {
      const A = outer[i - 1], B = outer[i], C = inner[i], D = inner[i - 1];
      P.quad([D[0], D[1], F], [C[0], C[1], F], [B[0], B[1], F], [A[0], A[1], F], 0, 0, 1);
      P.quad([A[0], A[1], back], [B[0], B[1], back], [B[0], B[1], F], [A[0], A[1], F], (A[0] + B[0]) / 2 - c, 1, 0, 0.8, 1);
      P.quad([D[0], D[1], G], [C[0], C[1], G], [C[0], C[1], F], [D[0], D[1], F], c - (C[0] + D[0]) / 2, -1, 0, 0.6, 0.8);
    }
    const M = G + 0.035, w = 0.04, CAP = S(0x7f8a97);
    const mull = (x0: number, x1: number, y0: number, y1: number, d: number) => { if (P.close) P.mullion(x0, x1, y0, y1, d, G); };
    for (let i = 0; i <= 4; i++) {
      const y = T + i * fh;
      if (i % 2 === 0) { P.on(CAP, 0.9); mull(g0, g1, y - 0.1, y + 0.1, M); }
      else { P.on(CAP); mull(g0, g1, y - w, y + w, M); }
    }
    P.on(CAP);
    for (const s of [l0, mid, l1]) {
      const inRecess = s > R - 0.05 && s < Q + 0.05;
      mull(s - w, s + w, inRecess ? ceil : fy + 0.1, heightOn(inner, s) + 0.03, M + 0.012);
    }
    for (const s of [(l0 + mid) / 2, (mid + l1) / 2]) mull(s - w, s + w, ceil, T, M);
    if (R > g0 + 0.05) {
      P.on(CAP); mull(g0, R, fy + 1.0, fy + 1.08, M);
      P.on(NAVY).box(g0, R, ground - 0.5, fy + 0.14, G + 0.07, NO.bottom);
    }

    const line = (s: number, dir: number) => {
      const x = s + dir * (clipped ? 0 : 0.01), p = pt2(E.e, x, 0), q = pt2(E.e, x, G), C = new Pen(k, dir > 0 ? edge(q, p) : edge(p, q));
      const rail = fy + 1.5;
      C.glass(gl, 0, G, rail, ceil, 0, 3, 1);
      C.on(NAVY).front(0, G, ground - 0.5, rail, 0);
      C.on(ALU).box(0, G, ground - 0.5, fy + 0.16, 0.04, NO.bottom);
      C.bar(0, G, rail - 0.04, rail + 0.04, 0.04);
      C.bar(0, G, dt - 0.1, dt - 0.02, 0.04);
      const d = dir > 0 ? G - 0.18 : 0.18;
      C.bar(d - 0.04, d + 0.04, fy + 0.16, ceil, 0.05);
      if (P.near) C.on(PANEL, 0.8).box(dir > 0 ? 0.06 : 0.28, dir > 0 ? G - 0.28 : G - 0.06, fy + 0.22, rail - 0.1, 0.015);
    };
    line(R, 1); line(Q, -1);
    P.on(S(0xaab1b8)).lid(R, Q, ceil, 0, G + 0.1, -1, 1, 1.1);
    P.solid(CONC, R - 0.02, Q + 0.02, ground - 0.5, fy + 0.01, -0.02, G + 0.1, 1);
    P.on(NAVY).front(R, Q, fy, ceil, 0.01);
    P.on(ALU).box(g0, Q, ceil, ceil + 0.12, G + 0.1, NO.left | NO.right, G - 0.1);
    if (R > g0 + 0.05) P.box(R - 0.08, R, ground - 0.5, ceil, G + 0.1, NO.bottom, G - 0.08);
    const fits = [-1, 1].map((side) => craftDoor(k, o, { kind: 'storefront', color: LEAF, frame: ALU, leaves: count, frameW: JAMB, depth: 0.12, stile: 0.09, bottom: 0.22, o: 0.03, keep: true,
      run: side < 0 ? [R - bury, pairs] : [pairs, Q + bury], width: PAIRS.width, at: pairs + side * PAIRS.aside, base: 0.14, bay: 1.2, height: o.h - 0.1, transom: 0.42, threshold: S(0x8a8f94) }));
    if (!P.near) return;
    for (const fit of fits) if (fit) notices(P, fit.a, fit.b, fy, count, fit.glass + 0.008);
    P.on(GLOW);
    for (const u of [0.3, 0.7]) { const s = R + (Q - R) * u; P.lid(s - 0.12, s + 0.12, ceil - 0.01, G * 0.45, G * 0.45 + 0.16, -1, 1, 1); }
    k.castLight(P.p(o.s, ceil - 0.1, G + 0.6), { intensity: 2.5, range: 10 });
    const rx = Q - 0.025, rz = (G - 0.22) / 2 + 0.22;
    P.solid(S(0xb8bcc0), rx - 0.012, Q - 0.02, fy + 1.12, fy + 1.34, rz - 0.075, rz + 0.075);
    P.solid(S(0x1a1b1d), rx - 0.04, rx - 0.01, fy + 1.15, fy + 1.31, rz - 0.048, rz + 0.048);
    P.solid(S(0xff3020, SURF.lamp), rx - 0.045, rx - 0.04, fy + 1.27, fy + 1.285, rz - 0.02, rz + 0.02);
    P.solid(S(0xb8bcc0), rx - 0.012, Q - 0.02, fy + 0.82, fy + 0.98, rz - 0.08, rz + 0.08);
    P.solid(S(0x1f4fa0), rx - 0.02, rx - 0.01, fy + 0.85, fy + 0.95, rz - 0.05, rz + 0.05);
    const ps = (p0 + p1) / 2, po = 1.6, pg = E.ground(ps, po);
    P.solid(DARK, ps - 0.03, ps + 0.03, pg - 0.2, pg + 1.4, po - 0.03, po + 0.03, 1);
    if (!P.close) { P.solid(S(0x5a4630), ps - 0.28, ps + 0.28, pg + 1.14, pg + 1.76, po + 0.03, po + 0.06); return; }
    Signs.plaque(Signs.frame(k, E.e), ['DIGITAL', 'COMPUTER', 'LABORATORY', '1958'], ps, pg + 1.45, { kind: 'bronze', w: 0.56, h: 0.62, o: po + 0.03 });
  });
}


function crossVault(L: Layout, x: number, zEnd: number, prof: Q2[], north = false) {
  const base = L.m.base, hw = 2.75, k0 = 0.97;
  const e = north ? edge([x + hw, zEnd], [x - hw, zEnd]) : edge([x - hw, zEnd], [x + hw, zEnd]), len = Math.abs(zEnd - VZM);
  const head: Q2[] = prof.map(([u, y]): Q2 => [hw + u * k0, EAVE + (y - EAVE) * k0]);
  const gl = L.curtain(2, hw, 1, 2.4, { frame: 0x59616b, glass: 0x34465a, lit: 0.9, lift: 0.6 });
  L.on(2, (k) => {
    const P = new Pen(k, e), n = head.length - 1, step = P.far ? 3 : P.near ? 1 : 2;
    const pts = head.filter((_, i) => i % step === 0 || i === n);
    const m = k.m, y0 = base + 12.4;
    m.paint(VAULT);
    for (let i = 1; i < pts.length; i++) {
      const [s0, a] = pts[i - 1], [s1, b] = pts[i];
      m.faceTo([at(e, s0, base + a, 0), at(e, s1, base + b, 0), at(e, s1, base + b, -len), at(e, s0, base + a, -len)], (s0 + s1) / 2 - hw, 1, 0);
    }
    m.paint(NAVY);
    for (const [s, d] of [[pts[0][0], -1], [pts[pts.length - 1][0], 1]]) m.faceTo([at(e, s, y0, 0), at(e, s, y0, -len), at(e, s, base + EAVE, -len), at(e, s, base + EAVE, 0)], d, 0, 0);
    const outline: Q2[] = [[pts[0][0], 12.9], [pts[pts.length - 1][0], 12.9], ...[...pts].reverse()];
    P.glassPoly(gl, outline, 0, 0, 12.9);
    if (P.far) return;
    P.on(NAVY);
    for (let i = 1; i < pts.length; i++) {
      const A = pts[i - 1], B = pts[i], inA: Q2 = [hw + (A[0] - hw) * 0.9, EAVE + (A[1] - EAVE) * 0.86], inB: Q2 = [hw + (B[0] - hw) * 0.9, EAVE + (B[1] - EAVE) * 0.86];
      const oA: Q2 = [hw + (A[0] - hw) * 1.03, A[1] + 0.06], oB: Q2 = [hw + (B[0] - hw) * 1.03, B[1] + 0.06];
      P.quad([inA[0], inA[1], 0.1], [inB[0], inB[1], 0.1], [oB[0], oB[1], 0.1], [oA[0], oA[1], 0.1], 0, 0, 1);
      P.quad([oA[0], oA[1], -0.2], [oB[0], oB[1], -0.2], [oB[0], oB[1], 0.1], [oA[0], oA[1], 0.1], (A[0] + B[0]) / 2 - hw, 1, 0);
      P.quad([inA[0], inA[1], 0], [inB[0], inB[1], 0], [inB[0], inB[1], 0.1], [inA[0], inA[1], 0.1], hw - (A[0] + B[0]) / 2, -1, 0, 0.6, 0.8);
    }
    for (const s of [0, 2 * hw - 0.25]) P.box(s, s + 0.25, 12.4, EAVE + 0.05, 0.1, NO.bottom, -0.2);
    P.box(0.25, 2 * hw - 0.25, 12.4, 13.05, 0.1, NO.bottom, 0);
    P.on(ALU).bar(0.25, 2 * hw - 0.25, EAVE - 0.03, EAVE + 0.04, 0.06);
    P.bar(hw - 0.04, hw + 0.04, 13.05, heightOn(head, hw) - 0.1, 0.06);
    if (!P.near) return;
    for (const s of [hw - 1.4, hw + 1.4]) P.bar(s - 0.03, s + 0.03, 13.05, heightOn(head, s) - 0.1, 0.05);
    m.paint(dim(VAULT, 0.8));
    for (let d = 1.2; d < len - 2.5; d += 1.3) rib(m, (i, dd, lift) => { const [s, y] = head[i]; return at(e, hw + (s - hw) * (1 + lift * 0.3), base + y + lift, -d + dd); }, n);
  });
}

function rib(m: MeshBuf, f: (i: number, d: number, lift: number) => P3, n: number) {
  for (let i = 0; i < n; i++) m.faceTo([f(i, -0.05, 0.04), f(i + 1, -0.05, 0.04), f(i + 1, 0.05, 0.04), f(i, 0.05, 0.04)], 0, 1, 0);
}

function vaultDressing(L: Layout, crosses: number[], prof: Q2[]) {
  const base = L.m.base, len = VX1 - VX0, n = Math.round(len / 1.3), bw = len / n;
  const gl = L.curtain(n, bw, 1, 0.9, { frame: 0x59616b, glass: 0x34465a, lit: 0.9, lift: 1.2 });
  const south = edge([VX0, VZ1], [VX1, VZ1]), north = edge([VX1, VZ0], [VX0, VZ0]);
  L.on(2, (k) => {
    if (k.lod > 1) return;
    for (const e of [south, north]) {
      const P = new Pen(k, e);
      const gaps = crosses.map((x): Span => { const c = along(e, x, VZM); return [c - 2.75, c + 2.75]; });
      for (const [a, b] of outside(0.3, len - 0.3, gaps)) {
        P.glass(gl, a, b, 12.4, EAVE, 0.03, a, 0);
        P.on(NAVY).bar(a, b, EAVE - 0.08, EAVE + 0.06, 0.1);
        if (P.near) for (let s = Math.ceil(a / bw) * bw; s < b; s += bw) P.on(ALU).bar(s - 0.03, s + 0.03, 12.4, EAVE, 0.07, 0.03);
      }
    }
    if (!k.fine || k.lod) return;
    k.m.paint(dim(VAULT, 0.8));
    for (let x = VX0 + 1.3; x < VX1 - 0.5; x += k.close ? 1.3 : 3.9) {
      if (crosses.some((c) => Math.abs(c - x) < 2.8)) continue;
      rib(k.m, (i, d, lift) => [x + d, base + prof[i][1] + lift, VZM + prof[i][0] * (1 + lift * 0.1)], prof.length - 1);
    }
  });
}


function loadingDock(L: Layout, E: Elev) {
  const ds = [...E.doors].sort((p, q) => p.s - q.s);
  if (ds.length < 2) return;
  const a = ds[0].s + 2.2, b = ds[1].s - 2.2, c = (a + b) / 2, hw = Math.min(1.6, (b - a) / 2), g = E.ground(c, 1);
  const l = c - hw, r = c + hw, t = g + 3.4, leaf = S(0x9a9d9c);
  E.coat(l, r, 0, t, leaf);
  L.on(E.i, (k) => {
    if (k.lod > 1) return;
    const P = new Pen(k, E.e);
    P.on(leaf);
    if (P.near) {
      const n = 6, ph = 3.4 / n;
      for (let i = 0; i < n; i++) {
        const y = g + i * ph;
        P.front(l, r, y, y + ph, 0.03, 0.86, 1.02);
        if (P.close) P.on(leaf, 0.7).front(l, r, y, y + 0.02, 0.036);
        P.on(leaf);
      }
    } else P.front(l, r, g, t, 0.03);
    P.front(l, r, g - 0.5, g, 0.03, 0.8);
    P.on(DARK);
    P.box(l - 0.14, l, g - 0.5, t, 0.16, NO.bottom | NO.top);
    P.box(r, r + 0.14, g - 0.5, t, 0.16, NO.bottom | NO.top);
    P.box(l - 0.14, r + 0.14, t, t + 0.2, 0.18);
    if (!P.near) return;
    P.on(S(0x2a2c2e)).front(l, r, g, g + 0.08, 0.04);
    P.box(c - 0.15, c + 0.15, g + 0.7, g + 0.75, 0.08, 0, 0.03);
    P.on(DARK).box(c - 0.2, c + 0.2, t + 0.4, t + 0.65, 0.2);
    P.on(GLOW).lid(c - 0.16, c + 0.16, t + 0.39, 0.04, 0.18, -1, 1, 1);
    const f = Garage.frame(k, E.w);
    for (const s of [l - 0.4, r + 0.4]) Garage.bollard(f, s, { kind: 'pipe', out: 0.45, y: g, over: true });
  });
}

function unit(k: MassSite, x: number, z: number, y: number, w: number, d: number, h: number, fans = 1) {
  const m = k.m, Y = k.model.base + y;
  m.paint(UNIT).box(x, Y, z, w, h, d);
  if (k.lod > 0) return;
  m.paint(UNITD).box(x, Y + h * 0.25, z, w + 0.04, h * 0.5, d * 0.7, 1, 0, 3);
  m.box(x, Y + h * 0.25, z, w * 0.7, h * 0.5, d + 0.04, 1, 0, 3);
  for (let i = 0; i < fans; i++) {
    const fx = x + (i - (fans - 1) / 2) * (w / fans), r = Math.min(d, w / fans) * 0.36;
    m.paint(S(0x8c8f90, SURF.metal)).cyl(fx, Y + h, z, r, r, 0.18, 10, false);
    m.paint(S(0x2a2c2e)).cyl(fx, Y + h + 0.1, z, r * 0.95, r * 0.95, 0.02, 10);
  }
}

function roofPlant(L: Layout) {
  L.on(0, (k) => {
    if (k.lod > 1) return;
    for (const x of [48, 64.2]) {
      unit(k, x, -605.5, 12.4, 3.2, 2.2, 1.5, 2);
      k.m.paint(S(0x9a9c9c, SURF.metal));
      for (const sg of [-1, 1]) k.m.box(x + sg * 2.6, k.model.base + 12.6, -603.5, 0.8, 0.7, 5, 1, 0, 0);
      k.m.box(x, k.model.base + 12.6, -601.2, 6, 0.7, 0.8, 1, 0, 0);
      if (k.lod === 0) { unit(k, x - 2.6, -607, 12.4, 1.4, 1.2, 1.0); }
    }
  });
  L.on(1, (k) => {
    if (k.lod > 1) return;
    const m = k.m, Y = k.model.base + 7.8;
    for (let i = 0; i < 3; i++) unit(k, 40, -636 + i * 3.6, 7.8, 3.6, 2.2, 1.8, 2);
    m.paint(S(0x7d7f80, SURF.metal));
    for (let i = 0; i < 4; i++) m.box(49, Y + 0.6, -637 + i * 3.2, 14, 0.35, 0.35, 1, 0, 0);
    if (k.lod === 0) {
      m.paint(DARK);
      for (let x = 43; x <= 56; x += 3.2) m.box(x, Y, -632.2, 0.15, 0.6, 10.4);
      m.paint(S(0x8a6a58, SURF.metal)).box(41, Y, -641.5, 1.4, 1.6, 4.5);
      m.paint(S(0x8d8f8e, SURF.concrete)).box(47, Y, -649.5, 42, 0.04, 0.8);
      m.box(68, Y, -641.5, 0.8, 0.04, 16);
      m.box(78, Y, -633.5, 20, 0.04, 0.8);
    }
  });
}

function monument(L: Layout, x: number, z: number) {
  L.solid(0, (b) => b.box(x, L.m.base + L.ground(x, z) - 0.3, z, 0.2, 2.2, 2.0));
  L.on(0, (k) => { if (k.lod < 2) Signs.campusSign(Signs.stand(k, x, z, 'W'), ['Digital Computer', 'Laboratory'], { kind: 'classic', w: 1.9, h: 1.15, clear: 0.75 }); });
}

export default {
  id: 'osm:way/138520011',
  arrange,
  draw(k) {
    const L = plans.get(k.model);
    if (!L) return;
    for (const f of L.draws[k.index]) f(k);
    fittings(k);
  },
  collide(k) { for (const f of plans.get(k.model)?.solids[k.index] ?? []) f(k.m); },
} satisfies Site;
