
import type * as THREE from 'three/webgpu';
import type { Building, Polygon } from '../../../core/data.ts';
import type { InteriorVolume } from '../interior.ts';

type N = any;
type Vol = { [K in keyof InteriorVolume]: InteriorVolume[K] } & { canvas: HTMLCanvasElement; tex: THREE.Texture; origin: N; invSize: N; span: N };
interface Floor { level: number; y: number; height: number; outline?: Polygon; rooms?: { polygon?: Polygon }[] }

const SIZE = 256;
const STEPS = 16;

export interface VolumePlan {
  full: Polygon[]; y0: number; y1: number;
  rooms: Polygon[]; r0: number; r1: number;
  floorY: number; height: number;
  door?: { x: number; z: number; nx: number; nz: number; width: number };
}

const sound = (q: Polygon | undefined): q is Polygon => !!q && q[0]?.length > 2;

export function fullVolume(b: Building, floors: Floor[] | undefined, level: number, floorY: number, height: number) {
  const F = (floors ?? []).filter((f) => f.level === level);
  const full = [b.polygon, ...F.flatMap((f) => [...(f.outline ? [f.outline] : []), ...(f.rooms ?? []).map((r) => r?.polygon)])].filter(sound);
  const base = Number.isFinite(b.baseY) ? b.baseY : 0;
  const lo = Math.min(0, ...F.map((f) => f.y)), hi = Math.max(b.height, ...F.map((f) => f.y + f.height), floorY - base + height);
  return { full, y0: base + lo - 1, y1: base + hi + 0.5 };
}

export function encode(m: number) {
  if (m <= 0) return 0;
  if (m >= 1) return 255;
  const t = 0.5 - Math.sin(Math.asin(1 - 2 * m) / 3);
  return Math.round((0.35 + 0.3 * t) * 255);
}
const LUT = Uint8Array.from({ length: 256 }, (_, i) => encode(i / 255));
export function decode(r: number) { const t = Math.min(1, Math.max(0, (r / 255 - 0.35) / 0.3)); return t * t * (3 - 2 * t); }

export const doorway = (a: number) => { const t = Math.min(1, Math.max(0, (0.5 - a) / 1.2)); return t * t * (3 - 2 * t); };

