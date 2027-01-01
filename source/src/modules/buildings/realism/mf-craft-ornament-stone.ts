import type { Surf } from '../mesh.ts';
import { carved, clamp, curve, dims, hash, mix, piece, shrink, spiral, spline, trimOf, type Chisel, type CraftOpts, type P2, type Target } from './mf-craft-ornament-core.ts';
import { escutcheon, fan, rose, sunk } from './mf-craft-ornament-relief.ts';

export interface VoussoirOpts extends CraftOpts {
  kind?: 'ring' | 'keys' | 'jack' | 'soldier';
  rise?: number;
  ring?: number;
  count?: number;
  width?: number;
  lean?: number;
  offset?: number;
  fielded?: boolean;
  d?: number;
  key?: boolean;
  alt?: Surf;
  joint?: number;
}

export function voussoirs(w: Target, s0: number, s1: number, y: number, o?: VoussoirOpts) {
  const kind = o?.kind ?? 'ring', hw = (s1 - s0) / 2, flat = kind === 'jack';
  const rise = flat ? 0 : clamp(o?.rise ?? hw * 0.5, 0.02, hw);
  const ring = o?.ring ?? (kind === 'soldier' ? 0.22 : kind === 'keys' ? clamp(hw * 0.75, 0.3, 0.6) : clamp(hw * 0.4, 0.2, 0.45));
  const d = o?.d ?? (kind === 'soldier' ? 0.012 : kind === 'keys' ? 0.03 : 0.04);
  const surf = kind === 'soldier' ? o?.surf ?? w.finish : carved(trimOf(w, o));
  const key = o?.key ?? kind !== 'soldier';
  const R = flat ? hw * 2.2 : (hw * hw + rise * rise) / (2 * rise), cy = flat ? -R : rise - R, half = Math.asin(Math.min(1, hw / R));
  const spread = (ring / R) * hw + hw;
  return piece(w, `vous${dims(hw)}`, s0 + hw, y, [-spread, spread, -0.02, rise + (o?.offset ?? 0) + ring * 1.2, d * 1.5], o, surf, (g) => {
    const at = (a: number, t: number, extra = 0): P2 => {
      if (flat) { const yy = t * (ring + extra); return [Math.tan(a) * (R + yy), yy]; }
      const r = R + t * (ring + extra); return [Math.sin(a) * r, cy + Math.cos(a) * r];
    };
    const arc = 2 * half * R, gap = (o?.joint ?? (kind === 'soldier' ? 0.006 : 0.012)) / R / 2;
    const stone = (a0: number, a1: number, z: number, extra = 0, drop = 0) => {
      const m = g.lv === 0 && !flat && (a1 - a0) * R > 0.3 ? 2 : 1, P: P2[] = [];
      for (let i = 0; i <= m; i++) P.push(at(mix(a1, a0, i / m), -drop / ring, extra));
      for (let i = 0; i <= m; i++) P.push(at(mix(a0, a1, i / m), 1, extra));
      g.cut(P, 0, z, Math.min(0.005, z / 3));
    };
    const whole = (z: number) => {
      const n = flat ? 1 : g.pick(12, 8, 5), A = curve(n, (t) => at(mix(-half, half, t), 0)), B = curve(n, (t) => at(mix(-half, half, t), 1));
      g.band(A, z, B, z, 1, 1, false, false);
      if (g.lv < 2 && z > 0.02) { g.band(B, 0, B, z, 0.6, 0.9, false); g.band(A, z, A, 0, 0.8, 0.6, false); }
    };
    const odd = (n: number) => Math.max(1, Math.round(n)) | 1;
    if (kind === 'keys') {
      const n = Math.max(1, odd(o?.count ?? 3)), wd = (o?.width ?? clamp(hw * 0.36, 0.16, 0.32)) / 2, lean = o?.lean === undefined ? half : (o.lean * Math.PI) / 180;
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0 : (i / (n - 1)) * 2 - 1, mid = Math.abs(t) < 1e-6 && key;
        const [x, yy] = at(t * (half - (wd * 0.8) / R), (o?.offset ?? 0) / ring), a = t * lean, c = Math.cos(a), s = Math.sin(a);
        const w0 = wd * (mid ? 1.1 : 1), w1 = w0 * 1.4, l0 = mid ? -0.03 : 0, l1 = ring * (mid ? 1.12 : 1), z = mid ? d * 1.4 : d;
        const P = ([[-w0, l0], [w0, l0], [w1, l1], [-w1, l1]] as P2[]).map(([u, v]): P2 => [x + u * c + v * s, yy - u * s + v * c]);
        g.cut(P, 0, z, 0.005);
        if (o?.fielded && g.lv < 2) g.cut(shrink(P, w0 * 0.4), z, z + 0.012, 0.003);
      }
      return;
    }
    if (kind === 'soldier') {
      const n = clamp(Math.round(o?.count ?? arc / 0.08), 3, 60);
      if (g.lv > 0) { whole(d); return; }
      g.tone(0.82); whole(d * 0.5);
      for (let i = 0; i < n; i++) { const a0 = mix(-half, half, i / n) + gap, a1 = mix(-half, half, (i + 1) / n) - gap; g.tone(0.96 + hash(i, 7) * 0.1).fill([at(a1, 0), at(a0, 0), at(a0, 1), at(a1, 1)], d); }
      return;
    }
    const n = odd(o?.count ?? arc / (flat ? 0.24 : 0.26));
    if (g.lv > 0) {
      whole(d);
      if (key && g.lv === 1) stone(-half / n, half / n, d * 1.5, ring * 0.15, 0.03);
      return;
    }
    g.tone(0.72); whole(d * 0.4);
    for (let i = 0; i < n; i++) {
      const a0 = mix(-half, half, i / n), a1 = mix(-half, half, (i + 1) / n);
      g.tone(1, i % 2 && o?.alt ? o.alt : surf);
      if (key && i === (n - 1) / 2) stone(a0 + gap, a1 - gap, d * 1.5, ring * 0.15, 0.03);
      else stone(a0 + (i ? gap : 0), a1 - (i < n - 1 ? gap : 0), d);
    }
  });
}

