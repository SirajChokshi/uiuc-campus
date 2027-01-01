

import { packSigns } from '../hillclimb/mem-inside-signs.ts';
import type * as THREE from 'three/webgpu';
import type { UV } from '../mesher.ts';

type G = CanvasRenderingContext2D;
type Draw = (g: G, w: number, h: number) => void;

const AIM = 900;
const NEAR = 1.2;
const MOST = 8;
const GRID = 64, ROWS = 64, INSET = 0.125, SPAN = 1 - 2 * INSET, BANDS = 8;

export interface Face { key: string; w: number; h: number;   area: number }
interface Slot extends Face { draw: Draw; at: UV }
export interface Placed { x: number; y: number; w: number; h: number; pad: number }

function worth(key: string) {
  if (/^D\|(photo|screen|vending)/.test(key) || /^B\|[^|]*\|(stock|frames)\|/.test(key) || /^(racking|F\|mirror)\|/.test(key)) return 0.6;
  if (/^D\|(art|board|clock)/.test(key) || /^(art|motif)\|/.test(key)) return 0.75;
  return 1;
}

export function growth(f: Face, aim: number) {
  if (!(f.area > 0)) return 1;
  const m = Math.sqrt(f.area), seen = m <= NEAR ? m : NEAR * (m / NEAR) ** 0.7;
  return Math.min(MOST, Math.max(1, (aim * worth(f.key) * seen) / Math.sqrt(f.w * f.h)));
}

const padOf = (k: number) => Math.max(2, Math.min(8, Math.floor(2 * k)));

export function pack(sizes: readonly { w: number; h: number; pad: number }[], W: number, H: number) {
  const order = sizes.map((_, i) => i).sort((a, b) => sizes[b].h - sizes[a].h || sizes[b].w - sizes[a].w || a - b);
  let sky: { x: number; y: number; w: number }[] = [{ x: 0, y: 0, w: W }];
  const out: Placed[] = new Array(sizes.length);
  let top = 0;
  for (const i of order) {
    const s = sizes[i], w = s.w + 2 * s.pad, h = s.h + 2 * s.pad;
    if (w > W) return null;
    let bx = -1, by = Infinity;
    for (let a = 0; a < sky.length; a++) {
      const x = sky[a].x;
      if (x + w > W) break;
      let y = 0;
      for (let b = a; b < sky.length && sky[b].x < x + w && y < by; b++) y = Math.max(y, sky[b].y);
      if (y < by) { by = y; bx = x; }
    }
    if (bx < 0 || by + h > H) return null;
    out[i] = { x: bx + s.pad, y: by + s.pad, w: s.w, h: s.h, pad: s.pad };
    top = Math.max(top, by + h);
    const next: typeof sky = [];
    const add = (x: number, y: number, n: number) => {
      const l = next[next.length - 1];
      if (n <= 0) return;
      if (l && l.y === y) l.w += n; else next.push({ x, y, w: n });
    };
    let put = false;
    for (const q of sky) {
      if (q.x < bx) add(q.x, q.y, Math.min(q.w, bx - q.x));
      if (!put && q.x + q.w > bx) { add(bx, by + h, w); put = true; }
      if (q.x + q.w > bx + w) { const x = Math.max(q.x, bx + w); add(x, q.y, q.x + q.w - x); }
    }
    sky = next;
  }
  return { at: out, top };
}

export function layout(faces: readonly Face[], W: number, H: number, aim = (AIM * W) / 2048) {
  const fit = (d: number, base = 1) => pack(faces.map((f) => {
    const k = Math.min(growth(f, d) * base, (W - 8) / (f.w + 4), (H - 8) / (f.h + 4));
    return { w: Math.max(4, Math.floor(f.w * k)), h: Math.max(4, Math.floor(f.h * k)), pad: padOf(k) };
  }), W, H);
  const full = fit(aim);
  if (full) return full;
  let best = fit(0);
  if (!best) {
    for (let b = 0.9; !best && b > 0.05; b *= 0.85) best = fit(0, b);
    return best ?? pack(faces.map(() => ({ w: 4, h: 4, pad: 2 })), W, Infinity)!;
  }
  let lo = 0, hi = aim;
  for (let i = 0; i < 7; i++) {
    const mid = (lo + hi) / 2, r = fit(mid);
    if (r) { best = r; lo = mid; } else hi = mid;
  }
  return best;
}

