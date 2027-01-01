import { SURF, isBrick, isStone, shade, type Surf } from '../mesh.ts';
import { MODE, TRIM, type Win } from '../style.ts';
import { archRise } from './fvl/true-windows/layout.ts';
import { Face, JOINT, MARK, NO, casingProfile, hash, hoodProfile, joints, sillProfile, type Q2 } from './brickwork-kit.ts';

export const COURSE = 0.0677;
export const isMasonry = (s: number) => isBrick(s) || isStone(s) || s === SURF.dressed || s === SURF.block_split;
export const archMode = (m: number) => m === MODE.arched || m === MODE.pointed || m === MODE.round;

export interface Opening {
    s: number; y: number;
  win: Win; bay: number; wall: Surf;
    side: number; above: number; below: number;
    head: string;
  kind: 'classic' | 'gothic' | 'plain' | 'shop';
    lift: number;
  dress: Surf;
    cut: number;
}

interface Station { a: Q2; n: Q2 }

export function archOf(win: Win, hw: number): { sp: number; len: number; at(t: number): Station } {
  const hh = win.h / 2;
  if (win.mode === MODE.pointed) {
    const R = hw * 1.7, sp = Math.max(hh - hw * 1.55, 0), A = Math.acos((R - hw) / R), c = R - hw;
    return {
      sp, len: 2 * R * A,
      at(t) {
        if (t < 0.5) { const a = Math.PI - (t / 0.5) * A, n: Q2 = [Math.cos(a), Math.sin(a)]; return { a: [c + n[0] * R, sp + n[1] * R], n }; }
        const a = A - ((t - 0.5) / 0.5) * A, n: Q2 = [Math.cos(a), Math.sin(a)]; return { a: [-c + n[0] * R, sp + n[1] * R], n };
      },
    };
  }
  return segmental(hw, archRise(win, hw), hh);
}

export function segmental(hw: number, rise: number, crown: number) {
  const R = (hw * hw + rise * rise) / (2 * rise), cy = crown - R, A = Math.asin(Math.min(1, hw / R));
  return {
    sp: crown - rise, len: 2 * R * A,
    at(t: number): Station { const a = Math.PI / 2 + A - 2 * A * t, n: Q2 = [Math.cos(a), Math.sin(a)]; return { a: [n[0] * R, cy + n[1] * R], n }; },
  };
}

type Arch = ReturnType<typeof segmental>;

function pathOf(A: Arch, cx: number, cy: number, r: number, n: number, pointed: boolean, leg = 0, hw = 0): Q2[] {
  const out: Q2[] = [];
  const apexX = (q: Station) => q.a[0] + q.n[0] * r;
  const half = pointed ? Math.max(2, Math.round(n / 2)) * 2 : n;
  if (leg > 0.02) out.push([cx - hw - r, cy + A.sp - leg]);
  for (let i = 0; i <= half; i++) {
    if (pointed && i === half / 2) {
      const R2 = hw * 1.7 + r, c = hw * 0.7;
      out.push([cx, cy + A.sp + Math.sqrt(Math.max(0, R2 * R2 - c * c))]);
      continue;
    }
    const q = A.at(i / half);
    out.push([cx + apexX(q), cy + q.a[1] + q.n[1] * r]);
  }
  if (leg > 0.02) out.push([cx + hw + r, cy + A.sp - leg]);
  return out;
}

