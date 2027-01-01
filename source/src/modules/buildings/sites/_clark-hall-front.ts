import { arc, box, disc, front, lathe, lump, mid, poly, rail, rel, ribbon, slab, tone, urn, GRANITE, IRON, LAMP, WHITE, WHITE_DIM, type Fr, type Pen, type Q } from './_clark-hall-kit.ts';
import { BELT, EAVE, MID, PBAY, PENT, PH, PIL, POVER, PRISE, PTOP, PW, PWIN, XE, XP } from './_clark-hall-plan.ts';
import { SURF, type Surf } from './_api.ts';

export interface Look { brick: Surf; stone: Surf; roof: Surf }
const DEPTH = XP - XE;
const ENT = PTOP - PENT;
const GLASS: Surf = { c: 0x34424c, s: SURF.glass };

export function surround(P: Pen, F: Fr, L: Look, w: number, h0: number, h1: number, sill = true, head = true) {
  const b = P.b, hw = w / 2, c = 0.11;
  if (P.q === 0) return;
  if (P.q === 1) {
    b.paint(WHITE);
    front(b, F, -hw - c, -hw, h0, h1 + c, 0.03); front(b, F, hw, hw + c, h0, h1 + c, 0.03); front(b, F, -hw, hw, h1, h1 + c, 0.03);
    b.paint(L.stone);
    if (head) slab(b, F, [[-hw - c, h1 + c], [hw + c, h1 + c], [hw + c + 0.14, h1 + c + 0.3], [-hw - c - 0.14, h1 + c + 0.3]], 0.03, 0.03, true);
    if (sill) front(b, F, -hw - c - 0.06, hw + c + 0.06, h0 - 0.12, h0, 0.03);
    return;
  }
  b.paint(WHITE);
  rel(b, F, -hw - c, -hw + 0.01, h0, h1, 0.035); rel(b, F, hw - 0.01, hw + c, h0, h1, 0.035); rel(b, F, -hw - c, hw + c, h1 - 0.01, h1 + c, 0.035);
  b.paint(L.stone);
  if (sill) rel(b, F, -hw - c - 0.06, hw + c + 0.06, h0 - 0.12, h0 + 0.005, 0.08);
  if (!head) return;
  const y = h1 + c, t = y + 0.3;
  slab(b, F, [[-hw - c, y], [hw + c, y], [hw + c + 0.14, t], [-hw - c - 0.14, t]], 0, 0.04, true);
  slab(b, F, [[-0.1, y - 0.02], [0.1, y - 0.02], [0.13, t + 0.1], [-0.13, t + 0.1]], 0, 0.08, true);
}

function wrap(P: Pen, F: Fr, prof: Q[], back = -DEPTH) {
  const b = P.b;
  for (let i = 0; i + 1 < prof.length; i++) {
    const [o0, h0] = prof[i], [o1, h1] = prof[i + 1], dh = o0 - o1, dn = h1 - h0;
    poly(b, F, [[-PH - o0, h0, o0], [PH + o0, h0, o0], [PH + o1, h1, o1], [-PH - o1, h1, o1]], 0, dh, dn);
    for (const k of [-1, 1]) poly(b, F, [[k * (PH + o0), h0, o0], [k * (PH + o0), h0, back], [k * (PH + o1), h1, back], [k * (PH + o1), h1, o1]], k * dn, dh, 0);
  }
}

