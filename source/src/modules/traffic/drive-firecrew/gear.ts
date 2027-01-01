
import { CHEST, HEAD, HIPS, NECK, foot, fore, hand, shin, sx, thigh, toe, upper } from '../../characters/rig.ts';
import type { Fit, Girth } from './fit.ts';
import { CLOTH, type Job } from './looks.ts';
import { Build, FREE, TAU, add, clamp, mix, one, sm, two, unit, type P3, type Paint, type Shape } from './mesh.ts';

const ink = (c: string, f: Paint['f'] = 'cloth', k = 1): Paint => ({ c, f, k });
const LIME = ink('#c9d92a', 'tape'), SILVER = ink('#d5d8da', 'tape'), BLACK = ink('#1b1b1d', 'rubber'), STRAP = ink('#232326', 'weave'), STEEL = ink('#b9bcc0', 'metal');

function band(B: Build, g: Girth, y0: number, y1: number, off: number, p: Paint, n = 20, a0 = 0, a1 = TAU, at: (y: number, a: number, o: number) => P3 = (y, a, o) => g.point(y, a, o), lip = true) {
  const full = a1 - a0 >= TAU - 1e-3, e = Math.min(0.2, 0.006 / (y1 - y0));
  B.sheet(B.seg(n, 8), lip ? [0, e, 1 - e, 1] : 1, (u, v) => at(mix(y0, y1, v), mix(a0, a1, u), lip && (v === 0 || v === 1) ? off - 0.008 : off), p, { wrap: full, inside: (q) => g.centre(q[1]) });
}
function trim(B: Build, g: Girth, y: number, h: number, off: number, n = 20, at?: (y: number, a: number, o: number) => P3, edge = LIME) {
  const c = h * 0.3;
  const on = at ?? ((yy: number, a: number, o: number) => g.point(yy, a, o));
  band(B, g, y - h / 2, y - h / 2 + c, off, edge, n, 0, TAU, on, false);
  band(B, g, y - h / 2 + c, y + h / 2 - c, off, SILVER, n, 0, TAU, on, false);
  band(B, g, y + h / 2 - c, y + h / 2, off, edge, n, 0, TAU, on, false);
  for (const [e, d] of [[y - h / 2, 1], [y + h / 2, -1]]) B.sheet(B.seg(n, 8), 1, (u, v) => on(e, u * TAU, v ? off : off - 0.012), edge, { wrap: true, out: [0, -d, 0] });
}
function patch(B: Build, g: Girth, a: number, half: number, y0: number, y1: number, off: number, p: Paint, at: (y: number, a: number, o: number) => P3 = (y, a, o) => g.point(y, a, o)) {
  B.sheet(B.seg(6, 3), [0, 0.12, 0.5, 0.88, 1], (u, v) => {
    const edge = u === 0 || u === 1 || v === 0 || v === 1;
    return at(mix(y0, y1, v), a + (u * 2 - 1) * half, edge ? off - 0.012 : off);
  }, p, { inside: (q) => g.centre(q[1]) });
}

function gloves(B: Build, F: Fit, p: Paint, off: number) {
  if (!F.gloves) return;
  for (const G of F.gloves) {
    const s = B.n;
    for (let i = 0; i < G.bind.length; i++) {
      const n: P3 = [G.nrm[i * 3], G.nrm[i * 3 + 1], G.nrm[i * 3 + 2]], q: P3 = [G.pos[i * 3], G.pos[i * 3 + 1], G.pos[i * 3 + 2]];
      B.vert(add(q, n, off), n, p, 1, G.bind[i]);
    }
    for (const i of G.index) B.index.push(s + i);
  }
}

