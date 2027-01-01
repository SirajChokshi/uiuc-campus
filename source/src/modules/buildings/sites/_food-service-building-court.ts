import { SURF, type P3 } from './_api.ts';
import { CONC, LAMP } from './_food-service-building-facade.ts';
import { B, L, R, T, hash, paint, type P2, type Pen } from './_food-service-building-kit.ts';

const CAST = paint(0xc9c6be, SURF.concrete);

export function openBench(g: Pen, len: number, y: number) {
  const h = len / 2, d = 0.36;
  g.use(CAST);
  if (!g.hi) { g.free(-h, h, y - 0.3, y + 0.46, -d, d, L | R | T); return; }
  g.use(CAST, 0.92).cube(-h, h, y - 0.4, y + 0.1, -d + 0.03, d - 0.03, 0.01, L | R | T);
  g.use(CAST);
  const n = Math.max(2, Math.round(len / 1.3));
  for (let i = 0; i <= n; i++) { const s = -h + 0.3 + (i * (len - 0.6)) / n; g.cube(s - 0.13, s + 0.13, y + 0.1, y + 0.34, -d + 0.08, d - 0.08, 0.01, L | R); }
  for (let i = 0; i < n; i++) { const a = -h + (i * len) / n; g.cube(a + 0.006, a + len / n - 0.006, y + 0.34, y + 0.47, -d, d, 0.015); }
  g.use(paint(0x4a4c4c, SURF.metal)).flat(-h + 0.1, -h + len / n - 0.1, y + 0.476, -d + 0.08, d - 0.08);
}

export function cubeBench(g: Pen, y: number) {
  g.use(CONC);
  if (!g.hi) { g.free(-0.35, 0.35, y - 0.2, y + 0.45, -0.35, 0.35, L | R | T); return; }
  g.use(CONC, 0.7).free(-0.3, 0.3, y - 0.2, y + 0.06, -0.3, 0.3, L | R);
  g.use(CONC).cube(-0.36, 0.36, y + 0.06, y + 0.46, -0.36, 0.36, 0.025);
}

export function lounge(g: Pen, y: number, c: number) {
  const S = paint(c);
  g.use(S);
  if (!g.hi) { g.free(-0.38, 0.38, y, y + 0.6, -0.35, 0.35, L | R | T); return; }
  const up = (p: P2[]): P2[] => p.map(([o, h]): P2 => [o, y + h]);
  g.use(S, 0.8).cheek(up([[-0.24, -0.1], [0.24, -0.1], [0.3, 0.3], [-0.26, 0.28]]), -0.27, 0.27, 1, true);
  g.use(S).cheek(up([[-0.28, 0.26], [0.32, 0.3], [0.38, 0.36], [0.36, 0.43], [-0.1, 0.37], [-0.3, 0.86], [-0.38, 0.9], [-0.45, 0.85]]), -0.3, 0.3, 1, true);
  g.use(S, 0.95);
  const arm: P2[] = [[-0.28, -0.1], [0.28, -0.1], [0.4, 0.52], [0.36, 0.6], [-0.3, 0.7], [-0.38, 0.64]];
  for (const d of [-1, 1]) {
    const at = ([o, h]: P2, t: number): P3 => [d * (0.29 + t + Math.max(0, h) * 0.12), y + h, o];
    g.face(arm.map((p) => at(p, 0.1)), [d, 0, 0], 0.95);
    g.face(arm.map((p) => at(p, 0)), [-d, 0, 0], 0.85);
    arm.forEach((p, i) => { const q = arm[(i + 1) % arm.length]; g.q(at(p, 0), at(q, 0), at(q, 0.1), at(p, 0.1), [0, p[0] - q[0], q[1] - p[1]], i > 1 && i < 4 ? 1 : 0.8); });
  }
}

export function sideTable(g: Pen, y: number) {
  if (!g.hi) return;
  g.use(paint(0xd8d8d4, SURF.metal));
  g.lathe(0, 0, [[0.2, y], [0.2, y + 0.02], [0.03, y + 0.04], [0.03, y + 0.46], [0.28, y + 0.46], [0.28, y + 0.49], [0, y + 0.49]], 12);
}

