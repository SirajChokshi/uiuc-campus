import { MODE, SURF, at, mixc, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type XZ, type Win } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf0f0ec };
const CLAD: Surf = { s: SURF.panel, c: 0xecebe6 };
const STONE: Surf = { s: SURF.plain, c: 0xd8c5a6 };
const COPE: Surf = { s: SURF.plain, c: 0xe2d6c0 };
const PAVE: Surf = { s: SURF.concrete, c: 0x7c7a76 };
const WALK: Surf = { s: SURF.concrete, c: 0xa8a49b };
const GREY: Surf = { s: SURF.plain, c: 0x8f9396 };
const JOINT: Surf = { s: SURF.plain, c: 0xb4b4b0 };
const YELLOW: Surf = { s: SURF.plain, c: 0xd9b52a };
const QUOIN: Surf = { s: SURF.plain, c: 0xc2ab8c };
const TAN: Surf = { s: SURF.plain, c: 0xc9a27a };
const STEEL: Surf = { s: SURF.plain, c: 0xc4c6c4 };

const OFFICE = new Set([0, 1, 6]), SHOP = new Set([3, 4, 5]), LINK = new Set([2, 7, 9]), BAY = 8;

function even(w: Win, rows: number, fw: number): Win {
  const g: Win = { ...w, sill: 0, h: w.floorH, cols: 1, rows, frame: WHITE.c, trim: WHITE.c, frameW: fw, trimBits: 0, band: 0, barred: true };
  delete g.lift;
  return g;
}

function strip(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (s1 - s0 < 0.01 || y1 - y0 < 0.01) return;
  if (k.lod === 0) k.m.relief(e, s0, s1, y0, y1, d);
  else k.m.wall(e, s0, s1, y0, y1, s0, y0, Math.max(d, k.lod === 2 ? 0.12 : 0.06));
}

const face = (k: MassSite, e: Edge, pts: [number, number][], o: number) => k.m.faceTo(pts.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz);

function mullions(k: MassSite, w: Wall, wd: number, framed = false) {
  const st = w.style, g = st.win;
  if (k.lod > 0 || g.mode !== MODE.curtain || st.ground) return;
  const u0 = k.mass.y0, uy = u0 + st.floors * st.floorH, step = g.floorH / g.rows, h = wd / 2;
  const doors = k.doors.filter((o) => o.wall === w);
  k.m.paint(WHITE);
  for (const r of w.runs) {
    const L = r.s1 - r.s0;
    if (r.hide > u0 + 0.01 || L < 2.5) continue;
    const n = Math.max(1, Math.round(L / st.bay)), bw = L / n;
    const id = k.detail.ids.get(st)?.[0] ?? 0;
    for (const o of doors) for (let i = 0; i < n; i++) {
      const a = r.s0 + i * bw, b = a + bw, l = o.s - o.w / 2 - 0.1, q = o.s + o.w / 2 + 0.1, t = o.ground + o.rise + o.h + 0.1, top = u0 + g.floorH;
      if (!id || Math.abs(a + bw / 2 - o.s) >= o.w / 2 + 0.15 + bw / 2 - 0.1) continue;
      k.m.paint(WHITE, id, bw);
      const put = (x0: number, x1: number, y0: number, y1: number) => { if (x1 - x0 > 0.02 && y1 - y0 > 0.02) k.m.wall(w.e, x0, x1, y0, y1, x0 - r.s0, y0 - u0, 0.02); };
      put(a, Math.min(b, l), u0, top); put(Math.max(a, q), b, u0, top); put(Math.max(a, l), Math.min(b, q), t, top);
    }
    k.m.paint(WHITE);
    for (let i = 1; i < n; i++) {
      const s = r.s0 + i * bw, o = doors.find((d) => Math.abs(d.s - s) < d.w / 2 + 0.2), big = framed && i % 3 === 0, q = big ? 0.11 : h;
      k.m.relief(w.e, s - q, s + q, o ? o.ground + o.rise + o.h + 0.12 : u0, uy, big ? 0.14 : 0.1);
    }
    for (let j = 1, y = u0 + step; y < uy - 0.1; j++, y += step) {
      const big = framed && j % g.rows === 0, h = big ? 0.11 : wd / 2, d = big ? 0.13 : 0.08;
      let a = r.s0;
      for (const o of [...doors].sort((p, q) => p.s - q.s)) {
        if (y > o.ground + o.rise + o.h + 0.15) continue;
        if (o.s - o.w / 2 - 0.12 > a) k.m.relief(w.e, a, o.s - o.w / 2 - 0.12, y - h, y + h, d);
        a = o.s + o.w / 2 + 0.12;
      }
      if (r.s1 > a) k.m.relief(w.e, a, r.s1, y - h, y + h, d);
    }
  }
}

