import { Edge, M, edgesOf, mat, rect, sides, tint, type Kit, type Mat, type P2, type V3 } from '../kit.ts';
import type { Model } from '../site.ts';

const brick = mat('brick', 0x9a5a42);
const rock = mat('rough', 0xb5ad9c);
const buff = mat('plain', 0xcbb692);
const jamb = mat('plain', 0xc4b08e);
const limeT = mat('plain', 0xcfc7b4);
const tread = mat('plain', 0xb3aa98);
const cream = mat('plain', 0xd6c49a, { r: 0.6 });
const sash = mat('plain', 0x3a4f43, { r: 0.5 });
const slate = mat('slate', 0x4f5360);
const slateD = mat('plain', 0x3f4854, { r: 0.55, m: 0.2 });
const deckM = mat('concrete', 0x5d5c5e);
const red = mat('plain', 0x8e4c42, { r: 0.6 });
const teal = mat('plain', 0x8aa294, { r: 0.6 });
const glass = mat('glass', 0x3c4043, { m: 0.3, r: 0.2 });
const wood = mat('wood', 0x4a2c1c);
const brass = mat('plain', 0xa8863c, { r: 0.45, m: 0.4 });
const FL = 3.4, F1 = 4.2, F2 = 8.6, EAVE = 14, UP = 0.5, INS = 1.15, RISE = 3.1;
const CX = 45.5;

const ground = (k: Kit, x: number, z: number) => { const g = k.terrain(x, z); return Number.isFinite(g) ? Math.max(-3, Math.min(1.5, g)) : 0; };

function arched(k: Kit, m: Mat, u: number, y: number, w: number, h: number, z: number, rise = w / 2, n = k.pick(8, 4, 3)) {
  const r = w / 2, ys = y + h - rise, pts: V3[] = [[u - r, y, z], [u + r, y, z]];
  for (let i = 0; i <= n; i++) { const a = (Math.PI * i) / n; pts.push([u + Math.cos(a) * r, ys + Math.sin(a) * rise, z]); }
  k.poly(m, pts);
}
function hood(k: Kit, u: number, ys: number, r: number, t: number) {
  if (!k.hi) { arched(k, buff, u, ys - 0.25, 2 * (r + t + 0.04), r + t + 0.25, 0.04); return; }
  const n = 8, d = 0.17, pt = (i: number, o: number, z: number): V3 => { const a = (Math.PI * i) / n; return [u + Math.cos(a) * (r + 0.04 + o), ys + Math.sin(a) * (r + 0.04 + o * 1.1), z]; };
  for (let i = 0; i < n; i++) {
    k.quad(buff, pt(i, 0, d), pt(i, t, d), pt(i + 1, t, d), pt(i + 1, 0, d));
    k.quad(buff, pt(i, t, 0), pt(i + 1, t, 0), pt(i + 1, t, d), pt(i, t, d));
    k.quad(buff, pt(i, 0, d), pt(i + 1, 0, d), pt(i + 1, 0, 0), pt(i, 0, 0));
  }
  for (const s of [-1, 1]) {
    const a = u + s * (r + 0.04), b = a + s * (t + 0.04), c = a + s * (t + 0.12), fy = ys - 0.42;
    const face: V3[] = [[a + s * 0.03, fy, 0.2], [c, fy, 0.2], [b, ys + 0.02, 0.2], [a, ys + 0.02, 0.2]];
    k.polyTo(buff, face, [0, 0, 1]);
    for (const i of [0, 1, 3]) {
      const p = face[i], q = face[(i + 1) % 4], out: V3 = i === 0 ? [0, -1, 0] : [i === 1 ? s : -s, 0, 0];
      k.polyTo(buff, [p, q, [q[0], q[1], 0], [p[0], p[1], 0]], out);
    }
  }
}
function glazing(k: Kit, u: number, y: number, w: number, h: number, rise = w / 2) {
  const r = w / 2, ys = y + h - rise, g = k.glassFor({ glass, lit: 0.4 }), ym = y + (ys - y) * 0.5;
  arched(k, k.hi ? sash : g, u, y, w, h, 0.08, rise);
  if (k.lo) return;
  if (k.hi) {
    arched(k, g, u, y + 0.08, w - 0.14, h - 0.15, 0.11, rise - 0.07);
    k.panel(sash, u - 0.025, y + 0.05, u + 0.025, y + h - 0.1, 0.14);
    k.panel(sash, u - r, ys - 0.05, u + r, ys + 0.04, 0.15);
  }
  k.panel(sash, u - r + (k.hi ? 0 : 0.02), ym - 0.04, u + r - (k.hi ? 0 : 0.02), ym + 0.04, k.hi ? 0.15 : 0.13);
}
function sill(k: Kit, u: number, y: number, hw: number) {
  if (k.mid) k.box(buff, u - hw - 0.18, y - 0.18, 0, u + hw + 0.18, y, 0.2, k.hi ? 'n' : 'nbew');
}
function win(k: Kit, u: number, y: number, w = 1.1, h = 2.9, t = 0.22) {
  const r = w / 2, ys = y + h - r;
  if (k.lo) { arched(k, buff, u, ys - 0.3, 2 * (r + t), r + t + 0.35, 0.06, r + t + 0.15, 2); arched(k, k.glassFor({ glass, lit: 0.4 }), u, y, w, h, 0.12, r, 4); return; }
  if (k.hi) arched(k, jamb, u, y, w + 0.2, h + 0.1, 0.04);
  else k.panel(jamb, u - r - 0.12, y, u + r + 0.12, ys - 0.2, 0.04);
  glazing(k, u, y, w, h);
  sill(k, u, y, r);
  hood(k, u, ys, r + 0.04, t);
}
function twin(k: Kit, u: number, y: number) {
  const w = 1.9, r = w / 2, h = 3.0, ys = y + h - r;
  if (k.lo) { arched(k, buff, u, y - 0.15, w + 0.6, h + 0.45, 0.06); arched(k, k.glassFor({ glass, lit: 0.4 }), u, y, w - 0.1, h - 0.15, 0.14, 0.7); k.panel(jamb, u - 0.07, y, u + 0.07, y + h, 0.22); return; }
  arched(k, jamb, u, y, w + 0.24, h + 0.12, 0.04);
  for (const s of [-1, 1]) glazing(k, u + s * 0.48, y, 0.8, 2.78, 0.5);
  sill(k, u, y, r + 0.05);
  hood(k, u, ys, r + 0.06, 0.22);
}
function baseWin(k: Kit, u: number, w = 1.1) {
  if (k.lo) return;
  const y = Math.max(0.7, ground(k, u, 1) + 0.3), h = Math.min(1.8, FL - 0.7 - y), r = w / 2, rise = 0.16;
  if (h < 0.6) return;
  const z = 0.12;
  arched(k, limeT, u, y - 0.08, w + 0.24, h + 0.2, z + 0.03, rise + 0.1, 4);
  arched(k, k.glassFor({ glass, lit: 0.15 }), u, y, w, h, z + 0.06, rise, 4);
  if (!k.hi) return;
  k.panel(sash, u - 0.035, y, u + 0.035, y + h - 0.03, z + 0.09);
  k.panel(sash, u - r, y + h * 0.48, u + r, y + h * 0.48 + 0.07, z + 0.1);
}
function baseDoor(k: Kit, u: number, w: number, h: number, top: number) {
  const y = ground(k, u, 1), H = Math.min(h, top - y);
  if (H < 1.4) return;
  arched(k, limeT, u, y - 0.4, w + 0.36, H + 0.56, 0.04, 0.3, k.lo ? 3 : 6);
  arched(k, tint(wood, 0.8), u, y - 0.4, w, H + 0.4, 0.08, 0.2, k.lo ? 3 : 6);
  if (!k.hi) return;
  k.panel({ ...glass, glow: 0.8 }, u - w * 0.3, y + H * 0.58, u + w * 0.3, y + H - 0.35, 0.11);
  k.panel(brass, u + w / 2 - 0.2, y + 1, u + w / 2 - 0.12, y + 1.1, 0.11);
}
function leaves(k: Kit, u: number, y: number, w: number, h: number, m: Mat, z = 0.04) {
  k.panel(m, u - w / 2, y, u + w / 2, y + h, z);
  if (!k.hi) return;
  k.relief(m, u - 0.05, y, u + 0.05, y + h, 0.08, z);
  for (const s of [-1, 1]) {
    const c = u + (s * w) / 4;
    if (m === wood) arched(k, tint(m, 0.82), c, y + h * 0.45, w / 2 - 0.28, h * 0.55 - 0.15, z + 0.04, 0.2, 5);
    else k.panel({ ...glass, glow: 1.1 }, c - w / 4 + 0.14, y + h * 0.45, c + w / 4 - 0.14, y + h - 0.15, z + 0.04);
    k.panel(tint(m, 0.8), c - w / 4 + 0.14, y + 0.2, c + w / 4 - 0.14, y + h * 0.38, z + 0.04);
  }
}

