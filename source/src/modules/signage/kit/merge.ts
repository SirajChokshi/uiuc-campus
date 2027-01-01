
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Spot } from '../fixtures.ts';
import { cellFilter } from './filter.ts';
import { areaOf, litStrength } from './glow.ts';
import { GUTTER, Pages, type Cell, type Claim, type Held } from './pages.ts';
import { Retained, STRIDE, watch } from './retained.ts';
import { glowFlag, rowGlow } from './day-glow.ts';
import type { Room } from '../slim/refused.ts';
import { sliceX, sliceY, slid, type Margins } from './spec.ts';

type N = any;
const T = TSL as N;

export interface MergeOpts {
  size: number; layers: number;
  caps: [number, number, number];
  anisotropy?: number;
  renderer?: THREE.WebGPURenderer;
  view?: { scene: THREE.Scene; camera: THREE.Camera };
}

const ROWS = 4096, COLS = 8;
const IDENT = new THREE.Matrix3();

interface Piece { v: Float32Array; ix: Uint32Array; mode: Mode; tinted: boolean }
export type Mode = 'solid' | 'double' | 'cut';
export interface Merged { tier: number; pieces: Piece[]; free: () => void;   held?: readonly Held[];   small?: boolean }
export interface Source { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial; tinted: boolean;   glow: number;   own: boolean }

const mapsOf = (m: THREE.MeshStandardMaterial) => [m.map, m.roughnessMap ?? m.metalnessMap, m.normalMap, m.emissiveMap, m.aoMap];
const usable = (t: THREE.Texture) => {
  const i = t.image as { width?: number; data?: unknown } | null;
  if (t.matrixAutoUpdate) t.updateMatrix();
  return !!i?.width && !i.data && !(t as THREE.CompressedTexture).isCompressedTexture && t.channel === 0 && !t.flipY && t.matrix.equals(IDENT) && t.wrapS !== THREE.MirroredRepeatWrapping && t.wrapT !== THREE.MirroredRepeatWrapping;
};
const same = (a: THREE.Texture | null, b: THREE.Texture | null) => !!a && !!b && a.source === b.source;

export function mergeable(m: THREE.MeshStandardMaterial) {
  const p = m as THREE.MeshPhysicalMaterial;
  if (!m.isMeshStandardMaterial || m.transparent || m.alphaMap || m.side === THREE.BackSide || (p.transmission ?? 0) > 0 || m.displacementMap) return false;
  if (m.metalnessMap && m.roughnessMap && !same(m.metalnessMap, m.roughnessMap)) return false;
  if (m.aoMap && (m.roughnessMap || m.metalnessMap) && !same(m.aoMap, m.roughnessMap ?? m.metalnessMap)) return false;
  return mapsOf(m).every((t) => !t || usable(t));
}

function material(pages: Pages, table: THREE.DataTexture, night: N, mode: Mode) {
  const m = new THREE.MeshStandardNodeMaterial({ side: mode === 'solid' ? THREE.FrontSide : THREE.DoubleSide });
  m.name = `signage.merged.${mode}`;
  const tint: N = T.attribute('tint', 'vec4'), tab: N = T.texture(pages.tex), rows: N = T.texture(table);
  const at = T.varying(T.floor(tint.w.add(0.5))).setInterpolation('flat');
  const read = (c: number): N => rows.load(T.ivec2(c, T.int(at.add(0.5)))).toVar();
  const surf = read(4), lit = read(5), deep = read(6), flags = read(7);
  const uv: N = T.uv(), dx = T.dFdx(uv).toVar(), dy = T.dFdy(uv).toVar();
  const f = T.mix(T.clamp(uv, 0, 1), T.fract(uv), flags.xy).toVar();
  const filtered = cellFilter(pages.size, pages.tex.anisotropy, f, dx, dy);
  const sample = (c: number, layer: N): N => {
    const r = read(c), q = filtered(r.xy, r.zw);
    if (pages.blocks) return pages.blocks.sample(tab, q, layer);
    return tab.sample(q.at).depth(T.int(layer.add(0.5))).grad(q.gx, q.gy).toVar();
  };
  const cut = mode === 'cut';
  const decode = (c: N): N => T.sRGBTransferEOTF(c);
  const col = sample(0, deep.x);
  const albedo = decode(col.rgb).mul(tint.rgb);
  if (cut) { m.colorNode = T.vec4(albedo, col.a.mul(flags.z)); m.alphaTest = 0.5; }
  else m.colorNode = albedo;
  const orm = sample(1, deep.y).rgb;
  m.aoNode = T.mix(1, orm.r, surf.w); m.roughnessNode = orm.g.mul(surf.x); m.metalnessNode = orm.b.mul(surf.y);
  const nxy = sample(2, deep.z).rg.mul(2).sub(1).mul(T.vec2(surf.z, flags.w));
  m.normalNode = T.normalMap(T.vec3(nxy, T.sqrt(T.max(T.float(1).sub(T.dot(nxy, nxy)), 0.01))).mul(0.5).add(0.5));
  const em = decode(sample(3, deep.w).rgb);
  m.emissiveNode = rowGlow(em, tint, lit, night);
  return m;
}

