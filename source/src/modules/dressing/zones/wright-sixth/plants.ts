import { leaf, lib, shade, type Kit, type Surf, type V3 } from '../../kit.ts';
import * as flora from '../../../world/climb/street/flora.ts';

const TAU = Math.PI * 2;
export const GREEN = 0x4a7a34, FRESH = 0x6c9a3c, YEW = 0x35593a, GRASS = 0x6a8f40, BLUEGRASS = 0x5f8466;
export const BLOOMS = [0xd2303c, 0xe6e2dc, 0x6a48c0, 0xc83a8a];
export const SALVIA = 0x6c62c0, CONEFLOWER = 0xd060a0, DAISY = 0xeccc34;

let density = 1;
export const setDensity = (d: number) => { density = d; };
const count = (k: Kit, n: number, far = 0) => Math.round(k.near ? n * density : far);

const norm = (x: number, y: number, z: number): V3 => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };

const faced = (s: Surf): Surf => ({ ...s, key: '@solid', rough: 0.85 });

function blade(k: Kit, s: Surf, x: number, y: number, z: number, dx: number, dy: number, dz: number, L: number, W: number, n: V3, ao = 1) {
  const [tx, ty, tz] = norm(dx, dy, dz);
  let wx = -tz, wz = tx; const wl = Math.hypot(wx, wz) || 1; wx /= wl; wz /= wl;
  const mx = x + tx * L * 0.5, my = y + ty * L * 0.5, mz = z + tz * L * 0.5, w = W / 2;
  k.face(s, [[x, y, z], [mx + wx * w, my + w * 0.25, mz + wz * w], [x + tx * L, y + ty * L, z + tz * L], [mx - wx * w, my + w * 0.25, mz - wz * w]],
    { toward: n, soft: [n, n, n, n], ao: [ao * 0.65, ao, ao * 1.2, ao] });
}

function mound(k: Kit, s: Surf, x: number, y: number, z: number, rx: number, ry: number, r: number) {
  const N = k.pick(8, 6), R = k.pick(3, 2), ph = k.vary() * 6, g: V3[][] = [], ns: V3[][] = [], ao: number[][] = [];
  for (let j = 0; j <= R; j++) {
    const e = (j / R) * Math.PI * 0.5 - 0.15, row: V3[] = [], nr: V3[] = [], ar: number[] = [];
    for (let i = 0; i <= N; i++) {
      const a = ((i % N) / N) * TAU, q = j === R ? 1 : 0.86 + 0.16 * Math.sin(a * 3 + ph + j * 2.1);
      const d: V3 = [Math.cos(a) * Math.cos(e), Math.sin(Math.min(e, 1.5707)), -Math.sin(a) * Math.cos(e)];
      row.push([x + d[0] * rx * q, y + d[1] * ry * q, z + d[2] * r * q]); nr.push(d); ar.push(0.55 + (j / R) * 0.5);
    }
    g.push(row); ns.push(nr); ao.push(ar);
  }
  k.grid(faced(s), g, { normals: ns, ao });
}

