import { Face, JOINT, NO, joints, lathe, scroll, type Q2 } from '../realism/brickwork-kit.ts';
import { archOf } from '../realism/brickwork-openings.ts';
import { column } from '../realism/brickwork-ornament.ts';
import { MODE, SURF, at, shade, type Edge, type MassSite, type MeshBuf, type Site, type Surf, type Wall, type Win } from './_api.ts';

const STONE: Surf = { s: SURF.stone, c: 0xc4bba9 };
const TRIM: Surf = { s: SURF.dressed, c: 0xcdc5b4 };
const SHADE: Surf = { s: SURF.dressed, c: 0xaea694 };
const GROOVE: Surf = { s: SURF.plain, c: 0x6f6a60 };
const GRANITE: Surf = { s: SURF.stone_granite, c: 0x9c9a94 };
const IRON: Surf = { s: SURF.metal, c: 0x3d3a34 };
const IRON2: Surf = { s: SURF.metal, c: 0x4f4b43 };
const BAR: Surf = { s: SURF.plain, c: 0xbdbbb5 };

const PLINTH = 1.3, BELT = 6.2, DECK = 7.2, MID = 10.2, HEAD = 21.3, TOP = 24.6;
const D = 0.6;

interface Ctx { k: MassSite; m: MeshBuf; f: Face; e: Edge; w: Wall; y: number; near: boolean; far: boolean }

function wrap(c: Ctx, prof: Q2[], corner: number, surf: Surf = TRIM) {
  const { f, e, y } = c;
  f.paint(surf);
  const P = prof.map(([o, h]): Q2 => [o, y + h]);
  for (let i = 0; i + 1 < P.length; i++) {
    const x = Math.max(P[i][0], P[i + 1][0]);
    f.run(corner < 0 ? -x : 0, corner > 0 ? e.len + x : e.len, [P[i], P[i + 1]], 0);
  }
  const s = corner < 0 ? e.len : 0, g = -corner;
  if (!c.near) {
    const o = Math.max(...P.map((q) => q[0])), a = P[0][1], b = P[P.length - 1][1], lo = P.find((q) => q[0] >= o * 0.85)![1];
    if (c.far) { f.quad([s, a, 0], [s, a, P[1][0]], [s, b, o], [s, b, 0], g, 0, 0, 0.85); return; }
    f.quad([s, a, 0], [s, a, P[1][0]], [s, lo, P[1][0]], [s, lo, 0], g, 0, 0, 0.85);
    f.quad([s, lo, 0], [s, lo, o], [s, b, o], [s, b, 0], g, 0, 0, 0.85);
    return;
  }
  for (let i = 0; i + 1 < P.length; i++) {
    const [o0, a] = P[i], [o1, b] = P[i + 1];
    if (b - a > 1e-3) f.quad([s, a, 0], [s, a, o0], [s, b, o1], [s, b, 0], g, 0, 0, 0.85);
  }
}

function rusticate(c: Ctx, holes: [number, number, number, number][], arches: { s: number; hw: number; sp: number }[], from: number, to: number, lo: number) {
  const { f, y, near, far } = c;
  if (far) return;
  const n = 8, h = (BELT - PLINTH) / n, gap = 0.09, d = 0.07;
  for (let i = 0; i < n; i++) {
    const a = y + PLINTH + i * h, b = a + h;
    if (a < lo - 1e-3) continue;
    let spans: [number, number][] = [[from, to]];
    const cut = (p: number, q: number) => { spans = spans.flatMap(([u, v]): [number, number][] => (q <= u || p >= v ? [[u, v]] : ([[u, p], [q, v]] as [number, number][]).filter(([m, o]) => o - m > 0.05))); };
    for (const [p, q, l, t] of holes) if (l < b - 0.01 && t > a + 0.01) cut(p, q);
    for (const A of arches) {
      const R = A.hw + 0.85, dy = Math.max(0, b - A.sp);
      if (a < A.sp) cut(A.s - A.hw - 0.8, A.s + A.hw + 0.8);
      else if (dy < R) { const x = Math.sqrt(R * R - dy * dy); cut(A.s - x, A.s + x); }
    }
    for (const [u, v] of spans) {
      if (near) {
        f.paint(GROOVE).front(u, v, a, a + gap, 0.045);
        f.paint(STONE);
        f.quad([u, a + gap, 0.045], [v, a + gap, 0.045], [v, a + gap + 0.05, d], [u, a + gap + 0.05, d], 0, -1, 1, 0.7, 0.85);
        f.front(u, v, a + gap + 0.05, b, d);
      } else f.paint(GROOVE).front(u, v, a, a + 0.12, 0.04);
    }
  }
}

