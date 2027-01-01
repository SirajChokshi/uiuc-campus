

import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { arriving } from '../popin/turns-dissolve.ts';
import type { PeekSite, PeekWindow } from './peek-api.ts';
import { pressed } from './peek-depth-fields.ts';
import { along, facing, front, openingOf, pointOf, rise, type Opening } from './peek-opening.ts';
import { release } from './peek-pixels.ts';

type N = any;
const T: N = TSL;

const SLACK = 0.15;
const FRONT = 0.1;
export const SLAB = 0.1;
const HALF = 5;
const WIDE = 4;
const GRAIN = 0.02, MOST = 1 << 20, ATLAS = 1024;

export interface Outline {
  o: Opening; press: number;
  mid: number; spread: number;
  w: number; h: number; x: number; y: number;
  at: Float32Array;
  tris: number[][];
}

export function outlines(windows: PeekWindow[], panes: THREE.Mesh): Outline[] {
  const O = windows.map(openingOf), list = new Map<number, Outline>();
  windows.forEach((w, i) => { if (pressed(w)) list.set(i, { o: O[i], press: w.press!, mid: 0, spread: 0, w: 0, h: 0, x: 0, y: 0, at: new Float32Array(0), tris: [] }); });
  const P = panes.geometry.attributes.position, Nn = panes.geometry.attributes.normal, off = panes.position;
  for (let i = 0; i + 2 < P.count; i += 3) {
    const v = [0, 1, 2].map((k) => [P.getX(i + k) + off.x, P.getY(i + k) + off.y, P.getZ(i + k) + off.z]);
    const cx = (v[0][0] + v[1][0] + v[2][0]) / 3, cy = (v[0][1] + v[1][1] + v[2][1]) / 3, cz = (v[0][2] + v[1][2] + v[2][2]) / 3, nx = Nn.getX(i), ny = Nn.getY(i), nz = Nn.getZ(i);
    const k = O.findIndex((o) => facing(o, nx, ny, nz) > 0.999 && Math.abs(front(o, cx, cy, cz)) <= o.depth + 1e-3
      && v.every((p) => Math.abs(along(o, p[0], p[2])) <= o.hw + 0.121 && Math.abs(rise(o, p[0], p[1], p[2])) <= o.hh + 0.121));
    const q = list.get(k);
    if (q) q.tris.push(v.flatMap((p) => [along(q.o, p[0], p[2]), rise(q.o, p[0], p[1], p[2]), front(q.o, p[0], p[1], p[2])]));
  }
  const out = [...list.values()].filter((q) => q.tris.length);
  const area = out.reduce((s, q) => s + 4 * (q.o.hw + SLACK) * (q.o.hh + SLACK), 0), grain = Math.max(GRAIN, Math.sqrt(area / MOST));
  for (const q of out) {
    let sum = 0, lo = Infinity, hi = -Infinity;
    for (const t of q.tris) for (let k = 2; k < 9; k += 3) { sum += t[k]; lo = Math.min(lo, t[k]); hi = Math.max(hi, t[k]); }
    q.mid = sum / (q.tris.length * 3); q.spread = Math.max(0.01, hi - q.mid, q.mid - lo);
    q.w = Math.min(ATLAS, Math.max(2, Math.ceil((2 * (q.o.hw + SLACK)) / grain)));
    q.h = Math.min(ATLAS * 2, Math.max(2, Math.ceil((2 * (q.o.hh + SLACK)) / grain)));
    q.at = raster(q);
  }
  return out;
}

function raster(q: Outline) {
  const { w, h } = q, W = q.o.hw + SLACK, H = q.o.hh + SLACK, at = new Float32Array(w * h).fill(NaN);
  for (const t of q.tris) {
    const ax = ((t[0] + W) / (2 * W)) * w, ay = ((t[1] + H) / (2 * H)) * h, bx = ((t[3] + W) / (2 * W)) * w, by = ((t[4] + H) / (2 * H)) * h, cx = ((t[6] + W) / (2 * W)) * w, cy = ((t[7] + H) / (2 * H)) * h;
    const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(d) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - cx, py = y + 0.5 - cy, s = ((by - cy) * px + (cx - bx) * py) / d, r = ((cy - ay) * px + (ax - cx) * py) / d, u = 1 - s - r;
      if (s < -1e-4 || r < -1e-4 || u < -1e-4) continue;
      const v = s * t[2] + r * t[5] + u * t[8], i = y * w + x;
      if (!(at[i] >= v)) at[i] = v;
    }
  }
  const grown = at.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!Number.isNaN(at[i])) continue;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && !Number.isNaN(at[j])) { grown[i] = at[j]; break; }
  }
  return grown;
}

