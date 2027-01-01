import type { XZ } from '../../../core/data.ts';
import { Edge, M, edgesOf, mat, offset, rect, tint, type Door, type Kit, type Mat, type P2, type V3 } from '../kit.ts';
import type { Model } from '../site.ts';

const brick = mat('brick', 0xc6835a);
const terra = mat('plain', 0xb47a58);
const terraDark = mat('plain', 0x9c6446);
const terraLight = mat('plain', 0xc4906e);
const scallop = mat('plain', 0x8a5538);
const recess = mat('plain', 0x6a4432);
const cornice = mat('plain', 0x74503f, { r: 0.7 });
const stone = mat('concrete', 0xb6b2a6);
const trim = mat('plain', 0xb5b1a5);
const groove = mat('plain', 0x8a867b);
const roof = mat('slate', 0x4e586c);
const ridge = mat('plain', 0x454b58, { r: 0.6 });
const glass = mat('glass', 0x55636c);
const frame = mat('plain', 0xdedcd2, { r: 0.5 });
const wood = mat('wood', 0x5e3620);
const cap = mat('plain', 0x8a5a40);

const CX = 19.2, CH = 11.5, CN = -399.4, CS = -355.8;
const WI = 17.2, WO = 30.6, WN = -379.6, WS = -356.8;
const KN = -373.4, KS = -357.8;
const BASE = 4.4, BELT = 4.75, EAVE = 18.2, WEAVE = 15.9, KEAVE = 15.6, DECK = 23.2, ROOF_O = 0.9, WING_O = 0.7;
const PITCH = 3.7, WPITCH = 2.15, LIFT = 1.85, CAPS = 13.7;
const G0 = 1.25, GH = 2.05;
const W2 = 2.85, W3Y = 9.7, W3 = 3.0;

const WZ = (WN + WS) / 2;
const EZ = WZ + 1.3, EPITCH = 2.0;
type Sash = 'one' | 'transom' | 'pair' | 'tall';

const fixedDoor = (edge: Edge, u: number, main: boolean): Door => ({ edge, u, main, done: true, at: edge.at(u), home: edge });
const pushed = (e: Edge): Edge => new Edge(e.at(0, 0.06), e.at(e.len, 0.06));
const row = (c: number, n: number, pitch: number) => Array.from({ length: n }, (_, i) => c + (i - (n - 1) / 2) * pitch);

function win(k: Kit, cx: number, y: number, w: number, h: number, sash: Sash = 'transom') {
  const x0 = cx - w / 2, x1 = cx + w / 2, y1 = y + h;
  k.panel(k.glassFor({ glass, lit: 0.5 }), x0, y, x1, y1, k.lo ? 0.1 : 0.07);
  if (k.lo) return;
  const ty = sash === 'transom' ? y1 - 0.62 : sash === 'pair' || sash === 'tall' ? y + h * 0.74 : y1;
  const my = (y + ty) / 2;
  if (!k.hi) {
    if (sash === 'pair') k.panel(frame, cx - 0.08, y, cx + 0.08, ty, 0.11);
    const b = sash === 'one' ? my : ty;
    k.panel(frame, x0, b - 0.07, x1, b + 0.07, 0.11);
    return;
  }
  const f = 0.1;
  k.box(frame, x0, y, 0.07, x0 + f, y1, 0.13, 'nbtw'); k.box(frame, x1 - f, y, 0.07, x1, y1, 0.13, 'nbte');
  k.box(frame, x0 + f, y1 - f, 0.07, x1 - f, y1, 0.13, 'ntew'); k.box(frame, x0 + f, y, 0.07, x1 - f, y + f, 0.14, 'nbew');
  k.panel(tint(glass, 0.45), x0 + f, y + f, x0 + f + 0.07, y1 - f, 0.1);
  if (sash === 'pair') k.panel(frame, cx - 0.07, y + f, cx + 0.07, ty - 0.06, 0.1);
  if (sash !== 'one') k.box(frame, x0 + f, ty - 0.06, 0.07, x1 - f, ty + 0.06, 0.16, 'new');
  if (sash !== 'pair') k.panel(frame, x0 + f, my - 0.04, x1 - f, my + 0.04, 0.1);
}

function keystones(k: Kit, cx: number, y: number, w: number) {
  if (!k.hi) return;
  const t = y + 0.62, a = w / 2 + 0.05, q = (b0: number, b1: number, t0: number, t1: number, z: number) => k.poly(trim, [[cx + b0, y, z], [cx + b1, y, z], [cx + t1, t, z], [cx + t0, t, z]]);
  q(-a, -0.12, -a - 0.3, -0.24, 0.08); q(0.12, a, 0.24, a + 0.3, 0.08); q(-0.08, 0.08, -0.19, 0.19, 0.08);
}

function groundWin(k: Kit, e: Edge, c: number, w = 1.25, keys = true) {
  if (!e.clear(c, w, 1.8)) return;
  win(k, c, G0, w, GH, 'one');
  if (k.hi) {
    k.box(trim, c - w / 2 - 0.06, G0 - 0.12, 0, c + w / 2 + 0.06, G0, 0.14, 'nb');
    if (keys) keystones(k, c, G0 + GH, w);
  }
}

