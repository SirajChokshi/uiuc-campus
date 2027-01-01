import type { VehicleKind } from './api.ts';
import { Body, type Shell } from './body.ts';
import { interior, lightBar, RED_A, RED_B } from './cars.ts';
import { decal, label, mtdLogo, plate, text } from './decals.ts';
import { at, lerp, M, MeshBuilder, solid, type Mat, type P3, type UVRect } from './mesh.ts';
import type { SignSlot } from './model.ts';
import { SPECS, type Spec } from './specs.ts';

function sideQuad(b: MeshBuilder, sd: number, x: number, z0: number, z1: number, y0: number, y1: number, m: Mat, uv?: UVRect) {
  const X = sd * x, a = sd > 0 ? z1 : z0, c = sd > 0 ? z0 : z1;
  b.quad([X, y0, a], [X, y0, c], [X, y1, c], [X, y1, a], m, uv);
}
function endQuad(b: MeshBuilder, dir: number, z: number, x0: number, x1: number, y0: number, y1: number, m: Mat, uv?: UVRect) {
  const a = dir > 0 ? x0 : x1, c = dir > 0 ? x1 : x0;
  b.quad([a, y0, z], [c, y0, z], [c, y1, z], [a, y1, z], m, uv);
}
const ind = (sd: number) => (sd > 0 ? M.indR : M.indL);

function wall(b: MeshBuilder, s: Spec, sd: number, x: number, z0: number, z1: number, y0: number, y1: number, m: Mat, uv?: UVRect) {
  const R = s.r + 0.08, n = [12, 6, 4][b.lod];
  const cols: [number, number][] = [[z0, y0]];
  for (const a of s.axles) {
    if (a - R < z0 || a + R > z1 || s.r + R < y0) continue;
    cols.push([a - R, y0]);
    for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI; cols.push([a - Math.cos(t) * R, Math.max(y0, s.r + Math.sin(t) * R)]); }
    cols.push([a + R, y0]);
  }
  cols.push([z1, y0]);
  const rows = cols.map(([z, y]): P3[] => [[sd * x, y, z], [sd * x, y1, z]]);
  b.grid(rows, m, { flip: sd > 0, uv: uv && ((i, j) => {
    let u = (cols[i][0] - z0) / (z1 - z0); if (sd > 0) u = 1 - u;
    return [lerp(uv[0], uv[2], u), lerp(uv[1], uv[3], (rows[i][j][1] - y0) / (y1 - y0))];
  }) });
  if (b.lod < 2) for (const a of s.axles) {
    if (a - R < z0 || a + R > z1 || s.r + R < y0) continue;
    b.with(at(0, s.r, a), () => {
      const xi = sd * (x - 0.45), xo = sd * (x + 0.01);
      const pr: [number, number][] = sd > 0 ? [[xo, R + 0.06], [xo, R], [xi, R], [xi, 0.01]] : [[xi, 0.01], [xi, R], [xo, R], [xo, R + 0.06]];
      b.lathe(pr, M.under, n, -Math.PI / 2 - 0.3, Math.PI / 2 + 0.3);
    });
  }
}

function mirrors(b: MeshBuilder, x: number, y: number, z: number) {
  if (b.lod === 2) return;
  b.both((sd) => {
    b.tube([[sd * x, y + 0.2, z], [sd * (x + 0.22), y + 0.22, z - 0.05], [sd * (x + 0.24), y - 0.2, z - 0.05]], 0.015, M.black, 5);
    b.box(sd * (x + 0.25), y, z - 0.05, 0.06, 0.36, 0.18, M.black, 0.02);
  });
}

function rearLamps(b: MeshBuilder, x: number, y: number, z: number) {
  b.both((sd) => {
    b.box(sd * x, y, z, 0.36, 0.14, 0.04, M.black);
    b.box(sd * (x + 0.09), y, z + 0.01, 0.15, 0.1, 0.04, M.tail);
    b.box(sd * (x - 0.04), y, z + 0.01, 0.09, 0.1, 0.04, ind(sd));
    b.box(sd * (x - 0.13), y, z + 0.01, 0.07, 0.1, 0.04, M.rev);
  });
  if (b.lod < 2) endQuad(b, 1, z + 0.03, -0.15, 0.15, y - 0.075, y + 0.075, M.white, plate());
}

