import { mat, sides, type Edge, type Kit, type Mat, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { block, glaze, serviceDoors, strip, wallFace } from './_common.ts';

const brick = mat('brick', 0xa8624a);
const steel = mat('plain', 0x5d6266, { r: 0.45, m: 0.35 });
const purlin = mat('plain', 0x8a8e91, { r: 0.5, m: 0.3 });
const dark = mat('plain', 0x45494d, { r: 0.6 });
const deck = mat('concrete', 0xb4b3ae);
const roofM = mat('concrete', 0xcfd0cc);
const glass = mat('glass', 0x4f6f72, { glow: 0.9 });
const alu = mat('plain', 0xcfd2d4, { r: 0.45, m: 0.25 });
const tread = mat('plain', 0xa9acae, { r: 0.7 });
const riser = mat('plain', 0x6f7478, { r: 0.7 });
const aisle = mat('plain', 0x8c9093, { r: 0.75 });
const seats = mat('seats', 0xb8bcc0);
const closure = mat('plain', 0x55595d, { r: 0.6, m: 0.2 });
const rib = mat('plain', 0x3f4347, { r: 0.6 });
const tunnel = mat('plain', 0x1c1e20, { r: 0.9 });
const surround = mat('plain', 0x8c8b8a, { r: 0.6, m: 0.1 });
const joint = mat('plain', 0x6f6e6c, { r: 0.6 });
const mullion = mat('plain', 0x2f3235, { r: 0.5, m: 0.3 });
const lobby = mat('glass', 0x64818c, { glow: 1 });
const railM = mat('plain', 0xd8dadb, { r: 0.5 });
const board = mat('plain', 0x121a33, { r: 0.4, glow: -0.5 });
const unit = mat('plain', 0xa3a6a6, { r: 0.6 });
const picket = mat('plain', 0x8e9396, { r: 0.6 });
const tan = mat('plain', 0xc9a57e, { r: 0.7 });
const led = mat('plain', 0xf4f6ff, { r: 0.4, glow: -1.6 });
const frameW = mat('plain', 0xdfe2e6, { r: 0.5, glow: -0.3 });
const louver = mat('plain', 0x7d8184, { r: 0.6, m: 0.2 });
const stepTop = mat('plain', 0xc4c7c9, { r: 0.7 });
const stepRiser = mat('plain', 0x85898c, { r: 0.75 });
const nosing = mat('plain', 0x6c7074, { r: 0.7 });

const XW = -134.6, XE = -119.3, XG = -121, DECK = 4.6, TOP = 9, ZN = 1338, ZS = 1400, ZC = 1368;

function bar(k: Kit, m: Mat, a: V3, b: V3, w: number) {
  const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz);
  let p: V3[];
  if (l < 0.01) p = [[a[0] - w / 2, a[1], a[2] - w / 2], [a[0] + w / 2, a[1], a[2] + w / 2], [b[0] + w / 2, b[1], b[2] + w / 2], [b[0] - w / 2, b[1], b[2] - w / 2]];
  else p = [[a[0], a[1] - w / 2, a[2]], [b[0], b[1] - w / 2, b[2]], [b[0], b[1] + w / 2, b[2]], [a[0], a[1] + w / 2, a[2]]];
  const n: V3 = l < 0.01 ? [1, 0, -1] : [-dz, 0, dx];
  k.polyTo(m, p, n); k.polyTo(m, p, [-n[0], 0, -n[2]]);
}

function guard(k: Kit, a: V3, b: V3, h = 1.07) {
  if (k.lo) return;
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.ceil(len / (k.hi ? 2.6 : 8)));
  const at = (t: number, y: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + y, a[2] + (b[2] - a[2]) * t];
  if (k.hi) {
    k.beam(railM, at(0, h), at(1, h), 0.06);
    for (const f of [0.3, 0.65]) bar(k, railM, at(0, h * f), at(1, h * f), 0.05);
  } else bar(k, railM, at(0, h - 0.05), at(1, h - 0.05), 0.14);
  for (let i = 0; i <= n; i++) bar(k, railM, at(i / n, 0), at(i / n, h), k.hi ? 0.07 : 0.12);
}

function pickets(k: Kit, a: V3, b: V3, h = 1.07) {
  if (k.lo) return;
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.ceil(len / 2.4));
  const at = (t: number, y: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + y, a[2] + (b[2] - a[2]) * t];
  if (!k.hi) { guard(k, a, b, h); return; }
  k.beam(picket, at(0, h), at(1, h), 0.06);
  bar(k, picket, at(0, 0.12), at(1, 0.12), 0.05);
  for (let i = 0; i <= n; i++) bar(k, picket, at(i / n, 0), at(i / n, h), 0.08);
  const m = Math.round(len / 0.2);
  for (let i = 1; i < m; i++) bar(k, picket, at(i / m, 0.12), at(i / m, h), 0.022);
}

