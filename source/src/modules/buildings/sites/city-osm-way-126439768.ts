
import { MODE, SURF, at, cloneStyle, edgeAB, pt2, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const NUMS: string[] = ["2067", "2068", "2069"];
const F = edgeAB([1177.7, 1739.9], [1139.6, 1740.1]), SW = 4.8, REC = 2.3, OUT = 0.5, PROUD = 0.2, EAVE = 1.1;
const WALKS: number[][] = [[0.0, 38.0, 0.0, 1.7], [5.1, 6.3, 1.6, 7.0], [30.3, 31.8, 1.6, 7.0]];
const DIGITS: Record<string, number[]> = {"0":[46,78,42,91,29,81,31,76,42,91,30,99,25,84,29,81,30,99,16,99,21,84,25,84,16,99,4,91,17,81,21,84,4,91,0,78,15,76,17,81,0,78,0,22,15,24,15,76,0,22,4,9,17,19,15,24,4,9,16,1,21,16,17,19,16,1,30,1,25,16,21,16,30,1,42,9,29,19,25,16,42,9,46,22,31,24,29,19,46,22,46,78,31,76,31,24],"2":[14,76,17,82,6,93,1,83,17,82,21,84,18,100,6,93,21,84,26,84,31,99,18,100,26,84,29,82,42,91,31,99,29,82,31,77,46,78,42,91,31,77,29,72,44,67,46,78,29,72,0,12,15,9,44,67,0,12,0,0,15,15,15,9,0,0,46,0,46,15,15,15],"6":[44,85,39,94,28,83,32,77,39,94,27,100,24,85,28,83,27,100,14,98,20,84,24,85,14,98,3,90,17,81,20,84,3,90,0,78,15,76,17,81,0,78,0,30,15,30,15,76,46,44,40,59,28,48,31,41,40,59,23,66,23,50,28,48,23,66,6,59,18,48,23,50,6,59,0,44,15,41,18,48,0,44,0,22,15,24,15,41,0,22,6,6,18,18,15,24,6,6,23,-1,23,16,18,18,23,-1,40,6,28,18,23,16,40,6,46,22,31,24,28,18,46,22,46,44,31,41,31,24],"7":[0,85,46,85,46,100,0,100,31,94,9,2,23,-2,46,91],"8":[46,78,40,94,28,82,31,76,40,94,23,101,23,84,28,82,23,101,6,94,18,82,23,84,6,94,0,78,15,76,18,82,0,78,0,66,15,69,15,76,0,66,6,51,18,62,15,69,6,51,23,44,23,60,18,62,23,44,40,51,28,62,23,60,40,51,46,66,31,69,28,62,46,66,46,78,31,76,31,69,46,38,40,53,28,42,31,35,40,53,23,60,23,44,28,42,23,60,6,53,18,42,23,44,6,53,0,38,15,35,18,42,0,38,0,22,15,24,15,35,0,22,6,6,18,18,15,24,6,6,23,-1,23,16,18,18,23,-1,40,6,28,18,23,16,40,6,46,22,31,24,28,18,46,22,46,38,31,35,31,24],"9":[2,15,7,6,18,17,14,23,7,6,19,0,22,15,18,17,19,0,32,2,26,16,22,15,32,2,43,10,29,19,26,16,43,10,46,22,31,24,29,19,46,22,46,70,31,70,31,24,0,56,6,41,18,52,15,59,6,41,23,34,23,50,18,52,23,34,40,41,28,52,23,50,40,41,46,56,31,59,28,52,46,56,46,78,31,76,31,59,46,78,40,94,28,82,31,76,40,94,23,101,23,84,28,82,23,101,6,94,18,82,23,84,6,94,0,78,15,76,18,82,0,78,0,56,15,59,15,76]};

const pl = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const WHITE = pl(0xefeee9), GREY = pl(0xc9c9c4), SOFFIT = pl(0x8a8882), UNDER = pl(0xb0ada5);
const SLAB = pl(0xb8b4aa, SURF.concrete), PAVE = pl(0xbdb9b0, SURF.concrete), JOINT = pl(0x8e8a82);
const TREAD = pl(0x6c6e70), LEAF = pl(0x9a6a42, SURF.door), DARK = pl(0x2e2826), PLATE = pl(0x2f2624);
const AC = pl(0xd0cdc4), GRILLE = pl(0x8a8c8c), MAIL = pl(0xa8aaaa, SURF.metal), LAMP = pl(0xffd49a, SURF.lamp), VENT = pl(0xa4a6a6);

let m: MeshBuf, lod = 0, fine = false, E: Edge = F;
const use = (s: Surf, k = 1) => { m.paint(s); if (k !== 1) m.col = shade(s.c, k); };
const P = (s: number, y: number, o: number): P3 => at(E, s, y, o);
const face = (a: number, b: number, y0: number, y1: number, o: number) => m.wall(E, a, b, y0, y1, a, y0, o);
const rear = (a: number, b: number, y0: number, y1: number, o: number) => m.faceTo([P(a, y0, o), P(b, y0, o), P(b, y1, o), P(a, y1, o)], -E.nx, 0, -E.nz);
const flat = (a: number, b: number, y: number, o0: number, o1: number, up = 1) => m.faceTo([P(a, y, o0), P(b, y, o0), P(b, y, o1), P(a, y, o1)], 0, up, 0);
const side = (s: number, y0: number, y1: number, o0: number, o1: number, g: number) => m.faceTo([P(s, y0, o0), P(s, y0, o1), P(s, y1, o1), P(s, y1, o0)], E.tx * g, 0, E.tz * g);
const FR = 1, TP = 2, BT = 4, LF = 8, RT = 16, BK = 32;
function bx(a: number, b: number, y0: number, y1: number, o0: number, o1: number, f = 31) {
  if (f & FR) face(a, b, y0, y1, o1);
  if (f & TP) flat(a, b, y1, o0, o1);
  if (f & BT) flat(a, b, y0, o0, o1, -1);
  if (f & LF) side(a, y0, y1, o0, o1, -1);
  if (f & RT) side(b, y0, y1, o0, o1, 1);
  if (f & BK) rear(a, b, y0, y1, o0);
}
const post = (c: number, hw: number, y0: number, y1: number, d: number, deep = fine) => bx(c - hw, c + hw, y0, y1, 0, d, deep ? FR | LF | RT : FR);
const rail = (a: number, b: number, y: number, hh: number, d: number, deep = fine) => bx(a, b, y - hh, y + hh, 0, d, deep ? FR | TP : FR);
function rake(a: number, ya: number, b: number, yb: number, h: number, o: number, both = false) {
  const q = [P(a, ya, o), P(b, yb, o), P(b, yb + h, o), P(a, ya + h, o)];
  m.faceTo(q, E.nx, 0, E.nz);
  if (both) m.faceTo(q, -E.nx, 0, -E.nz);
}
function bars(a: number, b: number, y0: number, y1: number, o: number, gap: number, hw: number, deep: boolean) {
  const n = Math.max(1, Math.round((b - a) / gap));
  for (let i = 0; i <= n; i++) { const s = a + ((b - a) * i) / n; bx(s - hw, s + hw, y0, y1, o - 2 * hw, o, deep ? FR | RT : FR); }
}

const along = (p: readonly number[]) => (p[0] - F.a[0]) * F.tx + (p[1] - F.a[1]) * F.tz;
const facing = (e: Edge) => e.nx * F.nx + e.nz * F.nz;

interface Bay { s0: number; s1: number; g: number; ground: number; mid: number; top: number; num: string; i: number; w: Wall }
function bays(k: MassSite): Bay[] {
  const pitch = F.len / NUMS.length;
  return NUMS.map((num, i) => {
    const c = pitch * (i + 0.5), d = k.doors.find((q) => Math.abs(along(pt2(q.wall.e, q.s)) - c) < SW / 2 + 0.5);
    const ground = d ? d.ground : k.groundY(...pt2(F, c, 1.5)), g = d ? d.ground + d.rise : ground;
    const w = k.detail.walls.find((q) => facing(q.e) > 0.9 && Math.abs(along(pt2(q.e, q.e.len / 2)) - c) < 0.5) ?? k.detail.walls[0];
    return { s0: c - SW / 2, s1: c + SW / 2, g, ground, mid: Math.max(k.model.base + k.model.height / 2, g + (d?.h ?? 2.05) + 0.3), top: k.mass.y1, num, i, w };
  });
}
const screen = (b: Bay): [number, number] => [b.s0 + 0.75, b.s1 - 1.2];

function cooler(c: number, y: number, hw = 0.3, h = 0.38) {
  use(AC); bx(c - hw, c + hw, y, y + h, 0, 0.3, fine ? 31 : FR | TP | LF | RT);
  use(GRILLE);
  if (!fine) { face(c - hw + 0.05, c + hw - 0.05, y + 0.06, y + h - 0.06, 0.31); return; }
  for (let i = 0; i < 4; i++) { const t = y + 0.06 + (i * (h - 0.1)) / 4; face(c - hw + 0.05, c + hw - 0.05, t, t + (h - 0.1) / 7, 0.31); }
}

function unitDoor(c: number, y: number, hi: number) {
  use(GREY); face(c - 0.53, c + 0.53, y, hi + 0.07, 0.03);
  use(LEAF);
  const o = 0.05, a = c - 0.46, b = c + 0.46, V = (s: number, h: number, u: number, v: number) => m.v(...P(s, h, o), E.nx, 0, E.nz, u, v);
  m.q(V(a, y, 0, 0), V(b, y, 1, 0), V(b, hi, 1, 1), V(a, hi, 0, 1));
  if (fine) { use(MAIL); bx(c + 0.33, c + 0.39, y + 0.97, y + 1.03, o, o + 0.06, FR | TP); }
}

function kitchen(k: MassSite, win: Win | undefined, c: number, y: number) {
  if (!win) return;
  use(GREY, 0.8); face(c - 0.49, c + 0.49, y - 0.04, y + 0.59, 0.02);
  k.pane(E, c - 0.45, c + 0.45, y, y + 0.55, 0.035, win);
  if (fine) { use(GREY, 0.8); face(c - 0.02, c + 0.02, y, y + 0.55, 0.05); }
}

function plate(c: number, y: number, o: number, num: string) {
  const hw = 0.27, hh = 0.16, H = 0.16, pitch = H * 0.6;
  use(PLATE); bx(c - hw, c + hw, y - hh, y + hh, o - 0.03, o, fine ? FR | BK | LF | RT | BT : FR);
  use(WHITE);
  const f = o + 0.012, x = hw - 0.016, v = hh - 0.016, t = 0.012;
  face(c - x, c + x, y + v - t, y + v, f); face(c - x, c + x, y - v, y - v + t, f);
  face(c - x, c - x + t, y - v + t, y + v - t, f); face(c + x - t, c + x, y - v + t, y + v - t, f);
  const x0 = c - (pitch * (num.length - 1) + H * 0.46) / 2, u = H / 100;
  for (let i = 0; i < num.length; i++) {
    const q = DIGITS[num[i]] ?? [], a = x0 + i * pitch;
    const V = (j: number) => m.v(...P(a + q[j] * u, y - H / 2 + q[j + 1] * u, f), E.nx, 0, E.nz, 0, 0);
    for (let j = 0; j < q.length; j += 8) m.q(V(j), V(j + 2), V(j + 4), V(j + 6));
  }
}

function stoop(k: MassSite, b: Bay) {
  const top = Math.max(b.g - 0.01, b.ground + 0.1), off = along(b.w.e.a);
  if (D.steps(k, b.w, { s0: b.s0 - off, s1: b.s1 - off, top, out: 0, landing: REC + 0.45, tread: 0.35, rails: 'none', color: SLAB })) return;
  if (k.col) { m.ebox(F, b.s0, b.s1, b.ground - 0.5, top, -REC, 0.45); return; }
  if (lod === 2) return;
  E = F; use(SLAB);
  flat(b.s0, b.s1, top, -REC, 0.45);
  bx(b.s0, b.s1, b.ground - 0.5, top, 0, 0.45, FR | LF | RT);
}

function bay(k: MassSite, b: Bay, win: Win | undefined) {
  const { s0, s1, g, mid } = b, lo = mid - 0.22;
  E = F;
  if (lod === 2) { use(WHITE); face(s0, s1, lo, mid + 0.12, OUT); return; }
  stoop(k, b); E = F;
  use(SOFFIT); flat(s0, s1, b.top - 0.02, -REC, 0, -1);

  const o0 = -REC + 0.05, o1 = -REC + 1.0, head = s1 - 1.0, foot = s0 + 0.75;
  use(SLAB); flat(s0, s1, mid, o1, OUT); if (!lod) flat(head, s1, mid, -REC, o1);
  use(UNDER); flat(s0, s1, lo, o1, OUT, -1); if (!lod) flat(head, s1, lo, -REC, o1, -1);
  use(WHITE);
  bx(s0, s1, lo, mid + 0.03, PROUD, OUT, lod ? FR : FR | LF | RT);
  if (!lod) { rear(s0, head, lo, mid, o1); side(head, lo, mid, -REC, o1, -1); }

  const r1 = mid + 1.05, ro = OUT + 0.03;
  if (lod) { face(s0, s1, r1 - 0.1, r1, ro); bars(s0 + 0.05, s1 - 0.05, mid, r1 - 0.1, ro, 0.9, 0.06, false); }
  else {
    bx(s0 - 0.02, s1 + 0.02, r1 - 0.06, r1, ro - 0.06, ro + 0.01, fine ? FR | TP | BK | BT : FR | TP);
    face(s0, s1, lo + 0.03, lo + 0.07, ro + 0.005);
    bars(s0 + 0.02, s1 - 0.02, lo + 0.04, r1 - 0.05, ro, fine ? 0.15 : 0.22, fine ? 0.018 : 0.024, false);
    for (const [s, d] of [[s0, -1], [s1, 1]]) {
      bx(s - 0.02, s + 0.02, r1 - 0.06, r1, PROUD, ro, TP | LF | RT);
      for (const o of [PROUD + 0.08, PROUD + 0.2]) { side(s, lo + 0.04, r1, o, o + 0.035, d); side(s, lo + 0.04, r1, o, o + 0.035, -d); }
    }
    use(GREY);
    face(s0 + 0.5, head, mid + 0.9, mid + 0.95, o1 + 0.03);
    bars(s0 + 0.5, head, mid, mid + 0.9, o1 + 0.03, fine ? 0.2 : 0.4, 0.018, false);
  }

  const rise = mid - g, run = head - foot;
  if (lod) { use(GREY); rake(foot, g, head, mid - 0.3, 0.3, o1); }
  else {
    const n = fine ? 13 : 10;
    use(TREAD);
    for (let j = 0; j < n; j++) {
      const a = foot + (run * j) / n, y = g + (rise * (j + 1)) / (n + 1);
      bx(a, a + run / n + 0.03, y - 0.06, y, o0, o1, fine ? FR | TP | LF : FR | TP);
    }
    use(GREY); rake(foot - 0.05, g - 0.05, head, mid - 0.3, 0.16, o1 + 0.01, fine);
    use(WHITE); rake(foot, g + 1.0, head, mid + 0.9, 0.05, o1 + 0.02, fine);
    for (let j = 0; j <= 6; j++) { const f = j / 6, s = foot + run * f, y = g + (rise - 0.1) * f; face(s - 0.02, s + 0.02, y, y + 1.0, o1 + 0.02); }

    const hi = Math.min(mid + 2.0, b.top - 0.15);
    E = edgeAB(pt2(F, s0, 0), pt2(F, s0, -REC));
    unitDoor(0.8, mid, hi); unitDoor(0.75, g, Math.min(g + 2.0, lo - 0.1));
    use(LAMP); bx(1.45, 1.6, mid + 1.7, mid + 1.95, 0, 0.1, FR | TP | LF | RT);
    E = edgeAB(pt2(F, s1, -REC), pt2(F, s1, 0));
    unitDoor(REC - 0.8, mid, hi);
    use(LAMP); bx(REC - 1.6, REC - 1.45, mid + 1.7, mid + 1.95, 0, 0.1, FR | TP | LF | RT);
    E = b.w.e;
    const L = E.len;
    kitchen(k, win, 1.1, g + 1.15); kitchen(k, win, L - 1.1, mid + 1.15);
    E = F;
    use(LAMP); bx(s1 - 0.75, s1 - 0.45, lo - 0.1, lo, -0.75, -0.45, FR | BT | LF | RT);
  }

  const [f0, f1] = screen(b), so = -0.05;
  use(WHITE);
  bars(f0, f1, g - 0.05, lo, so, lod ? 0.9 : 0.25, lod ? 0.06 : 0.028, !lod);
  if (lod) return;
  bx(f0 - 0.03, f1 + 0.03, lo - 0.07, lo, so - 0.07, so + 0.01, FR | BT);
  plate(f1 - 0.4, lo - 0.32, so + 0.04, b.num);
}

function walls(k: MassSite) {
  const top = k.mass.y1, foot = k.mass.y0 - 0.6;
  for (const w of k.detail.walls) {
    const ps = (w.fit?.panels ?? []).filter((p) => p.win).sort((a, b) => a.s0 - b.s0);
    if (!ps.length) continue;
    E = w.e;
    if (facing(E) < 0.9) {
      if (lod) continue;
      for (const p of ps) {
        const win = p.win!;
        use(GREY);
        post(p.s0 + 0.02, 0.04, p.y0 - 0.05, top, 0.06, false); post(p.s1 - 0.02, 0.04, p.y0 - 0.05, top, 0.06, false);
        rail(p.s0, p.s1, p.y0, 0.05, 0.06, false);
        if (p.n > 1) post(p.a + p.bw, 0.04, p.y0, top, 0.06, false);
        for (let r = 0; r < p.rows; r++) {
          const sill = p.base + r * win.floorH + win.sill;
          use(GREY); rail(p.s0, p.s1, sill, 0.04, 0.06);
          if ((p.index * 5 + r * 3) % 7 === 0) cooler(p.a + p.bw / 2, sill - 0.45, 0.28, 0.36);
        }
      }
      continue;
    }
    for (const p of ps) {
      const win = p.win!;
      if (win.mode !== MODE.ribbon) continue;
      use(w.style.wall);
      bx(0, p.s0, foot, top, -0.2, PROUD, lod ? FR : FR | LF | RT); bx(p.s1, E.len, foot, top, -0.2, PROUD, lod ? FR : FR | LF | RT);
      const a = p.s0, b = p.s1, n = p.n, W = p.bw, u = along(pt2(E, a));
      if (!lod) { use(SLAB); bx(a, b, foot, p.y0, 0, 0.1, FR | TP); }
      use(WHITE);
      const hw = lod ? 0.08 : 0.06;
      for (let c = 0; c <= n; c++) post(Math.min(b - hw, Math.max(a + hw, p.a + c * W)), hw, p.y0, top, 0.1, !lod);
      if (!lod) { rail(a, b, p.y0 + 0.05, 0.05, 0.085, false); rail(a, b, top - 0.06, 0.06, 0.085, false); }
      for (let r = 0; r < p.rows; r++) {
        const y = p.base + r * win.floorH, sill = y + win.sill, tr = y + win.sill * 0.58;
        use(WHITE);
        if (r) rail(a, b, y, 0.07, 0.08);
        rail(a, b, sill, 0.05, 0.075);
        if (lod) continue;
        for (let c = 0; c < n; c++) {
          const left = n === 4 ? c < 2 : u > 2;
          if (n === 4 ? c === 0 || c === 3 : (c === 0) === left) continue;
          const x0 = p.a + c * W, mid = x0 + W / 2, [q0, q1] = left ? [x0, mid] : [mid, x0 + W];
          use(WHITE);
          post(mid, 0.035, y, sill, 0.06, false); rail(q0, q1, tr, 0.035, 0.05, false);
          if ((p.index + r + c) % 3 === 0) cooler((q0 + q1) / 2, tr + 0.06, Math.min(0.3, W / 4 - 0.1), Math.min(0.36, sill - tr - 0.13));
        }
      }
    }
  }
}

function walks(k: MassSite) {
  if (lod === 2) return;
  E = F;
  const G = (s: number, o: number, up = 0.06): P3 => { const [x, z] = pt2(F, s, o); return [x, k.groundY(x, z) + up, z]; };
  WALKS.forEach(([s0, s1, o0, o1], i) => {
    const len = s1 - s0 > o1 - o0, step = lod ? 20 : 1.6, n = Math.max(1, Math.round((len ? s1 - s0 : o1 - o0) / step));
    for (let j = 0; j < n; j++) {
      const a = len ? s0 + ((s1 - s0) * j) / n : s0, b = len ? s0 + ((s1 - s0) * (j + 1)) / n : s1;
      const c = len ? o0 : o0 + ((o1 - o0) * j) / n, d = len ? o1 : o0 + ((o1 - o0) * (j + 1)) / n;
      use(PAVE, lod ? 1 : 0.97 + ((i + j * 3) % 4) * 0.015);
      m.faceTo([G(a, c), G(b, c), G(b, d), G(a, d)], 0, 1, 0);
      if (lod) continue;
      use(PAVE, 0.8);
      m.faceTo([G(a, d), G(b, d), G(b, d, -0.3), G(a, d, -0.3)], F.nx, 0, F.nz);
      if (!len || j === 0) m.faceTo([G(a, c), G(a, d), G(a, d, -0.3), G(a, c, -0.3)], -F.tx, 0, -F.tz);
      if (!len || j === n - 1) m.faceTo([G(b, c), G(b, d), G(b, d, -0.3), G(b, c, -0.3)], F.tx, 0, F.tz);
      if (fine && j) {
        use(JOINT);
        const [b2, d2] = len ? [a + 0.03, d] : [b, c + 0.03];
        m.faceTo([G(a, c, 0.068), G(b2, c, 0.068), G(b2, d2, 0.068), G(a, d2, 0.068)], 0, 1, 0);
      }
    }
  });
}

function roof(k: MassSite) {
  const y0 = k.mass.y0, y1 = k.mass.y1, y = y0 + (y1 - y0) * 0.45;
  for (const w of k.detail.walls) {
    if (w.ring) continue;
    E = w.e;
    const a = -EAVE, b = E.len + EAVE;
    use(WHITE); face(a, b, y0, y1, EAVE);
    use(k.detail.style.deck); flat(a, b, y1, 0, EAVE);
    if (lod === 2) continue;
    use(SOFFIT); flat(a, b, y0, 0, EAVE, -1);
    if (!lod) { use(WHITE, 0.55); face(a, b, y - 0.02, y + 0.02, EAVE + 0.02); }
  }
  if (lod) return;
  E = F;
  const depth = -((k.model.c[0] - F.a[0]) * F.nx + (k.model.c[1] - F.a[1]) * F.nz), Y = k.detail.roof.flatY, pitch = F.len / NUMS.length;
  use(VENT);
  for (let i = 0; i <= NUMS.length; i++) {
    const s = Math.min(F.len - 2.6, Math.max(2.6, i * pitch));
    bx(s - 0.22, s + 0.22, Y, Y + 0.25, -depth - 0.22, -depth + 0.22, FR | TP | LF | RT | BK);
    if (i === NUMS.length) break;
    const c = (i + 0.5) * pitch;
    bx(c - 0.25, c + 0.25, Y, Y + 0.3, -depth + 0.4, -depth + 0.9, FR | TP | LF | RT | BK);
    if (fine) for (const d of [-1.9, 1.9]) bx(c + d - 0.06, c + d + 0.06, Y, Y + 0.5, -depth - 0.06, -depth + 0.06, FR | LF | RT | BK);
  }
}

export default {
  id: 'osm:way/126439768',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'all', noSteps: 'all', noLamp: 'all', noSign: true });
    model.masses.forEach((q, i) => {
      const d = model.detail?.[i];
      if (!q.grounded || !d) return;
      d.roof.slab = { strips: [], depth: EAVE, y0: q.y1, y1: q.y1 + 0.36, side: WHITE, under: SOFFIT };
      for (const w of d.walls) {
        const [x, z] = pt2(w.e, w.e.len / 2), o = (x - F.a[0]) * F.nx + (z - F.a[1]) * F.nz;
        if (w.e.len > SW + 0.3 || o > -0.5 || o < -REC - 0.5) continue;
        w.style = cloneStyle(w.style);
        w.style.wall = { s: w.style.wall.s, c: 0xb46a52 };
        reg(d, w.style);
      }
    });
  },
  draw(k) {
    m = k.m; lod = k.lod; fine = k.close;
    if (!k.mass.grounded) { roof(k); return; }
    let win: Win | undefined;
    for (const w of k.detail.walls) for (const p of w.fit?.panels ?? []) if (p.win && p.win.mode === MODE.punched) win ??= p.win;
    for (const b of bays(k)) bay(k, b, win);
    if (lod < 2) walls(k);
    walks(k);
  },
  collide(k) {
    if (!k.mass.grounded) return;
    m = k.m; lod = 2; fine = false;
    for (const b of bays(k)) {
      stoop(k, b);
      m.ebox(F, b.s0, screen(b)[1], b.g - 0.3, b.mid, -REC, -0.05);
    }
  },
} satisfies Site;