export function ring(F: Face, A: Arch, cx: number, cy: number, hw: number, w: number, d: number, surf: Surf, o: { pointed?: boolean; r0?: number; long?: boolean; keyGap?: number; brick?: boolean; back?: number;   filled?: boolean } = {}) {
  const r0 = o.r0 ?? 0, back = o.back ?? 0, pointed = !!o.pointed;
  const segs = Math.max(6, Math.min(F.lite ? 8 : 14, Math.round(A.len / (F.lite ? 0.4 : 0.2))));
  const path = pathOf(A, cx, cy, r0, segs, pointed, 0, hw);
  if (o.brick || F.lite) {
    let len = 0; for (let i = 1; i < path.length; i++) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    const pitch = len / Math.max(3, Math.round(len / (o.brick ? COURSE : Math.max(0.2, w * 0.85))));
    const keep = F.du; F.du = 0;
    F.paint(surf, joints(o.brick ? JOINT.brick : JOINT.stone, pitch));
    const bv = Math.min(0.02, w * 0.1);
    const lip = d - bv * 0.5;
    if (o.filled) F.sweep(path, [[0, d], [w, d]], false);
    else if (F.lite) F.sweep(path, [[0, back], [0, d], [w, d * 0.9]], false);
    else if (o.brick) F.sweep(path, [[0, d > 0.03 ? back : back || lip], [bv, d], [w - bv, d], [w, lip], [w, 0]], d > 0.03, false, 0.9);
    else F.sweep(path, [[0, back], [0, d], [w - bv, d], [w, d - bv], [w, 0]], true, false, 0.88);
    F.du = keep;
    return;
  }
  let n = Math.min(19, Math.max(5, Math.round((A.len * (1 + w / Math.max(hw, 0.4) * 0.5)) / Math.max(0.24, Math.min(0.45, w * 1.2)))));
  if (pointed) n = Math.ceil(n / 2) * 2; else if (n % 2 === 0) n++;
  const gap = 0.006 / Math.max(A.len, 0.5);
  for (let i = 0; i < n; i++) {
    if (o.keyGap && !pointed && i === (n - 1) / 2) continue;
    const t0 = i / n, t1 = (i + 1) / n, p = A.at(t0 + (i ? gap : 0)), q = A.at(t1 - (i < n - 1 ? gap : 0));
    const reach = r0 + w * (o.long && i % 2 ? 1.35 : 1);
    const P = (k: Station, r: number, mid: boolean): Q2 => {
      if (pointed && mid) { const R2 = hw * 1.7 + r, c = hw * 0.7; return [cx + (k === p ? 0.004 : -0.004), cy + A.sp + Math.sqrt(R2 * R2 - c * c)]; }
      return [cx + k.a[0] + k.n[0] * r, cy + k.a[1] + k.n[1] * r];
    };
    const v = hash(cx, cy, i);
    F.du = v * 7; F.dv = v * 13;
    F.paint(surf, 0, 0.95 + v * 0.08);
    F.prism([P(p, r0, i === n / 2), P(q, r0, i === n / 2 - 1), P(q, reach, i === n / 2 - 1), P(p, reach, i === n / 2)], d, 0, back, (k) => (k === 1 && i < n - 1 && !o.long) || (k === 3 && i > 0 && !o.long));
  }
  F.du = F.dv = 0;
}

export function keystone(F: Face, s: number, y0: number, y1: number, d: number, surf: Surf, k = 1) {
  const h = y1 - y0, a = 0.1 * k, b = a + h * 0.22;
  F.paint(surf, 0, 1.03);
  F.prism([[s - a, y0], [s + a, y0], [s + b, y1], [s - b, y1]], d, d > 0.08 ? 0.015 : 0);
  if (!F.lite && h > 0.3) F.prism([[s - a * 0.55, y0 + h * 0.18], [s + a * 0.55, y0 + h * 0.18], [s + b * 0.6, y1 - h * 0.16], [s - b * 0.6, y1 - h * 0.16]], d + 0.02, 0, d);
}