export function pavilion(P: Pen, F: Fr, L: Look) {
  const b = P.b;
  b.paint(L.brick);
  front(b, F, -PH, PH, EAVE - 0.02, PTOP, 0.004);
  for (const k of [-1, 1]) poly(b.paint(L.roof), F, [[k * (PW - 0.01), EAVE, -DEPTH + 0.5], [k * (PW - 0.01), EAVE, -DEPTH - 1.5], [k * (PW - 0.01), PTOP, -DEPTH - 1.5], [k * (PW - 0.01), PTOP, -DEPTH + 0.5]], k, 0, 0);
  b.paint(L.brick);
  const S = PRISE / PW;
  slab(b, F, [[-PW, PTOP - 0.01], [PW, PTOP - 0.01], [0, PTOP + PRISE]], 0.02, 0.02, true);

  b.paint(WHITE);
  const e = ENT;
  if (P.q === 0) wrap(P, F, [[0.1, e], [0.1, e + 0.6], [POVER, e + 0.8], [POVER, PTOP]]);
  else if (P.q === 1) wrap(P, F, [[0, e], [0.14, e], [0.14, e + 0.62], [0.5, e + 0.78], [POVER, PTOP], [0, PTOP]]);
  else wrap(P, F, [[0, e], [0.16, e], [0.16, e + 0.12], [0.19, e + 0.14], [0.19, e + 0.26], [0.23, e + 0.3], [0.16, e + 0.32], [0.16, e + 0.6], [0.22, e + 0.64], [0.24, e + 0.7], [0.5, e + 0.76], [0.5, e + 0.94], [POVER, e + 1.0], [POVER, PTOP], [0, PTOP]]);

  const rake = (lo: number, hi: number, o: number) => {
    for (const k of [-1, 1]) {
      const u = PW - lo / S;
      const pts: Q[] = [[k * u, PTOP], [k * (PW - hi / S), PTOP], [0, PTOP + PRISE - hi], [0, PTOP + PRISE - lo]];
      slab(b, F, pts, P.q ? 0 : o, o, true);
    }
  };
  if (P.q === 0) rake(0, 0.45, 0.3);
  else { rake(0, 0.16, POVER); rake(0.16, 0.32, 0.48); rake(0.32, 0.46, 0.2); }
  if (P.q >= 2) rake(0.46, 0.54, 0.1);
  cartouche(P, F, L);

  for (const k of [-1, 1]) for (const c of PIL) {
    const G = F.moved(k * c, 0), hw = 0.38, d = 0.16;
    b.paint(L.brick);
    if (P.q === 0) continue;
    mid(b, G, hw + 0.06, BELT[1], MID[0] - 0.12, d + 0.06);
    mid(b, G, hw, MID[0] - 0.12, ENT, d);
    b.paint(L.stone);
    mid(b, G, hw + 0.1, MID[0] - 0.14, MID[0] + 0.02, d + 0.12);
    mid(b, G, hw + 0.05, MID[0] + 0.02, MID[0] + 0.14, d + 0.06);
    mid(b, G, hw + 0.08, ENT - 0.12, ENT, d + 0.1);
    mid(b, G, hw + 0.04, ENT - 0.22, ENT - 0.12, d + 0.05);
    if (P.q >= 2) mid(b, G, hw + 0.02, ENT - 0.4, ENT - 0.35, d + 0.03);
  }
  b.paint(L.stone);
  if (P.q) for (const [a, c] of [[-PH - 0.06, -PIL[0]], [PIL[0], PH + 0.06]]) {
    rel(b, F, a, c, MID[0] - 0.14, MID[0], 0.07);
    rel(b, F, a, c, PWIN[0] - 0.14, PWIN[0], 0.07);
  }
  if (P.q) {
    rel(b, F, -PIL[0], PIL[0], PWIN[0] - 0.14, PWIN[0], 0.07);
    for (const k of [-1, 1]) box(b, F, k > 0 ? PH : -PH - 0.07, k > 0 ? PH + 0.07 : -PH, MID[0] - 0.14, MID[0], -DEPTH, 0.07);
  }
  if (P.q) for (const k of [-1, 1]) {
    const G = F.moved(k * PBAY, 0);
    mid(b.paint(L.stone), G, 0.82, MID[1] + 0.85, MID[1] + 1.45, 0.04);
    front(b.paint({ c: 0xa9a59c, s: SURF.dressed }), G, -0.7, 0.7, MID[1] + 0.95, MID[1] + 1.35, 0.05);
  }
  aedicule(P, F);
}