const modes = new WeakMap<Merged, Mode[]>();
const modesOf = (m: Merged) => { let e = modes.get(m); if (!e) modes.set(m, (e = [...new Set(m.pieces.map((q) => q.mode))])); return e; };

export interface Copy { of: Merged; id: string; s: Spot; margins?: Margins; color: (i: number) => THREE.Color | undefined; cast: boolean; box: THREE.Box3 }
interface Patch { mesh: THREE.Mesh; copies: Copy[]; key: string; fresh: string; next: Copy[] }

export class Merger {
  readonly group = new THREE.Group();
  private pages: Pages;
  private opts: MergeOpts;
  private table: THREE.DataTexture;
  private mats: Record<Mode, THREE.Material>;
  private night: N = T.uniform(0);
  private used = 0; private spare: number[] = [];
  private patches = new Map<string, Patch>();
  private shown: Copy[] = [];
  private kept = new Map<Mode, Retained>();
  private retain = true;

  constructor(o: MergeOpts) {
    this.opts = o;
    this.group.name = 'signage-merged';
    this.group.userData.copies = () => this.shown.map((c) => ({ id: c.id, x: c.s.x, y: c.s.y, z: c.s.z, yaw: c.s.yaw, scale: c.s.scale, min: c.box.min.toArray(), max: c.box.max.toArray(), tris: c.of.pieces.reduce((t, q) => t + q.ix.length / 3, 0) }));
    this.group.userData.solids = (box: THREE.Box3) => this.shown.filter((c) => c.box.intersectsBox(box)).map((c) => flatten([c], 'solid'));
    this.pages = new Pages(o.size, o.layers, o.renderer, o.anisotropy);
    if (this.pages.blocks) this.group.userData.blocks = this.pages.blocks.stats;
    this.table = new THREE.DataTexture(new Float32Array(ROWS * COLS * 4), COLS, ROWS, THREE.RGBAFormat, THREE.FloatType);
    this.table.needsUpdate = true;
    const mk = (m: Mode) => material(this.pages, this.table, this.night, m);
    this.mats = { solid: mk('solid'), double: mk('double'), cut: mk('cut') };
    if (o.view) watch(o.view.scene, o.view.camera, (sight) => { for (const r of this.kept.values()) r.select(sight); });
    const sw = (on: boolean) => this.switchTo(on), is = () => this.retain;
    this.group.userData.retained = { get enabled() { return is(); }, set enabled(on: boolean) { sw(on); } };
  }

  setNight(n: number) { this.night.value = n; }

  get fill() { return this.pages.used; }

  room(tier: number): Room {
    const P = this.pages, cap = this.opts.caps[tier];
    return { spare: () => P.spare, has: (t) => P.has(t, cap), cap };
  }

  claim(list: Source[], tier: number): Claim {
    const cap = this.opts.caps[tier], half = Math.max(64, cap / 2), out: [THREE.Texture, number][] = [];
    const add = (t: THREE.Texture | null, c: number) => { if (t) out.push([t, c]); };
    for (const { mat: m, glow, own } of list) {
      add(m.map, cap);
      const lit = glow > 0 ? (own ? m.map : m.emissiveMap) : null;
      if (!same(lit, m.map)) add(lit, half);
      if (tier < 2) { add(m.roughnessMap ?? m.metalnessMap ?? m.aoMap, half); add(m.normalMap, tier ? half : Math.max(64, cap)); }
    }
    return this.pages.claim(out);
  }

  async ready(list: Source[], tier: number): Promise<Merged | undefined> {
    const waits: Promise<void>[] = [], done = this.prepare(list, tier, waits);
    if (waits.length) await Promise.all(waits);
    return done;
  }