const SEG: Record<string, string> = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
function digit(k: Kit, ch: string, u: number, y: number, w: number, h: number) {
  const t = w * 0.2, m = y + h / 2;
  const R: Record<string, number[]> = { a: [u, y + h - t, u + w, y + h], g: [u, m - t / 2, u + w, m + t / 2], d: [u, y, u + w, y + t], f: [u, m, u + t, y + h], b: [u + w - t, m, u + w, y + h], e: [u, y, u + t, m], c: [u + w - t, y, u + w, m] };
  for (const q of SEG[ch]) { const [a, b, c, d] = R[q]; k.panel(led, a, b, c, d, 0.08); }
}

function ribs(k: Kit, ax: number, az: number, bx: number, bz: number, y0: number, y1: number, n: V3) {
  if (!k.hi) return;
  for (let y = y1 - 0.25; y > y0 - 2.5; y -= 0.25) k.polyTo(rib, [[ax + n[0] * 0.02, y, az + n[2] * 0.02], [bx + n[0] * 0.02, y, bz + n[2] * 0.02], [bx + n[0] * 0.02, y + 0.05, bz + n[2] * 0.02], [ax + n[0] * 0.02, y + 0.05, az + n[2] * 0.02]], n);
}

function stand(k: Kit, front: number, back: number, z0: number, z1: number, y0: number, y1: number, segs: number, walk: number, floor: number, cut?: { z: number; w: number; rows: number }, well?: { d: number; z: number }) {
  const dir = Math.sign(front - back), f = front - dir * walk, depth = Math.abs(back - f);
  const slope: V3[] = [[f, y0, z0], [f, y0, z1], [back, y1, z1], [back, y1, z0]];
  const wx = well ? f - dir * well.d : back, wy = well ? y0 + ((y1 - y0) * well.d) / depth : y1, wz = well ? well.z : z1;
  const far: V3[][] = [slope];
  if (well) {
    const low: V3[] = [[f, y0, z0], [f, y0, z1], [wx, wy, z1], [wx, wy, z0]], high: V3[] = [[wx, wy, z0], [wx, wy, wz], [back, y1, wz], [back, y1, z0]];
    far.splice(0, 1, low, high);
    k.solidQuad([front, y0, z0], [front, y0, z1], low[2], low[3]); k.solidQuad(high[0], high[1], high[2], high[3]);
    k.solidPrism([[front, z0], [wx, z0], [wx, z1], [front, z1]], -3, y0);
    k.solidPrism([[wx, z0], [back, z0], [back, wz], [wx, wz]], -3, wy);
    k.polyTo(closure, [[wx, -3, wz], [wx, -3, z1], [wx, wy, z1], [wx, wy, wz]], [-dir, 0, 0]);
    k.polyTo(closure, [[wx, -3, wz], [back, -3, wz], [back, y1, wz], [wx, wy, wz]], [0, 0, 1]);
    guard(k, [wx + dir * 0.08, wy, wz], [wx + dir * 0.08, wy, z1 - 0.08]);
    guard(k, [wx, wy, wz - 0.08], [back, y1, wz - 0.08]);
  } else {
    k.solidQuad([front, y0, z0], [front, y0, z1], slope[2], slope[3]);
    k.solidPrism([[front, z0], [back, z0], [back, z1], [front, z1]], -3, y0);
  }
  const runs: [number, number][] = cut && k.mid ? [[z0, cut.z - cut.w], [cut.z + cut.w, z1]] : [[z0, z1]];
  for (const [za, zb] of runs) {
    k.polyTo(closure, [[front, -3, za], [front, -3, zb], [front, y0, zb], [front, y0, za]], [dir, 0, 0]);
    k.polyTo(tread, [[front, y0, za], [front, y0, zb], [f, y0, zb], [f, y0, za]], [0, 1, 0]);
    ribs(k, front, za, front, zb, floor, y0, [dir, 0, 0]);
  }
  if (cut) {
    const za = cut.z - cut.w, zb = cut.z + cut.w, rows = Math.round(depth / 0.8), xb = f - dir * (cut.rows * depth) / rows, yt = y0 + (cut.rows * (y1 - y0)) / rows;
    const xd = front - dir * 1.6;
    if (k.lo) {
      const xf = front + dir * 0.1;
      k.polyTo(tunnel, [[xf, -3, za], [xf, -3, zb], [xf, yt, zb], [xf, yt, za]], [dir, 0, 0]);
      k.box(closure, front, y0, za, xb, yt, zb, 'bw', tread);
    } else {
      k.polyTo(tunnel, [[xd, -3, za], [xd, -3, zb], [xd, yt, zb], [xd, yt, za]], [dir, 0, 0]);
      k.polyTo(tread, [[front, yt, za], [front, yt, zb], [xb, yt, zb], [xb, yt, za]], [0, 1, 0]);
      k.polyTo(tunnel, [[front, yt - 0.02, za], [front, yt - 0.02, zb], [xd, yt - 0.02, zb], [xd, yt - 0.02, za]], [0, -1, 0]);
      k.box(closure, front + dir * 0.03, yt - 0.3, za - 0.12, front - dir * 0.3, yt + 0.04, zb + 0.12, '');
      for (const [z, n] of [[za, 1], [zb, -1]]) {
        k.polyTo(rib, [[front, -3, z], [xd, -3, z], [xd, yt, z], [front, yt, z]], [0, 0, n]);
        k.polyTo(closure, [[front, y0, z - n * 0.02], [xb, y0, z - n * 0.02], [xb, yt, z - n * 0.02], [front, yt, z - n * 0.02]], [0, 0, -n]);
        k.box(closure, front + dir * 0.03, -3, z - n * 0.12, front - dir * 0.2, yt - 0.3, z, 'bt');
        pickets(k, [front - dir * 0.08, yt, z], [xb, yt, z], 1);
      }
      pickets(k, [front - dir * 0.08, yt, za], [front - dir * 0.08, yt, zb], 1);
    }
  }
  for (const [z, n] of [[z0, -1], [z1, 1]]) {
    const ex = n > 0 ? wx : back, ey = n > 0 ? wy : y1;
    k.polyTo(closure, [[front, -3, z], [ex, -3, z], [ex, ey, z], [f, y0, z], [front, y0, z]], [0, 0, n]);
    ribs(k, front, z, ex, z, floor, y0, [0, 0, n]);
    k.polyTo(riser, [[f, y0 - 0.35, z + n * 0.03], [ex, ey - 0.35, z + n * 0.03], [ex, ey + 0.05, z + n * 0.03], [f, y0 + 0.05, z + n * 0.03]], [0, 0, n]);
  }
  if (k.lo) { for (const q of far) k.polyTo(seats, q, [dir * 0.4, 1, 0]); return; }
  const n = Math.round(depth / k.pick(0.8, 1.6, 4)), d = depth / n, r = (y1 - y0) / n, W = (z1 - z0) / segs, A = 0.65;
  const X = (i: number) => f - dir * i * d;
  const step = (m: Mat, xa: number, xb: number, y: number, h: number, za: number, zb: number) => {
    k.polyTo(m, [[xa, y, za], [xa, y, zb], [xb, y, zb], [xb, y, za]], [0, 1, 0]);
    k.polyTo(riser, [[xb, y, za], [xb, y, zb], [xb, y + h, zb], [xb, y + h, za]], [dir, 0, 0]);
  };
  for (let i = 0; i < n; i++) {
    const x = X(i), xb = X(i + 1), y = y0 + i * r;
    const open = cut && i * depth / n < (cut.rows * depth) / Math.round(depth / 0.8) - 0.01;
    const end = well && (i + 1) * d > well.d + 0.01 ? wz : z1;
    if (well && end < z1 && i * d < well.d - 0.01) step(tread, x, wx, y, r, wz, z1);
    for (const [za, zb] of open ? runs : [[z0, end]]) step(tread, x, xb, y, r, za, zb);
    const sf = xb + dir * 0.42, sb = xb + dir * 0.12;
    for (let j = 0; j < segs; j++) {
      const za = z0 + W * j + A, zb = Math.min(z0 + W * (j + 1) - A, end < z1 ? end - 0.4 : z1);
      const parts = open && cut && cut.z > za && cut.z < zb ? [[za, cut.z - cut.w - 0.15], [cut.z + cut.w + 0.15, zb]] : [[za, zb]];
      for (const [p, q] of parts) {
        k.polyTo(alu, [[sf, y + 0.24, p], [sf, y + 0.24, q], [sf, y + 0.42, q], [sf, y + 0.42, p]], [dir, 0, 0]);
        k.polyTo(alu, [[sf, y + 0.42, p], [sf, y + 0.42, q], [sb, y + 0.42, q], [sb, y + 0.42, p]], [0, 1, 0]);
      }
    }
    if (k.hi) for (let j = 1; j < segs; j++) {
      const za = z0 + W * j - A + 0.05, zb = za + 2 * A - 0.1, xm = (x + xb) / 2, ym = y + r / 2;
      k.polyTo(aisle, [[xm, ym, za], [xm, ym, zb], [xb, ym, zb], [xb, ym, za]], [0, 1, 0]);
      k.polyTo(riser, [[xm, y, za], [xm, y, zb], [xm, ym, zb], [xm, ym, za]], [dir, 0, 0]);
    }
  }
  for (let j = 1; j < segs; j++) {
    const z = z0 + W * j;
    if (k.hi) {
      for (let i = 1; i + 3 <= n; i += 4) {
        const a: V3 = [X(i + 0.5), y0 + i * r, z], b: V3 = [X(i + 3.5), y0 + (i + 3) * r, z];
        k.beam(railM, [a[0], a[1] + 0.9, z], [b[0], b[1] + 0.9, z], 0.05);
        for (const p of [a, b]) bar(k, railM, p, [p[0], p[1] + 0.9, z], 0.06);
      }
    } else k.polyTo(riser, [[f, y0 + 0.45, z - A], [f, y0 + 0.45, z + A], [back, y1 + 0.45, z + A], [back, y1 + 0.45, z - A]], [dir * 0.4, 1, 0]);
  }
  if (k.hi && dir > 0) for (let j = 0; j < segs; j++) if (j !== 3) guard(k, [back, y1, z0 + W * j + A], [back, y1, z0 + W * (j + 1) - A]);
  for (const [za, zb] of runs) (cut ? pickets : guard)(k, [front - dir * 0.08, y0, cut && za === z0 ? za + 1.6 : za], [front - dir * 0.08, y0, cut && zb === z1 ? zb - 1.6 : zb]);
  for (const z of [z0 + 0.08, z1 - 0.08]) { guard(k, [front, y0, z], [f, y0, z]); (cut ? pickets : guard)(k, [f, y0, z], z > z0 + 1 ? [wx, wy, z] : [back, y1, z]); }
}

