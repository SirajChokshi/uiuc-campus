import { MODE, SURF, at, edgeAB, pt2, type City, type Edge, type MassSite, type Model, type P3, type Site } from './_api.ts';

const BAYS: { c: number[]; num: string }[] = [{"c": [1258.91, 1356.4], "num": "1910"}, {"c": [1272.14, 1356.4], "num": "1912"}, {"c": [1285.36, 1356.4], "num": "1914"}, {"c": [1298.59, 1356.4], "num": "1916"}];
const VENTS: number[][] = [[1254.94, 1350.64], [1257.33, 1350.64], [1260.5, 1350.64], [1262.88, 1350.64], [1268.17, 1350.64], [1270.55, 1350.64], [1273.72, 1350.64], [1276.11, 1350.64], [1281.39, 1350.64], [1283.78, 1350.64], [1286.95, 1350.64], [1289.33, 1350.64], [1294.62, 1350.64], [1297.0, 1350.64], [1300.17, 1350.64], [1302.56, 1350.64]];
const C = (c: number, s: number = SURF.plain) => ({ s, c });
const WHITE = C(0xeeeeea), GREY = C(0xb4b5b2), SLAB = C(0xb4b0a7, SURF.concrete), UNDER = C(0x8c8a86), TREAD = C(0x8a8c8e), STRING = C(0xd8d8d4);
const LEAF = C(0x9a6a44, SURF.door), DARK = C(0x2a2624), AC = C(0xd2d1cb), GRILLE = C(0x8a8c8e, SURF.louver), MAIL = C(0xb4b6b6, SURF.metal);
const VENT = C(0x8d8f90), LAMP = C(0xffc98a, SURF.lamp), CONDUIT = C(0x4a3430);
const OUT = 0.65;

interface Bay { e: Edge; s0: number; s1: number; back: number; g: number; mid: number; top: number; dir: number; num: string }

function arrange(city: City, model: Model) {
  for (const d of model.detail ?? []) for (const w of d.walls) for (const p of w.fit?.panels ?? []) {
    if (!p.win || p.depth) continue;
    const L = p.s1 - p.s0, fh = (p.y1 - p.y0) / 2, src = p.src;
    const h = src.windowHeight ?? fh * 0.54, sill = Math.min(src.sillHeight ?? fh - h - 0.06, fh - h - 0.06);
    const run = p.win.mode === MODE.ribbon;
    p.win = { ...p.win, floorH: fh, h, sill, w: run ? L : Math.min(src.windowWidth ?? L - 0.14, L - 0.1), group: 1, cols: run ? 1 : src.muntins?.[0] ?? 1, rows: 1, trimBits: 0, frameW: 0.04, recess: 0.1, deep: true, barred: true, band: 0 };
    p.id = city.addStyle(p.win); p.n = 1; p.bw = L; p.a = p.s0; p.base = p.y0; p.rows = 2;
  }
}

function bays(k: MassSite): Bay[] {
  const out: Bay[] = [];
  for (const o of k.doors) {
    if (!o.room || !o.seat || o.seat > -1) continue;
    const e = o.wall.e, [s0, s1] = o.room;
    const c = at(e, (s0 + s1) / 2, 0);
    let best = BAYS[0], bd = 1e9;
    for (const b of BAYS) { const d = Math.hypot(b.c[0] - c[0], b.c[1] - c[2]); if (d < bd) { bd = d; best = b; } }
    out.push({ e, s0, s1, back: o.seat, g: o.ground + o.rise, mid: k.model.base + k.model.height / 2, top: k.model.base + k.model.height - 0.34, dir: o.s < (s0 + s1) / 2 ? 1 : -1, num: best.num });
  }
  return out;
}

const S = (b: Bay, t: number) => (b.dir > 0 ? b.s0 + t : b.s1 - t);
const span = (b: Bay, t0: number, t1: number): [number, number] => { const a = S(b, t0), c = S(b, t1); return a < c ? [a, c] : [c, a]; };
const screen = (W: number): [number, number] => { const t0 = Math.max(1.3, W * 0.26); return [t0, Math.min(W - 0.3, t0 + W * 0.67)]; };

