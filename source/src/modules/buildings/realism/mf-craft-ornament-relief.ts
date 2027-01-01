import type { Surf } from '../mesh.ts';
import { TAU, carved, clamp, curve, dims, hash, mix, oval, piece, shrink, spiral, spline, trimOf, type Chisel, type CraftOpts, type P2, type Target } from './mf-craft-ornament-core.ts';

const UP = Math.PI / 2;
const GROUND = 0.8;

export function rose(g: Chisel, x: number, y: number, z: number, r: number, h: number, petals = 8, rich = true) {
  if (g.lv > 0) { g.boss(x, y, r, r, g.lv > 1 ? [[1, z + h * 0.5], [0, z + h]] : [[1, z], [0.8, z + h * 0.6], [0, z + h]], g.pick(8, 8, 6)); return; }
  g.tone(0.82).boss(x, y, r * 0.8, r * 0.8, [[1, z], [0, z + h * 0.3]], petals);
  g.tone(1);
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * TAU + 0.2;
    g.leaf(x + Math.cos(a) * r * 0.15, y + Math.sin(a) * r * 0.15, z + h * 0.1, a, r * 0.88, r * (5.6 / petals), h * 0.75, 0, h * 0.2, rich && r > 0.12);
  }
  if (rich && r > 0.08) for (let i = 0; i < petals; i++) {
    const a = ((i + 0.5) / petals) * TAU + 0.2;
    g.leaf(x + Math.cos(a) * r * 0.15, y + Math.sin(a) * r * 0.15, z + h * 0.45, a, r * 0.5, r * 0.3, h * 0.5);
  }
  if (rich) g.boss(x, y, r * 0.26, r * 0.26, [[1, z + h * 0.5], [0.85, z + h], [0, z + h * 1.15]], 8); else g.bead(x, y, z + h * 0.5, r * 0.3, h * 0.65);
}

export function fan(g: Chisel, x: number, y: number, z: number, r: number, h: number, n = 7, spread = 2.3, a = UP) {
  if (g.lv > 0) { g.cut([...curve(4, (t) => { const q = a - spread / 2 + t * spread; return [x + Math.cos(q) * r * 0.9, y + Math.sin(q) * r * 0.9]; }), [x, y]], z, z + h * 0.7); return; }
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1) - 0.5, len = r * (1 - Math.abs(t) * 0.75);
    g.leaf(x, y, z, a + t * spread, len, ((len * spread) / n) * 1.25, h, t * 0.4, h * 0.3, true);
  }
  g.bead(x, y, z, r * 0.2, h * 1.3, 8);
}

export function volute(g: Chisel, x: number, y: number, z: number, r: number, a: number, dir: number, h: number, lead: P2[] = [], turns = 1.15) {
  if (g.lv > 1) { g.cut(oval(x, y, r, r, 6), z, z + h); return; }
  const small = r < 0.1, per = g.pick(small ? 2 : 3, 2, 1), n = g.pick(Math.round((small ? 8 : 11) * turns), 6, 4), sp = spiral(x, y, r, a, dir, g.lv ? 0.8 : turns, n, g.lv ? 0.4 : 0.25);
  const P = lead.length ? [...spline([...lead, sp[0], sp[1]], per).slice(0, -per), ...sp.slice(1)] : sp;
  g.strap(P, z, (t) => r * mix(0.42, 0.24, t), (t) => h * mix(0.85, 1, t), small, true);
  if (g.lv === 0) { if (small) g.bead(x, y, z, r * 0.28, h * 1.2, 5); else g.boss(x, y, r * 0.24, r * 0.24, [[1, z], [0.8, z + h * 1.1], [0, z + h * 1.25]], 6); }
}


export interface RoundelOpts extends CraftOpts {
  kind?: 'rosette' | 'boss' | 'wreath' | 'star' | 'open';
  d?: number;
  tall?: number;
  petals?: number;
}

