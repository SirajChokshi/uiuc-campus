
import { MODE, SURF, at, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Win, type Wall, type Door } from './_api.ts';

const P = (c: number, s: number = SURF.plain): Surf => ({ s, c });

const facing = (k: MassSite, nx: number, nz: number) =>
  k.detail.walls.filter((w) => !w.ring && w.e.nx * nx + w.e.nz * nz > 0.9).sort((a, b) => b.e.len - a.e.len)[0];

function reveal(k: MassSite, e: Edge, c: number, y: number, w: number, h: number, t: number, d: number, surf: Surf) {
  const a = c - w / 2, b = c + w / 2;
  k.m.paint(surf);
  k.m.relief(e, a - t, a, y, y + h, d);
  k.m.relief(e, b, b + t, y, y + h, d);
  k.m.relief(e, a - t, b + t, y + h, y + h + t, d);
}


function eachWindow(w: Wall, f: (c: number, y: number, wd: number, h: number) => void) {
  for (const p of w.fit?.panels ?? []) {
    if (!p.win || p.depth) continue;
    for (let r = 0; r < p.rows; r++) for (let i = 0; i < p.n; i++) f(p.a + (i + 0.5) * p.bw, p.base + r * p.win.floorH + p.win.sill, p.win.w, p.win.h);
  }
}


function quad(k: MassSite, e: Edge, pts: [number, number, number][], ds: number, dy: number, dout: number) {
  k.m.faceTo(pts.map(([s, y, o]) => at(e, s, y, o)), e.tx * ds + e.nx * dout, dy, e.tz * ds + e.nz * dout);
}


function dice(seed: number) {
  let a = Math.floor(Math.abs(seed) * 7919) | 1;
  return () => { a = (Math.imul(a, 1103515245) + 12345) & 0x7fffffff; return ((a >>> 8) & 0xffff) / 65536; };
}


function raised(k: MassSite, e: Edge, c: number, y: number, o: number, w: number, h: number, text: string, fg: number, bg: number, depth = 0.06, lit = false) {
  k.signs.push({ text, p: at(e, c, y, o + 0.025 + depth), nx: e.nx, nz: e.nz, w, h, fg, bg, serif: false, lit, bare: { depth, layers: 3, markColor: fg, shadow: shade(bg, 0.5) } });
}


function clump(k: MassSite, x: number, y: number, z: number, rx: number, ry: number, rz: number, c: number, n: number, rows: number, rnd: () => number, s: number = SURF.foliage) {
  const m = k.m, first = m.nv, turn = rnd() * 6.28, lump = Array.from({ length: n }, () => 0.88 + rnd() * 0.24);
  for (let j = 0; j <= rows; j++) {
    const t = j / rows, el = -0.9 + (t * (Math.PI / 2 + 0.9)), ce = Math.cos(el), se = Math.sin(el);
    m.paint(P(shade(c, 0.55 + 0.6 * t), s));
    for (let i = 0; i <= n; i++) {
      const a = turn - (i / n) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), q = j === rows ? 0 : lump[(i + j) % n];
      m.v(x + ca * ce * rx * q, y + se * ry, z + sa * ce * rz * q, ca * ce, se, sa * ce, (i / n) * 6.28 * rx + x, t * 2.4 * ry);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const a = first + j * (n + 1) + i; m.q(a, a + 1, a + n + 2, a + n + 1); }
}


function spray(k: MassSite, p: P3, q: P3, side: P3, n: P3, c: number) {
  const m = k.m, mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, mz = (p[2] + q[2]) / 2;
  m.paint(P(shade(c, 0.8), SURF.foliage));
  const i = m.v(p[0], p[1], p[2], n[0], n[1], n[2], p[0] * 2 + p[2], p[1] * 2);
  m.paint(P(c, SURF.foliage));
  m.v(mx + side[0], my + side[1], mz + side[2], n[0], n[1], n[2], p[0] * 2 + p[2] + 0.4, p[1] * 2 + 0.4);
  m.v(q[0], q[1], q[2], n[0], n[1], n[2], p[0] * 2 + p[2], p[1] * 2 + 0.8);
  m.v(mx - side[0], my - side[1], mz - side[2], n[0], n[1], n[2], p[0] * 2 + p[2] - 0.4, p[1] * 2 + 0.4);
  const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2];
  const f = (side[1] * uz - side[2] * uy) * n[0] + (side[2] * ux - side[0] * uz) * n[1] + (side[0] * uy - side[1] * ux) * n[2];
  if (f > 0) m.q(i, i + 1, i + 2, i + 3); else m.q(i, i + 3, i + 2, i + 1);
}


