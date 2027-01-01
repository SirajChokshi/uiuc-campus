import * as THREE from 'three/webgpu';
import type { Steps } from '../hero-pace.ts';
import { piece, rest } from './walkin-leaf-cut.ts';
import { emptyBox, gather, grow, join, localOf, partsOf, sourcesNear, worldOf, type Box, type Frame, type Part, type Source } from './walkin-leaf-near.ts';
import { beside, hang, type Vol } from './walkin-dh-union-mesh.ts';

export interface Soup { v: Float32Array; i: Uint32Array; boxes?: { c: { x: number; y: number; z: number }; s: { x: number; y: number; z: number }; yaw: number }[];   fixed?: boolean }

export interface Thing { box: Box; tris: number[]; verts: number[] }
interface Block { box: Box; thing: Thing | null }

const LOW = 0.2, HIGH = 1.8;
const SMALL = 1, SPREAD = 0.65;

const meets = (b: ArrayLike<number>, s0: number, a0: number, s1: number, a1: number) => b[3] >= s0 && b[0] <= s1 && b[5] >= a0 && b[2] <= a1;

export class Room {
  readonly f: Frame;
  readonly soup: Soup;
  private blocks: Block[] = [];
  private floors: number[][] = [];
  private kept: Vol[] = [];

  constructor(soup: Soup, f: Frame, s0: number, s1: number, deep = 5) {
    this.soup = soup; this.f = f;
    const { v, i } = soup, up = new Map<string, string>(), seen: { k: number; key: string; box: Box }[] = [];
    const root = (k: string): string => { let r = k; while (up.get(r) !== r) r = up.get(r)!; up.set(k, r); return r; };
    for (let k = 0; k + 2 < (i?.length ?? 0); k += 3) {
      const a = i[k] * 3;
      if (Math.abs(v[a] - f.x) > 150 || Math.abs(v[a + 2] - f.z) > 150) continue;
      const T = [0, 1, 2].map((c) => { const o = i[k + c] * 3; return localOf(f, v[o], v[o + 1], v[o + 2]); });
      const b = emptyBox();
      for (const t of T) grow(b, t[0], t[1], t[2]);
      if (!meets(b, s0, -deep, s1, 0.2)) continue;
      if (b[4] < LOW) { if (b[1] > -0.15 && b[4] < 0.15) this.floors.push(T.flatMap((t) => [t[0], t[2]])); continue; }
      if (b[1] > HIGH) continue;
      const keys = [0, 1, 2].map((c) => { const o = i[k + c] * 3; return `${Math.round(v[o] * 200)},${Math.round(v[o + 1] * 200)},${Math.round(v[o + 2] * 200)}`; });
      for (const q of keys) if (!up.has(q)) up.set(q, q);
      for (const q of keys.slice(1)) up.set(root(q), root(keys[0]));
      seen.push({ k, key: keys[0], box: b });
    }
    const by = new Map<string, Thing>();
    for (const { k, key, box } of seen) {
      const r = root(key);
      let t = by.get(r);
      if (!t) { by.set(r, (t = { box: emptyBox(), tris: [], verts: [] })); }
      join(t.box, box); t.tris.push(k); t.verts.push(i[k], i[k + 1], i[k + 2]);
      this.blocks.push({ box, thing: t });
    }
    for (const t of by.values()) t.verts = [...new Set(t.verts)];
    for (const b of soup.boxes ?? []) {
      const [s, y, a] = localOf(f, b.c.x, b.c.y, b.c.z), c = Math.cos(b.yaw), n = Math.sin(b.yaw);
      const ext = (ux: number, uz: number) => (Math.abs(c * ux - n * uz) * b.s.x + Math.abs(n * ux + c * uz) * b.s.z) / 2;
      const es = ext(-f.nz, f.nx), ea = ext(f.nx, f.nz), box = Float64Array.of(s - es, y - b.s.y / 2, a - ea, s + es, y + b.s.y / 2, a + ea);
      if (box[4] >= LOW && box[1] <= HIGH && meets(box, s0, -deep, s1, 0.2)) this.blocks.push({ box, thing: null });
    }
  }

  run(s0: number, s1: number, from: number, most = 4, but?: ReadonlySet<object>) {
    let end = most;
    for (const { box: b, thing } of this.blocks) {
      if (b[3] < s0 || b[0] > s1 || -b[2] < from || (thing && but?.has(thing))) continue;
      end = Math.min(end, Math.max(from, -b[5]));
    }
    return end;
  }

  keep(v: Vol) { this.kept.push(v); }

  inWay(s0: number, s1: number, from: number, deep: number): Set<Thing> | null {
    const out = new Set<Thing>();
    if (this.soup.fixed) return null;
    for (const { box: b, thing } of this.blocks) {
      if (b[3] < s0 || b[0] > s1 || -b[2] < from || -b[5] > deep) continue;
      if (!thing || !this.loose(thing)) return null;
      out.add(thing);
    }
    return out.size ? out : null;
  }

  private loose(t: Thing) {
    const b = t.box;
    return b[1] < 0.1 && b[4] < HIGH && b[3] - b[0] <= SMALL && b[5] - b[2] <= SMALL && b[3] - b[0] > 0.1 && b[5] - b[2] > 0.1;
  }