function ringSec(g: Chisel, w: number, d: number): P2[] {
  return g.lv === 0 ? [[0, 0], [0, d * 0.6], [w * 0.2, d], [w * 0.6, d], [w * 0.8, d * 0.65], [w, d * 0.65], [w, d * 0.25]] : [[0, 0], [w * 0.2, d], [w, d * 0.4]];
}

export function roundel(w: Target, s: number, y: number, r: number, o?: RoundelOpts) {
  const kind = o?.kind ?? 'rosette', d = o?.d ?? clamp(r * 0.22, 0.03, 0.12), ry = r * (o?.tall ?? 1);
  return piece(w, `roundel${dims(r)}`, s, y, [-r, r, -ry, ry, d], o, carved(trimOf(w, o)), (g) => {
    const n = g.pick(clamp(Math.round(r * 80), 16, 32), 12, 8), O = oval(0, 0, r, ry, n), rw = r * (kind === 'wreath' ? 0.3 : 0.2);
    if (g.lv > 1) {
      if (kind === 'open') g.band(O, d, shrink(O, rw), d); else { g.tone(0.92).fill(O, d * 0.6); g.tone(1).fill(shrink(O, r * 0.45), d); }
      return;
    }
    const I = kind === 'wreath' ? shrink(O, rw) : g.mould(O, ringSec(g, rw, d));
    if (kind === 'open') { g.band(I, d * (g.lv ? 0.4 : 0.25), I, 0, 0.7, 0.5); return; }
    g.tone(GROUND).fill(I, d * 0.25, 0.7);
    g.tone(1);
    const ri = r - rw;
    switch (kind) {
      case 'rosette': rose(g, 0, 0, d * 0.25, ri * 0.95, d * 0.75, o?.petals ?? 8); break;
      case 'boss': g.dome(shrink(O, rw * 1.15), 0, 0, d * 0.25, d * 0.9); break;
      case 'star': {
        const m = o?.petals ?? 8;
        for (let i = 0; i < m; i++) { const a = (i / m) * TAU + UP, l = ri * (i % 2 ? 0.62 : 0.95); g.leaf(0, 0, d * 0.25, a, l, ri * 0.42, d * 0.8); }
        break;
      }
      case 'wreath': {
        const m = g.pick(clamp(Math.round(r * 50), 12, 24), 10, 6), mid = r - rw / 2;
        g.tone(0.85).boss(0, 0, r, ry, [[1, 0], [0.85, d * 0.6], [0.7, 0]], n);
        g.tone(1);
        if (g.lv === 0) for (const side of [-1, 1]) for (let i = 0; i < m / 2; i++) {
          const a = -UP + side * ((i + 0.3) / (m / 2)) * Math.PI, dir = a + side * UP, L = ((TAU * mid) / m) * 1.6;
          for (const k of [-1, 1]) g.leaf(Math.cos(a) * mid, Math.sin(a) * mid * (ry / r), d * 0.4, dir + k * 0.3, L, rw * 0.6, d * 0.6, side * 0.15);
        }
        g.dome(shrink(O, rw * 1.2), 0, 0, d * 0.25, d * 0.6);
        break;
      }
      default: { const never: never = kind; return never; }
    }
  });
}


export interface CartoucheOpts extends CraftOpts {
  kind?: 'oval' | 'shield' | 'open';
  d?: number;
  hole?: number;
  scrolls?: boolean;
  field?: Surf;
}

export function shield(rx: number, ry: number, n: number): P2[] {
  const half: P2[] = [[0, -ry]];
  for (let i = 1; i <= n; i++) { const t = i / n, a = t * UP; half.push([rx * Math.sin(a) ** 0.8, -ry + ry * 1.15 * (1 - Math.cos(a))]); }
  half.push([rx, ry * 0.85], [rx * 0.5, ry * 0.78], [0, ry * 0.95]);
  return [...half, ...half.slice(1, -1).reverse().map(([x, y]): P2 => [-x, y])];
}