function dormer(k: Kit, u: number, y: number, round = false, w = 1.55) {
  const hw = w / 2, h = round ? 1.6 : 1.8, rise = hw * (round ? 1 : 0.75), zf = -0.15, zb = zf - 2.2, n = w > 2 ? 2 : 1;
  const inner: P2[] = k.archPts(u, y, w, h + rise, rise);
  if (k.lo) {
    k.poly(cream, (round ? inner : [[u - hw, y], [u + hw, y], [u + hw, y + h], [u, y + h + rise], [u - hw, y + h]] as P2[]).map(([a, b]): V3 => [a, b, zf]));
    k.panel(glass, u - hw * 0.55, y + 0.4, u + hw * 0.55, y + 1.8, zf + 0.08);
    return;
  }
  const shape: P2[] = round ? inner : [[u - hw, y - 0.2], [u + hw, y - 0.2], [u + hw, y + h], [u, y + h + rise], [u - hw, y + h]];
  k.extrude(cream, shape, zb, zf);
  if (round) k.at(0, 0, zf, 0, () => k.archRing(cream, u, y + h, hw - 0.05, 0.2, 0.22, rise));
  if (round) k.at(u, y + h, zf, 0, () => {
    for (let i = 2; i < inner.length - 1; i++) {
      const p = (q: P2, z: number): V3 => [(q[0] - u) * 1.08, (q[1] - y - h) * 1.12, z];
      k.polyTo(slate, [p(inner[i], 0), p(inner[i + 1], 0), p(inner[i + 1], zb - zf), p(inner[i], zb - zf)], [inner[i][0] - u, inner[i][1] - y - h + 0.1, 0]);
    }
  });
  else {
    for (const s of [-1, 1]) {
      const e = u + s * (hw + 0.2), ye = y + h - 0.05, yc = y + h + rise + 0.12;
      k.quad2(slate, [e, ye, zf + 0.25], [e, ye, zb], [u, yc, zb], [u, yc, zf + 0.25]);
      if (k.hi) k.beam(cream, [e, ye - 0.05, zf + 0.22], [u, yc - 0.05, zf + 0.22], 0.12, 0.16);
    }
    for (const s of [-1, 1]) k.polyTo(slate, [[u + s * (hw + 0.03), y, zf - 0.1], [u + s * (hw + 0.03), y, zb], [u + s * (hw + 0.03), y + h, zb], [u + s * (hw + 0.03), y + h, zf - 0.1]], [s, 0, 0]);
  }
  for (let i = 0; i < n; i++) {
    const c = u + (i - (n - 1) / 2) * 1.12, ww = n > 1 ? 0.92 : 0.85;
    arched(k, k.glassFor({ glass, lit: 0.35 }), c, y + (n > 1 ? 0.25 : 0.35), ww, n > 1 ? 1.85 : 1.65, zf + 0.04);
    if (k.hi) { k.panel(sash, c - 0.03, y + 0.3, c + 0.03, y + 1.97, zf + 0.08); k.panel(sash, c - ww / 2, y + 1.1, c + ww / 2, y + 1.17, zf + 0.09); }
  }
}

