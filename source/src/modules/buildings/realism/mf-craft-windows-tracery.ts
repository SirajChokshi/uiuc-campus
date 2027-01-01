import { SURF, type Surf } from '../mesh.ts';
import { MODE } from '../style.ts';
import { inset } from './facades-mesh.ts';
import { PANE, claim, paint, rowFor, tone, type Box, type P2 } from './mf-craft-windows-core.ts';
import { member, outside, prepare, type Host, type Job, type WindowOpts } from './mf-craft-windows-job.ts';
import type { KitWall, Rect } from './mf-site-kit.ts';

export type Shape = 'rect' | 'arch' | 'segmental' | 'pointed' | 'tudor' | 'round';
export type Pattern = 'bars' | 'y' | 'geometric' | 'perpendicular' | 'fan' | 'spokes' | 'cross' | 'none';

export interface ShapeOpts {
  shape?: Shape;
  rise?: number;
  pattern?: Pattern;
  count?: number;
  cusps?: boolean;
  crossbar?: number;
  blind?: boolean;
  ring?: number;
}
export type TraceryOpts = WindowOpts;
export type OculusOpts = WindowOpts;

export function headOf(shape: Shape, r: Box, rise: number | undefined, n: number): { spring: number; pts: P2[] } {
  const hw = (r.s1 - r.s0) / 2, H = r.y1 - r.y0, cx = r.s0 + hw, half = Math.max(2, Math.round(n / 2)), right: P2[] = [];
  let up: number;
  if (shape === 'pointed' || shape === 'tudor') {
    up = Math.min(H * 0.8, rise ?? (shape === 'tudor' ? hw * 0.45 : hw * 1.35));
    const sp = r.y1 - up;
    if (shape === 'pointed') {
      const R = (hw * hw + up * up) / (2 * hw), A = Math.acos((R - hw) / R);
      for (let i = 0; i <= half; i++) { const t = (A * i) / half; right.push([cx + hw - R + R * Math.cos(t), sp + R * Math.sin(t)]); }
    } else {
      const r1 = Math.min(up * 0.8, hw * 0.5), A = (Math.PI * 55) / 180, ca = Math.cos(A), sa = Math.sin(A);
      const dx = hw - r1 + r1 * ca, dy = up - r1 * sa, R2 = (dx * dx + dy * dy) / (2 * (dx * ca - dy * sa));
      const k = Math.max(1, Math.ceil(half / 2)), m = Math.max(1, half - k);
      for (let i = 0; i <= k; i++) { const t = (A * i) / k; right.push([cx + hw - r1 + r1 * Math.cos(t), sp + r1 * Math.sin(t)]); }
      if (R2 > r1 && R2 < hw * 20) {
        const ox = dx - R2 * ca, oy = r1 * sa - R2 * sa, E = Math.atan2(up - oy, -ox);
        for (let i = 1; i <= m; i++) { const t = A + ((E - A) * i) / m; right.push([cx + ox + R2 * Math.cos(t), sp + oy + R2 * Math.sin(t)]); }
      } else for (let i = 1; i <= m; i++) { const u = i / m; right.push([cx + dx * (1 - u), sp + r1 * sa + dy * u]); }
    }
  } else {
    up = Math.min(H, rise ?? (shape === 'segmental' ? hw * 0.35 : hw));
    const R = (hw * hw + up * up) / (2 * up), A = Math.asin(Math.min(1, hw / R));
    for (let i = 0; i <= half; i++) { const t = A * (1 - i / half); right.push([cx + R * Math.sin(t), r.y1 - R + R * Math.cos(t)]); }
  }
  const spring = r.y1 - up;
  right[0] = [r.s1, spring]; right[right.length - 1] = [cx, r.y1];
  return { spring, pts: [...right, ...right.slice(0, -1).reverse().map(([x, y]): P2 => [2 * cx - x, y])] };
}

function heightAt(pts: P2[], x: number) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    if ((x - a[0]) * (x - b[0]) <= 0) return Math.abs(b[0] - a[0]) < 1e-9 ? Math.max(a[1], b[1]) : a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
  }
  return pts[0][1];
}
const circle = (cx: number, cy: number, rx: number, ry: number, n: number, turn = 0): P2[] => Array.from({ length: n }, (_, i): P2 => { const t = turn + (i / n) * Math.PI * 2; return [cx + Math.cos(t) * rx, cy + Math.sin(t) * ry]; });

