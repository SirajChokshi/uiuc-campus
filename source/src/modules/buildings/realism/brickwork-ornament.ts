import { outside, union } from '../carve.ts';
import { SURF, at, edgeAB, isBrick, isStone, shade, type MeshBuf, type Surf } from '../mesh.ts';
import { edgesOf, isConvex, offsetRing, type Edge, type Ring as Rng } from '../poly.ts';
import { Face, JOINT, NO, hash, joints, lathe, modillion, profileNormals, scroll, slabBox, type Manner, type Q2 } from './brickwork-kit.ts';
import { COURSE, ring, segmental } from './brickwork-openings.ts';

export const dim = (s: Surf, k: number): Surf => ({ c: shade(s.c, k), s: s.s });
const F = new Face(null as unknown as MeshBuf, edgeAB([0, 0], [1, 0]));
export const faceOn = (m: MeshBuf, e: Edge, gr = 0, lite = false) => { F.on(m, e); F.gr = gr; F.lite = lite; F.du = F.dv = 0; return F; };
export const stonish = (s: number) => isStone(s) || s === SURF.dressed;

export function jointed(f: Face, surf: Surf, s0: number, len: number, unit = 1.2) {
  if (stonish(surf.s) && len > unit * 1.3) { f.paint(surf, joints(JOINT.stone, len / Math.round(len / unit))); f.du = -s0; }
  else { f.paint(surf); f.du = 0; }
  return f;
}

export function course(m: MeshBuf, r: Rng, prof: Q2[], surf: Surf, skip?: (i: number) => boolean, gaps?: (i: number) => [number, number][] | undefined, gr = 0, unit = 1.2, ease = 0) {
  const rings = prof.map(([o]) => (o ? offsetRing(r, o) : r)), E = edgesOf(r), n = r.length, PN = profileNormals(prof);
  let top = 1e-3; for (const q of prof) top = Math.max(top, q[0]);
  const stone = stonish(surf.s) && unit > 0;
  const spansOf = (i: number): [number, number][] => { if (skip?.(i)) return []; const open = gaps?.(i); return open?.length ? outside(0, 1, union(open, 1e-4)) : [[0, 1]]; };
  const all = E.map((_, i) => spansOf(i));
  const eased = E.map((e, i) => {
    const h = (i + n - 1) % n, A = all[h], B = all[i];
    return ease > 0 && A.length > 0 && B.length > 0 && A[A.length - 1][1] > 0.999 && B[0][0] < 0.001 && isConvex(E[h], e) && E[h].nx * e.nx + E[h].nz * e.nz < 0.7 && Math.min(E[h].len, e.len) > 0.5;
  });
  const P = (i: number, k: number, t: number) => {
    const j = (i + 1) % n, A = rings[k][i], B = rings[k][j], e = E[i], c = ease * (prof[k][0] / top);
    const u = (t === 0 && eased[i] ? c : t === 1 && eased[j] ? -c : 0);
    return [A[0] + (B[0] - A[0]) * t + e.tx * u, A[1] + (B[1] - A[1]) * t + e.tz * u];
  };
  const shadeOf = (o: number) => 0.78 + 0.22 * Math.max(0, o / top);
  for (let i = 0; i < n; i++) {
    const spans = all[i];
    if (!spans.length) continue;
    const e = E[i], j = (i + 1) % n;
    const pitch = e.len / Math.max(1, Math.round(e.len / (unit || 1)));
    m.paint(surf, stone && e.len > unit * 1.3 ? joints(JOINT.stone, pitch) : 0, gr);
    const pat = m.style < 0;
    const along = (p: number[]) => (p[0] - e.a[0]) * e.tx + (p[1] - e.a[1]) * e.tz + (pat ? pitch * (0.5 + (Math.abs(Math.round(prof[0][1] + e.len)) % 7)) : 0);
    for (const [a, b] of spans) {
      let acc = (i * 0.37) % 1;
      for (let k = 0; k < prof.length - 1; k++) {
        const [o0, y0] = prof[k], [o1, y1] = prof[k + 1], l = Math.hypot(o1 - o0, y1 - y0);
        if (l < 1e-6) continue;
        const ny = -(o1 - o0) / l, dk = 1 + Math.min(0, ny) * 0.12, [A, B] = PN[k];
        const p0 = P(i, k, a), p1 = P(i, k, b), p2 = P(i, k + 1, b), p3 = P(i, k + 1, a);
        const flat = !pat && Math.abs(ny) > 0.7, w0 = pat ? y0 + acc : flat ? -o0 * Math.sign(ny) : y0, w1 = pat ? w0 + l : flat ? -o1 * Math.sign(ny) : y1;
        m.col = shade(surf.c, shadeOf(o0) * dk);
        const v0 = m.v(p0[0], y0, p0[1], e.nx * A[0], A[1], e.nz * A[0], along(p0), w0), v1 = m.v(p1[0], y0, p1[1], e.nx * A[0], A[1], e.nz * A[0], along(p1), w0);
        m.col = shade(surf.c, shadeOf(o1) * dk);
        m.q(v0, v1, m.v(p2[0], y1, p2[1], e.nx * B[0], B[1], e.nz * B[0], along(p2), w1), m.v(p3[0], y1, p3[1], e.nx * B[0], B[1], e.nz * B[0], along(p3), w1));
        acc += l;
      }
      const st = m.style, f = faceOn(m, e, gr); f.paint(surf);
      const cap = (t: number) => prof.map((q, k) => { const p = P(i, k, t); return [along(p), q[1], (p[0] - e.a[0]) * e.nx + (p[1] - e.a[1]) * e.nz]; });
      const h = (i + n - 1) % n;
      if (a > 1e-4 || (skip?.(h) && isConvex(E[h], e))) f.capPoly(cap(a), -1, 0);
      if (b < 1 - 1e-4 || (skip?.(j) && isConvex(e, E[j]))) f.capPoly(cap(b), 1, 0);
      m.style = st;
    }
    if (eased[j]) {
      m.style = 0;
      const f = E[j];
      for (let k = 0; k < prof.length - 1; k++) {
        const [o0, y0] = prof[k], [o1, y1] = prof[k + 1], l = Math.hypot(o1 - o0, y1 - y0);
        if (l < 1e-6) continue;
        const dk = 1 + Math.min(0, -(o1 - o0) / l) * 0.12, [A, B] = PN[k], p0 = P(i, k, 1), p1 = P(j, k, 0), p2 = P(j, k + 1, 0), p3 = P(i, k + 1, 1);
        m.col = shade(surf.c, shadeOf(o0) * dk);
        const v0 = m.v(p0[0], y0, p0[1], e.nx * A[0], A[1], e.nz * A[0], along(p0), y0), v1 = m.v(p1[0], y0, p1[1], f.nx * A[0], A[1], f.nz * A[0], along(p0) + ease * 1.4, y0);
        m.col = shade(surf.c, shadeOf(o1) * dk);
        m.q(v0, v1, m.v(p2[0], y1, p2[1], f.nx * B[0], B[1], f.nz * B[0], along(p0) + ease * 1.4, y1), m.v(p3[0], y1, p3[1], e.nx * B[0], B[1], e.nz * B[0], along(p0), y1));
      }
    }
    m.col = surf.c; m.style = 0;
  }
}