function boots(B: Build, F: Fit, top: number, upperInk: Paint, sole: Paint, cuff?: Paint) {
  for (const s of [0, 1]) {
    const f = F.feet[s], L = F.legs[s], tb = F.J[toe(s)][2], ank = F.J[foot(s)];
    const heel = f.heel + 0.012, tip = f.toe - 0.014, w = f.w + 0.012;
    const cap = (v: number) => Math.max(0.03, Math.sqrt(Math.max(0, 1 - Math.abs(v * 2 - 1) ** 4)));
    const wide = (v: number) => w * mix(0.78, 1, sm(0.2, 0.68, v));
    B.bind = (p) => two(toe(s), foot(s), sm(tb - 0.03, tb + 0.03, p[2]));
    const H = 0.034;
    B.sheet(B.seg(12, 8), B.seg(12, 6), (u, v) => {
      const a = (u - 0.5) * Math.PI * 1.12, c = cap(v), h = (mix(0.14, 0.092, sm(0.32, 0.72, v)) - H) * c ** 0.55;
      return [f.x + Math.sin(a) * wide(v) * c, H - 0.004 + Math.max(Math.cos(a), -0.08) * h, mix(heel, tip, v)];
    }, upperInk, { inside: (q) => [f.x, H, clamp(q[2], tip + 0.05, heel - 0.05)] });
    const sq = (x: number) => Math.sign(x) * Math.abs(x) ** 0.4;
    B.sheet(B.seg(8, 6), B.seg(10, 6), (u, v) => {
      const a = u * TAU, c = Math.max(cap(v), 0.06);
      return [f.x + sq(Math.cos(a)) * (wide(v) * c + 0.005), H / 2 - 0.002 + sq(Math.sin(a)) * (H / 2 + 0.002), mix(heel + 0.005, tip - 0.005, v)];
    }, sole, { wrap: true, inside: (q) => [f.x, H / 2, clamp(q[2], tip + 0.05, heel - 0.05)] });
    B.bind = (p) => two(foot(s), shin(s), sm(ank[1] - 0.01, ank[1] + 0.07, p[1]));
    const shaft = (y: number, a: number, o: number): P3 => {
      const c = L.centre(Math.max(y, 0.16)), r = Math.max(L.reach(Math.max(y, 0.14), a), 0.05) + 0.012 + o + 0.006 * sm(0.12, top, y);
      return [c[0] + Math.sin(a) * r, y, c[2] - Math.cos(a) * r * 1.08];
    };
    B.sheet(B.seg(14, 8), 4, (u, v) => shaft(mix(0.06, top, v), u * TAU, 0), upperInk, { wrap: true, inside: (q) => L.centre(q[1]) });
    band(B, L, top - 0.03, top + 0.004, 0.004, cuff ?? upperInk, 14, 0, TAU, shaft);
  }
}