function yew(k: MassSite, x: number, y: number, z: number, r: number, h: number, c: number) {
  const rnd = dice(x * 2.3 + z * 1.9);
  if (k.lod) { clump(k, x, y + h * 0.4, z, r, h * 0.6, r, c, 5, 2, rnd); return; }
  clump(k, x, y + h * 0.38, z, r, h * 0.6, r, c, 8, 4, rnd);
  const turn = rnd() * 6.28;
  for (let i = 0; i < 2; i++) {
    const a = turn + i * 2.6, q = r * (0.5 + rnd() * 0.12);
    clump(k, x + Math.cos(a) * r * 0.55, y + h * (0.3 + rnd() * 0.25), z + Math.sin(a) * r * 0.55, q, h * 0.38, q, shade(c, 0.9 + rnd() * 0.2), 6, 3, rnd);
  }
  for (let i = 0; i < 16; i++) {
    const t = (i + 0.5) / 16, el = Math.asin(-0.2 + 1.15 * t), a = i * 2.39996 + turn, ce = Math.cos(el), ny = Math.sin(el), ca = Math.cos(a), sa = Math.sin(a);
    const px = x + ce * ca * r * 0.93, py = y + h * 0.38 + ny * h * 0.57, pz = z + ce * sa * r * 0.93, l = 0.07 + rnd() * 0.05, w = 0.045;
    spray(k, [px, py, pz], [px + ca * l * ce, py + l * (0.5 + ny * 0.5), pz + sa * l * ce], [-sa * w, 0.02, ca * w], [ca * ce, ny + 0.3, sa * ce], shade(c, 0.75 + 0.4 * t));
  }
}


const WHITE = P(0xdeded9), SOFFIT = P(0xc4c2bc), DARK = P(0x2a2422), CAP = P(0xa9abb4, SURF.metal);
const STEEL = P(0x9a9c9e, SURF.metal), WALK = P(0xb4b0a8, SURF.concrete), IRON = P(0x1e1e20);
const OUT = 0.62, FASCIA = 0.58;

const ground = (k: MassSite, e: Edge, s: number, o: number) => { const [x, z] = pt2(e, s, o); return k.groundY(x, z); };

function post(k: MassSite, e: Edge, s: number, o: number, y0: number, y1: number, w: number, d = w, open = 1) {
  const [x, z] = pt2(e, s, o);
  k.m.box(x, y0, z, w, y1 - y0, d, e.tx, e.tz, open);
}

function rake(k: MassSite, e: Edge, a: [number, number], b: [number, number], h: number, o: number, t: number) {
  const m = k.m;
  m.paint(WHITE);
  quad(k, e, [[a[0], a[1] - h, o], [b[0], b[1] - h, o], [b[0], b[1], o], [a[0], a[1], o]], 0, 0, 1);
  if (k.lod) return;
  m.paint(SOFFIT);
  quad(k, e, [[a[0], a[1] - h, o - t], [b[0], b[1] - h, o - t], [b[0], b[1] - h, o], [a[0], a[1] - h, o]], 0, -1, 0);
}