export function bush(k: Kit, x: number, y: number, z: number, r: number, h: number, color = GREEN, o: { tint?: number; mix?: number; leafL?: number } = {}) {
  if (flora.grows(k)) { flora.shrub(k, x, y, z, r, h, color === YEW ? 'yew' : o.leafL !== undefined && o.leafL < 0.12 ? 'box' : 'privet'); return; }
  const R = k.vary, base = leaf(color), alt = faced(leaf(o.tint ?? color)), skin = faced(base);
  const cy = y + h * 0.12, ry = h * 0.88;
  mound(k, shade(base, k.pick(0.6, 0.95)), x, cy, z, r * k.pick(0.8, 1), ry * k.pick(0.85, 1), r * k.pick(0.8, 1));
  if (!k.near) return;
  const L = o.leafL ?? Math.min(0.17, 0.09 + r * 0.12), n = Math.max(16, Math.min(110, count(k, ((r + r) * ry * 1.5) / (L * L) * 2.6)));
  for (let i = 0; i < n; i++) {
    const a = R() * TAU, v = -0.2 + R() * 1.2, q = Math.sqrt(Math.max(0, 1 - v * v)), f = 0.78 + R() * 0.26;
    const d: V3 = [Math.cos(a) * q, v, Math.sin(a) * q];
    const s = shade(R() < (o.mix ?? 0.25) ? alt : skin, 0.72 + R() * 0.55);
    const l = L * (0.8 + R() * 0.5), w = l * 0.36;
    const nn = norm(d[0], d[1] + 0.4, d[2]);
    const t0: V3 = [(R() - 0.5) * 2, (R() - 0.6) * 1.2, (R() - 0.5) * 2], k0 = t0[0] * d[0] + t0[1] * d[1] + t0[2] * d[2];
    const t = norm(t0[0] - d[0] * k0 + d[0] * 0.35, t0[1] - d[1] * k0 + d[1] * 0.35, t0[2] - d[2] * k0 + d[2] * 0.35);
    const e = norm(d[1] * t[2] - d[2] * t[1], d[2] * t[0] - d[0] * t[2], d[0] * t[1] - d[1] * t[0]);
    const px = x + d[0] * r * f, py = cy + d[1] * ry * f, pz = z + d[2] * r * f, ao = 0.6 + (f - 0.78) * 1.4 + v * 0.2;
    const P = (u: number, c: number): V3 => [px + t[0] * u * l + e[0] * c * w, py + t[1] * u * l + e[1] * c * w, pz + t[2] * u * l + e[2] * c * w];
    k.face(s, [P(-0.5, 0), P(0, 1), P(0.5, 0), P(0, -1)], { toward: d, soft: [nn, nn, nn, nn], ao: [ao * 0.65, ao, ao * 1.2, ao] });
  }
}

export function annuals(k: Kit, x: number, y: number, z: number, r: number, color: number) {
  if (flora.grows(k)) { flora.flowers(k, x, y, z, r, color === BLOOMS[1] ? 'shasta' : 'annual', color, r * 1.05); return; }
  const R = k.vary, top = faced(leaf(color)), g = leaf(0x44742f);
  const core: Surf = k.near ? shade(g, 0.7) : { ...g, c: [0, 1, 2].map((i) => g.c[i] * 0.45 + top.c[i] * 0.55) as V3 };
  mound(k, core, x, y + r * 0.25, z, r * 0.92, r * 0.68, r * 0.92);
  if (!k.near) return;
  const n = Math.max(6, Math.min(30, count(k, (r * r) * 300)));
  for (let i = 0; i < n; i++) {
    const a = R() * TAU, v = 0.15 + R() * 0.85, q = Math.sqrt(Math.max(0, 1 - v * v)), d: V3 = [Math.cos(a) * q, v, Math.sin(a) * q];
    const f = 0.96 + R() * 0.12, p: V3 = [x + d[0] * r * f, y + r * 0.25 + d[1] * r * 0.7 * f, z + d[2] * r * f];
    const s = r * (0.15 + R() * 0.05), spin = R() * 1.6, col = shade(top, 0.8 + R() * 0.4), ao = 0.8 + v * 0.35;
    for (let m = 0; m < 2; m++) {
      const ux = Math.cos(spin + m * 0.785), uz = Math.sin(spin + m * 0.785);
      const off = (u: number, w: number): V3 => { const ox = ux * u - uz * w, oz = uz * u + ux * w; return [p[0] + ox * s, p[1] + m * 0.004 - (d[0] * ox + d[2] * oz) * s * 0.9, p[2] + oz * s]; };
      k.face(col, [off(1, 0), off(0, 1), off(-1, 0), off(0, -1)], { toward: [0, 1, 0], soft: [d, d, d, d], ao: [ao, ao, ao, ao] });
    }
  }
  for (let i = 0; i < count(k, 12); i++) {
    const a = R() * TAU, cs = Math.cos(a), sn = Math.sin(a), t = R();
    blade(k, shade(g, 0.8 + R() * 0.5), x + cs * r * (0.8 - t * 0.3), y + r * (0.15 + t * 0.55), z + sn * r * (0.8 - t * 0.3), cs, 0.2, sn, r * 0.55, r * 0.42, norm(cs, 0.7, sn), 0.8 + t * 0.3);
  }
}