export function escutcheon(g: Chisel, kind: 'oval' | 'shield' | 'open', rx: number, ry: number, d: number, z: number, field?: Surf, hole?: number) {
  const n = g.pick(rx < 0.15 ? 16 : 24, 12, 8), O = kind === 'shield' ? shield(rx, ry, g.pick(6, 3, 2)) : oval(0, 0, rx, ry, n);
  const rw = kind === 'open' && hole ? Math.max(0.02, rx - hole) : Math.min(rx, ry) * 0.24;
  if (g.lv > 1) {
    if (kind === 'open') g.band(O, z + d, shrink(O, rw), z + d); else { g.fill(O, z + d * 0.7); g.tone(0.85, field).fill(shrink(O, rw * 1.3), z + d * 0.8); g.tone(1); }
    return;
  }
  const sec = ringSec(g, rw, d).map(([a, b]): P2 => [a, b + z]);
  const I = g.mould(O, sec);
  if (kind === 'open') { g.band(I, z + d * (g.lv ? 0.4 : 0.25), I, z, 0.7, 0.5); return; }
  g.tone(0.86, field).fill(I, z + d * 0.25, 0.7);
  const J = shrink(O, rw * 1.35);
  g.tone(1, field).band(J, z + d * 0.25, J, z + d * 0.45, 0.6, 0.9);
  g.dome(J, 0, kind === 'shield' ? ry * 0.1 : 0, z + d * 0.45, d * 0.5);
  g.tone(1);
}

export function cartouche(w: Target, s: number, y: number, width: number, h: number, o?: CartoucheOpts) {
  const kind = o?.kind ?? 'oval', d = o?.d ?? clamp(Math.min(width, h) * 0.14, 0.04, 0.16), rich = o?.scrolls ?? true;
  return piece(w, `cart${dims(width, h)}`, s, y, [-width / 2, width / 2, -h / 2, h / 2, d], o, carved(trimOf(w, o)), (g) => {
    if (rich) scrolled(g, kind, width / 2, h / 2, d, o?.field, o?.hole); else escutcheon(g, kind, width / 2, h / 2, d, 0, o?.field, o?.hole);
  });
}

function scrolled(g: Chisel, kind: 'oval' | 'shield' | 'open', W: number, H: number, d: number, field?: Surf, hole?: number) {
  const ry = kind === 'open' ? (hole ?? Math.min(W, H) * 0.5) / 0.78 : H * 0.68;
  const rx = kind === 'open' ? ry : Math.min(W * 0.62, ry * 0.82);
  const lead = kind === 'open' ? 0.35 : 0.1, room = Math.max(W - rx, rx * 0.3), vr = Math.min(ry * 0.42, room * 0.75 + rx * 0.12);
  for (const side of [1, -1]) g.within(0, 0, 0, side, () => {
    const ux = Math.min(W - vr * 1.2, rx + room - vr * 0.9), uy = ry * 0.55, lr = vr * 0.82, lx = Math.min(W - lr * 1.2, rx * 0.8 + room * 0.75 - lr * 0.6), ly = -ry * 0.62;
    const plate = spline([[0, -ry * 1.05], [lx, ly - lr], [lx + lr, ly], [rx + room * 0.3, -ry * 0.05], [ux + vr, uy - vr * 0.2], [ux, uy + vr], [0, ry * 1.05]], g.pick(2, 1, 1));
    if (kind === 'open') plate.push(...curve(6, (t): P2 => { const a = UP - t * Math.PI; return [Math.cos(a) * rx * 0.92, Math.sin(a) * ry * 0.92]; }));
    g.tone(0.86).cut(plate, 0, d * 0.3, 0.004, true, 0.85);
    g.tone(1);
    if (g.lv > 1) return;
    volute(g, ux, uy, d * 0.2, vr, UP, -1, d * 0.6, [[rx * lead, ry * 0.9], [mix(rx * (lead + 0.2), ux, 0.55), uy + vr * 1.08]]);
    volute(g, lx, ly, d * 0.2, lr, -UP, 1, d * 0.55, [[rx * lead, -ry * (kind === 'open' ? 0.9 : 0.95)], [mix(rx * (lead + 0.2), lx, 0.55), ly - lr * 1.08]]);
    if (g.lv === 0) {
      const L = Math.min(W - rx * 0.85, ry * 0.75);
      for (const [t, k] of [[0.55, 0.75], [-0.5, 0.75], [0.03, 1]]) g.leaf(rx * 0.85, t * ry * 0.15, d * 0.3 + (t ? 0 : d * 0.1), t, L * k, L * 0.55, d * 0.4, 0, d * 0.1, !t);
    }
  });
  if (g.lv < 2) {
    const top = H - ry * 0.85;
    if (top > 0.03) fan(g, 0, ry * 0.8, d * 0.15, top + ry * 0.05, d * 0.6, 5, 1.9);
    if (g.lv === 0 && top > 0.03) for (const t of [-0.5, 0, 0.5]) g.leaf(0, -ry * 0.85, d * 0.2, -UP + t, top * (t ? 0.75 : 1), top * 0.65, d * 0.5, 0, 0, true);
  }
  escutcheon(g, kind, rx, ry, d * 0.75, d * 0.25, field, hole);
}