function hall(k: MassSite) {
  const R = k.detail.roof, m = k.m, roof = k.detail.style.roof, wall = k.detail.style.wall, ov = 0.5;
  for (const g of R.walls) {
    const e = { ...g.e }, c = e.len / 2, top = R.top, slope = (top - R.eave) / c, low = R.eave - ov * slope;
    for (const d of [-1, 1]) {
      const end = c + d * (c + ov), back = -0.05;
      m.paint(roof);
      quad(k, e, [[c, top + 0.02, back], [end, low + 0.02, back], [end, low + 0.02, ov], [c, top + 0.02, ov]], d * slope, 1, 0);
      rake(k, e, [end, low + 0.06], [c, top + 0.06], 0.36, ov + 0.01, ov + 0.05);
      if (!k.lod) { m.paint(WHITE); quad(k, e, [[c, top - 0.3, ov - 0.3], [end, low - 0.3, ov - 0.3], [end, low + 0.02, ov - 0.3], [c, top + 0.02, ov - 0.3]], 0, 0, -1); }
    }
    if (k.lod < 2) for (const u of [0, e.len - 0.2]) m.paint(WHITE).wall(e, u, u + 0.2, R.eave - 1.6, R.eave, 0, 0, 0.03);
    if (k.lod) continue;
    m.paint(P(shade(wall.c, 0.9), wall.s));
    for (let s = 1.2; s < e.len - 1; s += 0.8) m.wall(e, s - 0.02, s + 0.02, R.eave - 1.4, top - Math.abs(s - c) * slope - 0.05, 0, 0, 0.02);
  }
  const half = R.walls[0] ? R.walls[0].e.len / 2 : 10, slope = (R.top - R.eave) / half, low = R.eave - ov * slope;
  for (const w of k.detail.walls) {
    if (Math.abs(w.e.nx) < 0.9) continue;
    const e = { ...w.e };
    if (k.lod < 2) { m.paint(roof); quad(k, e, [[0, R.eave + 0.02, -0.05], [e.len, R.eave + 0.02, -0.05], [e.len, low + 0.02, ov], [0, low + 0.02, ov]], 0, 1, slope); }
    m.paint(WHITE).wall(e, -ov, e.len + ov, low - 0.28, low + 0.05, 0, 0, ov + 0.02);
    if (k.lod) continue;
    for (const [s, d] of [[-ov, -1], [e.len + ov, 1]]) quad(k, e, [[s, low - 0.28, 0], [s, low - 0.28, ov + 0.02], [s, low + 0.05, ov + 0.02], [s, R.eave + 0.05, 0]], d, 0, 0);
    m.paint(SOFFIT); quad(k, e, [[0, low - 0.26, 0], [e.len, low - 0.26, 0], [e.len, low - 0.26, ov], [0, low - 0.26, ov]], 0, -1, 0);
    for (const s of [0.8, e.len - 0.8]) m.paint(WHITE).ebox(e, s - 0.06, s + 0.06, low - 1.6, low - 0.26, 0.02, 0.14, 3);
  }
  for (const [a, b] of R.ridges) {
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]), ux = (b[0] - a[0]) / len, uz = (b[2] - a[2]) / len;
    m.paint(CAP);
    if (!k.lod) { m.box((a[0] + b[0]) / 2, a[1] - 0.1, (a[2] + b[2]) / 2, len + 2 * ov, 0.2, 0.5, ux, uz, 1); continue; }
    const q = (p: P3, d: number, x: number): P3 => [p[0] + ux * x - uz * d, p[1] + 0.08, p[2] + uz * x + ux * d];
    m.faceTo([q(a, -0.3, -ov), q(b, -0.3, ov), q(b, 0.3, ov), q(a, 0.3, -ov)], 0, 1, 0);
  }
}

function fascia(k: MassSite, e: Edge, gap?: [number, number]) {
  const m = k.m, R = k.detail.roof, y = (R.eaves[0]?.q[2][1] ?? R.eave - 0.14) + 0.03, f = OUT + 0.06;
  const spans: [number, number][] = gap ? [[-f, gap[0]], [gap[1], e.len + f]] : [[-f, e.len + f]];
  for (const [a, b] of spans) {
    m.paint(WHITE).wall(e, a, b, y - FASCIA, y + 0.04, 0, 0, f);
    if (k.lod) continue;
    m.paint(SOFFIT);
    quad(k, e, [[a, y - FASCIA, 0], [b, y - FASCIA, 0], [b, y - FASCIA, f], [a, y - FASCIA, f]], 0, -1, 0);
    m.paint(CAP).ebox(e, a - 0.03, b + 0.03, y, y + 0.1, OUT - 0.15, f + 0.03, 1);
  }
  return y;
}

const HALF = 3.5, RISE = 1.75, REACH = 1.3;

