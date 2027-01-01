import { SURF, TRIM, at, cloneStyle, edgeAB, pt2, shade, type City, type Door, type Edge, type MassSite, type Model, type P3, type Reg, type Site, type Surf, type Wall } from './_api.ts';

type Spec = [string, number, number, number, number, number, number, number, number];
interface Cfg { kind: 'dup' | 'row'; spec: Spec[]; spouts: number[][]; vents: number[][]; boxes: number[][]; nums: string[]; backs?: number[][]; fwd: number[]; ov: number; corners?: number[][]; patio?: number[][]; eave?: number[][] }
const C: Cfg = {"kind": "dup", "spec": [["A", 2.8, 0.06, 1.46, 2, 2, 2, 0.0, 1], ["b", 2.8, 0.06, 0.85, 1, 3, 1, 0.0, 0], ["f", 2.2, 0.06, 1.46, 2, 2, 2, 0.0, 1], ["b", 2.2, 0.06, 0.85, 1, 2, 1, 0.0, 0], ["r", 2.0, 0.06, 1.46, 2, 2, 2, 0.0, 1], ["q", 2.0, 0.06, 0.85, 1, 2, 1, 0.0, 0], ["r", 2.0, 0.06, 1.46, 2, 2, 2, 0.0, 1], ["q", 2.0, 0.06, 0.85, 1, 2, 1, 0.0, 0], ["r", 1.0, 0.06, 1.0, 1, 1, 2, 0.0, 1], ["r", 1.8, 0.06, 1.46, 2, 2, 2, 0.0, 0], ["A", 2.8, 0.06, 1.46, 2, 2, 2, 0.0, 1], ["b", 2.8, 0.06, 0.85, 1, 3, 1, 0.0, 0], ["a", 2.2, 0.06, 1.46, 2, 2, 2, 0.0, 1], ["b", 2.2, 0.06, 0.85, 1, 2, 1, 0.0, 0], ["r", 2.0, 0.06, 1.46, 2, 2, 2, 0.0, 1], ["q", 2.0, 0.06, 0.85, 1, 2, 1, 0.0, 0], ["r", 2.0, 0.06, 1.46, 2, 2, 2, 0.0, 1], ["q", 2.0, 0.06, 0.85, 1, 2, 1, 0.0, 0], ["r", 1.0, 0.06, 1.0, 1, 1, 2, 0.0, 1], ["r", 1.8, 0.06, 1.46, 2, 2, 2, 0.0, 0]], "spouts": [[1154.5, 1175.35], [1154.5, 1155.95], [1163.5, 1165.65]], "corners": [[1163.5, 1179.2], [1154.5, 1179.2], [1163.5, 1152.1], [1154.5, 1152.1]], "vents": [[1159.36, 1174.26], [1159.36, 1173.66], [1159.36, 1169.55], [1159.36, 1168.95], [1159.36, 1162.35], [1159.36, 1161.75], [1159.36, 1157.64], [1159.36, 1157.04], [1156.3, 1166.35], [1156.3, 1164.95]], "boxes": [[1159.45, 1177.28], [1159.45, 1167.87], [1159.45, 1163.43], [1159.45, 1154.02]], "nums": ["1803", "1804"], "fwd": [1.0, 0.0], "patio": [[1163.5, 1170.48], [1163.5, 1160.82]], "ov": 0.45};

const P = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const WHITE = P(0xecebe5), BROWN = P(0x5c4036), STONE = P(0xbdb5a6), PIPE = P(0x2e2e30), AC = P(0xdcdbd5), GRILLE = P(0x9a9c9c, SURF.louver);
const DARK = P(0x3a3633), LAMP = P(0xffc98a, SURF.lamp), PLAQUE = P(0xd9d2c0), SLAB = P(0xaaa59a, SURF.concrete), SAGE = P(0x5f7a69);
const GLASS = P(0x4b4749), KICK = P(0xd6d5cf), BAND = P(0xe2ded2);
const SINK = 0.07, REACH = 0.4;