function diamond(k: Kit, u: number, y: number, t = 0.5, ins = INS, rise = RISE) {
  if (k.lo) return;
  const l = Math.hypot(ins, rise), cu = rise / l, cz = ins / l;
  for (const [m, s, o] of (k.hi ? [[teal, 0.5, 0.04], [red, 0.3, 0.08]] : [[tint(red, 1.08), 0.38, 0.06]]) as [Mat, number, number][]) {
    const c: V3 = [u, y + rise * t + cz * o, -ins * t + cu * o];
    const q = s;
    k.poly(m, [[c[0], c[1] - cu * q, c[2] + cz * q], [c[0] + q, c[1], c[2]], [c[0], c[1] + cu * q, c[2] - cz * q], [c[0] - q, c[1], c[2]]]);
  }
}

function scallops(k: Kit, L: number, y: number, ins: number, rise: number, skip: number) {
  if (k.lo) return;
  const yt = y + rise, zt = -ins;
  k.box(tint(limeT, 0.8), ins - 0.06, yt - 0.32, zt - 0.05, L - ins + 0.06, yt + 0.06, zt + 0.12, k.hi ? 'n' : 'nb');
  if (k.hi) for (let u = ins + 0.05; u < L - ins - 0.1; u += 0.32) k.panel(slateD, u, yt - 0.26, u + 0.16, yt - 0.04, zt + 0.15);
  const l = Math.hypot(ins, rise), cu = rise / l, cz = ins / l;
  const at = (u: number, t: number, o = 0.05): V3 => [u, y + rise * t + cz * o, -ins * t + cu * o];
  const n = Math.round((L - 2 * ins - 0.4) / 1.1), span = (L - 2 * ins) / n;
  for (let i = 0; i < n; i++) {
    const a = ins + i * span, b = a + span, m = (a + b) / 2;
    if (Math.abs(m - L / 2) < skip) continue;
    if (!k.hi) { k.quad(tint(red, 1.08), at(a, 0.72, 0.07), at(b, 0.72, 0.07), at(b, 0.8, 0.07), at(a, 0.8, 0.07)); continue; }
    for (const [mm, drop, o] of [[teal, 0, 0.04], [red, 0.05, 0.08]] as [Mat, number, number][]) {
      const hiT = 0.86 - drop, loT = 0.72 - drop, th = 0.05;
      k.quad(mm, at(a, hiT - th, o), at(m, loT - th, o), at(m, loT, o), at(a, hiT, o));
      k.quad(mm, at(m, loT - th, o), at(b, hiT - th, o), at(b, hiT, o), at(m, loT, o));
    }
  }
}

function run(k: Kit, e: Edge, top: number, e0: number, e1: number, gaps: P2[]) {
  const L = e.len;
  k.wall(brick, e, gaps.length ? -3 : FL - 0.1, top - 0.6);
  k.on(e, () => {
    const segs: P2[] = [];
    let at = 0;
    for (const [g0, g1] of [...gaps].sort((p, q) => p[0] - q[0])) { segs.push([at, g0]); at = g1; }
    segs.push([at, L]);
    for (const [a, b] of segs) {
      if (b - a < 0.05) continue;
      const A = a === 0 ? -0.12 * e0 : a, B = b === L ? L + 0.12 * e1 : b;
      k.box(rock, A, -3, 0, B, FL - 0.25, 0.12, k.lo ? 'bnt' : 'bn');
      if (k.lo) k.panel(buff, A, FL - 0.25, B, FL + 0.05, 0.18);
      else k.box(buff, A - (a === 0 ? 0.06 * e0 : 0), FL - 0.25, 0, B + (b === L ? 0.06 * e1 : 0), FL + 0.05, 0.18, k.hi ? 'n' : 'nb');
    }
    k.relief(cream, -0.05 * e0, top - 1.4, L + 0.05 * e1, top - 0.7, 0.05);
    if (k.mid) k.box(cream, -0.45 * e0, top - 0.75, 0, L + 0.45 * e1, top - 0.5, 0.45, 'nt');
    k.box(cream, -0.85 * e0, top - (k.lo ? 0.75 : 0.5), 0, L + 0.85 * e1, top, 0.85, 'n');
    if (L < 4 || k.lo) return;
    for (const [a, b] of [[-0.1 * e0, 0.85], [L - 0.85, L + 0.1 * e1]]) k.relief(tint(brick, 0.93), a, FL + 0.05, b, top - 1.4, 0.1);
    if (k.hi) {
      k.relief(brick, 0.85, top - 1.65, L - 0.85, top - 1.4, 0.1);
      const dark = tint(brick, 0.8);
      for (let u = 1.0; u < L - 1.1; u += 0.5) {
        k.panel(dark, u, top - 1.85, u + 0.25, top - 1.65, 0.03);
        k.panel(dark, u + 0.25, top - 2.05, u + 0.5, top - 1.87, 0.03);
      }
      for (let u = 0.1; u < L - 0.2; u += 0.5) k.box(cream, u, top - 0.92, 0.05, u + 0.2, top - 0.75, 0.22, 'ntb');
    }
    const n = Math.max(1, Math.round(L / 3.5));
    for (let i = 0; i <= n; i++) for (const s of k.hi ? [-0.2, 0.2] : [0]) {
      const u = Math.min(L - 0.45, Math.max(0.45, (L * i) / n)) + s;
      k.box(cream, u - 0.09, top - 0.85, 0.45, u + 0.09, top - 0.5, 0.78, 'nt');
      if (k.hi) k.box(cream, u - 0.09, top - 1.5, 0.05, u + 0.09, top - 0.75, 0.3, 'nt');
    }
    if (k.hi) for (let i = 1; i < n; i++) {
      const u = (L * i) / n, d = tint(brick, 0.93);
      k.box(d, u - 0.3, top - 2.1, 0, u + 0.3, top - 1.65, 0.13, 'nt');
      k.box(d, u - 0.18, top - 2.3, 0, u + 0.18, top - 2.1, 0.12, 'nt');
    }
  });
}