export function seatRun(g: Pen, pts: P3[]) {
  const H = 0.47, W = 0.27, n = pts.length;
  const dir = (i: number): P2 => { const a = pts[i], b = pts[i + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]); return [(b[0] - a[0]) / l, (b[2] - a[2]) / l]; };
  const off = pts.map((_, i): P2 => {
    const u = dir(Math.max(0, i - 1)), v = dir(Math.min(n - 2, i)), mx = -(u[1] + v[1]), mz = u[0] + v[0], l = Math.hypot(mx, mz), k = 1 / Math.max(0.5, (mx * -u[1] + mz * u[0]) / l);
    return [(mx / l) * k, (mz / l) * k];
  });
  const P = (i: number, w: number, h: number, along = 0): P3 => {
    const d = dir(Math.min(n - 2, i));
    return [pts[i][0] + off[i][0] * w + d[0] * along, pts[i][1] + h, pts[i][2] + off[i][1] * w + d[1] * along];
  };
  g.use(CAST);
  for (let i = 0; i + 1 < n; i++) {
    const d = dir(i), len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][2] - pts[i][2]);
    const e0 = i ? 0 : 0.45, e1 = i < n - 2 ? 0 : -0.45;
    const M = (t: number, w: number, h: number, cut = 0): P3 => {
      const a = P(i, w, h), b = P(i + 1, w, h);
      return [a[0] + (b[0] - a[0]) * t + d[0] * cut, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t + d[1] * cut];
    };
    const top = (t: number, w: number) => M(t, w, H), low = (t: number, w: number) => M(t, w, -0.35, t ? e1 : e0);
    g.q(top(0, -W), top(1, -W), top(1, W), top(0, W), [0, 1, 0]);
    for (const s of [-1, 1]) g.q(low(0, s * W), low(1, s * W), top(1, s * W), top(0, s * W), [-d[1] * s, 0, d[0] * s], 0.55, 1);
    if (!i) g.q(low(0, -W), low(0, W), top(0, W), top(0, -W), [-d[0], 0.6, -d[1]], 0.6, 1);
    if (i === n - 2) g.q(low(1, -W), low(1, W), top(1, W), top(1, -W), [d[0], 0.6, d[1]], 0.6, 1);
    if (!g.hi) continue;
    const bays = Math.max(1, Math.floor((len - 0.4) / 1.7));
    for (let k = 0; k < bays; k++) {
      const t0 = (0.35 + (k * (len - 0.7)) / bays + 0.18) / len, t1 = (0.35 + ((k + 1) * (len - 0.7)) / bays - 0.18) / len, sl = 0.16 / len;
      if (t1 - t0 < sl * 3) continue;
      for (const s of [-1, 1]) {
        const w = s * (W + 0.006);
        g.use(CAST, 0.8).q(M(t0 + sl, w, -0.3), M(t1, w, -0.3), M(t1 - sl, w, H - 0.13), M(t0, w, H - 0.13), [-d[1] * s, 0, d[0] * s], 0.9, 0.6);
      }
    }
    g.use(CAST, 0.72);
    if (g.close && i) g.q(M(0.004, -W, H + 0.005), M(0.004, -W, H + 0.005, 0.014), M(0.004, W, H + 0.005, 0.014), M(0.004, W, H + 0.005), [0, 1, 0]);
    g.use(CAST);
  }
}

export function bollard(g: Pen, y: number) {
  if (g.lod > 1) return;
  g.use(paint(0x7d8286, SURF.metal));
  if (!g.hi) { g.free(-0.09, 0.09, y, y + 1, -0.09, 0.09, L | R); return; }
  g.cyl(0, 0, y - 0.2, y + 0.82, 0.1, 10);
  g.use(LAMP).cyl(0, 0, y + 0.82, y + 0.95, 0.075, 10, 0.075, false);
  g.use(paint(0x9a9ea1, SURF.metal)).lathe(0, 0, [[0, y + 0.95], [0.11, y + 0.95], [0.11, y + 1.0], [0, y + 1.02]], 10);
}

export function readerPost(g: Pen, y: number) {
  if (!g.hi) return;
  g.use(paint(0xa9adb0, SURF.metal)).lathe(0, 0, [[0.13, y - 0.1], [0.13, y + 0.015], [0.09, y + 0.02], [0.09, y + 1.15], [0.07, y + 1.18], [0, y + 1.18]], 12);
  g.use(paint(0x26282b)).box(-0.05, 0.05, y + 0.95, y + 1.1, 0.07, 0.115, 0.006);
  g.use(paint(0x9fd0a8, SURF.lamp)).front(-0.015, 0.015, y + 1.06, y + 1.075, 0.12);
}

export function dishLamp(g: Pen, y: number) {
  const S = paint(0xc9cccd, SURF.metal), t = y + 4.2;
  if (!g.hi) { g.use(S).free(-0.05, 0.05, y, t, -0.05, 0.05, L | R); g.free(-0.35, 0.35, t + 0.35, t + 0.5, -0.35, 0.35); return; }
  g.use(S).cyl(0, 0, y - 0.3, t, 0.06, 8, 0.05, false);
  g.lathe(0, 0, [[0.06, t - 0.1], [0.12, t + 0.02], [0.1, t + 0.06]], 10);
  g.use(LAMP).lathe(0, 0, [[0.1, t + 0.06], [0, t + 0.1]], 10);
  g.use(S);
  for (let i = 0; i < 3; i++) { const a = i * 2.094, c = Math.cos(a), s = Math.sin(a); g.bar([c * 0.08, t, s * 0.08], [c * 0.36, t + 0.42, s * 0.36], 0.03); }
  g.lathe(0, 0, [[0, t + 0.36], [0.42, t + 0.44], [0.42, t + 0.48], [0, t + 0.52]], 14);
}