function quad(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, both = false) {
  k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
  if (both) k.m.faceTo([at(e, s0, y0, o), at(e, s1, y0, o), at(e, s1, y1, o), at(e, s0, y1, o)], -e.nx, 0, -e.nz);
}
const flat = (k: MassSite, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up = 1) => k.m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const cheek = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) => k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * dir, 0, e.tz * dir);
function bar(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, sides = 3, from = 0) {
  if (k.lod) { quad(k, e, s0, s1, y0, y1, 0.06); return; }
  quad(k, e, s0, s1, y0, y1, d);
  if (y1 - y0 > s1 - s0) {
    if (sides & 1) cheek(k, e, s0, y0, y1, from, d, -1);
    if (sides & 2) cheek(k, e, s1, y0, y1, from, d, 1);
  } else {
    flat(k, e, s0, s1, y1, from, d);
    if (sides === 3) flat(k, e, s0, s1, y0, from, d, -1);
  }
}
function cooler(k: MassSite, e: Edge, c: number, y: number, hw = 0.28, h = 0.36) {
  k.m.paint(AC).relief(e, c - hw, c + hw, y, y + h, 0.26);
  k.m.paint(GRILLE).wall(e, c - hw + 0.05, c + hw - 0.05, y + 0.06, y + h - 0.06, 0, 0, 0.27);
}
function leaf(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) {
  const m = k.m.paint(LEAF);
  m.q(m.v(...at(e, a, y0, o), e.nx, 0, e.nz, 0, 0), m.v(...at(e, b, y0, o), e.nx, 0, e.nz, 1, 0), m.v(...at(e, b, y1, o), e.nx, 0, e.nz, 1, 1), m.v(...at(e, a, y1, o), e.nx, 0, e.nz, 0, 1));
}
function unitDoor(k: MassSite, e: Edge, c: number, y: number, hi: number) {
  k.m.paint(WHITE); quad(k, e, c - 0.54, c + 0.54, y, hi + 0.08, 0.04);
  leaf(k, e, c - 0.46, c + 0.46, y, hi, 0.07);
}

function modules(W: number): string[] {
  if (W < 2.6) return ['nm', 'mn'];
  if (W < 4.6) return ['w', 'nm', 'mn'];
  const n = Math.max(4, 2 * Math.round(W / 3.6));
  return Array.from({ length: n }, (_, j) => (j === 0 || j === n - 1 ? 'w' : j % 2 ? 'nm' : 'mn'));
}
const SHARE: Record<string, number> = { w: 1.7, m: 1, n: 0.78 };