function pier(c: Ctx, s0: number, s1: number, d: number) {
  const { f, y, near, far } = c, a = y + DECK, t = y + HEAD, cap = 1.7, w = s1 - s0;
  const L = s0 < 0.05, R = s1 > c.e.len - 0.05;
  const ex = (x: number): [number, number] => [s0 - (L ? 0 : x), s1 + (R ? 0 : x)];
  const corner = c.e.nz < -0.7 ? (L ? NO.left : 0) : (R ? NO.right : 0);
  if (far) { f.paint(STONE).slab(s0, s1, a, t, d, NO.top | NO.bottom | corner); return; }
  if (!near) {
    f.paint(SHADE).slab(...ex(0.1), a, a + 0.9, d + 0.1, NO.bottom | NO.top | corner);
    f.paint(STONE).slab(s0, s1, a + 0.9, t - cap, d, NO.top | NO.bottom | corner);
    f.paint(SHADE).slab(...ex(0.12), t - cap, t - 0.3, d + 0.08, NO.top | NO.bottom | corner);
    f.paint(TRIM).slab(...ex(0.28), t - 0.3, t, d + 0.2, NO.top | corner);
    return;
  }
  f.paint(SHADE).slab(...ex(0.1), a, a + 0.75, d + 0.1, NO.bottom);
  f.paint(TRIM).slab(...ex(0.06), a + 0.75, a + 1.05, d + 0.06, NO.bottom);
  f.paint(STONE, joints(JOINT.stone, 1.0));
  const V = (s: number, h: number) => f.v(s, h, d, 0, 0, 1, 1, h, s);
  c.m.q(V(s0, a + 1.05), V(s1, a + 1.05), V(s1, t - cap), V(s0, t - cap));
  f.paint(STONE);
  f.quad([s0, a + 1.05, 0], [s0, a + 1.05, d], [s0, t - cap, d], [s0, t - cap, 0], -1, 0, 0, 0.75, 0.95);
  f.quad([s1, a + 1.05, 0], [s1, a + 1.05, d], [s1, t - cap, d], [s1, t - cap, 0], 1, 0, 0, 0.75, 0.95);
  const b0 = t - cap, b1 = t - 0.3;
  f.paint(TRIM).slab(...ex(0.05), b0, b0 + 0.14, d + 0.05);
  const [u0, u1] = ex(0.22);
  f.paint(SHADE);
  f.quad([s0, b0 + 0.14, d], [s1, b0 + 0.14, d], [u1, b1, d + 0.12], [u0, b1, d + 0.12], 0, -0.3, 1, 0.8, 0.95);
  f.quad([s0, b0 + 0.14, 0], [s0, b0 + 0.14, d], [u0, b1, d + 0.12], [u0, b1, 0], -1, 0, 0, 0.75, 0.9);
  f.quad([s1, b0 + 0.14, 0], [s1, b0 + 0.14, d], [u1, b1, d + 0.12], [u1, b1, 0], 1, 0, 0, 0.75, 0.9);
  f.paint(TRIM).slab(...ex(0.28), b1, t, d + 0.2, NO.top);
  const n = Math.max(3, Math.round(w / 0.5));
  for (let tier = 0; tier < 2; tier++) for (let i = 0; i < n - tier; i++) {
    const s = s0 + ((i + 0.5 + tier * 0.5) * w) / n, lw = (w / n) * 0.46, l0 = b0 + 0.14 + tier * 0.42, l1 = l0 + 0.62, o = d + 0.06 + tier * 0.03;
    f.paint(TRIM, 0, tier ? 0.96 : 1);
    f.quad([s - lw * 0.7, l0, o - 0.05], [s, l0, o + 0.02], [s, l0 + 0.4, o + 0.16], [s - lw, l0 + 0.38, o + 0.06], -0.5, 0, 1, 0.75, 1);
    f.quad([s, l0, o + 0.02], [s + lw * 0.7, l0, o - 0.05], [s + lw, l0 + 0.38, o + 0.06], [s, l0 + 0.4, o + 0.16], 0.5, 0, 1, 0.75, 1);
    f.quad([s - lw, l0 + 0.38, o + 0.06], [s + lw, l0 + 0.38, o + 0.06], [s + 0.05, l1, o + 0.22], [s - 0.05, l1, o + 0.22], 0, -0.3, 1, 0.95, 0.85);
  }
  f.o0 = d + 0.08;
  for (const s of [s0 + 0.12, s1 - 0.12]) f.paint(TRIM).boss(s, b1 - 0.22, [[0.22, 0], [0.22, 0.12], [0.01, 0.17]], 7);
  f.paint(TRIM).boss((s0 + s1) / 2, b1 - 0.12, [[0.16, 0], [0.01, 0.14]], 8, 4);
  f.o0 = 0;
}