function helmet(B: Build, F: Fit, shell: string, lead: boolean) {
  const { c, w, d, top } = F.head, paint = ink(shell, 'gloss'), dark = ink(shell, 'gloss', 0.7);
  B.bind = one(HEAD);
  const W = w + 0.03, D = d + 0.03, H = top - c[1] + 0.04;
  const rim = (a: number) => c[1] + 0.004 - 0.035 * sm(0.6, 2.6, Math.abs(Math.atan2(Math.sin(a), Math.cos(a))));
  const dome = (a: number, v: number, o = 0): P3 => {
    const t = v * Math.PI / 2, k = Math.cos(t) ** 0.85, rib = 0.004 * Math.max(0, Math.cos(a * 8)) ** 6 * sm(0.1, 0.4, v);
    return [Math.sin(a) * (W * k + o + rib), rim(a) + (H + (c[1] - rim(a))) * Math.sin(t) ** 0.9 + o * v, c[2] + 0.005 - Math.cos(a) * (D * k + o + rib)];
  };
  const mid: P3 = [0, c[1], c[2]];
  B.sheet(B.seg(32, 14), B.seg(9, 5), (u, v) => dome(u * TAU, v), paint, { wrap: true, inside: mid });
  const brim = (a: number, v: number, dy = 0): P3 => {
    const back = sm(0.8, 3.0, Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))), len = mix(0.04, 0.115, back) - 0.012 * Math.sin(a) ** 2;
    const p = dome(a, 0), r = len * v;
    return [p[0] + Math.sin(a) * r, p[1] - (0.012 + 0.03 * back) * v * v + 0.006 * Math.sin(v * Math.PI) + dy, p[2] - Math.cos(a) * r];
  };
  B.sheet(B.seg(32, 14), 3, (u, v) => brim(u * TAU, v, 0.004), paint, { wrap: true, out: [0, 1, 0] });
  B.sheet(B.seg(32, 14), 2, (u, v) => brim(u * TAU, v, -0.005), dark, { wrap: true, out: [0, -1, 0] });
  B.sheet(B.seg(32, 14), 1, (u, v) => brim(u * TAU, 1, mix(-0.006, 0.005, v)), BLACK, { wrap: true, inside: mid });
  const comb: P3[] = [];
  for (let i = 0; i <= 14; i++) { const t = i / 14; comb.push(t < 0.5 ? dome(0, mix(0.35, 1, t * 2), 0.004) : dome(Math.PI, mix(1, 0.15, t * 2 - 1), 0.004)); }
  B.tube(comb, (v) => [0.011, 0.006 + 0.012 * Math.sin(v * Math.PI)], paint, 6, [0, 0, 1]);
  for (const a of [1.15, 2.0, 2.75, -1.15, -2.0, -2.75]) B.sheet(3, 2, (u, v) => dome(a + (u - 0.5) * mix(0.42, 0.3, v), mix(0.1, 0.3, v), 0.005), LIME, { inside: mid });
  const base = dome(0, 0.12, 0.012), lean = 0.28;
  const on = (x: number, y: number, z: number): P3 => [x, base[1] + y, base[2] + y * lean - z + Math.abs(x) * 0.35];
  const shield = (k: number, z: number, p: Paint) => B.sheet(B.seg(10, 6), 5, (u, v) => {
    const hw = (0.046 * Math.sin(Math.PI * (0.12 + 0.8 * v)) ** 0.5 * (v < 0.3 ? mix(0.5, 1, v / 0.3) : 1)) * k;
    return on((u * 2 - 1) * hw * 0.85, 0.045 + (v - 0.5) * 0.1 * k, z);
  }, p, { out: [0, 0, -1] });
  shield(1, 0.012, ink(lead ? '#e9e4d6' : '#1c1a19', 'satin'));
  shield(0.72, 0.015, ink(lead ? '#a3201b' : '#b3261e', 'satin'));
  for (const x of [-0.009, 0.009]) B.box([0, 0, 0], [0.005, 0.012, 0.002], ink('#e8c04a', 'metal'), (p) => on(p[0] + x, p[1] + 0.047, p[2] + 0.017));
  B.blob([0, 0, 0], [0.012, 0.01, 0.01], ink('#c9a23a', 'metal'), 0.8, 8, (p) => on(p[0], p[1] + 0.098, p[2] + 0.01));
  const flap = ink('#2a2724', 'weave');
  B.sheet(B.seg(18, 10), 3, (u, v) => {
    const a = mix(1.15, TAU - 1.15, u), p = dome(a, 0, -0.018), drop = mix(0.07, 0.11, sm(1.3, 2.8, Math.min(a, TAU - a)));
    return [p[0] * (1 + 0.06 * v), p[1] + 0.01 - drop * v, c[2] + (p[2] - c[2]) * (1 + 0.12 * v)];
  }, flap, { inside: (q) => [0, q[1], c[2]] });
  for (const s of [-1, 1]) B.tube([[s * (w + 0.012), rim(1.4) + 0.005, c[2] - 0.01], [s * (w - 0.004), c[1] - 0.09, c[2] - 0.03], [s * 0.045, c[1] - 0.155, c[2] - 0.06], [0, c[1] - 0.168, c[2] - 0.07]], () => [0.002, 0.008], STRAP, 4, [0, 0, 1]);
}

function strap(B: Build, path: P3[], out: (p: P3) => P3, width: number, p: Paint) {
  const N = path.length - 1;
  B.sheet(B.seg(4, 2), N, (u, v) => {
    const i = Math.round(v * N), q = path[i], n = unit(out(q)), lift = u === 0 || u === 1 ? -0.01 : 0.006;
    return add(add(q, [1, 0, 0], (u - 0.5) * width), n, lift);
  }, p, { inside: (q) => add(q, unit(out(q)), -0.2) });
}