function jack(F: Face, cx: number, y: number, hw: number, h: number, ext: number, d: number, surf: Surf, brick: boolean) {
  const splay = Math.min(ext, h * 0.45);
  const P: Q2[] = [[cx - hw, y], [cx + hw, y], [cx + hw + splay, y + h], [cx - hw - splay, y + h]];
  const pitch = brick ? COURSE * 1.05 : Math.max(0.16, (2 * hw) / (Math.round((2 * hw) / 0.22) | 1));
  F.paint(surf, joints(brick ? JOINT.brick : JOINT.stone, pitch));
  const m = F.m, a = F.v(P[0][0], y, d, 0, 0, 1, 0.94, P[3][0] - cx, 0), b = F.v(P[1][0], y, d, 0, 0, 1, 0.94, P[2][0] - cx, 0);
  m.q(a, b, F.v(P[2][0], y + h, d, 0, 0, 1, 1, P[2][0] - cx, h), F.v(P[3][0], y + h, d, 0, 0, 1, 1, P[3][0] - cx, h));
  m.style = 0;
  const Q = (i: number, o: number) => [P[i][0], P[i][1], o];
  F.quad(Q(0, 0), Q(1, 0), Q(1, d), Q(0, d), 0, -1, 0, 0.7, 0.85);
  F.quad(Q(1, 0), Q(2, 0), Q(2, d), Q(1, d), 1, -0.4, 0, 0.75, 0.95);
  F.quad(Q(3, 0), Q(0, 0), Q(0, d), Q(3, d), -1, -0.4, 0, 0.75, 0.95);
  if (!F.lite && d > 0.03) F.quad(Q(2, 0), Q(3, 0), Q(3, d), Q(2, d), 0, 1, 0, 0.8, 1);
}

export function soldiers(F: Face, s0: number, s1: number, y0: number, y1: number, d: number, wall: Surf) {
  const pitch = (s1 - s0) / Math.max(2, Math.round((s1 - s0) / COURSE));
  F.paint(wall, joints(JOINT.brick, pitch));
  const keep = F.du; F.du = -s0;
  F.slab(s0, s1, y0, y1, d, F.lite ? NO.top | NO.left | NO.right : NO.top);
  F.du = keep; F.m.style = 0;
}

function lintel(F: Face, cx: number, y0: number, hw: number, h: number, d: number, surf: Surf, cap: boolean) {
  const len = hw * 2, n = len > 2.6 ? Math.max(2, Math.round(len / 1.3)) : 1;
  F.du = hash(cx, y0) * 5; F.dv = hash(y0, cx) * 5;
  F.paint(surf, n > 1 ? joints(JOINT.stone, len / n) : 0);
  if (n > 1) { F.du = -(cx - hw); F.dv = 0; }
  if (F.lite) F.slab(cx - hw, cx + hw, y0, y0 + h, d, NO.top);
  else if (cap) F.run(cx - hw, cx + hw, [[0, y0], [d, y0], [d, y0 + h * 0.6], [d + 0.03, y0 + h * 0.72], [d + 0.07, y0 + h * 0.82], [d + 0.07, y0 + h], [0, y0 + h + 0.025]]);
  else F.run(cx - hw, cx + hw, [[0, y0], [d - 0.012, y0], [d, y0 + 0.012], [d, y0 + h - 0.012], [d - 0.012, y0 + h], [0, y0 + h + 0.015]]);
  F.du = F.dv = 0; F.m.style = 0;
}

function sill(F: Face, O: Opening, ghw: number, stone: Surf, edge: number) {
  const { win, s, y, head, wall } = O, bits = win.trimBits, room = Math.max(0, O.side);
  if (O.cut || win.mode === MODE.round || O.below < 0.08) return false;
  const brick = head.includes('r') && isBrick(wall.s), slim = head.includes('p') && !(bits & TRIM.sill);
  if (!(bits & (TRIM.sill | TRIM.surround)) && !brick && !edge && !slim) return false;
  const D = O.lift;
  if (brick) {
    const x = ghw + edge, len = 2 * x, t = Math.min(0.1, O.below - 0.01);
    F.paint(wall, joints(JOINT.brick, len / Math.max(3, Math.round(len / 0.097))), 0.97); F.du = -(s - x);
    F.run(s - x, s + x, [[0, y - t], [D + 0.045, y - t], [D + 0.045, y - 0.03], [0, y + 0.015]], 3);
  } else if (slim) {
    F.paint({ c: shade(win.frame, 0.85), s: SURF.metal });
    F.run(s - ghw, s + ghw, [[0, y - 0.03], [0.05, y - 0.03], [0.05, y - 0.008], [0, y + 0.01]]);
  } else {
    const x = Math.min(Math.max(ghw + 0.1, ghw + edge + 0.04), ghw + Math.max(room, 0.02) + (win.group > 1 ? 0.12 : 0)), t = Math.min(O.kind === 'plain' ? 0.09 : 0.12, O.below - 0.01);
    F.du = hash(s, y, 3) * 5; F.dv = hash(y, s, 5) * 5;
    F.paint(stone, 0, 1.02).run(s - x, s + x, sillProfile(y, t, D + (edge ? 0.1 : 0.085), F.lite), 3);
    if (!F.lite && edge > 0.15 && O.kind === 'classic' && O.below > 0.35 && ghw > 0.4) {
      F.paint(stone, 0, 0.97).slab(s - ghw - edge * 0.5, s + ghw + edge * 0.5, y - t - Math.min(0.18, O.below - t - 0.05), y - t, D + 0.035, NO.top);
    }
  }
  F.du = F.dv = 0; F.m.style = 0;
  return true;
}