function foil(cx: number, cy: number, R: number, k: number, n: number): P2[] {
  return Array.from({ length: n }, (_, i): P2 => {
    const t = Math.PI / 2 + (i / n) * Math.PI * 2, u = (((i / n) * k) % 1) * 2 - 1, d = R * (0.62 + 0.38 * Math.sqrt(Math.max(0, 1 - u * u)));
    return [cx + Math.cos(t) * d, cy + Math.sin(t) * d];
  });
}

function backing(j: Job, out: P2[], o: number) {
  const { P, r } = j;
  if (j.o.blind) { P.use(tone(j.stone ?? j.reveal, 0.72)).poly(out, o, 0.6); return; }
  const row = rowFor(j.host.k.kit, { ...j.glass, w: r.s1 - r.s0, h: r.y1 - r.y0, depth: j.depth, bits: PANE, cols: 1, rows: 1, frameW: 0.04 });
  if (row.id) P.glaze(row, r, j.frame, j.cell, j.storey); else P.use(paint(0x2a3236, SURF.glass));
  P.poly(out, o, 1);
}

export function shaped(j: Job) {
  const { P, r, o } = j, q = P.tier, shape = o.shape ?? 'rect', W = r.s1 - r.s0, H = r.y1 - r.y0, cx = (r.s0 + r.s1) / 2, cy = (r.y0 + r.y1) / 2;
  const round = shape === 'round', n = q === 3 ? (W > 1.5 ? 20 : 14) : q === 2 ? 8 : 4;
  const stony = !!j.stone || !!o.blind || o.pattern === 'y' || o.pattern === 'geometric' || o.pattern === 'perpendicular';
  const barS: Surf = j.stone ?? (stony ? j.reveal : j.frame);
  const pattern: Pattern = o.pattern ?? (round ? 'spokes' : 'bars');

  if (q === 0 || (j.flat && q < 2 && !o.blind && (round || shape === 'arch' || shape === 'pointed'))) {
    if (o.blind) { if (q) P.use(tone(barS, 0.8)).poly(round ? circle(cx, cy, W / 2, H / 2, 8) : [[r.s0, r.y0], [r.s1, r.y0], ...headOf(shape, r, o.rise, 6).pts], 0.015); return; }
    const mode = round ? MODE.round : shape === 'pointed' ? MODE.pointed : shape === 'rect' || shape === 'tudor' || shape === 'segmental' ? MODE.punched : MODE.arched;
    const row = rowFor(j.host.k.kit, { ...j.glass, frame: barS.c, mode, w: W, h: H, depth: Math.min(0.3, j.depth), bits: 0, cols: round ? 2 : o.count ?? (stony ? Math.max(2, Math.round(W / 0.65)) : Math.max(1, Math.round(W / 0.8))), rows: stony ? 3 : 2, frameW: stony ? 0.1 : 0.05, trim: j.reveal.c });
    if (row.id) P.glaze(row, r, j.wall, j.cell, j.storey).front(r.s0, r.s1, r.y0, r.y1, 0.015);
    return;
  }

  const sp = j.flat || j.refit || round ? 0 : o.splay ?? 0, box: Box = { s0: r.s0 - sp, s1: r.s1 + sp, y0: r.y0, y1: r.y1 + sp };
  let out: P2[], head: P2[] = [], spring = r.y0;
  if (round) out = circle(cx, cy, W / 2, H / 2, n + 2);
  else if (shape === 'rect') { head = [[r.s1, r.y1], [cx, r.y1], [r.s0, r.y1]]; spring = r.y1; out = [[r.s0, r.y0], [r.s1, r.y0], ...head]; }
  else { ({ spring, pts: head } = headOf(shape, r, o.rise, n)); out = spring - r.y0 > 0.01 ? [[r.s0, r.y0], [r.s1, r.y0], ...head] : head; }
  const wide = sp ? inset(out, -sp) : out;
  const mouth = sp ? wide.map(([a, b]): P2 => [Math.max(box.s0, Math.min(box.s1, a)), Math.max(r.y0, Math.min(box.y1, b))]) : out;
  if (sp && shape !== 'rect') { const i = out.length - head.length; mouth[i] = [box.s1, spring]; mouth[out.length - 1] = [box.s0, spring]; mouth[i + (head.length - 1) / 2] = [cx, box.y1]; }
  const g = j.g, f = j.flat ? g + 0.02 : stony ? Math.max(j.f, g + Math.min(0.14, j.depth * 0.6)) : j.f;

  if (!j.flat) {
    P.wall(j.wall);
    if (round) {
      const N = out.length, box = out.map(([x, y]): P2 => { const dx = (x - cx) / (W / 2), dy = (y - cy) / (H / 2), k = 1 / Math.max(Math.abs(dx), Math.abs(dy)); return [cx + (dx * k * W) / 2, cy + (dy * k * H) / 2]; });
      for (let i = 0; i < N; i++) {
        const a = out[i], b = out[(i + 1) % N], A = box[i], B = box[(i + 1) % N];
        P.quad([a[0], a[1], 0, A[0], A[1], 0, B[0], B[1], 0, b[0], b[1], 0], 0, 0, 1);
        if (Math.abs(A[0] - B[0]) > 1e-6 && Math.abs(A[1] - B[1]) > 1e-6) P.poly([A, [(A[0] + B[0]) / 2 > cx ? r.s1 : r.s0, (A[1] + B[1]) / 2 > cy ? r.y1 : r.y0], B], 0);
      }
    } else if (shape !== 'rect') {
      const m = (head.length - 1) / 2, H2 = mouth.slice(out.length - head.length);
      for (let i = 0; i < head.length - 1; i++) {
        const c: P2 = [i < m ? box.s1 : box.s0, box.y1];
        P.poly([H2[i], c, H2[i + 1]], 0);
      }
    }
    const shut = Math.max(0.45, 0.75 - j.depth * 0.6);
    P.use(j.reveal);
    if (sp) { const k = -Math.min(j.depth * 0.5, sp * 1.2); P.loop(mouth, 0, out, k, true, 0.95, 0.8); P.loop(out, k, out, g, true, 0.8, shut); }
    else P.loop(out, 0, out, g, true, 0.9, shut);
  }
  backing(j, out, g);

  const use = () => (stony ? P.use(barS) : member(j));
  const fw = stony ? (o.frameW ?? Math.min(0.08, W * 0.06)) : j.fw, bw = o.mullion ?? (stony ? Math.max(0.06, Math.min(0.13, W / 22)) : 0.04);
  const ao = stony ? 0.97 : j.ao;
  use();
  if (q === 3 || (q === 2 && !stony)) {
    const inner = inset(out, fw);
    P.loop(out, f, inner, f, true, ao, ao);
    if (q === 3 && !j.flat) P.loop(inner, f, inner, g, true, ao * 0.8, ao * 0.55);
  }
  const bar = (path: P2[], w = bw, closed = false) => P.stroke(path, q === 3 ? w * 1.15 : w, f - 0.004, g, ao, closed, q === 3 && w >= bw * 0.65);
  const seg = q === 3 ? 5 : q === 2 ? 2 : 1;

  if (round) {
    const rx = W / 2 - fw * 0.5, ry = H / 2 - fw * 0.5, k = o.count ?? (pattern === 'cross' ? 4 : 8), hub = pattern === 'cross' ? 0 : 0.28;
    if (pattern === 'geometric') {
      bar(circle(cx, cy, rx * 0.3, ry * 0.3, seg * 2), bw, true);
      for (let i = 0; i < k; i++) {
        const t = (i / k) * Math.PI * 2, d = 0.64, s = Math.min(0.34, Math.sin(Math.PI / k) * d);
        bar(circle(cx + Math.cos(t) * rx * d, cy + Math.sin(t) * ry * d, rx * s, ry * s, seg * 2), bw * 0.8, true);
      }
    } else if (pattern !== 'none') {
      if (hub && q >= 1) bar(circle(cx, cy, rx * hub, ry * hub, seg * 2), bw, true);
      for (let i = 0; i < k; i++) {
        const t = Math.PI / 2 + (i / k) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
        bar([[cx + c * rx * hub, cy + s * ry * hub], [cx + c * rx, cy + s * ry]], bw);
      }
    }
  } else {
    const a = r.s0 + fw * 0.5, b = r.s1 - fw * 0.5, lo = r.y0 + fw * 0.5;
    const k = Math.max(1, o.count ?? (typeof o.lights === 'number' ? o.lights : pattern === 'fan' ? 5 : pattern === 'bars' ? Math.max(1, Math.round(W / 0.8)) : Math.max(2, Math.round(W / 0.65))));
    const p = (b - a) / k, X = (i: number) => a + i * p;
    const top = (x: number) => heightAt(head, x) - fw * 0.4;
    const pointed = shape === 'pointed' || shape === 'tudor' || shape === 'rect';
    const lancet = (x0: number, x1: number, y: number, kind: Shape = pointed ? 'pointed' : 'arch'): P2[] => headOf(kind, { s0: x0, s1: x1, y0: y - 10, y1: y + (kind === 'pointed' ? (x1 - x0) * 0.7 : (x1 - x0) / 2) }, undefined, seg * 2).pts.reverse();
    const cusp = (x0: number, x1: number, y: number) => {
      if (!o.cusps || q < 3 || x1 - x0 < 0.3) return;
      const w = x1 - x0, h = pointed ? 1 : 0.8;
      for (const d of [-1, 1]) {
        const at = (u: number, v: number): P2 => [(d > 0 ? x1 : x0) - d * w * u, y + w * v * h];
        P.poly([at(0, 0), at(0.2, 0.2), at(0.1, 0.4), at(0.02, 0.22)], f - 0.015, ao);
      }
    };
    switch (pattern) {
      case 'bars':
        for (let i = 1; i < k; i++) bar([[X(i), lo], [X(i), top(X(i))]]);
        for (let i = 1; i < (o.grid?.[1] ?? 1); i++) { const y = lo + ((spring - lo) * i) / o.grid![1]; bar([[a, y], [b, y]], bw * 0.7); }
        break;
      case 'fan': {
        const y = Math.max(spring, lo);
        if (y - lo > 0.1) {
          bar([[a, y], [b, y]]);
          const [c, rows] = o.grid ?? [Math.max(1, Math.round(W / 0.8)), 1];
          for (let i = 1; i < c; i++) { const x = a + ((b - a) * i) / c; bar([[x, lo], [x, y]], bw * 0.8); }
          for (let i = 1; i < rows; i++) { const v = lo + ((y - lo) * i) / rows; bar([[a, v], [b, v]], bw * 0.8); }
        }
        const hub = (b - a) * 0.14;
        bar(headOf('arch', { s0: cx - hub, s1: cx + hub, y0: y, y1: y + hub }, hub, seg * 2).pts, bw * 0.8);
        for (let i = 1; i < k; i++) {
          const t = (i / k) * Math.PI, c = Math.cos(t), s = Math.sin(t);
          let d = hub;
          while (d < W + H && y + s * d < top(cx + c * d) && Math.abs(c * d) < (b - a) / 2) d += 0.02;
          bar([[cx + c * hub, y + s * hub], [cx + c * d, y + s * d]], bw * 0.8);
        }
        break;
      }
      case 'y':
      {
        const y0 = shape === 'rect' ? Math.max(lo + 0.2, r.y1 - W * 0.6) : Math.max(lo, spring - p * 0.15), up = Math.max(0.2, r.y1 - y0);
        for (let i = 1; i < k; i++) {
          bar([[X(i), lo], [X(i), y0]]);
          for (const d of [-1, 1]) {
            const span = Math.min(p * 1.5, (b - a) * 0.75), path: P2[] = [[X(i), y0]], N = seg * 2 + 2;
            for (let s = 1; s <= N; s++) {
              const u = (s / N) * 1.3, x = X(i) + d * span * u * u * 0.75, y = y0 + up * u;
              if (x <= a || x >= b || y >= top(x)) { const c = Math.max(a, Math.min(b, x)); path.push([c, Math.min(y, top(c) + 0.01)]); break; }
              path.push([x, y]);
            }
            bar(path, bw * 0.85);
          }
        }
        break;
      }
      case 'geometric': {
        const y = Math.max(lo + 0.2, shape === 'rect' ? r.y1 - W * 0.6 - p * 0.5 : spring - p * 0.1);
        for (let i = 1; i < k; i++) bar([[X(i), lo], [X(i), y]]);
        if (q >= 2) for (let i = 0; i < k; i++) { bar(lancet(X(i), X(i + 1), y), bw * 0.85); cusp(X(i), X(i + 1), y); }
        const apex = y + p * (pointed ? 0.7 : 0.5), room = r.y1 - fw - apex;
        let R = 0, Y = apex;
        for (let c = 0.05; c < (b - a) / 2; c += 0.01) {
          const yc = apex - p * 0.12 + c;
          let fits = yc + c < r.y1 - fw * 0.5;
          for (let s = 0; fits && s <= 8; s++) { const t = (s / 8) * Math.PI; fits = yc + Math.sin(t) * c <= top(cx + Math.cos(t) * c) + 0.01; }
          if (fits) { R = c; Y = yc; } else if (R) break;
        }
        if (R > 0.08 && room > 0.1) {
          bar(circle(cx, Y, R, R, seg * 3), bw * 0.9, true);
          if (q >= 2 && R > 0.18) bar(q === 3 ? foil(cx, Y, R * 0.86, k > 2 ? 5 : 4, 30) : circle(cx, Y, R * 0.5, R * 0.5, 8), bw * 0.6, true);
          if (k >= 4 && q >= 2) for (const d of [-1, 1]) {
            const x = cx + d * p, s = Math.min(R * 0.5, p * 0.42), yc = apex + s * 0.8;
            if (yc + s < top(x + d * s * 0.7)) bar(circle(x + d * p * 0.15, yc, s, s, seg * 2), bw * 0.7, true);
          }
        }
        break;
      }
      case 'perpendicular': {
        for (let i = 1; i < k; i++) bar([[X(i), lo], [X(i), top(X(i))]]);
        const line = shape === 'rect' ? r.y1 - fw : spring;
        if (shape !== 'rect' && line - lo > 0.2) bar([[a, line], [b, line]], bw);
        if (q >= 2) for (let i = 0; i < k; i++) {
          bar(lancet(X(i), X(i + 1), line - p * 0.7), bw * 0.7);
          cusp(X(i), X(i + 1), line - p * 0.7);
          const m = X(i) + p / 2;
          if (top(m) - line > p * 0.6) bar([[m, line], [m, top(m)]], bw * 0.7);
        }
        break;
      }
      case 'spokes': case 'cross': case 'none': break;
      default: { const never: never = pattern; return never; }
    }
    if (o.crossbar && r.y0 + o.crossbar < spring) {
      const y = r.y0 + o.crossbar;
      bar([[a, y], [b, y]], bw * 1.1);
      if (stony && q >= 2 && pattern !== 'bars') for (let i = 0; i < k; i++) bar(lancet(X(i), X(i + 1), y - p * 0.7), bw * 0.7);
    }
  }

  if (o.ring && q >= 2 && !j.refit) {
    const w = o.ring, path = round ? out : spring - r.y0 > 0.01 ? [mouth[1], ...mouth.slice(2), mouth[0]] : mouth;
    P.use(o.trim !== undefined ? j.trim : j.stone ?? barS);
    const outer = inset(path, -w, round);
    P.loop(outer, 0.03, path, 0.03, true, 1, 1, round);
    if (q === 3) { P.loop(outer, 0.03, outer, 0, false, 0.9, 0.7, round); P.loop(path, 0.03, path, 0, true, 0.9, 0.8, round); }
  }
  if (!round && !j.refit && (o.sill || (o.sill === undefined && !o.blind))) outside({ ...j, o: { ...o, casing: 0 } });
}

export function tracery(h: KitWall | Host, at: Rect & { o?: number }, o: TraceryOpts = {}): boolean {
  const opts: WindowOpts = { shape: 'pointed', pattern: o.shape === 'rect' || o.shape === 'tudor' ? 'perpendicular' : 'geometric', stone: true, cusps: true, depth: o.blind ? 0.12 : 0.3, ...(o.blind ? { splay: 0.05 } : {}), ...o };
  return prepare(h, at, opts, (j) => { const from = j.P.m.ni; shaped(j); claim(j.P.m, from); });
}

export function oculus(h: KitWall | Host, s: number, y: number, radius: number, o: OculusOpts & { ry?: number } = {}): boolean {
  const ry = o.ry ?? radius, opts: WindowOpts = { pattern: 'spokes', count: 8, ring: Math.min(0.14, radius * 0.3), ...o, shape: 'round' };
  return prepare(h, { s0: s - radius, s1: s + radius, y0: y - ry, y1: y + ry }, opts, (j) => { const from = j.P.m.ni; shaped(j); claim(j.P.m, from); });
}