export const AED = { w: 1.35, h0: MID[0], h1: MID[1] + 0.1 };
function aedicule(P: Pen, F: Fr) {
  const b = P.b.paint(WHITE), { w, h0, h1 } = AED, hw = w / 2, o = hw + 0.42;
  if (P.q === 0) { front(b, F, -o, -hw, h0, h1 + 0.9, 0.05); front(b, F, hw, o, h0, h1 + 0.9, 0.05); front(b, F, -hw, hw, h1, h1 + 0.9, 0.05); return; }
  for (const k of [-1, 1]) {
    const R = (a: number, c: number, y0: number, y1: number, d: number) => rel(b, F, k > 0 ? a : -c, k > 0 ? c : -a, y0, y1, d);
    R(hw, o, h0, h1 + 0.42, 0.1);
    R(o, o + 0.1, h1 - 0.05, h1 + 0.42, 0.1);
    if (P.q >= 2) { R(hw + 0.12, hw + 0.2, h0, h1 + 0.2, 0.14); R(hw + 0.3, o, h0, h1 + 0.42, 0.13); }
  }
  mid(b, F, hw, h1, h1 + 0.42, 0.1);
  if (P.q >= 2) { mid(b, F, hw + 0.12, h1 + 0.12, h1 + 0.2, 0.14); mid(b, F, o + 0.1, h1 + 0.32, h1 + 0.42, 0.135); }
  mid(b, F, o + 0.05, h0 - 0.14, h0, 0.18);
  const y = h1 + 0.42;
  mid(b, F, o, y, y + 0.2, 0.12);
  mid(b, F, o + 0.12, y + 0.2, y + 0.32, 0.24);
  mid(b, F, o + 0.2, y + 0.32, y + 0.42, 0.32);
  const top = y + 0.42, span = o + 0.2, rise = 0.72, R = (span * span + rise * rise) / (2 * rise), cy = top + rise - R;
  const a0 = Math.atan2(top - cy, span), a1 = Math.acos(0.36 / R), n = P.q >= 2 ? 8 : 4;
  for (const k of [-1, 1]) {
    const A = (r: number) => arc(0, cy, r, a0, a1, n).map(([u, h]): Q => [u * k, h]);
    b.paint(WHITE);
    ribbon(b, F, A(R - 0.14), A(R), 0, 0.3);
    ribbon(b, F, A(R - 0.26), A(R - 0.14), 0, 0.2);
    const inner = A(R - 0.26);
    const fill = inner.filter(([u]) => Math.abs(u) > 0.6);
    if (fill.length > 1) slab(b.paint(WHITE_DIM), F, [[fill[0][0], top], [fill[fill.length - 1][0], top], ...fill.slice(1).reverse()], 0, 0.06);
  }
  b.paint(WHITE);
  box(b, F, -0.2, 0.2, top, top + 0.16, 0, 0.26);
  const [x, yy, z] = F.p(0, top + 0.16, 0.14);
  urn(P, x, yy, z, 0.85, WHITE);
  if (P.q >= 3) {
    b.paint(WHITE_DIM);
    for (let u = -o; u <= o + 0.01; u += 0.1) box(b, F, u - 0.025, u + 0.025, y + 0.14, y + 0.2, 0.1, 0.2);
  }
}

