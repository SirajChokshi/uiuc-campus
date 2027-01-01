import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Part } from '../library.ts';
import { Mesher, rgb, type Buf, type Mat } from '../mesher.ts';

type N = any;
const T: N = TSL;
type V3 = [number, number, number];
type Sample = { c: V3; w: number };

const WHOLE = new Set(['rug', 'mat', 'sofa', 'armchair', 'curtain', 'partition', 'pew', 'round_table']);
const UNTOUCHED = new Set(['art', 'poster', 'screen', 'mirror', 'computer', 'projector', 'menu', 'board']);
const DECK = /table|desk/;
const SOFT = /felt|cloth|fab|uphol|leather|velvet|wool|cushion|seat|paint|shell|tint|vinyl|linen|top|body|skin|finish/i;
const HARD = /metal|steel|chrom|iron|alum|brass|cast|trim|frame|leg|glass|screen|book|content|goods|product|food|prop|clutter|decal|label|shade_?metal/i;

const lum = (c: V3) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
const feat = (c: V3): V3 => { const r = Math.sqrt(c[0]), g = Math.sqrt(c[1]), b = Math.sqrt(c[2]); return [(r + g + b) / 3, r - g, (r + g) / 2 - b]; };
const LW = 0.55;
const dist = (a: V3, b: V3) => Math.hypot((a[0] - b[0]) * LW, a[1] - b[1], a[2] - b[2]);

export function dominant(samples: Sample[], hint?: V3): { c: V3; share: number; reach: number } | null {
  if (!samples.length) return null;
  const bins = new Map<number, { c: V3; w: number }>();
  let total = 0;
  for (const s of samples) {
    const f = feat(s.c), k = (Math.round(f[0] * 8) * 32 + Math.round(f[1] * 12) + 16) * 32 + Math.round(f[2] * 12) + 16;
    let b = bins.get(k);
    if (!b) bins.set(k, (b = { c: [0, 0, 0], w: 0 }));
    for (let i = 0; i < 3; i++) b.c[i] += s.c[i] * s.w;
    b.w += s.w; total += s.w;
  }
  if (!(total > 0)) return null;
  const list = [...bins.values()].sort((a, b) => b.w - a.w).slice(0, 48).map((b) => { const c: V3 = [b.c[0] / b.w, b.c[1] / b.w, b.c[2] / b.w]; return { c, f: feat(c), w: b.w }; });
  const R = 0.11;
  const around = (f: V3) => list.reduce((s, q) => s + (dist(f, q.f) < R ? q.w : 0), 0);
  let best = hint ? feat(hint) : null;
  if (!best) {
    let top = -1;
    for (const q of list) {
      const chroma = Math.hypot(q.f[1], q.f[2]), s = around(q.f) * (1 + Math.min(0.6, chroma * 4)) * (q.f[0] < 0.12 ? 0.6 : 1);
      if (s > top) { top = s; best = q.f; }
    }
  }
  const mean: V3 = [0, 0, 0];
  let w = 0;
  for (const q of list) if (dist(best!, q.f) < R) { w += q.w; for (let i = 0; i < 3; i++) mean[i] += q.c[i] * q.w; }
  if (!w) return null;
  const c: V3 = [mean[0] / w, mean[1] / w, mean[2] / w];
  return { c, share: w / total, reach: R * 1.25 };
}

const contrast = (from: number, to: number) => Math.min(0.9, Math.max(0.45, 0.9 - Math.log2(Math.max(1, to / from)) * 0.15));

const ORDER: Mat[] = ['fabric', 'wood', 'paint', 'gloss', 'brick', 'stone', 'concrete', 'metal'];
function* tris(b: Buf) {
  const P = b.pos;
  for (let i = 0; i < b.idx.length; i += 3) {
    const a = b.idx[i] * 3, c = b.idx[i + 1] * 3, d = b.idx[i + 2] * 3;
    const ux = P[c] - P[a], uy = P[c + 1] - P[a + 1], uz = P[c + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2];
    yield { a, w: Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2 };
  }
}
const areaOf = (b: Buf) => { let s = 0; for (const t of tris(b)) s += t.w; return s; };

