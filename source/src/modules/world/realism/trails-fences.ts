import { securityFence } from './trails-security.ts';
import type { XZ } from '../../../core/data.ts';
import type { Barrier } from '../props.ts';
import { Line, dist, hash2, miters } from '../util.ts';
import { F, Kit, W, bend, shade, type Buf, type V3 } from './trails-mesh.ts';
import type { FenceLook } from './trails-plan.ts';

export type Style = FenceLook['style'] | 'picket' | 'rail' | 'boards' | 'slats' | 'split' | 'privacy';
export interface Run { pts: XZ[]; h: number; style: Style; color: number; side: number; screen?: number; ground: (x: number, z: number) => number; lod: number }

export function styleOf(b: Barrier, look?: FenceLook): Pick<Run, 'style' | 'color' | 'side' | 'screen' | 'h'> | null {
  if (look) return look;
  const t = b.tags ?? {}, what = `${t.fence_type ?? ''} ${t.material ?? ''} ${t.barrier ?? ''}`;
  const r = (style: Style, color: number) => ({ style, color, side: 1, h: b.h });
  switch (b.kind) {
    case 'chain': return /barbed|wire/.test(t.fence_type ?? '') && !/chain/.test(t.fence_type ?? '') ? r('farm', 0x6e665c) : r('link', 0x9a9d9c);
    case 'fence': return /rail/.test(what) ? r('rail', 0x24262a) : t.barrier === 'chain' ? null : r('picket', 0x1e1f21);
    case 'wood': return /weathered/.test(what) ? r('slats', 0x8a847c) : /split/.test(what) ? r('split', 0x7c6a58) : b.h > 1.4 ? r('privacy', 0x8a7058) : r('boards', 0x8a7058);
    default: return null;
  }
}

export const bayOf = (style: Style) => (style === 'backstop' ? 3.2 : style === 'link' || style === 'club' ? 3.05 : style === 'pad' ? 1.83 : style === 'farm' ? 4 : style === 'rail' ? 1.8 : 2.4);