function cartouche(P: Pen, F: Fr, L: Look) {
  const b = P.b, y = PTOP, cy = y + 1.08, r = 0.44, n = P.q >= 2 ? 24 : 10;
  const st = L.stone, dk = tone(L.stone, 0.86);
  if (P.q === 0) { disc(b.paint(st), F, 0, cy, 0.9, 0.05, 0.05, 8); disc(b.paint(GLASS), F, 0, cy, r, 0.08, 0.08, 8); return; }
  const half: Q[] = [[0, 0.02], [0.7, 0.02], [0.72, 0.3], [0.98, 0.75], [1.08, 1.3], [1.02, 1.72], [0.78, 2.0], [0.4, 2.04], [0, 2.2]];
  const shield: Q[] = [...half, ...half.slice(1, -1).reverse().map(([u, h]): Q => [-u, h])].map(([u, h]): Q => [u, y + h]);
  slab(b.paint(dk), F, shield, 0, 0.1);
  disc(b.paint(GLASS), F, 0, cy, r, 0.12, 0.12, n);
  ribbon(b.paint(st), F, arc(0, cy, r + 0.1, 0, Math.PI * 2, n), arc(0, cy, r + 0.26, 0, Math.PI * 2, n), 0.1, 0.2, false);
  ribbon(b.paint(WHITE), F, arc(0, cy, r - 0.07, 0, Math.PI * 2, n), arc(0, cy, r + 0.1, 0, Math.PI * 2, n), 0.1, 0.24, false);
  if (P.q >= 2) {
    for (const k of [-1, 1]) for (const turn of [0, 1]) {
      const pts = arc(0, 0, 0.6, -0.62, 0.62, 6).map(([u, h]): Q => { const a = k * (u - 0.46); return turn ? [h, cy + a] : [a, cy + h]; });
      for (let i = 0; i < 6; i++) b.beam(F.p(pts[i][0], pts[i][1], 0.15), F.p(pts[i + 1][0], pts[i + 1][1], 0.15), 0.04);
    }
  }
  const N = P.q >= 3 ? 12 : 8;
  lump(b.paint(st), F, 0, y + 0.32, 0.22, 0.27, 0.12, 0.22, N);
  lump(b, F, 0, y + 1.98, 0.32, 0.17, 0.1, 0.16, N);
  for (const k of [-1, 1]) {
    disc(b.paint(st), F, k * 0.7, y + 1.74, 0.26, 0.1, 0.2, 12);
    if (P.q >= 2) {
      const sp: Q[] = [], sq: Q[] = [];
      for (let i = 0; i <= 14; i++) {
        const t = i / 14, a = t * Math.PI * 3.2, rr = 0.24 * (1 - t * 0.8);
        sp.push([k * (0.7 + rr * Math.cos(a)), y + 1.74 + rr * Math.sin(a)]);
        sq.push([k * (0.7 + (rr + 0.06) * Math.cos(a)), y + 1.74 + (rr + 0.06) * Math.sin(a)]);
      }
      ribbon(b, F, sp, sq, 0.2, 0.26);
      lump(b, F, k * 0.82, y + 0.95, 0.16, 0.45, 0.1, 0.12, N);
      lump(b, F, k * 0.45, y + 0.32, 0.18, 0.22, 0.1, 0.14, N);
    }
    b.paint(dk);
    const R = (a: number, c: number, y0: number, y1: number, d: number) => rel(b, F, k > 0 ? a : -c, k > 0 ? c : -a, y + y0, y + y1, d);
    R(1.05, 1.55, 0.3, 1.15, 0.08); R(2.6, 3.15, 0.5, 0.92, 0.08); R(2.74, 3.0, 0.06, 0.5, 0.08);
    const m = P.q >= 3 ? 14 : P.q === 2 ? 9 : 5;
    for (let i = 0; i <= m; i++) {
      const t = i / m, u = k * (1.3 + 1.57 * t), h = y + 0.74 - 0.38 * Math.sin(Math.PI * t), g = 0.1 + 0.09 * Math.sin(Math.PI * t);
      lump(b.paint(i % 3 ? st : dk), F, u, h + (i % 2 ? 0.03 : -0.03), g * 1.25, g, 0.03, 0.17, P.q >= 3 ? 8 : 6);
    }
    if (P.q >= 2) {
      b.paint(st);
      for (const s of [-1, 1]) lump(b, F, k * 2.87 + s * 0.12, y + 0.74, 0.12, 0.1, 0.08, 0.1);
      lump(b, F, k * 2.87, y + 0.3, 0.08, 0.2, 0.08, 0.08);
      lump(b, F, k * 1.3, y + 0.78, 0.17, 0.16, 0.08, 0.12);
    }
  }
}

export const PORCH = { col: 1.6, out: 1.15, r: 0.23, ceil: 3.5, deck: 2.0, front: 1.55 };