const holdsArch = (s: number) => isMasonry(s) || s === SURF.stucco || s === SURF.concrete || s === SURF.block || s === SURF.concrete_precast;

export function wanted(win: Win, wall: Surf, head: string, old = true) {
  if (win.mode > MODE.pointed && win.mode !== MODE.round) return false;
  if (!win.mode || win.w < 0.3 || win.h < 0.3) return false;
  if (archMode(win.mode)) return holdsArch(wall.s);
  const t = win.trimBits & (TRIM.sill | TRIM.lintel | TRIM.keystone | TRIM.surround);
  if (old) return !!head || (t > 0 && (isMasonry(wall.s) || wall.s === SURF.stucco));
  return isMasonry(wall.s) && (!!head || t > 0);
}

export function dressOpening(F: Face, O: Opening): number {
  const { win, s, wall, head, dress } = O, bits = win.trimBits, has = (c: string) => head.includes(c);
  const grp = Math.max(1, win.group), gw = win.w / grp, gap = grp > 1 ? 0.12 : 0, hw = gw / 2 - gap, hh = win.h / 2, cy = O.y + hh, top = O.y + win.h;
  const ghw = win.w / 2 - gap, stone: Surf = { c: win.trim, s: dress.s };
  const surround = (!!(bits & TRIM.surround) || has('w') || has('e') || has('o')), key = !!(bits & TRIM.keystone) || has('k');
  const brickWall = isBrick(wall.s), plainK = O.kind === 'plain';
  const left = s - win.w / 2;
  const C = (i: number) => left + (i + 0.5) * gw;
  const room = Math.max(0, O.side - 0.02), up = Math.max(0, O.above - 0.01);
  const D = O.lift, back = O.cut ? -0.03 : 0;
  let mark = 0;
  const done = (edge = 0) => { if (sill(F, O, ghw, stone, edge)) mark |= MARK.sill; F.m.style = 0; F.du = F.dv = 0; return mark; };

  if (win.mode === MODE.round) {
    if (!surround && !brickWall && !head) return 0;
    const w = Math.min(Math.min(0.2, hw * 0.3) + (surround ? 0.02 : 0.03), room + gap + 0.05, up + 0.04);
    if (w < 0.06) return 0;
    const brick = brickWall && !surround, n = F.lite ? 12 : 20;
    for (let i = 0; i < grp; i++) {
      const pts: Q2[] = [];
      for (let j = 0; j <= n; j++) { const t = Math.PI / 2 - (j / n) * Math.PI * 2; pts.push([C(i) + Math.cos(t) * hw, cy + Math.sin(t) * hh]); }
      const len = Math.PI * (hw + hh);
      F.paint(brick ? wall : stone, brick ? joints(JOINT.brick, len / Math.round(len / COURSE)) : 0);
      F.sweep(pts, brick ? [[0, back], [0, D + 0.03], [w, D + 0.03], [w, 0]] : casingProfile(w, D + 0.07, F.lite, back), false, true);
      if (key || (!F.lite && surround && hw > 0.45 && O.kind === 'classic')) for (const a of key && hw <= 0.45 ? [0] : [0, 1, 2, 3]) {
        const t = Math.PI / 2 + (a * Math.PI) / 2, c = Math.cos(t), sn = Math.sin(t), r = (Math.abs(c) > 0.5 ? hw : hh), q = (u: number, v: number): Q2 => [C(i) + c * u - sn * v, cy + sn * u + c * v];
        F.paint(stone, 0, 1.03).prism([q(r - 0.02, -w * 0.4), q(r + w * 1.25, -w * 0.6), q(r + w * 1.25, w * 0.6), q(r - 0.02, w * 0.4)], D + 0.11, 0);
      }
    }
    F.m.style = 0;
    return MARK.side;
  }

  if (win.mode === MODE.arched || win.mode === MODE.pointed) {
    const pointed = win.mode === MODE.pointed, A = archOf(win, hw), legH = hh + A.sp;
    const stoneRing = surround || has('B') || has('G') || (!brickWall && (isStone(wall.s) || !has('b')));
    const surf = stoneRing ? (surround ? stone : has('B') || has('G') || has('q') || isStone(wall.s) ? dress : { c: shade(wall.c, 1.05), s: SURF.dressed }) : wall;
    const outer = Math.max(0.04, Math.min(room + gap, 0.5));
    const wantW = surround ? 0.2 : stoneRing ? Math.min(0.32, Math.max(0.16, hw * 0.3)) : hw > 1.1 ? 0.3 : hw < 0.45 ? 0.15 : 0.21;
    const w = Math.max(0.08, Math.min(wantW, Math.max(up, 0.1), grp > 1 ? wantW * 0.7 : outer));
    const d = D + (stoneRing ? (surround ? 0.075 : 0.06) : 0.02);
    const moulded = stoneRing && (pointed || (surround && O.kind !== 'shop' && !has('q')) || O.kind === 'gothic' || has('G'));
    for (let i = 0; i < grp; i++) {
      const c = C(i);
      if (moulded && grp === 1) {
        const segs = Math.max(8, Math.min(F.lite ? 10 : 16, Math.round(A.len / 0.18)));
        F.paint(surf, 0, 0.98);
        F.sweep(pathOf(A, c, cy, 0, segs, pointed, surround ? legH : 0, hw), casingProfile(w, d, F.lite, back), !surround);
        if (!F.lite && !pointed && !has('B') && O.kind === 'classic' && legH > 1 && up > w + 0.12) F.paint(surf).sweep(pathOf(A, c, cy, w, segs, false, 0, hw), hoodProfile(0.07, d + 0.04, false));
      } else {
        ring(F, A, c, cy, hw, w, d, surf, { pointed, brick: !stoneRing, long: has('q') || (D > 0 && !surround), keyGap: key ? 1 : 0, back });
        if (surround && !has('q') && legH > 0.05) {
          F.paint(surf);
          const lw = i ? Math.min(w, gap) : w, rw = i < grp - 1 ? Math.min(w, gap) : w;
          F.slab(c - hw - lw, c - hw, O.y, cy + A.sp, d * 0.85, NO.top | NO.bottom | (i ? NO.left : 0)); F.slab(c + hw, c + hw + rw, O.y, cy + A.sp, d * 0.85, NO.top | NO.bottom | (i < grp - 1 ? NO.right : 0));
        }
      }
      if (has('q')) quoined(F, c, hw, O.y, cy + A.sp, Math.min(0.24, grp > 1 ? 0.12 : room), d + 0.01, dress);
      if (has('i') || (key && !F.lite && !pointed && O.kind !== 'gothic' && !surround && hw > 0.5)) {
        const iw = Math.min(w + 0.06, Math.max(0.12, grp > 1 ? 0.12 : room));
        F.paint(dress);
        for (const g of [-1, 1]) { const x = c + g * hw; F.run(Math.min(x, x + g * iw), Math.max(x, x + g * iw), [[0, cy + A.sp - 0.13], [d + 0.02, cy + A.sp - 0.13], [d + 0.05, cy + A.sp - 0.08], [d + 0.05, cy + A.sp], [0, cy + A.sp]]); }
      }
      if (key) {
        const r = pointed ? Math.sqrt((hw * 1.7) ** 2 - (hw * 0.7) ** 2) - hh + A.sp : 0;
        keystone(F, c, top + r - 0.03, top + r + Math.max(w + 0.06, Math.min(0.32, up)), d + 0.05, bits & TRIM.keystone || surround ? stone : dress, Math.min(1.5, 0.8 + hw * 0.3));
      }
      if (pointed && grp === 1 && win.cols >= 2 && hw > 0.6 && O.kind === 'gothic' && !F.lite && !O.cut) {
        const bar: Surf = has('m') ? dress : { c: win.frame, s: SURF.plain }, t = 0.04, sub = segmentalSub(hw / 2, A.sp - 0.05);
        F.paint(bar).slab(c - t, c + t, O.y, cy + A.sp + sub.top, 0.03, NO.top | NO.bottom);
        for (const g of [-1, 1]) F.sweep(pathOf(sub.A, c + (g * hw) / 2, cy, -t, 8, true, 0, hw / 2), [[0, 0], [0, 0.03], [t * 1.6, 0.03]], false);
      }
    }
    if (has('m') && grp > 1) { F.paint(dress); for (let i = 1; i < grp; i++) F.slab(left + i * gw - 0.12, left + i * gw + 0.12, O.y, cy + A.sp, d); }
    mark = MARK.head | (surround || has('q') ? MARK.side : 0);
    return done(surround ? w : 0);
  }

  let edge = 0, over = 0;
  if (surround && room + gap > 0.05) {
    const big = has('w') || has('e') || has('o');
    const w = Math.min(big ? (has('o') ? 0.28 : 0.22) : plainK ? 0.12 : 0.14, room + gap), wt = Math.min(w, Math.max(0.06, up)), chin = Math.min(w, wt);
    const d = D + (plainK ? 0.04 : big ? 0.08 : 0.065), st = bits & TRIM.surround ? stone : dress;
    if (has('q')) quoined(F, s, ghw, O.y, top, Math.max(chin, 0.22), d, st);
    else if (has('o')) rosettes(F, s, ghw, O.y, top, chin, d, st);
    else {
      F.paint(st);
      F.sweep([[s - ghw, O.y], [s - ghw, top], [s + ghw, top], [s + ghw, O.y]], plainK || F.lite ? [[0, back], [0, d * 0.85], [chin, d], [chin, 0]] : casingProfile(chin, d, false, back), !(bits & TRIM.sill) && !O.cut);
      if (has('e') && !F.lite && room > chin + 0.1) for (const g of [-1, 1]) { const x = s + g * (ghw + chin); F.paint(st).slab(Math.min(x, x + g * 0.08), Math.max(x, x + g * 0.08), top - 0.18, top + chin, d * 0.95); }
    }
    edge = chin; over = has('q') ? 0 : chin;
    mark |= MARK.side | MARK.head;
    if (grp > 1) { F.paint(st); for (let i = 1; i < grp; i++) F.slab(left + i * gw - 0.12, left + i * gw + 0.12, O.y, top, d * 0.8, NO.top | NO.bottom); }
  } else {
    if (has('q')) quoined(F, s, ghw, O.y, top, Math.min(0.26, room + gap), D + 0.045, dress);
    if (has('m') && grp > 1) { F.paint(dress); for (let i = 1; i < grp; i++) F.slab(left + i * gw - 0.12, left + i * gw + 0.12, O.y, top, D + 0.045); }
  }
  if (has('m') && grp === 1 && ghw > 0.6 && !O.cut) {
    const n = Math.max(2, Math.min(4, Math.round((ghw * 2) / 0.6)));
    F.paint(dress);
    for (let i = 1; i < n; i++) { const x = s - ghw + (2 * ghw * i) / n; F.slab(x - 0.05, x + 0.05, O.y, top, 0.04, NO.top | NO.bottom); }
    if (win.h > 2.2) F.slab(s - ghw, s + ghw, cy + hh * 0.3 - 0.05, cy + hh * 0.3 + 0.05, 0.035, NO.left | NO.right);
  }
  const y0 = top + over, ext = Math.min(0.13, Math.max(0, room + gap));
  const seg = has('g') || has('G'), fl = has('j') || has('J'), sol = has('s');
  let lid = y0;
  const free = Math.max(0, up - over), recordedHead = !!(bits & TRIM.lintel) && !has('e');
  const trimStone = edge && !(bits & TRIM.surround) ? dress : stone;
  if (seg && free > 0.22) {
    const brick = !has('G') && brickWall;
    const lights = grp > 1 && hw > 0.32 ? grp : 1;
    for (let i = 0; i < lights; i++) {
      const c = lights > 1 ? C(i) : s, half = Math.min((lights > 1 ? hw : ghw + edge) + 0.05, O.bay / 2 - 0.02), rise = Math.min(half * 0.2, 0.16, free * 0.35), w = Math.min(half < 0.5 ? 0.2 : 0.24, free - rise);
      const A = segmental(half, rise, rise);
      F.paint(wall, 0, 0.93);
      const fill: Q2[] = []; for (let k = 6; k >= 0; k--) { const q = A.at(k / 6).a; fill.push([c + q[0], y0 + q[1] + 0.005]); }
      fill[0][1] = fill[6][1] = y0;
      if (brick) { F.prism(fill, D + 0.012, 0, 0, () => true); ring(F, A, c, y0, half, w, D + 0.016, wall, { brick, filled: true }); }
      else { F.prism(fill, D + 0.03, 0, 0, (k) => k < 6); ring(F, A, c, y0, half, w, D + 0.06, dress); }
      if (key) keystone(F, c, y0 + rise - 0.03, y0 + rise + w + 0.05, D + 0.1, dress, half < 0.5 ? 0.8 : 1);
    }
    mark |= MARK.head;
    return done(edge);
  }
  const h = Math.min(0.26, Math.max(free, 0));
  if ((fl || (has('b') && brickWall)) && h > 0.12) {
    const brick = !has('J') && brickWall;
    jack(F, s, y0, ghw + edge, h, Math.max(0.04, ext - edge), D + (brick ? 0.015 : 0.05), brick ? wall : dress, brick);
    lid = y0 + h; mark |= MARK.head;
  } else if (sol && h > 0.12 && brickWall) {
    const sh = Math.min(h, 0.203);
    soldiers(F, s - ghw - edge - 0.01, s + ghw + edge + 0.01, y0, y0 + sh, D + 0.015, wall);
    lid = y0 + sh; mark |= MARK.head;
  } else if (has('p') && !(bits & TRIM.lintel) && brickWall && free > 0.06) {
    F.paint({ c: shade(wall.c, 0.45), s: SURF.metal });
    F.run(s - ghw - Math.min(0.1, ext), s + ghw + Math.min(0.1, ext), [[0, y0], [0.04, y0], [0.04, y0 + 0.025], [0, y0 + 0.035]]);
    mark |= MARK.head;
  } else if (has('e') && free > 0.15) {
    const x = ghw + edge + Math.min(0.1, Math.max(0.02, room - edge)), H = Math.min(0.4, free), fr = H * 0.55;
    F.paint(trimStone).slab(s - ghw - edge - 0.02, s + ghw + edge + 0.02, y0, y0 + fr, D + 0.07, NO.top);
    F.run(s - x, s + x, [[0, y0 + fr], [D + 0.09, y0 + fr], [D + 0.16, y0 + fr + (H - fr) * 0.5], [D + 0.17, y0 + H], [0, y0 + H + 0.04]]);
    lid = y0 + H; mark |= MARK.head;
  } else if (has('h') && free > 0.1) {
    const x = ghw + edge + 0.03, drop = O.kind === 'gothic' ? Math.min(0.35, win.h * 0.3) : 0.12, st = edge ? trimStone : dress;
    F.paint(st);
    if (F.lite || O.kind === 'gothic' || room - edge < 0.14) F.sweep([[s - x, top - drop], [s - x, y0 + 0.02], [s + x, y0 + 0.02], [s + x, top - drop]], hoodProfile(0.1, D + 0.11, F.lite));
    else lintel(F, s, y0, ghw + edge + 0.12, 0.18, D + 0.08, st, true);
    lid = y0 + 0.18; mark |= MARK.head;
  } else if ((recordedHead || has('B')) && free > 0.08) {
    const lh = Math.min(edge ? 0.2 : 0.24, free, edge ? 1 : Math.max(0.17, win.w * 0.16));
    const x = edge ? ghw + edge + Math.min(0.04, Math.max(0, room - edge)) : ghw + ext;
    const capped = !plainK && (edge > 0 || (O.kind === 'classic' && hash(win.seed, 3) < 0.3 && !key));
    const st = recordedHead ? stone : dress;
    lintel(F, s, y0, x, lh, D + (edge ? 0.09 : plainK ? 0.06 : 0.065), has('B') && !recordedHead ? dress : st, capped);
    if (O.kind === 'gothic' && !edge && !F.lite && free > lh + 0.1) F.paint(st).run(s - x - 0.03, s + x + 0.03, [[0, y0 + lh], [D + 0.1, y0 + lh], [D + 0.1, y0 + lh + 0.03], [0, y0 + lh + 0.1]]);
    lid = y0 + lh; mark |= MARK.head;
  } else if (key && brickWall && h > 0.14 && !plainK && !edge) {
    jack(F, s, y0, ghw, h, Math.max(0.05, ext), D + 0.015, wall, true); lid = y0 + h;
  }
  if (key && free > 0.1) {
    const kt = Math.min(top + up, Math.max(top + Math.min(0.32, up), lid + 0.04));
    for (let i = 0; i < grp; i++) keystone(F, C(i), top - 0.02, kt, D + (edge ? 0.13 : 0.11), bits & (TRIM.keystone | TRIM.lintel) ? stone : dress, hw < 0.5 ? 0.85 : 1.05);
    mark |= MARK.head;
  }
  return done(edge);
}