function chassisRails(b: MeshBuilder, s: Spec, z0: number, z1: number, y: number) {
  b.box(0, y, (z0 + z1) / 2, 0.9, 0.22, z1 - z0, M.under);
  for (const a of s.axles) b.box(0, s.r, a, s.w - 0.5, 0.14, 0.14, M.under);
}

function cabBody(s: Spec, zf: number, zr: number, w: number, hood: number, roof: number, hoodLen: number) {
  const len = zr - zf, mid = (zf + zr) / 2, e = len / 2;
  const shell: Shell = { l: len, w, r: s.r, axles: [s.axles[0] - mid], arch: 0.08,
    top: [[-e, hood - 0.08], [-e + 0.2, hood], [-e + hoodLen, hood + 0.08], [e, hood + 0.1]],
    bot: [[-e, 0.5], [e, 0.55]], nose: [0.25, 0.86], tail: [0.05, 0.98], tuck: 0.04, crown: 0.03, flare: 0.02,
    cab: { z0: -e + hoodLen, z1: -e + hoodLen + 0.4, z2: e - 0.06, z3: e - 0.02, roof, taper: 0.88, pillars: [], g0: e - 0.2, g1: e - 0.2, drop: 0, bow: 0.06 } };
  return { body: new Body(shell), mid };
}
const CABS: Partial<Record<VehicleKind, [zf: number, zr: number, w: number, hood: number, roof: number, hoodLen: number]>> = {
  ambulance: [-SPECS.ambulance.l / 2 + 0.1, -0.9, 2.0, 1.3, 2.15, 1.0],
  truck: [-SPECS.truck.l / 2 + 0.1, -1.55, 2.1, 1.45, 2.4, 1.05],
};
export const cabShell = (k: VehicleKind) => cabBody(SPECS[k], ...CABS[k]!);

function truckCab(b: MeshBuilder, g: MeshBuilder, s: Spec, k: VehicleKind) {
  const [zf, zr, w, hood] = CABS[k]!, e = (zr - zf) / 2, { body, mid } = cabShell(k), c = body.s.cab!, hw = w / 2;
  b.with(at(0, 0, mid), () => g.with(at(0, 0, mid), () => {
    body.build(b, g);
    body.endPatch(b, -1, -hw * 0.55, hw * 0.55, 0.72, hood - 0.12, M.chrome, 0.012);
    body.endPatch(b, -1, -hw * 0.5, hw * 0.5, 0.76, hood - 0.16, M.gloss, 0.02);
    if (b.lod === 0) for (let y = 0.8; y < hood - 0.18; y += 0.06) body.endPatch(b, -1, -hw * 0.5, hw * 0.5, y, y + 0.02, M.chrome, 0.028);
    b.both((sd) => {
      const P = (x0: number, x1: number, y0: number, y1: number, m: Mat, o: number) => body.endPatch(b, -1, sd > 0 ? x0 * hw : -x1 * hw, sd > 0 ? x1 * hw : -x0 * hw, y0, y1, m, o);
      P(0.6, 0.95, hood - 0.42, hood - 0.2, M.lens, 0.012); P(0.63, 0.92, hood - 0.36, hood - 0.23, M.head, 0.02); P(0.63, 0.92, hood - 0.41, hood - 0.37, ind(sd), 0.02);
      if (b.lod < 2) b.box(sd * (hw - 0.02), 0.45, c.z0 + 0.6, 0.16, 0.05, 0.6, M.steel);
    });
    b.box(0, 0.58, -e - 0.04, w, 0.24, 0.22, M.chrome, 0.04);
    if (b.lod === 0) interior(b, body, c, [s.seat[0], s.seat[1], s.seat[2] - mid], 1);
  }));
  mirrors(b, hw, hood + 0.4, mid + c.z0 + 0.3);
}

const rollup = () => decal('rollup', 128, 256, (g, w, h) => { g.fillStyle = '#b9bcc0'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 12) { g.fillStyle = '#7d8085'; g.fillRect(0, y, w, 3); g.fillStyle = '#d5d8db'; g.fillRect(0, y + 3, w, 2); } g.fillStyle = '#333'; g.fillRect(30, h - 30, w - 60, 8); });
const chevron = () => decal('chevron', 256, 256, (g, w, h) => { g.fillStyle = '#d8e020'; g.fillRect(0, 0, w, h); g.fillStyle = '#c81414'; for (let i = -h; i < h * 2; i += 64) for (const sd of [-1, 1]) { g.beginPath(); const cx = w / 2; g.moveTo(cx, i); g.lineTo(cx + sd * w / 2, i + w / 2); g.lineTo(cx + sd * w / 2, i + w / 2 + 32); g.lineTo(cx, i + 32); g.fill(); } });