export function plinthProfile(kind: Manner, foot: number, y: number, base: number): Q2[] {
  const o = 0.07, h = y - base;
  if (h < 0.35 || kind === 'brick' || kind === 'plain') return [[o, foot], [o, y - 0.065], [o - 0.012, y - 0.045], [0, y - 0.005]];
  if (kind === 'gothic') return [[o, foot], [o, y - 0.2], [o + 0.03, y - 0.15], [o + 0.03, y - 0.11], [0, y]];
  return [[o, foot], [o, y - 0.17], [o + 0.025, y - 0.15], [o + 0.035, y - 0.12], [o + 0.03, y - 0.08], [0.015, y - 0.01], [0, y]];
}


export function quoins(m: MeshBuf, a: Edge, b: Edge, y0: number, y1: number, surf: Surf, kind: Manner, gr: number, lean: boolean, fits: (y: number) => boolean, reach = 0.7) {
  const brick = isBrick(surf.s), pitch = brick ? COURSE * (lean ? 8 : 5) : lean ? 0.68 : kind === 'gothic' ? 0.36 : 0.42;
  const n = Math.max(1, Math.round((y1 - y0) / pitch)), h = (y1 - y0) / n, joint = brick ? 0.004 : 0.016;
  const long = Math.min(reach, 0.72), short = long * 0.58, d = brick ? 0.03 : 0.05;
  const turn = 1 + a.nx * b.nx + a.nz * b.nz, dot = a.tx * b.nx + a.tz * b.nz, ext = turn > 0.6 ? Math.min(0.2, (d * Math.abs(dot)) / turn) : d;
  for (let i = 0; i < n; i++) {
    const y = y0 + i * h;
    if (!fits(y)) continue;
    const v = hash(a.b[0], y), odd = kind === 'gothic' ? 0.85 + v * 0.3 : 1;
    const l1 = (i % 2 ? short : long) * odd, l2 = (i % 2 ? long : short) * odd;
    const bevel = kind === 'classic' ? 0.02 : 0.012, k = 0.95 + hash(a.b[1], y) * 0.08;
    for (const side of [0, 1]) {
      const f = faceOn(m, side ? b : a, gr);
      f.paint(surf, 0, k);
      if (!brick) { f.du = v * 9 + side * 3; f.dv = v * 5; }
      const s0 = side ? -ext : a.len - l1, s1 = side ? l2 : a.len + ext;
      if (brick || lean) f.slab(s0, s1, y + joint, y + h - joint, d, side ? NO.left : NO.right);
      else f.block(s0, s1, y + joint, y + h - joint, d, bevel, side ? NO.left : NO.right);
    }
  }
}