function rosettes(F: Face, s: number, hw: number, y0: number, top: number, w: number, d: number, surf: Surf) {
  F.paint(surf, 0, 0.95).sweep([[s - hw, y0], [s - hw, top], [s + hw, top], [s + hw, y0]], [[0, 0], [0, d], [w * 0.15, d], [w * 0.2, d * 0.6], [w * 0.8, d * 0.6], [w * 0.85, d], [w, d], [w, 0]], false);
  if (F.lite) return;
  const r = w * 0.28, step = r * 3.6, prof: Q2[] = [[r, d * 0.6], [r * 0.55, d], [0.002, d * 1.1]];
  F.paint(surf, 0, 1.06);
  const n = Math.max(2, Math.round((top - y0) / step)), m = Math.max(2, Math.round((2 * hw + w) / step));
  const stud = (x: number, y: number) => F.boss(x, y, prof, 8);
  for (let i = 0; i < n; i++) for (const g of [-1, 1]) stud(s + g * (hw + w / 2), y0 + ((i + 0.5) * (top - y0)) / n);
  for (let i = 0; i <= m; i++) stud(s - hw - w / 2 + (i * (2 * hw + w)) / m, top + w / 2);
}

function segmentalSub(hw: number, sp: number) {
  const A = archOf({ mode: MODE.pointed, h: 100 } as Win, hw), off = A.sp - sp;
  return { A: { sp, len: A.len, at: (t: number) => { const q = A.at(t); return { a: [q.a[0], q.a[1] - off] as Q2, n: q.n }; } }, top: 1.55 * hw };
}

function quoined(F: Face, c: number, hw: number, y0: number, y1: number, w: number, d: number, surf: Surf) {
  if (w < 0.06 || y1 - y0 < 0.3) return;
  const n = Math.max(2, Math.round((y1 - y0) / 0.34)), h = (y1 - y0) / n;
  for (let i = 0; i < n; i++) {
    const l = i % 2 ? w * 0.62 : w, a = y0 + i * h + 0.008, b = y0 + (i + 1) * h - 0.008;
    F.paint(surf, 0, 0.96 + hash(c, a) * 0.06);
    F.slab(c - hw - l, c - hw, a, b, d); F.slab(c + hw, c + hw + l, a, b, d);
  }
}