const MTD_BLUE = '#1f4fa8', MTD_SKY = '#5b8fd6';

function busLivery(sd: number, s: Spec) {
  const W = 1536, H = 384;
  return decal(`bus${sd}`, W, H, (g) => {
    const X = (u: number) => ((sd > 0 ? s.l - u : u) / s.l) * W, Y = (v: number) => (1 - (v - 0.32) / 2.78) * H, k = W / s.l;
    const poly = (pts: [number, number][], c: string) => { g.fillStyle = c; g.beginPath(); pts.forEach(([u, v], i) => (i ? g.lineTo(X(u), Y(v)) : g.moveTo(X(u), Y(v)))); g.fill(); };
    g.fillStyle = '#eceeec'; g.fillRect(0, 0, W, H);
    poly([[0, 2.4], [0, 3.1], [5.3, 3.1], [4.8, 2.4]], MTD_BLUE);
    g.fillStyle = MTD_SKY; g.beginPath(); g.moveTo(X(8.6), Y(0)); g.quadraticCurveTo(X(9.6), Y(1.0), X(11.2), Y(1.05)); g.lineTo(X(12.4), Y(1.0)); g.lineTo(X(12.4), Y(0)); g.fill();
    poly([[0.15, 1.25], [0.15, 2.5], [11.6, 2.5], [11.6, 2.05], [11.1, 1.25]], '#101215');
    g.strokeStyle = '#2a2d31'; g.lineWidth = 3;
    for (let u = 1.6; u < 11.2; u += 1.45) { g.beginPath(); g.moveTo(X(u), Y(1.25)); g.lineTo(X(u), Y(2.5)); g.stroke(); }
    g.beginPath(); g.moveTo(X(1.6), Y(2.2)); g.lineTo(X(11.6), Y(2.2)); g.stroke();
    mtdLogo(g, X(1.9) - 0.42 * k, Y(3.05), 0.84 * k);
    text(g, '2148', X(2.9), Y(2.75), 0.2 * k, '#fff');
    text(g, 'HYBRID', X(5.9), Y(2.68), 0.2 * k, '#15171a', { italic: true });
    text(g, 'CHAMPAIGN-URBANA MASS TRANSIT DISTRICT', X(9.0), Y(2.93), 0.22 * k, '#15171a', { maxW: 5.4 * k });
    text(g, '2148', X(9.0), Y(1.12), 0.13 * k, '#15171a');
    g.fillStyle = '#8d9298'; const gx = Math.min(X(11.5), X(12.2)); g.fillRect(gx, Y(1.2), 0.7 * k, 0.8 * k);
    g.fillStyle = '#4a4e54'; for (let i = 0; i < 10; i++) g.fillRect(gx, Y(1.18) + i * 0.08 * k, 0.7 * k, 0.03 * k);
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1.5;
    for (const u of [3.4, 5.2, 7.0]) g.strokeRect(Math.min(X(u), X(u + 1.6)), Y(1.15), 1.6 * k, 0.75 * k);
    if (sd > 0) for (const [u0, u1] of [[0.35, 1.55], [6.6, 7.7]]) {
      const x = X(u1), w = (u1 - u0) * k;
      g.fillStyle = '#15171a'; g.fillRect(x, Y(2.5), w, 2.15 * k);
      g.fillStyle = '#3a4652'; g.fillRect(x + 8, Y(2.4), w / 2 - 12, 1.5 * k); g.fillRect(x + w / 2 + 4, Y(2.4), w / 2 - 12, 1.5 * k);
      g.fillStyle = '#d9b21a'; g.fillRect(x + w / 2 - 14, Y(1.5), 4, 0.5 * k); g.fillRect(x + w / 2 + 10, Y(1.5), 4, 0.5 * k);
    }
  });
}