export type Teeth = 'dentil' | 'modillion' | 'none';

export function corniceProfile(y: number, k: number, h: number, t: Teeth): Q2[] {
  const bed = t === 'modillion' ? 0.42 : 0.5;
  return [[0, y - h], [0.06, y - h], [0.08, y - h + 0.03], [0.08, y - h * bed], [0.11, y - h * bed], [0.14, y - h * (bed - 0.06)], [k * 0.86, y - h * (bed - 0.06)], [k * 0.9, y - h * (bed - 0.1)], [k * 0.9, y - h * 0.17], [k * 0.97, y - h * 0.11], [k, y - h * 0.03], [k, y], [0, y + 0.05]];
}

export function teeth(m: MeshBuf, e: Edge, s0: number, s1: number, y: number, k: number, h: number, t: Teeth, surf: Surf, rich: boolean) {
  const L = s1 - s0;
  if (L < 0.8) return;
  const f = faceOn(m, e);
  if (t === 'modillion') {
    const n = Math.max(1, Math.round(L / 0.62)), step = L / n, sy = y - h * 0.36, hh = Math.min(0.16, h * 0.2), d = Math.max(0.1, k * 0.86 - 0.12);
    f.paint(surf, 0, 0.95);
    for (let i = 0; i < n; i++) {
      const s = s0 + (i + 0.5) * step;
      if (rich) f.bracket(s - 0.065, s + 0.065, modillion(sy, d, hh, 0.08));
      else f.bracket(s - 0.065, s + 0.065, [[0.08 + d, sy], [0.08 + d, sy - hh * 0.4], [0.08, sy - hh]]);
    }
    return;
  }
  if (t !== 'dentil') return;
  const sy = y - h * 0.44, hh = Math.min(0.11, h * 0.16), d = 0.08 + Math.min(0.08, k * 0.2);
  const n = Math.round(L / 0.2), step = L / n;
  if (rich) {
    f.paint(surf, 0, 0.62).front(s0, s1, sy - hh, sy, 0.085);
    f.paint(surf);
    for (let i = 0; i < n; i++) { const s = s0 + (i + 0.5) * step; f.slab(s - step * 0.3, s + step * 0.3, sy - hh, sy, d, NO.top, 0.08); }
  } else {
    f.paint(surf, joints(JOINT.dentil, step)); f.du = -s0; f.dv = -(sy - hh);
    f.front(s0, s1, sy - hh, sy, d - 0.03);
  }
}

export function corbels(m: MeshBuf, e: Edge, s0: number, s1: number, y: number, wall: Surf, arched: boolean, room: number, rich: boolean) {
  const L = s1 - s0, f = faceOn(m, e), c = COURSE;
  if (L < 1) return;
  if (arched && room > 0.6) {
    const n = Math.max(2, Math.round(L / 0.55)), w = L / n, hw = w / 2 - 0.06, sp = y - 0.12 - hw - 0.06;
    f.paint(wall, 0, 0.97);
    f.run(s0, s1, [[0, y - 0.08], [0.08, y - 0.08], [0.08, y], [0, y]]);
    for (let i = 0; i < n; i++) {
      const s = s0 + (i + 0.5) * w, A = segmental(hw, hw, hw);
      f.paint(wall, 0, 0.97);
      for (let j = 0; j < 6; j++) {
        const p = A.at(j / 6).a, q = A.at((j + 1) / 6).a;
        f.quad([s + p[0], sp + p[1], 0.07], [s + q[0], sp + q[1], 0.07], [s + q[0], y - 0.08, 0.07], [s + p[0], y - 0.08, 0.07], 0, 0, 1);
        f.quad([s + p[0], sp + p[1], 0], [s + q[0], sp + q[1], 0], [s + q[0], sp + q[1], 0.07], [s + p[0], sp + p[1], 0.07], p[1] - q[1], p[0] - q[0], 0, 0.65, 0.8);
      }
      f.paint(wall, 0, 0.97).slab(s + hw, Math.min(s1, s + w - hw), sp - 0.2, y - 0.08, 0.07, NO.top);
      f.paint(wall, 0, 0.92).slab(s + w / 2 - 0.05, Math.min(s1, s + w / 2 + 0.05), sp - 0.3, sp - 0.2, 0.045, NO.top);
    }
    f.paint(wall, 0, 0.97).slab(s0, s0 + 0.06, sp - 0.2, y - 0.08, 0.07, NO.top);
    return;
  }
  const brick = isBrick(wall.s), tooth = Math.min(0.14, room * 0.4), rows = room > 0.3 ? 2 : 1, H = c * 1.5;
  f.paint(wall, 0, 0.97);
  const P: Q2[] = [[0, y - H * rows], [0.04, y - H * rows], [0.04, y - (rows > 1 ? H : 0)], ...(rows > 1 ? [[0.07, y - H], [0.07, y]] as Q2[] : []), [0, y]];
  f.run(s0, s1, P);
  const y2 = y - H * rows, n = Math.max(2, Math.round(L / 0.24)), step = L / n;
  if (rich && brick) {
    f.paint(wall, 0, 0.96);
    for (let i = 0; i < n; i++) { const s = s0 + (i + 0.5) * step; f.slab(s - 0.06, s + 0.06, y2 - tooth, y2, 0.04, NO.top); }
  } else {
    f.paint(wall, joints(JOINT.dentil, step)); f.du = -s0; f.dv = -(y2 - tooth);
    f.front(s0, s1, y2 - tooth, y2, 0.02);
  }
  f.paint(wall, 0, 0.97).run(s0, s1, [[0, y2 - tooth - c * 1.2], [0.025, y2 - tooth - c * 1.2], [0.025, y2 - tooth], [0, y2 - tooth]]);
}