function ramp(k: Kit, front: number, z0: number, y: number, g: number, dir: number) {
  const xa = front, xb = front + 1.6, z1 = z0 + 1.6 * dir, z2 = z0 + 12 * dir, ze = z0 + 0.08 * dir;
  k.box(closure, xa, -3, z0, xb, y, z1, k.lo ? (dir > 0 ? 'bws' : 'bwn') : 'bw', tread);
  k.solidPrism([[xa, z0], [xb, z0], [xb, z1], [xa, z1]], -3, y);
  const q: V3[] = [[xa, y, z1], [xb, y, z1], [xb, g, z2], [xa, g, z2]];
  k.polyTo(tread, q, [0, 1, 0.2 * dir]); k.solidQuad(q[0], q[1], q[2], q[3]);
  k.polyTo(closure, [[xb, -3, z1], [xb, -3, z2], [xb, g, z2], [xb, y, z1]], [1, 0, 0]);
  const xr = xb - 0.08;
  guard(k, [xa - 0.08, y, ze], [xr, y, ze]); guard(k, [xr, y, ze], [xr, y, z1]); guard(k, [xr, y, z1], [xr, g, z2]);
}

function stair(k: Kit, x: number, z: number, nx: number, nz: number, w: number, len: number, open: number[] = [-1, 1], inset = 0, land = 1.3) {
  k.face(x, z, nx, nz, () => {
    const a = -w / 2, b = w / 2, foot = Math.min(k.terrain(a, len), k.terrain(b, len)) + 0.03;
    const run = (len - land) / 2, ym = (DECK + foot) / 2;
    const P: [number, number][] = land ? [[0, DECK], [run, ym], [run + land, ym], [len, foot]] : [[0, DECK], [len, foot]];
    const top = (m: Mat, za: number, ya: number, zb: number, yb: number) => k.polyTo(m, [[a, ya, za], [b, ya, za], [b, yb, zb], [a, yb, zb]], [0, 1, 0.3]);
    const face = (m: Mat, z0: number, y0: number, y1: number) => k.polyTo(m, [[a, y0, z0], [b, y0, z0], [b, y1, z0], [a, y1, z0]], [0, 0, 1]);
    for (let i = 0; i < P.length - 1; i++) {
      const [za, ya] = P[i], [zb, yb] = P[i + 1];
      k.ramp(a, b, za, zb, ya, yb);
      if (k.lo) { if (!i) top(stepTop, 0, DECK, len, foot); }
      else if (ya === yb) top(stepTop, za, ya, zb, yb);
      else {
        const n = Math.round((ya - yb) / k.pick(0.17, 0.5, 1)), r = (ya - yb) / n, t = (zb - za) / n;
        for (let j = 0; j < n; j++) {
          const z0 = za + j * t, y = ya - (j + 1) * r;
          face(stepRiser, z0, y, y + r);
          top(stepTop, z0, y, z0 + t, y);
          if (k.hi) top(nosing, z0 + t - 0.04, y + 0.008, z0 + t, y + 0.008);
        }
      }
      for (const sd of [-1, 1]) {
        const u = sd * (w / 2);
        if (open.includes(sd) && zb > inset) {
          const z0 = Math.max(za, inset), y0 = ya + ((yb - ya) * (z0 - za)) / (zb - za);
          if (k.mid) k.polyTo(closure, [[u, -3, z0], [u, -3, zb], [u, yb, zb], [u, y0, z0]], [sd, 0, 0]);
          else if (!i) k.polyTo(closure, [[u, -3, z0], [u, -3, len], [u, foot, len], [u, y0, z0]], [sd, 0, 0]);
          k.solidQuad([u, -3, z0], [u, -3, zb], [u, yb, zb], [u, y0, z0]);
          if (k.hi) k.polyTo(steel, [[u + sd * 0.03, y0 - 0.3, z0], [u + sd * 0.03, yb - 0.3, zb], [u + sd * 0.03, yb + 0.08, zb], [u + sd * 0.03, y0 + 0.08, z0]], [sd, 0, 0]);
        }
        const v = u - sd * 0.1;
        if (k.hi || open.includes(sd)) guard(k, [v, ya, za], [v, yb, zb], 1);
      }
      if (w > 3.2 && k.hi) guard(k, [0, ya, za], [0, yb, zb], 0.95);
    }
    if (k.mid) face(stepRiser, len, foot - 0.5, foot);
  });
}