function bus(b: MeshBuilder, s: Spec) {
  const x = s.w / 2, e = s.l / 2, y0 = 0.32, y1 = 3.1, liv = solid(0xffffff, 0.35, 0.1, 0.8);
  const blue = solid(MTD_BLUE, 0.35, 0.1, 0.8), white = solid(0xeceeee, 0.35, 0.1, 0.8), dark = solid(0x2b2d30, 0.6, 0, 0);
  b.both((sd) => {
    wall(b, s, sd, x, -e, e, y0, y1, liv, busLivery(sd, s));
    if (b.lod < 2) {
      const spans: [number, number][] = sd > 0 ? [[1.6, 6.55], [7.75, 11.1]] : [[0.2, 11.1]];
      for (const [u0, u1] of spans) for (let u = u0; u < u1 - 0.3; u += 1.45) sideQuad(b, sd, x + 0.006, -e + u + 0.03, -e + Math.min(u1, u + 1.45) - 0.03, 1.3, 2.45, M.glass);
      for (const u of [1.9, 3.0, 9.0, 10.2]) b.box(sd * x, 1.15, -e + u, 0.03, 0.07, 0.16, M.amber);
    }
  });
  b.box(0, 1.75, 0, s.w - 0.9, 2.6, s.l - 0.3, M.under);
  b.box(0, y1, -e + 2.6, s.w, 0.06, 5.2, blue);
  b.box(0, y1, 2.6, s.w, 0.06, s.l - 5.2, white);
  b.box(0, y1 + 0.12, -e + 2.7, s.w - 0.3, 0.26, 4.8, blue, 0.12);
  b.box(0, y1 + 0.12, 2.3, s.w - 0.3, 0.26, 6.6, white, 0.12);
  const front = decal('busfront', 512, 560, (g, w, h) => {
    const Y = (v: number) => (1 - (v - y0) / (y1 - y0)) * h;
    g.fillStyle = '#eceeec'; g.fillRect(0, 0, w, h);
    g.fillStyle = MTD_BLUE; g.fillRect(0, 0, w, Y(2.98));
    g.fillStyle = '#0e1013'; g.beginPath(); g.roundRect(14, Y(2.98), w - 28, Y(1.12) - Y(2.98), [30, 30, 60, 60]); g.fill();
    text(g, '2148', 110, Y(1.2), 26, '#fff'); mtdLogo(g, w - 150, Y(1.3), 70);
  });
  endQuad(b, -1, -e, -x, x, y0, y1, liv, front);
  endQuad(b, -1, -e - 0.008, -x + 0.14, x - 0.14, 1.32, 2.52, M.glass);
  b.box(0, 0.5, -e - 0.06, s.w + 0.02, 0.36, 0.24, dark, 0.06);
  b.both((sd) => {
    b.box(sd * 0.95, 0.92, -e - 0.01, 0.46, 0.2, 0.05, M.lens, 0.02);
    b.box(sd * 0.9, 0.92, -e - 0.03, 0.3, 0.13, 0.04, M.head, 0.02);
    b.box(sd * 1.13, 0.92, -e - 0.03, 0.08, 0.13, 0.04, ind(sd));
    if (b.lod < 2) {
      b.tube([[sd * 1.1, 2.6, -e], [sd * 1.35, 2.62, -e - 0.3], [sd * 1.4, 2.3, -e - 0.35]], 0.025, M.black, 6);
      b.box(sd * 1.4, 2.15, -e - 0.35, 0.2, 0.38, 0.1, M.black, 0.03);
    }
    if (b.lod === 0) b.tube([[sd * 0.1, 1.35, -e - 0.03], [sd * 0.55, 2.1, -e - 0.03]], 0.012, M.black, 4);
  });
  for (const o of [-0.2, 0, 0.2]) b.box(o, 3.04, -e - 0.01, 0.1, 0.04, 0.03, M.amber);
  if (b.lod < 2) {
    const z = -e - 0.24;
    for (const o of [-0.5, 0.5]) b.tube([[o, 0.6, z], [o, 1.2, z]], 0.02, M.steel, 5);
    for (const y of [0.65, 0.95, 1.2]) b.tube([[-0.8, y, z], [0.8, y, z]], 0.02, M.steel, 5);
  }
  const rear = decal('busrear', 512, 560, (g, w, h) => {
    const Y = (v: number) => (1 - (v - y0) / (y1 - y0)) * h;
    g.fillStyle = '#eceeec'; g.fillRect(0, 0, w, h); g.fillStyle = MTD_SKY; g.fillRect(0, Y(1.0), w, h);
    g.fillStyle = '#15171a'; g.fillRect(70, Y(2.6), w - 140, Y(1.9) - Y(2.6));
    g.fillStyle = '#55595e'; for (let i = 0; i < 9; i++) g.fillRect(110, Y(1.3) + i * 12, w - 220, 6);
    mtdLogo(g, w / 2 - 60, Y(1.85), 120, '#0071ce');
  });
  endQuad(b, 1, e, -x, x, y0, y1, liv, rear);
  b.box(0, 0.48, e + 0.05, s.w, 0.3, 0.2, dark, 0.05);
  b.both((sd) => { b.box(sd * 1.08, 1.25, e + 0.01, 0.16, 0.16, 0.04, ind(sd)); b.box(sd * 1.08, 1.05, e + 0.01, 0.16, 0.16, 0.04, M.tail); b.box(sd * 1.08, 0.85, e + 0.01, 0.16, 0.14, 0.04, M.rev); });
}
export const BUS_SIGNS: SignSlot[] = [
  { at: [0, 2.75, -6.215], w: 2.1, h: 0.3, yaw: Math.PI },
  { at: [1.305, 2.3, -3.9], w: 1.3, h: 0.2, yaw: Math.PI / 2 },
  { at: [0, 2.8, 6.215], w: 1.0, h: 0.22, yaw: 0 },
];