export interface GarlandOpts extends CraftOpts {
  kind?: 'laurel' | 'fruit' | 'drape';
  sag?: number;
  thick?: number;
  d?: number;
  ties?: boolean;
}

function swag(g: Chisel, kind: 'laurel' | 'fruit' | 'drape', x0: number, x1: number, y: number, sag: number, T: number, d: number) {
  const at = (t: number): P2 => [mix(x0, x1, t), y - sag * Math.sin(Math.PI * t) ** 0.85];
  const fat = (t: number) => 0.3 + 0.7 * Math.sin(Math.PI * t) ** 0.8;
  const len = Math.hypot(x1 - x0, sag * 1.6);
  if (kind === 'drape') {
    const P = curve(g.pick(12, 6, 4), at);
    g.strap(P, 0, (t) => T * fat(t), (t) => d * 0.7 * fat(t), true);
    if (g.lv === 0) for (const k of [-0.22, 0.05, 0.28]) g.strap(P.map(([a, b], i): P2 => [a, b + k * T * fat(i / 12)]), d * 0.3, (t) => T * 0.22 * fat(t), (t) => d * 0.6 * fat(t), true);
    return;
  }
  g.tone(g.lv ? 0.95 : 0.78).strap(curve(g.pick(10, 8, 3), at), 0, (t) => T * fat(t) * (g.lv ? 0.95 : 0.8), (t) => d * (g.lv ? 0.9 : 0.6) * fat(t), true);
  g.tone(1);
  if (g.lv) return;
  const n = clamp(Math.round(len / (T * 0.55)), 8, 20);
  for (let i = 0; i < n; i++) {
    const t = 0.05 + (0.9 * (i + 0.5)) / n, [x, yy] = at(t), [x2, y2] = at(t + 0.01), f = fat(t);
    const dir = t < 0.5 ? Math.atan2(y2 - yy, x2 - x) : Math.atan2(yy - y2, x - x2), cx = Math.cos(dir), cy = Math.sin(dir);
    const L = T * (0.5 + 0.5 * f), j = (hash(i, 3) - 0.5) * 0.4, st = (i % 2) * 0.2;
    for (const k of [-1, 1]) g.leaf(x - cx * L * (0.45 + k * st) - cy * k * T * 0.06, yy - cy * L * (0.45 + k * st) + cx * k * T * 0.06, d * 0.2 * f, dir + k * 0.6 + j, L, L * 0.62, d * 0.6 * f + 0.004, -k * 0.12, d * 0.12, T > 0.25);
    if (kind === 'fruit' && i % 2 === 0 && f > 0.55) g.boss(x - cy * j * T, yy + cx * j * T, T * 0.22 * f, T * 0.22 * f, [[1, d * 0.4], [0.8, d * 0.95], [0, d * 1.15]], 7, true);
    else g.leaf(x - cx * L * 0.2, yy - cy * L * 0.2, d * 0.5 * f, dir + j * 1.5, L * 0.85, L * 0.6, d * 0.5 * f + 0.004);
  }
  rose(g, (x0 + x1) / 2, y - sag, d * 0.5, T * 0.5, d * 0.7, 6, false);
}