export function atlas(list: Outline[]) {
  let x = 0, y = 0, row = 0;
  for (const q of [...list].sort((a, b) => b.h - a.h)) {
    if (x + q.w > ATLAS) { x = 0; y += row; row = 0; }
    q.x = x; q.y = y; x += q.w; row = Math.max(row, q.h);
  }
  const W = ATLAS, H = Math.max(1, y + row), px = new Uint8Array(W * H * 4);
  for (const q of list) for (let j = 0; j < q.h; j++) for (let i = 0; i < q.w; i++) {
    const v = q.at[j * q.w + i];
    if (Number.isNaN(v)) continue;
    const e = Math.round(((v - q.mid) / q.spread * 0.5 + 0.5) * 65535), o = ((q.y + j) * W + q.x + i) * 4;
    px[o] = 255; px[o + 1] = e >> 8; px[o + 2] = e & 255; px[o + 3] = 255;
  }
  return { W, H, px };
}

const nearest = (t: THREE.DataTexture) => { t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; };

const graphs: { mask: N; depth: N }[] = [];
function build(lean: boolean) {
  if (graphs[+lean]) return graphs[+lean];
  const found = T.Fn(() => {
    const span = T.materialReference('peekPressSpan', 'vec2'), rows = T.materialReference('peekPressRows', 'texture'), cover = T.materialReference('peekPressCover', 'texture');
    const read = (c: number, i: N): N => rows.load(T.ivec2(T.int(c), i)).toVar();
    const eye = T.cameraPosition, ray = T.positionWorld.sub(eye).toVar(), res = T.vec4(0, -1, 0, 0).toVar(), first = T.float(1e9).toVar();
    T.Loop({ start: T.int(0), end: T.int(span.x), type: 'int', name: 'pd' }, ({ pd }: N) => {
      const a = read(0, pd), b = read(1, pd), n = b.xy, l = lean ? read(3, pd) : null, sn = lean ? l.y : null, cs = lean ? T.sqrt(T.float(1).sub(sn.mul(sn))).toVar() : null;
      const rel = eye.sub(a.xyz).toVar(), from = (lean ? T.dot(rel.xz, n).mul(cs).add(rel.y.mul(sn)) : T.dot(rel.xz, n)).toVar(), go = (lean ? T.dot(ray.xz, n).mul(cs).add(ray.y.mul(sn)) : T.dot(ray.xz, n)).toVar(), inv = T.float(1).div(T.min(go, -1e-4)).toVar();
      const t = from.negate().mul(inv).toVar(), hit = rel.add(ray.mul(t)).toVar();
      const u = hit.z.mul(n.x).sub(hit.x.mul(n.y)).toVar(), up = lean ? hit.y.mul(cs).sub(T.dot(hit.xz, n).mul(sn)).toVar() : hit.y;
      T.If(go.lessThan(0).and(from.add(go).lessThan(FRONT)).and(T.abs(u).lessThan(a.w)).and(T.abs(up).lessThan(b.z)).and(t.lessThan(first)), () => {
        T.If(b.w.lessThan(0), () => { first.assign(t); res.assign(T.vec4(1, -1, 0, 0)); }).ElseIf(from.greaterThan(0), () => {
          const c = read(2, pd), st = T.vec2(u, up).div(T.vec2(a.w, b.z)).mul(0.5).add(0.5);
          const cell = cover.load(T.ivec2(c.xy.add(T.min(T.floor(st.mul(c.zw)), c.zw.sub(1))))).toVar();
          T.If(cell.x.greaterThan(0.5), () => {
            const glass = cell.y.mul(65280).add(cell.z.mul(255)).div(65535).mul(2).sub(1).mul((l ?? read(3, pd)).x).toVar();
            const x = T.max(glass.sub(from.add(go)).add(FRONT), 0), near = glass.sub(b.w).sub(from).mul(inv).toVar();
            first.assign(t.sub(1e-3));
            res.assign(T.vec4(1, T.max(near, 0), T.max(near.sub(inv.mul(SLAB)), 0), x.div(x.add(HALF))));
          });
        });
      });
    });
    return res;
  })().toVar('peekPressed');
  const mask = found.x.greaterThan(0.5).and(arriving(T.materialReference('peekPressSpan', 'vec2').y));
  const depth = T.Fn((_a: N, builder: N) => {
    const z = T.positionView.z, r = builder.renderer, gl = r.coordinateSystem !== THREE.WebGPUCoordinateSystem && !r.reversedDepthBuffer;
    const at = (s: N): N => { const clip = T.cameraProjectionMatrix.mul(T.vec4(0, 0, T.min(z.mul(s), T.cameraNear.negate()), 1)).toVar(), ndc = clip.z.div(clip.w); return gl ? ndc.mul(0.5).add(0.5) : ndc; };
    const plain = found.y.lessThan(0), near = at(plain.select(T.float(1), found.y)).toVar(), far = at(plain.select(T.float(1), found.z)).toVar();
    return T.clamp(T.mix(near, far, found.w), 0, 1);
  })();
  return (graphs[+lean] = { mask, depth });
}