export interface TabletOpts extends CraftOpts {
  kind?: 'panel' | 'stepped' | 'eared' | 'diamond' | 'shield';
  motif?: 'none' | 'rosette' | 'diamond' | 'shield' | 'fan' | 'bars';
  d?: number;
  field?: Surf;
}

function motif(g: Chisel, m: NonNullable<TabletOpts['motif']>, x: number, y: number, rx: number, ry: number, z: number, d: number) {
  if (g.lv > 1) return;
  const r = Math.min(rx, ry);
  switch (m) {
    case 'none': return;
    case 'rosette': rose(g, x, y, z, r, d, 8); return;
    case 'diamond': {
      const P: P2[] = [[x, y - ry], [x + rx, y], [x, y + ry], [x - rx, y]];
      for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i + 1) % 4]; g.facet([a[0], a[1], z], [b[0], b[1], z], [x, y, z + d * 1.3], undefined, 0.8, 1); }
      return;
    }
    case 'shield': g.within(x, y, 0, 1, () => escutcheon(g, 'shield', Math.min(rx, ry * 0.85), ry, d, z)); return;
    case 'fan': fan(g, x, y - r * 0.6, z, Math.min(rx * 1.1, ry * 1.5), d, 7, 2.4); return;
    case 'bars': for (const k of [-1, 0, 1]) g.rect(x + k * rx * 0.6 - rx * 0.14, x + k * rx * 0.6 + rx * 0.14, y - ry, y + ry, z, z + d * 0.7, 0.003); return;
    default: { const never: never = m; return never; }
  }
}