function bay(c: Ctx, s0: number, s1: number) {
  const { f, y, near, far } = c;
  f.paint(TRIM);
  if (far) return;
  if (near) {
    f.run(s0, s1, [[0, y + MID], [0.14, y + MID], [0.14, y + MID + 0.25], [0.3, y + MID + 0.38], [0.34, y + MID + 0.42], [0.34, y + MID + 0.58], [0, y + MID + 0.62]], 0);
    const n = Math.round((s1 - s0) / 0.22);
    f.paint(SHADE).front(s0, s1, y + MID + 0.12, y + MID + 0.25, 0.145);
    f.paint(TRIM);
    for (let i = 0; i < n; i++) { const s = s0 + ((i + 0.5) * (s1 - s0)) / n; f.slab(s - 0.06, s + 0.06, y + MID + 0.12, y + MID + 0.25, 0.2, NO.top | NO.left | NO.right, 0.14); }
  } else f.slab(s0, s1, y + MID + 0.1, y + MID + 0.6, 0.3, NO.left | NO.right | NO.top);
  const p = c.w.fit?.panels.find((q) => q.win && q.rows > 1 && Math.abs(q.s0 - s0) < 0.3);
  if (!p?.win) return;
  const W = p.win, mid = p.a + p.bw / 2, a = mid - W.w / 2, b = mid + W.w / 2, cols = W.cols, cw = W.w / cols;
  f.paint(IRON2);
  for (let i = 1; i < cols; i++) { const s = a + i * cw; if (near) f.slab(s - 0.11, s + 0.11, p.y0, p.y1, 0.08, NO.top | NO.bottom); else f.front(s - 0.12, s + 0.12, p.y0, p.y1, 0.05); }
  if (!near) return;
  for (let r = 0; r < p.rows; r++) {
    const lo = r ? p.base + (r - 1) * W.floorH + W.sill + W.h : p.y0, hi = p.base + r * W.floorH + W.sill;
    f.paint(IRON).slab(s0, s1, lo, hi, 0.04, NO.left | NO.right | NO.top);
    for (let i = 0; i < cols; i++) f.paint(IRON2).slab(a + i * cw + 0.25, a + (i + 1) * cw - 0.25, lo + 0.14, hi - 0.14, 0.08, NO.top, 0.04);
  }
  f.paint(IRON).slab(s0, s1, p.base + (p.rows - 1) * W.floorH + W.sill + W.h, p.y1, 0.04, NO.left | NO.right | NO.top);
}