  prepare(list: Source[], tier: number, waits?: Promise<void>[]): Merged | undefined {
    if (!list.every((q) => mergeable(q.mat)) || this.used - this.spare.length + list.length > ROWS) return;
    const cut = this.pages.cut, held: Held[] = [], rows: number[] = [], pieces: Piece[] = [], cap = this.opts.caps[tier], late: (() => void)[] = [];
    const free = () => { for (const h of held.splice(0)) this.pages.release(h); this.spare.push(...rows.splice(0)); };
    for (const { geo, mat: m, tinted, glow, own } of list) {
      const hold = (t: THREE.Texture | null, c: number) => {
        if (!t) return null;
        const h = this.pages.hold(t, c, waits);
        if (h) held.push(h);
        return h ?? null;
      };
      const ormMap = m.roughnessMap ?? m.metalnessMap ?? m.aoMap, litMap = glow > 0 ? (own ? m.map : m.emissiveMap) : null;
      const col = hold(m.map, cap), emit = same(litMap, m.map) ? col : hold(litMap, Math.max(64, cap / 2));
      if ((m.map && !col) || (litMap && !emit)) { free(); return; }
      const orm = tier < 2 ? hold(ormMap, Math.max(64, cap / 2)) : null, nrm = tier < 2 ? hold(m.normalMap, Math.max(64, tier ? cap / 2 : cap)) : null;
      const pos = geo.attributes.position.array as Float32Array, nor = geo.attributes.normal.array as Float32Array, uv = geo.attributes.uv.array as Float32Array;
      const vc = m.vertexColors ? (geo.attributes.color?.array as Float32Array | undefined) : undefined, ix = Uint32Array.from(geo.index!.array), n = pos.length / 3;
      const r = this.spare.pop() ?? this.used++;
      rows.push(r);
      const D = this.table.image.data as Float32Array, S = this.pages.size, lead = m.map ?? m.normalMap ?? ormMap ?? litMap;
      const cell = (h: Held | null): Cell => h?.cell ?? this.pages.white, rect = (h: Held | null) => { const c = cell(h); return [(c.x + GUTTER) / S, (c.y + GUTTER) / S, (c.w - 2 * GUTTER) / S, (c.h - 2 * GUTTER) / S]; };
      const strength = () => (emit ? litStrength(glow, emit.mean, areaOf(pos, ix)) : glow), k = emit?.ready ? 0 : strength();
      if (emit?.ready) late.push(() => { const q = strength(); D.set([m.emissive.r * q, m.emissive.g * q, m.emissive.b * q], r * COLS * 4 + 20); });
      const lost = ormMap && !orm;
      D.set([...rect(col), ...rect(orm), ...rect(nrm), ...rect(emit),
        lost && m.roughnessMap && m.roughness === 1 ? 0.75 : m.roughness, lost && m.metalnessMap ? Math.min(m.metalness, 0.2) : m.metalness, nrm ? m.normalScale.x : 0, orm && m.aoMap ? m.aoMapIntensity : 0,
        m.emissive.r * k, m.emissive.g * k, m.emissive.b * k, own ? 1 : 0,
        cell(col).layer, cell(orm).layer, cell(nrm).layer, cell(emit).layer,
        lead?.wrapS === THREE.RepeatWrapping ? 1 : 0, lead?.wrapT === THREE.RepeatWrapping ? 1 : 0, m.alphaTest > 0 ? 0.5 / Math.max(0.05, m.alphaTest) : 1, nrm ? m.normalScale.y : 0], r * COLS * 4);
      const v = new Float32Array(n * STRIDE), c = m.color;
      for (let i = 0; i < n; i++) {
        const o = i * STRIDE, a = i * 3;
        v[o] = pos[a]; v[o + 1] = pos[a + 1]; v[o + 2] = pos[a + 2]; v[o + 3] = nor[a]; v[o + 4] = nor[a + 1]; v[o + 5] = nor[a + 2];
        v[o + 6] = uv[i * 2]; v[o + 7] = uv[i * 2 + 1];
        v[o + 8] = c.r * (vc ? vc[a] : 1); v[o + 9] = c.g * (vc ? vc[a + 1] : 1); v[o + 10] = c.b * (vc ? vc[a + 2] : 1); v[o + 11] = r;
      }
      D[r * COLS * 4 + 23] = glowFlag(own, glow, m.name);
      this.pages.blocks?.row(this.table, r, [col, orm, nrm, emit], m, strength, own ? c : undefined, vc);
      pieces.push({ v, ix, tinted, mode: m.alphaTest > 0 ? 'cut' : m.side === THREE.DoubleSide ? 'double' : 'solid' });
    }
    if (late.length) waits!.push(Promise.all(waits!).then(() => { for (const q of late) q(); this.table.needsUpdate = true; }));
    this.table.needsUpdate = true;
    return { tier, pieces, free, held, small: this.pages.cut > cut };
  }

  private switchTo(on: boolean) {
    if (on === this.retain) return;
    const was = this.shown;
    this.show([]); this.retain = on; this.show(was);
  }