  private floored(s: number, a: number) {
    return this.floors.some(([x0, z0, x1, z1, x2, z2]) => {
      const d = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2);
      if (Math.abs(d) < 1e-9) return false;
      const u = ((z1 - z2) * (s - x2) + (x2 - x1) * (a - z2)) / d, w = ((z2 - z0) * (s - x2) + (x0 - x2) * (a - z2)) / d;
      return u >= -1e-6 && w >= -1e-6 && u + w <= 1 + 1e-6;
    });
  }
  private free(s0: number, a0: number, s1: number, a1: number, but: Thing) { return !this.blocks.some((q) => q.thing !== but && meets(q.box, s0, a0, s1, a1)); }

  spot(t: Thing, mid: number, half: number, wall: number, end: number): [number, number] | null {
    const b = t.box, hs = (b[3] - b[0]) / 2, ha = (b[5] - b[2]) / 2, cs = (b[0] + b[3]) / 2, ca = (b[2] + b[5]) / 2, m = 0.08;
    const side = cs < mid ? -1 : 1, tries: [number, number][] = [];
    for (const k of [-side, side]) for (const e of [0.5, 0.4, 0.3, 0.7, 1]) tries.push([mid + k * (half + e + hs), wall - 0.3 - ha]);
    for (let d = 0.9; d <= 3; d += 0.1) tries.push([cs, end - d - ha]);
    for (const [s, a] of tries) {
      if (this.kept.some((v) => meets(v, s - hs - m, a - ha - m, s + hs + m, a + ha + m))) continue;
      if (!this.free(s - hs - m, a - ha - m, s + hs + m, a + ha + m, t)) continue;
      if (!this.free(Math.min(s, mid), a - 0.05, Math.max(s, mid), a + 0.05, t) || !this.free(mid - 0.05, Math.min(a, end), mid + 0.05, Math.max(a, end), t)) continue;
      if (![[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([u, w]) => this.floored(s + u * hs, a + w * ha))) continue;
      return [s - cs, a - ca];
    }
    return null;
  }

  shift(t: Thing, [ds, da]: [number, number]) {
    const o = worldOf({ ...this.f, x: 0, z: 0 }, ds, 0, da), v = this.soup.v;
    const go = (k: number) => {
      for (const i of t.verts) { v[i * 3] += o.x * k; v[i * 3 + 2] += o.z * k; }
      for (const b of [t.box, ...this.blocks.filter((q) => q.thing === t).map((q) => q.box)]) { b[0] += ds * k; b[3] += ds * k; b[2] += da * k; b[5] += da * k; }
    };
    go(1);
    return () => go(-1);
  }

  own(t: Thing) {
    const mine = new Set(t.verts), tris = new Set(t.tris), i = this.soup.i;
    for (let k = 0; k + 2 < i.length; k += 3) if (!tris.has(k) && (mine.has(i[k]) || mine.has(i[k + 1]) || mine.has(i[k + 2]))) return false;
    return true;
  }
}

export function* drawnOf(root: THREE.Object3D, skip: ReadonlySet<THREE.Object3D>, f: Frame, b: Box): Steps<Part[]> {
  const cs = (b[0] + b[3]) / 2, ca = (b[2] + b[5]) / 2, top = b[4] + 0.8;
  const e = SPREAD + 0.3, R = { c: cs, s: (b[3] - b[0]) / 2 + e, y0: 0.05, y1: top + 0.3, a0: b[2] - e, a1: b[5] + e };
  const srcs = yield* gather(sourcesNear(root, f, R, '', skip), f, R);
  const within = (q: Box, e: number) => q[0] >= b[0] - e && q[3] <= b[3] + e && q[2] >= b[2] - e && q[5] <= b[5] + e && q[4] <= top;
  const out: Part[] = [];
  for (const S of srcs) {
    const parts = partsOf(S);
    if (!parts.some((P) => P.box[1] < 0.1 && P.h > 0.1 && within(P.box, 0.1))) continue;
    for (const P of parts) if (within(P.box, SPREAD) && Math.abs(P.cs - cs) < (b[3] - b[0]) / 2 + 0.25 && Math.abs(P.ca - ca) < (b[5] - b[2]) / 2 + 0.25 && P.box[4] > 0.05) out.push(P);
  }
  return out;
}

export function setAside(parts: Part[], f: Frame, [ds, da]: [number, number], take: (S: Source, tris: number[]) => boolean, later: (() => void)[], undo: (() => void)[]) {
  const by = new Map<Source, number[]>();
  for (const P of parts) { let l = by.get(P.src); if (!l) by.set(P.src, (l = [])); for (const i of P.t) l.push(P.src.tri[i]); }
  const o = worldOf({ ...f, x: 0, z: 0 }, ds, 0, da);
  for (const [S, tris] of by) {
    const taken = take(S, tris);
    later.push(() => {
      if (!taken) {
        const was = S.mesh.geometry, now = rest(S.g, new Set(tris));
        S.mesh.geometry = now;
        undo.push(() => { if (S.mesh.geometry === now) S.mesh.geometry = was; });
      }
      const m = beside(S.mesh, piece(S.g, tris), `${S.mesh.name}:aside`, { walkinRest: true });
      const up = S.mesh.parent!.matrixWorld, inv = up.clone().invert();
      const d = new THREE.Vector3(o.x, 0, o.z).applyMatrix4(inv).sub(new THREE.Vector3().applyMatrix4(inv));
      m.matrix.premultiply(new THREE.Matrix4().makeTranslation(d.x, d.y, d.z));
      m.matrixWorld.multiplyMatrices(up, m.matrix);
      hang(S.mesh, m, undo);
    });
  }
}