function colonnette(c: Ctx, s: number) {
  const { f, y, m, e, near } = c;
  if (c.far) return;
  if (near) {
    f.paint(TRIM).slab(s - 0.26, s + 0.26, y + DECK, y + 7.5, 0.42, NO.bottom);
    const r = 0.18, o = 0.2, y0 = y + 7.5, y1 = y + MID, capH = r * 1.15, ab = capH * 0.16, under = capH - ab, yb = y1 - capH;
    const [x, , z] = at(e, s, 0, o), ang = Math.atan2(-e.nz, e.nx), foot = y0 + r * 0.5, ya = foot + r * 0.6;
    f.slab(s - r * 1.3, s + r * 1.3, y0, foot, o + r * 1.3, NO.bottom);
    const sh = (h: number) => 0.86 + 0.14 * Math.min(1, (h - y0) / 1.5) - (h > yb ? 0.06 : 0);
    const L = (p: Q2[]) => lathe(m, x, z, p.map(([q, h]): Q2 => [q * r, h]), 7, TRIM.c, sh, ang - Math.PI * 0.75, ang + Math.PI * 0.75);
    m.paint(TRIM);
    L([[1.28, foot], [1.24, foot + r * 0.2], [1.08, foot + r * 0.27], [1.16, foot + r * 0.45], [1, ya]]);
    L([[1, ya], [1.01, ya + (yb - ya) * 0.3], [0.85, yb]]);
    L([[0.85, yb], [1.12, yb + under * 0.55]]);
    const vr = under * 0.42, vy = yb + under * 0.5, vs = r * 1.15, dep = r * 0.85;
    f.paint(TRIM, 0, 0.95).slab(s - vs, s + vs, vy, y1 - ab, o + dep, NO.top | NO.left | NO.right, o - dep);
    f.o0 = o;
    for (const g of [-1, 1]) f.paint(TRIM, 0, 0.98).boss(s + g * vs, vy, [[vr, 0], [vr, dep], [vr * 0.6, dep + 0.035], [0.001, dep + 0.045]], 7);
    f.o0 = 0;
    f.paint(TRIM).slab(s - r * 1.5, s + r * 1.5, y1 - ab, y1, o + r * 1.05, NO.top, o - r * 1.05);
  } else f.paint(TRIM).slab(s - 0.18, s + 0.18, y + DECK, y + MID, 0.35, NO.top | NO.bottom);
}