function brace(k: MassSite, w: Wall) {
  const st = w.style, g = st.win;
  if (g.mode !== MODE.curtain) return;
  const r = w.runs.find((q) => q.hide < k.mass.y0 + 0.5 && q.s1 - q.s0 > 4);
  if (!r) return;
  const L = r.s1 - r.s0, n = Math.max(1, Math.round(L / st.bay)), bw = L / n, span = Math.min(n, 3) * bw;
  const top = k.mass.y0 + st.floors * st.floorH, drop = g.floorH, h = k.lod ? 0.16 : 0.12, o = k.lod === 2 ? 0.2 : 0.16;
  const a = r.s0 + 0.1, b = r.s0 + span, y0 = top - 0.15, y1 = top - drop;
  k.m.paint(WHITE);
  face(k, w.e, [[a, y0 - h], [b, y1 - h], [b, y1 + h], [a, y0 + h]], o);
  if (k.lod === 0) {
    const e = w.e, P = (s: number, y: number, d: number) => at(e, s, y, d);
    k.m.faceTo([P(a, y0 - h, 0), P(b, y1 - h, 0), P(b, y1 - h, o), P(a, y0 - h, o)], 0, -1, 0);
    k.m.faceTo([P(a, y0 + h, 0), P(b, y1 + h, 0), P(b, y1 + h, o), P(a, y0 + h, o)], 0, 1, 0);
  }
}

function corner(k: MassSite, e: Edge, right: boolean, len: number, back: number, y0: number, y1: number, d: number) {
  const c = right ? e.len : 0, dir = right ? -1 : 1, out = -dir;
  const P = (t: number, y: number, o: number) => at(e, c + dir * t, y, o);
  const m = k.m;
  m.faceTo([P(-d, y0, d), P(len, y0, d), P(len, y1, d), P(-d, y1, d)], e.nx, 0, e.nz);
  if (back > 0) m.faceTo([P(-d, y0, d), P(-d, y0, -back), P(-d, y1, -back), P(-d, y1, d)], e.tx * out, 0, e.tz * out);
  if (k.lod > 0) return;
  m.faceTo([P(len, y0, 0), P(len, y0, d), P(len, y1, d), P(len, y1, 0)], e.tx * dir, 0, e.tz * dir);
  if (back > 0) m.faceTo([P(0, y0, -back), P(-d, y0, -back), P(-d, y1, -back), P(0, y1, -back)], -e.nx, 0, -e.nz);
  m.faceTo([P(-d, y0, d), P(len, y0, d), P(len, y0, 0), P(-d, y0, 0)], 0, -1, 0);
}

function quoins(k: MassSite, e: Edge, right: boolean, y0: number, y1: number, wrap: boolean) {
  const n = Math.max(2, Math.round((y1 - y0) / 0.62)), h = (y1 - y0) / n, b = (v: number) => (wrap ? v : 0);
  k.m.paint(QUOIN);
  if (k.lod === 2) { corner(k, e, right, 0.16, b(0.16), y0, y1, 0.12); return; }
  const d = k.lod ? 0.07 : 0.025;
  if (k.lod) {
    k.m.paint({ s: SURF.plain, c: mixc(QUOIN.c, k.detail.style.wall.c, 0.35) });
    corner(k, e, right, 0.15, b(0.15), y0, y1, d);
    return;
  }
  corner(k, e, right, 0.07, b(0.07), y0, y1, d);
  for (let i = 0; i < n; i++) {
    const y = y0 + (i + 0.5) * h;
    corner(k, e, right, 0.19, b(0.19), y - 0.16, y + 0.16, d + 0.008);
  }
}

const open = (w: Wall, y: number) => w.runs.filter((r) => r.hide < y && r.s1 - r.s0 > 0.3);

function coping(k: MassSite, w: Wall, h: number, surf: Surf = WHITE) {
  k.m.paint(surf);
  for (const r of open(w, k.top - 0.4)) {
    const a = r.s0 < 0.01 ? -0.08 : r.s0, b = r.s1 > w.e.len - 0.01 ? w.e.len + 0.08 : r.s1;
    if (k.lod === 0) k.m.ebox(w.e, a, b, k.top - h, k.top + 0.03, -0.3, 0.08);
    else strip(k, w.e, r.s0, r.s1, k.top - h, k.top, 0.08);
  }
}