function tie(g: Chisel, x: number, y: number, T: number, d: number, drop: number) {
  if (g.lv > 1) return;
  rose(g, x, y, d * 0.3, T * 0.55, d * 0.9, 6, false);
  if (g.lv || drop < T * 0.5) return;
  for (const k of [-1, 1]) g.strap(curve(4, (t) => [x + k * T * (0.15 + 0.4 * t) + Math.sin(t * 7) * T * 0.12, y - t * drop * 0.85]), 0, (t) => T * mix(0.14, 0.24, t), () => d * 0.45, true);
  for (let i = 0; i < 3; i++) g.leaf(x, y - T * 0.3 - i * T * 0.5, d * 0.2, -UP, T * 0.75, T * 0.55, d * 0.6);
}

export function garland(w: Target, s0: number, s1: number, y: number, o?: GarlandOpts) {
  const L = Math.abs(s1 - s0), sag = o?.sag ?? L * 0.28, T = o?.thick ?? clamp(L * 0.16, 0.06, 0.4), d = o?.d ?? T * 0.5;
  return piece(w, `garland${dims(L)}`, (s0 + s1) / 2, y, [-L / 2 - T / 2, L / 2 + T / 2, -sag - T / 2, T / 2, d], o, carved(trimOf(w, o)), (g) => {
    swag(g, o?.kind ?? 'laurel', -L / 2, L / 2, 0, sag, T, d);
    if (o?.ties ?? true) for (const k of [-1, 1]) tie(g, (k * L) / 2, 0, T, d, sag + T * 0.3);
  });
}

export interface FestoonOpts extends CraftOpts {
  kind?: 'laurel' | 'fruit' | 'drape';
  centre?: 'oval' | 'shield' | 'cartouche' | 'rosette' | 'none';
  count?: number;
  d?: number;
  panel?: boolean;
}

export function sunk(g: Chisel, W: number, H: number, b: number, d: number) {
  const O: P2[] = [[-W, -H], [W, -H], [W, H], [-W, H]];
  if (g.lv > 1) { g.fill(O, d * 0.5); return d * 0.5; }
  const I = g.mould(O, g.lv ? [[0, 0], [0, d], [b, d], [b, 0.008]] : [[0, 0], [0, d * 0.8], [b * 0.15, d], [b * 0.6, d], [b, d * 0.45], [b, 0.008]], true, false);
  g.tone(GROUND).fill(I, 0.008, 0.75);
  g.tone(1);
  return 0.008;
}

export function festoon(w: Target, s0: number, s1: number, y0: number, y1: number, o?: FestoonOpts) {
  const W = (s1 - s0) / 2, H = (y1 - y0) / 2, d = o?.d ?? clamp(H * 0.2, 0.03, 0.1), centre = o?.centre ?? 'oval', kind = o?.kind ?? 'laurel';
  return piece(w, `festoon${dims(W, H)}`, s0 + W, y0 + H, [-W, W, -H, H, d], o, carved(trimOf(w, o)), (g) => {
    const panel = o?.panel ?? true, b = panel ? clamp(H * 0.18, 0.025, 0.08) : 0, z = panel ? sunk(g, W, H, b, d * 0.7) : 0;
    if (panel && g.lv > 1) return;
    const iw = W - b, ih = H - b, T = ih * 0.72, top = ih * 0.42, sag = ih * 0.78, end = iw - T * 0.75;
    g.within(0, 0, 0, 1, () => {
      if (centre === 'none') {
        const n = o?.count ?? Math.max(1, Math.round(iw / (ih * 2))), st = (2 * end) / n;
        for (let i = 0; i < n; i++) swag(g, kind, -end + i * st, -end + (i + 1) * st, top, sag, T, d);
        for (let i = 0; i <= n; i++) tie(g, -end + i * st, top, T, d, ih * 1.2);
        return;
      }
      const ry = ih * 0.86, rx = centre === 'rosette' ? ry * 0.85 : centre === 'cartouche' ? Math.min(ih * 0.95, iw * 0.3) : ry * 0.74;
      for (const k of [-1, 1]) {
        const a = k * rx * 0.8, c = k * end;
        swag(g, kind, Math.min(a, c), Math.max(a, c), top, sag, T, d);
        tie(g, c, top, T, d, ih * 1.2);
        if (g.lv === 0 && end - rx > ih) {
          const x = (a + c) / 2, r = ih * 0.3;
          for (const t of [-1, 1]) g.leaf(x + t * r * 0.6, top, 0, t > 0 ? 0.25 : Math.PI - 0.25, r * 1.6, r * 0.8, d * 0.5, -t * 0.2);
          rose(g, x, top, 0, r, d * 0.7, 6, false);
        }
      }
      if (centre === 'rosette') rose(g, 0, 0, 0, rx, d, 8);
      else if (centre === 'cartouche') scrolled(g, 'oval', rx * 1.15, ih * 0.98, d * 1.1);
      else escutcheon(g, centre, rx, ry, d, 0);
    }, z);
  });
}