function entablature(c: Ctx, corner: number, crests: number[], d = D + 0.12) {
  const { f, e, y, near, far } = c, H = HEAD;
  if (far) wrap(c, [[0, H], [d, H], [d, H + 2.3], [d + 0.8, H + 2.5], [d + 0.8, TOP]], corner);
  else if (!near) wrap(c, [[0, H], [d, H], [d, H + 2.2], [d + 0.8, H + 2.5], [d + 0.9, TOP], [0, TOP]], corner);
  else {
    wrap(c, [[0, H], [d - 0.06, H], [d - 0.06, H + 0.35], [d, H + 0.4], [d, H + 0.8], [d + 0.1, H + 0.9], [d + 0.1, H + 1.0], [d, H + 1.02], [d, H + 2.0], [d + 0.1, H + 2.1], [d + 0.14, H + 2.3], [d + 0.2, H + 2.45], [d + 0.78, H + 2.48], [d + 0.8, H + 2.85], [d + 0.95, TOP - 0.15], [d + 0.95, TOP], [0, TOP + 0.02]], corner);
    const n = Math.round(e.len / 0.75);
    f.paint(TRIM, 0, 0.95);
    for (let i = 0; i < n; i++) { const s = ((i + 0.5) * e.len) / n; const b = d + 0.14, h = y + H + 2.46; f.bracket(s - 0.13, s + 0.13, [[b + 0.55, h], [b + 0.55, h - 0.11], [b + 0.45, h - 0.19], [b + 0.2, h - 0.23], [b, h - 0.3]]); }
  }
  if (far) return;
  const o = d + 0.3;
  f.paint(STONE).slab(0, e.len, y + TOP, y + TOP + 0.35, o, near ? NO.bottom : NO.bottom | NO.top, o - 0.4);
  if (near) f.quad([0, y + TOP, o - 0.4], [e.len, y + TOP, o - 0.4], [e.len, y + TOP + 0.35, o - 0.4], [0, y + TOP + 0.35, o - 0.4], 0, 0, -1, 0.85);
  for (const [i, s] of crests.entries()) {
    const big = (i === 0 && corner < 0) || (i === crests.length - 1 && corner > 0) ? 1.5 : 1, w = 0.4 * big, b = y + TOP + 0.3;
    if (near) f.paint(TRIM).prism([[s - w, b], [s + w, b], [s + w * 0.7, b + 0.45 * big], [s, b + 0.85 * big], [s - w * 0.7, b + 0.45 * big]], o - 0.05, 0, o - 0.35, (k) => k === 0);
    else f.paint(TRIM).quad([s - w, b, o - 0.05], [s + w, b, o - 0.05], [s + w * 0.35, b + 0.75 * big, o - 0.05], [s - w * 0.35, b + 0.75 * big, o - 0.05], 0, 0, 1);
  }
}

function belt(c: Ctx, corner: number, d = D + 0.25) {
  if (c.far) wrap(c, [[0, BELT + 0.5], [d, BELT + 0.6], [d, DECK]], corner);
  else if (!c.near) wrap(c, [[0, BELT], [0.14, BELT], [0.2, BELT + 0.55], [d, BELT + 0.72], [d, DECK]], corner);
  else wrap(c, [[0, BELT], [0.14, BELT], [0.14, BELT + 0.5], [0.3, BELT + 0.6], [d, BELT + 0.72], [d, DECK - 0.05], [d - 0.05, DECK], [0, DECK]], corner);
}

function arch(c: Ctx, s: number, sill: number, W: Win) {
  const { f, near, far } = c;
  if (far) return;
  const hw = W.w / 2, cy = sill + W.h / 2, A = archOf(W, hw), sp = cy + A.sp;
  f.paint(STONE);
  for (const g of [-1, 1]) {
    const [a, b] = g < 0 ? [s - hw - 0.8, s - hw] : [s + hw, s + hw + 0.8];
    if (near) { const n = Math.round((sp - (c.y + PLINTH)) / 0.61), h = (sp - (c.y + PLINTH)) / n; for (let i = 0; i < n; i++) { const l = c.y + PLINTH + i * h; f.paint(GROOVE).front(a, b, l, l + 0.09, 0.045); f.paint(STONE).slab(a, b, l + 0.09, l + h, 0.07, NO.left | NO.right | (l > c.y + 2 ? NO.top : 0), 0.045); } }
  }
  const n = near ? 11 : 4;
  for (let i = 0; i < n; i++) {
    const g = near ? 0.008 : 0, p = A.at(i / n + g), q = A.at((i + 1) / n - g), r = i === (n >> 1) && near ? 1.05 : 0.95;
    const P = (k: typeof p, o: number): Q2 => [s + k.a[0] + k.n[0] * o, Math.min(c.y + BELT, cy + k.a[1] + k.n[1] * o)];
    if (near) {
      const p0 = A.at(i / n), q0 = A.at((i + 1) / n);
      f.paint(GROOVE).quad([...P(p0, 0), 0.075], [...P(q0, 0), 0.075], [...P(q0, r), 0.075], [...P(p0, r), 0.075], 0, 0, 1);
      f.paint(STONE).prism([P(p, 0), P(q, 0), P(q, r), P(p, r)], i === 5 ? 0.17 : 0.11, i === 5 ? 0.01 : 0, 0.075);
    } else f.quad([...P(p, 0), 0.05], [...P(q, 0), 0.05], [...P(q, r), 0.05], [...P(p, r), 0.05], 0, 0, 1);
  }
  if (near) {
    f.paint(BAR).front(s - hw, s + hw, sp - 0.06, sp + 0.06, 0.02);
    f.paint(TRIM).slab(s - hw - 0.1, s + hw + 0.1, sill - 0.18, sill, 0.16);
  }
}

