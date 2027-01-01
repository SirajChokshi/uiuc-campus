
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { MaterialLookup, MaterialsService } from '../../materials/api.ts';
import type { Trim } from '../arch.ts';
import type { Item } from '../furnish.ts';
import { rgb, type Mat, type Mesher } from '../mesher.ts';
import type { Face } from '../ornament.ts';

type N = any;
const T: N = TSL;
type V = [number, number, number];

export const CLADDING: Mat = 'lib:wood_cladding:tint';
export type Boards = 'slat' | 'board';

export const BOARDS: Record<Boards, { pitch: number; gap: number; dark: number; vary: number }> = {
  slat: { pitch: 0.1, gap: 0.2, dark: 0.28, vary: 0.12 },
  board: { pitch: 0.14, gap: 0.04, dark: 0.4, vary: 0.16 },
};
export const SHIFT = 1024;
export const OAK = 0xa88868;
const KICK = 0x4a4642;

export function jointCover(x: number, w: number, gap: number) {
  const sum = (t: number) => Math.floor(t) * gap + Math.min(t - Math.floor(t), gap);
  return (sum(x + w / 2) - sum(x - w / 2)) / w;
}

function sheet(M: Mesher, kind: Boards, col: number, p: V, e1: V, e2: V, u0: number, v0: number, lying = false, k0 = 1, k1 = k0) {
  const du = Math.hypot(...e1), dv = Math.hypot(...e2);
  if (du < 0.005 || dv < 0.005) return;
  const c: V = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...c);
  const b = M.buf(CLADDING), C = rgb(col), s = kind === 'board' ? SHIFT : 0, i = b.n;
  for (const [a, d] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    const u = u0 + a * du, v = v0 + d * dv;
    M.vert(b, p[0] + e1[0] * a + e2[0] * d, p[1] + e1[1] * a + e2[1] * d, p[2] + e1[2] * a + e2[2] * d, c[0] / l, c[1] / l, c[2] / l,
      (lying ? v : u) + s, lying ? -u : v, C, d ? k1 : k0);
  }
  b.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}

export function cladFace(F: Face, kind: Boards, col: number, a: number, b: number, y0: number, y1: number, off = 0, k0 = 1, k1 = k0, lying = false) {
  const s = F.sg, x = s > 0 ? a : b;
  sheet(F.M, kind, col, F.at(x, y0, off), [s * (b - a), 0, 0], [0, y1 - y0, 0], s * x, y0, lying, k0, k1);
}

export function shopCladding(F: Face, k: string, col: number, a: number, b: number, y0: number, y1: number, off: number) {
  if (!allowed || (k !== 'slat' && k !== 'plank')) return false;
  cladFace(F, k === 'slat' ? 'slat' : 'board', col, a, b, y0, y1, off + 0.004, 0.9, 1.05, k === 'plank');
  return true;
}

let allowed = true;
export const boardsAllowed = (o: { homes: readonly unknown[]; layout: { buildingId: string }; ctx: { data?: { homes?: readonly { buildingId?: string }[] } } }, on = true) =>
  (allowed = on && !o.homes.length && !o.ctx.data?.homes?.some((h) => h.buildingId === o.layout.buildingId));

export function plainly<T>(fn: () => T): T {
  const was = allowed;
  allowed = false;
  try { return fn(); } finally { allowed = was; }
}

export const slatted = (id: string, about: string) => /slat|batten|fluted/.test(`${id} ${about}`.toLowerCase());

export function cladSlatWalls(M: Mesher, trim: Trim | undefined, entries: (id: string) => { name?: string; tags?: string[] } | undefined) {
  if (!trim) return 0;
  let runs = 0;
  for (const [key, list] of trim.placed) {
    const id = key.split('|')[0];
    if (!/wall_panel/.test(id)) continue;
    const e = entries(id);
    if (!slatted(id, `${e?.name ?? ''} ${(e?.tags ?? []).join(' ')}`)) continue;
    trim.placed.delete(key);
    let run: { it: Item; w: number } | null = null;
    const flush = () => { if (run) { slatRun(M, run.it, run.w); runs++; } run = null; };
    for (const it of list) {
      const r = run as { it: Item; w: number } | null;
      if (r && r.it.room === it.room && Math.abs(r.it.yaw - it.yaw) < 1e-4 && Math.abs(r.it.h - it.h) < 1e-3 && Math.abs(r.it.y - it.y) < 1e-3) {
        const c = Math.cos(it.yaw), s = Math.sin(it.yaw), dx = it.x - r.it.x, dz = it.z - r.it.z;
        const along = dx * c - dz * s, across = dx * s + dz * c;
        if (Math.abs(across) < 0.01 && Math.abs(Math.abs(along) - (r.w + it.w) / 2) < 0.02) {
          const mid = (Math.sign(along) * it.w) / 2;
          r.it = { ...r.it, x: r.it.x + mid * c, z: r.it.z - mid * s }; r.w += it.w;
          continue;
        }
      }
      flush(); run = { it, w: it.w };
    }
    flush();
  }
  M.place();
  return runs;
}