function grids(k: MassSite) {
  const m = k.m, near = k.lod === 0, grow = near ? 1 : 1.5, G = near ? -0.08 : 0.06;
  for (const w of k.detail.walls) {
    const ps = w.fit?.panels ?? [], e = w.e;
    let lo = 1e9, hi = -1e9, line = 0;
    for (const p of ps) {
      if (!p.win || p.depth) continue;
      const W = p.s1 - p.s0, win = p.win, fh = win.floorH;
      if (p.win.mode !== MODE.ribbon) {
        lo = Math.min(lo, p.s0); hi = Math.max(hi, p.s1); line = p.base + fh + p.win.sill - 0.14;
        const g = p.win.cols, c = (p.s0 + p.s1) / 2, a = c - p.win.w / 2, b = c + p.win.w / 2;
        m.paint(WHITE);
        bar(k, e, p.s0 - 0.02, a + 0.02, p.y0, p.y1, 0.04, 1); bar(k, e, b - 0.02, p.s1 + 0.02, p.y0, p.y1, 0.04, 2);
        if (g > 1) bar(k, e, c - 0.06, c + 0.06, p.y0, p.y1, 0.04, 3, G);
        quad(k, e, p.s0, p.s1, p.y0, p.y0 + 0.08, near ? 0.03 : 0.05); quad(k, e, p.s0, p.s1, p.y1 - 0.08, p.y1, near ? 0.03 : 0.05);
        for (let r = 0; r < p.rows; r++) {
          const sill = p.base + r * fh + p.win.sill, tr = sill + p.win.h * 0.3;
          m.paint(WHITE);
          bar(k, e, a, b, sill - 0.05, sill + 0.03, 0.05, 1);
          if (r) quad(k, e, a, b, sill - p.win.sill - 0.08, sill - p.win.sill + 0.02, near ? 0.03 : 0.05);
          quad(k, e, a, b, tr - 0.035 * grow, tr + 0.035 * grow, G);
          if (near && (p.index * 3 + r) % 5 === 0) cooler(k, e, g > 1 ? (a + c) / 2 : c, sill + 0.04, 0.27, 0.34);
        }
        continue;
      }
      const mods = modules(W), total = mods.reduce((t, q) => t + [...q].reduce((u, l) => u + SHARE[l], 0), 0), unit = W / total;
      const post = 0.055 * grow, thin = 0.03 * grow;
      m.paint(SLAB); bar(k, e, p.s0, p.s1, k.mass.y0 - 0.5, p.y0, 0.06, 1);
      m.paint(WHITE);
      bar(k, e, p.s0, p.s1, p.y0 - 0.02, p.y0 + 0.08, 0.05, 1); bar(k, e, p.s0, p.s1, p.y1 - 0.1, p.y1 + 0.02, 0.05);
      for (let r = 0; r < p.rows; r++) {
        const y = p.base + r * fh, sill = y + p.win.sill;
        if (r) bar(k, e, p.s0, p.s1, y - 0.07, y + 0.03, 0.05);
        bar(k, e, p.s0, p.s1, sill - 0.04, sill + 0.04, 0.045);
      }
      let s = p.s0, slot = 0;
      mods.forEach((q, j) => {
        m.paint(WHITE);
        if (j === 0) bar(k, e, s - 0.02, s + post * 1.4, p.y0, p.y1, 0.07, 2, G);
        else bar(k, e, s - post, s + post, p.y0, p.y1, 0.07, 3, G);
        [...q].forEach((l, i) => {
          const a = s, b = (s += SHARE[l] * unit);
          m.paint(WHITE);
          if (i) bar(k, e, a - thin, a + thin, p.y0, p.y1, 0.04, 3, G);
          if (l === 'n') slot++;
          for (let r = 0; r < p.rows; r++) {
            const y = p.base + r * fh, sill = y + win.sill, head = sill + win.h;
            m.paint(WHITE);
            if (l === 'w') bar(k, e, (a + b) / 2 - thin, (a + b) / 2 + thin, sill, head, 0.03, near ? 3 : 0, G);
            if (l !== 'n') continue;
            const tr = sill - (sill - y) * 0.46;
            bar(k, e, a, b, tr - 0.03, tr + 0.03, 0.04, 1);
            if (near && (p.index + r + slot) % 3 === 0) cooler(k, e, (a + b) / 2, tr + 0.05, Math.min(0.28, (b - a) / 2 - 0.07), sill - tr - 0.12);
          }
        });
      });
      m.paint(WHITE); bar(k, e, p.s1 - post * 1.4, p.s1 + 0.02, p.y0, p.y1, 0.07, 1, G);
    }
    if (!near) continue;
    if (hi > lo) {
      m.paint(CONDUIT); bar(k, e, lo, hi + 0.6, line - 0.035, line + 0.035, 0.09, 1, 0); quad(k, e, hi + 0.53, hi + 0.6, k.mass.y0, line, 0.05);
    }
    if (!ps.some((p) => p.win?.mode === MODE.ribbon)) continue;
    const cuts = ps.map((p) => [p.s0, p.s1]).sort((a, b) => a[0] - b[0]);
    let s = 0;
    const top = k.detail.roof.slab?.y0 ?? k.mass.y1;
    m.paint(w.style.wall);
    for (const [a, b] of [...cuts, [e.len, e.len]]) {
      if (a - s > 0.2) bar(k, e, s, a, k.mass.y0 - 0.5, top, 0.16);
      s = Math.max(s, b);
    }
  }
}

function fascia(k: MassSite) {
  const sl = k.detail.roof.slab;
  if (!sl || k.lod) return;
  k.m.paint(GREY);
  const y = (sl.y0 + sl.y1) / 2;
  for (const q of sl.strips) k.m.wall(q.e, q.s0, q.s1, y - 0.02, y + 0.02, 0, 0, sl.depth + 0.01);
}