export function bracket(m: MeshBuf, e: Edge, s: number, top: number, h: number, d: number, w: number, surf: Surf, lean: boolean) {
  const f = faceOn(m, e); f.paint(surf);
  if (m.cuts?.e === e && m.cuts.list.some((k) => (!k.coat || k.blank) && k.s0 < s + w && k.s1 > s - w && k.y0 < top && k.y1 > top - h)) return;
  if (lean) { f.bracket(s - w, s + w, [[d, top], [d, top - h * 0.25], [d * 0.35, top - h], [0, top - h]]); return; }
  f.slab(s - w * 1.25, s + w * 1.25, top - h * 0.12, top, d, NO.top);
  f.paint(surf, 0, 0.97).bracket(s - w, s + w, scroll(top - h * 0.12, d * 0.94, h * 0.88));
}


function clipped(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number): [number, number][] {
  if (m.cuts?.e !== e) return [[y0, y1]];
  const hit = m.cuts.list.filter((k) => (!k.coat || k.blank) && k.s0 < s1 && k.s1 > s0 && k.y0 < y1 && k.y1 > y0).map((k): [number, number] => [k.y0, k.y1]);
  return hit.length ? outside(y0, y1, union(hit)).filter(([a, b]) => b - a > 0.3) : [[y0, y1]];
}

export function pilaster(m: MeshBuf, e: Edge, s: number, hw: number, y0: number, y1: number, d: number, surf: Surf, kind: Manner, gr = 0) {
  for (const [a, b] of clipped(m, e, s - hw, s + hw, y0, y1)) {
    const f = faceOn(m, e, gr);
    if (b - a < 2 || hw < 0.12) { f.paint(surf).block(s - hw, s + hw, a, b, d); continue; }
    const u = hw * 2, foot = Math.min(0.35, u * 0.5), cap = Math.min(0.45, u * 0.6, (b - a) * 0.12), x = Math.min(0.06, hw * 0.2);
    f.paint(surf);
    f.block(s - hw - x, s + hw + x, a, a + foot, d + x, 0.012);
    f.block(s - hw - x * 0.5, s + hw + x * 0.5, a + foot, a + foot + 0.1, d + x * 0.5, 0.04, NO.bottom);
    const lo = a + foot + 0.1, hi = b - cap;
    if (stonish(surf.s)) {
      f.paint(surf, joints(JOINT.stone, 0.6)); f.du = -lo;
      const V = (S: number, Y: number) => f.v(S, Y, d, 0, 0, 1, 1, Y, S);
      m.q(V(s - hw, lo), V(s + hw, lo), V(s + hw, hi), V(s - hw, hi));
      f.du = 0;
    } else f.paint(surf).front(s - hw, s + hw, lo, hi, d);
    f.paint(surf);
    f.quad([s - hw, lo, 0], [s - hw, hi, 0], [s - hw, hi, d], [s - hw, lo, d], -1, 0, 0, 0.72, 0.95);
    f.quad([s + hw, lo, 0], [s + hw, hi, 0], [s + hw, hi, d], [s + hw, lo, d], 1, 0, 0, 0.72, 0.95);
    if (kind === 'plain') { f.block(s - hw - x * 0.6, s + hw + x * 0.6, hi, b, d + x * 0.6, 0.015, NO.top); continue; }
    f.paint(surf);
    f.block(s - hw - x * 0.4, s + hw + x * 0.4, hi, hi + cap * 0.14, d + x * 0.4, 0.012);
    f.paint(surf, 0, 0.95).block(s - hw, s + hw, hi + cap * 0.14, hi + cap * 0.45, d, 0, NO.top | NO.bottom);
    f.paint(surf);
    f.quad([s - hw, hi + cap * 0.45, d], [s + hw, hi + cap * 0.45, d], [s + hw + x * 1.3, hi + cap * 0.72, d + x * 1.3], [s - hw - x * 1.3, hi + cap * 0.72, d + x * 1.3], 0, -1, 1, 0.8, 0.95);
    for (const g of [-1, 1]) f.quad([s + g * hw, hi + cap * 0.45, 0], [s + g * hw, hi + cap * 0.45, d], [s + g * (hw + x * 1.3), hi + cap * 0.72, d + x * 1.3], [s + g * (hw + x * 1.3), hi + cap * 0.72, 0], g, -1, 0, 0.8, 0.92);
    f.block(s - hw - x * 1.5, s + hw + x * 1.5, hi + cap * 0.72, b, d + x * 1.5, 0.012, NO.top);
  }
}