  show(copies: Copy[]) {
    this.shown = copies;
    if (!this.retain) return this.scatter(copies);
    for (const r of this.kept.values()) r.begin();
    for (const c of copies) {
      const e = modesOf(c.of);
      for (let i = 0; i < e.length; i++) {
        let r = this.kept.get(e[i]);
        if (!r) { this.kept.set(e[i], (r = new Retained(e[i], this.mats[e[i]], this.group))); r.begin(); }
        r.want(c);
      }
    }
    for (const r of this.kept.values()) r.end();
  }

  private scatter(copies: Copy[]) {
    for (const p of this.patches.values()) { p.next = []; p.fresh = ''; }
    for (const c of copies) for (const mode of new Set(c.of.pieces.map((q) => q.mode))) {
      const size = c.of.tier === 2 ? 256 : 96, id = `${mode}|${c.cast ? 1 : 0}|${size}|${Math.floor(c.s.x / size)}|${Math.floor(c.s.z / size)}`;
      let p = this.patches.get(id);
      if (!p) {
        const mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mats[mode]);
        mesh.name = `signage-merged-${mode}`; mesh.castShadow = c.cast; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.userData.mode = mode;
        this.patches.set(id, (p = { mesh, copies: [], key: '', fresh: '', next: [] }));
      }
      p.next.push(c); p.fresh += `${stamp(c.s)}:${stamp(c.of)},`;
    }
    for (const [id, p] of this.patches) {
      if (!p.next.length) { p.mesh.removeFromParent(); p.mesh.geometry.dispose(); this.patches.delete(id); continue; }
      if (p.fresh === p.key) continue;
      p.key = p.fresh; p.copies = p.next;
      p.mesh.geometry.dispose();
      p.mesh.geometry = flatten(p.copies, p.mesh.userData.mode);
      if (!p.mesh.parent) this.group.add(p.mesh);
    }
  }
}

const ONE = new THREE.Color(1, 1, 1);
const stamps = new WeakMap<object, number>();
let stamped = 0;
const stamp = (o: object) => { let n = stamps.get(o); if (n === undefined) stamps.set(o, (n = stamped++)); return n; };

function flatten(list: Copy[], mode: Mode) {
  let nv = 0, ni = 0;
  for (const c of list) for (const q of c.of.pieces) if (q.mode === mode) { nv += q.v.length / STRIDE; ni += q.ix.length; }
  const out = new Float32Array(nv * STRIDE), index = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), box = new THREE.Box3();
  let o = 0, j = 0, base = 0;
  for (const c of list) {
    const { s, margins: M } = c, [sx, sy, sz] = s.scale, co = Math.cos(s.yaw), si = Math.sin(s.yaw);
    const xs = M?.border ? new Map<number, number>() : undefined, ys = xs && new Map<number, number>();
    const fx = (x: number) => { if (!xs) return x * sx; let r = xs.get(x); if (r === undefined) xs.set(x, (r = sliceX(M, x, sx))); return r; };
    const fy = (y: number) => { if (!ys) return y * sy; let r = ys.get(y); if (r === undefined) ys.set(y, (r = slid(M!, sy, sliceY(M, y, sy), s.slide))); return r; };
    for (const [i, q] of c.of.pieces.entries()) {
      if (q.mode !== mode) continue;
      const v = q.v, k = (q.tinted && c.color(i)) || ONE, kr = k.r, kg = k.g, kb = k.b;
      for (let a = 0; a < v.length; a += STRIDE, o += STRIDE) {
        const x = fx(v[a]), z = v[a + 2] * sz, nx = v[a + 3] / sx, ny = v[a + 4] / sy, nz = v[a + 5] / sz, l = 1 / (Math.hypot(nx, ny, nz) || 1);
        out[o] = s.x + x * co + z * si; out[o + 1] = s.y + fy(v[a + 1]); out[o + 2] = s.z - x * si + z * co;
        out[o + 3] = (nx * co + nz * si) * l; out[o + 4] = ny * l; out[o + 5] = (nz * co - nx * si) * l;
        out[o + 6] = v[a + 6]; out[o + 7] = v[a + 7];
        out[o + 8] = v[a + 8] * kr; out[o + 9] = v[a + 9] * kg; out[o + 10] = v[a + 10] * kb; out[o + 11] = v[a + 11];
      }
      for (let a = 0; a < q.ix.length; a++) index[j++] = q.ix[a] + base;
      base = o / STRIDE;
    }
    box.union(c.box);
  }
  const g = new THREE.BufferGeometry(), buf = new THREE.InterleavedBuffer(out, STRIDE);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(buf, 3, 0));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(buf, 3, 3));
  g.setAttribute('uv', new THREE.InterleavedBufferAttribute(buf, 2, 6));
  g.setAttribute('tint', new THREE.InterleavedBufferAttribute(buf, 4, 8));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  return g;
}