function screen(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, cols: number) {
  const w = Math.round((s1 - s0) * 10) / 10, h = Math.round((y1 - y0) * 10) / 10, src = k.detail.style.win;
  const win: Win = { ...src, deep: undefined, splay: undefined, slab: undefined, mode: MODE.punched, group: 1, band: 0, uneven: 0, fit: 0, lift: 0.25, base: undefined,
    w, h, sill: 0, floorH: h, recess: 0.05, cols, rows: 1, barred: true, trimBits: 0, trim: DARK.c, frame: DARK.c, frameW: 0.07, lit: 0.3, glass: 0x20262a };
  k.m.paint(DARK, k.kit.id(`${k.model.id}|screen${w}|${h}`, win), s1 - s0).wall(e, s0, s1, y0, y1, 0, 0, o);
}

function entry(k: MassSite, door: Door, y: number) {
  const m = k.m, e = { ...door.wall.e }, c = door.s, R = k.detail.roof, st = door.wall.style, g = door.ground + door.rise;
  const p = door.wall.fit?.panels.find((q) => q.depth < 0), back = p?.depth ?? 0, a = p?.s0 ?? c - 2.7, b = p?.s1 ?? c + 2.7, lid = p?.y1 ?? g + 2.95;
  const foot = y - 0.2, peak = foot + RISE, F = OUT + 0.06, sill = lid + 0.34;
  let deep = -3;
  for (; deep > -9; deep -= 0.5) { const [x, z] = pt2(e, c, deep); if (R.heightAt(x, z) > peak + 0.05) break; }
  for (const d of [-1, 1]) {
    m.paint(st.roof);
    quad(k, e, [[c + d * HALF, foot, F], [c, peak, F], [c, peak, deep], [c + d * HALF, foot, deep]], d * RISE, HALF, 0);
    rake(k, e, [c + d * (HALF + 0.1), foot + 0.02], [c, peak + 0.08], 0.34, F + 0.02, 0.4);
  }
  if (!k.lod) m.paint(CAP).beam(at(e, c, peak + 0.04, F), at(e, c, peak + 0.04, deep + 0.3), 0.22);
  const G = F - 0.3;
  m.paint(P(shade(st.wall.c, 0.95), st.wall.s));
  quad(k, e, [[c - HALF + 0.1, foot - 0.05, G], [c + HALF - 0.1, foot - 0.05, G], [c, peak - 0.1, G]], 0, 0, 1);
  m.wall(e, c - HALF, c + HALF, Math.min(sill, y - FASCIA), foot, 0, 0, G);
  if (!k.lod) {
    m.paint(P(shade(st.wall.c, 0.82), st.wall.s));
    for (let u = -2.5; u <= 2.51; u += 0.5) m.wall(e, c + u - 0.02, c + u + 0.02, sill, peak - (Math.abs(u) / HALF) * RISE - 0.3, 0, 0, G + 0.02);
  }
  m.paint(P(0xb9a48c));
  if (k.lod === 2) { m.wall(e, a - 0.25, b + 0.25, lid, sill, 0, 0, REACH); return; }
  post(k, e, (a + b) / 2, (back + REACH) / 2, lid, sill, b - a + 0.5, REACH - back, 0);
  m.paint(IRON);
  for (const s of [a - 0.1, b + 0.1]) {
    if (k.lod) m.wall(e, s - 0.06, s + 0.06, g, lid, 0, 0, REACH - 0.15);
    else post(k, e, s, REACH - 0.15, g - 0.3, lid, 0.09, 0.09, 3);
  }
  const o = back + 0.04, l = c - door.w / 2, r = c + door.w / 2, top = g + door.h;
  screen(k, e, a + 0.3, l - 0.1, g + 0.05, top, o, 2);
  screen(k, e, r + 0.1, b - 0.3, g + 0.05, top, o, 2);
  screen(k, e, a + 0.3, b - 0.3, top + 0.1, lid - 0.02, o + 0.1, 6);
  m.paint(WALK);
  quad(k, e, [[a, g + 0.03, back], [b, g + 0.03, back], [b, g + 0.03, 2.2], [a, g + 0.03, 2.2]], 0, 1, 0);
  if (k.lod) return;
  m.wall(e, a, b, g - 0.5, g + 0.03, 0, 0, 2.2);
  m.paint(DARK);
  for (const s of [a + 0.3, l - 0.08, r + 0.08, b - 0.3]) m.ebox(e, s - 0.1, s + 0.1, g, lid, back, o + 0.12, 3);
  m.ebox(e, a + 0.25, b - 0.25, top - 0.02, top + 0.14, back, o + 0.16);
  raised(k, e, c, (lid + sill) / 2, REACH, 3.6, 0.28, 'CANAAN ACADEMY', 0x6a0c14, 0xb9a48c, 0.01);
  m.paint(IRON);
  for (const s of [a - 0.1, b + 0.1]) {
    m.beam(at(e, s, g + 0.9, 0.05), at(e, s, g + 0.9, REACH - 0.15), 0.05);
    m.beam(at(e, s, g + 0.5, 0.05), at(e, s, g + 0.5, REACH - 0.15), 0.04);
  }
}

