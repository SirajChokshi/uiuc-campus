import { Color } from 'three';
import type { Building, Facade, XZ } from '../../core/data.ts';

export const PANO_W = 512, PANO_H = 128;
export const PANO_LOW = -0.12;
export const REACH = 160;
export const rowOf = (e: number) => Math.sqrt(Math.min(1, Math.max(0, (e - PANO_LOW) / (1 - PANO_LOW))));
const elevOf = (v: number) => PANO_LOW + (1 - PANO_LOW) * v * v;

export interface Crown { x: number; y: number; z: number; height: number; radius: number; evergreen?: boolean }
export interface Light { sun: [number, number, number]; key: [number, number, number]; amb: [number, number, number]; fog: [number, number, number]; night: number; haze: number }

const WALL: [RegExp, number][] = [[/brick_brown/, 0x5e4236], [/brick_tan/, 0xa88a68], [/painted/, 0xc8c2b8], [/brick|terra/, 0x8a4a38], [/lime/, 0xc4b8a0], [/sand/, 0xb59a78], [/stone|granite/, 0x9a948a], [/concrete|block|precast/, 0x9c9890], [/glass/, 0x4a5a66], [/metal|corrug|composite/, 0x8e9296], [/wood|shingle/, 0x7a6450], [/stucco/, 0xcbbfa8]];
const tmp = new Color();

interface Style { c: [number, number, number]; storey: number; bay: number; wx: number; wy: number; seed: number }
const styles = new WeakMap<Building, Style>();
const hash = (a: number, b: number) => { const h = Math.imul((a * 73856093) ^ (b * 19349663), 0x85ebca6b); return ((h ^ (h >>> 13)) & 1023) / 1023; };

