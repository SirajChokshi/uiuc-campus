
import type * as THREE from 'three/webgpu';
import type { Pixels } from './peek-large.ts';
import { reach, type Opening } from './peek-opening.ts';

export const PICTURE = /poster|flyer|mural|banner|sign|painting|picture|photo|portrait|bulletin|notice|wayf|gfx|graphic|letters|plaque|whiteboard|chalkboard|(^|_)(art|arts|print|prints|menu|menus|screen|screens|scr|lcd|tv|exhibit|exhibits|board|boards|wboard|chalk|decal|slide|exit|way|quote|flag|gallery)(_|\d|$)/i;

export interface Shown { g: THREE.BufferGeometry; M: THREE.Matrix4; ix?: Uint32Array }
export interface Crop { layer: number; tile: number[] }
export interface Patch { key: string; u0: number; v0: number; u1: number; v1: number;   span: number; near: number; worth: number; faces: { p: number; t: number }[]; x: number; y: number; w: number; h: number; layer: number }

const PAD = 3;
const DENSE = 220, CLOSE = 3;

export function patches(pieces: { p: Shown; key: string }[], O: Opening[]): Patch[] {
  const out: Patch[] = [];
  pieces.forEach(({ p: { g, M, ix }, key }, pi) => {
    const P = g.attributes.position, U = g.attributes.uv;
    if (!U || !ix?.length) return;
    const e = M.elements, n = ix.length / 3, up = Int32Array.from({ length: n }, (_, i) => i), at = new Map<number, number>();
    const find = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
      const i = ix[t * 3 + k], q = Math.round(U.getX(i) * 4096) * 65536 + Math.round(U.getY(i) * 4096), j = at.get(q);
      if (j === undefined) at.set(q, t); else up[find(t)] = find(j);
    }
    const by = new Map<number, Patch & { area: number; uv: number; flat: number }>();
    const w = new Float64Array(9);
    for (let t = 0; t < n; t++) {
      const r = find(t);
      let s = by.get(r);
      if (!s) by.set(r, (s = { key, u0: Infinity, v0: Infinity, u1: -Infinity, v1: -Infinity, span: 0, near: Infinity, worth: 0, faces: [], x: 0, y: 0, w: 0, h: 0, layer: -1, area: 0, uv: 0, flat: 0 }));
      const uv: number[] = [];
      for (let k = 0; k < 3; k++) {
        const i = ix[t * 3 + k], x = P.getX(i), y = P.getY(i), z = P.getZ(i), u = U.getX(i), v = U.getY(i);
        w[k * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; w[k * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; w[k * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        s.u0 = Math.min(s.u0, u); s.u1 = Math.max(s.u1, u); s.v0 = Math.min(s.v0, v); s.v1 = Math.max(s.v1, v); uv.push(u, v);
      }
      const ax = w[3] - w[0], ay = w[4] - w[1], az = w[5] - w[2], bx = w[6] - w[0], by2 = w[7] - w[1], bz = w[8] - w[2];
      const up2 = az * bx - ax * bz, a2 = Math.hypot(ay * bz - az * by2, up2, ax * by2 - ay * bx);
      s.area += a2 / 2; if (Math.abs(up2) > 0.8 * a2) s.flat += a2 / 2;
      s.uv += Math.abs((uv[2] - uv[0]) * (uv[5] - uv[1]) - (uv[3] - uv[1]) * (uv[4] - uv[0])) / 2;
      for (const o of O) s.near = Math.min(s.near, reach(o, (w[0] + w[3] + w[6]) / 3, (w[1] + w[4] + w[7]) / 3, (w[2] + w[5] + w[8]) / 3));
      s.faces.push({ p: pi, t });
    }
    for (const s of by.values()) {
      const du = s.u1 - s.u0, dv = s.v1 - s.v0;
      if (s.flat > s.area / 2 || s.u0 < -0.001 || s.v0 < -0.001 || s.u1 > 1.001 || s.v1 > 1.001 || du < 0.004 || dv < 0.004 || du * dv > 0.5 || s.area < 0.04 || s.faces.length > 400) continue;
      s.u0 = Math.max(0, s.u0); s.v0 = Math.max(0, s.v0); s.u1 = Math.min(1, s.u1); s.v1 = Math.min(1, s.v1);
      s.span = Math.sqrt(s.area / Math.max(s.uv, du * dv * 0.25));
      s.worth = s.area / (Math.max(CLOSE, s.near) ** 2);
      out.push(s);
    }
  });
  out.sort((a, b) => (b.u1 - b.u0) * (b.v1 - b.v0) - (a.u1 - a.u0) * (a.v1 - a.v0));
  const kept: Patch[] = [];
  for (const s of out) {
    const o = kept.find((k) => k.key === s.key && s.u0 >= k.u0 - 0.002 && s.u1 <= k.u1 + 0.002 && s.v0 >= k.v0 - 0.002 && s.v1 <= k.v1 + 0.002);
    if (o) { o.worth += s.worth; o.near = Math.min(o.near, s.near); o.span = Math.max(o.span, s.span); o.u0 = Math.min(o.u0, s.u0); o.v0 = Math.min(o.v0, s.v0); o.u1 = Math.max(o.u1, s.u1); o.v1 = Math.max(o.v1, s.v1); for (const f of s.faces) o.faces.push(f); }
    else kept.push(s);
  }
  return kept.sort((a, b) => b.worth - a.worth);
}

const want = (s: Patch, source: number) => Math.min(source, (s.span * DENSE * CLOSE) / Math.max(CLOSE, s.near));

export function packPatches(list: Patch[], side: number, most: number, source: (key: string) => [number, number] | undefined) {
  const room = side - 2 * PAD, chosen: Patch[] = [];
  let used = 0;
  for (const s of list) {
    const src = source(s.key);
    if (!src) continue;
    const full = Math.max(src[0], src[1]), du = (s.u1 - s.u0) * src[0], dv = (s.v1 - s.v0) * src[1];
    const k = Math.min(want(s, full) / full, room / Math.max(du, dv));
    if (k * full < side * 1.6) continue;
    s.w = Math.max(4, Math.round(du * k)); s.h = Math.max(4, Math.round(dv * k));
    const a = (s.w + 2 * PAD) * (s.h + 2 * PAD);
    if (used + a > most * side * side * 0.8) continue;
    used += a; chosen.push(s);
  }
  chosen.sort((a, b) => b.h - a.h);
  const done: Patch[] = [];
  let layer = 0, x = 0, y = 0, row = 0;
  for (const s of chosen) {
    const w = s.w + 2 * PAD, h = s.h + 2 * PAD;
    if (x + w > side) { x = 0; y += row; row = 0; }
    if (y + h > side) { layer++; x = y = row = 0; }
    if (layer >= most) break;
    s.x = x + PAD; s.y = y + PAD; s.layer = layer; x += w; row = Math.max(row, h); done.push(s);
  }
  return { done, layers: done.length ? layer + 1 : 0 };
}

export const edgeFor = (list: Patch[]) => Math.min(2048, Math.ceil(Math.max(...list.map((s) => Math.max(s.w / (s.u1 - s.u0), s.h / (s.v1 - s.v0))))));

export const cropOf = (s: Patch, side: number, first: number): Crop => {
  const su = s.w / (s.u1 - s.u0) / side, sv = s.h / (s.v1 - s.v0) / side;
  return { layer: first + s.layer, tile: [s.x / side - s.u0 * su, s.y / side - s.v0 * sv, su, sv] };
};

export function cut(data: Uint8Array, at: number, side: number, s: Patch, img: Pixels, alpha: boolean) {
  const fx = ((s.u1 - s.u0) * img.w) / s.w, fy = ((s.v1 - s.v0) * img.h) / s.h, n = Math.min(4, Math.max(1, Math.ceil(Math.max(fx, fy))));
  const acc = [0, 0, 0, 0];
  for (let y = -PAD; y < s.h + PAD; y++) for (let x = -PAD; x < s.w + PAD; x++) {
    const cx = Math.min(s.w - 1, Math.max(0, x)), cy = Math.min(s.h - 1, Math.max(0, y));
    acc.fill(0);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const sx = Math.min(img.w - 1, Math.max(0, Math.floor(s.u0 * img.w + (cx + (i + 0.5) / n) * fx))), sy = Math.min(img.h - 1, Math.max(0, Math.floor(s.v0 * img.h + (cy + (j + 0.5) / n) * fy)));
      const q = (sy * img.w + sx) * 4;
      for (let c = 0; c < 4; c++) acc[c] += img.px[q + c];
    }
    const o = at + ((s.y + y) * side + s.x + x) * 4;
    for (let c = 0; c < 4; c++) data[o + c] = Math.round(acc[c] / (n * n));
    if (!alpha) data[o + 3] = 255;
  }
}