export function pier(m: MeshBuf, e: Edge, s: number, hw: number, y0: number, y1: number, ground: number, d: number, surf: Surf, trim: Surf, gr = 0) {
  for (const [a, b] of clipped(m, e, s - hw, s + hw, y0, y1)) {
    const f = faceOn(m, e, gr);
    f.paint(surf).block(s - hw, s + hw, a, b, d, 0.015);
    if (b - a < 2.5) continue;
    if (a <= ground + 0.1) f.paint(dim(surf, 0.96)).run(s - hw - 0.04, s + hw + 0.04, [[0, a], [d + 0.04, a], [d + 0.04, ground + 0.5], [d, ground + 0.56], [0, ground + 0.56]]);
    if (b === y1) f.paint(stonish(trim.s) ? trim : surf).run(s - hw - 0.04, s + hw + 0.04, [[0, b - 0.3], [d + 0.02, b - 0.3], [d + 0.05, b - 0.24], [d + 0.05, b - 0.1], [d, b - 0.06], [0, b - 0.06]]);
  }
}

export function buttress(f: Face, s: number, hw: number, y0: number, y1: number, d: number, wall: Surf, trim: Surf) {
  const H = y1 - y0, mid = y0 + H * 0.52, d2 = d * 0.6, top = y1 - d2, w2 = hw * 0.85;
  const stage = (h: number, dd: number, a: number, b: number) => {
    f.paint(wall).front(s - h, s + h, a, b, dd, 0.95, 1);
    for (const g of [-1, 1]) {
      f.quad([s + g * h, a, 0], [s + g * h, b, 0], [s + g * h, b, dd], [s + g * h, a, dd], g, 0, 0, 0.74, 0.97);
      f.capPoly([[s + g * h, b, dd + 0.03], [s + g * h, b + dd, 0], [s + g * h, b, 0]], g, 0);
    }
    f.paint(trim);
    f.run(s - h - 0.025, s + h + 0.025, [[dd - 0.02, b - 0.08], [dd + 0.04, b - 0.08], [dd + 0.04, b], [0, b + dd]]);
  };
  stage(hw, d, y0, mid);
  stage(w2, d2, mid, top);
}