function mansard(k: Kit, x0: number, z0: number, x1: number, z1: number, y: number, ins = INS, rise = RISE) {
  k.hip(slate, x0, z0, x1, z1, y, rise, 0, ins);
  if (k.mid) k.band(slateD, [[x0 + ins, z0 + ins], [x1 - ins, z0 + ins], [x1 - ins, z1 - ins], [x0 + ins, z1 - ins]], y + rise - 0.1, y + rise + 0.1, 0.1);
}
function stack(k: Kit, x: number, z: number, top: number, w: number) {
  k.cbox(brick, x, EAVE - 0.5, z, w * 0.8, top - EAVE + 0.5, w, 'bt');
  if (k.mid) k.cbox(tint(brick, 0.9), x, top - 0.7, z, w * 0.8 + 0.24, 0.3, w + 0.24, k.hi ? '' : 'b');
  k.cbox(tint(brick, 0.95), x, top - 0.4, z, w * 0.8 + 0.14, 0.4, w + 0.14, 'b');
  if (k.hi) k.cbox(tint(brick, 0.88), x, top - 1.2, z, w * 0.8 + 0.12, 0.18, w + 0.12);
}

function southEntry(k: Kit, c: number) {
  const y = FL;
  k.archPanel({ ...glass, glow: 1.3 }, c, y, 1.8, 3.3, 0.06);
  if (k.hi) for (const a of [0.25, 0.5, 0.75]) k.beam(wood, [c, y + 2.4, 0.09], [c + Math.cos(a * Math.PI) * 0.88, y + 2.4 + Math.sin(a * Math.PI) * 0.88, 0.09], 0.05);
  if (k.mid) k.panel(tint(limeT, 0.9), c - 1.35, y, c + 1.35, y + 3.75, 0.03);
  leaves(k, c, y, 1.8, 2.4, wood, 0.09);
  k.archRing(cream, c, y + 2.4, 0.9, 0.3, 0.2);
  for (const s of [-1, 1]) {
    const a = c + s * 0.9;
    k.relief(cream, Math.min(a, a + s * 0.3), y, Math.max(a, a + s * 0.3), y + 2.4, 0.2);
    const p = c + s * 1.5;
    k.relief(cream, p - 0.2, y, p + 0.2, y + 2.9, 0.26);
    if (k.mid) k.at(p, 0, 0, -Math.PI / 2, () => k.extrude(cream, [[0, y + 3.8], [0, y + 2.6], [0.3, y + 2.9], [0.5, y + 3.4], [1.05, y + 3.65], [1.05, y + 3.8]], -0.13, 0.13, [], true));
  }
  k.box(cream, c - 1.8, y + 3.75, 0, c + 1.8, y + 4.1, 1.1, 'n');
  k.box(cream, c - 2.0, y + 4.1, 0, c + 2.0, y + 4.3, 1.3, 'n');
  const cap = k.lo ? [[1.9, 1.25, 4.3], [1.15, 0.55, 5.3]] : [[1.9, 1.25, 4.3], [1.5, 0.9, 4.5], [1.25, 0.65, 4.85], [1.15, 0.55, 5.3]];
  for (let i = 0; i < cap.length - 1; i++) {
    const [a, da, ya] = cap[i], [b, db, yb] = cap[i + 1];
    k.polyTo(slateD, [[c - a, y + ya, da], [c + a, y + ya, da], [c + b, y + yb, db], [c - b, y + yb, db]], [0, 0.5, 1]);
    for (const s of [-1, 1]) k.polyTo(slateD, [[c + s * a, y + ya, 0], [c + s * a, y + ya, da], [c + s * b, y + yb, db], [c + s * b, y + yb, 0]], [s, 0.5, 0]);
  }
  k.cap(slateD, [[c - 1.15, 0], [c + 1.15, 0], [c + 1.15, 0.55], [c - 1.15, 0.55]], y + 5.3);
  if (k.hi) k.cbox(M.lamp, c, y + 3.55, 0.7, 0.25, 0.2, 0.25, 't');
  k.light([c, y + 3.2, 2], 0xffc98a, 1.3, 14);

  const hw = 1.5, d0 = 1.7, tr = 0.33, riser = 0.18;
  let g = 0;
  for (let i = 0; i < 2; i++) { const zf = d0 + ((y - g) / riser) * tr; g = Math.min(ground(k, c - hw, zf), ground(k, c + hw, zf)); }
  const drop = Math.max(0.3, y - g), n = Math.max(2, Math.round(drop / riser)), end = d0 + n * tr, lo = Math.min(g, 0) - 1;
  k.box(tread, c - hw, lo, 0, c + hw, y, d0, 'bn');
  k.solid(c - hw, lo, 0, c + hw, y, d0);
  if (k.lo) k.quad(tread, [c - hw, y - drop, end], [c + hw, y - drop, end], [c + hw, y, d0], [c - hw, y, d0]);
  else for (let i = 0; i < n; i++) k.box(tread, c - hw, lo, d0 + i * tr, c + hw, y - (drop * i) / n, d0 + (i + 1) * tr, 'bnew');
  k.ramp(c - hw, c + hw, d0, end, y, y - drop);
  k.rail(M.iron, [c, y, d0 + 0.1], [c, y - drop + 0.1, end - 0.1], 0.9);
  if (k.mid) k.at(c - hw - 0.44, 0, 0.95, -Math.PI / 2, () => baseDoor(k, 0, 1.0, 2.1, y - 0.05));
  for (const s of [-1, 1]) {
    const x = c + s * (hw + 0.22);
    k.solid(x - 0.22, lo, 0, x + 0.22, y + 0.9, d0);
    k.solidQuad([x - s * 0.22, y + 0.9, d0], [x - s * 0.22, lo, d0], [x - s * 0.22, lo, end], [x - s * 0.22, y - drop + 0.9, end]);
    k.solidQuad([x + s * 0.22, y + 0.9, d0], [x + s * 0.22, y - drop + 0.9, end], [x + s * 0.22, lo, end], [x + s * 0.22, lo, d0]);
    k.at(x, 0, 0, -Math.PI / 2, () => k.extrude(rock, [[0, lo], [end, lo], [end, y - drop + 0.25], [d0, y + 0.25], [0, y + 0.25]], -0.22, 0.22, [], true));
    if (k.lo) continue;
    const A: V3 = [x, y + 1.0, d0], B: V3 = [x, y - drop + 1.0, end];
    k.beam(limeT, [x, y + 1.0, 0], A, 0.4, 0.15); k.beam(limeT, A, B, 0.4, 0.15);
    k.cbox(limeT, x, y - 0.2, d0, 0.5, 1.45, 0.5); k.cbox(limeT, x, lo, end, 0.5, B[1] + 0.25 - lo, 0.5);
    if (k.hi) {
      for (let z = 0.35; z < end - 0.3; z += 0.34) {
        const yy = y + 0.2 - (z > d0 ? (drop * (z - d0)) / (end - d0) : 0);
        if (Math.abs(z - d0) < 0.3) continue;
        k.lathe(limeT, x, yy, z, [[0.11, 0], [0.1, 0.35], [0.06, 0.85]], 5);
      }
    } else k.beam(tint(limeT, 0.8), [x, y + 0.6, d0], [x, y - drop + 0.6, end], 0.15, 0.7);
  }
}