function ambulance(b: MeshBuilder, g: MeshBuilder, s: Spec) {
  const e = s.l / 2, z0 = -0.95, x = s.w / 2, y0 = 0.6, y1 = s.h;
  truckCab(b, g, s, 'ambulance');
  chassisRails(b, s, -e + 0.5, e - 0.2, 0.6);
  const side = decal('amb', 768, 400, (c, w, h) => {
    c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#c4161c'; c.fillRect(0, 230, w, 60); c.fillStyle = '#f08a00'; c.fillRect(0, 298, w, 16);
    text(c, 'AMBULANCE', w / 2, 120, 84, '#c4161c', { maxW: w - 200, weight: '900' });
    text(c, 'EMERGENCY MEDICAL SERVICES', w / 2, 190, 30, '#1b3a8a', { maxW: w - 200 });
    c.save(); c.translate(80, 140); c.fillStyle = '#1b4fb0'; for (let i = 0; i < 3; i++) { c.rotate(Math.PI / 3); c.fillRect(-14, -44, 28, 88); } c.restore();
  });
  b.both((sd) => {
    wall(b, s, sd, x, z0, e, y0, y1, M.paint, side);
    b.box(sd * x, y1 - 0.18, z0 + 0.3, 0.05, 0.18, 0.36, RED_A); b.box(sd * x, y1 - 0.18, e - 0.3, 0.05, 0.18, 0.36, RED_B);
    b.box(sd * x, y1 - 0.18, (z0 + e) / 2, 0.05, 0.16, 0.5, M.lit);
    b.box(sd * 0.85, y1 - 0.2, z0 - 0.01, 0.36, 0.2, 0.05, sd < 0 ? RED_A : RED_B);
    b.box(sd * 0.95, y1 - 0.2, e + 0.01, 0.3, 0.2, 0.05, sd < 0 ? RED_B : RED_A);
  });
  b.box(0, (y0 + y1) / 2 + 0.2, (z0 + e) / 2, s.w - 0.9, y1 - y0 - 0.4, e - z0 - 0.02, M.under);
  b.box(0, y1 - 0.02, (z0 + e) / 2, s.w, 0.04, e - z0, M.paint);
  endQuad(b, -1, z0, -x, x, y0, y1, M.paint);
  endQuad(b, 1, e, -x, x, y0, y1, M.paint);
  endQuad(b, 1, e + 0.01, -x + 0.05, x - 0.05, y0 + 0.05, 1.5, M.white, chevron());
  b.both((sd) => endQuad(b, 1, e + 0.012, sd * 0.4 - 0.28, sd * 0.4 + 0.28, 1.75, 2.3, M.glass));
  b.box(0, 1.6, e + 0.01, 0.015, 1.9, 0.02, M.seam);
  b.box(0, 0.5, e + 0.12, s.w - 0.2, 0.08, 0.3, M.steel);
  rearLamps(b, 0.9, 0.8, e + 0.02);
}