function arrange(city: City, model: Model, reg: Reg) {
  for (const d of model.detail ?? []) for (const w of d.walls) for (const p of w.fit?.panels ?? []) {
    const q = C.spec[p.index];
    if (!q || !p.win) continue;
    const [, width, sill, h, sashes, cols, rows] = q, L = p.s1 - p.s0, H = p.y1 - p.y0;
    p.win = { ...p.win, w: Math.min(width, L - 0.1), sill, h: Math.min(h, H - sill - 0.05), floorH: H, group: 1, cols, rows, trimBits: rows === 2 && sashes === 1 ? TRIM.rail : 0, frameW: C.kind === 'row' ? 0.04 : 0.055, frame: WHITE.c, trim: WHITE.c, recess: 0.12, deep: true, barred: true };
    p.id = city.addStyle(p.win); p.n = 1; p.bw = L; p.a = p.s0; p.base = p.y0; p.rows = 1;
  }
  for (const o of model.doors ?? []) {
    const d = model.detail![o.mass];
    if (o.wall.style === d.style) { const st = cloneStyle(d.style); st.trim = WHITE; reg(d, st); o.wall.style = st; }
    o.seat = -SINK;
  }
}

const quad = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
const flat = (k: MassSite, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up = 1) => k.m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const cheek = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) => k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * dir, 0, e.tz * dir);
function bar(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
  quad(k, e, s0, s1, y0, y1, Math.max(d, k.lod ? 0.05 : 0));
  if (k.lod) return;
  if (y1 - y0 > s1 - s0) { cheek(k, e, s0, y0, y1, 0, d, -1); cheek(k, e, s1, y0, y1, 0, d, 1); }
  else { flat(k, e, s0, s1, y1, 0, d); flat(k, e, s0, s1, y0, 0, d, -1); }
}

function locate(k: MassSite, p: number[]): { w: Wall; s: number } | undefined {
  let best: { w: Wall; s: number } | undefined, bd = 0.6;
  for (const w of k.detail.walls) {
    const e = w.e, dx = p[0] - e.a[0], dz = p[1] - e.a[1], s = dx * e.tx + dz * e.tz, o = Math.abs(dx * e.nx + dz * e.nz);
    if (s > 0.05 && s < e.len - 0.05 && o < bd) { bd = o; best = { w, s }; }
  }
  return best;
}
const facing = (e: Edge) => e.nx * C.fwd[0] + e.nz * C.fwd[1];
const ground = (k: MassSite, e: Edge, s: number, o: number) => { const [x, z] = pt2(e, s, o); return k.groundY(x, z); };

function cooler(k: MassSite, e: Edge, s: number, y: number, half: number, h: number, g: number) {
  const m = k.m;
  m.paint(KICK); quad(k, e, s - half, s + half, y + 0.03, y + h, g);
  m.paint(AC).ebox(e, s - 0.3, s + 0.3, y + 0.08, y + 0.46, g, 0.3);
  m.paint(GRILLE); quad(k, e, s - 0.24, s + 0.24, y + 0.14, y + 0.4, 0.31);
}

function mullion(k: MassSite, e: Edge, c: number, lo: number, hi: number, hw: number, g: number) {
  k.m.paint(WHITE);
  if (k.lod) { quad(k, e, c - hw, c + hw, lo, hi, 0.05); return; }
  quad(k, e, c - hw, c + hw, lo, hi, 0.015);
  cheek(k, e, c - hw, lo, hi, g, 0.015, -1); cheek(k, e, c + hw, lo, hi, g, 0.015, 1);
}