function northEntry(k: Kit, c: number) {
  const g = ground(k, c, 1.5), y = Math.max(g, -1.5) + 0.1, o = 0.4, T = 8.6, S = 3.15, W = 3.3, GH = 4.0, ys = W + GH - 1.45;
  const dh = 2.35, sunk = y + dh < S;
  const sign = { text: 'LAW', fg: 0x6f695e, font: 'serif' } as const;
  if (k.lo) {
    k.panel(limeT, c - 2.6, -2, c + 2.6, T, 0.2);
    k.panel(wood, c - 0.9, y, c + 0.9, y + dh, 0.26);
    k.archPanel(glass, c, Math.max(W, y + dh + 0.3), 2.9, GH, 0.26);
    return;
  }
  k.relief(limeT, c - 2.6, -3, c - 0.9, S, o); k.relief(limeT, c + 0.9, -3, c + 2.6, S, o);
  if (sunk) k.relief(limeT, c - 0.9, y + dh, c + 0.9, S, o); else k.box(limeT, c - 1.2, y + dh, 0, c + 1.2, y + dh + 0.3, o + 0.25, 'n');
  k.box(limeT, c - 0.9, -3, 0, c + 0.9, y, o + 0.3, 'bn');
  leaves(k, c, y, 1.8, dh, M.darkFrame, sunk ? 0.05 : o + 0.05);
  k.extrude(limeT, [[c - 2.6, S], [c + 2.6, S], [c + 2.6, T], [c - 2.6, T]], 0, o, [k.archPts(c, W, 2.9, GH)]);
  k.archPanel({ ...glass, c: 0x4a4f52, glow: 1.0 }, c, W, 2.9, GH, 0.08);
  for (const d of [-0.95, -0.32, 0.32, 0.95]) k.box(limeT, c + d - 0.08, W, 0, c + d + 0.08, ys + Math.sqrt(1.45 ** 2 - (Math.abs(d) - 0.08) ** 2), 0.2, 'ntb');
  k.box(limeT, c - 1.45, ys - 0.1, 0, c + 1.45, ys + 0.1, 0.24, 'new');
  k.at(0, 0, o, 0, () => {
    k.archRing(tint(limeT, 0.94), c, ys, 1.5, 0.35, 0.1);
    for (const s of [-1, 1]) k.relief(tint(limeT, 0.94), Math.min(c + s * 1.5, c + s * 1.9), S, Math.max(c + s * 1.5, c + s * 1.9), ys, 0.1);
    for (const s of [-1, 1]) k.relief(tint(limeT, 0.92), Math.min(c + s * 1.2, c + s * 2.6), 7.1, Math.max(c + s * 1.2, c + s * 2.6), 7.25, 0.06);
    k.relief(buff, c - 0.22, ys + 1.5, c + 0.22, ys + 1.95, 0.18);
    k.relief(limeT, c - 0.85, 7.82, c + 0.85, 8.5, 0.16);
    k.sign(sign, c, 8.16, 1.4, 0.6, 0.2);
    k.lantern(c - 1.7, y + 2.2, 0.35); k.lantern(c + 1.7, y + 2.2, 0.35);
  });
  k.box(limeT, c - 2.75, T, 0, c + 2.75, T + 0.25, 0.6, 'n');
  k.box(tint(limeT, 0.9), c - 2.9, T + 0.25, 0, c + 2.9, T + 0.5, 0.85, 'n');
  k.light([c, y + 3, 2], 0xffc98a, 1.2, 14);
}