export function planter(g: Pen, s0: number, s1: number, o0: number, o1: number, y: number, h = 0.42) {
  const W = paint(0xd6d3cb, SURF.concrete), t = 0.14;
  g.use(W);
  if (!g.hi) { g.free(s0, s1, y - 0.4, y + h, o0, o1, L | R); return; }
  g.cube(s0, s1, y - 0.4, y + h, o1 - t, o1, 0.012, L | R | T);
  g.cube(s0, s1, y - 0.4, y + h, o0, o0 + t, 0.012, L | R | T);
  g.cube(s0, s0 + t, y - 0.4, y + h, o0 + t, o1 - t, 0, L | R | T);
  g.cube(s1 - t, s1, y - 0.4, y + h, o0 + t, o1 - t, 0, L | R | T);
  g.use(paint(0x4a3a2e)).flat(s0 + t, s1 - t, y + h - 0.1, o0 + t, o1 - t);
}

export function skylight(g: Pen, y: number, r: number) {
  g.use(paint(0xb9bcbc, SURF.metal)).free(-r, r, y, y + 0.35, -r, r, L | R);
  g.use(paint(0x4a5a64, SURF.glass));
  const e = r - 0.05, lo = y + 0.35, hi = y + 0.7;
  g.face([[-e, lo, e], [e, lo, e], [0, hi, 0]], [0, 1, 1]); g.face([[e, lo, -e], [-e, lo, -e], [0, hi, 0]], [0, 1, -1]);
  g.face([[e, lo, e], [e, lo, -e], [0, hi, 0]], [1, 1, 0]); g.face([[-e, lo, -e], [-e, lo, e], [0, hi, 0]], [-1, 1, 0]);
}

function hoop(g: Pen, s: number, y: number, o: number, w: number, t: number) {
  const r = 0.09, lean = 0.07, foot = w - lean, W = 0.11, H = 0.035;
  const pts: [number, number][] = g.close
    ? [[-w, t], [-foot - 0.012, r], [-foot + 0.02, 0.035], [-foot + r, 0.018], [foot - r, 0.018], [foot - 0.02, 0.035], [foot + 0.012, r], [w, t]]
    : [[-w, t], [-foot, 0.02], [foot, 0.02], [w, t]];
  for (let i = 0; i + 1 < pts.length; i++) g.bar([s, y + pts[i][1], o + pts[i][0]], [s, y + pts[i + 1][1], o + pts[i + 1][0]], W, H);
  if (g.close) g.bar([s, y + t, o - w - 0.05], [s, y + t, o + w + 0.05], W, H);
}

export function picnic(g: Pen, y: number) {
  const SLAT = paint(0xb4b2ad), HOOP = paint(0x1f2022), h = 1.05, T0 = y + 0.76, S0 = y + 0.46;
  g.use(SLAT);
  if (!g.hi) { g.flat(-h, h, T0, -0.42, 0.42); for (const o of [-0.72, 0.72]) g.flat(-h, h, S0, o - 0.16, o + 0.16); g.use(HOOP); for (const s of [-0.7, 0.7]) { g.side(s, y, T0, -0.3, 0.3, 1); g.side(s, y, T0, -0.3, 0.3, -1); } return; }
  const deck = (o: number, w: number, n: number, t: number) => {
    const k = g.close ? n : 2, st = w / k;
    for (let i = 0; i < k; i++) { const a = o - w / 2 + i * st; g.use(SLAT, 0.95 + hash(i, o + t) * 0.08).free(-h, h, t - 0.045, t, a + 0.008, a + st - 0.008, g.close ? L | R | T | B : L | R | T); }
    g.use(SLAT, 0.45).flat(-h, h, t - 0.03, o - w / 2 + 0.02, o + w / 2 - 0.02);
  };
  deck(0, 0.84, 7, T0);
  for (const o of [-0.72, 0.72]) deck(o, 0.34, 3, S0);
  g.use(HOOP);
  for (const s of [-0.72, 0.72]) {
    hoop(g, s, y, 0, 0.32, 0.7);
    for (const o of [-0.72, 0.72]) hoop(g, s, y, o, 0.13, 0.4);
  }
}