export function platform(P: Pen, F: Fr, fl: number, g: number, solid = false) {
  const b = P.b.paint(GRANITE), { deck, front: o } = PORCH, n = 4, r = (fl - g) / n, t = 0.34, hw = 1.3;
  box(b, F, -deck, deck, g - 0.8, fl, 0, o, 1);
  if (solid) { poly(b, F, [[-hw, fl, o], [hw, fl, o], [hw, g, o + n * t], [-hw, g, o + n * t]], 0, 1, 0); return; }
  for (let i = 1; i < n; i++) box(b, F, -hw - i * 0.1, hw + i * 0.1, g - 0.8, fl - i * r, o + (i - 1) * t, o + i * t, 1);
  if (P.q) rail(P, F, [[-deck + 0.08, fl, 0.2], [-deck + 0.08, fl, o - 0.08]]);
}

function leaf(P: Pen, F: Fr, fl: number, w: number, h: number, glaze: (a: number, c: number, h0: number, h1: number, o: number) => void) {
  const b = P.b.paint(WHITE);
  front(b, F, -w, w, fl, fl + h, 0.17);
  const rows: [number, number][] = [[0.22, 0.95], [1.15, 1.85], [2.05, h - 0.18]];
  for (const s of [-1, 1]) {
    const [a, c] = s > 0 ? [0.08, w - 0.16] : [-w + 0.16, -0.08];
    rows.forEach(([y0, y1], i) => {
      if (i === 1) { glaze(a, c, fl + y0, fl + y1, 0.18); b.paint(WHITE); }
      else { front(b.paint(WHITE_DIM), F, a, c, fl + y0, fl + y1, 0.18); box(b.paint(WHITE), F, a + 0.05, c - 0.05, fl + y0 + 0.05, fl + y1 - 0.05, 0.17, 0.2); }
    });
  }
  box(b.paint({ c: 0xb09050, s: SURF.metal }), F, -w + 0.05, -w + 0.12, fl + 0.9, fl + 1.25, 0.17, 0.22);
  b.paint(WHITE);
}