export class Pressed {
  readonly span: THREE.Vector2;
  readonly rows: THREE.DataTexture; readonly cover: THREE.DataTexture;
  private was = new Map<N, { mask: N; depth: N }>();

  constructor(object: THREE.Object3D, windows: PeekWindow[], list: Outline[]) {
    const img = atlas(list), plain = windows.filter((w) => !pressed(w)).map(openingOf), count = list.length + plain.length;
    const data = new Float32Array(count * WIDE * 4);
    list.forEach((q, i) => {
      const { o } = q;
      data.set([...pointOf(o, 0, 0, q.mid), o.hw + SLACK, o.n[0], o.n[1], o.hh + SLACK, q.press, q.x, q.y, q.w, q.h, q.spread, o.lean?.[1] ?? 0, 0, 0], i * WIDE * 4);
    });
    plain.forEach((o, i) => data.set([o.c[0], o.c[1], o.c[2], o.hw + SLACK, o.n[0], o.n[1], o.hh + SLACK, -1, 0, 0, 0, 0, 0, o.lean?.[1] ?? 0], (list.length + i) * WIDE * 4));
    this.rows = nearest(new THREE.DataTexture(data, WIDE, count, THREE.RGBAFormat, THREE.FloatType));
    this.cover = nearest(new THREE.DataTexture(img.px, img.W, img.H, THREE.RGBAFormat, THREE.UnsignedByteType));
    this.span = new THREE.Vector2(count, 1);
    const g = build(windows.some((w) => w.tilt));
    object.traverse((o) => {
      const m = (o as THREE.Mesh).material as N;
      if (!m?.isNodeMaterial) return;
      this.was.set(m, { mask: m.maskNode, depth: m.depthNode });
      m.peekPressSpan = this.span; m.peekPressRows = this.rows; m.peekPressCover = this.cover;
      m.maskNode = g.mask; m.depthNode = g.depth; m.needsUpdate = true;
    });
  }
  fade(share: number) { this.span.y = share; }
  dispose() {
    for (const [m, w] of this.was) { m.maskNode = w.mask; m.depthNode = w.depth; m.needsUpdate = true; }
    this.was.clear(); release(this.rows); release(this.cover);
  }
}

const held = new WeakMap<object, Pressed>();

export function pressShell(s: PeekSite, object: THREE.Object3D, cut: { panes: THREE.Mesh; fade(k: number): number; dispose(): void }) {
  if (s.pane) (cut.panes.material as THREE.MeshStandardMaterial).color.setRGB(s.pane[0], s.pane[1], s.pane[2]);
  if (!s.windows.some(pressed)) return;
  const list = outlines(s.windows, cut.panes);
  if (!list.length) return;
  held.get(object)?.dispose();
  const p = new Pressed(object, s.windows, list), { fade, dispose } = cut;
  held.set(object, p);
  cut.fade = (k) => { const share = fade(k); p.fade(share); return share; };
  cut.dispose = () => { p.dispose(); if (held.get(object) === p) held.delete(object); dispose(); };
}