function firefighter(B: Build, F: Fit, lead: boolean) {
  const T = F.trunk, hip = F.J[thigh(0)][1], sh = F.J[upper(0)][1], nk = F.J[NECK][1], wr = F.J[hand(0)][1];
  const coat = ink(CLOTH.firefighter.shirt, 'weave', 0.9), seam = ink(CLOTH.firefighter.shirt, 'weave', 0.62), legs = ink(CLOTH.firefighter.pants, 'weave', 0.85);
  helmet(B, F, lead ? '#d9a514' : '#b3201a', lead);

  const hem = hip - 0.13, chestY = sh - 0.12;
  const hang = (y: number, a: number) => {
    let r = T.reach(y, a);
    for (let k = 1; k <= 6; k++) { const yy = y + k * 0.05; if (yy <= chestY + 0.02) r = Math.max(r, T.reach(yy, a) - k * 0.007); }
    return r;
  };
  const shell = (y: number, a: number, o = 0): P3 => {
    const yy = Math.max(y, hip - 0.04), c = T.centre(yy), flare = 0.018 * sm(hip + 0.05, hem, y);
    const fold = 0.006 * Math.sin(a * 9 + y * 6) * sm(sh - 0.2, hem, y) + 0.003 * Math.sin(a * 5 - y * 23);
    const r = hang(yy, a) + 0.018 + fold + flare + o + (Math.cos(a) > 0 ? 0.015 * sm(hip, hem, y) * Math.cos(a) : 0);
    return [c[0] + Math.sin(a) * r, y, c[2] - Math.cos(a) * r];
  };
  B.bind = F.torso;
  const neck: P3 = [0, nk, F.J[NECK][2] - 0.01];
  const yoke = (a: number, v: number, o = 0): P3 => {
    const p = shell(sh - 0.03, a, o), q: P3 = [Math.sin(a) * (0.085 + o), nk - 0.012 - 0.02 * Math.max(0, Math.cos(a)), neck[2] - Math.cos(a) * (0.085 + o)];
    const k = v * v, up = Math.sin(v * Math.PI / 2);
    return [mix(p[0], q[0], k * 0.6 + v * 0.4), mix(p[1], q[1], up), mix(p[2], q[2], k * 0.6 + v * 0.4)];
  };
  const folds = (u: number, v: number) => 0.86 + 0.14 * sm(0, 0.5, v) - 0.05 * (0.5 + 0.5 * Math.sin(u * TAU * 7 + v * 5));
  B.sheet(B.seg(28, 14), B.seg(12, 6), (u, v) => shell(mix(hem, sh - 0.03, v), u * TAU), coat, { wrap: true, inside: (q) => T.centre(q[1]), shade: folds });
  B.sheet(B.seg(28, 14), 5, (u, v) => yoke(u * TAU, v), coat, { wrap: true, inside: [0, sh - 0.15, 0.02] });
  B.sheet(B.seg(28, 14), 1, (u, v) => shell(mix(hem, hem + 0.08, v), u * TAU, -0.008), seam, { wrap: true, inside: (q) => { const c = T.centre(q[1]); return [q[0] * 3, q[1], c[2] + (q[2] - c[2]) * 3]; } });
  patch(B, T, 0, 0.16, hem + 0.005, sh - 0.04, 0.01, seam, shell);
  for (const y of [hip + 0.04, hip + 0.24]) { const p = shell(y, 0, 0.016); B.box(p, [0.022, 0.008, 0.005], STEEL); }
  for (const s of [-1, 1]) { patch(B, T, s * 0.85, 0.36, hem + 0.12, hem + 0.27, 0.014, coat, shell); patch(B, T, s * 0.85, 0.38, hem + 0.23, hem + 0.285, 0.02, seam, shell); }
  trim(B, T, hem + 0.06, 0.075, 0.006, 28, shell);
  trim(B, T, sh - 0.17, 0.075, 0.006, 28, shell);
  B.bind = (p) => two(CHEST, NECK, 0.3 * sm(nk - 0.02, nk + 0.05, p[1]));
  const collar = (u: number, v: number, o: number): P3 => { const a = mix(0.18, TAU - 0.18, u), r = 0.088 + o + 0.012 * v; return [Math.sin(a) * r, nk - 0.035 - 0.02 * Math.max(0, Math.cos(a)) + v * 0.085, neck[2] - Math.cos(a) * r]; };
  B.sheet(B.seg(18, 10), 2, (u, v) => collar(u, v, 0.008), coat, { inside: (q) => [0, q[1], neck[2]] });
  B.sheet(B.seg(18, 10), 1, (u, v) => collar(u, v, -0.004), ink('#2a2724', 'weave'), { inside: (q) => [q[0] * 3, q[1], neck[2] + (q[2] - neck[2]) * 3] });
  B.sheet(B.seg(18, 10), 1, (u, v) => collar(u, 1, mix(-0.004, 0.008, v)), seam, { out: [0, 1, 0] });

  for (const s of [0, 1]) {
    const A = F.arms[s], L = F.legs[s], el = F.J[fore(s)][1];
    const sleeve = (y: number, a: number, o = 0): P3 => {
      const yy = clamp(y, wr + 0.03, sh - 0.06), c = A.centre(yy), r = Math.max(A.reach(yy, a), mix(0.038, 0.05, sm(wr, sh, y))) + 0.013 + o + 0.004 * Math.sin(y * 45 + a * 2);
      return [c[0] + Math.sin(a) * r, y, c[2] - Math.cos(a) * r];
    };
    B.bind = F.shoulder(s);
    B.sheet(B.seg(14, 8), B.seg(10, 5), (u, v) => sleeve(mix(wr + 0.015, sh - 0.02, v), u * TAU), coat, { wrap: true, inside: (q) => A.centre(q[1]), shade: folds });
    const top = A.centre(sh - 0.06);
    B.blob([top[0] - sx(s) * 0.014, sh - 0.03, top[2]], [0.064, 0.062, 0.07], coat, 1, 12);
    trim(B, A, wr + 0.11, 0.07, 0.005, 14, sleeve);
    trim(B, A, el + 0.1, 0.06, 0.005, 14, sleeve);
    B.bind = F.arm(s);
    band(B, A, wr - 0.005, wr + 0.03, -0.004, ink('#2a2724', 'weave'), 12, 0, TAU, sleeve);

    const knee = F.J[shin(s)][1];
    const leg = (y: number, a: number, o = 0): P3 => {
      const c = L.centre(y), r = Math.max(L.reach(y, a), mix(0.064, 0.082, sm(0.2, 0.8, y))) + 0.012 + o + 0.005 * Math.sin(y * 38 + a * 2 + s);
      return [c[0] + Math.sin(a) * r, y, c[2] - Math.cos(a) * r];
    };
    B.bind = F.leg(s);
    B.sheet(B.seg(16, 8), B.seg(12, 6), (u, v) => leg(mix(0.2, hip - 0.06, v), u * TAU, -0.02 * sm(hip - 0.2, hip - 0.06, v)), legs, { wrap: true, inside: (q) => L.centre(q[1]), shade: folds });
    trim(B, L, 0.3, 0.075, 0.005, 16, leg);
    patch(B, L, 0, 0.85, knee - 0.09, knee + 0.09, 0.01, ink(CLOTH.firefighter.pants, 'weave', 0.45), leg);
    patch(B, L, sx(s) * 1.5, 0.5, knee + 0.1, knee + 0.26, 0.016, legs, leg);
  }
  boots(B, F, 0.24, ink('#1d1c1b', 'rubber'), ink('#121212', 'rubber'), ink('#c8a21c', 'rubber'));
  gloves(B, F, ink('#3b3027', 'satin'), 0.005);

  B.bind = F.torso;
  for (const s of [-1, 1]) {
    const x = s * 0.105, path: P3[] = [], fa = T.toward(x, sh - 0.05, -1), ba = T.toward(x, sh - 0.05, 1);
    for (let i = 0; i <= 6; i++) { const y = mix(hip + 0.16, sh - 0.03, i / 6); path.push(shell(y, T.toward(x, y, -1), 0.012)); }
    for (const v of [0.2, 0.4, 0.6]) path.push(yoke(fa, v, 0.014));
    const f = path[path.length - 1], b = yoke(ba, 0.6, 0.014);
    path.push([(f[0] + b[0]) / 2, Math.max(f[1], b[1]) + 0.022, (f[2] + b[2]) / 2]);
    for (const v of [0.6, 0.4, 0.2]) path.push(yoke(ba, v, 0.014));
    for (let i = 0; i <= 3; i++) { const y = mix(sh - 0.03, sh - 0.15, i / 3); path.push(shell(y, T.toward(x, y, 1), 0.012)); }
    strap(B, path, (q) => [0, Math.max(0, q[1] - (sh - 0.08)) * 1.5, q[2] - 0.03], 0.05, STRAP);
  }
  band(B, T, hip + 0.13, hip + 0.18, 0.014, STRAP, 28, 0, TAU, shell);
  B.box(shell(hip + 0.155, 0, 0.02), [0.03, 0.022, 0.006], STEEL);
  B.bind = one(CHEST);
  let back = 0;
  for (let y = hip + 0.15; y < sh; y += 0.05) back = Math.max(back, shell(y, Math.PI)[2]);
  const y0 = hip + 0.14, len = 0.46, z = back + 0.085;
  B.blob([0, y0 + len / 2, back + 0.012], [0.1, 0.24, 0.014], BLACK, 0.4, 10);
  const o: P3 = [0, y0, z], up: P3 = [0, 1, 0];
  B.lathe(o, up, [[0, 0], [0.005, 0.04], [0.025, 0.066], [0.06, 0.076], [len - 0.06, 0.076], [len - 0.025, 0.066], [len - 0.005, 0.04], [len, 0]], ink('#c9a227', 'satin'), 16, false);
  B.lathe(o, up, [[0.2, 0.076], [0.2, 0.08], [0.25, 0.08], [0.25, 0.076]], STRAP, 16);
  B.lathe(o, up, [[0.32, 0.0775], [0.36, 0.0775]], SILVER, 16);
  B.lathe(o, up, [[-0.06, 0], [-0.06, 0.02], [0.01, 0.022]], STEEL, 8);
  B.lathe([0.02, y0 - 0.035, z], [1, 0, 0], [[0, 0.012], [0.03, 0.012], [0.03, 0.026], [0.045, 0.026], [0.045, 0]], BLACK, 10);
}

