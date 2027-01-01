import type { Surf } from '../mesh.ts';
import { carved, ccw, clamp, curve, dims, mix, piece, spline, trimOf, type Chisel, type CraftOpts, type P2, type P3, type Target } from './mf-craft-ornament-core.ts';

function block(g: Chisel, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, top = true, under = true) {
  g.facet([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
  g.facet([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0.9);
  g.facet([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 0.95);
  g.facet([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], 0.95);
  if (top) g.facet([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
  if (under) g.facet([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 0.7);
}

function frustum(g: Chisel, cz: number, a: number, b: number, y0: number, y1: number, az = a, bz = b) {
  const C = (hx: number, hz: number, y: number): P3[] => [[-hx, y, cz + hz], [hx, y, cz + hz], [hx, y, cz - hz], [-hx, y, cz - hz]];
  const A = C(a, az, y0), B = C(b, bz, y1), k = b > a ? 0.75 : 1;
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; if (b < 1e-4) g.facet(A[i], A[j], B[i], undefined, k); else g.facet(A[i], A[j], B[j], B[i], k); }
  return B;
}
const lid = (g: Chisel, B: P3[]) => g.facet(B[0], B[1], B[2], B[3]);

export interface RakeOpts extends CraftOpts {
  kind?: 'board' | 'moulded' | 'barge' | 'coping';
  h?: number;
  d?: number;
  returns?: number;
  apex?: number;
}

export function gableTrim(w: Target, s0: number, s1: number, y: number, rise: number, o?: RakeOpts) {
  const kind = o?.kind ?? 'board', L = s1 - s0, ax = L * (o?.apex ?? 0.5);
  const h = o?.h ?? (kind === 'barge' ? 0.26 : kind === 'coping' ? 0.16 : kind === 'moulded' ? 0.24 : 0.18);
  const d = o?.d ?? (kind === 'coping' ? 0.05 : 0.3), ret = o?.returns ?? (kind === 'coping' || kind === 'barge' ? 0 : clamp(L * 0.1, 0.4, 0.9));
  return piece(w, `rake${dims(L, rise)}`, s0, y, [-d, L + d, -h * 2, rise + h, d + 0.05], o, kind === 'coping' ? carved(trimOf(w, o)) : trimOf(w, o), (g) => {
    const ext = kind === 'coping' ? 0.04 : d * 0.8;
    const sl = rise / ax, sr = rise / (L - ax), kl = Math.hypot(1, sl), kr = Math.hypot(1, sr);
    const line = (v: number): P2[] => {
      const mx = ax + (v * (kl - kr)) / (sl + sr);
      return [[-ext, -ext * sl - v * kl], [mx, rise - (mx - ax) * sl - v * kl], [L + ext, -ext * sr - v * kr]];
    };
    const back = kind === 'coping' ? -0.35 : 0;
    const strip = (v0: number, v1: number, z: number, z0 = back, top = true) => {
      const A = line(v0), B = line(v1);
      for (let i = 0; i < 2; i++) {
        const p = (q: P2, zz: number): P3 => [q[0], q[1], zz];
        g.facet(p(B[i], z), p(B[i + 1], z), p(A[i + 1], z), p(A[i], z));
        if (g.lv > 2) continue;
        g.facet(p(B[i], z0), p(B[i + 1], z0), p(B[i + 1], z), p(B[i], z), 0.6, 0.8);
        if (top) g.facet(p(A[i], z), p(A[i + 1], z), p(A[i + 1], z0), p(A[i], z0));
        if (z0 > 0.01 || kind === 'coping') g.facet(p(B[i + 1], z0), p(B[i], z0), p(A[i], z0), p(A[i + 1], z0), 0.85);
      }
      if (g.lv < 3) {
        g.facet([-ext, B[0][1], z0], [-ext, B[0][1], z], [-ext, A[0][1], z], [-ext, A[0][1], z0], 0.9);
        g.facet([L + ext, B[2][1], z], [L + ext, B[2][1], z0], [L + ext, A[2][1], z0], [L + ext, A[2][1], z], 0.9);
      }
    };
    const t = 0.035;
    const soffit = (v: number) => { const B = line(v); for (let i = 0; i < 2; i++) g.facet([B[i][0], B[i][1], 0], [B[i + 1][0], B[i + 1][1], 0], [B[i + 1][0], B[i + 1][1], d - t], [B[i][0], B[i][1], d - t], 0.6, 0.75); };
    switch (kind) {
      case 'board':
        if (g.lv > 1) strip(0, h, d);
        else { strip(0, h, d, g.lv ? back : d - t); strip(-0.01, h * 0.3, d + 0.025, d, true); if (!g.lv) soffit(h * 0.8); }
        break;
      case 'moulded':
        strip(0, h, d - 0.05);
        if (g.lv < 2) { strip(0, h * 0.45, d - 0.02, d - 0.05, false); strip(-0.01, h * 0.2, d + 0.02, d - 0.05); if (!g.lv) strip(h * 0.82, h * 0.95, d - 0.03, d - 0.05); }
        break;
      case 'coping':
        strip(-h * 0.6, h * 0.4, d);
        if (g.lv === 0) strip(h * 0.4, h * 0.7, d * 0.5, 0, false);
        break;
      case 'barge': {
        strip(0, g.lv > 0 ? h : h * 0.55, d, g.lv > 1 ? back : d - t);
        if (g.lv > 1) break;
        if (g.lv === 0) {
          soffit(0.02);
          const A = line(h * 0.5);
          for (let i = 0; i < 2; i++) {
            const a = A[i], b = A[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = clamp(Math.round(len / 0.32), 2, 40), ang = Math.atan2(b[1] - a[1], b[0] - a[0]), p = len / n;
            g.within(a[0], a[1], ang, 1, () => {
              for (let j = 0; j < n; j++) {
                const P: P2[] = [...curve(4, (u) => [j * p + u * p, -Math.sin(u * Math.PI) * h * 0.5]), [j * p + p, 0.01], [j * p, 0.01]];
                g.cut(P, d - t, d, 0, true);
                g.tone(0.35).fill(curve(5, (u) => [(j + 0.5) * p + Math.cos(u * 6.283) * 0.03, -h * 0.12 + Math.sin(u * 6.283) * 0.03]).slice(0, 5), d + 0.003);
                g.tone(1);
              }
            });
          }
        }
        const top = rise - h * kl;
        g.cut([[ax, top - h * 2.6], [ax + 0.06, top - h * 1.6], [ax + 0.04, top + 0.05], [ax - 0.04, top + 0.05], [ax - 0.06, top - h * 1.6]], d - t, d + 0.01, 0.004);
        break;
      }
      default: { const never: never = kind; return never; }
    }
    if (ret > 0 && g.lv < 3) for (const k of [0, 1]) {
      const foot = line(h)[k ? 2 : 0][1], x0 = k ? L - ret : -ext, x1 = k ? L + ext : ret, y0 = foot - h * 0.15, y1 = foot + h * 0.9, z = d - 0.01;
      block(g, x0, x1, y0, y1, 0, z, false);
      const r = h * 0.5;
      g.facet([x0 - 0.02, y1, z + 0.02], [x1 + 0.02, y1, z + 0.02], [x1 + 0.02, y1 + r, 0], [x0 - 0.02, y1 + r, 0]);
      g.facet([x1 + 0.02, y1, z + 0.02], [x1 + 0.02, y1, 0], [x1 + 0.02, y1 + r, 0]);
      g.facet([x0 - 0.02, y1, 0], [x0 - 0.02, y1, z + 0.02], [x0 - 0.02, y1 + r, 0]);
      g.facet([x0 - 0.02, y1, 0], [x1 + 0.02, y1, 0], [x1 + 0.02, y1, z + 0.02], [x0 - 0.02, y1, z + 0.02], 0.7);
    }
  }, 0, true);
}

export interface RafterOpts extends CraftOpts {
  kind?: 'square' | 'cut' | 'shaped';
  pitch?: number;
  d?: number;
  h?: number;
  width?: number;
  slope?: number;
}

export function rafters(w: Target, s0: number, s1: number, y: number, o?: RafterOpts) {
  const kind = o?.kind ?? 'cut', L = s1 - s0, d = o?.d ?? 0.45, h = o?.h ?? 0.16, W = (o?.width ?? 0.07) / 2, sl = o?.slope ?? 0;
  return piece(w, `rafters${dims(L)}`, s0, y, [0, L, -h - d * sl, 0, d], o, trimOf(w, o), (g) => {
    if (g.lv > 1) return;
    const n = clamp(Math.round(L / (o?.pitch ?? 0.6)), 1, 80), p = L / n;
    let P: P2[];
    const shape = g.lv ? 'square' : kind;
    switch (shape) {
      case 'square': P = [[0, -h], [d, -h], [d, 0], [0, 0]]; break;
      case 'cut': P = [[0, -h], [d - h * 0.9, -h], [d, -h * 0.45], [d, 0], [0, 0]]; break;
      case 'shaped': P = [[0, -h], [d * 0.45, -h], ...spline([[d * 0.5, -h], [d * 0.62, -h * 0.7], [d * 0.85, -h * 0.62], [d, -h * 0.35]], 2), [d, 0], [0, 0]]; break;
      default: { const never: never = shape; return never; }
    }
    const Q = P.map(([z, v]): P2 => [z, v - z * sl]);
    for (let i = 0; i < n; i++) { const x = (i + 0.5) * p; g.side(Q, x - W, x + W, 0.95); }
  });
}

export interface CapOpts extends CraftOpts {
  kind?: 'flat' | 'pyramid' | 'hip' | 'ball' | 'urn' | 'spike';
  depth?: number;
  lip?: number;
  h?: number;
  finial?: Surf;
}

export function pierCap(w: Target, s: number, y: number, out: number, width: number, o?: CapOpts) {
  const kind = o?.kind ?? 'pyramid', a = width / 2, b = (o?.depth ?? width) / 2, lip = o?.lip ?? clamp(width * 0.1, 0.03, 0.08), t = clamp(width * 0.16, 0.06, 0.14);
  const surf = o?.surf ?? carved(trimOf(w));
  return piece(w, `cap${dims(width)}`, s, y, [-a - lip, a + lip, 0, t + width, b + lip], { ...o, o: (o?.o ?? 0) + out }, surf, (g) => {
    const A = a + lip, B = b + lip;
    if (g.lv === 0) frustum(g, 0, a, A, 0, t * 0.4, b, B); else g.facet([-A, 0, -B], [A, 0, -B], [A, 0, B], [-A, 0, B], 0.7);
    const top = frustum(g, 0, A, A, g.lv ? 0 : t * 0.4, t, B, B);
    const fin = o?.finial ?? surf, r = Math.min(a, b);
    const wash = (k: number) => lid(g, frustum(g, 0, A, A * k, t, t + 0.03, B, B * k));
    switch (kind) {
      case 'flat': wash(0.85); return;
      case 'pyramid': g.tone(1, fin); frustum(g, 0, A, 0, t, t + (o?.h ?? width * 0.5), B, 0); return;
      case 'hip': g.tone(1, fin); lid(g, frustum(g, 0, A, A * 0.4, t, t + (o?.h ?? width * 0.3), B, B * 0.4)); return;
      case 'ball': case 'urn': case 'spike': break;
      default: { const never: never = kind; return never; }
    }
    wash(0.8);
    g.tone(1, fin);
    const y0 = t + 0.03, H = o?.h ?? width * (kind === 'spike' ? 1.3 : kind === 'urn' ? 1.1 : 0.8);
    const prof: P2[] = kind === 'ball' ? [[0.45, 0], [0.45, 0.1], [0.25, 0.16], [0.25, 0.24], ...curve(g.pick(7, 4, 2), (u): P2 => { const q = mix(-1.1, Math.PI / 2, u); return [Math.cos(q) * 0.62, 0.62 + Math.sin(q) * 0.38]; })]
      : kind === 'urn' ? [[0.45, 0], [0.45, 0.08], [0.2, 0.14], [0.18, 0.24], [0.5, 0.36], [0.65, 0.52], [0.6, 0.68], [0.68, 0.72], [0.4, 0.8], [0.15, 0.9], [0.12, 0.95], [0, 1]]
      : [[0.5, 0], [0.5, 0.1], [0.3, 0.16], [0.36, 0.24], [0.22, 0.32], [0.08, 0.8], [0, 1]];
    const P = (g.lv > 0 && kind !== 'ball' ? prof.filter((_, i) => i % (g.lv > 1 ? 3 : 2) === 0 || i === prof.length - 1) : prof).map(([q, v]): P2 => [q * r, y0 + v * H]);
    g.lathe(0, 0, P, kind === 'spike' ? 8 : 14);
  });
}

export interface ParapetOpts extends CraftOpts {
  kind?: 'stepped' | 'shouldered' | 'curved' | 'pediment' | 'arched' | 'crenellated';
  rise?: number;
  width?: number;
  thick?: number;
  cap?: Surf;
}

export function parapet(w: Target, s0: number, s1: number, y: number, h: number, o?: ParapetOpts) {
  const kind = o?.kind ?? 'stepped', L = s1 - s0, rise = o?.rise ?? (kind === 'crenellated' ? 0.4 : 0.8), C = Math.min(L, o?.width ?? L * 0.4), T = o?.thick ?? 0.3;
  const wall = o?.surf ?? w.finish, cap = carved(o?.cap ?? trimOf(w));
  return piece(w, `parapet${dims(L, h)}`, s0 + L / 2, y, [-L / 2, L / 2, 0, h + rise + 0.1, 0.06], o, wall, (g) => {
    const c = C / 2, n = g.pick(6, 4, 2);
    let half: P2[];
    switch (kind) {
      case 'stepped': half = [[0, h + rise], [c * 0.6, h + rise], [c * 0.6, h + rise / 2], [c, h + rise / 2], [c, h]]; break;
      case 'shouldered': half = [[0, h + rise], [c * 0.5, h + rise], [c, h + rise * 0.35], [c, h]]; break;
      case 'curved': half = [[0, h + rise], ...spline([[c * 0.3, h + rise], [c * 0.55, h + rise * 0.8], [c * 0.7, h + rise * 0.25], [c, h]], g.pick(3, 2, 1))]; break;
      case 'pediment': half = [[0, h + rise], [c, h]]; break;
      case 'arched': { const R = (c * c + rise * rise) / (2 * rise), A = Math.asin(Math.min(1, c / R)); half = curve(n, (t) => [Math.sin(t * A) * R, h + rise - R + Math.cos(t * A) * R]); break; }
      case 'crenellated': {
        if (g.lv > 2) { half = [[-L / 2, h + rise / 2], [L / 2, h + rise / 2]]; break; }
        const m = clamp(Math.round(L / 0.9), 2, 60), p = L / m, sky: P2[] = [];
        for (let i = 0; i < m; i++) { const x = -L / 2 + i * p; sky.push([x, h], [x, h + rise], [x + p * 0.55, h + rise], [x + p * 0.55, h]); if (i === m - 1) sky.push([L / 2, h]); }
        half = sky; break;
      }
      default: { const never: never = kind; return never; }
    }
    let sky = kind === 'crenellated' ? half : [...(C < L - 0.01 ? [[-L / 2, h] as P2] : []), ...half.slice(1).reverse().map(([x, v]): P2 => [-x, v]), ...half, ...(C < L - 0.01 ? [[L / 2, h] as P2] : [])];
    sky = sky.filter((p, i) => !i || Math.hypot(p[0] - sky[i - 1][0], p[1] - sky[i - 1][1]) > 1e-4);
    const O = ccw([[-L / 2, 0], [L / 2, 0], ...[...sky].reverse()]);
    g.fill(O, 0);
    const i0 = g.m.ni, v0 = g.m.nv;
    g.fill(O, -T, 0.85);
    for (let i = i0; i < g.m.ni; i += 3) { const q = g.m.idx[i + 1]; g.m.idx[i + 1] = g.m.idx[i + 2]; g.m.idx[i + 2] = q; }
    for (let i = v0; i < g.m.nv; i++) g.m.f[i * 10 + 5] *= -1;
    const merlons = kind === 'crenellated' && g.lv < 3, e0 = merlons ? h + rise : sky[0][1];
    g.facet([-L / 2, 0, -T], [-L / 2, 0, 0], [-L / 2, e0, 0], [-L / 2, e0, -T], 0.9);
    const e = sky[sky.length - 1][1];
    g.facet([L / 2, 0, 0], [L / 2, 0, -T], [L / 2, e, -T], [L / 2, e, 0], 0.9);
    g.tone(1, cap);
    if (merlons) {
      for (let i = 0; i + 1 < sky.length; i++) {
        const [a, b] = [sky[i], sky[i + 1]];
        if (b[1] !== a[1]) { const s = b[1] > a[1] ? -1 : 1, y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]); if (a[0] > -L / 2) { g.tone(1); if (s > 0) g.facet([a[0], y0, 0], [a[0], y0, -T], [a[0], y1, -T], [a[0], y1, 0], 0.9); else g.facet([a[0], y0, -T], [a[0], y0, 0], [a[0], y1, 0], [a[0], y1, -T], 0.9); g.tone(1, cap); } continue; }
        const lip = a[1] > h ? 0.03 : 0;
        block(g, a[0] - lip, b[0] + lip, a[1] - 0.03, a[1] + 0.05, -T - 0.03, 0.03, true, g.lv < 2);
      }
      return;
    }
    const N: P2[] = sky.slice(1).map((p, i) => { const dx = p[0] - sky[i][0], dy = p[1] - sky[i][1], l = Math.hypot(dx, dy); return [-dy / l, dx / l]; });
    const M = sky.map((_, i): P2 => { const a = N[i - 1] ?? N[0], b = N[i] ?? N[N.length - 1], k = 1 / Math.max(0.5, 1 + a[0] * b[0] + a[1] * b[1]); return [(a[0] + b[0]) * k, (a[1] + b[1]) * k]; });
    const at = (i: number, u: number, z: number): P3 => [sky[i][0] + M[i][0] * u, sky[i][1] + M[i][1] * u, z];
    const lo = -0.04, hi = 0.07, zf = 0.04, zb = -T - 0.03;
    for (let i = 0; i + 1 < sky.length; i++) {
      g.facet(at(i, lo, zf), at(i + 1, lo, zf), at(i + 1, hi, zf), at(i, hi, zf));
      g.facet(at(i, hi, zf), at(i + 1, hi, zf), at(i + 1, hi, zb), at(i, hi, zb));
      if (g.lv < 2) { g.facet(at(i, lo, 0), at(i + 1, lo, 0), at(i + 1, lo, zf), at(i, lo, zf), 0.6, 0.8); g.facet(at(i + 1, lo, zb), at(i, lo, zb), at(i, hi, zb), at(i + 1, hi, zb), 0.85); }
    }
    const j = sky.length - 1;
    g.facet(at(0, lo, zb), at(0, lo, zf), at(0, hi, zf), at(0, hi, zb), 0.9);
    g.facet(at(j, lo, zf), at(j, lo, zb), at(j, hi, zb), at(j, hi, zf), 0.9);
  }, 0, true);
}
