


import type { Any } from './api.ts';
import type { Frame, Plan } from './dxleaf-swing.ts';

export const TUNE = { out: 0.6, outTurn: 0.45, inn: 0.7, inTurn: 0.35, cool: 0.15, hinge: 0.7, foot: 0.8, head: 0.85, sun: 0.25, grey: 0.3 };

export interface Around { day: number; sun: { x: number; y: number; z: number; k: number } | null }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

 
export function shadeAt(side: number, na: number, ny: number, u: number, h: number, T = TUNE, pale = 1) {
  const out = side > 0, base = 1 + ((out ? T.out : T.inn) - 1) * pale, turn = out ? T.outTurn : T.inTurn;
  const face = 1 + turn * ((out ? na : -na) * 0.6 + ny * 0.8);
  const near = T.hinge + (1 - T.hinge) * ease(u / 0.6);
  const rise = (T.foot + (1 - T.foot) * ease(h / 0.35)) * (1 + (T.head - 1) * ease((h - 0.75) / 0.25));
  const k = face * near * rise;
  return base * (out ? k : 1 + (k - 1) * 0.7);
}

interface Piece {
  attr: Any; was: Float32Array; scale: number; stride: number; off: number;
  g: Float32Array; leaf: number; pale: number; fold: number;
}

const most = (a: Any) => (!a.normalized ? 1 : a.array instanceof Uint16Array ? 65535 : a.array instanceof Uint8Array ? 255 : 0);

export class Shade {
  private pieces: Piece[] = [];
  private F: { f: Frame; a: number; y0: number; y1: number; leaves: readonly Plan[] };
  private k = -1; private side = 0;
  around: Around = { day: 1, sun: null };
  tune = TUNE;

  constructor(rig: Any, twins: Any[] = rig.twins ?? []) {
    this.F = rig.F;
    if (rig.F.kind !== 'swing') return;
    for (const t of twins) if (t.leaf >= 0 && t.own) { const p = this.read(t); if (p) this.pieces.push(p); }
  }
  get count() { return this.pieces.length; }
  get bytes() { return this.pieces.reduce((n, p) => n + p.was.byteLength + p.g.byteLength, 0); }