function star(B: Build, r: number, on: (x: number, y: number, z: number) => P3, out: P3) {
  const blue = ink('#1f5fc4', 'satin'), white = ink('#f2f2ee', 'satin');
  const bar = (a: number, l: number, w: number, z: number, p: Paint) => {
    const c = Math.cos(a), s = Math.sin(a);
    B.sheet(1, 2, (u, v) => { const x = (u - 0.5) * 2 * w, y = (v - 0.5) * 2 * l; return on(x * c - y * s, x * s + y * c, z); }, p, { out });
  };
  for (let i = 0; i < 3; i++) bar((i * Math.PI) / 3, r * 1.12, r * 0.4, 0, white);
  for (let i = 0; i < 3; i++) bar((i * Math.PI) / 3, r, r * 0.3, 0.002, blue);
  bar(0, r * 0.75, r * 0.08, 0.004, white);
}

function paramedic(B: Build, F: Fit) {
  const T = F.trunk, hip = F.J[thigh(0)][1], sh = F.J[upper(0)][1];
  const navy = ink('#2a3550', 'weave'), vest = ink('#d4e021', 'satin'), edge = ink('#f07a1a', 'tape');
  B.bind = F.torso;
  const y0 = hip + 0.1, y1 = sh - 0.1;
  const skin = (y: number, a: number, o = 0) => T.point(y, a, 0.016 + o + 0.006 * sm(y1, y0, y));
  B.sheet(B.seg(28, 14), B.seg(7, 4), (u, v) => skin(mix(y0, y1 + 0.01, v), mix(0.05, TAU - 0.05, u)), vest, { inside: (q) => T.centre(q[1]) });
  const half = (s: number, u: number, t: number, o = 0): P3 => {
    const up = Math.sin(t * Math.PI), inner = t < 0.5 ? mix(0.01, 0.085, sm(0.05, 0.75, up)) : mix(0, 0.085, sm(0.6, 0.95, up));
    return F.over(s * mix(inner, mix(0.15, 0.135, up), u), t, 0.016 - 0.006 * up * up + o);
  };
  for (const s of [-1, 1]) B.sheet(B.seg(8, 4), B.seg(18, 10), (u, t) => half(s, u, t), vest, { inside: (q) => [q[0] * 0.8, y1 - 0.02, T.centre(y1)[2]] });
  trim(B, T, y0 + 0.05, 0.05, 0.006, 28, skin, edge);
  trim(B, T, y0 + 0.13, 0.05, 0.006, 28, skin, edge);
  patch(B, T, 0, 0.07, y0, y1, 0.008, ink('#2b2f36', 'satin'), skin);
  const radio = F.over(-0.1, 0.1, 0.036);
  B.blob(radio, [0.024, 0.04, 0.015], BLACK, 0.35, 8);
  B.tube([add(radio, [-0.012, 0.035, 0]), add(radio, [-0.014, 0.11, 0.01])], 0.005, BLACK, 5);
  star(B, 0.055, (x, y, z) => F.over(x, 0.88 - y / 0.4, 0.026 + z), [0, 0, 1]);
  star(B, 0.026, (x, y, z) => F.over(0.1 + x, 0.12 + y / 0.4, 0.024 + z), [0, 0, -1]);

  B.bind = one(HIPS);
  const belt = hip + 0.055;
  band(B, T, belt - 0.025, belt + 0.025, 0.016, BLACK, 24);
  B.box(T.point(belt, 0, 0.02), [0.028, 0.02, 0.005], STEEL);
  for (const a of [1.2, -1.25, 2.3, -2.3]) {
    const p = T.point(belt - 0.01, a, 0.035), n = unit([Math.sin(a), 0, -Math.cos(a)]);
    B.blob([0, 0, 0], [0.04, 0.05, 0.022], ink(a > 1 && a < 2 ? '#b3261e' : '#26282c', 'weave'), 0.4, 8, (q) => [p[0] - n[2] * q[0] + n[0] * q[2], p[1] + q[1], p[2] + n[0] * q[0] + n[2] * q[2]]);
  }
  for (const s of [0, 1]) {
    const L = F.legs[s], A = F.arms[s], knee = F.J[shin(s)][1];
    B.bind = F.leg(s);
    trim(B, L, 0.33, 0.06, 0.012, 16, undefined, vest);
    patch(B, L, sx(s) * 1.4, 0.5, knee + 0.1, knee + 0.25, 0.014, navy);
    B.bind = F.arm(s);
    const c = A.centre(sh - 0.12), r = A.reach(sh - 0.12, sx(s) * Math.PI / 2) + 0.006;
    star(B, 0.026, (x, y, z) => [c[0] + sx(s) * (r + z - x * x * 9), sh - 0.12 + y, c[2] + x], [sx(s), 0, 0]);
  }
  boots(B, F, 0.2, ink('#1a1a1c', 'satin'), ink('#101011', 'rubber'));
  gloves(B, F, ink('#3f6fd8', 'satin'), 0.003);
  bag(B);
}