function style(b: Building): Style {
  let s = styles.get(b);
  if (s) return s;
  const f: Partial<Facade> = b.facade ?? {}, m = f.material ?? '';
  tmp.setHex(WALL.find(([r]) => r.test(m))?.[1] ?? 0xa8a49c);
  if (f.color && /^#[0-9a-f]{3,8}$/i.test(f.color)) tmp.set(f.color);
  const peak = Math.max(tmp.r, tmp.g, tmp.b);
  if (peak > 0.6) tmp.multiplyScalar(0.6 / peak);
  let seed = 0;
  for (let i = 0; i < b.id.length; i++) seed = (seed * 31 + b.id.charCodeAt(i)) % 9973;
  const ws = f.windowStyle ?? 'punched', storey = Math.min(6, Math.max(2.8, b.floorHeight ?? b.height / Math.max(1, b.levels || 1)));
  const wide = ws === 'curtain' || m === 'glass' ? 0.95 : ws === 'ribbon' ? 0.85 : ws === 'none' || b.kind === 'utility' ? 0 : ws === 'sparse' ? 0.25 : f.glazing ? Math.min(0.9, Math.sqrt(f.glazing)) : 0.45;
  const tall = ws === 'curtain' || m === 'glass' ? 0.8 : ws === 'vertical' ? 0.85 : 0.5;
  s = { c: [tmp.r, tmp.g, tmp.b], storey, bay: Math.max(1.5, f.bayWidth ?? (ws === 'curtain' ? 1.6 : 3.4)), wx: b.kind === 'parking' ? 0.8 : wide, wy: tall, seed };
  styles.set(b, s);
  return s;
}

const SLOPE = Float32Array.from({ length: PANO_H }, (_, j) => { const e = elevOf((j + 0.5) / PANO_H); return e / Math.sqrt(1 - e * e); });
const rowAt = (slope: number) => rowOf(slope / Math.hypot(1, slope)) * PANO_H;
const DIR = Float32Array.from({ length: PANO_W * 2 }, (_, i) => { const a = ((i >> 1) + 0.5) / PANO_W * Math.PI * 2; return i & 1 ? Math.sin(a) : Math.cos(a); });

export class Panorama {
  readonly rgba = new Float32Array(PANO_W * PANO_H * 4);
  readonly depth = new Float32Array(PANO_W);
  private z = new Float32Array(PANO_W * PANO_H);
  private x = 0; private y = 0; private zc = 0;
  private L!: Light;

  begin(x: number, y: number, z: number, L: Light) {
    this.x = x; this.y = y; this.zc = z; this.L = L;
    this.rgba.fill(0); this.z.fill(Infinity); this.depth.fill(REACH);
  }

  building(b: Building) {
    if (b.kind === 'canopy' || !(b.height > 1)) return;
    const s = style(b);
    const roof = b.roof && b.roof.shape !== 'flat' ? (b.roof.height ?? 0) * 0.5 : 0;
    const parts = b.parts?.filter((q) => q.polygon?.[0]?.length > 2 && q.height > 1 && !q.minHeight);
    if (parts?.length) for (const q of parts) this.ring(q.polygon[0], b.baseY, q.height, s);
    else this.ring(b.polygon[0], b.baseY, b.height + roof, s);
  }

  private ring(r: XZ[], base: number, h: number, s: Style) {
    for (let i = 0; i < r.length; i++) this.wall(r[i], r[(i + 1) % r.length], base, h, s);
  }

  private wall(A: XZ, B: XZ, base: number, h: number, s: Style) {
    const ax = A[0] - this.x, az = A[1] - this.zc, ex = B[0] - A[0], ez = B[1] - A[1];
    const len = Math.hypot(ex, ez);
    if (len < 0.3) return;
    let nx = -ez / len, nz = ex / len;
    if (nx * ax + nz * az > 0) { nx = -nx; nz = -nz; }
    const off = -(nx * ax + nz * az);
    if (off > REACH || off < 0.5) return;
    const a0 = Math.atan2(az, ax) / (Math.PI * 2);
    let span = Math.atan2(az + ez, ax + ex) / (Math.PI * 2) - a0;
    span -= Math.round(span);
    const lo = a0 + Math.min(0, span), i0 = Math.ceil(lo * PANO_W - 0.5), i1 = Math.floor((a0 + Math.max(0, span)) * PANO_W - 0.5);
    if (i1 < i0) return;
    const { sun, key, amb, fog, night, haze } = this.L;
    const lit = sun[1] > -0.05 ? Math.max(0, nx * sun[0] + nz * sun[2]) / Math.PI : 0;
    const cross = ax * ez - az * ex, tx = ex / len, tz = ez / len;
    const ambUp = [amb[0] * 0.75, amb[1] * 0.75, amb[2] * 0.75];
    const wr = s.c[0] * (ambUp[0] + key[0] * lit), wg = s.c[1] * (ambUp[1] + key[1] * lit), wb = s.c[2] * (ambUp[2] + key[2] * lit);
    const gr = amb[0] * 0.75 + wr * 0.08, gg = amb[1] * 0.8 + wg * 0.08, gb = amb[2] * 0.95 + wb * 0.08;
    const glow = smooth(night) * 0.35;
    for (let i = i0; i <= i1; i++) {
      const c = ((i % PANO_W) + PANO_W) % PANO_W, dx = DIR[c * 2], dz = DIR[c * 2 + 1];
      const den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-6) continue;
      const t = cross / den;
      if (t <= 0.5) continue;
      const along = (dx * t - ax) * tx + (dz * t - az) * tz;
      const j0 = Math.max(0, Math.floor(rowAt((base - 1 - this.y) / t))), j1 = Math.min(PANO_H - 1, Math.ceil(rowAt((base + h - this.y) / t)) - 1);
      const topRow = rowAt((base + h - this.y) / t);
      const mist = Math.min(0.85, 1 - Math.exp(-t * haze) + t / REACH * 0.15);
      const bay = Math.floor(along / s.bay), bu = along / s.bay - bay;
      const px = (t * Math.PI * 2) / PANO_W / s.bay, blur = Math.min(1, Math.max(0, px * 3 - 0.4));
      const inBay = Math.abs(bu - 0.5) < s.wx / 2 ? 1 : 0;
      if (h > 4 && t < this.depth[c]) this.depth[c] = t;
      for (let j = j0; j <= j1; j++) {
        const k = j * PANO_W + c;
        if (t >= this.z[k]) continue;
        const cover = Math.min(1, topRow - j);
        if (cover <= 0.05) continue;
        this.z[k] = t;
        const up = this.y + SLOPE[j] * t - base, fl = Math.floor(up / s.storey), fv = up / s.storey - fl;
        const sharp = up > 0.6 && up < h - 0.6 && Math.abs(fv - 0.55) < s.wy / 2 ? inBay : 0;
        const win = sharp + (s.wx * s.wy * 0.8 - sharp) * blur;
        const shade = 0.6 + 0.4 * Math.min(1, Math.max(0, up / 4));
        const lamp = glow > 0 ? glow * (blur > 0.5 ? 0.3 : hash(bay + s.seed, fl) < 0.35 ? 1 : 0) : 0;
        let r = wr * shade + (gr + lamp - wr * shade) * win, g = wg * shade + (gg + lamp * 0.75 - wg * shade) * win, b = wb * shade + (gb + lamp * 0.45 - wb * shade) * win;
        r += (fog[0] - r) * mist; g += (fog[1] - g) * mist; b += (fog[2] - b) * mist;
        const o = k * 4, D = this.rgba;
        D[o] = r * cover; D[o + 1] = g * cover; D[o + 2] = b * cover; D[o + 3] = cover;
      }
    }
  }

  tree(T: Crown) {
    const cx = T.x - this.x, cz = T.z - this.zc, t = Math.hypot(cx, cz), R = Math.min(T.radius, 8);
    if (t > REACH * 0.8 || R < 0.5) return;
    const near = Math.max(t, 1.5), half = Math.atan2(R, near) / (Math.PI * 2) * PANO_W, mid = Math.atan2(cz, cx) / (Math.PI * 2) * PANO_W - 0.5;
    const H = T.height, foot = T.evergreen ? 0.12 : 0.32, cy = T.y + H * (1 + foot) / 2 - this.y, ry = H * (1 - foot) / 2;
    const { sun, key, amb, fog, haze } = this.L, seed = Math.floor(T.x * 7 + T.z * 13) & 4095;
    const toward = t > 0.1 ? -(cx * sun[0] + cz * sun[2]) / t : 0, aside = t > 0.1 ? (-cz * sun[0] + cx * sun[2]) / t : 0;
    const mist = Math.min(0.85, 1 - Math.exp(-t * haze) + t / REACH * 0.12), tone = 0.8 + hash(seed, 3) * 0.4;
    const lr = 0.055 * tone, lg = 0.095 * tone, lb = 0.03 * tone;
    const reach = Math.min(half * 1.1, PANO_W / 3);
    for (let i = Math.ceil(mid - reach); i <= mid + reach; i++) {
      const c = ((i % PANO_W) + PANO_W) % PANO_W, u = (i - mid) / Math.max(half, 0.5);
      const wob = 1 + (hash(c >> 1, seed) - 0.5) * 0.18, ext = Math.sqrt(Math.max(0, 1 - (u / wob) ** 2)) * ry;
      const trunk = Math.abs(u) * R < Math.max(0.25, (near * 3.2) / PANO_W);
      if (ext <= 0 && !trunk) continue;
      const j0 = Math.max(0, Math.floor(rowAt((trunk ? T.y - this.y - 0.5 : cy - ext) / near))), j1 = Math.min(PANO_H - 1, Math.floor(rowAt((cy + ext) / near)));
      if (t < this.depth[c]) this.depth[c] = Math.max(t, 3);
      for (let j = j0; j <= j1; j++) {
        const k = j * PANO_W + c;
        if (near >= this.z[k]) continue;
        const v = (SLOPE[j] * near - cy) / ry, inCrown = ext > 0 && Math.abs(v * ry) <= ext;
        if (!inCrown && !(trunk && v < 0)) continue;
        this.z[k] = near;
        const lump = hash((c >> 1) + seed, (j >> 1) + seed * 3), face = Math.sqrt(Math.max(0, 1 - u * u - v * v));
        const lit = inCrown ? Math.max(0, toward * face * 0.8 + aside * u * 0.7 + sun[1] * (0.35 + v * 0.5) + (lump - 0.5) * 0.5) / Math.PI : 0.05;
        const occ = inCrown ? (0.55 + 0.35 * v + 0.4 * lump) : 0.4;
        let r = (inCrown ? lr : 0.08) * (amb[0] * occ + key[0] * lit), g = (inCrown ? lg : 0.065) * (amb[1] * occ + key[1] * lit), b = (inCrown ? lb : 0.05) * (amb[2] * occ + key[2] * lit);
        r += (fog[0] - r) * mist; g += (fog[1] - g) * mist; b += (fog[2] - b) * mist;
        const o = k * 4, D = this.rgba;
        D[o] = r; D[o + 1] = g; D[o + 2] = b; D[o + 3] = 1;
      }
    }
  }

  encode(data: Uint8Array, depths: Uint8Array) {
    const L = this.L;
    const gain = Math.max(0.02, Math.max(L.amb[0], L.amb[1], L.amb[2]) * 1.3 + Math.max(L.key[0], L.key[1], L.key[2]) * 0.25, L.night > 0.2 ? 0.4 : 0);
    const src = this.rgba, inv = 1 / gain;
    for (let i = 0; i < src.length; i += 4) {
      const c = src[i + 3];
      if (c <= 0) { data[i] = data[i + 1] = data[i + 2] = data[i + 3] = 0; continue; }
      for (let j = 0; j < 3; j++) data[i + j] = Math.min(255, Math.sqrt(Math.min(1, (src[i + j] / c) * inv)) * 255 * c);
      data[i + 3] = c * 255;
    }
    const D = this.depth;
    for (let i = 0; i < PANO_W; i++) {
      let m = 0;
      for (let o = -12; o <= 12; o += 3) m += D[(i + o + PANO_W) % PANO_W];
      depths[i * 4] = Math.min(255, (m / 9 / REACH) * 255);
    }
    return gain;
  }
}

const smooth = (n: number) => { const t = Math.min(1, Math.max(0, (n - 0.2) / 0.5)); return t * t * (3 - 2 * t); };