function truck(b: MeshBuilder, g: MeshBuilder, s: Spec) {
  const e = s.l / 2, z0 = -1.45, x = s.w / 2, y0 = 1.1, y1 = s.h;
  truckCab(b, g, s, 'truck');
  chassisRails(b, s, -e + 0.5, e - 0.1, 0.85);
  b.box(0, (y0 + y1) / 2, (z0 + e) / 2, s.w, y1 - y0, e - z0, M.white, 0.03);
  b.box(0, y0, (z0 + e) / 2, s.w + 0.03, 0.12, e - z0 + 0.03, M.alloy);
  b.box(0, y1, (z0 + e) / 2, s.w + 0.03, 0.08, e - z0 + 0.03, M.alloy);
  endQuad(b, 1, e + 0.012, -x + 0.1, x - 0.1, y0 + 0.08, y1 - 0.1, M.white, rollup());
  b.both((sd) => {
    sideQuad(b, sd, x + 0.008, z0 + 0.1, e - 0.1, 1.5, 1.8, M.paint);
    if (b.lod === 0) for (let z = z0 + 0.6; z < e - 0.3; z += 0.6) b.box(sd * x, (y0 + y1) / 2, z, 0.012, y1 - y0 - 0.1, 0.03, M.alloy);
    if (b.lod < 2) { b.tube([[sd * 0.85, 0.75, -1.2], [sd * 0.85, 0.75, -0.3]], 0.25, M.alloy, 12); b.box(sd * 1.0, 0.4, s.axles[1] + 0.65, 0.4, 0.5, 0.02, M.rubber); }
    for (const z of [z0 + 0.1, e - 0.1]) b.box(sd * (x + 0.01), y1 - 0.1, z, 0.03, 0.06, 0.1, z < 0 ? M.amber : M.red);
  });
  b.box(0, 0.55, e - 0.1, 2.2, 0.12, 0.1, M.steel);
  rearLamps(b, 0.9, 0.9, e - 0.05);
}