function lowWall(k: Kit, pts: P2[], h: number, fine = pts) {
  const run = (path: P2[], each: (i: number, side: (i: number, w: number, dy: number) => V3, at: V3[]) => void) => {
    const at = path.map(([x, z]): V3 => [x, ground(k, x, z), z]);
    const side = (i: number, w: number, dy: number): V3 => {
      const a = at[Math.max(0, i - 1)], b = at[Math.min(at.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[2] - a[2]);
      return [at[i][0] - ((b[2] - a[2]) / l) * w, at[i][1] + dy, at[i][2] + ((b[0] - a[0]) / l) * w];
    };
    for (let i = 0; i < at.length - 1; i++) each(i, side, at);
    return { at, side };
  };
  run(fine, (i, side) => {
    for (const s of [-1, 1]) k.solidQuad(side(i, s * 0.22, h + 0.14), side(i + 1, s * 0.22, h + 0.14), side(i + 1, s * 0.22, -1), side(i, s * 0.22, -1));
    k.solidQuad(side(i, -0.22, h + 0.14), side(i + 1, -0.22, h + 0.14), side(i + 1, 0.22, h + 0.14), side(i, 0.22, h + 0.14));
  });
  const { at, side } = run(pts, (i, side, at) => {
    const c = at[i];
    for (const s of [-1, 1]) {
      const o = side(i, s, 0), out: V3 = [o[0] - c[0], 0, o[2] - c[2]];
      k.polyTo(brick, [side(i, s * 0.2, -1), side(i + 1, s * 0.2, -1), side(i + 1, s * 0.2, k.lo ? h + 0.14 : h), side(i, s * 0.2, k.lo ? h + 0.14 : h)], out);
      if (k.mid) k.polyTo(limeT, [side(i, s * 0.26, h), side(i + 1, s * 0.26, h), side(i + 1, s * 0.26, h + 0.14), side(i, s * 0.26, h + 0.14)], out);
    }
    k.polyTo(limeT, [side(i, -0.26, h + 0.14), side(i + 1, -0.26, h + 0.14), side(i + 1, 0.26, h + 0.14), side(i, 0.26, h + 0.14)], [0, 1, 0]);
  });
  const m = at.length - 1;
  k.polyTo(brick, [side(m, -0.22, -1), side(m, 0.22, -1), side(m, 0.22, h + 0.14), side(m, -0.22, h + 0.14)], [at[m][0] - at[m - 1][0], 0, at[m][2] - at[m - 1][2]]);
}
function fence(k: Kit, x0: number, x1: number, z: number) {
  const h = 0.55, len = Math.abs(x1 - x0), bays = Math.ceil(len / 2.6), n = k.lo ? 1 : bays, top = h + 1.05;
  const along = (m: number) => Array.from({ length: m + 1 }, (_, i): P2 => [x0 + ((x1 - x0) * i) / m, z]);
  const pts = along(n), fine = k.lo ? along(bays) : pts;
  lowWall(k, pts, h, fine);
  for (let i = 0; i < bays; i++) {
    const [x] = fine[i], [X] = fine[i + 1], g = ground(k, x, z), G = ground(k, X, z);
    k.solidQuad([x, g + top, z], [X, G + top, z], [X, G, z], [x, g, z]);
  }
  for (let i = 0; i <= n; i++) {
    const x = pts[i][0], g = ground(k, x, z);
    if (k.mid) { k.cbox(M.iron, x, g + h, z, 0.1, top - h + 0.15, 0.1, 'b'); if (k.hi) k.cone(M.iron, x, g + top + 0.15, z, 0.09, 0.14, 4, true); }
    if (i === n) break;
    const X = pts[i + 1][0], G = ground(k, X, z);
    for (const dy of k.lo ? [top - 0.1] : [h + 0.3, top - 0.1]) k.quad2(M.iron, [x, g + dy - 0.04, z], [X, G + dy - 0.04, z], [X, G + dy + 0.04, z], [x, g + dy + 0.04, z]);
    if (k.lo) continue;
    const m = Math.round(len / n / (k.hi ? 0.24 : 0.6));
    for (let j = 1; j < m; j++) {
      const t = j / m, px = x + (X - x) * t, pg = g + (G - g) * t, w = k.hi ? 0.02 : 0.05;
      k.quad2(M.iron, [px - w, pg + h + 0.1, z + 0.01], [px + w, pg + h + 0.1, z + 0.01], [px + w, pg + top, z + 0.01], [px - w, pg + top, z + 0.01]);
    }
  }
}
function gate(k: Kit) {
  const gx = 45.0, gz = -156.6, stone = mat('plain', 0x8f8d8a);
  for (const s of [-1, 1]) {
    const x = gx + s * 2.6, g = ground(k, x, gz);
    k.cbox(brick, x, g - 1, gz, 1.05, 3.0, 1.05, 'bt');
    k.solid(x - 0.52, g - 1, gz - 0.52, x + 0.52, g + 2.3, gz + 0.52);
    k.cbox(stone, x, g + 2.0, gz, 1.25, 0.25, 1.25, k.hi ? '' : 'b');
    k.hip(stone, x - 0.6, gz - 0.6, x + 0.6, gz + 0.6, g + 2.25, 0.18, 0, 0.35);
    k.ball(stone, x, g + 2.82, gz, 0.38, 0.38, 0.38, 12);
    if (k.hi) k.cyl(stone, x, g + 2.4, gz, 0.2, 0.2, 8);
    k.panel(brass, x - 0.32, g + 1.15, x + 0.32, g + 1.78, gz + 0.56);
    if (k.mid) k.cbox(limeT, x, g + 0.7, gz, 1.2, 0.14, 1.2, 'bt');
    const ex = gx + s * 6.9, ez = gz + 3.2, eg = ground(k, ex, ez);
    const curve = (n: number) => Array.from({ length: n + 1 }, (_, i): P2 => { const a = ((i / n) * Math.PI) / 2; return [gx + s * (2.9 + 4.0 * Math.sin(a)), ez - 3.0 * Math.cos(a)]; });
    const fine = curve(8);
    lowWall(k, k.hi ? fine : curve(k.pick(8, 5, 3)), 0.7, fine);
    if (k.mid) { k.cbox(brick, ex, eg - 1, ez, 0.5, 1.72, 0.5, 'bt'); k.cbox(limeT, ex, eg + 0.68, ez, 0.62, 0.2, 0.62); }
    fence(k, x + s * 0.5, s < 0 ? 33.5 : 58, gz - 0.3);
  }
}

export default {
  key: 'harker_hall',
  name: 'Harker Hall',
  ref: [33.0, -208.5, 57.6, -168.6],
  match: /^(the )?(judge )?harker hall$/,
  alias: ['harker'],
  height: 18.5,
  ownCollision: true,
  view: [0, 1],
  doors: [{ at: [CX, -168.9], main: true }, { at: [CX, -208.5] }],
  build(k, s) {
    const xl = CX - 12.1, xr = CX + 12.1, bl = CX - 10.75, br = CX + 10.75, pl = CX - 5, pr = CX + 5;
    const zn = -205.9, zn1 = -195.3, zs0 = -180.4, zs = -170.6, znp = -208.5, zsp = -168.9;
    const ring: P2[] = [[xl, zn], [pl, zn], [pl, znp], [pr, znp], [pr, zn], [xr, zn], [xr, zn1], [br, zn1], [br, zs0], [xr, zs0], [xr, zs], [pr, zs], [pr, zsp], [pl, zsp], [pl, zs], [xl, zs], [xl, zs0], [bl, zs0], [bl, zn1], [xl, zn1]];
    const es = edgesOf(ring), N = es.length;
    const pav = (e: Edge) => Math.abs(e.mid[0] - CX) < 5.1;
    const south = es.find((e) => e.side === 'S' && e.mid[1] > zs + 1)!, north = es.find((e) => e.side === 'N' && e.mid[1] < zn - 1)!;
    const convex = (a: Edge, b: Edge) => (a.dx * b.dz - a.dz * b.dx < 0 ? 1 : 0);

    const long = es.filter((e) => e.len > 5 && !pav(e));
    for (const d of s.doors) if ([south, north].some((e) => Math.hypot(d.at[0] - e.mid[0], d.at[1] - e.mid[1]) < 4)) d.done = true;
    s.adopt(long, 15);
    const extra = new Map<Edge, number[]>();
    for (const d of s.doors) {
      if (d.done) continue;
      d.done = true;
      if (!long.includes(d.edge)) continue;
      d.u = Math.min(Math.max(d.u, 1.3), d.edge.len - 1.3);
      const list = extra.get(d.edge) ?? [];
      if (!list.some((u) => Math.abs(u - d.u) < 3)) extra.set(d.edge, [...list, d.u]);
    }
    k.solidPrism(ring, -3, EAVE);

    es.forEach((e, i) => {
      const isP = pav(e), top = EAVE + (isP ? UP : 0), L = e.len, c = L / 2, face = isP && L > 5;
      const doors = extra.get(e) ?? [], gw = e === north ? 2.6 : 1.5;
      run(k, e, top, convex(es[(i + N - 1) % N], e), convex(e, es[(i + 1) % N]), face ? [[c - gw, c + gw]] : []);
      if (L < 5) return;
      k.on(e, () => {
        if (e === south) {
          southEntry(k, c);
          for (const d of [-1, 1]) { win(k, c + d * 1.1, 9.0, 1.1, 2.9); win(k, c + d * 3.0, F1, 0.65, 2.9); baseWin(k, c + d * 3.2, 0.65); }
          dormer(k, c, top, true, 1.8);
          for (const d of [-3.0, -1.75, 1.75, 3.0]) diamond(k, c + d, top, 0.42);
          return;
        }
        if (e === north) {
          northEntry(k, c);
          for (const d of [-1.2, 0, 1.2]) win(k, c + d, 9.45, 0.85, 2.6, 0.14);
          if (k.mid) k.relief(buff, c - 1.9, 9.25, c + 1.9, 9.45, 0.24);
          dormer(k, c, top, true, 2.8);
          scallops(k, L, top, 2, 4.6, 1.6);
          for (const d of [-2.5, 2.5]) diamond(k, c + d, top, 0.3, 2, 4.6);
          return;
        }
        for (const u of doors) k.at(0, 0, 0.18, 0, () => baseDoor(k, u, 1.4, 2.2, FL - 0.35));
        if (doors.length) k.light([doors[0], 2.6, 1.5], 0xffc98a, 0.7, 10);
        const end = e.side === 'N' || e.side === 'S', nb = end ? 0 : L > 13 ? 4 : 2;
        const us = end ? [c - 1.1, c + 1.1] : nb === 4 ? [c - 5.35, c - 1.65, c + 1.65, c + 5.35] : [c - 1.7, c + 1.7];
        us.forEach((u, j) => {
          const one = nb === 4 && (j === 0 || j === 3) ? twin : win;
          one(k, u, F1); one(k, u, F2);
          if (!doors.some((q) => Math.abs(q - u) < 1.7)) baseWin(k, u);
        });
        if (end) { dormer(k, c, top); for (const d of [-1.65, 1.65]) diamond(k, c + d, top, 0.55); }
        else {
          for (const u of us) dormer(k, u, top, false, 1.4);
          for (const d of nb === 4 ? [0] : [-3.6, 3.6]) diamond(k, c + d, top);
        }
        if (k.hi && nb === 4) for (const u of [0.15, L - 0.15]) k.box(slateD, u - 0.06, 0, 0.12, u + 0.06, top - 0.75, 0.26, 'nbt');
      });
    });

    mansard(k, xl, zn, xr, zn1, EAVE);
    mansard(k, xl, zs0, xr, zs, EAVE);
    mansard(k, bl, zn1 - 2, br, zs0 + 2, EAVE - 0.06);
    k.hip(deckM, xl + INS, zn + 4, xr - INS, zs - 3, EAVE + RISE - 0.02, 1.4, 0, 9.5);
    mansard(k, pl, zs0 + 3, pr, zsp, EAVE + UP);
    const NT = EAVE + UP + 4.6;
    mansard(k, pl, znp, pr, zn1 - 3, EAVE + UP, 2, 4.6);
    const nr = sides(pl, znp, pr, zn1 - 3);
    for (const e of [nr.E, nr.W]) k.on(e, () => {
      scallops(k, e.len, EAVE + UP, 2, 4.6, 0);
      for (const u of [e.len * 0.33, e.len * 0.67]) diamond(k, u, EAVE + UP, 0.58, 2, 4.6);
    });
    const vx = 48.0, vz = -183.3;
    k.cbox(brick, vx, 17.5, vz, 2.7, 4.0, 2.7, 'bt');
    k.hip(slateD, vx - 1.35, vz - 1.35, vx + 1.35, vz + 1.35, 21.5, 0.7, 0.2, 0.8);
    if (k.mid) {
      k.cbox(buff, vx, 21.3, vz, 2.9, 0.2, 2.9, 't');
      k.cbox(tint(brick, 0.85), vx, 20.9, vz, 2.84, 0.15, 2.84, k.hi ? 't' : 'tb');
      for (const e of edgesOf(rect(vx - 1.35, vz - 1.35, vx + 1.35, vz + 1.35))) k.on(e, () => {
        for (const u of [0.8, 1.9]) {
          k.panel(M.shadow, u - 0.38, 19.8, u + 0.38, 20.7, 0.04);
          if (k.hi) for (let yy = 19.9; yy < 20.6; yy += 0.2) k.panel(slateD, u - 0.38, yy, u + 0.38, yy + 0.07, 0.07);
        }
      });
    }
    const zm = (zn1 + zs0) / 2;
    for (const sg of [-1, 1]) for (const [dx, z, t, w] of [[11.5, (zs0 + zs) / 2, 20.1, 1.3], [10.15, zm + 3.35, 19.6, 0.9], [10.15, zm - 3.35, 19.4, 0.9], [11.5, (zn + zn1) / 2, 19.3, 1.15]]) stack(k, CX + sg * dx, z, t, w);
    if (k.mid) for (const e of edgesOf([[pl + 2.1, znp + 2.1], [pr - 2.1, znp + 2.1], [pr - 2.1, zn1 - 5.1], [pl + 2.1, zn1 - 5.1]])) k.on(e, () => {
      k.beam(M.iron, [0, NT + 0.35, 0], [e.len, NT + 0.35, 0], 0.05);
      for (let u = 0; u < e.len; u += k.hi ? 0.45 : 1.2) {
        k.box(M.iron, u - 0.025, NT - 0.05, -0.025, u + 0.025, NT + 0.6, 0.025, 'bt');
        if (k.hi) k.cone(M.iron, u, NT + 0.6, 0, 0.08, 0.22, 4, true);
      }
    });
    if (s.surveyed) gate(k);
  },
} satisfies Model;