function windows(k: MassSite) {
  const m = k.m, near = k.lod === 0, g = m.facade?.whole ? -0.1 : 0.01;
  const ev = eaves(k)[0], soffit = ev ? ev.y - ev.drop - 0.2 : k.mass.y1;
  for (const w of k.detail.walls) for (const p of w.fit?.panels ?? []) {
    const q = C.spec[p.index];
    if (!p.win || !q) continue;
    const [tag, , , , sashes, , , low, eave] = q, e = w.e, c = (p.s0 + p.s1) / 2, hw = p.win.w / 2, lo = p.base + p.win.sill, hi = lo + p.win.h;
    const back = tag === 'r' || tag === 'q';
    if (eave && soffit > hi) {
      m.paint(BAND);
      if (near) { quad(k, e, p.s0, p.s1, hi, soffit + 0.02, 0.045); cheek(k, e, p.s0, hi, soffit, 0, 0.045, -1); cheek(k, e, p.s1, hi, soffit, 0, 0.045, 1); flat(k, e, p.s0, p.s1, hi, 0, 0.045, -1); }
      else quad(k, e, p.s0, p.s1, hi, soffit + 0.05, 0.07);
    }
    if (sashes > 1 && (near || !back)) mullion(k, e, c, lo, hi, C.kind === 'row' ? 0.055 : 0.08, Math.min(g, 0));
    if (low) {
      const foot = p.y0 + 0.04, top = p.y0 + low, o = near ? 0.012 : 0.04;
      m.paint(SAGE);
      quad(k, e, p.s0, c - 0.03, foot, top, o); quad(k, e, c + 0.03, p.s1, foot, top, o);
      m.paint(STONE); bar(k, e, p.s0 - 0.03, p.s1 + 0.03, p.y0 - 0.07, p.y0 + 0.01, 0.07);
      if (near && tag === 'S') cooler(k, e, c + (p.index % 2 ? 1 : -1) * (hw / 2 + 0.01), lo, hw / 2 - 0.07, p.win.h / 2 - 0.03, g);
      continue;
    }
    if (back) {
      if (near) { m.paint(STONE); bar(k, e, p.s0 - 0.04, p.s1 + 0.04, p.y0 - 0.08, p.y0 + 0.02, 0.07); }
      continue;
    }
    m.paint(STONE);
    if (near) m.relief(e, p.s0 - 0.05, p.s1 + 0.05, p.y0 - 0.09, p.y0 + 0.02, 0.09);
    else quad(k, e, p.s0, p.s1, p.y0 - 0.1, p.y0 + 0.02, 0.06);
    if (!near) continue;
    if (C.kind === 'dup') {
      m.paint(WHITE);
      bar(k, e, p.s0, c - hw, lo, hi, 0.03); bar(k, e, c + hw, p.s1, lo, hi, 0.03);
      if (!eave) bar(k, e, p.s0, p.s1, hi, p.y1, 0.03);
    }
    if (tag === 'A' || tag === 'a') cooler(k, e, c - hw / 2 - 0.01, lo, hw / 2 - 0.1, 0.54, g);
  }
}

function storm(k: MassSite, e: Edge, s: number, w: number, y: number, h: number, o: number, own: boolean) {
  const m = k.m, a = s - w / 2, b = s + w / 2, t = y + h, row = C.kind === 'row', g0 = y + (row ? 0.62 : 0.8), near = k.lod === 0;
  m.paint(WHITE);
  if (own) quad(k, e, a - 0.1, b + 0.1, y, t + 0.1, o); else quad(k, e, a, b, y, t, o);
  m.paint(GLASS); quad(k, e, a + 0.1, b - 0.1, g0, t - 0.1, o + 0.012);
  if (!near) return;
  m.paint(WHITE);
  if (own) { bar(k, e, a - 0.1, a, y, t, o + 0.06); bar(k, e, b, b + 0.1, y, t, o + 0.06); bar(k, e, a - 0.1, b + 0.1, t, t + 0.1, o + 0.06); }
  m.paint(KICK); quad(k, e, a + 0.14, b - 0.14, y + 0.12, g0 - 0.1, o + 0.008);
  m.paint(DARK).ebox(e, b - 0.09, b - 0.05, y + 0.95, y + 1.12, o, o + 0.06, 3);
}

function plaque(k: MassSite, e: Edge, s: number, y: number, text: string) {
  k.m.paint(PLAQUE); quad(k, e, s - 0.2, s + 0.2, y - 0.09, y + 0.09, 0.025);
  k.signs.push({ text, p: at(e, s, y, 0.04), nx: e.nx, nz: e.nz, w: 0.36, h: 0.15, fg: 0x2a2624, bg: 0xd9d2c0, serif: false, lit: false });
}

function dropLamp(k: MassSite, o: Door) {
  const m = k.m, f = m.f, e = o.wall.e, s = o.s + o.w / 2 + 0.45, y = o.ground + o.rise + 1.8, seat = o.seat ?? 0;
  const [cx, cz] = pt2(e, s, seat + 0.12);
  for (let i = m.ni - 3; i >= 0; i -= 3) {
    const v0 = m.idx[i], q = v0 * 10;
    if (Math.abs(f[q] - cx) > 0.4 || Math.abs(f[q + 2] - cz) > 0.4 || f[q + 1] < y - 0.05 || f[q + 1] > y + 0.4) continue;
    const sf = m.c[v0 * 4 + 3];
    if (sf !== SURF.lamp && sf !== SURF.metal) continue;
    let inside = true;
    for (let j = 0; j < 3 && inside; j++) {
      const v = m.idx[i + j] * 10, dx = f[v] - e.a[0], dz = f[v + 2] - e.a[1], out = dx * e.nx + dz * e.nz - seat;
      inside = Math.abs(dx * e.tx + dz * e.tz - s) < 0.12 && f[v + 1] > y - 0.03 && f[v + 1] < y + 0.39 && out > -0.03 && out < 0.28;
    }
    if (inside) m.idx[i + 1] = m.idx[i + 2] = v0;
  }
}