export function raster(polys: Polygon[], x0: number, z0: number, w: number, h: number, grow: number, out: Float32Array, n = SIZE) {
  out.fill(0);
  const sx = w / n, sz = h / n, xs: number[] = [];
  for (const poly of polys) {
    let lo = Infinity, hi = -Infinity;
    for (const q of poly[0]) { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); }
    const j0 = Math.max(0, Math.floor((lo - grow - z0) / sz)), j1 = Math.min(n - 1, Math.ceil((hi + grow - z0) / sz));
    for (let j = j0; j <= j1; j++) for (let g = -1; g <= 1; g++) {
      const z = Math.min(hi - 1e-4, Math.max(lo + 1e-4, z0 + (j + 0.5) * sz + g * grow));
      if (Math.abs(z - (z0 + (j + 0.5) * sz)) > grow + 1e-3) continue;
      xs.length = 0;
      for (const r of poly) for (let i = 0, k = r.length - 1; i < r.length; k = i++) {
        const a = r[k], b = r[i];
        if (a[1] > z !== b[1] > z) xs.push(a[0] + ((z - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const c0 = Math.max(0, Math.ceil((xs[i] - grow - x0) / sx - 0.5)), c1 = Math.min(n - 1, Math.floor((xs[i + 1] + grow - x0) / sx - 0.5));
        if (c1 >= c0) out.fill(1, j * n + c0, j * n + c1 + 1);
      }
    }
  }
  return out;
}

type Lit = Parameters<InteriorVolume['set']>[3];

export class DoorVolume {
  private V: Vol;
  private part = new Float32Array(SIZE * SIZE);
  private whole = new Float32Array(SIZE * SIZE);
  private img: ImageData | null = null;
  private shown = -1;
  plan: VolumePlan | null = null;
  private set: InteriorVolume['set'];
  private last: { polys: Polygon[] | null; y0: number; y1: number; rooms: Lit } | null = null;
  private theirs = true;

  constructor(v: InteriorVolume) {
    this.V = v as unknown as Vol;
    const set = (this.set = v.set.bind(v));
    v.set = (polys, y0 = 0, y1 = 0, rooms = []) => { this.last = { polys, y0, y1, rooms }; this.theirs = true; this.shown = -1; set(polys, y0, y1, rooms); };
  }

  adopt() {
    const p = this.plan, l = this.last;
    if (!p || !l?.polys) return;
    const L = l.polys;
    if (l.y0 === p.y0 && l.y1 === p.y1 && p.full.length === L.length && p.full.every((q, i) => q === L[i])) return;
    const s = this.V.storey.value.clone();
    Object.assign(p, { full: L, y0: l.y0, y1: l.y1, r0: Math.max(l.y0, p.r0), r1: Math.min(l.y1, p.r1) });
    this.load(p); this.V.storey.value.copy(s);
  }

  load(plan: VolumePlan) {
    const V = this.V;
    this.plan = plan; this.shown = -1;
    this.set(plan.full, plan.y0, plan.y1, []);
    this.theirs = false;
    V.storey.value.set(plan.floorY, plan.height || 3.2);
    if (!this.img) {
      this.img = new ImageData(SIZE, SIZE);
      const D = this.img.data;
      for (let i = 0; i < D.length; i += 4) { D[i + 1] = 153; D[i + 3] = 255; }
    }
    const o = V.origin.value, w = 1 / V.invSize.value.x, h = 1 / V.invSize.value.y, d = plan.door;
    raster(plan.full, o.x, o.y, w, h, 0.15, this.whole);
    raster(plan.rooms.filter(sound), o.x, o.y, w, h, 0.15, this.part);
    for (let j = 0, i = 0; j < SIZE; j++) for (let c = 0; c < SIZE; c++, i++) {
      if (!this.whole[i]) { this.part[i] = 0; continue; }
      if (!d) continue;
      const x = o.x + ((c + 0.5) / SIZE) * w - d.x, z = o.y + ((j + 0.5) / SIZE) * h - d.z;
      if (x > 4 || x < -4 || z > 4 || z < -4) continue;
      const a = x * d.nx + z * d.nz, side = Math.abs(z * d.nx - x * d.nz);
      if (side < d.width / 2 + 0.3 && a > -0.8 && a < 0.6) this.part[i] = doorway(a);
    }
  }

  show(k: number) {
    const V = this.V, p = this.plan, img = this.img;
    if (!p || !img) return;
    if (k >= 1) { this.restore(); V.on.value = 1; return; }
    V.on.value = 1;
    V.span.value.set(p.r0 + (p.y0 - p.r0) * k, p.r1 + (p.y1 - p.r1) * k);
    const q = Math.min(STEPS - 1, Math.round(k * STEPS));
    if (q === this.shown) return;
    this.shown = q; this.theirs = false;
    const D = img.data, t = q / STEPS;
    for (let i = 0; i < this.part.length; i++) { const a = this.part[i]; D[i * 4] = this.whole[i] ? LUT[Math.round((a + (1 - a) * t) * 255)] : 0; }
    V.canvas.getContext('2d')!.putImageData(img, 0, 0);
    V.tex.needsUpdate = true;
  }

  restore() {
    const V = this.V, p = this.plan, l = this.last;
    if (!p) return;
    if (!this.theirs) {
      const on = V.on.value;
      if (l) this.set(l.polys, l.y0, l.y1, l.rooms); else this.set(p.full, p.y0, p.y1, []);
      V.on.value = on; this.theirs = true; this.shown = -1;
    } else if (l) V.span.value.set(l.y0, l.y1);
  }

  drop() { this.plan = null; this.shown = -1; }
}