function scaled(g: G, k: number): G {
  if (Math.abs(k - 1) < 0.02) return g;
  const bound = new Map<PropertyKey, unknown>();
  return new Proxy(g, {
    get(t, p) {
      const v = Reflect.get(t, p, t);
      if (typeof v !== 'function') return v;
      let f = bound.get(p);
      if (!f) bound.set(p, (f = v.bind(t)));
      return f;
    },
    set(t, p, v) {
      if (p === 'shadowBlur' || p === 'shadowOffsetX' || p === 'shadowOffsetY') v *= k;
      else if (p === 'filter' && typeof v === 'string') v = v.replace(/blur\(([\d.]+)px\)/, (_, r) => `blur(${(+r * k).toFixed(2)}px)`);
      return Reflect.set(t, p, v, t);
    },
  });
}

const EAGER = /^C\|/;

function rehearse(g: G, draw: Draw, w: number, h: number) {
  g.save();
  try {
    g.beginPath(); g.rect(0, 0, 0, 0); g.clip();
    draw(g, w, h);
  } catch {   }
  g.restore();
}

const owners = new Map<number, SignFit>(), byTex = new WeakMap<THREE.Texture, SignFit>();
let turn = 0;
const bandOf = (v: number) => Math.floor((-v - 1) / ROWS);

export function signFaces(q: THREE.BufferGeometry) {
  const uv = q.attributes.uv?.array;
  if (!uv || !q.index) return;
  for (let i = 1; i < uv.length; i += 2) if (uv[i] < -1) { owners.get(bandOf(uv[i]))?.take(q); return; }
}

export function fitSigns(tex: THREE.Texture) { byTex.get(tex)?.fit(); }
export function* fittingSigns(tex: THREE.Texture): Generator<void, void> { const f = byTex.get(tex); if (f) yield* f.fitting(); }

export function addOwn(atlas: { add(key: string, w: number, h: number, draw: Draw): UV }, key: string, w: number, h: number, draw: Draw): UV | null {
  let drew = false;
  const uv = atlas.add(key, w, h, (g, W, H) => { drew = true; draw(g, W, H); });
  return drew || (uv[1] < -1 && owners.get(bandOf(uv[1]))?.holds(key, uv)) ? uv : null;
}

export class SignFit {
  private slots: Slot[] = [];
  private byKey = new Map<string, number>();
  private held = new Map<THREE.BufferGeometry, Float32Array>();
  private dirty = false;
  private laid = false;
  private band: number;
  private canvas: HTMLCanvasElement;
  private g: G;
  private tex: THREE.Texture;
  private size: number;

  constructor(canvas: HTMLCanvasElement, g: G, tex: THREE.Texture, size: number) {
    this.canvas = canvas; this.g = g; this.tex = tex; this.size = size;
    this.band = turn++ % BANDS;
    owners.set(this.band, this);
    byTex.set(tex, this);
  }

  dispose() {
    if (owners.get(this.band) === this) owners.delete(this.band);
    byTex.delete(this.tex);
    this.held.clear(); this.slots = []; this.byKey.clear();
  }

  private top() { return -1 - (this.band + 1) * ROWS; }
  private slot(u: number, v: number) {
    return bandOf(v) === this.band && u >= 0 && u < GRID ? this.slots[Math.floor(v - this.top()) * GRID + Math.floor(u)] : undefined;
  }

  add(key: string, w: number, h: number, draw: Draw): UV {
    let i = this.byKey.get(key);
    if (i === undefined) {
      i = this.slots.length;
      if (i >= GRID * ROWS) i = 0;
      else {
        if (EAGER.test(key)) rehearse(this.g, draw, w, h);
        this.byKey.set(key, i);
        this.slots.push({ key, w: Math.max(1, w), h: Math.max(1, h), draw, area: 0, at: [0, 0, 0, 0] });
        this.dirty = true;
      }
    }
    const x = i % GRID, y = this.top() + Math.floor(i / GRID);
    return [x + INSET, y + INSET, x + 1 - INSET, y + 1 - INSET];
  }