function doors(k: MassSite) {
  const src = k.model.b.entrances ?? [], m = k.m;
  if (!k.lod) for (const o of k.doors as Door[]) dropLamp(k, o);
  for (const o of k.doors as Door[]) {
    const e = o.wall.e, y = o.ground + o.rise;
    storm(k, e, o.s, o.w, y, o.h, 0.11 + (o.seat ?? 0), false);
    if (k.lod || C.kind !== 'row') continue;
    const i = src.findIndex((q) => q.at[0] === o.src.at[0] && q.at[1] === o.src.at[1]);
    const s = o.s + (i % 2 ? 1 : -1) * (o.w / 2 + 0.36);
    m.paint(DARK).ebox(e, s - 0.08, s + 0.08, y + 2.0, y + 2.05, 0, 0.16);
    m.paint(LAMP).ebox(e, s - 0.06, s + 0.06, y + 1.86, y + 2.0, 0.03, 0.14, 2);
    if (C.nums[i]) plaque(k, e, s, y + 1.68, C.nums[i]);
  }
}

function eaves(k: MassSite) {
  const out: { e: Edge; y: number; drop: number; d: number }[] = [];
  for (const { q, rake, inner } of k.detail.roof.eaves) {
    if (rake || inner || Math.abs(q[2][1] - q[3][1]) > 0.05) continue;
    let e = edgeAB([q[0][0], q[0][2]], [q[1][0], q[1][2]]);
    const dx = q[3][0] - q[0][0], dz = q[3][2] - q[0][2];
    if (dx * e.nx + dz * e.nz < 0) e = edgeAB([q[1][0], q[1][2]], [q[0][0], q[0][2]]);
    out.push({ e, y: q[0][1], drop: q[0][1] - q[3][1], d: Math.abs(dx * e.nx + dz * e.nz) });
  }
  return out;
}

function gutter(k: MassSite, e: Edge, s0: number, s1: number, y: number, d: number) {
  const m = k.m.paint(BROWN);
  if (k.lod) { quad(k, e, s0, s1, y - 0.2, y, d + 0.05); return; }
  quad(k, e, s0, s1, y - 0.14, y - 0.01, d + 0.12);
  flat(k, e, s0, s1, y - 0.14, d, d + 0.12, -1);
  m.paint(P(shade(BROWN.c, 0.7))); flat(k, e, s0, s1, y - 0.03, d, d + 0.12);
}

function roofline(k: MassSite) {
  const m = k.m;
  for (const { e, y, drop, d } of eaves(k)) {
    if (C.eave && facing(e) > 0.9) {
      const S = (p: number[]) => (p[0] - e.a[0]) * e.tx + (p[1] - e.a[1]) * e.tz;
      const s0 = Math.min(S(C.eave[0]), S(C.eave[1])), s1 = Math.max(S(C.eave[0]), S(C.eave[1]));
      const y0 = y - drop, y1 = y0 - (drop / d) * REACH, D = d + REACH, th = 0.2;
      const top: P3[] = [at(e, s0, y0, d), at(e, s1, y0, d), at(e, s1, y1, D), at(e, s0, y1, D)];
      m.paint(k.detail.style.roof).faceTo(top, 0, 1, 0);
      m.paint(k.detail.style.trim);
      flat(k, e, s0, s1, y1 - th, d - 0.02, D, -1);
      quad(k, e, s0, s1, y1 - th, y1, D);
      for (const [s, dir] of [[s0, -1], [s1, 1]]) m.faceTo([at(e, s, y0, d), at(e, s, y1, D), at(e, s, y1 - th, D), at(e, s, y1 - th, d)], e.tx * dir, 0, e.tz * dir);
      if (k.lod > 1) continue;
      if (k.fine && !k.lod) gutter(k, e, s0, s1, y1 - 0.04, D); else { gutter(k, e, 0, s0, y0, d); gutter(k, e, s0, s1, y1 - 0.04, D); gutter(k, e, s1, e.len, y0, d); }
      continue;
    }
    if (k.lod === 1 || (k.lod === 0 && !k.fine)) gutter(k, e, 0, e.len, y - drop, d);
  }
}