export function tablet(w: Target, s: number, y: number, width: number, h: number, o?: TabletOpts) {
  const kind = o?.kind ?? 'panel', W = width / 2, H = h / 2, u = Math.min(W, H), d = o?.d ?? clamp(u * 0.12, 0.02, 0.06);
  return piece(w, `tablet${dims(W, H)}`, s, y, [-W, W, -H, H, d * 1.5], o, carved(trimOf(w, o)), (g) => {
    const b = clamp(u * 0.28, 0.03, 0.1);
    let P: P2[], mx = W - b * 1.4, mh = H - b * 1.4;
    switch (kind) {
      case 'panel': {
        const z = sunk(g, W, H, b, d);
        if (o?.field) g.tone(1, o.field).fill([[-W + b, -H + b], [W - b, -H + b], [W - b, H - b], [-W + b, H - b]], z + 0.004);
        g.tone(1); motif(g, o?.motif ?? 'none', 0, 0, mx, mh, z + 0.004, d * 0.8);
        return;
      }
      case 'stepped': {
        const a = H - h * 0.36, c = H - h * 0.58;
        P = [[-W * 0.36, -H], [W * 0.36, -H], [W * 0.36, c], [W * 0.76, c], [W * 0.76, a], [W, a], [W, H], [-W, H], [-W, a], [-W * 0.76, a], [-W * 0.76, c], [-W * 0.36, c]];
        g.cut(P, 0, d, 0.004);
        if (g.lv < 2) {
          const e = W * 0.16, z = d + 0.012, lip = h * 0.07;
          g.rect(-W * 1.06, W * 1.06, H - lip, H, d, d + 0.02, 0.004);
          g.tone(o?.field ? 1 : 0.95, o?.field);
          g.rect(-W + e, W - e, a + e * 0.6, H - lip - e * 0.6, d, z, 0.003);
          g.rect(-W * 0.76 + e, W * 0.76 - e, c + e * 0.6, a - e * 0.2, d, z, 0.003);
          g.rect(-W * 0.36 + e * 0.8, W * 0.36 - e * 0.8, -H + e, c - e * 0.2, d, z, 0.003);
          g.tone(1); motif(g, o?.motif ?? 'none', 0, (a + H - lip) / 2, W * 0.6, (H - lip - a) * 0.32, z, d * 0.6);
        }
        return;
      }
      case 'eared': {
        const e = u * 0.3;
        P = [[-W + e, -H], [W - e, -H], [W - e, -H + e], [W, -H + e], [W, H - e], [W - e, H - e], [W - e, H], [-W + e, H], [-W + e, H - e], [-W, H - e], [-W, -H + e], [-W + e, -H + e]];
        break;
      }
      case 'diamond': P = [[0, -H], [W, 0], [0, H], [-W, 0]]; mx *= 0.6; mh *= 0.6; break;
      case 'shield': g.within(0, 0, 0, 1, () => escutcheon(g, 'shield', W, H, d * 1.4, 0, o?.field)); return;
      default: { const never: never = kind; return never; }
    }
    if (g.lv > 1) { g.fill(P, d); return; }
    const I = g.mould(P, [[0, 0], [0, d], [b, d], [b, 0.008]], true, false);
    g.tone(o?.field ? 1 : 0.82, o?.field).fill(I, 0.008, 0.8);
    g.tone(1); motif(g, o?.motif ?? (kind === 'diamond' ? 'diamond' : 'none'), 0, 0, mx, mh, 0.008, d * 0.8);
  });
}

export interface ConsoleOpts extends CraftOpts {
  kind?: 'scroll' | 'stepped' | 'knee' | 'modillion';
  width?: number;
  d?: number;
}