function slatRun(M: Mesher, it: Item, w: number) {

  const yaw = it.yaw + Math.PI, c = Math.cos(yaw), s = Math.sin(yaw), back = -it.d / 2, d = Math.min(it.d, 0.003), front = back + d, kick = 0.1, x0 = -w / 2;
  M.place(it.x, it.y, it.z, yaw);
  const u0 = it.x * c - it.z * s + x0, lo = kick + 0.5, top = Math.max(lo, it.h - 0.5);
  sheet(M, 'slat', OAK, [x0, kick, front], [w, 0, 0], [0, 0.5, 0], u0, kick, false, 0.78, 1);
  sheet(M, 'slat', OAK, [x0, lo, front], [w, 0, 0], [0, top - lo, 0], u0, lo);
  sheet(M, 'slat', OAK, [x0, top, front], [w, 0, 0], [0, it.h - top, 0], u0, top, false, 1, 0.82);
  M.quad('paint', KICK, [x0, 0, front], [w, 0, 0], [0, kick, 0]);
}

const hash = (i: N, o: number): N => {
  const q = T.fract(T.vec2(i, o * 91.7).mul(T.vec2(0.1031, 0.103)).add(o));
  const r = q.add(T.dot(q, q.yx.add(33.33))).toVar();
  return T.fract(r.x.add(r.y).mul(r.x));
};

export function claddingMaterial(lib: MaterialLookup | undefined, lit: (m: THREE.MeshStandardNodeMaterial, albedo: N, occ: N) => THREE.MeshStandardNodeMaterial) {
  const m = new THREE.MeshStandardNodeMaterial({ name: 'wood_cladding', roughness: 0.7 });
  const uv: N = T.uv().toVar(), tight = T.step(SHIFT / 2, uv.x).toVar();
  const of = (k: 'pitch' | 'gap' | 'dark' | 'vary'): N => T.mix(T.float(BOARDS.slat[k]), T.float(BOARDS.board[k]), tight);
  const pitch = of('pitch').toVar(), gap = of('gap').toVar();
  const at = T.vec2(uv.x.sub(tight.mul(SHIFT)), uv.y).toVar();
  const dx = at.dFdx().toVar(), dy = at.dFdy().toVar();
  const x = at.x.div(pitch).toVar(), w = T.max(T.abs(dx.x).add(T.abs(dy.x)).div(pitch).mul(1.5), 0.002).toVar();
  const t = x.add(gap.mul(0.5)).toVar();
  const sum = (q: N): N => T.floor(q).mul(gap).add(T.min(T.fract(q), gap));
  const cover = T.saturate(sum(t.add(w.mul(0.5))).sub(sum(t.sub(w.mul(0.5)))).div(w)).toVar();
  const near = T.smoothstep(0.12, 0.5, w).oneMinus().toVar();
  const id = T.floor(x).toVar(), f = T.fract(x).sub(0.5).toVar();
  const h1 = hash(id, 0.17).toVar(), h2 = hash(id, 0.61).toVar();

  const svc = lib as Partial<MaterialsService> | undefined;
  const set = svc?.surface && svc.surfaces?.('wood')?.length ? svc.surface('wood', { raw: false }) : undefined;
  let grain: N = T.float(1), bump: N = T.vec2(0, 0);
  if (set) {
    const turn = (v: N): N => (set.info.asset ? v : T.vec2(v.y, v.x.negate()));
    const g = T.vec2(1.5, 0.7);
    const s: N = set.sample(turn(at.mul(g).add(T.vec2(h1.mul(7.3), h2.mul(5.1)))), { grad: [turn(dx.mul(g)), turn(dy.mul(g))] });
    const c = set.info.color, mean = Math.max(0.01, 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b);
    grain = T.clamp(T.luminance(s.albedo).div(mean).sub(1).mul(1.1).add(1), 0.7, 1.3);
    bump = (set.info.asset ? s.normal.xy : T.vec2(s.normal.y.negate(), s.normal.x)).mul(0.6);
  }
  const tone = h1.sub(0.5).mul(of('vary')).mul(2).mul(near).add(1);
  const warm = h2.sub(0.5).mul(0.08).mul(near);
  const edge = T.float(0.5).sub(gap.mul(0.5)).sub(T.abs(f)).mul(pitch).toVar();
  const bevel = T.smoothstep(0, 0.008, edge).oneMinus().mul(near).toVar();
  const face = T.vec3(warm.add(1), 1, warm.mul(-1).add(1)).mul(grain.mul(tone)).mul(bevel.mul(-0.18).add(1));
  const albedo = T.mix(face, T.vec3(of('dark')), cover);
  const lean = T.sign(f).mul(bevel).mul(0.7).mul(cover.oneMinus());
  const n = T.normalize(T.vec3(bump.mul(cover.oneMinus()).add(T.vec2(lean, 0)), 1));
  m.normalNode = T.normalMap(n.mul(0.5).add(0.5));
  m.roughnessNode = T.mix(T.float(0.7), T.float(0.95), cover);
  return lit(m, albedo, T.mix(T.float(1), T.float(0.5), cover));
}