function firetruck(b: MeshBuilder, g: MeshBuilder, s: Spec) {
  const e = s.l / 2, x = s.w / 2, zc = -1.5, y0 = 0.55, gold = solid(0xd4a017, 0.3, 0.6);
  const G = b.lod === 0 ? g : b;
  b.both((sd) => {
    wall(b, s, sd, x, -e + 0.2, zc, y0, 1.75, M.paint);
    sideQuad(b, sd, x + 0.008, -e + 0.2, e, 1.35, 1.5, M.white);
    sideQuad(b, sd, x + 0.008, -e + 0.2, e, 1.53, 1.57, gold);
    for (const [a, c] of [[-e + 0.4, -e + 1.5], [-e + 1.8, zc - 0.25]]) sideQuad(G, sd, x - 0.01, a, c, 1.8, 2.6, M.glass);
    for (const [a, c] of [[-e + 0.2, -e + 0.4], [-e + 1.5, -e + 1.8], [zc - 0.25, zc]]) b.box(sd * (x - 0.04), 2.2, (a + c) / 2, 0.08, 0.9, c - a, M.paint);
    if (b.lod < 2) sideQuad(b, sd, x + 0.012, -e + 2.3, zc - 0.2, 0.95, 1.2, M.white, label('FIRE RESCUE', '#b3120f', '#f2f2f2', 384, 96));
  });
  b.box(0, 1.45, (-e + 0.2 + zc) / 2, s.w - 0.95, 0.6, zc + e - 0.2, M.cabin);
  b.box(0, 2.75, (-e + 0.2 + zc) / 2, s.w, 0.3, zc + e - 0.2, M.white, 0.05);
  b.box(0, 1.775, (-e + 0.2 + zc) / 2, s.w, 0.05, zc + e - 0.2, M.paint);
  endQuad(b, -1, -e + 0.2, -x, x, y0, 1.8, M.paint);
  endQuad(b, -1, -e + 0.19, -x, x, 1.35, 1.5, M.white);
  endQuad(b, 1, zc, -x, x, y0, 2.6, M.paint);
  b.both((sd) => endQuad(G, -1, -e + 0.22, sd > 0 ? 0.05 : -x + 0.1, sd > 0 ? x - 0.1 : -0.05, 1.8, 2.6, M.glass));
  b.box(0, 2.2, -e + 0.23, 0.1, 0.8, 0.05, M.black);
  b.both((sd) => b.box(sd * (x - 0.05), 2.2, -e + 0.24, 0.1, 0.8, 0.08, M.paint));
  if (b.lod === 0) {
    b.box(0, 1.85, -e + 0.5, s.w - 0.2, 0.2, 0.4, M.cabin);
    b.both((sd) => { b.box(sd * 0.65, 2.0, s.seat[2] + 0.3, 0.55, 0.7, 0.14, M.seat, 0.04); b.box(sd * 0.65, 2.0, zc - 0.3, 0.55, 0.7, 0.14, M.seat, 0.04); });
    b.box(0, 2.59, (-e + zc) / 2, s.w - 0.1, 0.02, 3, M.cabin);
  }
  b.box(0, 0.6, -e + 0.1, s.w + 0.04, 0.3, 0.4, M.chrome, 0.03);
  b.box(0, 1.05, -e + 0.19, 1.1, 0.5, 0.04, M.chrome);
  if (b.lod < 2) for (let y = 0.86; y < 1.26; y += 0.07) b.box(0, y, -e + 0.165, 1.0, 0.03, 0.02, M.gloss);
  b.both((sd) => {
    b.box(sd * 0.9, 1.0, -e + 0.18, 0.5, 0.26, 0.05, M.chrome);
    b.box(sd * 0.82, 1.0, -e + 0.16, 0.26, 0.18, 0.04, M.head); b.box(sd * 1.05, 1.0, -e + 0.16, 0.14, 0.18, 0.04, ind(sd));
    b.box(sd * 0.9, 1.25, -e + 0.18, 0.3, 0.1, 0.05, sd < 0 ? RED_A : RED_B);
  });
  lightBar(b, 2.9, -e + 0.6, 2.0, RED_A, RED_B);
  mirrors(b, x, 2.2, -e + 0.4);
  const zb = -0.7;
  b.box(0, 1.4, (zc + zb) / 2, s.w - 0.3, 1.6, zb - zc, M.steel);
  if (b.lod === 0) b.both((sd) => { for (let i = 0; i < 6; i++) b.tube([[sd * (x - 0.16), 1.5 + (i % 2) * 0.3, zc + 0.15 + (i >> 1) * 0.25], [sd * (x - 0.13), 1.5 + (i % 2) * 0.3, zc + 0.15 + (i >> 1) * 0.25]], 0.07, M.white, 10); for (let i = 0; i < 2; i++) b.tube([[sd * (x - 0.16), 1.1, zc + 0.25 + i * 0.3], [sd * (x + 0.02), 1.1, zc + 0.25 + i * 0.3]], 0.07, M.chrome, 10); });
  b.both((sd) => {
    wall(b, s, sd, x, zb, e, y0, 2.5, M.paint);
    if (b.lod < 2) for (const [a, c, lo] of [[zb + 0.15, 1.65, 0.7], [1.85, 2.95, 1.3], [3.15, e - 0.15, 0.7]]) sideQuad(b, sd, x + 0.015, a, c, lo, 2.35, solid(0xffffff, 0.4, 0.6, 0), rollup());
    b.box(sd * x, 2.42, e - 0.4, 0.05, 0.14, 0.4, sd < 0 ? RED_B : RED_A);
    b.box(sd * 0.9, 2.6, e - 0.1, 0.4, 0.18, 0.15, sd < 0 ? RED_A : RED_B);
  });
  b.box(0, 1.8, (zb + e) / 2, s.w - 0.95, 1.3, e - zb, M.under);
  b.box(0, 2.48, (zb + e) / 2, s.w, 0.04, e - zb, M.steel);
  endQuad(b, -1, zb, -x, x, y0, 2.5, M.paint);
  endQuad(b, 1, e, -x, x, y0, 2.5, M.white, chevron());
  b.box(0.45, 2.62, 2.4, 1.1, 0.24, 4.2, solid(0xc9b458, 0.9, 0, 0), 0.05);
  for (const o of [-0.95, -0.4]) b.box(o, 2.75, 1.6, 0.05, 0.1, 6.6, M.alloy);
  if (b.lod < 2) for (let z = -1.6; z < 4.9; z += b.lod ? 0.7 : 0.35) b.box(-0.675, 2.75, z, 0.55, 0.03, 0.03, M.alloy);
  b.box(0, 0.5, e + 0.1, s.w - 0.1, 0.08, 0.3, M.steel);
  rearLamps(b, 0.95, 0.8, e + 0.02);
}

export function buildHeavy(b: MeshBuilder, g: MeshBuilder, k: VehicleKind) {
  const s = SPECS[k];
  if (k === 'bus') bus(b, s); else if (k === 'ambulance') ambulance(b, g, s); else if (k === 'truck') truck(b, g, s); else firetruck(b, g, s);
}