function pergola(k: Kit, x0: number, x1: number, z0: number, z1: number, y: number, rows: number[], gap: number, deep = 0.28) {
  const flat = (m: Mat, a: number, b: number, c: number, d: number, h: number) => k.quad2(m, [a, h, d], [b, h, d], [b, h, c], [a, h, c]);
  if (k.lo) k.box(steel, x0, y - 0.5, z0 - 0.2, x1, y + deep / 2, z1 + 0.2, 'tb');
  for (const z of rows) {
    if (k.lo) flat(steel, x0, x1, z - 0.25, z + 0.25, y - 0.25);
    else k.box(steel, x0, y - 0.5, z - 0.16, x1, y, z + 0.16, k.hi ? '' : 'ew');
  }
  const n = Math.max(1, Math.round((x1 - x0) / k.pick(gap, gap * 2, gap * 4)));
  for (let i = 0; i <= n; i++) {
    const x = x0 + 0.1 + ((x1 - x0 - 0.2) * i) / n, edge = i === 0 || i === n;
    const w = deep > 0.3 ? k.pick(0.3, 0.55, 0.9) : 0.1, m = edge ? steel : deep > 0.3 ? louver : purlin;
    if (k.lo) flat(m === louver ? steel : m, x - Math.max(w, 0.2), x + Math.max(w, 0.2), z0 - 0.2, z1 + 0.2, y + deep / 2);
    else k.box(m, x - w, y, z0 - 0.2, x + w, y + deep, z1 + 0.2, k.hi ? '' : 'ns');
  }
}