function rail(k: MassSite, e: Edge, s0: number, s1: number, y: number, o: number) {
  const near = k.lod === 0, top = y + 1.05;
  k.m.paint(WHITE);
  if (near) { k.m.ebox(e, s0, s1, top - 0.05, top, o - 0.03, o + 0.03); quad(k, e, s0, s1, y + 0.06, y + 0.1, o, true); }
  else quad(k, e, s0, s1, top - 0.08, top, o, true);
  const n = Math.max(1, Math.round((s1 - s0) / (near ? 0.15 : 0.45))), hw = near ? 0.018 : 0.04;
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; quad(k, e, s - hw, s + hw, near ? y + 0.08 : y, top - 0.04, o, near); }
}

const PLATE = { s: SURF.plain, c: 0x33292a };
const DIGITS: Record<string, number[]> = {"0":[46,78,42,91,29,81,31,76,42,91,30,99,25,84,29,81,30,99,16,99,21,84,25,84,16,99,4,91,17,81,21,84,4,91,0,78,15,76,17,81,0,78,0,22,15,24,15,76,0,22,4,9,17,19,15,24,4,9,16,1,21,16,17,19,16,1,30,1,25,16,21,16,30,1,42,9,29,19,25,16,42,9,46,22,31,24,29,19,46,22,46,78,31,76,31,24],"1":[11,68,21,81,31,104,1,80,21,81,18,0,34,0,31,104],"2":[14,76,17,82,6,93,1,83,17,82,21,84,18,100,6,93,21,84,26,84,31,99,18,100,26,84,29,82,42,91,31,99,29,82,31,77,46,78,42,91,31,77,29,72,44,67,46,78,29,72,0,12,15,9,44,67,0,12,0,0,15,15,15,9,0,0,46,0,46,15,15,15],"4":[41,0,41,100,26,100,26,0,21,98,-6,23,15,37,36,92,-6,23,49,22,49,38,15,37],"6":[44,85,39,94,28,83,32,77,39,94,27,100,24,85,28,83,27,100,14,98,20,84,24,85,14,98,3,90,17,81,20,84,3,90,0,78,15,76,17,81,0,78,0,30,15,30,15,76,46,44,40,59,28,48,31,41,40,59,23,66,23,50,28,48,23,66,6,59,18,48,23,50,6,59,0,44,15,41,18,48,0,44,0,22,15,24,15,41,0,22,6,6,18,18,15,24,6,6,23,-1,23,16,18,18,23,-1,40,6,28,18,23,16,40,6,46,22,31,24,28,18,46,22,46,44,31,41,31,24],"9":[2,15,7,6,18,17,14,23,7,6,19,0,22,15,18,17,19,0,32,2,26,16,22,15,32,2,43,10,29,19,26,16,43,10,46,22,31,24,29,19,46,22,46,70,31,70,31,24,0,56,6,41,18,52,15,59,6,41,23,34,23,50,18,52,23,34,40,41,28,52,23,50,40,41,46,56,31,59,28,52,46,56,46,78,31,76,31,59,46,78,40,94,28,82,31,76,40,94,23,101,23,84,28,82,23,101,6,94,18,82,23,84,6,94,0,78,15,76,18,82,0,78,0,56,15,59,15,76]};