function east(c: Ctx) {
  const { f, e, y, near } = c, ec = e.len / 2;
  const gp = c.w.fit?.panels.find((q) => q.win?.mode === MODE.arched);
  const arches: { s: number; hw: number; sp: number }[] = [];
  if (gp?.win) for (let i = 0; i < gp.n; i++) {
    const s = gp.a + (i + 0.5) * gp.bw, W = gp.win, sill = gp.base + W.sill;
    arches.push({ s, hw: W.w / 2, sp: sill + W.h / 2 + archOf(W, W.w / 2).sp });
    arch(c, s, sill, W);
  }
  rusticate(c, [], arches, 0, e.len, y);
  if (!near && !c.far) f.paint(GRANITE).front(0, e.len + 0.12, y - 0.5, y + PLINTH, 0.12);
  else if (!c.far) f.paint(GRANITE).run(0, e.len + 0.12, [[0.12, y - 0.5], [0.12, y + PLINTH - 0.1], [0.06, y + PLINTH], [0, y + PLINTH]], 1);
  belt(c, 1);
  const crests: number[] = [];
  for (let i = 0; i <= 5; i++) {
    const x = ec + (i - 2.5) * 5.2, a = i ? x - 0.75 : 0, b = i < 5 ? x + 0.75 : e.len;
    pier(c, a, b, D);
    crests.push((a + b) / 2);
    if (i < 5) { bay(c, x + 0.75, x + 4.45); colonnette(c, x + 2.6); }
  }
  if (near) for (let i = 0; i < 5; i++) { const x = ec + (i - 2) * 5.2; f.paint(TRIM).slab(x - 1.85, x + 1.85, y + DECK, y + 7.4, 0.2, NO.bottom); }
  entablature(c, 1, crests);
}