export function bracket(w: Target, s: number, y: number, h: number, o?: ConsoleOpts) {
  const kind = o?.kind ?? 'scroll', d = o?.d ?? (kind === 'modillion' ? h * 1.8 : kind === 'knee' ? h : h * 0.5), W = (o?.width ?? (kind === 'knee' ? 0.1 : kind === 'modillion' ? h * 0.8 : clamp(h * 0.36, 0.1, 0.4))) / 2;
  return piece(w, `bracket${dims(h)}`, s, y, [-W * 1.2, W * 1.2, -h, 0, d], o, kind === 'knee' ? trimOf(w, o) : carved(trimOf(w, o)), (g) => {
    if (g.lv > 1 && h < 0.35) return;
    switch (kind) {
      case 'stepped': {
        const n = 3;
        for (let i = 0; i < n; i++) g.rect(-W, W, (-h * (i + 1)) / n, (-h * i) / n, 0, d * (1 - i / n), 0.005);
        return;
      }
      case 'knee': {
        const t = Math.min(h, d) * 0.2;
        if (g.lv > 1) { g.side([[0, -h], [d, 0], [0, 0]], -W, W); return; }
        g.side([[0, -h], [t, -h], [t, 0], [0, 0]], -W, W);
        g.side([[t, -t], [d, -t], [d, 0], [t, 0]], -W, W, 1, true);
        const outer = curve(g.pick(6, 3, 1), (u) => [mix(t, d * 0.95, u), mix(-h * 0.95, -t, u)]);
        const inner = curve(g.pick(6, 3, 1), (u) => { const a = u * Math.PI / 2; return [d * 0.8 - (d * 0.8 - t * 1.3) * Math.cos(a), -h * 0.8 + (h * 0.8 - t * 1.3) * Math.sin(a)]; }).reverse();
        g.side([...outer, ...inner], -W * 0.8, W * 0.8, 1, true);
        return;
      }
      case 'modillion':
      case 'scroll': {
        const cap = h * (kind === 'modillion' ? 0.22 : 0.12), body = h - cap, r1 = Math.min(d * 0.36, body * 0.3), r2 = r1 * 0.62;
        g.rect(-W * 1.15, W * 1.15, -cap, 0, 0, d, 0.006);
        const c1: P2 = [d - r1 - 0.005, -cap - r1], c2: P2 = [r2 + d * 0.08, -h + r2];
        if (g.lv > 1) { g.side([[0, -h], [c2[0] + r2, -h], [d, c1[1]], [d, -cap], [0, -cap]], -W, W); return; }
        const small = h < 0.4, n = g.pick(small ? 3 : 5, 2, 1);
        const P: P2[] = [[0, -h], ...curve(n, (t) => { const a = mix(-Math.PI / 2, 0.3, t); return [c2[0] + Math.cos(a) * r2, c2[1] + Math.sin(a) * r2]; })];
        const a = P[P.length - 1], b: P2 = [c1[0] + Math.cos(-2.2) * r1, c1[1] + Math.sin(-2.2) * r1];
        const waist = spline([a, [mix(a[0], b[0], 0.3) - r1 * 0.1, mix(a[1], b[1], 0.55)], [mix(a[0], b[0], 0.75), mix(a[1], b[1], 0.85)], b], g.pick(small ? 2 : 3, 1, 1));
        P.push(...waist.slice(1), ...curve(n + 1, (t) => { const q = mix(-2.2, Math.PI / 2, t); return [c1[0] + Math.cos(q) * r1, c1[1] + Math.sin(q) * r1]; }).slice(1), [0, -cap]);
        g.side(P, -W, W);
        if (g.lv > 0) return;
        for (const k of [-1, 1]) { cheekScroll(g, k * W, k, c1, r1 * 0.85, small ? 9 : 14); if (!small) cheekScroll(g, k * W, k, c2, r2 * 0.85, 12); }
        const F = waist.slice(0, -1), m = F.length;
        for (let i = 0; i + 1 < m; i++) for (const k of [-1, 1]) {
          const wd = (j: number) => W * 0.8 * Math.sin(Math.PI * (0.15 + (0.85 * j) / (m - 1))) + 0.004, lift = (j: number) => Math.min(0.02, d * 0.08) * Math.sin(Math.PI * (0.2 + (0.8 * j) / (m - 1)));
          const e0: [number, number, number] = [k * wd(i), F[i][1], F[i][0] + 0.002], e1: [number, number, number] = [k * wd(i + 1), F[i + 1][1], F[i + 1][0] + 0.002];
          const m0: [number, number, number] = [0, F[i][1], F[i][0] + lift(i)], m1: [number, number, number] = [0, F[i + 1][1], F[i + 1][0] + lift(i + 1)];
          if (k > 0) g.facet(m0, e0, e1, m1, 0.9, 1); else g.facet(e0, m0, m1, e1, 0.9, 1);
        }
        return;
      }
      default: { const never: never = kind; return never; }
    }
  });
}

function cheekScroll(g: Chisel, x: number, k: number, c: P2, r: number, n: number) {
  const P = spiral(c[0], c[1], r, Math.PI * 0.9, -1, 1.4, n, 0.2), t = r * 0.13, X = x + k * 0.003;
  g.tone(0.6);
  for (let i = 0; i + 1 < P.length; i++) {
    const a = P[i], b = P[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nz = (-(b[1] - a[1]) / l) * t, ny = ((b[0] - a[0]) / l) * t;
    const q: [number, number, number][] = [[X, a[1] - ny, a[0] - nz], [X, b[1] - ny, b[0] - nz], [X, b[1] + ny, b[0] + nz], [X, a[1] + ny, a[0] + nz]];
    if (k < 0) g.facet(q[0], q[1], q[2], q[3], 0.6); else g.facet(q[3], q[2], q[1], q[0], 0.6);
  }
  g.tone(1);
}