function plate(k: MassSite, e: Edge, c: number, y: number, o: number, num: string) {
  const m = k.m, hw = 0.3, hh = 0.18, H = 0.17, pitch = H * 0.6;
  const face = (a: number, b: number, lo: number, hi: number, d: number) => m.wall(e, a, b, lo, hi, a, lo, d);
  m.paint(PLATE);
  face(c - hw, c + hw, y - hh, y + hh, o);
  if (k.close) {
    const r = o - 0.02;
    m.faceTo([at(e, c - hw, y - hh, r), at(e, c + hw, y - hh, r), at(e, c + hw, y + hh, r), at(e, c - hw, y + hh, r)], -e.nx, 0, -e.nz);
    for (const d of [-1, 1]) { const s = c + d * hw; m.faceTo([at(e, s, y - hh, r), at(e, s, y - hh, o), at(e, s, y + hh, o), at(e, s, y + hh, r)], e.tx * d, 0, e.tz * d); }
    m.faceTo([at(e, c - hw, y - hh, r), at(e, c + hw, y - hh, r), at(e, c + hw, y - hh, o), at(e, c - hw, y - hh, o)], 0, -1, 0);
  }
  m.paint(WHITE);
  const f = o + 0.012, x = hw - 0.018, v = hh - 0.018, t = 0.012;
  face(c - x, c + x, y + v - t, y + v, f); face(c - x, c + x, y - v, y - v + t, f);
  face(c - x, c - x + t, y - v + t, y + v - t, f); face(c + x - t, c + x, y - v + t, y + v - t, f);
  const x0 = c - (pitch * (num.length - 1) + H * 0.46) / 2, y0 = y - H / 2, u = H / 100;
  for (let i = 0; i < num.length; i++) {
    const q = DIGITS[num[i]] ?? [], a = x0 + i * pitch;
    const V = (j: number) => { const p = at(e, a + q[j] * u, y0 + q[j + 1] * u, f); return m.v(p[0], p[1], p[2], e.nx, 0, e.nz, 0, 0); };
    for (let j = 0; j < q.length; j += 8) m.q(V(j), V(j + 2), V(j + 4), V(j + 6));
  }
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const m = k.m, near = k.lod === 0;
  if (k.lod < 2) { grids(k); fascia(k); }
  if (near) {
    m.paint(VENT);
    for (const [x, z] of VENTS) m.box(x, k.detail.roof.flatY, z, 0.3, 0.4, 0.3, 1, 0, 1);
  }
  for (const b of bays(k)) {
    const { e, s0, s1, back, g, mid } = b, W = s1 - s0, D = -back;
    if (k.lod === 2) { m.paint(WHITE).wall(e, s0, s1, mid - 0.2, mid, 0, 0, OUT); continue; }
    const face = edgeAB(pt2(e, 0, back), pt2(e, e.len, back));
    m.paint(SLAB);
    if (near) { m.ebox(e, s0, s1, g - 0.6, g - 0.02, back, 1.1, 1); m.ebox(e, s0, s1, g - 0.6, g - 0.1, 1.1, 1.45, 1); }
    else m.relief(e, s0, s1, g - 0.6, g - 0.02, 1.1, true);
    const o0 = back + 0.05, o1 = back + 1.0, t0 = 1.5, t1 = W - 0.4;
    m.paint(SLAB);
    flat(k, e, s0, s1, mid, o1, OUT);
    const [h0, h1] = span(b, 0, t0);
    flat(k, e, h0, h1, mid, back, o1);
    m.paint(UNDER);
    flat(k, e, s0, s1, mid - 0.2, o1, OUT, -1); flat(k, e, h0, h1, mid - 0.2, back, o1, -1);
    const [q0, q1] = span(b, t0, W);
    m.faceTo([at(e, q0, mid - 0.2, o1), at(e, q1, mid - 0.2, o1), at(e, q1, mid, o1), at(e, q0, mid, o1)], -e.nx, 0, -e.nz);
    cheek(k, e, S(b, t0), mid - 0.2, mid, back, o1, b.dir);
    m.paint(WHITE);
    quad(k, e, s0, s1, mid - 0.2, mid + 0.02, OUT);
    cheek(k, e, s0, mid - 0.2, mid + 0.02, 0, OUT, -1); cheek(k, e, s1, mid - 0.2, mid + 0.02, 0, OUT, 1);
    rail(k, e, s0 + 0.03, s1 - 0.03, mid, OUT - 0.04);
    if (near) {
      for (const s of [s0 + 0.03, s1 - 0.03]) rail(k, edgeAB(pt2(e, s, 0.05), pt2(e, s, OUT - 0.06)), 0, OUT - 0.11, mid, 0);
      m.paint(WHITE); quad(k, e, q0, q1, mid + 0.95, mid + 1.0, o1 + 0.03, true);
      for (let s = q0; s < q1; s += 0.25) quad(k, e, s - 0.02, s + 0.02, mid, mid + 0.97, o1 + 0.03, true);
    }
    const hi = Math.min(mid + 2.0, b.top - 0.12);
    const jamb = (t: number, inward: number) => {
      const js = S(b, t), A = pt2(e, js, back), B = pt2(e, js, 0), flip = inward * b.dir < 0;
      return { e: flip ? edgeAB(A, B) : edgeAB(B, A), s: (d: number) => (flip ? d : D - d) };
    };
    for (const j of [jamb(0, 1), jamb(W, -1)]) unitDoor(k, j.e, j.s(D - 0.75), mid, hi);
    const low = jamb(W, -1);
    unitDoor(k, low.e, low.s(D - 0.7), g, Math.min(g + 2.0, mid - 0.3));
    if (near) {
      const [m0, m1] = span(b, 2.0, 2.8);
      m.paint(MAIL).relief(face, m0, m1, g + 1.3, g + 1.7, 0.08);
      m.paint(DARK);
      for (let j = 1; j < 4; j++) { const s = m0 + j * 0.2; quad(k, face, s - 0.01, s + 0.01, g + 1.33, g + 1.67, 0.09); }
      const [l0, l1] = span(b, 0.5, 0.9);
      m.paint(LAMP); flat(k, e, l0, l1, mid - 0.22, -0.9, -0.6, -1);
    }
    const rise = mid - g, n = 13;
    const P = (t: number, y: number, o: number): P3 => at(e, S(b, t), y, o);
    const run = (f: number) => t1 + (t0 - t1) * f;
    if (near) {
      m.paint(TREAD);
      for (let i = 0; i < n; i++) {
        const [a, c] = span(b, run(i / n), run((i + 1) / n)), y = g + (rise * (i + 1)) / (n + 1);
        flat(k, e, a, c, y, o0, o1); flat(k, e, a, c, y - 0.05, o0, o1, -1);
        quad(k, e, a, c, y - 0.05, y, o1);
      }
      m.paint(STRING);
      m.faceTo([P(t1, g - 0.05, o1 + 0.01), P(t1 - 0.3, g - 0.05, o1 + 0.01), P(t0, mid - 0.3, o1 + 0.01), P(t0, mid - 0.05, o1 + 0.01), P(t1, g + 0.2, o1 + 0.01)], e.nx, 0, e.nz);
      m.paint(WHITE);
      m.beam(P(t1, g + 1.0, o1), P(t0, mid + 0.95, o1), 0.05);
      for (let j = 0; j <= 8; j++) {
        const f = j / 8, s = S(b, run(f)), y = g + rise * f;
        quad(k, e, s - 0.02, s + 0.02, y, y + 0.97, o1);
      }
    } else {
      m.paint(STRING);
      m.faceTo([P(t1, g, o1), P(t1 - 0.4, g, o1), P(t0, mid - 0.4, o1), P(t0, mid - 0.05, o1)], e.nx, 0, e.nz);
    }
    m.paint(WHITE);
    const [f0, f1] = span(b, ...screen(W)), top = mid - 0.2;
    const cnt = Math.round((f1 - f0) / (near ? 0.27 : 0.54)), sw = near ? 0.028 : 0.06;
    for (let j = 0; j <= cnt; j++) {
      const s = f0 + ((f1 - f0) * j) / cnt;
      quad(k, e, s - sw, s + sw, g - 0.1, top, -0.08, near);
      if (near) cheek(k, e, s + sw, g - 0.1, top, -0.14, -0.08, 1);
    }
    quad(k, e, f0 - sw, f1 + sw, top - 0.08, top, -0.07);
    if (near) plate(k, e, S(b, screen(W)[0] + 0.42), top - 0.3, -0.04, b.num);
  }
}

function collide(k: MassSite) {
  if (k.index !== 0) return;
  for (const b of bays(k)) {
    const [a, c] = span(b, ...screen(b.s1 - b.s0));
    k.m.ebox(b.e, a, c, b.g - 0.3, b.mid, -0.14, -0.06);
  }
}

export default { id: 'osm:way/151319471', keepCorrections: true, arrange, draw, collide } satisfies Site;