function north(c: Ctx) {
  const { f, e, m, y, near, far } = c, mid = e.len / 2, g = 3.15, r = 0.78;
  const shop = Math.max(0, ...c.w.taken.map((t) => t[1]));
  const lp = c.w.fit?.panels.find((q) => q.win && q.y1 < y + 6);
  const holes: [number, number, number, number][] = [];
  if (lp?.win) { const s = lp.a + lp.bw / 2, l = lp.base + lp.win.sill; holes.push([s - lp.win.w / 2, s + lp.win.w / 2, l, l + lp.win.h]); }
  for (const s of [mid - 4.8, mid + 4.8]) holes.push([s - 0.8, s + 0.8, y + 4.95, y + 5.9]);
  rusticate(c, holes, [], shop ? shop + 0.1 : 0, e.len, y);
  if (shop) rusticate(c, holes, [], 0, shop + 0.1, y + PLINTH + 5 * ((BELT - PLINTH) / 8));
  if (!near && !far) f.paint(GRANITE).front(shop ? shop + 0.1 : 0, e.len, y - 0.5, y + PLINTH, 0.12);
  else if (!far) f.paint(GRANITE).run(shop ? shop + 0.1 : 0, e.len, [[0.12, y - 0.5], [0.12, y + PLINTH - 0.1], [0.06, y + PLINTH], [0, y + PLINTH]]);

  if (!far) {
    for (const s of [mid - 4.8, mid + 4.8]) {
      if (near) f.paint(TRIM).block(s - 0.8, s + 0.8, y + 4.95, y + 5.9, 0.14, 0.03); else f.paint(TRIM).front(s - 0.8, s + 0.8, y + 4.95, y + 5.9, 0.14);
      if (near) {
        f.paint(SHADE).front(s - 0.65, s + 0.65, y + 5.07, y + 5.78, 0.145);
        f.o0 = 0.14;
        f.paint(TRIM).boss(s, y + 5.42, [[0.28, 0], [0.26, 0.08], [0.01, 0.14]], 10, 5);
        for (const d of [-1, 1]) f.prism([[s + d * 0.2, y + 5.35], [s + d * 0.6, y + 5.5], [s + d * 0.55, y + 5.75], [s + d * 0.2, y + 5.6]], 0.07);
        f.o0 = 0;
      }
    }
  }
  belt(c, -1, 1.2);

  pier(c, 0, 2.2, 1.0); pier(c, e.len - 2.2, e.len, 1.0);
  bay(c, 2.2, mid - 3.9); bay(c, mid - 2.4, mid + 2.4); bay(c, mid + 3.9, e.len - 2.2);
  for (const s of [mid - g, mid + g]) {
    const [x, , z] = at(e, s, 0, 0.42);
    const ang = Math.atan2(-e.nz, e.nx), turn = (surf: Surf, p: Q2[], n: number) => { m.paint(surf); lathe(m, x, z, p, n, surf.c, undefined, ang - Math.PI * 0.6, ang + Math.PI * 0.6); };
    if (far) { turn(STONE, [[r, y + DECK], [r * 0.9, y + HEAD]], 2); continue; }
    f.paint(SHADE).slab(s - 0.95, s + 0.95, y + DECK, y + DECK + 1.0, 1.35, near ? NO.bottom : NO.bottom | NO.top);
    if (near) column(m, e, s, 0.42, y + DECK + 1.0, y + HEAD, r, TRIM, 'corinthian', false);
    else {
      turn(TRIM, [[r, y + DECK + 1], [r * 0.88, y + HEAD - 1.7]], 5);
      turn(SHADE, [[r * 0.88, y + HEAD - 1.7], [r * 1.3, y + HEAD - 0.3]], 5);
      f.paint(TRIM).slab(s - 1.05, s + 1.05, y + HEAD - 0.3, y + HEAD, 1.45, NO.top);
    }
  }
  const b0 = mid - g - 1.0, b1 = mid + g + 1.0, bd = 1.75;
  f.paint(TRIM);
  if (far) f.slab(b0, b1, y + BELT + 0.6, y + DECK + 1.0, bd, NO.top | NO.bottom, 1.2);
  else {
    if (near) f.run(b0, b1, [[0, y + BELT + 0.45], [bd - 0.15, y + BELT + 0.45], [bd, y + BELT + 0.65], [bd, y + DECK], [0, y + DECK]]);
    else f.slab(b0, b1, y + BELT + 0.5, y + DECK, bd, NO.top);
    const r0 = mid - g + 0.95, r1 = mid + g - 0.95;
    if (near) {
      f.slab(r0, r1, y + DECK, y + DECK + 0.15, bd - 0.1, NO.bottom, bd - 0.4);
      f.slab(r0, r1, y + DECK + 0.9, y + DECK + 1.08, bd - 0.05, 0, bd - 0.45);
      f.quad([r0, y + DECK + 0.9, bd - 0.45], [r1, y + DECK + 0.9, bd - 0.45], [r1, y + DECK + 1.08, bd - 0.45], [r0, y + DECK + 1.08, bd - 0.45], 0, 0, -1, 0.85);
      const cnt = 6, w = (r1 - r0) / cnt;
      for (let i = 0; i < cnt; i++) {
        const s = r0 + (i + 0.5) * w, cy = y + DECK + 0.52;
        f.slab(s - w / 2 - 0.04, s - w / 2 + 0.04, y + DECK + 0.15, y + DECK + 0.9, bd - 0.15, NO.top | NO.bottom, bd - 0.35);
        for (const d of [-1, 1]) m.paint(TRIM).beam(at(e, s - w / 2 + 0.05, cy - d * 0.36, bd - 0.25), at(e, s + w / 2 - 0.05, cy + d * 0.36, bd - 0.25), 0.1);
        f.paint(TRIM).prism([[s - 0.1, cy], [s, cy - 0.12], [s + 0.1, cy], [s, cy + 0.12]], bd - 0.15, 0, bd - 0.35);
      }
    } else {
      f.front(r0, r1, y + DECK, y + DECK + 0.15, bd - 0.1); f.front(r0, r1, y + DECK + 0.9, y + DECK + 1.08, bd - 0.05);
      f.paint(SHADE).front(r0, r1, y + DECK + 0.15, y + DECK + 0.9, bd - 0.2);
    }
    f.paint(TRIM);
    for (const d of [-g, -1.2, 1.2, g]) {
      const s = mid + d, top = y + BELT + 0.45;
      f.bracket(s - 0.3, s + 0.3, near ? scroll(top, bd - 0.2, 0.9) : [[bd - 0.2, top], [bd - 0.2, top - 0.3], [0.2, top - 0.9]]);
    }
    colonnette(c, mid - 0.75); colonnette(c, mid + 0.75);
    f.paint(TRIM).prism([[mid - 1.5, y + MID + 0.55], [mid + 1.5, y + MID + 0.55], [mid, y + MID + 1.35]], 0.5, 0.02, 0, near ? undefined : (i) => i > 0);
    if (near) f.paint(SHADE).prism([[mid - 0.95, y + MID + 0.7], [mid + 0.95, y + MID + 0.7], [mid, y + MID + 1.15]], 0.52, 0, 0.5);
  }
  entablature(c, -1, [0.6, mid - g, mid + g, e.len - 1.1], 1.15);
  m.paint(TRIM, 0, 0);
}