export function buildRun(s: Buf, w: Buf, run: Run) {
  const { pts, h, ground: G, lod, style } = run;
  const line = new Line(pts);
  if (line.len < 0.3) return;
  const k = new Kit(s, w, lod); k.frame(0, 0, 0, 0);
  const at = (d: number, y: number, o = 0): V3 => { const [x, z] = line.pt(d, o); return [x, G(x, z) + y, z]; };
  const P = (p: XZ, y: number): V3 => [p[0], G(p[0], p[1]) + y, p[1]];
  const stations = (gap: number) => {
    const out: number[] = [0], corner = new Set([0]);
    for (let i = 1; i < pts.length; i++) {
      const a = line.s[i - 1], l = line.s[i] - a, n = Math.max(1, Math.ceil(l / gap - 0.1));
      for (let j = 1; j <= n; j++) out.push(a + (l * j) / n);
      if (i === pts.length - 1) corner.add(out.length - 1);
      else {
        const A = pts[i - 1], B = pts[i], C = pts[i + 1];
        const c = ((B[0] - A[0]) * (C[0] - B[0]) + (B[1] - A[1]) * (C[1] - B[1])) / ((l * dist(B, C)) || 1);
        if (c < 0.97) corner.add(out.length - 1);
      }
    }
    return { st: out, corner };
  };
  const path = (st: number[], y: number, o = 0) => {
    const q = st.map((d) => line.pt(d));
    if (o) { const m = miters(q); return q.map((p, i) => P([p[0] + m[i][0] * o, p[1] + m[i][1] * o], y)); }
    return q.map((p) => P(p, y));
  };
  const each = (st: number[], f: (a: V3, b: V3, l: number, i: number) => void) => {
    for (let i = 0; i < st.length - 1; i++) { const a = at(st[i], 0), b = at(st[i + 1], 0); f(a, b, st[i + 1] - st[i], i); }
  };
  const up = (p: V3, y: number, o = 0, n?: V3): V3 => (n ? [p[0] + n[0] * o, p[1] + y, p[2] + n[2] * o] : [p[0], p[1] + y, p[2]]);
  const right = (a: V3, b: V3): V3 => { const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; return [-(b[2] - a[2]) / l, 0, (b[0] - a[0]) / l]; };
  const local = (p: V3, yaw = 0) => k.frame(p[0], p[1], p[2], yaw);
  const world = () => { k.frame(0, 0, 0, 0); };
  const galv = run.color === 0x9a9d9c, finish = galv ? F.galv : F.paint;
  const yawOf = (a: V3, b: V3) => Math.atan2(-(b[2] - a[2]), b[0] - a[0]);

  if (style === 'link' || style === 'club' || style === 'backstop') {
    const { st, corner } = stations(bayOf(style)), tall = h > 2.6, big = style === 'backstop';
    const mesh = big ? 0.05 : 0.055;
    st.forEach((d, i) => {
      const p = at(d, 0), end = corner.has(i), r = (big ? 0.06 : 0.03) * (end ? 1.4 : 1) * (tall && !big ? 1.25 : 1);
      local(p);
      k.footing(0, 0, big ? 0.3 : 0.16);
      k.fin(finish, run.color, 0.45);
      k.tube([[0, -0.2, 0], [0, h + 0.04, 0]], r, 8, false);
      if (k.near) {
        k.lathe(0, h + 0.03, 0, [[r * 1.12, 0], [r * 1.12, 0.02], [r * 0.8, 0.05], [0, 0.065]], 8);
        if (end) for (let y = 0.3; y < h; y += 0.38) k.tube([[0, y, 0], [0, y + 0.022, 0]], r + 0.006, 6, false);
      }
    });
    world();
    const o = run.side * (big ? 0.07 : 0.04);
    const rail = (y: number, r: number, off = 0) => { s.floor = NaN; k.fin(finish, run.color, 0.4); s.a0 = y; const p = path(st, y, off); for (let i = 0; i < p.length - 1; i += 6) k.tube(p.slice(i, i + 7), r, 6, false); };
    rail(h, big ? 0.04 : 0.021);
    if (tall) rail(h * 0.5, big ? 0.035 : 0.02);
    if (tall || style === 'club') rail(0.08, big ? 0.03 : 0.02); 
    if (k.near) for (const i of corner) for (const j of [i - 1, i + 1]) {
      if (j < 0 || j >= st.length) continue;
      world();
      if (!tall) k.tube([at(st[i], h * 0.5), at(st[j], h * 0.5)], 0.02, 8, false);
      const dir = Math.sign(j - i), q = at(st[i] + dir * 0.07, 0, o);
      local(q); k.fin(finish, run.color, 0.4); k.tube([[0, 0.07, 0], [0, h - 0.02, 0]], 0.009, 4, false);
    }
    world();
    each(st, (a, b, l) => {
      const n = right(a, b), A = up(a, 0.06, o, n), B = up(b, 0.06, o, n);
      k.panel(W.link, run.color, mesh, 0.0045, A, B, up(B, h - 0.06), up(A, h - 0.06));
      if (style === 'club' && run.screen !== undefined && l > 1) {
        const q = o + run.side * 0.03, e = 0.015 / l, L = (t: number, y: number): V3 => [a[0] + (b[0] - a[0]) * t + n[0] * q, a[1] + (b[1] - a[1]) * t + y, a[2] + (b[2] - a[2]) * t + n[2] * q];
        const top = Math.min(h - 0.5, 2.6);
        world(); s.floor = NaN; k.fin(F.cloth, run.screen, 0.35); s.a0 = 1;
        k.cloth(k.near ? 6 : 1, k.near ? 4 : 1, (u, v) => { const p = L(e + u * (1 - 2 * e), 0.15 + v * (top - 0.15)), bl = Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * 0.035 * run.side; return [p[0] + n[0] * bl, p[1], p[2] + n[2] * bl]; }, l, top);
      }
      if (big) {
        const lean = run.side * 1.1, C = up(b, h, 0), D = up(a, h, 0), C2 = up(b, h + 1.3, lean, n), D2 = up(a, h + 1.3, lean, n);
        k.panel(W.link, run.color, mesh, 0.0045, D, C, C2, D2);
        s.floor = NaN; k.fin(finish, run.color, 0.4); s.a0 = h;
        k.tube([D, D2], 0.03, 6, false); k.tube([D2, C2], 0.03, 6, false); k.tube([C, C2], 0.03, 6, false);
      }
    });
    return;
  }

  if (style === 'pad') {
    const { st } = stations(bayOf(style));
    each(st, (a, b, l) => {
      const yaw = yawOf(a, b), m: V3 = [(a[0] + b[0]) / 2, Math.min(a[1], b[1]), (a[2] + b[2]) / 2];
      local(m, yaw);
      const z = run.side * 0.1, hh = h + Math.abs(a[1] - b[1]);
      k.fin(F.vinyl, run.color, 0.4);
      k.box(0, hh / 2 - 0.1, z, l - 0.012, hh + 0.2, 0.14, 0.04);
      k.fin(F.vinyl, 0xe0b020, 0.3); k.box(0, hh - 0.05, z, l - 0.006, 0.12, 0.16, 0.02);
      k.fin(F.paint, 0x26282a); k.post(-l / 2, -0.03 * run.side, -0.2, hh, 0.045, 8);
      if (k.near) for (const y of [0.4, hh * 0.55]) k.box(0, y, -0.0, l, 0.05, 0.04, 0.005);
    });
    return;
  }

  if (style === 'farm') {
    const { st, corner } = stations(bayOf(style));
    st.forEach((d, i) => {
      local(at(d, 0));
      if (corner.has(i)) { k.fin(F.wood, 0x6e5e4e, 0.7); k.rod([0, -0.2, 0], [0, h + 0.15, 0], 0.08, 8); }
      else { k.fin(F.paint, 0x2f4a34, 0.8); k.box(0, h / 2 - 0.05, 0, 0.04, h + 0.3, 0.04, 0); }
    });
    world();
    each(st, (a, b) => k.panel(W.strand, 0x6a645c, 0.26, 0.006, up(a, 0.2), up(b, 0.2), up(b, h), up(a, h)));
    return;
  }

  if (style === 'picket') {
    const { st } = stations(bayOf(style));
    for (const d of st) {
      local(at(d, 0)); k.fin(F.paint, run.color, 0.35);
      k.box(0, h / 2 - 0.05, 0, 0.064, h + 0.2, 0.064, 0.006);
      if (k.near) { k.box(0, h + 0.065, 0, 0.08, 0.03, 0.08, 0.01); k.lathe(0, h + 0.08, 0, [[0.03, 0], [0.012, 0.05], [0, 0.06]], 6); }
    }
    world();
    each(st, (a, b, l) => {
      const y0 = 0.12;
      local(a, yawOf(a, b));
      const slope = (b[1] - a[1]) / l;
      k.fin(F.paint, run.color, 0.35);
      for (const y of [y0 + 0.06, h - 0.22, h - 0.06]) if (y !== h - 0.06 || h > 1.2) k.beam([0, y, 0], [l, y + slope * l, 0], 0.035, 0.035, 0.004);
      const n = Math.max(1, Math.round(l / 0.12));
      if (!k.near) { k.panel(W.bars, run.color, l / n, 0.02, [0, y0, 0], [l, y0 + slope * l, 0], [l, h + slope * l, 0], [0, h, 0]); return; }
      for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n) * l; k.box(x, (y0 + h) / 2 + slope * x, 0, 0.019, h - y0, 0.019, 0); }
    });
    return;
  }

  if (style === 'security') { securityFence(k, pts, h, G); return; }

  if (style === 'rail') { handrail(k, path(stations(bayOf(style)).st, 0), h, run.color); return; }

  const { st } = stations(bayOf(style));
  const tint = (i: number, j = 0) => shade(run.color, 0.82 + 0.3 * hash2(Math.round(pts[0][0]) + i, j, 11));
  st.forEach((d, i) => { local(at(d, 0)); k.fin(F.wood, tint(i, 99), 0.6); if (style === 'split') k.rod([0, -0.2, 0], [0, h, 0], 0.075, 7); else k.box(0, h / 2 - 0.1, 0, 0.1, h + 0.2, 0.1, 0.008); });
  each(st, (a, b, l, i) => {
    local(a, yawOf(a, b));
    const sl = b[1] - a[1];
    if (style === 'boards' || style === 'split') {
      for (const f of style === 'split' ? [0.3, 0.6, 0.9] : [0.45, 0.9]) {
        k.fin(F.wood, tint(i, f * 10), 0.6);
        if (style === 'split') k.sweep(bend([[-0.05, h * f, 0], [l / 2, h * f + sl / 2 - 0.02, 0.01], [l + 0.05, h * f + sl, 0]], 0.2, 1), [[-0.035, -0.04], [0.04, -0.05], [0.045, 0.03], [0, 0.06], [-0.04, 0.02]]);
        else k.beam([0, h * f, 0.07], [l, h * f + sl, 0.07], 0.04, 0.14);
      }
      return;
    }
    if (style === 'slats') {
      const rows = Math.round(h / 0.25), bh = h / rows;
      if (!k.near) { k.fin(F.wood, tint(i), 0.5); k.box(l / 2, h / 2 + sl / 2, 0, l, h, 0.04, 0); return; }
      k.fin(F.wood, shade(run.color, 0.45), 0.5); k.box(l / 2, h / 2 + sl / 2, 0, l, h, 0.02, 0);
      for (let r = 0; r < rows; r++) { k.fin(F.wood, tint(i, r), 0.5); k.s.floor = a[1]; k.box(l / 2, (r + 0.5) * bh + sl / 2, 0, l - 0.1, bh - 0.012, 0.05, 0.006); }
      k.fin(F.wood, tint(i, 50), 0.5); k.box(l / 2, h + 0.03 + sl / 2, 0, l + 0.02, 0.05, 0.18, 0.01);
      return;
    }
    k.fin(F.wood, tint(i, 1), 0.6);
    for (const y of [0.3, h / 2, h - 0.25]) k.beam([0, y, 0.06], [l, y + sl, 0.06], 0.04, 0.09);
    if (!k.near) { k.box(l / 2, h / 2 + sl / 2, 0.09, l, h, 0.02, 0); return; }
    const n = Math.round(l / 0.145);
    for (let j = 0; j < n; j++) {
      const x = ((j + 0.5) / n) * l, top = h + (sl * x) / l + (hash2(i, j, 3) - 0.5) * 0.02, bw = l / n - 0.006;
      k.fin(F.wood, tint(i, j), 0.6);
      k.box(x, (top + (sl * x) / l) / 2, 0.09, bw, top - (sl * x) / l, 0.018, 0);
    }
  });
}

function handrail(k: Kit, pts: V3[], h: number, color: number) {
  if (pts.length < 2) return;
  for (const p of pts) {
    k.frame(p[0], p[1], p[2], 0); k.fin(F.paint, color, 0.35);
    k.tube([[0, -0.05, 0], [0, h, 0]], 0.021, 10, false);
    if (k.near) k.lathe(0, -0.02, 0, [[0.06, 0], [0.06, 0.03], [0.03, 0.045], [0.022, 0.05]], 10);
  }
  k.frame(0, 0, 0, 0); k.s.floor = NaN; k.fin(F.paint, color, 0.35); k.s.a0 = 1;
  const lift = (y: number): V3[] => pts.map((p) => [p[0], p[1] + y, p[2]]);
  const top = lift(h);
  k.tube(k.near ? bend(top, 0.15, 4) : top, 0.024, 10);
  k.tube(lift(h * 0.5), 0.019, 8);
}