export function perennial(k: Kit, x: number, y: number, z: number, h: number, r: number, color: number) {
  if (flora.grows(k)) { flora.flowers(k, x, y, z, r, color === SALVIA ? 'salvia' : color === DAISY ? 'marigold' : 'cone', color, h); return; }
  const R = k.vary, c = faced(leaf(color)), g = leaf(0x4a7434);
  if (!k.near) { bush(k, x, y, z, r * 0.9, h, 0x4f7c3a); return; }
  mound(k, shade(g, 0.7), x, y, z, r * 0.5, h * 0.45, r * 0.5);
  const n = Math.max(6, count(k, 11 + r * 22));
  for (let i = 0; i < n; i++) {
    const a = R() * TAU, q = Math.sqrt(R()) * r * 0.55, cs = Math.cos(a), sn = Math.sin(a), H = h * (0.7 + R() * 0.35) * (1 - (q / r) * 0.45);
    const nn = norm(cs * 0.6, 1, sn * 0.6);
    for (let j = 0; j < 3; j++) {
      const t = 0.15 + j * 0.3, o = q * (0.5 + t);
      blade(k, shade(g, 0.75 + R() * 0.5), x + cs * o, y + H * t, z + sn * o, cs + (R() - 0.5) * 0.8, 1.1 - j * 0.2, sn + (R() - 0.5) * 0.8, Math.max(0.13, H * 0.38), 0.09, norm(cs, 0.8, sn), 0.6 + t * 0.6);
    }
    const o = q * 1.5 + 0.04, px = x + cs * o, pz = z + sn * o;
    for (let m = 0; m < 3; m++) {
      const hx = px + (R() - 0.5) * 0.1, hz = pz + (R() - 0.5) * 0.1, top = y + H * (1.02 + R() * 0.12), s = 0.032 + R() * 0.02, tw = (R() - 0.5) * s;
      k.face(shade(c, 0.8 + R() * 0.4), [[hx + s, top + tw, hz], [hx, top + s * 0.5, hz + s], [hx - s, top - tw, hz], [hx, top - s * 0.4, hz - s]], { toward: [0, 1, 0], soft: [nn, nn, nn, nn] });
    }
  }
}

export function grass(k: Kit, x: number, y: number, z: number, h: number, color = GRASS, spread = h * 0.55) {
  if (flora.grows(k)) { flora.grass(k, x, y, z, h, spread); return; }
  const R = k.vary, base = leaf(color), n = k.near ? count(k, 20 + h * 16) : 7;
  for (let i = 0; i < n; i++) {
    const a = R() * TAU, c = Math.cos(a), d = Math.sin(a), q = spread * (0.3 + R() * 0.9), H = h * (0.65 + R() * 0.5) * (1.15 - (q / spread) * 0.4);
    const w = (k.near ? 0.02 : 0.06) * (0.85 + h * 0.55), s = shade(base, 0.72 + R() * 0.5), nn = norm(c, 1.5, d);
    const P = (t: number, sg: number): V3 => { const o = 0.03 + q * t * t, e = w * (1 - t) * sg; return [x + c * o - d * e, y + H * (1.6 * t - 0.6 * t * t), z + d * o + c * e]; };
    if (k.near) {
      k.face(s, [P(0, -1), P(0, 1), P(0.55, 1.3), P(0.55, -1.3)], { toward: nn, soft: [nn, nn, nn, nn], ao: [0.4, 0.4, 0.85, 0.85] });
      k.face(s, [P(0.55, -1.3), P(0.55, 1.3), P(1, 0)], { toward: nn, soft: [nn, nn, nn], ao: [0.85, 0.85, 1.1] });
    } else k.face(s, [P(0, -1), P(0, 1), P(1, 0)], { toward: nn, soft: [nn, nn, nn], ao: [0.5, 0.5, 1] });
  }
}