function office(k: MassSite) {
  const { m, lod, mass } = k;
  for (const w of k.detail.walls) {
    if (w.ring) continue;
    const brick = w.style.win.mode !== MODE.curtain && w.style.wall.s === k.detail.style.wall.s;
    coping(k, w, 0.32, brick ? COPE : WHITE);
    if (brick && lod === 0) {
      m.paint(STONE);
      for (const r of open(w, k.top - 0.4)) m.relief(w.e, r.s0, r.s1, k.top - 0.44, k.top - 0.32, 0.04);
    }
    mullions(k, w, 0.1, true);
    const e = w.e, q0 = mass.y0 + 0.4, q1 = k.top - 0.32;
    if (e.nz < -0.7 && e.len > 7 && w.style.win.mode === MODE.curtain) {
      brace(k, w);
      m.paint(WHITE);
      strip(k, e, e.len - 0.3, e.len, mass.y0 - 0.5, k.top, 0.14);
      strip(k, e, 0, e.len - 0.3, mass.y1 - 0.25, k.top, 0.14);
    }
    if (e.nx < -0.7 && e.len > 15) { quoins(k, e, false, q0, q1, mass.part === 6); quoins(k, e, true, q0, q1, true); }
    if (lod === 2) continue;
    for (const p of w.fit?.panels ?? []) {
      const g = p.win;
      if (!g || g.mode !== MODE.punched) continue;
      const lo = p.base + g.sill, hi = lo + g.h, hw = g.w / 2;
      for (let i = 0; i < p.n; i++) {
        const c = p.a + (i + 0.5) * p.bw;
        m.paint(STONE);
        strip(k, w.e, c - hw - 0.16, c + hw + 0.16, hi, hi + 0.2, 0.04);
        const seated = lo - mass.y0 > 9;
        strip(k, w.e, c - hw - 0.1, c + hw + 0.1, seated ? mass.y0 + 9.2 : lo - 0.18, lo, seated ? 0.08 : 0.06);
        const t = lo + g.h * 0.32;
        m.paint(WHITE);
        m.ebox(w.e, c - hw, c + hw, t - 0.06, t + 0.06, -0.25, -0.06, 2);
      }
    }
  }
  if (mass.part === 6) {
    pave(k, [[56.5, 589.1], [67.8, 589.15], [67.8, 596.3], [56.5, 596.25]], WALK);
    pave(k, [[71.9, 558.6], [77.5, 558.6], [77.5, 572.4], [71.9, 572.45]], WALK);
  }
  if (mass.part === 0) {
    const y = mass.y1;
    m.paint(GREY);
    m.box(64, y, 636.5, 5.6, 0.35, 9);
    m.paint(STEEL);
    m.cyl(64, y + 0.35, 638, 0.09, 0.05, 4.2, 4);
    if (lod === 0) for (const z of [632.1, 640.9]) m.box(64, y + 1.3, z, 5.6, 0.06, 0.06, 1, 0, 0);
    if (lod === 0) for (const x of [61.25, 66.75]) {
      m.box(x, y + 1.3, 636.5, 0.06, 0.06, 8.8, 1, 0, 0);
      for (const z of [632.1, 636.5, 640.9]) m.box(x, y + 0.35, z, 0.06, 0.95, 0.06, 1, 0, 3);
    }
  }
}

const STACKS: Record<number, [number, number, number][]> = {
  3: [[80.2, 618.3, 1.1], [80.2, 621, 0.8], [80.2, 624.5, 1.1], [80.2, 630.7, 0.8], [80.2, 636.7, 0.8], [80.3, 642.8, 0.8], [80, 649, 0.8], [80.5, 659.5, 0.8], [80.2, 662.4, 1.1], [80.2, 665.8, 0.8], [76.8, 619, 0.9], [77, 625, 0.9]],
  4: [[79.7, 579.3, 0.9], [79.8, 590.2, 0.9]],
  5: [[76.4, 704.7, 0.9], [80.5, 704, 0.8], [76.2, 709.8, 0.8], [80.5, 715.8, 0.8], [83.6, 720, 0.8], [80.6, 722.7, 0.9], [85.2, 724.7, 1]],
};

function plant(k: MassSite) {
  if (k.lod === 2 || k.mass.y1 - k.model.base < 14) return;
  for (const w of k.detail.walls) {
    if (w.e.nx > -0.7 || w.e.len < 8) continue;
    const c = w.e.len * 0.62, y = k.mass.y0;
    k.m.paint(TAN);
    strip(k, w.e, c - 0.6, c + 0.6, y, y + 1.95, 0.04);
  }
}