  holds(key: string, uv: UV) { return this.slot((uv[0] + uv[2]) / 2, (uv[1] + uv[3]) / 2)?.key === key; }

  take(q: THREE.BufferGeometry) {
    const src = Float32Array.from(q.attributes.uv.array);
    this.held.set(q, src);
    q.addEventListener('dispose', () => this.held.delete(q));
    this.measure(q, src);
    if (this.laid) { if (this.dirty) this.fit(); else this.move(q, src); }
  }

  fit() { const g = this.fitting(); while (!g.next().done); }
  *fitting(): Generator<void, void> {
    if (this.laid && !this.dirty) return;
    yield* this.paint();
    for (const [q, src] of this.held) this.move(q, src);
  }

  private measure(q: THREE.BufferGeometry, uv: Float32Array) {
    const p = q.attributes.position.array, ix = q.index!.array;
    for (let i = 0; i + 2 < ix.length; i += 3) {
      const a = ix[i], b = ix[i + 1], c = ix[i + 2];
      const s = this.slot((uv[a * 2] + uv[b * 2] + uv[c * 2]) / 3, (uv[a * 2 + 1] + uv[b * 2 + 1] + uv[c * 2 + 1]) / 3);
      if (!s) continue;
      const t = Math.abs((uv[b * 2] - uv[a * 2]) * (uv[c * 2 + 1] - uv[a * 2 + 1]) - (uv[c * 2] - uv[a * 2]) * (uv[b * 2 + 1] - uv[a * 2 + 1])) / 2;
      if (t < 1e-6) continue;
      const x1 = p[b * 3] - p[a * 3], y1 = p[b * 3 + 1] - p[a * 3 + 1], z1 = p[b * 3 + 2] - p[a * 3 + 2];
      const x2 = p[c * 3] - p[a * 3], y2 = p[c * 3 + 1] - p[a * 3 + 1], z2 = p[c * 3 + 2] - p[a * 3 + 2];
      const area = (Math.hypot(y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2) / 2) * ((SPAN * SPAN) / t);
      if (area > s.area) s.area = area;
    }
  }

  private *paint(): Generator<void, void> {
    const W = this.size, r = layout(this.slots, W, this.laid ? this.canvas.height : W);
    if (!this.laid) {
      let H = Math.min(W, 512);
      while (H < W && H < r.top * 1.25 + 128) H *= 2;
      if (H < W) this.canvas.height = H;
    }
    const H = this.canvas.height, g = this.g, n = this.slots.length;
    g.fillStyle = '#ccc'; g.fillRect(0, 0, W, H);
    yield;
    for (let i = 0; i < n && i < this.slots.length; i++) {
      const s = this.slots[i];
      const { x, y, w, h, pad } = r.at[i], kx = w / s.w, ky = h / s.h;
      g.save(); g.beginPath(); g.rect(x - pad, y - pad, w + 2 * pad, h + 2 * pad); g.clip();
      g.translate(x, y); g.scale(kx, ky);
      s.draw(scaled(g, kx), s.w, s.h);
      g.restore();
      s.at = [(x + 1) / W, 1 - (y + h - 1) / H, (x + w - 1) / W, 1 - (y + 1) / H];
      yield;
    }
    if (this.slots.length < n) return;
    this.tex.needsUpdate = true;
    packSigns(this.tex, this.slots.slice(0, n).map((s) => s.at));
    this.laid = true; this.dirty = this.slots.length > n;
  }

  private move(q: THREE.BufferGeometry, src: Float32Array) {
    const attr = q.attributes.uv as THREE.BufferAttribute, out = attr.array as Float32Array;
    if (!out) return;
    for (let i = 0; i < src.length; i += 2) {
      const u = src[i], v = src[i + 1], s = this.slot(u, v);
      if (!s) continue;
      const fu = (u - Math.floor(u) - INSET) / SPAN, fv = (v - Math.floor(v) - INSET) / SPAN;
      out[i] = s.at[0] + fu * (s.at[2] - s.at[0]);
      out[i + 1] = s.at[1] + fv * (s.at[3] - s.at[1]);
    }
    attr.needsUpdate = true;
  }
}