export function spire(k: Kit, x: number, y: number, z: number, h: number, r: number, color = YEW) {
  if (flora.grows(k)) { flora.spire(k, x, y, z, h, r); return; }
  const R = k.vary, c = leaf(color);
  const prof = (t: number) => r * (t < 0.25 ? 0.55 + (t / 0.25) * 0.45 : Math.pow(Math.max(0, 1 - (t - 0.25) / 0.75), 0.8));
  k.rod(lib('wood', 0x4a3a2c), [x, y - 0.1, z], [x, y + h * 0.2, z], r * 0.15, 5);
  const N = k.pick(8, 6), M = k.pick(6, 3), g: V3[][] = [], ns: V3[][] = [], ao: number[][] = [];
  for (let j = 0; j <= M; j++) {
    const t = j / M, q = prof(t) * k.pick(0.78, 1), row: V3[] = [], nr: V3[] = [];
    for (let i = 0; i <= N; i++) { const a = (i / N) * TAU, w = 1 + 0.12 * Math.sin(a * 3 + j * 1.9); row.push([x + Math.cos(a) * q * w, y + h * 0.08 + t * h * 0.9, z - Math.sin(a) * q * w]); nr.push(norm(Math.cos(a), 0.4, -Math.sin(a))); }
    g.push(row); ns.push(nr); ao.push(row.map(() => 0.6 + t * 0.5));
  }
  k.grid(faced(shade(c, k.pick(0.6, 1))), g, { normals: ns, ao });
  for (let i = 0; i < Math.min(120, count(k, 40 + h * 40)); i++) {
    const t = R() * 0.97, a = R() * TAU, cs = Math.cos(a), sn = Math.sin(a), q = prof(t) * (0.72 + R() * 0.3);
    blade(k, shade(c, 0.75 + R() * 0.55), x + cs * q, y + h * 0.08 + t * h * 0.9, z + sn * q, cs * 0.6, 1, sn * 0.6, 0.22 + R() * 0.12, 0.13, norm(cs, 0.5, sn), 0.75 + t * 0.4);
  }
}

export function vine(k: Kit, x: number, y: number, z: number, dx: number, dz: number, L: number, color = 0x72a03a) {
  if (flora.grows(k)) { if (k.near) flora.runner(k, x, y, z, dx, dz, L * 1.2, { tone: color === 0x80ae3c ? 1.25 : 0.95 }); return; }
  if (!k.near) return;
  const c = leaf(color), R = k.vary, n = norm(dx, 0.5, dz);
  for (let t = 0; t < L; t += 0.09 / density) {
    const side = (R() - 0.5) * 0.22, o = 0.03 + R() * 0.08;
    blade(k, shade(c, 0.75 + R() * 0.4), x + dx * o - dz * side, y - t, z + dz * o + dx * side, dx * 0.5 - dz * (R() - 0.5) * 1.6, -1, dz * 0.5 + dx * (R() - 0.5) * 1.6, 0.12, 0.1, n, 1 - t * 0.4);
  }
}