export function column(m: MeshBuf, e: Edge, s: number, o: number, y0: number, y1: number, r: number, surf: Surf, order: string, lean: boolean) {
  const [x, , z] = at(e, s, 0, o), H = y1 - y0;
  const fancy = order === 'corinthian' || order === 'composite', ionic = order === 'ionic', tuscan = order === 'tuscan';
  const engaged = o < r * 0.6;
  const ang = Math.atan2(-e.nz, e.nx), a0 = engaged ? ang - Math.PI * 0.62 : 0, a1 = engaged ? ang + Math.PI * 0.62 : Math.PI * 2;
  const n = Math.round((lean ? 10 : r > 0.3 ? 18 : 14) * (a1 - a0) / (Math.PI * 2));
  const foot = Math.min(r * 0.5, H * 0.08), base = Math.min(r * 0.6, H * 0.08);
  const capH = Math.min(H * 0.2, r * (fancy ? 2.3 : ionic ? 1.15 : 0.95));
  const c = surf.c, sh = (yy: number) => 0.86 + 0.14 * Math.min(1, (yy - y0) / 1.5) - (yy > y1 - capH ? 0.06 : 0);
  m.paint(surf);
  slabBox(m, x, y0, z, r * 2.6, foot, r * 2.6, e.tx, e.tz, Math.min(0.02, r * 0.08), false);
  const b0 = y0 + foot, L = (p: Q2[], y: number, k: number, f = 0) => lathe(m, x, z, p.map(([q, t]): Q2 => [q * r, y + t * k]), n, c, sh, a0, a1, f);
  L(tuscan ? [[1.24, 0], [1.28, 0.35], [1.2, 0.7], [1.06, 0.75], [1.06, 0.95], [1, 1]] : [[1.24, 0], [1.3, 0.18], [1.24, 0.38], [1.08, 0.42], [1.05, 0.58], [1.14, 0.64], [1.17, 0.78], [1.1, 0.92], [1.03, 0.94], [1, 1]], b0, base);
  const ya = b0 + base, yb = y1 - capH, S = yb - ya, rt = 0.85;
  const flutes = !lean && !tuscan && (ionic || fancy) && r > 0.2 ? Math.max(6, Math.round(16 * (a1 - a0) / 6.283)) : 0;
  const shaft: Q2[] = [[1, 0], [1.01, 0.3], [0.97, 0.55], [0.91, 0.8], [rt, 1]];
  if (!flutes && stonish(surf.s) && S > 3) m.style = joints(JOINT.stone, S / Math.max(3, Math.round(S / 1.1)));
  L(lean || flutes ? [shaft[0], shaft[1], shaft[4]] : shaft, ya, S, flutes);
  m.style = 0;
  const abacus = capH * (fancy ? 0.16 : ionic ? 0.16 : 0.32), under = capH - abacus;
  if (fancy) {
    L([[rt, 0], [rt + 0.08, 0.02], [rt + 0.08, 0.07], [rt, 0.09], [rt * 1.02, 0.4], [rt * 1.15, 0.75], [rt * 1.5, 1]], yb, under);
    const leaves = lean ? 6 : 8, f = new Face(m, e);
    for (let tier = 0; tier < 2; tier++) for (let i = 0; i < leaves; i++) {
      const t = ((i + tier * 0.5) / leaves) * Math.PI * 2, cx = Math.cos(t), cz = Math.sin(t);
      if (engaged && cx * e.nx + cz * e.nz < -0.3) continue;
      const R = r * rt * (1 + tier * 0.1), ly = yb + under * (0.08 + tier * 0.3), lh = under * (tier ? 0.55 : 0.45), w = ((Math.PI * R) / leaves) * 0.85;
      f.on(m, { a: [x + cx * R, z + cz * R], b: [0, 0], len: 1, tx: cz, tz: -cx, nx: cx, nz: cz });
      f.paint(surf, 0, tier ? 0.97 : 1);
      const o1 = r * 0.12, o2 = r * (tier ? 0.42 : 0.3);
      const pt = (u: number, v: number, q: number, k: number) => { const ns = (u / w) * 0.6, l = Math.hypot(ns, 0.2, 0.8); return f.v(u, ly + v * lh, q, ns / l, 0.2 / l, 0.8 / l, k); };
      const A = pt(-w * 0.7, 0, -0.01, 0.75), B = pt(0, 0, o1 * 0.5, 0.85), C = pt(w * 0.7, 0, -0.01, 0.75);
      const D = pt(-w, 0.6, o1 * 0.6, 0.9), E = pt(0, 0.65, o1 * 1.8, 1.02), G = pt(w, 0.6, o1 * 0.6, 0.9);
      const T = pt(0, 1, o2, 0.95), T2 = pt(0, 0.86, o2 * 1.15, 0.8);
      m.q(A, B, E, D); m.q(B, C, G, E); m.tri(D, E, T); m.tri(E, G, T); m.tri(E, T2, T); m.tri(E, T, T2);
    }
    for (let i = 0; i < 4; i++) {
      const t = Math.PI / 4 + (i * Math.PI) / 2, u = Math.cos(t) * r * 1.25, v = Math.sin(t) * r * 1.25;
      const vx = x + e.tx * u + e.nx * v, vz = z + e.tz * u + e.nz * v;
      if (engaged && v < 0) continue;
      lathe(m, vx, vz, [[0.01, y1 - abacus - under * 0.3], [r * 0.2, y1 - abacus - under * 0.18], [r * 0.24, y1 - abacus - under * 0.05], [r * 0.2, y1 - abacus]], 6, c, () => 0.9);
    }
    m.col = shade(c, 0.95); slabBox(m, x, y1 - abacus, z, r * 2.9, abacus, r * 2.9, e.tx, e.tz, 0.02, true, false);
  } else if (ionic) {
    L([[rt, 0], [rt + 0.07, 0.05], [rt + 0.07, 0.14], [rt + 0.02, 0.2], [r * 1.12, 0.55], [r * 1.1, 0.7]], yb, under);
    const vr = under * 0.42, vy = yb + under * 0.5, vs = r * 1.15, dep = r * (engaged ? 0.7 : 0.85);
    m.paint(dim(surf, 0.95)).box(x, vy, z, vs * 2, y1 - abacus - vy, dep * 2, e.tx, e.tz, 2);
    const back: Edge = { a: e.a, b: e.b, len: e.len, tx: -e.tx, tz: -e.tz, nx: -e.nx, nz: -e.nz }, f = new Face(m, e);
    for (const g of [-1, 1]) for (const k of engaged ? [1] : [1, -1]) {
      f.on(m, k > 0 ? e : back, k * o).paint(surf, 0, 0.98);
      f.boss(k * (s + g * vs), vy, [[vr, 0], [vr, dep], [vr * 0.82, dep + 0.01], [vr * 0.7, dep + 0.035], [vr * 0.45, dep + 0.015], [vr * 0.3, dep + 0.045], [0.001, dep + 0.05]], lean ? 8 : 12);
    }
    m.col = c; slabBox(m, x, y1 - abacus, z, r * 3.0, abacus, r * 2.1, e.tx, e.tz, 0.015, true, false);
  } else {
    L([[rt, 0], [rt + 0.08, 0.04], [rt + 0.08, 0.16], [rt, 0.2], [rt, 0.5], [rt + 0.04, 0.55], [r * 1.06, 0.75], [r * 1.2, 1]], yb, under);
    m.col = c; slabBox(m, x, y1 - abacus, z, r * 2.5, abacus, r * 2.5, e.tx, e.tz, 0.02, true, false);
  }
  m.col = c;
}