export function tintBuilt(M: Mesher, kind: string, color: number): Mesher {
  if (UNTOUCHED.has(kind)) return M;
  const sized = ORDER.filter((m) => M.bufs.get(m)?.idx.length).map((m) => ({ m, b: M.bufs.get(m)!, a: areaOf(M.bufs.get(m)!) }));
  if (!sized.length) return M;
  const most = Math.max(...sized.map((s) => s.a)), plain = sized.filter((s) => s.m !== 'metal'), lead = sized[0].m === 'fabric' ? sized[0] : sized.find((s) => s.m !== 'metal' && s.a > most * 0.35) ?? plain.find((s) => s.a > most * 0.15 && /chair|stool/.test(kind)) ?? sized.reduce((p, q) => (q.a > p.a ? q : p));
  const b = lead.b, samples: Sample[] = [];
  for (const t of tris(b)) samples.push({ c: [b.col[t.a], b.col[t.a + 1], b.col[t.a + 2]], w: t.w });
  const d = dominant(samples);
  if (!d) return M;
  const to = rgb(color) as V3, ref = Math.max(lum(d.c), 0.004), k = contrast(ref, lum(to)), f0 = feat(d.c);
  const reach = WHOLE.has(kind) || lead.m === 'fabric' || lead.m === 'wood' ? 0.4 : 0.2;
  for (let i = 0; i < b.col.length; i += 3) {
    const c: V3 = [b.col[i], b.col[i + 1], b.col[i + 2]];
    if (dist(feat(c), f0) > reach) continue;
    const s = Math.min(1.8, Math.max(0.35, (lum(c) / ref) ** k));
    for (let j = 0; j < 3; j++) b.col[i + j] = Math.min(1, to[j] * s);
  }
  return M;
}

interface Pic { n: number; px: Uint8ClampedArray }
const pics = new WeakMap<object, Pic | null>();
let canvas: OffscreenCanvasRenderingContext2D | null = null;
const LIN = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });

function pic(t: THREE.Texture | null): Pic | null {
  const img = t?.image as (ImageBitmap & { data?: ArrayLike<number> }) | undefined;
  if (!img || !img.width) return null;
  const had = pics.get(img);
  if (had !== undefined) return had;
  const n = 128;
  let out: Pic | null = null;
  try {
    if (img.data && img.data.length >= img.width * img.height * 4) {
      const px = new Uint8ClampedArray(n * n * 4);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = (Math.floor((y / n) * img.height) * img.width + Math.floor((x / n) * img.width)) * 4; for (let j = 0; j < 4; j++) px[(y * n + x) * 4 + j] = img.data[o + j]; }
      out = { n, px };
    } else if (typeof OffscreenCanvas !== 'undefined' && !img.data) {
      canvas ??= new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true });
      if (canvas) { canvas.clearRect(0, 0, n, n); canvas.drawImage(img, 0, 0, n, n); out = { n, px: canvas.getImageData(0, 0, n, n).data }; }
    }
  } catch { out = null; }
  pics.set(img, out);
  return out;
}

const tintable = (m: THREE.Material | THREE.Material[]): m is THREE.MeshStandardMaterial => {
  const s = m as THREE.MeshPhysicalMaterial;
  return !Array.isArray(m) && !!s.isMeshStandardMaterial && !(s as N).isNodeMaterial && !s.transparent && !(s.transmission > 0) && !s.emissiveMap && !s.name.startsWith('emissive') && !(s.emissive && s.emissiveIntensity > 0 && s.emissive.r + s.emissive.g + s.emissive.b > 0.3);
};