export type Mix = 'formal' | 'mixed' | 'prairie' | 'civic' | 'showy';
export function bed(k: Kit, cx: number, y: number, cz: number, w: number, d: number, mix: Mix, both = false, scale = 1) {
  const R = k.rng, step = 0.7 * Math.max(0.8, scale) * (density < 0.5 ? 1.4 : 1);
  const rows = Math.max(1, Math.round(d / (step * 0.95))), cols = Math.max(1, Math.round(w / (step * (rows === 1 ? 0.75 : 1))));
  const drift = R() * 10, hue = Math.floor(R() * BLOOMS.length);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const jitterA = R(), jitterB = R(), pick = R(), size = 0.85 + R() * 0.3;
    if (!k.near && (i + j) % 2 && cols > 2) continue;
    const u = (i + 0.5 + (jitterA - 0.5) * 0.5 + (j % 2 ? 0.2 : -0.1) * (cols > 1 && rows > 1 ? 1 : 0)) / cols;
    const v = rows === 1 ? 0.5 : (j + 0.5 + (jitterB - 0.5) * 0.4) / rows;
    const back = both ? 1 - Math.abs(v - 0.5) * 2 : rows === 1 ? 0.5 : v;
    const x = cx + (Math.min(0.97, Math.max(0.03, u)) - 0.5) * w, z = cz + (v - 0.5) * d;
    const f = 0.5 + 0.5 * Math.sin((cx + u * w) * 0.9 + drift + j * 0.8);
    const r = (rows === 1 ? Math.min(0.42 * scale, Math.max(0.26, (w / cols) * 0.62)) : Math.min(0.42 * scale, Math.max(0.24, Math.min(w / cols, d / rows) * 0.66))) * size * (k.near ? 1 : 1.25);
    const flower = BLOOMS[(hue + (f > 0.5 ? 1 : 0) * 2) % BLOOMS.length];
    const tall = back > 0.55 || (rows === 1 && f > 0.62);
    switch (mix) {
      case 'formal':
        if (rows === 1 && i % 2) annuals(k, x, y, z, r, BLOOMS[(hue & 2) + ((i >> 2) & 1)]);
        else if (tall || rows === 1) { if (pick < 0.62 || f < 0.55) bush(k, x, y, z, r * 1.15, r * 1.6, pick < 0.3 ? YEW : 0x3f6a32, { leafL: 0.13, tint: 0x5c8a3a }); else grass(k, x, y, z, 0.85 * scale, GRASS); }
        else if (f > 0.45) annuals(k, x, y, z, r * 0.9, BLOOMS[pick < 0.7 ? 0 : 1]);
        else perennial(k, x, y, z, 0.5, r, SALVIA);
        break;
      case 'mixed':
        if (tall) bush(k, x, y, z, r * 1.1, r * 1.6, f > 0.5 ? 0x5a8a3a : GREEN, { tint: FRESH, mix: 0.4 });
        else if (pick < 0.6) annuals(k, x, y, z, r * 0.95, flower);
        else if (pick < 0.8) perennial(k, x, y, z, 0.55 * scale, r, DAISY);
        else grass(k, x, y, z, 0.6 * scale, GRASS);
        break;
      case 'prairie':
        if (tall || f < 0.4) grass(k, x, y, z, (tall ? 1.0 : 0.6) * scale * size, pick < 0.5 ? GRASS : BLUEGRASS);
        else perennial(k, x, y, z, 0.65 * scale, r, f > 0.7 ? CONEFLOWER : DAISY);
        break;
      case 'civic':
        if (tall) { if (f > 0.5) spire(k, x, y, z, 1.1 * scale, 0.24); else grass(k, x, y, z, 0.95 * scale, GRASS); }
        else if (pick < 0.55) annuals(k, x, y, z, r * 0.9, flower);
        else bush(k, x, y, z, r, r * 1.1, 0x56863a, { tint: FRESH, leafL: 0.1 });
        break;
      case 'showy':
        if (tall) perennial(k, x, y, z, 0.7 * scale, r, pick < 0.5 ? SALVIA : DAISY);
        else annuals(k, x, y, z, r * 0.95, BLOOMS[(hue + Math.floor(f * 3)) % BLOOMS.length]);
        break;
      default: { const never: never = mix; void never; }
    }
  }
}