export function balustrade(m: MeshBuf, e: Edge, y: number, surf: Surf, lean: boolean) {
  const len = e.len, spans = Math.max(1, Math.round(len / 4)), W = len / spans;
  const side = (g: number) => (g > 0 ? e : edgeAB(e.b, e.a));
  for (const g of [1, -1]) {
    const f = jointed(faceOn(m, side(g)), surf, 0, len, 1.6);
    f.run(0, len, [[0, y - 0.6], [0.14, y - 0.6], [0.14, y + 0.08], [0.12, y + 0.11], [0.12, y + 0.15]], 0);
    f.run(0, len, [[0.1, y + 0.75], [0.13, y + 0.76], [0.17, y + 0.81], [0.17, y + 0.88], [0.15, y + 0.9]], 0);
  }
  m.paint(surf);
  m.faceTo([at(e, 0, y + 0.15, 0.12), at(e, len, y + 0.15, 0.12), at(e, len, y + 0.15, -0.12), at(e, 0, y + 0.15, -0.12)], 0, 1, 0);
  m.faceTo([at(e, 0, y + 0.9, 0.15), at(e, len, y + 0.9, 0.15), at(e, len, y + 0.9, -0.15), at(e, 0, y + 0.9, -0.15)], 0, 1, 0);
  m.faceTo([at(e, 0, y + 0.75, 0.1), at(e, len, y + 0.75, 0.1), at(e, len, y + 0.75, -0.1), at(e, 0, y + 0.75, -0.1)], 0, -1, 0);
  const vase: Q2[] = lean ? [[0.08, 0], [0.09, 0.2], [0.045, 0.45], [0.075, 0.6]] : [[0.08, 0], [0.07, 0.1], [0.095, 0.22], [0.045, 0.46], [0.08, 0.6]];
  for (let i = 0; i <= spans; i++) {
    const s = Math.min(len - 0.2, Math.max(0.2, i * W)), [x, , z] = at(e, s, 0);
    m.col = surf.c; slabBox(m, x, y + 0.1, z, 0.38, 0.68, 0.3, e.tx, e.tz, 0.015, false, false);
    m.col = shade(surf.c, 1.02); slabBox(m, x, y + 0.74, z, 0.48, 0.2, 0.4, e.tx, e.tz, 0.02);
    if (i === spans) break;
    const a = i * W + 0.22, b = (i + 1) * W - 0.22, n = Math.max(1, Math.round((b - a) / (lean ? 0.36 : 0.3)));
    for (let j = 0; j < n; j++) {
      const [bx, , bz] = at(e, a + ((j + 0.5) * (b - a)) / n, 0);
      lathe(m, bx, bz, vase.map(([r, t]): Q2 => [r, y + 0.15 + t]), lean ? 4 : 6, surf.c, (yy) => 0.85 + (yy - y - 0.15) * 0.25);
    }
  }
}

export function merlon(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, wall: Surf, cap: Surf) {
  const f = faceOn(m, e), c = y1 - 0.1;
  f.paint(wall).block(s0, s1, y0, c, o1, 0.01, NO.top, o0);
  if (o0 < 0) f.quad([s0, y0, o0], [s1, y0, o0], [s1, c, o0], [s0, c, o0], 0, 0, -1, 0.9);
  const back = o0 < 0 ? o0 - 0.03 : 0;
  f.paint(cap).run(s0 - 0.03, s1 + 0.03, o0 < 0
    ? [[back, c], [o1 + 0.03, c], [o1 + 0.03, c + 0.04], [(o0 + o1) / 2, c + 0.12], [back, c + 0.04], [back, c]]
    : [[0, c], [o1 + 0.03, c], [o1 + 0.03, c + 0.04], [0, c + 0.14]]);
}