export type BandKind = 'scroll' | 'egg' | 'laurel' | 'wave' | 'guilloche' | 'key' | 'rosette' | 'bead';
export interface BandOpts extends CraftOpts { kind?: BandKind; d?: number;   framed?: boolean }

export function band(w: Target, s0: number, y0: number, s1: number, y1: number, width: number, o?: BandOpts) {
  const L = Math.hypot(s1 - s0, y1 - y0), kind = o?.kind ?? 'scroll', d = o?.d ?? clamp(width * 0.22, 0.015, 0.06), h = width / 2;
  return piece(w, `band${dims(L, width)}`, s0, y0, [0, L, -h, h, d], o, carved(trimOf(w, o)), (g) => {
    const framed = o?.framed ?? true;
    if (g.lv > 0) {
      if (framed) { g.tone(0.9).rect(0, L, -h, h, 0, d * 0.6); if (g.lv === 1) g.tone(1).rect(0, L, -h * 0.35, h * 0.35, d * 0.6, d); }
      return;
    }
    const f = framed ? width * 0.12 : 0, z = framed ? 0.006 : 0;
    if (framed) {
      g.tone(GROUND).fill([[0, -h + f], [L, -h + f], [L, h - f], [0, h - f]], z, 0.7);
      g.tone(1);
      for (const k of [-1, 1]) g.rect(0, L, k < 0 ? -h : h - f, k < 0 ? -h + f : h, 0, d, 0);
    }
    const A = h - f;
    const unit = (p: number) => { const n = clamp(Math.round(L / p), 1, 60); return [n, L / n] as const; };
    const lean = L / width > 16 || L > 4 || width < 0.16;
    g.within(0, 0, 0, 1, () => {
      switch (kind) {
        case 'scroll': {
          const [n, p] = unit(A * (lean ? 3.2 : 2.8)), per = lean ? 4 : 6, amp = A * 0.72;
          const stem = (x: number) => Math.sin((x / p) * Math.PI) * amp;
          g.strap(curve(n * per, (t) => [t * L, stem(t * L)]), 0, () => A * 0.24, () => d * 0.8, lean);
          for (let i = 0; i < n; i++) {
            const k = i % 2 ? -1 : 1, x = (i + 0.5) * p, r = Math.min(A * 0.52, p * 0.3), cy = -k * A * 0.12;
            const sp = spiral(x, cy, r, k * UP, -k, lean ? 0.85 : 1.1, lean ? 6 : 10, 0.3);
            g.strap([[x - p * 0.22, stem(x - p * 0.22)], ...sp], 0, (t) => A * mix(0.28, 0.16, t), () => d * 0.9, lean);
            if (!lean) { g.bead(x, cy, 0, A * 0.16, d, 5); if (i) g.leaf(i * p, 0, 0, k * 2.3, A * 0.75, A * 0.5, d * 0.7); }
          }
          break;
        }
        case 'egg': {
          const [n, p] = unit(A * 1.7);
          for (let i = 0; i < n; i++) {
            const x = (i + 0.5) * p;
            g.boss(x, 0, p * 0.3, A * 0.72, [[1, 0], [0.75, d * 0.75], [0, d]], lean ? 6 : 8, true);
            if (!lean) g.strap(curve(6, (t) => { const a = Math.PI * (0.9 + t * 1.2); return [x + Math.cos(a) * p * 0.4, Math.sin(a) * A * 0.88]; }), 0, () => A * 0.16, () => d * 0.6, true);
            if (i) g.leaf(i * p, A * 0.9, 0, -UP, A * 1.8, p * 0.2, d * 0.7);
          }
          break;
        }
        case 'laurel': {
          const [n, p] = unit(A * 1.1);
          g.tone(0.85).strap([[0, 0], [L, 0]], 0, () => A * 1.5, () => d * 0.5, true);
          g.tone(1);
          for (let i = 0; i < n; i++) {
            const x = i * p;
            for (const k of [-1, 1]) g.leaf(x, 0, d * 0.15, k * 0.6, Math.min(A * 1.5, (L - x) * 1.1), A * 0.9, d * 0.7);
            if (!lean) g.leaf(x + p * 0.4, 0, d * 0.45, 0, Math.min(p * 1.3, L - x - p * 0.4), A * 0.6, d * 0.55);
            if (i % 6 === 5) g.rect(x, x + p * 0.3, -A * 0.85, A * 0.85, 0, d * 1.05, 0);
          }
          break;
        }
        case 'wave': {
          const [n, p] = unit(A * 2.6);
          for (let i = 0; i < n; i++) {
            const x = i * p, cx = x + p * 0.55, sp = spiral(cx, 0, A * 0.72, -UP, 1, lean ? 0.9 : 1.25, lean ? 7 : 11, 0.25);
            g.strap([[x, -A * 0.72], ...sp], 0, (t) => A * mix(0.42, 0.18, t), () => d * 0.85, lean);
          }
          break;
        }
        case 'guilloche': {
          const [n, p] = unit(A * (lean ? 2.6 : 2.1));
          for (const k of [-1, 1]) g.strap(curve(n * (lean ? 3 : 6), (t) => [t * L, k * Math.sin(t * n * Math.PI) * A * 0.78]), 0, () => A * 0.3, () => d * (k > 0 ? 0.85 : 0.7), lean);
          for (let i = 0; i < n; i++) g.bead((i + 0.5) * p, 0, 0, A * 0.36, d, lean ? 4 : 6);
          break;
        }
        case 'key': {
          const [n, p] = unit(A * 2.4), t = A * 0.26;
          const U: P2[] = [[0, 0.15], [0, 0.85], [0.75, 0.85], [0.75, 0.4], [0.4, 0.4]];
          for (let i = 0; i < n; i++) {
            const P = U.map(([a, b]): P2 => [(i + 0.1 + a) * p, (b * 2 - 1) * A]);
            for (let j = 0; j + 1 < P.length; j++) { const [a, b] = [P[j], P[j + 1]]; g.rect(Math.min(a[0], b[0]) - t / 2, Math.max(a[0], b[0]) + t / 2, Math.min(a[1], b[1]) - t / 2, Math.max(a[1], b[1]) + t / 2, 0, d * (j % 2 ? 0.8 : 0.85), 0); }
          }
          g.rect(0, L, -A * 0.7 - t / 2, -A * 0.7 + t / 2, 0, d * 0.8, 0);
          break;
        }
        case 'rosette': {
          const [n, p] = unit(A * 2.6);
          if (lean) g.tone(0.9).strap([[0, 0], [L, 0]], 0, () => A * 0.3, () => d * 0.4, true);
          g.tone(1);
          for (let i = 0; i < n; i++) {
            const x = (i + 0.5) * p, r = Math.min(A, p / 2) * 0.95;
            if (lean) { for (let j = 0; j < 5; j++) g.leaf(x, 0, 0, (j / 5) * TAU, r, r * 0.8, d * 0.8); g.bead(x, 0, d * 0.3, r * 0.3, d * 0.7, 5); }
            else rose(g, x, 0, 0, r, d * 0.9, 6, false);
          }
          break;
        }
        case 'bead': {
          const [n, p] = unit(A * 3);
          for (let i = 0; i < n; i++) {
            g.boss((i + 0.35) * p, 0, p * 0.3, A * 0.85, [[1, 0], [0.7, d * 0.8], [0, d]], 6, true);
            g.leaf((i + 0.85) * p, -A * 0.9, 0, UP, A * 1.8, p * 0.22, d * 0.8);
          }
          break;
        }
        default: { const never: never = kind; return never; }
      }
    }, z);
  }, Math.atan2(y1 - y0, s1 - s0));
}