  private read(t: Any): Piece | null {
    const mat = t.src.material, g = t.m.geometry, A = g?.attributes;
    if (!mat || mat.transparent || !A?.color || !A.normal || !A.position) return null;
    if (!(mat.look?.layers?.even || mat.vertexColors)) return null;
    const c = A.color, il = !!c.isInterleavedBufferAttribute, arr = il ? c.data.array : c.array;
    const scale = most(c);
    if (!scale || !arr?.length || c.itemSize < 3 || c.count > 20000) return null;
    const stride = il ? c.data.stride : c.itemSize, off = il ? c.offset : 0;
    const F = this.F, f = F.f, L = F.leaves[t.leaf], w = L.s1 - L.s0, h0 = L.side < 0 ? L.s0 : L.s1, y0 = Math.min(F.y0, 0), tall = Math.max(1, F.y1 - y0);
    t.src.updateWorldMatrix(true, false);
    const e = t.src.matrixWorld.elements, n = c.count, was = new Float32Array(n * 3), G = new Float32Array(n * 5);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 3; j++) was[i * 3 + j] = arr[i * stride + off + j] / scale;
      const x = A.position.getX(i), y = A.position.getY(i), z = A.position.getZ(i);
      const wx = e[0] * x + e[4] * y + e[8] * z + e[12] - f.x, wy = e[1] * x + e[5] * y + e[9] * z + e[13] - f.y, wz = e[2] * x + e[6] * y + e[10] * z + e[14] - f.z;
      const a = A.normal.getX(i), b = A.normal.getY(i), d = A.normal.getZ(i);
      const nx = e[0] * a + e[4] * b + e[8] * d, ny = e[1] * a + e[5] * b + e[9] * d, nz = e[2] * a + e[6] * b + e[10] * d, l = Math.hypot(nx, ny, nz) || 1;
      const s = wz * f.nx - wx * f.nz;
      G[i * 5] = (nx * f.nx + nz * f.nz) / l; G[i * 5 + 1] = ((nz * f.nx - nx * f.nz) / l) * -L.side; G[i * 5 + 2] = ny / l;
      G[i * 5 + 3] = clamp(((s - h0) * -L.side) / w, 0, 1); G[i * 5 + 4] = clamp((wy - y0) / tall, 0, 1);
    }
    let sum = 0;
    for (let i = 0; i < n; i++) sum += 0.2126 * was[i * 3] + 0.7152 * was[i * 3 + 1] + 0.0722 * was[i * 3 + 2];
    const col = mat.color, tone = (sum / n) * (col ? 0.2126 * col.r + 0.7152 * col.g + 0.0722 * col.b : 1);
    return { attr: c, was, scale, stride, off, g: G, leaf: t.leaf, fold: t.fold || 1, pale: 0.35 + 0.65 * ease((tone - 0.15) / 0.4) };
  }

  pose(k: number, side: number, turn: readonly number[]) {
    if (!this.pieces.length || (Math.abs(k - this.k) < 0.02 && side === this.side && k !== 0 && k !== 1) || (k === this.k && side === this.side)) return;
    this.k = k; this.side = side;
    const T = this.tune, mix = ease(k / 0.8), f = this.F.f, out = side > 0, cool = T.cool * (out ? 1 : 0.7) * this.around.day * mix;
    const tint = [1 - cool, 1 - cool * 0.35, 1], grey = T.grey * mix;
    const S = out ? this.around.sun : null, sa = S ? S.x * f.nx + S.z * f.nz : 0, ss = S ? S.z * f.nx - S.x * f.nz : 0;
    const reach = S ? S.k * ease((sa + 0.05) / 0.3) : 0;
    for (const p of this.pieces) {
      const c = p.attr, buf = c.isInterleavedBufferAttribute ? c.data : c, arr = buf.array;
      if (!arr?.length) continue;
      const th = (turn[p.leaf] ?? 1.5) * k * p.fold, cs = Math.cos(th), sn = Math.sin(th) * side, G = p.g, n = p.was.length / 3, su = ss * -this.F.leaves[p.leaf].side;
      for (let i = 0; i < n; i++) {
        const o = i * 5;
        const na = G[o] * cs + G[o + 1] * sn, nu = G[o + 1] * cs - G[o] * sn;
        let v = 1;
        if (mix > 0) {
          let q = shadeAt(side, na, G[o + 2], G[o + 3], G[o + 4], T, p.pale);
          if (S && reach > 0) { const lit = reach * Math.max(0, na * sa + nu * su + G[o + 2] * S.y); q *= (1 + lit * (1 - (1 - T.sun) * p.pale)) / (1 + lit); }
          v = Math.min(1, 1 + (q - 1) * mix);
        }
        const r = p.was[i * 3], g = p.was[i * 3 + 1], b = p.was[i * 3 + 2], y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        for (let j = 0; j < 3; j++) {
          const w = p.was[i * 3 + j], q = Math.min(p.scale > 1 ? 1 : 4, (w + (y - w) * grey * p.pale) * v * tint[j]) * p.scale;
          arr[i * p.stride + p.off + j] = p.scale > 1 ? Math.round(q) : q;
        }
      }
      buf.needsUpdate = true;
    }
  }
}

const lum = (c: ArrayLike<number>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export function aroundOf(light: Any, env: Any, d: { in: { x: number; y: number; z: number }; exit?: Any }): Around {
  const dir = env?.sunDirection, day = clamp(((dir?.y ?? 0.5) + 0.05) / 0.25, 0, 1);
  const rig = light?.rig, lamp = env?.sun?.light, levels: Any[] = light?.spec?.levels ?? [];
  const f = light?.floors?.[Math.max(0, levels.findIndex((l) => l.level === d.exit?.inside?.level))];
  const k = (rig?.sun?.value ?? 0) * (lamp?.intensity ?? 0);
  if (!dir || !f?.at || !(k > 0) || !light.sun) return { day, sun: null };
  const q = f.at(d.in.x, d.in.z), sky = rig.day.value;
  const baked = Math.max(0.3, lum(q.lamps) + lum(q.day) * sky.y + (light.fillE ?? 0));

  return { day, sun: { x: dir.x, y: dir.y, z: dir.z, k: Math.min(6, (3 * k) / Math.PI / baked) } };
}