export function medallion(f: Face, s: number, y: number, r: number, surf: Surf) {
  const d = r * 0.22;
  f.paint(surf).boss(s, y, [[r, 0], [r, d * 0.7], [r * 0.93, d], [r * 0.78, d], [r * 0.75, d * 0.4]], 20);
  f.o0 += 0.002;
  f.paint(surf, 0, 0.97).boss(s, y, [[r * 0.75, d * 0.4], [r * 0.75, d * 0.4 + 0.001], [r * 0.749, d * 0.4 + 0.002], [r * 0.58, d * 0.7], [r * 0.36, d * 1.15], [r * 0.2, d], [r * 0.14, d * 1.4], [0.002, d * 1.5]], 24, 8);
  f.o0 -= 0.002;
}

export function diamond(f: Face, s: number, y: number, r: number, surf: Surf) {
  f.paint(surf).prism([[s, y - r * 1.3], [s + r, y], [s, y + r * 1.3], [s - r, y]], 0.04, 0.02);
}

export function portalArch(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, wall: Surf, trim: Surf, gr: number) {
  const hw = (s1 - s0) / 2, rise = Math.min(hw, (y1 - y0) * 0.4), c = s0 + hw;
  if (hw < 0.3 || rise < 0.05) return;
  const A = segmental(hw, rise, y1), f = faceOn(m, e, gr), brick = isBrick(wall.s), w = Math.min(0.4, Math.max(0.2, hw * 0.25));
  if (brick) { ring(f, A, c, 0, hw, w * 0.62, 0.05, wall, { brick: true }); ring(f, A, c, 0, hw, w * 0.45, 0.08, dim(wall, 0.97), { brick: true, r0: w * 0.62 }); }
  else ring(f, A, c, 0, hw, w, 0.07, trim);
  m.style = 0;
}

export function doorArch(m: MeshBuf, e: Edge, s: number, y: number, spring: number, R: number, trim: Surf, kind: Manner) {
  const f = faceOn(m, e), A = segmental(R, R, spring + R), W = 0.5, D = 0.4, cut = stonish(trim.s);
  const mould: Q2[] = kind === 'plain' ? [[0, 0], [0, D - 0.03], [0.03, D], [W - 0.03, D], [W, D - 0.03], [W, 0]]
    : kind === 'gothic' ? [[0, 0], [0, 0.08], [0.08, D * 0.45], [0.14, D * 0.55], [0.17, D * 0.7], [0.24, D * 0.72], [0.32, D * 0.95], [0.4, D + 0.02], [W, D], [W, 0]]
    : [[0, 0], [0, D * 0.72], [0.04, D * 0.8], [0.2, D * 0.82], [0.25, D * 0.92], [0.36, D * 0.94], [0.41, D + 0.02], [0.47, D + 0.02], [W, D - 0.02], [W, 0]];
  const segs = Math.max(3, Math.round(A.len / 0.4)) | 1, path: Q2[] = [];
  for (let i = 0; i <= 24; i++) { const q = A.at(i / 24).a; path.push([s + q[0], q[1]]); }
  const jamb = spring - y;
  f.paint(trim, cut ? joints(JOINT.stone, A.len / segs) : 0).sweep(path, mould, false);
  const n = Math.max(2, Math.round(jamb / 0.55));
  f.paint(trim, cut ? joints(JOINT.stone, jamb / n) : 0);
  f.sweep([[s - R, y], [s - R, spring]], mould, false);
  f.du = -jamb; f.sweep([[s + R, spring], [s + R, y]], mould, false); f.du = 0;
  f.paint(trim);
  const imp: Q2[] = [[0, spring - 0.18], [D + 0.02, spring - 0.18], [D + 0.05, spring - 0.12], [D + 0.08, spring - 0.08], [D + 0.08, spring - 0.01], [D + 0.06, spring + 0.01], [0, spring + 0.01]];
  for (const g of [-1, 1]) {
    const X = (a: number, b: number): [number, number] => (g < 0 ? [s - R - b, s - R - a] : [s + R + a, s + R + b]);
    f.run(...X(-0.03, W + 0.07), imp);
    f.run(...X(-0.03, W + 0.04), [[D + 0.04, y], [D + 0.04, y + 0.32], [D, y + 0.38], [0, y + 0.38]]);
  }
  if (kind !== 'gothic') {
    const k = spring + R, a = Math.min(0.18, R * 0.15);
    f.paint(trim, 0, 1.03).prism([[s - a, k - 0.04], [s + a, k - 0.04], [s + a * 1.45, k + W + 0.1], [s - a * 1.45, k + W + 0.1]], D + 0.08, 0.025);
    f.prism([[s - a * 0.55, k + 0.06], [s + a * 0.55, k + 0.06], [s + a * 0.9, k + W - 0.03], [s - a * 0.9, k + W - 0.03]], D + 0.11, 0.015, D + 0.08);
  }
  m.style = 0;
}