function sample(p: Part, m: THREE.MeshStandardMaterial, deck: boolean): Sample[] {
  const g = p.geo, pos = g.attributes.position, col = m.vertexColors ? g.attributes.color : undefined, uv = g.attributes[m.map?.channel ? `uv${m.map.channel}` : 'uv'];
  if (!pos) return [];
  const base = pic(m.map), orm = pic(m.metalnessMap), idx = g.index, count = Math.floor((idx ? idx.count : pos.count) / 3), step = Math.max(1, Math.floor(count / 700)), out: Sample[] = [];
  if (m.map) m.map.updateMatrix();
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), t = new THREE.Vector2();
  for (let i = 0; i < count; i += step) {
    const v = [0, 1, 2].map((j) => (idx ? idx.getX(i * 3 + j) : i * 3 + j));
    A.fromBufferAttribute(pos, v[0]).applyMatrix4(p.m); B.fromBufferAttribute(pos, v[1]).applyMatrix4(p.m).sub(A); C.fromBufferAttribute(pos, v[2]).applyMatrix4(p.m).sub(A);
    let w = B.cross(C).length() * step / 2;
    if (!(w > 0)) continue;
    if (deck && Math.abs(B.y) / (w * 2 / step) > 0.9) w *= 6;
    const c: V3 = [m.color.r, m.color.g, m.color.b];
    if (col) for (let j = 0; j < 3; j++) c[j] *= (col.getComponent(v[0], j) + col.getComponent(v[1], j) + col.getComponent(v[2], j)) / 3;
    if (uv && (base || orm)) {
      t.set((uv.getX(v[0]) + uv.getX(v[1]) + uv.getX(v[2])) / 3, (uv.getY(v[0]) + uv.getY(v[1]) + uv.getY(v[2])) / 3);
      if (m.map) m.map.transformUv(t);
      const at = (q: Pic) => { const x = Math.min(q.n - 1, Math.floor((t.x - Math.floor(t.x)) * q.n)), y = Math.min(q.n - 1, Math.floor((t.y - Math.floor(t.y)) * q.n)); return (y * q.n + x) * 4; };
      if (orm && (orm.px[at(orm) + 2] / 255) * m.metalness > 0.6) continue;
      if (base) { const o = at(base); if (base.px[o + 3] < 100 && m.alphaTest > 0) continue; for (let j = 0; j < 3; j++) c[j] *= LIN[base.px[o + j]]; }
    } else if (m.metalness > 0.6) continue;
    out.push({ c, w });
  }
  return out;
}

interface Dye { mat: THREE.MeshStandardMaterial; ref: V3; reach: number; rest: number }

function dyes(parts: Part[], kind: string, hint?: number): Dye[] {
  if (UNTOUCHED.has(kind)) return [];
  const by = new Map<THREE.MeshStandardMaterial, Sample[]>();
  for (const p of parts) if (tintable(p.mat)) by.set(p.mat, [...(by.get(p.mat) ?? []), ...sample(p, p.mat, DECK.test(kind))]);
  const all = [...by].map(([mat, s]) => ({ mat, s, a: s.reduce((n, q) => n + q.w, 0) })).filter((q) => q.a > 0);
  const total = all.reduce((n, q) => n + q.a, 0);
  if (!total) return [];
  const score = (q: { mat: THREE.Material; a: number }) => q.a * (SOFT.test(q.mat.name) ? 2.5 : HARD.test(q.mat.name) ? 0.3 : 1);
  const lead = all.reduce((p, q) => (score(q) > score(p) ? q : p));
  const chosen = all.length > 1 && (kind === 'pool_table' || SOFT.test(lead.mat.name) || all.every((q) => q === lead || HARD.test(q.mat.name)));
  const pool = chosen ? lead.s : all.flatMap((q) => (q === lead || !HARD.test(q.mat.name) ? q.s : []));
  const want = hint === undefined ? null : dominant(pool, rgb(hint) as V3);
  const d = want && want.share > 0.1 ? want : dominant(pool);
  if (!d) return [];
  const whole = WHOLE.has(kind);
  const reach = whole ? d.reach * 1.8 : d.share < 0.5 ? d.reach * 1.5 : d.reach * 1.2;
  return all.filter((q) => (chosen ? q === lead : q === lead || !HARD.test(q.mat.name))).map((q) => ({ mat: q.mat, ref: d.c, reach, rest: whole ? 0.85 : 0 }));
}