export const HANDLE = 0.36;
function bag(B: Build) {
  B.bind = one(FREE);
  const red = ink('#c0261f', 'weave'), deep = ink('#8e1a16', 'weave');
  B.blob([0, 0.14, 0], [0.13, 0.135, 0.24], red, 0.3, 16);
  B.blob([0, 0.025, 0], [0.134, 0.028, 0.244], BLACK, 0.3, 12);
  B.blob([0, 0.2, 0], [0.133, 0.008, 0.243], BLACK, 0.3, 12);
  for (const s of [-1, 1]) {
    B.blob([s * 0.135, 0.12, 0], [0.03, 0.085, 0.16], deep, 0.35, 10);
    B.box([s * 0.166, 0.075, 0], [0.003, 0.014, 0.14], LIME);
    B.box([s * 0.169, 0.075, 0], [0.002, 0.005, 0.14], SILVER);
    B.box([s * 0.166, 0.145, 0], [0.003, 0.014, 0.042], ink('#f4f4f0', 'satin'));
    B.box([s * 0.166, 0.145, 0], [0.003, 0.042, 0.014], ink('#f4f4f0', 'satin'));
    B.blob([0, 0.12, s * 0.245], [0.09, 0.08, 0.025], deep, 0.35, 8);
    B.box([0, 0.12, s * 0.271], [0.07, 0.012, 0.003], LIME);
    for (const e of [-1, 1]) B.tube([[s * 0.1, 0.25, e * 0.12], [s * 0.05, 0.32, e * 0.09], [s * 0.012, HANDLE, e * 0.06]], () => [0.004, 0.016], STRAP, 4, [0, 1, 0]);
  }
  B.tube([[0, HANDLE, -0.075], [0, HANDLE, 0.075]], 0.018, BLACK, 8, [0, 1, 0]);
}

export function gear(job: Job, F: Fit, lead: boolean, q = 1): Shape {
  const B = new Build(q);
  if (job === 'firefighter') firefighter(B, F, lead); else paramedic(B, F);
  return B.done();
}