function link(k: MassSite) {
  const { mass, lod } = k;
  for (const w of k.detail.walls) {
    if (w.ring || w.style.win.mode !== MODE.curtain) continue;
    mullions(k, w, 0.1, true);
    k.m.paint(WHITE);
    for (const r of open(w, mass.y1 - 0.5)) {
      strip(k, w.e, r.s0, r.s1, mass.y1 - 0.4, mass.y1 + 0.02, 0.12);
      if (lod < 2 && r.hide < mass.y0 + 0.5) {
        strip(k, w.e, r.s0, r.s1, mass.grounded ? mass.y0 - 0.6 : mass.y0, mass.y0 + 0.3, 0.1);
        strip(k, w.e, r.s0, r.s0 + 0.16, mass.y0, mass.y1, 0.1);
        strip(k, w.e, r.s1 - 0.16, r.s1, mass.y0, mass.y1, 0.1);
      }
    }
  }
}

function bay(k: MassSite) {
  const { m, mass, lod } = k, y0 = mass.y0, y1 = mass.y1, D = 0.22;
  for (const w of k.detail.walls) {
    const e = w.e, L = e.len;
    if (w.ring || e.nz > 0.7) continue;
    mullions(k, w, 0.16);
    if (e.nz < -0.7) {
      m.paint(WHITE);
      strip(k, e, -D, 0.32, y0 - 0.8, y1 + 0.05, D);
      strip(k, e, L - 0.32, L + D, y0 - 0.8, y1 + 0.05, D);
      strip(k, e, 0.32, L - 0.32, y1 - 0.75, y1 + 0.05, D);
      strip(k, e, 0.32, L - 0.32, y0 - 0.8, y0 + 0.4, D);
      if (lod === 0) {
        m.paint(JOINT);
        for (const y of [y1 - 0.5, y1 - 0.25]) m.wall(e, 0.32, L - 0.32, y, y + 0.03, 0, 0, D + 0.01);
      }
      continue;
    }
    if (e.nx < 0) {
      brace(k, w);
      const L = 6.95;
      m.paint(WHITE);
      strip(k, e, -D, L, y1 - 0.6, y1 + 0.05, D);
      strip(k, e, -D, 0.3, y0 - 0.8, y1 - 0.6, D);
      strip(k, e, 0.3, L, y0 - 0.8, y0 + 0.35, D);
      continue;
    }
    const north = e.a[1] < e.b[1], S = (t: number) => (north ? t : L - t);
    const low = y0 + 4.07, reach = Math.min(L - 1.3, 6.2), o = 0.13;
    const pts: [number, number][] = [[S(0.3), y1 + 0.02], [S(L), y1 + 0.02], [S(L), low], [S(reach), low]];
    m.paint(CLAD, 0, k.gr);
    face(k, e, pts, o);
    m.paint(WHITE);
    const A: P3 = at(e, S(0.3), y1, o), B: P3 = at(e, S(reach), low, o);
    if (lod < 2) m.beam(A, B, 0.2);
    const [p, q] = [S(reach), S(L)].sort((u, v) => u - v);
    strip(k, e, p, q, low - 0.1, low + 0.1, 0.17);
    strip(k, e, 0, L, y1 - 0.3, y1 + 0.05, 0.17);
    for (const o of k.doors.filter((q) => q.wall === w)) { strip(k, e, 0, o.s - o.w / 2, y0 - 0.8, y0 + 0.25, 0.1); strip(k, e, o.s + o.w / 2, L, y0 - 0.8, y0 + 0.25, 0.1); }
  }
}

function pave(k: MassSite, q: XZ[], surf: Surf) {
  const [a, b, c, d] = q, step = k.lod === 0 ? 5 : k.lod === 1 ? 12 : 40, lift = k.lod === 0 ? 0.06 : k.lod === 1 ? 0.1 : 0.16;
  const L = (p: XZ, r: XZ) => Math.hypot(r[0] - p[0], r[1] - p[1]);
  const nu = Math.max(1, Math.ceil(L(a, b) / step)), nv = Math.max(1, Math.ceil(L(a, d) / step));
  const P = (i: number, j: number, dy = lift): P3 => {
    const u = i / nu, v = j / nv;
    const x = (a[0] + (b[0] - a[0]) * u) * (1 - v) + (d[0] + (c[0] - d[0]) * u) * v, z = (a[1] + (b[1] - a[1]) * u) * (1 - v) + (d[1] + (c[1] - d[1]) * u) * v;
    return [x, k.groundY(x, z) + dy, z];
  };
  k.m.paint(surf);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) k.m.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
  if (k.lod) return;
  const mid = P(nu / 2, nv / 2);
  const skirt = (i0: number, j0: number, i1: number, j1: number) => {
    const A = P(i0, j0), B = P(i1, j1);
    k.m.faceTo([P(i0, j0, -0.3), P(i1, j1, -0.3), B, A], (A[0] + B[0]) / 2 - mid[0], 0, (A[2] + B[2]) / 2 - mid[2]);
  };
  for (let i = 0; i < nu; i++) { skirt(i, 0, i + 1, 0); skirt(i, nv, i + 1, nv); }
  for (let j = 0; j < nv; j++) { skirt(0, j, 0, j + 1); skirt(nu, j, nu, j + 1); }
}