const OFF = new THREE.Color(-1, -1, -1);

function dyed(src: THREE.MeshStandardMaterial, d: Dye, vc: boolean): THREE.Material {
  const Phys = (src as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial, m = (Phys ? new THREE.MeshPhysicalNodeMaterial() : new THREE.MeshStandardNodeMaterial()) as N;
  for (const k in src) if (k !== 'uuid' && k !== 'id') m[k] = (src as N)[k];
  const base: N = T.materialColor, f0 = feat(d.ref), ref = Math.max(lum(d.ref), 0.01);
  const L = (c: N) => T.dot(c, T.vec3(0.2126, 0.7152, 0.0722));
  const orig: N = (vc ? base.rgb.mul(T.vertexColor().rgb) : base.rgb).toVar();
  const to: N = T.instanceColor.rgb;
  const g = T.sqrt(orig.max(0)), df = T.vec3(g.r.add(g.g).add(g.b).div(3).sub(f0[0]).mul(LW), g.r.sub(g.g).sub(f0[1]), g.r.add(g.g).mul(0.5).sub(g.b).sub(f0[2]));
  const share = T.max(T.smoothstep(d.reach * 0.6, d.reach * 1.2, T.length(df)).oneMinus(), d.rest);
  const k = T.clamp(T.float(0.9).sub(T.log2(L(to).div(ref).max(1)).mul(0.15)), 0.45, 0.9);
  const s = T.clamp(T.pow(L(orig).div(ref).max(0.001), k), 0.3, 2);
  const out = T.mix(orig, to.mul(s).min(1), share);
  m.colorNode = T.vec4(T.mix(out, orig, T.step(to.r, -0.5)), vc ? base.a.mul(T.vertexColor().a) : base.a);
  m.setupDiffuseColor = function (b: N) {
    const o = b.object, held = o.instanceColor, v = this.vertexColors;
    o.instanceColor = null; this.vertexColors = false;
    try { THREE.NodeMaterial.prototype.setupDiffuseColor.call(this, b); } finally { o.instanceColor = held; this.vertexColors = v; }
  };
  m.userData = { ...src.userData, weather: false };
  return m;
}

export class Dyer {
  private made = new Map<THREE.Material, Map<string, THREE.Material | null>>();
  private plans = new WeakMap<Part[], Map<THREE.Material, Dye>>();
  private colours = new Map<number, THREE.Color>();

  color(c: number | undefined) {
    if (c === undefined) return OFF;
    let k = this.colours.get(c);
    if (!k) this.colours.set(c, (k = new THREE.Color(c)));
    return k;
  }
  material(parts: Part[], p: Part, kind: string, hint?: unknown): THREE.Material | null {
    if (Array.isArray(p.mat)) return null;
    let plan = this.plans.get(parts);
    if (!plan) {
      const h = typeof hint === 'string' && /^#[0-9a-f]{6}$/i.test(hint) ? parseInt(hint.slice(1), 16) : undefined;
      this.plans.set(parts, (plan = new Map(dyes(parts, kind, h).map((d) => [d.mat as THREE.Material, d]))));
    }
    const d = plan.get(p.mat);
    if (!d) return null;
    let per = this.made.get(p.mat);
    if (!per) this.made.set(p.mat, (per = new Map()));
    const key = d.ref.map((v) => v.toFixed(3)).join();
    let m = per.get(key);
    if (m === undefined) per.set(key, (m = dyed(d.mat, d, d.mat.vertexColors && !!p.geo.attributes.color)));
    return m;
  }
  dispose() { for (const per of this.made.values()) for (const m of per.values()) m?.dispose(); this.made.clear(); }
}

type Dyed = { kind: string; dye?: number; fix?: string };
export const dyeKey = (it: Dyed) => (it.dye === undefined ? '' : `|${it.dye}`);
export function dyeBuilt(M: Mesher, it: Dyed) { if (it.dye !== undefined && !it.fix) tintBuilt(M, it.kind, it.dye); }