function spout(k: MassSite, e: Edge, s: number, top: number, reach: number) {
  const m = k.m, g = Math.min(ground(k, e, s, 0.3), k.mass.y0 + 0.3);
  m.paint(BROWN);
  if (k.lod) { quad(k, e, s - 0.06, s + 0.06, g - 0.2, top, 0.06); return; }
  bar(k, e, s - 0.045, s + 0.045, g + 0.1, top - 0.4, 0.09);
  m.beam(at(e, s, top - 0.42, 0.05), at(e, s, top - 0.1, reach), 0.08);
  m.ebox(e, s - 0.045, s + 0.045, g - 0.3, g + 0.14, 0, 0.3, 1);
}

function vents(k: MassSite) {
  const m = k.m, r = k.detail.roof;
  m.paint(PIPE);
  for (const [x, z] of C.vents) {
    const h = r.heightAt(x, z);
    if (k.lod) m.box(x, h - 0.1, z, 0.14, 0.5, 0.14); else m.cyl(x, h - 0.1, z, 0.06, 0.06, 0.55, 5);
  }
  if (k.lod) return;
  for (const [x, z] of C.boxes) m.box(x, r.heightAt(x, z) - 0.15, z, 0.4, 0.35, 0.4, C.fwd[1], -C.fwd[0]);
}

function vestibule(k: MassSite) {
  const w = k.detail.walls.find((q) => facing(q.e) > 0.9);
  if (!w) return;
  const e = w.e, c = e.len / 2, top = k.mass.y1, m = k.m;
  const d = (k.doors as Door[])[0], q = d ? pt2(d.wall.e, d.s, 0) : e.a;
  const inner = (q[0] - e.a[0]) * e.tx + (q[1] - e.a[1]) * e.tz < c ? 0.25 : e.len - 0.25;
  spout(k, e, inner, top - 0.03, 0.25);
  m.paint(BROWN); bar(k, e, 0, e.len, top - 0.32, top, 0.03);
  if (k.lod) return;
  const y = top - 0.62;
  m.paint(DARK).ebox(e, c - 0.1, c + 0.1, y, y + 0.18, 0, 0.16);
  m.paint(LAMP).ebox(e, c - 0.07, c + 0.07, y - 0.06, y, 0.03, 0.13, 2);
  const n = C.nums[k.mass.part - 1];
  if (n) plaque(k, e, c, y - 0.32, n);
}

function patio(k: MassSite) {
  if (!C.patio) return;
  const A = locate(k, C.patio[0]), B = locate(k, C.patio[1]);
  if (!A || !B) return;
  const e = A.w.e, s0 = Math.min(A.s, B.s), s1 = Math.max(A.s, B.s), mid = (s0 + s1) / 2, D = 2.7;
  const g = Math.max(ground(k, e, mid, 1.3), ground(k, e, s0 + 0.5, D), ground(k, e, s1 - 0.5, D), ground(k, e, mid, D));
  const y = Math.min(g + 0.06, k.mass.y0 + 0.3);
  k.m.paint(SLAB).relief(e, s0, s1, y - 0.8, y, D, k.lod > 0);
}

function backDoors(k: MassSite) {
  for (const p of C.backs ?? []) {
    const hit = locate(k, p);
    if (!hit) continue;
    const e = hit.w.e, y = Math.max(k.mass.y0, ground(k, e, hit.s, 0.5)) + 0.1;
    k.m.paint(SLAB).relief(e, hit.s - 0.7, hit.s + 0.7, y - 0.8, y, 0.8, k.lod > 0);
    storm(k, e, hit.s, 0.9, y, Math.min(2.0, k.mass.y1 - 0.45 - y), 0.03, true);
  }
}

export default {
  id: 'osm:way/151319703',
  keepCorrections: true,
  arrange,
  draw(k) {
    roofline(k);
    if (k.lod === 2) return;
    doors(k);
    if (k.mass.part > 0) { vestibule(k); return; }
    windows(k);
    vents(k);
    backDoors(k);
    patio(k);
    for (const p of k.fine && !k.lod ? C.spouts : [...C.spouts, ...(C.corners ?? [])]) {
      const hit = locate(k, p);
      if (!hit) continue;
      const deep = C.eave && facing(hit.w.e) > 0.9;
      spout(k, hit.w.e, hit.s, k.mass.y1 - (deep ? 0.3 : 0.12), C.ov + (deep ? REACH : 0) + 0.05);
    }
  },
} satisfies Site;