const APRONS: Record<number, XZ[][]> = {
  4: [[[87.6, 572.4], [96.6, 572.4], [96.7, 594.2], [87.4, 594.2]], [[73.1, 594.1], [96.7, 594.2], [96.7, 601.7], [73.0, 601.5]]],
  3: [[[88.4, 601.7], [96.7, 601.7], [97.2, 662], [87.95, 662]], [[87.95, 662], [97.2, 662], [100.8, 666.2], [87.9, 669.3]]],
  5: [[[88.8, 681], [100.8, 686.5], [100.8, 687.3], [88.75, 687.3]], [[88.75, 687.3], [94.8, 687.3], [94.7, 698], [88.65, 698]]],
};

function shop(k: MassSite) {
  const { m, lod, mass } = k;
  for (const q of APRONS[mass.part] ?? []) pave(k, q, PAVE);
  for (const w of k.detail.walls) {
    if (w.ring) continue;
    coping(k, w, 0.25);
    if (w.e.nx > 0.7 && lod < 2) for (const right of [false, true]) {
      const bare = k.mass.part === 5 && right;
      quoins(k, w.e, right, k.mass.y0 + (bare ? 0.35 : 3.62), k.top - 0.25, true);
    }
  }
  if (lod === 2) return;
  m.paint(STEEL);
  for (const [x, z, h] of STACKS[mass.part] ?? []) {
    const y = mass.y1;
    if (lod) { m.cyl(x, y, z, 0.45, 0.32, h + 0.2, 3, false); continue; }
    m.cyl(x, y, z, 0.45, 0.45, 0.4, 6);
    m.cyl(x, y + 0.4, z, 0.3, 0.26, h - 0.2, 6);
  }
  for (const o of k.doors) {
    if (o.leaf !== 'overhead') continue;
    const e = o.wall.e, y = o.ground + o.rise, a = o.s - o.w / 2, b = o.s + o.w / 2;
    m.paint(GREY);
    for (let t = y + 0.7; t < y + o.h - 0.3; t += 0.9) m.wall(e, a, b, t, t + 0.28, a, t, 0.12);
    if (lod === 0) {
      m.paint(YELLOW);
      for (const s of [a - 0.35, b + 0.35]) { const [x, , z] = at(e, s, y, 0.45); m.cyl(x, y - 0.3, z, 0.11, 0.11, 1.4, 6); }
    }
  }
}

export default {
  id: 'osm:way/137475373',
  keepCorrections: true,
  arrange(city, model, reg) {
    model.detail!.forEach((d, i) => {
      const part = model.masses[i].part;
      for (const st of new Set([d.style, ...d.walls.map((w) => w.style)])) {
        if (st.win.mode !== MODE.curtain) continue;
        st.win = even(st.win, 3, part === BAY ? 0.1 : 0.085);
        delete st.win.fit;
        st.wall = { s: SURF.plain, c: WHITE.c };
        st.trim = WHITE;
        reg(d, st);
      }
      for (const w of d.walls) for (const p of w.fit?.panels ?? []) {
        if (p.win?.mode !== MODE.curtain) continue;
        p.win = even(p.win, Math.max(2, Math.round(p.win.floorH / 1.35)), 0.065);
        p.wall = { s: SURF.plain, c: WHITE.c };
        p.id = city.addStyle(p.win);
      }
    });
  },
  draw(k) {
    const part = k.mass.part;
    if (OFFICE.has(part)) office(k);
    else if (SHOP.has(part)) shop(k);
    else if (LINK.has(part)) link(k);
    else if (part === BAY) bay(k);
    else if (k.mass.kind === 'penthouse') plant(k);
  },
} satisfies Site;