export function portico(P: Pen, F: Fr, fl: number, dw: number, dh: number, glaze: (a: number, c: number, h0: number, h1: number, o: number) => void) {
  const b = P.b, { col, out, r } = PORCH, ceil = fl + PORCH.ceil, hw = col + 0.26, fo = out + 0.26;
  const w = dw / 2, head = fl + dh, tr = Math.min(ceil - 0.3, head + 0.62);
  b.paint(WHITE);
  front(b, F, -w, w, head, tr, 0.03);
  if (P.q >= 2) leaf(P, F, fl, w, dh, glaze);
  for (const k of [-1, 1]) {
    const R = (a: number, c: number, y0: number, y1: number, d: number) => rel(b, F, k > 0 ? a : -c, k > 0 ? c : -a, y0, y1, d);
    R(w, w + 0.3, fl, tr + 0.2, 0.22);
    if (P.q >= 2) { R(w + 0.3, w + 0.42, tr - 0.3, tr + 0.2, 0.22); R(w + 0.18, w + 0.3, fl, tr + 0.2, 0.27); R(col - 0.24, col + 0.24, fl, ceil, 0.16); }
  }
  mid(b, F, w, tr, tr + 0.2, 0.22);
  mid(b, F, w + 0.46, tr + 0.2, tr + 0.27, 0.3);
  mid(b, F, w, head, head + 0.14, 0.2);
  glaze(-w, w, head + 0.14, tr, 0.1);
  if (P.q >= 2) {
    b.paint(IRON);
    const cy = (head + 0.14 + tr) / 2;
    ribbon(b, F, arc(0, cy, 0.13, 0, Math.PI * 2, 12), arc(0, cy, 0.16, 0, Math.PI * 2, 12), 0.11, 0.14, false);
    const e = (tr - head - 0.16) / 2;
    for (const k of [-1, 1]) for (const s of [-1, 1]) { b.beam(F.p(k * 0.15, cy, 0.13), F.p(k * (w + 0.15) / 2, cy + s * e, 0.13), 0.025); b.beam(F.p(k * (w + 0.15) / 2, cy + s * e, 0.13), F.p(k * w, cy, 0.13), 0.025); }
  }
  b.paint(WHITE);
  const H = ceil - fl, n = P.q >= 3 ? 20 : P.q === 2 ? 12 : 6;
  for (const k of [-1, 1]) {
    const [x, y, z] = F.p(k * col, fl, out);
    if (P.q < 2) { b.cyl(x, y, z, r, r * 0.86, H, n, false); continue; }
    b.box(x, y, z, r * 2.7, 0.1, r * 2.7);
    lathe(b, x, y, z, [[r * 1.3, 0.1], [r * 1.3, 0.16], [r * 1.12, 0.22], [r, 0.26], [r, H * 0.35], [r * 0.86, H - 0.34], [r * 0.95, H - 0.32], [r * 0.95, H - 0.28], [r * 0.88, H - 0.27], [r * 0.88, H - 0.2], [r * 1.2, H - 0.1]], n);
    b.box(x, y + H - 0.1, z, r * 2.6, 0.1, r * 2.6, 1, 0, 0);
  }
  const f1 = ceil + 0.14, f2 = f1 + 0.42, c1 = f2 + 0.14, c2 = c1 + 0.16;
  box(b, F, -hw, hw, ceil, f1, 0, fo);
  box(b, F, -hw + 0.03, hw - 0.03, f1, f2, 0, fo - 0.03);
  box(b, F, -hw - 0.08, hw + 0.08, f2, c1, 0, fo + 0.08);
  box(b, F, -hw - 0.32, hw + 0.32, c1, c2, 0, fo + 0.32);
  if (P.q >= 2) {
    box(b.paint(LAMP), F, -0.18, 0.18, ceil - 0.08, ceil, 0.5, 0.86, 2);
    b.paint(WHITE);
    for (let i = 0; i < 5; i++) {
      const u = -hw + 0.16 + (i * (2 * hw - 0.32)) / 4;
      for (const s of P.q >= 3 ? [-0.1, 0, 0.1] : [0]) { const t = P.q >= 3 ? 0.035 : 0.14; box(b, F, u + s - t, u + s + t, f1 + 0.03, f2 - 0.02, fo - 0.03, fo + 0.01); }
      box(b, F, u - 0.17, u + 0.17, c1 - 0.1, c1, fo, fo + 0.28, 2);
    }
    for (const k of [-1, 1]) for (const o of [0.35, 1.1]) {
      const [a, c] = k > 0 ? [hw - 0.03, hw + 0.01] : [-hw - 0.01, -hw + 0.03];
      box(b, F, a, c, f1 + 0.03, f2 - 0.02, o - 0.14, o + 0.14);
      const [p, q] = k > 0 ? [hw, hw + 0.28] : [-hw - 0.28, -hw];
      box(b, F, p, q, c1 - 0.1, c1, o - 0.17, o + 0.17, 2);
    }
  }
  b.paint(WHITE);
  const pt = c2 + 0.82;
  box(b, F, -hw + 0.1, hw - 0.1, c2, pt - 0.12, 0, fo - 0.1, 1);
  if (P.q) box(b, F, -hw + 0.06, hw - 0.06, pt - 0.12, pt - 0.04, 0, fo - 0.06);
  if (P.q >= 2) front(b.paint(WHITE_DIM), F, -col + 0.4, col - 0.4, c2 + 0.16, pt - 0.26, fo - 0.09);
  for (const k of [-1, 1]) {
    const u = k * col;
    b.paint(WHITE);
    box(b, F, u - 0.22, u + 0.22, c2, pt, out - 0.22, out + 0.22, 1);
    if (P.q) { box(b, F, u - 0.27, u + 0.27, pt, pt + 0.08, out - 0.27, out + 0.27); box(b, F, u - 0.26, u + 0.26, c2, c2 + 0.14, out - 0.26, out + 0.26, 1); }
    if (P.q) { const [x, y, z] = F.p(u, pt + 0.08, out); urn(P, x, y, z, 1.05, WHITE); }
  }
}