function stack(k: Kit, u: number, g: number) {
  const w = 1.3;
  k.relief(dark, u - w - 0.2, g + 0.6, u + w + 0.2, TOP - 0.7, 0.08);
  glaze(k, glass, mullion, u - w, g + 0.8, u + w, DECK - 0.4, 0.87, 1.6, 0.1);
  glaze(k, glass, mullion, u - w, DECK + 0.4, u + w, TOP - 0.9, 0.87, 1.6, 0.1);
  if (k.mid) k.panel(purlin, u - w, DECK - 0.3, u + w, DECK + 0.3, 0.11);
}

function endWall(k: Kit, e: Edge, g: number) {
  k.on(e, () => {
    strip(k, dark, 0, e.len, TOP - 0.3, TOP + 0.25, 0.1);
    if (e.len < 8) return;
    const used: number[] = [];
    for (const f of e.len > 12 && e.side === 'W' ? [0.3, 0.72] : [0.5]) {
      const u = [f, f - 0.15, f + 0.15, 0.25, 0.75].map((t) => e.len * t).find((t) => t > 2 && t < e.len - 2 && e.clear(t, 2.6, 1.2) && used.every((v) => Math.abs(v - t) > 4));
      if (u !== undefined) { stack(k, u, g); used.push(u); }
    }
  });
}

function entry(k: Kit, e: Edge, ground: number) {
  const c = e.len / 2, F = 5.5, IN = 0.85, OUT = 4.95, CY = ground + 3.3, G1 = TOP - 0.6, T = TOP + 1, D = 0.25;
  k.on(e, () => {
    for (const [a, b] of [[0, c - F], [c + F, e.len]]) strip(k, dark, a, b, TOP - 0.3, TOP + 0.15, 0.1);
    k.box(surround, c - F, CY, -1.5, c + F, T, D, '');
    const legs = [[c - F, c - OUT], [c - IN, c + IN], [c + OUT, c + F]];
    for (const [a, b] of legs) k.relief(surround, a, -3, b, CY, D);
    for (const sd of [-1, 1]) {
      const a = Math.min(c + sd * IN, c + sd * OUT), b = Math.max(c + sd * IN, c + sd * OUT);
      glaze(k, lobby, mullion, a, CY + 0.25, b, G1, (b - a) / 4, 1.5, D + 0.02);
      k.panel(lobby, a, -3, b, 0, 0.02);
      glaze(k, lobby, mullion, a, 0, b, CY, (b - a) / 4, 10, 0.03);
      if (k.mid) for (const u of [c + sd * 0.5, c + sd * 5.22]) k.beam(railM, [u, CY + 1.5, D], [u, CY + 0.2, 2], 0.06);
    }
    if (k.lo) return;
    k.box(dark, c - F - 0.5, CY, 0, c + F + 0.5, CY + 0.22, 2.2, 'n');
    k.panel(joint, c - 0.18, CY + 0.2, c + 0.18, G1, D + 0.03);
    if (k.hi) for (let y = CY + 0.8; y < T - 0.2; y += 0.62) {
      for (const [a, b] of y < G1 ? legs : [[c - F, c + F]]) k.panel(joint, a, y, b, y + 0.035, D + 0.015);
    }
    k.light([c, CY - 0.3, 1.5]);
    k.sign({ text: 'DEMIRJIAN PARK', fg: 0xf2f2f0, font: 'italic', glow: 0.6 }, c, TOP + 0.4, 6.6, 0.8, D + 0.06);
    k.sign({ text: 'SOCCER AND TRACK & FIELD', fg: 0xf2f2f0, font: 'italic', glow: 0.6 }, c, TOP - 0.18, 4.4, 0.34, D + 0.06);
  });
}