function quoin(c: Ctx) {
  const { m, e, y } = c;
  if (!c.near) {
    c.f.paint(STONE).slab(-D, 0, y + DECK, y + HEAD, 1.0, NO.right | NO.top | NO.bottom);
    if (!c.far) c.f.paint(TRIM).slab(-D - 0.2, 0, y + HEAD - 0.3, y + HEAD, 1.2, NO.right | NO.top);
    return;
  }
  m.paint(STONE).ebox(e, -D, 0, y + DECK, y + HEAD, 0, 1.0, 3);
  m.paint(TRIM).ebox(e, -D - 0.25, 0, y + BELT + 0.72, y + DECK - 0.05, D + 0.2, 1.2);
  m.paint({ ...TRIM, c: shade(TRIM.c, 0.97) }).ebox(e, -D - 0.2, 0, y + HEAD - 0.3, y + HEAD, -0.2, 1.2, 2);
}

export default {
  id: 'osm:way/275859973',
  keepCorrections: true,
  style(st, { mass }) { if (mass.part === 0) st.bands = false; },
  draw(k) {
    if (k.mass.part !== 0) return;
    const N = k.detail.walls.find((w) => !w.ring && w.e.nz < -0.7), E = k.detail.walls.find((w) => !w.ring && w.e.nx > 0.7);
    if (!N || !E) return;
    const mk = (w: Wall): Ctx => { const f = new Face(k.m, w.e); f.lite = k.lod > 0; return { k, m: k.m, f, e: w.e, w, y: k.model.base, near: k.lod === 0 && k.fine, far: k.lod === 2 }; };
    north(mk(N)); east(mk(E)); quoin(mk(N));
    k.m.style = 0;
  },
} satisfies Site;