function siding(k: MassSite, w: Wall, y: number) {
  const e = { ...w.e }, st = w.style, line = k.model.base + 1.1, holes = (w.fit?.panels ?? []).filter((p) => p.depth < 0);
  const spans: [number, number][] = [];
  let s = 0;
  for (const p of holes) { spans.push([s, p.s0]); s = p.s1; }
  spans.push([s, e.len]);
  for (const [a, b] of spans) {
    k.m.paint(st.plinth);
    if (k.lod) { k.m.wall(e, a, b, k.model.base - 0.6, line, a, 0, 0.05); continue; }
    k.m.relief(e, a, b, k.model.base - 0.6, line, 0.05, true);
    k.m.paint(P(0x5a4c48)).relief(e, a, b, line - 0.03, line + 0.04, 0.08, true);
  }
  if (k.lod) return;
  const wins: [number, number, number, number][] = [];
  eachWindow(w, (c, b, wd, h) => wins.push([c - wd / 2 - 0.1, c + wd / 2 + 0.1, b - 0.1, b + h + 0.1]));
  k.m.paint(P(shade(st.wall.c, 0.9), st.wall.s));
  for (const [a, b] of spans) for (let u = a + 0.6; u < b - 0.3; u += 0.6) {
    const hit = wins.find((q) => u > q[0] && u < q[1]), top = y - FASCIA + 0.02;
    if (!hit) { k.m.wall(e, u - 0.02, u + 0.02, line, top, 0, 0, 0.015); continue; }
    if (hit[2] > line + 0.1) k.m.wall(e, u - 0.02, u + 0.02, line, hit[2], 0, 0, 0.015);
    if (top > hit[3] + 0.1) k.m.wall(e, u - 0.02, u + 0.02, hit[3], top, 0, 0, 0.015);
  }
}

function spout(k: MassSite, e: Edge, s: number, y: number) {
  const m = k.m.paint(WHITE), low = y - FASCIA, g = ground(k, e, s, 0.2);
  m.ebox(e, s - 0.06, s + 0.06, g, low - 0.35, 0.06, 0.16, 3);
  m.beam(at(e, s, low - 0.35, 0.11), at(e, s, low + 0.05, OUT - 0.1), 0.11);
  m.beam(at(e, s, g + 0.15, 0.11), at(e, s, g + 0.05, 0.5), 0.11);
}

function vents(k: MassSite, e: Edge) {
  const m = k.m, R = k.detail.roof, n = k.lod ? 6 : 12;
  const [x, z] = pt2(e, 5.2, -1.8), y = R.heightAt(x, z);
  m.paint(STEEL).box(x, y - 0.4, z, 0.9, 1.1, 0.9, e.tx, e.tz);
  if (!k.lod) m.cyl(x, y + 0.7, z, 0.35, 0.35, 0.5, n, false);
  m.cyl(x, y + (k.lod ? 0.7 : 1.2), z, 0.6, 0.6, k.lod ? 1.35 : 0.85, n, true);
  const [x2, z2] = pt2(e, 7.6, -3.6), y2 = R.heightAt(x2, z2);
  m.paint(STEEL).box(x2, y2 - 0.4, z2, 0.8, 1.2, 0.8, e.tx, e.tz);
  m.paint(P(0x3a3c40)).box(x2, y2 + 0.8, z2, 0.7, 0.6, 0.7, e.tx, e.tz);
  if (k.lod) return;
  for (const s of [26.5, 27.3, 28.2]) { const [px, pz] = pt2(e, s, -4); m.paint(WHITE).cyl(px, R.heightAt(px, pz) - 0.2, pz, 0.06, 0.06, 0.7, 6, true); }
}