function upper(k: Kit, e: Edge, reach: number, open = 0) {
  const n = 7, bw = e.len / n, c = e.u(e.a[0], ZC);
  k.on(e, () => {
    const g0 = open && e.dz > 0 ? open : 0, g1 = open && !g0 ? e.len - open : e.len;
    glaze(k, glass, mullion, g0 + 0.3, DECK + 0.15, g1 - 0.3, TOP - 0.6, 1.3, 1.4);
    if (open) {
      const a = g0 ? 0 : g1, b = g0 ? g0 : e.len;
      k.box(dark, a, TOP - 1.6, -0.5, b, TOP - 1.2, 0.15, k.lo ? 'tew' : '');
      glaze(k, glass, mullion, a, TOP - 1.2, b, TOP - 0.6, 1.3, 1, 0.05);
      k.box(glass, a, TOP - 1.2, -0.1, b, TOP - 0.6, 0, k.lo ? 'tbews' : 'tb');
    }
    if (k.mid && e.nx > 0) for (const sd of [-1, 1]) {
      k.beam(steel, [c + sd * 4.7, TOP - 0.8, 0.3], [c + sd * 10.5, DECK + 0.6, 0.3], 0.14);
      k.beam(steel, [c + sd * 10.5, DECK + 0.6, 0.3], [c + sd * 13.2, DECK + 2.2, 0.3], 0.14);
    }
    k.relief(dark, 0, TOP - 0.6, e.len, TOP + 0.15, 0.25);
    if (k.mid) for (let i = 0; i <= n; i++) {
      const u = Math.min(e.len - 0.2, Math.max(0.2, i * bw));
      k.relief(steel, u - 0.18, DECK, u + 0.18, TOP, 0.4);
      if (k.hi && i > 0 && i < n && Math.abs(u - c) > 5 && u > g0 && u < g1 && (e.nx < 0 || Math.abs(u - c) > 14)) {
        k.panel(mullion, u + 1.2, DECK, u + 3.2, DECK + 2.5, 0.12);
        k.panel(lobby, u + 1.3, DECK + 0.2, u + 2.15, DECK + 2.4, 0.14); k.panel(lobby, u + 2.25, DECK + 0.2, u + 3.1, DECK + 2.4, 0.14);
      }
    }
  });
  const s0 = e.a[0], s1 = e.a[0] + e.nx * reach;
  for (const [a, b] of [[ZN, ZC - 4.8], [ZC + 4.8, ZS]]) {
    const m = Math.max(1, Math.round((b - a) / 8.8));
    pergola(k, Math.min(s0, s1), Math.max(s0, s1), a, b, TOP + 0.1, Array.from({ length: m + 1 }, (_, i) => a + 0.2 + ((b - a - 0.4) * i) / m), 1.1);
  }
}

function pressBox(k: Kit) {
  const p0 = ZC - 4.6, p1 = ZC + 4.6, xe = XG + 1.5, xw = XW - 1.2, y0 = TOP + 0.3, y1 = TOP + 4.1;
  k.box(dark, xw, TOP - 0.9, p0, xe, y0, p1, k.lo ? 't' : '');
  k.box(tan, xw + 2.6, y0, p0 + 0.1, xe - 3, y1, p1 - 0.1, k.lo ? 'tbew' : 'tb');
  for (const [a, b, nx] of [[xe, xe - 3, 1], [xw, xw + 2.6, -1]]) {
    k.box(glass, a, y0, p0, b, y1, p1, k.lo ? (nx > 0 ? 'tbw' : 'tbe') : 'tb');
    if (k.lo) continue;
    k.on(wallFace([a, p0], [a, p1], nx, 0), () => glaze(k, glass, mullion, 0, y0, p1 - p0, y1, 1.3, 1.3, 0.03));
    for (const [z, nz] of [[p0, -1], [p1, 1]]) k.on(wallFace([a, z], [b, z], 0, nz), () => glaze(k, glass, mullion, 0, y0, 3, y1, 1.3, 1.3, 0.03));
  }
  k.box(steel, xw - 0.15, y1, p0 - 0.15, xe + 0.15, y1 + 0.35, p1 + 0.15, '', roofM);
  k.face(xe, ZC, 1, 0, () => {
    const b0 = TOP - 0.86, b1 = TOP + 0.26, mid = (b0 + b1) / 2;
    if (k.lo) { k.panel(board, -4.5, b0, 4.5, b1, 0.05); for (const [a, b] of [[-2.85, -2.43], [-2.05, 0.27], [2.45, 2.87]]) k.panel(led, a, mid - 0.25, b, mid + 0.25, 0.1); return; }
    k.panel(frameW, -4.5, b0, 4.5, b1, 0.03);
    k.panel(board, -4.42, b0 + 0.08, 4.42, b1 - 0.08, 0.05);
    const H = 0.72, W = 0.42, y = mid - H / 2;
    digit(k, '2', -2.85, y, W, H); digit(k, '1', 2.45, y, W, H);
    [-2.05, -1.5, -0.7, -0.15].forEach((u, i) => digit(k, '4500'[i], u, y, W, H));
    for (const d of [-0.15, 0.15]) k.panel(led, -0.95, mid + d - 0.05, -0.85, mid + d + 0.05, 0.08);
    for (const u of [-2.25, 2.25]) k.panel(frameW, u - 0.03, b0, u + 0.03, b1, 0.07);
    k.sign({ text: 'ILL', fg: 0xf2f4ff, font: 'bold', glow: 1 }, -3.65, mid, 1.3, 0.8, 0.1);
    k.sign({ text: 'OUT', fg: 0xf2f4ff, font: 'bold', glow: 1 }, 3.65, mid, 1.3, 0.8, 0.1);
    k.sign({ text: 'HALF', fg: 0xf2f4ff, font: 'bold', glow: 1 }, 1.0, mid, 1.1, 0.6, 0.1);
    digit(k, '2', 1.7, mid - 0.27, 0.3, 0.54);
  });
  if (k.hi) for (const [z, nz] of [[p0 + 0.1, -1], [p1 - 0.1, 1]]) k.face((xw + xe) / 2, z, 0, nz, () => {
    for (let u = -4.5; u < 5; u += 1.5) k.panel(surround, u, y0, u + 0.04, y1, 0.02);
    k.panel(steel, 2.5, y0, 3.5, y0 + 2.2, 0.04);
  });
}