function arc(cx: number, cy: number, r: number, a0 = 0, a1 = Math.PI, n = 8): P2[] {
  return Array.from({ length: n + 1 }, (_, i): P2 => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
}

function ring(k: Kit, m: Mat, cx: number, cy: number, r: number, t: number, z: number, n = 10, a0 = 0, a1 = Math.PI) {
  const i0 = arc(cx, cy, r, a0, a1, n), o0 = arc(cx, cy, r + t, a0, a1, n);
  for (let i = 0; i < n; i++) k.quad(m, [...i0[i], z], [...o0[i], z], [...o0[i + 1], z], [...i0[i + 1], z]);
}

function archShape(k: Kit, m: Mat, cx: number, y: number, w: number, h: number, z: number, n: number) {
  const r = w / 2;
  k.poly(m, ([[cx - r, y], [cx + r, y], ...arc(cx, y + h - r, r, 0, Math.PI, n)] as P2[]).map(([a, b]): V3 => [a, b, z]));
}

function archWin(k: Kit, cx: number, y: number, w: number, h: number) {
  const r = w / 2, ys = y + h - r, g = k.glassFor({ glass, lit: 0.55 });
  if (k.lo) {
    archShape(k, frame, cx, y - 0.05, w + 0.24, h + 0.17, 0.05, 3);
    archShape(k, g, cx, y, w - 0.1, h - 0.05, 0.1, 3);
    return;
  }
  if (!k.hi) {
    archShape(k, recess, cx, y, w + 0.4, h + 0.2, 0.04, 5);
    archShape(k, g, cx, y, w, h, 0.08, 5);
    for (const s of [-1, 1]) k.panel(frame, cx + s * r * 0.6 - 0.06, y, cx + s * r * 0.6 + 0.06, ys, 0.12);
    k.panel(frame, cx - r, ys - 0.07, cx + r, ys + 0.07, 0.12);
    k.panel(terraDark, cx - r - 0.25, y - 0.16, cx + r + 0.25, y, 0.12);
    return;
  }
  archShape(k, recess, cx, y, w + 0.44, h + 0.22, 0.03, 10);
  k.archPanel(g, cx, y, w, h, 0.06);
  k.archRing(terra, cx, ys, r + 0.22, 0.22, 0.08);
  k.relief(terraDark, cx - r - 0.3, y - 0.16, cx + r + 0.3, y, 0.2);
  const f = 0.1;
  k.panel(frame, cx - r, y, cx - r + f, ys, 0.1); k.panel(frame, cx + r - f, y, cx + r, ys, 0.1);
  k.panel(frame, cx - r, y, cx + r, y + f, 0.1);
  ring(k, frame, cx, ys, r - f, f, 0.1);
  const inner = r * 0.56;
  for (const s of [-1, 1]) k.panel(frame, cx + s * inner - 0.05, y, cx + s * inner + 0.05, ys, 0.1);
  k.panel(frame, cx - r, ys - 0.06, cx + r, ys + 0.06, 0.13);
  const my = (y + ys) / 2 + 0.1;
  k.panel(frame, cx - inner, my - 0.04, cx + inner, my + 0.04, 0.1);
  ring(k, frame, cx, ys, inner - 0.04, 0.08, 0.1, 8);
  for (let i = 1; i < 8; i++) {
    const a = (Math.PI * i) / 8, c = Math.cos(a), s = Math.sin(a), t = 0.03;
    const p = (rr: number, o: number): V3 => [cx + c * rr - s * o, ys + s * rr + c * o, 0.13];
    k.quad(frame, p(inner, -t), p(r, -t), p(r, t), p(inner, t));
  }
}

function arcadeRow(k: Kit, bays: number[], pitch: number, w = 1.35) {
  const y = W3Y, h = W3, r = w / 2, ys = y + h - r, R = r + 0.75, half = Math.acos(Math.min(1, pitch / 2 / R));
  const first = bays[0], last = bays[bays.length - 1];
  if (k.mid) k.relief(terraDark, first - r - 0.3, y - 0.16, last + r + 0.3, y, 0.16);
  else k.panel(terraDark, first - r - 0.3, y - 0.3, last + r + 0.3, y, 0.08);
  bays.forEach((c, i) => {
    const g = k.glassFor({ glass, lit: 0.55 });
    if (k.lo) { archShape(k, g, c, y, w, h, 0.1, 2); return; }
    const a0 = i === bays.length - 1 ? 0.1 : half, a1 = i === 0 ? Math.PI - 0.1 : Math.PI - half;
    if (!k.hi) {
      ring(k, scallop, c, ys, R - 0.18, 0.2, 0.05, 4, a0, a1);
      archShape(k, g, c, y, w, h, 0.08, 4);
      k.panel(frame, c - r, ys - 0.07, c + r, ys + 0.07, 0.12);
      return;
    }
    archShape(k, recess, c, y, w + 0.26, h + 0.16, 0.03, 8);
    archShape(k, g, c, y, w, h, 0.07, 8);
    ring(k, scallop, c, ys, R - 0.16, 0.16, 0.1, 9, a0, a1);
    const lip = arc(c, ys, R - 0.16, a0, a1, 9);
    for (let j = 0; j < 9; j++) k.quad(recess, [...lip[j], 0.1], [...lip[j + 1], 0.1], [...lip[j + 1], 0], [...lip[j], 0]);
    const jamb = arc(c, ys, r + 0.16, 0, Math.PI, 8);
    for (let j = 0; j < 8; j++) k.quad(recess, [...jamb[j], 0.12], [...jamb[j + 1], 0.12], [...jamb[j + 1], 0], [...jamb[j], 0]);
    if (i === 0) k.relief(recess, c - R, ys + 0.04, c - R + 0.24, ys + 0.22, 0.14);
    if (i === bays.length - 1) k.relief(recess, c + R - 0.24, ys + 0.04, c + R, ys + 0.22, 0.14);
    const f = 0.1, my = (y + ys) / 2;
    k.panel(frame, c - r, y, c - r + f, ys, 0.1); k.panel(frame, c + r - f, y, c + r, ys, 0.1);
    k.panel(frame, c - r + f, y, c + r - f, y + f, 0.1);
    k.panel(frame, c - r + f, my - 0.04, c + r - f, my + 0.04, 0.1);
    ring(k, frame, c, ys, r - f, f, 0.1, 8);
    k.box(frame, c - r, ys - 0.07, 0.07, c + r, ys + 0.07, 0.14, 'newt');
  });
}

function pilaster(k: Kit, cx: number) {
  if (k.lo) return;
  const top = CAPS;
  if (!k.hi) {
    k.panel(tint(terra, 1.08), cx - 0.42, BELT, cx + 0.42, top - 0.9, 0.05);
    k.panel(terraDark, cx - 0.6, top - 0.9, cx + 0.6, top, 0.05);
    return;
  }
  k.relief(brick, cx - 0.42, BELT, cx + 0.42, top - 1.0, 0.22);
  k.extrude(terra, [[cx - 0.42, top - 1.0], [cx + 0.42, top - 1.0], [cx + 0.64, top - 0.2], [cx - 0.64, top - 0.2]], 0, 0.36);
  k.relief(terraLight, cx - 0.7, top - 0.2, cx + 0.7, top, 0.44);
  for (const s of [-1, 1]) k.relief(terraDark, cx + s * 0.47 - 0.13, top - 0.5, cx + s * 0.47 + 0.13, top - 0.24, 0.1, 0.36);
  k.extrude(terraLight, [[cx - 0.12, top - 0.95], [cx + 0.12, top - 0.95], [cx + 0.27, top - 0.45], [cx - 0.27, top - 0.45]], 0.36, 0.42);
}

function attic(k: Kit, L: number, bays: number[]) {
  if (!k.hi) k.panel(terra, 0, CAPS, L, CAPS + 0.75, 0.06);
  if (k.mid) k.relief(terraDark, -0.1, CAPS + 0.75, L + 0.1, CAPS + 1.0, 0.3);
  if (k.hi) {
    k.relief(terra, 0, CAPS, L, CAPS + 0.18, 0.3);
    for (let y = CAPS + 1.3; y < EAVE - 1.2; y += 0.36) k.box(terraDark, 0, y, 0, L, y + 0.08, 0.04, 'newt');
  }
  for (const c of bays) {
    const w = 1.4, y = 15.2, h = 1.3, r = w / 2;
    if (k.hi) {
      k.relief(terra, c - r - 0.3, y - 0.25, c + r + 0.3, y + h + 0.28, 0.12);
      for (const s of [-1, 1]) k.relief(terraLight, c + s * (r + 0.2) - 0.12, y - 0.3, c + s * (r + 0.2) + 0.12, y + h + 0.3, 0.05, 0.12);
      k.at(0, 0, 0.12, 0, () => {
        k.panel(k.glassFor({ glass, lit: 0.4 }), c - r, y, c + r, y + h, 0.03);
        k.panel(frame, c - r, y, c - r + 0.1, y + h, 0.06); k.panel(frame, c + r - 0.1, y, c + r, y + h, 0.06);
        k.panel(frame, c - r + 0.1, y, c + r - 0.1, y + 0.1, 0.06); k.panel(frame, c - r + 0.1, y + h - 0.14, c + r - 0.1, y + h, 0.06);
      });
    } else {
      if (k.mid) k.panel(terraDark, c - r - 0.3, y - 0.25, c + r + 0.3, y + h + 0.28, 0.04);
      k.panel(k.glassFor({ glass, lit: 0.4 }), c - r, y, c + r, y + h, 0.1);
    }
  }
}

function rusticate(k: Kit, L: number, y1 = BASE) {
  if (!k.hi) return;
  for (let y = 0.81; y < y1 - 0.2; y += 0.44) k.box(groove, 0, y, 0, L, y + 0.07, 0.035, 'newt');
}

function eaves(k: Kit, r: XZ[], y: number, over: number, faces: Edge[], grand: boolean) {
  k.band(cornice, r, y - 0.35, y, over);
  if (k.lo) k.cap(cornice, offset(r, over), y - 0.05, true);
  if (k.mid) {
    k.band(cornice, r, y - 0.8, y - 0.35, over * 0.4);
    k.band(terra, r, y - 0.95, y - 0.8, 0.14);
  }
  if (!grand && k.mid) for (const d of k.hi ? [1.6, 1.85, 2.1] : [1.85]) k.band(terraDark, r, y - d, y - d + 0.08, 0.04);
  if (!k.hi) return;
  const n = grand ? 0.7 : 0.45;
  for (const e of faces) k.on(e, () => {
    const cnt = Math.floor(e.len / n), st = e.len / cnt;
    for (let i = 0; i < cnt; i++) {
      const x = st * (i + 0.5);
      if (grand) k.box(terraDark, x - 0.14, y - 0.6, over * 0.4, x + 0.14, y - 0.35, over - 0.1, 'nt');
      k.box(grand ? terraLight : terraDark, x - 0.09, y - (grand ? 1.08 : 0.6), grand ? 0 : over * 0.4, x + 0.09, y - (grand ? 0.95 : 0.42), grand ? 0.1 : over * 0.4 + 0.12, grand ? 'nt' : 'ntew');
    }
  });
}

function hipRoof(k: Kit, x0: number, z0: number, x1: number, z1: number, y: number, h: number, inset?: number) {
  const i = inset ?? Math.min(x1 - x0, z1 - z0) / 2;
  k.hip(roof, x0, z0, x1, z1, y, h, 0, i);
  if (!k.hi) return;
  const ix = Math.min(i, (x1 - x0) / 2), iz = Math.min(i, (z1 - z0) / 2), t = y + h;
  for (const [sx, sz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const ex = sx ? x1 : x0, ez = sz ? z1 : z0;
    k.beam(ridge, [ex, y, ez], [ex + (sx ? -ix : ix), t, ez + (sz ? -iz : iz)], 0.2);
  }
}

function dormer(k: Kit, y: number, d = 5) {
  const r = 1.45, t = y + 2.25, o = r + 0.25, rise = 0.8, f = 0.3;
  k.box(roof, -r, y - 0.8, -d, r, t, 0, 'tnsb');
  k.panel(terra, -r, y - 0.8, r, t, 0);
  k.poly(terra, [[-o, t + 0.2, f], [o, t + 0.2, f], [0, t + 0.2 + rise, f]]);
  for (const s of [-1, 1]) {
    const q: V3[] = [[s * o, t + 0.2, f], [s * o, t + 0.2, -d], [0, t + 0.2 + rise, -d], [0, t + 0.2 + rise, f]];
    k.poly(roof, s > 0 ? q : q.reverse());
  }
  if (k.lo) return;
  k.box(terraDark, -o, t, -d, o, t + 0.2, f, 'n');
  k.panel(k.glassFor({ glass, lit: 0.3 }), -0.6, y + 0.7, 0.6, y + 1.8, 0.05);
  if (!k.hi) return;
  for (const s of [-1, 1]) {
    k.relief(terraLight, s * 1.2 - 0.18, y + 0.2, s * 1.2 + 0.18, t, 0.15);
    k.panel(frame, s * 0.55 - 0.05, y + 0.7, s * 0.55 + 0.05, y + 1.8, 0.08);
  }
  k.panel(frame, -0.5, y + 1.2, 0.5, y + 1.3, 0.08); k.panel(frame, -0.5, y + 0.7, 0.5, y + 0.8, 0.08);
  k.relief(terraLight, -0.8, y + 1.85, 0.8, y + 2.0, 0.12);
  k.poly(terraDark, [[-1.0, t + 0.32, f + 0.04], [1.0, t + 0.32, f + 0.04], [0, t + 0.82, f + 0.04]]);
}

function chimney(k: Kit, x: number, z: number, w: number, d: number, top: number, y0 = 17.6) {
  k.cbox(brick, x, y0, z, w, top - y0, d);
  if (k.lo) return;
  const r = rect(x - w / 2, z - d / 2, x + w / 2, z + d / 2);
  k.band(terraDark, r, top - 1.5, top - 1.35, 0.06);
  if (k.hi) k.band(terraDark, r, top - 1.2, top - 1.05, 0.08);
  k.band(terra, r, top - 0.8, top - 0.45, 0.16);
  k.cbox(terra, x, top - 0.45, z, w + 0.55, 0.3, d + 0.55, '');
  k.cbox(cap, x, top - 0.15, z, w + 0.2, 0.2, d + 0.2);
  if (k.hi) k.cbox(M.shadow, x, top + 0.05, z, w * 0.6, 0.03, d * 0.75);
}

function wingFace(k: Kit, e: Edge, n: number, mid = e.len / 2, pitch = WPITCH, pipe = 1.7) {
  const L = e.len, bays = row(mid, n, pitch);
  k.on(e, () => {
    rusticate(k, L);
    for (const c of bays) { groundWin(k, e, c); win(k, c, BELT, 1.35, W2); }
    arcadeRow(k, bays, pitch);
    if (k.hi) for (const u of [pipe, L - pipe]) k.box(M.iron, u - 0.06, 0.4, 0.16, u + 0.06, WEAVE - 0.8, 0.28, 'nbt');
  });
}

function lampPost(k: Kit, x: number, y: number, z: number) {
  k.cbox(M.iron, x, y, z, 0.26, 0.35, 0.26);
  k.cbox(M.iron, x, y + 0.35, z, 0.1, 2.1, 0.1, 'bt');
  k.cbox(M.iron, x, y + 2.4, z, 0.26, 0.08, 0.26, '');
  k.cbox(M.lamp, x, y + 2.48, z, 0.24, 0.42, 0.24, 'bt');
  k.cone(M.iron, x, y + 2.9, z, 0.24, 0.25, 4, true);
}

function portal(k: Kit) {
  const W = 2.6, r = 1.45, ys = LIFT + 3.05, top = 8.0, d = 1.0;
  for (const s of [-1, 1]) k.solid(s * r, -1.5, 0, s * W, top, d);
  k.solid(-r, ys + r, 0, r, top, d);
  const z0 = d + 0.2, end = k.steps(trim, 0, 3.8, LIFT, z0, 0.3), foot = end > z0 ? Math.min(LIFT, k.terrain(0, end)) : LIFT;
  const base = Math.min(-1, foot - 1);
  k.arcade(trim, -W, W, LIFT, top, [[0, r * 2, ys + r - LIFT]], d);
  for (const s of [-1, 1]) k.box(trim, s * r, base, 0, s * W, LIFT, d, 'bnt');
  k.archPanel({ ...glass, glow: 1.2 }, 0, LIFT, r * 2, ys + r - LIFT, 0.1);
  if (k.mid) {
    k.relief(wood, -r, ys - 0.12, r, ys + 0.1, 0.2);
    for (const s of [-1, 1]) k.relief(wood, s * (r - 0.3), LIFT, s * r, ys - 0.1, 0.16);
    k.relief(wood, -r + 0.3, LIFT, r - 0.3, ys - 0.1, 0.16);
    k.panel(wood, -0.06, ys, 0.06, ys + r, 0.14);
  }
  const z1 = Math.max(d + 1.6, end - 0.9), py = foot + 1.2;
  for (const s of [-1, 1]) {
    const a = s * 2.18 - 0.27, b = a + 0.54;
    const cheek: P2[] = [[0, base], [z1, base], [z1, py - 0.25], [d + 0.3, LIFT + 0.8], [0, LIFT + 0.8]];
    k.at(b, 0, 0, Math.PI / 2, () => k.extrude(trim, cheek.map(([z, y]): P2 => [-z, y]).reverse(), -0.54, 0, [], true));
    k.box(trim, a - 0.04, base, z1, b + 0.04, py, z1 + 0.65, 'bn');
    if (k.mid) {
      k.box(trim, a - 0.09, py, z1 - 0.04, b + 0.09, py + 0.15, z1 + 0.71, '');
      lampPost(k, s * 2.18, py + 0.15, z1 + 0.33);
    }
    k.solid(a, base, d, b, LIFT + 0.5, d + 1.0);
    k.solid(a, base, d + 1.0, b, py, z1 + 0.65);
  }
  k.box(trim, -W - 0.45, top, 0, W + 0.45, top + 0.35, d + 0.4, 'n');
  k.box(trim, -W, top + 0.35, 0, W, top + 1.45, d - 0.25, 'bn');
  k.sign({ text: 'COLLEGE OF ENGINEERING', fg: 0x403b31, font: 'serif' }, 0, top + 1.0, 4.8, 0.7, d - 0.21);
  if (k.mid) {
    k.box(groove, -W - 0.12, top - 0.22, 0, W + 0.12, top, d + 0.15, 'nt');
    k.box(trim, -W - 0.06, top + 1.45, 0, W + 0.06, top + 1.55, d - 0.18, 'n');
    k.extrude(trim, [[-0.16, ys + r - 0.08], [0.16, ys + r - 0.08], [0.3, top - 0.3], [-0.3, top - 0.3]], d, d + 0.22);
    k.light([0, 5, 4], 0xffc98a, 1.4, 16);
    if (end > z0 + 0.5) k.rail(M.steel, [0, LIFT, z0 + 0.1], [0, foot + 0.1, end - 0.2], 0.9);
  }
  if (!k.hi) return;
  const n = 11;
  for (let i = 0; i < n; i++) {
    const hw = W - 0.05, ht = top - 0.3 - ys, a0 = (Math.PI * i) / n + 0.008, a1 = (Math.PI * (i + 1)) / n - 0.008;
    const p = (a: number, out: boolean): P2 => {
      const c = Math.cos(a), s = Math.sin(a), lim = out ? Math.min(ht / s, hw / Math.abs(c)) : r;
      return [c * lim, ys + s * lim];
    };
    const corners = [Math.atan2(ht, hw), Math.atan2(ht, -hw)].filter((a) => a > a0 && a < a1).map((a) => p(a, true));
    k.extrude(trim, [p(a0, false), p(a0, true), ...corners, p(a1, true), p(a1, false)], d, d + 0.09);
  }
  for (let y = ys - 0.46; y > -0.6; y -= 0.5) for (const s of [-1, 1]) {
    const [a, b] = s < 0 ? [-W - 0.04, -r - 0.02] : [r + 0.02, W + 0.04];
    k.box(tint(trim, 1.02), a, y, 0, b, y + 0.43, d + 0.07, 'nb');
  }
  for (const s of [-1, 1]) {
    for (const [u, v] of [[0.3, 1.0], [1.2, 2.15]]) k.panel(tint(wood, 0.8), s * 0.58 - 0.35, LIFT + u, s * 0.58 + 0.35, LIFT + v, 0.19);
    k.panel({ ...glass, glow: 1.2 }, s * 0.58 - 0.35, LIFT + 2.4, s * 0.58 + 0.35, LIFT + 2.72, 0.19);
    k.relief(M.bronze, s * 0.12 - 0.03, LIFT + 1.0, s * 0.12 + 0.03, LIFT + 1.5, 0.06, 0.19);
  }
  k.panel(tint(wood, 0.6), -0.03, LIFT, 0.03, ys - 0.12, 0.2);
}

function sidePortal(k: Kit) {
  const r = 0.95, W = 1.85, d = 0.6, y = Math.max(-3.5, Math.min(1.2, k.terrain(0, 1.2)));
  const leaf = y + 2.3, head = Math.min(BASE - 0.35, y + 3.15), ent = head + 0.3;
  for (const s of [-1, 1]) { k.box(trim, s * r, -3, 0, s * W, ent, d, 'bnt'); k.solid(s * r, -3, 0, s * W, BELT, d); }
  k.box(trim, -r, head, 0, r, ent, d, 'ntew');
  k.box(trim, -W - 0.1, ent, 0, W + 0.1, BELT, d + 0.15, 'n');
  k.panel(wood, -r, y - 0.6, r, head, 0.1);
  if (k.hi) for (const s of [-1, 1]) {
    for (const [u, v] of [[0.35, 1.0], [1.2, 2.15]]) k.panel({ ...glass, glow: 0.9 }, s * 0.475 - 0.33, y + u, s * 0.475 + 0.33, y + v, 0.13);
    k.panel(M.steel, s * 0.475 - 0.35, y + 1.07, s * 0.475 + 0.35, y + 1.13, 0.14);
  } else if (k.mid) for (const s of [-1, 1]) k.panel({ ...glass, glow: 0.9 }, s * 0.475 - 0.33, y + 0.4, s * 0.475 + 0.33, y + 2.1, 0.14);
  if (k.mid) {
    k.panel({ ...glass, glow: 1.2 }, -r + 0.08, leaf + 0.08, r - 0.08, head - 0.06, 0.14);
    k.light([0, y + 3, 2], 0xffc98a, 1.1, 12);
  }
  k.box(tint(trim, 0.85), -W - 0.08, BELT + 0.85, d - 0.15, W + 0.08, BELT + 1.0, d + 0.2, 'n');
  for (const s of [-1, 1]) k.box(trim, s * (W - 0.15) - 0.2, BELT, 0, s * (W - 0.15) + 0.2, BELT + 1.06, d + 0.15, 'bn');
  if (k.hi) {
    for (let i = 0; i < 9; i++) {
      const x = -1.3 + i * 0.325;
      k.lathe(tint(trim, 0.9), x, BELT, d + 0.02, [[0.12, 0], [0.14, 0.3], [0.07, 0.65], [0.1, 0.85]], 6);
    }
    for (let yy = y + 0.2; yy < head - 0.3; yy += 0.44) for (const s of [-1, 1]) k.box(tint(trim, 1.03), s * (r + 0.3), yy, 0, s * (W + 0.03), yy + 0.37, d + 0.06, s < 0 ? 'nbe' : 'nbw');
    for (const x of [-0.3, 0.3]) k.panel(frame, x - 0.03, leaf, x + 0.03, head, 0.17);
  } else k.panel(groove, -W + 0.35, BELT, W - 0.35, BELT + 0.85, d);
}

export default {
  key: 'engineering_hall',
  name: 'Engineering Hall',
  ref: [-12.5, -400.5, 50.1, -356.1],
  match: /^engineering hall$/,
  alias: ['engineering'],
  height: 24,
  ownCollision: true,
  view: [-0.2, 1],
  doors: [
    { at: [CX, CS], main: true }, { at: [CX, CN] },
    { at: [CX + WO, EZ] }, { at: [CX - WO, EZ] }, { at: [CX + 14.3, KN] },
  ],
  doorStyle: { trim, leaf: wood },
  build(k, s) {
    const X = (dx: number) => CX + dx;
    const core = rect(X(-CH), CN, X(CH), CS);
    const cS = new Edge([X(-CH), CS], [X(CH), CS]), cN = new Edge([X(CH), CN], [X(-CH), CN]);
    const cE = new Edge([X(CH), KN], [X(CH), CN]), cW = new Edge([X(-CH), CN], [X(-CH), KN]);
    const courtE = new Edge([X(WI), KN], [X(CH), KN]), courtW = new Edge([X(-CH), KN], [X(-WI), KN]);
    const linkE = new Edge([X(CH), KS], [X(WI), KS]), linkW = new Edge([X(-WI), KS], [X(-CH), KS]);
    const wings = [-1, 1].map((sg) => {
      const x0 = Math.min(X(sg * WI), X(sg * WO)), x1 = Math.max(X(sg * WI), X(sg * WO));
      const inner = sg > 0 ? new Edge([x0, WN], [x0, KN]) : new Edge([x1, KN], [x1, WN]);
      const outer = sg > 0 ? new Edge([x1, WS], [x1, WN]) : new Edge([x0, WN], [x0, WS]);
      return { sg, x0, x1, inner, outer, S: new Edge([x0, WS], [x1, WS]), N: new Edge([x1, WN], [x0, WN]), r: rect(x0, WN, x1, WS) };
    });


    const fixed: { x: number; z: number; e: Edge }[] = [
      { x: X(WO), z: EZ, e: wings[1].outer }, { x: X(-WO), z: EZ, e: wings[0].outer },
      { x: X(14.8), z: KN, e: courtE },
    ];
    for (const f of fixed) f.e.doors.push(fixedDoor(f.e, f.e.u(f.x, f.z), false));
    const walls: Edge[] = [cS, cN, cE, cW, linkE, linkW, courtW, ...wings.flatMap((w) => [w.S, w.N, w.outer])];
    for (const d of s.doors) {
      const [x, z] = d.at;
      const claimed = [[X(0), CS], [X(0), CN], ...fixed.map((f) => [f.x, f.z])].some(([a, b]) => Math.hypot(a - x, b - z) < 5)
        || (x > X(CH - 4) && x < X(CH + 8) && z > KN - 10 && z < KN + 2);
      if (claimed) { d.done = true; continue; }
      let best = walls[0], bu = 0, bd = Infinity;
      for (const e of walls) {
        const m = Math.min(2.2, e.len / 2), u = Math.min(Math.max(e.u(x, z), m), e.len - m), p = e.at(u);
        if ((e === cS || e === cN) && Math.abs(u - e.len / 2) < 5.2) continue;
        if ((e === wings[0].outer || e === wings[1].outer) && Math.abs(u - e.u(wings[0].x0, EZ)) < 5.2) continue;
        const dist = Math.hypot(p[0] - x, p[1] - z);
        if (dist < bd) { bd = dist; best = e; bu = u; }
      }
      if (!best.clear(bu, 1, 1.5)) { d.done = true; continue; }
      d.edge = best; d.u = bu; best.doors.push(d);
    }

    const ringXZ: XZ[] = [
      [X(-CH), CN], [X(CH), CN], [X(CH), KN], [X(WI), KN], [X(WI), WN], [X(WO), WN], [X(WO), WS], [X(WI), WS], [X(WI), KS], [X(CH), KS],
      [X(CH), CS], [X(-CH), CS], [X(-CH), KS], [X(-WI), KS], [X(-WI), WS], [X(-WO), WS], [X(-WO), WN], [X(-WI), WN], [X(-WI), KN], [X(-CH), KN],
    ];
    k.prism(stone, ringXZ, -3, BASE, null);
    k.prism(brick, ringXZ, BASE, KEAVE, null);
    k.solidPrism(ringXZ, -3, WEAVE);
    k.band(trim, ringXZ, BASE, BELT, 0.14);
    if (k.hi) k.band(tint(trim, 0.9), ringXZ, -3, 0.6, 0.06);

    k.prism(brick, core, KEAVE, k.lo ? EAVE : EAVE - 0.35, null);
    k.solidPrism(core, WEAVE, EAVE);
    eaves(k, core, EAVE, ROOF_O, edgesOf(core), true);

    const baysC = row(CH, 5, PITCH);
    const grand = (e: Edge, south: boolean) => k.on(e, () => {
      rusticate(k, e.len);
      baysC.forEach((c, i) => {
        if (i !== 2) {
          if (e.clear(c, 2.3, 1.6)) {
            for (const o of [-0.68, 0.68]) groundWin(k, e, c + o, 0.95, false);
            keystones(k, c, G0 + GH, 2.2);
          }
          win(k, c, BELT, 2.15, W2, 'pair');
        } else if (!south) win(k, c, BELT, 2.15, W2, 'pair');
        archWin(k, c, 10.0, 2.05, 3.3);
        if (i < 4) pilaster(k, c + PITCH / 2);
      });
      if (k.hi) {
        k.relief(brick, 0, BELT, 2.55, CAPS, 0.22); k.relief(brick, e.len - 2.55, BELT, e.len, CAPS, 0.22);
        if (south) for (const sg of [-1, 1]) k.panel(tint(trim, 0.85), CH + sg * 5.55 - 0.38, BELT + 0.1, CH + sg * 5.55 + 0.38, BELT + 0.7, 0.25);
        k.panel(terraDark, 2.55, BELT, 2.65, CAPS, 0.04); k.panel(terraDark, e.len - 2.65, BELT, e.len - 2.55, CAPS, 0.04);
      }
      attic(k, e.len, baysC);
      k.at(CH, 0, 0, 0, () => (south ? portal(k) : sidePortal(k)));
    });
    grand(cS, true);
    grand(cN, false);

    for (const e of [cE, cW]) k.on(e, () => {
      rusticate(k, e.len);
      const bays = [0, 1, 2, 3, 4].map((i) => e.u(X(CH), CN + 3.6 + i * 3.8));
      for (const c of bays) {
        groundWin(k, e, c);
        win(k, c, BELT, 1.6, W2, 'pair');
        archWin(k, c, 10.0, 1.7, 3.2);
      }
      attic(k, e.len, bays);
    });
    for (const e of [new Edge([X(CH), CS], [X(CH), KS]), new Edge([X(-CH), KS], [X(-CH), CS])]) k.on(e, () => { rusticate(k, e.len); attic(k, e.len, []); });

    hipRoof(k, X(-CH - ROOF_O), CN - ROOF_O, X(CH + ROOF_O), CS + ROOF_O, EAVE, DECK - EAVE, 7.6);
    hipRoof(k, X(-4.8), CN - ROOF_O + 7.6, X(4.8), CN + 18, DECK, 2.0);
    hipRoof(k, X(-4.8), CS - 12, X(4.8), CS + ROOF_O - 7.6, DECK, 1.2);
    for (const sg of [-1, 1]) chimney(k, X(sg * 10.6), CS - 3.6, 1.7, 3.0, 24.3);

    for (const e of [linkE, linkW]) k.on(e, () => {
      const L = e.len, c = L / 2, bays = row(c, 3, 1.6);
      rusticate(k, L);
      for (const b of bays) { groundWin(k, e, b, 1.0); win(k, b, BELT, 1.15, W2); win(k, b, W3Y, 1.15, 2.9, 'tall'); }
      if (k.mid) k.relief(terraDark, c - 2.4, W3Y - 0.16, c + 2.4, W3Y, 0.16);
      if (k.hi) for (const d of [0.2, 0.45]) k.panel(terraDark, 0, W3Y + 3.3 + d, L, W3Y + 3.38 + d, 0.04);
      k.box(cornice, 0, KEAVE - 0.45, 0, L, KEAVE, 0.6, 'new');
      if (k.hi) k.panel(terra, 0, KEAVE - 0.7, L, KEAVE - 0.45, 0.1);
      k.at(c, 0, -0.8, 0, () => dormer(k, KEAVE, 7.5));
    });
    for (const e of [courtE, courtW]) k.on(e, () => {
      const c = e.len / 2;
      groundWin(k, e, c);
      for (const o of [-0.9, 0.9]) { win(k, c + o, BELT, 1.2, 2.6, 'one'); win(k, c + o, W3Y, 1.2, 2.8, 'one'); }
      k.relief(cornice, 0, KEAVE - 0.5, e.len, KEAVE, 0.5);
    });
    const linkRidge = -365.6;
    for (const sg of [-1, 1]) {
      const a = Math.min(X(sg * (CH - 0.3)), X(sg * (WI + 5))), b = Math.max(X(sg * (CH - 0.3)), X(sg * (WI + 5)));
      k.quad(roof, [a, KEAVE, KS + 0.6], [b, KEAVE, KS + 0.6], [b, 18.9, linkRidge], [a, 18.9, linkRidge]);
      k.quad(roof, [b, KEAVE, KN - 0.5], [a, KEAVE, KN - 0.5], [a, 18.9, linkRidge], [b, 18.9, linkRidge]);
    }

    for (const w of wings) {
      k.prism(brick, w.r, KEAVE, k.lo ? WEAVE : WEAVE - 0.3, null);
      wingFace(k, w.S, 4); wingFace(k, w.N, 4); wingFace(k, w.outer, 8, w.outer.u(w.x0, EZ), EPITCH, 1.2);
      k.on(w.inner, () => {
        const c = w.inner.len / 2;
        for (const o of [-1.05, 1.05]) { groundWin(k, w.inner, c + o); win(k, c + o, BELT, 1.3, W2); }
        arcadeRow(k, row(c, 2, 2.1), 2.1);
      });
      eaves(k, w.r, WEAVE, WING_O, [w.S, w.N, w.outer], false);
      const o = WING_O;
      hipRoof(k, w.x0 - o, WN - o, w.x1 + o, WS + o, WEAVE, 20.6 - WEAVE);
      const mid = (w.x0 + w.x1) / 2, ox = w.sg > 0 ? w.x1 : w.x0;
      k.face(mid, WS - 0.3, 0, 1, () => dormer(k, WEAVE, 6));
      k.face(mid, WN + 0.3, 0, -1, () => dormer(k, WEAVE, 6));
      for (const dz of [-4.6, 4.6]) k.face(ox - w.sg * 0.3, EZ + dz, w.sg, 0, () => dormer(k, WEAVE, 6));
      for (const dz of [-2.8, 2.8]) chimney(k, X(w.sg * 17.6), linkRidge + dz - 1, 1.2, 1.0, 20.0, 16);
    }

    for (const f of fixed) {
      const u = f.e.u(f.x, f.z);
      if (f.e !== courtE) { k.on(f.e, () => k.at(u, 0, 0, 0, () => sidePortal(k))); continue; }
      const d = fixedDoor(pushed(f.e), u, false), y = Math.max(0.4, s.ground(...f.e.at(u, 3)) + 0.5);
      k.door(d, { w: 1.3, h: 2.4, double: false, trim, leaf: wood, lamps: true, y, steps: true });
      if (k.lo) k.on(d.edge, () => k.panel(wood, d.u - 0.65, y, d.u + 0.65, y + 2.4, 0.1));
    }
    for (const d of s.doors) if (!d.done) d.edge = pushed(d.edge);
    s.restDoors(k, { w: 1.9, h: 3.0, trim, leaf: wood, lamps: true });
  },
} satisfies Model;