function seams(k: MassSite, e: Edge, c: number) {
  const R = k.detail.roof, roof = k.detail.style.roof;
  const h = (s: number, o: number) => { const [x, z] = pt2(e, s, o); return R.heightAt(x, z); };
  const slope = (h(c, -4) - h(c, -1)) / 3;
  k.m.paint(P(shade(roof.c, 1.35), roof.s));
  for (let s = 1; s < e.len - 0.8; s += 0.6) {
    const run = Math.min(5.6, s - 0.2, e.len - s - 0.2);
    if (run < 1) continue;
    const y0 = h(s, 0) + 0.03, y1 = y0 + slope * run;
    quad(k, e, [[s - 0.025, y0, 0], [s + 0.025, y0, 0], [s + 0.025, y1, -run], [s - 0.025, y1, -run]], 0, 1, slope);
  }
}

function planting(k: MassSite, e: Edge, c: number) {
  const m = k.m;
  for (const [a, b] of [[0.2, c - 2.9], [c + 2.9, e.len - 0.2]]) {
    const n = Math.ceil((b - a) / 4), st = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const u = a + i * st, v = u + st, y0 = ground(k, e, u, 1), y1 = ground(k, e, v, 1);
      m.paint(P(0x4a3a2e, SURF.gravel));
      quad(k, e, [[u, y0 + 0.07, 0], [v, y1 + 0.07, 0], [v, y1 + 0.07, 1.1], [u, y0 + 0.07, 1.1]], 0, 1, 0);
      m.paint(P(0x9a968e, SURF.gravel));
      quad(k, e, [[u, y0 + 0.07, 1.1], [v, y1 + 0.07, 1.1], [v, y1 + 0.05, 1.5], [u, y0 + 0.05, 1.5]], 0, 1, 0);
    }
  }
  for (const [d, r] of [[-17.6, 0.3], [-14.6, 0.5], [-12, 0.28], [-10.2, 0.55], [-7.6, 0.3], [-3.6, 0.4], [3.7, 0.55], [6.6, 0.3], [14.4, 0.5]]) {
    const [x, z] = pt2(e, c + d, 0.6);
    yew(k, x, k.groundY(x, z) + 0.05, z, r, r * 1.5, 0x3d4a2a);
  }
}

export default {
  id: 'osm:way/651220072',
  keepCorrections: true,
  arrange(_city, model) {
    model.b = { ...model.b, yearBuilt: 2000 };
  },
  draw(k) {
    if (k.mass.kind === 'pavilion') { hall(k); return; }
    if (k.index !== 0) return;
    const door = k.doors.find((o) => o.main);
    for (const w of k.detail.walls) {
      if (w.ring) continue;
      const e = { ...w.e }, front = door?.wall === w;
      const y = fascia(k, e, front ? [door.s - HALF, door.s + HALF] : undefined);
      if (front) entry(k, door, y);
      if (k.lod === 2) continue;
      if (front) { vents(k, e); siding(k, w, y); }
      if (k.lod) continue;
      if (front) {
        eachWindow(w, (c, b, wd, h) => { reveal(k, e, c, b, wd, h, 0.06, 0.08, DARK); k.m.relief(e, c - wd / 2 - 0.06, c + wd / 2 + 0.06, b - 0.06, b, 0.1); });
        seams(k, e, door.s);
        for (const d of [-12.6, 5.4, 12.2, 17.6]) spout(k, e, door.s + d, y);
        const s = door.s + 8.0, g = ground(k, e, s, 0.6);
        k.m.paint(P(0xa8988a)).relief(e, s - 0.35, s + 0.35, g + 1.1, g + 2.3, 0.25);
        for (let i = 0; i < 3; i++) {
          const u = door.s + 9.6 + i * 0.95, f = ground(k, e, u, 0.6);
          k.m.paint(P(0x62656a)); post(k, e, u, 0.65, f - 0.2, f + 0.85, 0.8);
          k.m.paint(P(0x3c3e40)); post(k, e, u, 0.65, f + 0.85, f + 0.88, 0.6);
        }
        planting(k, e, door.s);
      } else for (const u of [e.len * 0.3, e.len * 0.7]) spout(k, e, u, y);
    }
  },
} satisfies Site;