export default {
  key: 'athletics_demirjian', name: 'Demirjian Park Stadium', ids: ['osm:way/934117037'], match: /(?!)/,
  ref: [-134.9, 1326.9, -107, 1414.1], absorbs: [[-141, 1360]], view: [1, -0.5], height: 9, range: 1.6, ownCollision: true,
  doors: [{ at: [-124.8, 1414], main: true }],
  build(k, s) {
    block(k, brick, XW, ZN, XE, ZS, DECK, deck);
    k.box(deck, XW, DECK - 0.25, ZN, XE + 0.2, DECK, ZS, 'b');
    const ends: [number, number, number][] = [[XW, 1329.4, ZN], [-126.9, 1326.9, 1329.4], [XW, ZS, 1414]];
    for (const [x, a, b] of ends) {
      block(k, brick, x, a, XE, b, TOP, roofM);
      const sd = s.adopt(sides(x, a, XE, b), 2);
      Object.values(sd).filter((e) => !(b === 1329.4 && e.side !== 'N' && e.side !== 'E') && !(a === 1329.4 && e.side === 'S') && !(a === ZS && e.side === 'N')).forEach((e) => (e.side === 'S' ? entry(k, e, Math.max(0, s.ground(...e.at(e.len / 2, 2)))) : endWall(k, e, Math.max(0, s.ground(...e.at(e.len / 2, 2))))));
    }
    if (k.mid) {
      k.box(unit, -131.5, TOP, 1401.5, -125.5, TOP + 1.3, 1404.5);
      if (k.hi) for (let i = 0; i < 4; i++) for (const z of [1402.3, 1403.7]) k.cyl(tunnel, -130.7 + i * 1.45, TOP + 1.3, z, 0.5, 0.06, 8);
    }

    const ZO = ZN + (ZS - ZN) / 7;
    block(k, dark, XW + 1, ZO, XG, ZS, TOP, roofM);
    k.box(dark, XW + 1, TOP - 0.7, ZN, XG, TOP, ZO, k.lo ? 'nst' : '', roofM);
    k.box(deck, XW + 1, DECK, ZN, XG, DECK + 0.02, ZO, 'bnsew');
    k.on(wallFace([XW + 1, ZO], [XG, ZO], 0, -1), () => glaze(k, glass, mullion, 0.3, DECK + 0.15, XG - XW - 1.3, TOP - 0.8, 1.3, 1.4));
    if (k.mid) for (let x = XW + 4; x < XG - 1; x += 3.2) k.box(steel, x - 0.12, TOP - 1.1, ZN, x + 0.12, TOP - 0.7, ZO, 'tns');
    k.box(dark, XW + 0.6, TOP - 0.2, ZN, XG + 0.4, TOP + 0.1, ZS, k.lo ? 'nsb' : 'ns', roofM);
    upper(k, wallFace([XG, ZN], [XG, ZS], 1, 0), 3.2, 8.8);
    upper(k, wallFace([XW + 1, ZN], [XW + 1, ZS], -1, 0), 3.6, 8.8);
    pressBox(k);

    const CY = 14.2, MT = 18, cx0 = -139.5, cx1 = -118.5, cz0 = ZC - 14, cz1 = ZC + 14, mx = [-133.8, -120.3], mz = [ZC - 13.3, ZC - 4.9, ZC + 4.9, ZC + 13.3];
    pergola(k, cx0, cx1, cz0, cz1, CY, [cz0 + 0.2, ...mz, ZC, cz1 - 0.2].filter((z, i) => k.hi || (i !== 0 && i !== 6)), 1.1, 0.5);
    for (const x of mx) for (const z of mz) {
      const y0 = x > XG ? DECK : TOP;
      if (k.lo && Math.abs(z - ZC) < 6) continue;
      k.cbox(steel, x, y0, z, 0.4, MT - y0, 0.4, 'bt');
      if (!k.mid) continue;
      const t: V3 = [x, MT - 0.3, z], ox = x > -126 ? cx1 : cx0, tie = (p: V3) => (k.hi ? k.beam(dark, t, p, 0.06) : bar(k, dark, t, p, 0.12));
      tie([ox, CY, z]);
      tie([x, CY, z < ZC ? (z < ZC - 6 ? ZC - 9 : ZC) : (z > ZC + 6 ? ZC + 9 : ZC)]);
      if (k.hi) tie([(mx[0] + mx[1]) / 2, CY, z]);
    }

    stand(k, -107.3, XE, 1336.1, 1400.2, 1.2, DECK, 7, 1.3, -0.3, { z: (1336.1 + 1400.2) / 2, w: 1.35, rows: 3 });
    ramp(k, -107.3, 1336.1, 1.2, Math.min(0.8, s.ground(-106.5, 1348)), 1);
    ramp(k, -107.3, 1400.2, 1.2, Math.min(0.8, s.ground(-106.5, 1388)), -1);

    const fl = s.ground(-150, 1360), g = fl + 0.4, GAP0 = 1333.5, GAP1 = 1340.3, NORTH = -141.2, SOUTH = -137.4;
    block(k, closure, NORTH, 1298.5, XW, GAP1, DECK, deck);
    block(k, closure, SOUTH, GAP1, XW, 1400.5, DECK, deck);
    const well = { d: (7 * (SOUTH + 146.6)) / 12, z: 1392.4 }, wx = -146.6 + well.d, sx = -138.3, sz = well.z + 1.8;
    stand(k, -147.6, SOUTH, GAP1, 1400.5, g, DECK, 7, 1.0, fl, undefined, well);
    stand(k, -148.2, NORTH, 1298.5, GAP0, g, DECK, 4, 1.0, fl);
    const pad = (x0: number, z0: number, x1: number, z1: number, skip: string) => { k.box(closure, x0, -3, z0, x1, DECK, z1, 'b' + skip, deck); k.solid(x0, -3, z0, x1, DECK, z1); };
    pad(wx, well.z, sx, sz, 'nwe'); pad(sx, well.z, SOUTH, 1400.5, 'ne');
    stair(k, (wx + sx) / 2, sz, 0, 1, sx - wx, 1400.5 - sz, [], 0, 0);
    const GZ = 1336.9, GW = 1.3, EZ = 1325.5, EW = 1.2;
    pad(-141.8, GAP0, NORTH, GZ - GW, 'ne'); pad(-141.8, GZ + GW, NORTH, GAP1, 'se');
    stair(k, NORTH, GZ, -1, 0, 2 * GW, 6.6, [-1, 1], 0.6, 0);
    stair(k, XW, EZ, 1, 0, 2 * EW, 7.2);
    const ge = s.ground(-133, 1310);
    ribs(k, XW, 1298.5, XW, EZ - EW, ge, DECK, [1, 0, 0]);
    ribs(k, XW, EZ + EW, XW, 1329.4, ge, DECK, [1, 0, 0]);
    ribs(k, NORTH, 1298.5, XW, 1298.5, fl, DECK, [0, 0, -1]);
    ribs(k, sx, 1400.5, XW, 1400.5, fl, DECK, [0, 0, 1]);
    const edges: [V3, V3][] = [
      [[NORTH, DECK, 1298.5], [XW - 0.1, DECK, 1298.5]], [[XW - 0.1, DECK, 1298.5], [XW - 0.1, DECK, EZ - EW]], [[XW - 0.1, DECK, EZ + EW], [XW - 0.1, DECK, 1329.4]],
      [[-141.8, DECK, GAP0], [-141.8, DECK, GZ - GW]], [[-141.8, DECK, GZ + GW], [-141.8, DECK, GAP1]], [[sx, DECK, 1400.5], [XW, DECK, 1400.5]],
      [[sx + 0.08, DECK, sz], [sx + 0.08, DECK, 1400.5]],
    ];
    for (const [a, b] of edges) guard(k, a, b);

    for (const d of s.doors) if (d.main) k.door(d, { w: 2, h: 2.6, y: Math.max(0, s.ground(...d.edge.at(d.edge.len / 2, 2))), trim: steel, leaf: mullion, lamps: false });
    serviceDoors(k, s, dark, steel, () => true, (x, z) => z > ZN - 3 && z < ZS + 1 && x < -100);
  },
} satisfies Model;