export interface SprayOpts extends CraftOpts { d?: number;   left?: boolean;   taper?: number }

export function spray(w: Target, s: number, y: number, len: number, h: number, o?: SprayOpts) {
  const d = o?.d ?? clamp(h * 0.18, 0.03, 0.12), taper = o?.taper ?? 0.35;
  return piece(w, `spray${dims(len, h)}`, s, y, o?.left ? [-len, 0, -h / 2, h / 2, d] : [0, len, -h / 2, h / 2, d], o, carved(trimOf(w, o)), (g) => {
    g.within(0, 0, 0, o?.left ? -1 : 1, () => {
      const n = clamp(Math.round(len / (h * 0.95)), 1, 6);
      const sz = Array.from({ length: n }, (_, i) => mix(1, taper, n > 1 ? i / (n - 1) : 0)), sum = sz.reduce((a, b) => a + b, 0);
      let x = 0, from: P2 = [0, 0];
      const stem: P2[] = [from];
      sz.forEach((k, i) => {
        const p = (len * k) / sum, A = (h / 2) * k, dir = i % 2 ? 1 : -1, r = Math.min(A * 0.6, p * 0.34), cx = x + p * 0.56, cy = dir * A * 0.12;
        const next: P2 = [x + p, dir * A * 0.1], crown: P2 = [cx, cy - dir * r];
        stem.push([x + p * 0.25, -dir * A * 0.6], [cx + r, cy], next);
        if (g.lv < 2) {
          g.strap(spline([from, [x + p * 0.22, -dir * A * 0.55], crown, [cx + r * 1.05, cy + dir * r * 0.2], next], g.pick(3, 1, 1)), 0, () => A * 0.26, () => d * 0.7);
          volute(g, cx, cy, 0, r, -dir * UP, -dir, d * 0.9);
          if (g.lv === 0) {
            g.leaf(x + p * 0.06, dir * A * 0.05, 0, dir * 0.75, Math.min(p * 0.6, A * 1.25), A * 0.62, d * 0.8, -dir * 0.25, d * 0.2, true);
            g.leaf(cx - r * 0.2, cy - dir * r, 0, -dir * 0.12, Math.min(p * 0.5, A * 1.1), A * 0.5, d * 0.6, dir * 0.2, 0, true);
            g.leaf(cx + r * 0.9, cy + dir * r * 0.3, d * 0.1, dir * 0.9, Math.min(p * 0.4, A * 0.95), A * 0.5, d * 0.7, -dir * 0.2);
            g.leaf(x + p * 0.02, -dir * A * 0.1, 0, -dir * 1.1, Math.min(p * 0.4, A * 0.85), A * 0.45, d * 0.6, dir * 0.2);
          }
        }
        x += p; from = next;
      });
      if (g.lv > 1) g.strap(stem, 0, (t) => h * mix(0.4, 0.4 * taper, t), () => d);
      else if (g.lv === 0) g.leaf(x - h * 0.1, from[1], 0, 0, h * 0.25, h * 0.16, d * 0.6);
    });
  });
}
