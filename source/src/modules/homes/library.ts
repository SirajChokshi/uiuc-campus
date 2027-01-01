import * as THREE from 'three/webgpu';
import type { AssetEntry, Assets } from '../../core/assets.ts';
import { job } from '../../core/indoor-progress.ts';
import type { Quality } from '../../core/types.ts';
import type { HomeStyle } from './api.ts';
import { type Buf, type Kit, type V } from './kit.ts';
import { copySecondUv, modelBuf, readSecondUv } from './second-uv.ts';
import { copyVertexAlpha, readVertexAlpha } from './vertex-alpha.ts';

const PREFIX = 'furn_home_';

export interface Piece {
  name: string;
  style?: HomeStyle;
  w: number; h: number; d: number;
  top: number;
  seat?: V;
  light?: V;
  screen?: THREE.Box3;
  parts: { mat: THREE.MeshStandardMaterial; b: Buf }[];
}

export interface Placed extends Piece { sx: number; sy: number; sz: number; z: number }

const DORM: Record<string, string[]> = {
  twin: ['dorm_bed', 'dorm_bed_lofted'], desk: ['dorm_desk', 'desk'], chair: ['dorm_chair', 'desk_chair'], wardrobe: ['dorm_wardrobe'],
  bookshelf: ['dorm_shelf'], dresser: ['dorm_dresser'], microfridge: ['microfridge', 'mini_fridge'],
  entry: ['dorm_door', 'door'], sofa: ['futon', 'loveseat', 'sofa'], armchair: ['bean_bag', 'armchair'], 
};
const FLAT: Record<string, string[]> = {
  bed: ['bed_full', 'bed_queen'], twin: ['dorm_bed'], nightstand: ['nightstand'], desk: ['desk'], chair: ['desk_chair', 'dining_chair'],
  dchair: ['dining_chair'], stool: ['bar_stool'], wardrobe: ['wardrobe'], bookshelf: ['bookshelf'], beanbag: ['bean_bag'], dresser: ['dresser'], sofa: ['sofa', 'futon', 'loveseat'],
  sectional: ['sofa', 'loveseat'], armchair: ['armchair'], coffee: ['coffee_table'], dining: ['dining_table'],
  tvstand: ['tv_stand'], tvwall: ['tv_stand'], island: ['counter_run'],  floorlamp: ['floor_lamp'], plant: ['plant'],
  fridge: ['fridge'], microfridge: ['microfridge', 'mini_fridge'], tub: ['bathtub'], showerbox: ['shower'], toilet: ['toilet'], vanity: ['vanity'],
  washer: ['washer'], rug: ['rug'], art: ['wall_art'], poster: ['poster_a', 'poster_b', 'poster'], roomdoor: ['door'], entry: ['door'],
  stringlights: ['string_lights'], laundry: ['laundry_basket'], backpack: ['backpack'], waste: ['trash_can', 'wastebasket'],
};
const PROPS = ['table_lamp', 'desk_lamp', 'laptop', 'tv', 'game_console', 'pizza_box', 'coffee_maker', 'toaster', 'microwave', 'dryer', 'dorm_pedestal', 'dorm_dresser', 'dorm_bed_shelf',
  'cabinet_base', 'cabinet_wall', 'sink_kitchen', 'stove', 'dishwasher', 'curtains', 'blinds', 'towel_rack'];
const ALIAS: Record<string, string[]> = { pizza_box: ['pizza_box_open', 'pizza_box', 'pizza_box_closed'] };

const names = (kind: string, dorm: boolean) => (dorm && DORM[kind]) || FLAT[kind] || ALIAS[kind] || [kind];
const FURNITURE = new Set([...Object.keys(DORM), ...Object.keys(FLAT), ...PROPS].flatMap((k) => [...names(k, true), ...names(k, false)]));

const STYLES: HomeStyle[] = ['healey', 'weston', 'john'];
export function parseId(e: Pick<AssetEntry, 'id' | 'tags'>) {
  if (typeof e.id !== 'string' || !e.id.startsWith(PREFIX)) return null;
  let name = e.id.slice(PREFIX.length), style = STYLES.find((s) => name.startsWith(`${s}_`));
  if (style) name = name.slice(style.length + 1);
  if (style === 'weston' && FURNITURE.has(`dorm_${name}`)) name = `dorm_${name}`;
  const tags = Array.isArray(e.tags) ? e.tags : [];
  style ??= STYLES.find((s) => tags.includes(s));
  return { name, style };
}

const vec = (v: unknown) => (Array.isArray(v) && v.length >= 3 && v.every(Number.isFinite) ? (v.slice(0, 3) as V) : undefined);

export function makePiece(e: AssetEntry, root: THREE.Object3D): Piece | null {
  const id = parseId(e); if (!id) return null;
  root.updateMatrixWorld(true);
  const byMat = new Map<THREE.Material, Buf>(), box = new THREE.Box3(), marks = new Map<string, V>(), p = new THREE.Vector3(), nm = new THREE.Matrix3();
  const given = (e.extra?.anchors ?? {}) as Record<string, { position?: unknown }>;
  for (const [k, a] of Object.entries(given)) { const v = vec(a?.position ?? a); if (v) marks.set(k, v); }
  let screen: THREE.Box3 | undefined;
  root.traverse((o) => {
    if (o.name.startsWith('anchor_')) marks.set(o.name, p.setFromMatrixPosition(o.matrixWorld).toArray());
    const m = o as THREE.Mesh, g = m.geometry;
    if (!g?.attributes.position || Array.isArray(m.material)) return;
    const mat = m.material as THREE.MeshStandardMaterial, P = g.attributes.position, N = g.attributes.normal, T = g.attributes.uv;
    let b = byMat.get(mat); if (!b) byMat.set(mat, (b = modelBuf(mat)));
    const C = mat.vertexColors && e.extra?.hifi === true ? g.attributes.color : undefined;
    if (C || b.col.length) { while (b.col.length < b.pos.length) b.col.push(1); for (let i = 0; i < P.count; i++) b.col.push(C ? C.getX(i) : 1, C ? C.getY(i) : 1, C ? C.getZ(i) : 1); }
    const base = b.n, isScreen = /screen/.test(mat.name);
    nm.getNormalMatrix(m.matrixWorld);
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); box.expandByPoint(p);
      if (isScreen) (screen ??= new THREE.Box3()).expandByPoint(p);
      b.pos.push(p.x, p.y, p.z);
      if (N) p.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); else p.set(0, 1, 0);
      b.nor.push(p.x, p.y, p.z);
      b.uv.push(T ? T.getX(i) : 0, T ? T.getY(i) : 0);
    }
    readSecondUv(b, g); readVertexAlpha(b, g, mat, !!C);
    if (g.index) for (let i = 0; i < g.index.count; i++) b.idx.push(base + g.index.getX(i));
    else for (let i = 0; i < P.count; i++) b.idx.push(base + i);
  });
  if (box.isEmpty()) return null;
  const size = box.getSize(new THREE.Vector3()), [w, h, d] = vec(e.scale?.size_m) ?? size.toArray();
  if (!(w > 0 && h > 0 && d > 0)) return null;
  const seats = [...marks].filter(([k]) => k.startsWith('anchor_seat')).map(([, v]) => v).sort((a, b) => Math.abs(a[0]) - Math.abs(b[0]));
  return { name: id.name, style: id.style, w, h, d, top: marks.get('anchor_surface')?.[1] ?? h, seat: seats[0], light: marks.get('anchor_light'), screen, parts: [...byMat].map(([mat, b]) => ({ mat: mat as THREE.MeshStandardMaterial, b })) };
}

export class Library {
  private pieces = new Map<string, Piece[]>();
  private loading?: Promise<void>;
  ready = false;
  private assets: Assets;
  private lod: number;
  constructor(assets: Assets, q: Quality) { this.assets = assets; this.lod = q === 'low' ? 1 : 0; this.ready = !this.wanted().length; }

  private wanted() { return [...this.assets.entries.values()].filter((e) => { const id = parseId(e); return !!id && (FURNITURE.has(id.name) || FURNITURE.has(`dorm_${id.name}`)); }); }

  load() {
    if (this.ready) return Promise.resolve();
    return (this.loading ??= job('batch', (J) => Promise.all(this.wanted().map(async (e) => {
      try { const g = await J.item('items', this.assets.gltf(e.id, this.lod), e, this.lod), pc = g && makePiece(e, g.scene.clone(true)); if (pc) this.add(pc); }
      catch (err) { console.warn(`[homes] ${e.id}`, err); }
    })).then(() => { for (const l of this.pieces.values()) l.sort((a, b) => a.w - b.w || a.h - b.h); this.ready = true; })));
  }
  get used() { return !!this.loading; }
  add(pc: Piece) { const l = this.pieces.get(pc.name) ?? []; l.push(pc); this.pieces.set(pc.name, l); this.ready = true; }

  find(kind: string, style: HomeStyle, o: { w?: number; n?: number } = {}): Piece | undefined {
    const of = (name: string) => (this.pieces.get(name) ?? []).filter((pc) => !pc.style || pc.style === style);
    const found = names(kind, style === 'weston').map(of);
    const own = found.flat().find((pc) => pc.style === style);
    if (own) return own;
    const all = found.map((l) => l[0]).filter((pc): pc is Piece => !!pc);
    if (!all.length) return undefined;
    if (o.n !== undefined) return all[o.n % all.length];
    if (o.w !== undefined) return all.reduce((a, b) => (Math.abs(Math.log(b.w / o.w!)) < Math.abs(Math.log(a.w / o.w!)) - 0.08 ? b : a));
    return all[0];
  }
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class Stock {
  private lib: Library;
  private style: HomeStyle;
  private k: Kit;
  private v = new THREE.Vector3();
  private nm = new THREE.Matrix3();
  bufs = new Map<THREE.MeshStandardMaterial, Buf>();
  constructor(lib: Library, style: HomeStyle, k: Kit) { this.lib = lib; this.style = style; this.k = k; }
  get(kind: string, o?: { w?: number; n?: number }) { return this.lib.find(kind, this.style, o); }

  put(pc: Piece, x: number, y: number, z: number, o: { yaw?: number; s?: number | V; skip?: (m: THREE.Material) => boolean } = {}) {
    const s: V = typeof o.s === 'number' || o.s === undefined ? [o.s ?? 1, o.s ?? 1, o.s ?? 1] : o.s, k = this.k;
    k.push(x, y, z, o.yaw ?? 0, 0, 0, s);
    this.nm.getNormalMatrix(k.m);
    for (const part of pc.parts) {
      if (o.skip?.(part.mat)) continue;
      let B = this.bufs.get(part.mat);
      if (!B) this.bufs.set(part.mat, (B = modelBuf(part.mat)));
      const src = part.b, base = B.n, v = this.v;
      if (src.col.length || B.col.length) { while (B.col.length < B.pos.length + (src.col.length ? 0 : src.pos.length)) B.col.push(1); for (const c of src.col) B.col.push(c); }
      for (let i = 0; i < src.n; i++) {
        v.set(src.pos[i * 3], src.pos[i * 3 + 1], src.pos[i * 3 + 2]).applyMatrix4(k.m); B.pos.push(v.x, v.y, v.z);
        v.set(src.nor[i * 3], src.nor[i * 3 + 1], src.nor[i * 3 + 2]).applyMatrix3(this.nm).normalize(); B.nor.push(v.x, v.y, v.z);
        B.uv.push(src.uv[i * 2], src.uv[i * 2 + 1]);
      }
      copySecondUv(B, src); copyVertexAlpha(B, src);
      for (const i of src.idx) B.idx.push(base + i);
    }
    k.pop();
    return pc;
  }
  prop(kind: string, x: number, y: number, z: number, yaw = 0, s?: number | V) { const pc = this.get(kind); return pc && this.put(pc, x, y, z, { yaw, s }); }

  fit(kind: string, w: number, d: number, o: { w?: number; center?: boolean } = {}): Placed | null {
    const pc = this.get(kind, o.w ? { w: o.w } : {});
    if (!pc) return null;
    const r = w / pc.w, rd = d / pc.d;
    if (r < 0.65 || r > 1.7 || rd < 0.6 || rd > 2) return null;
    const u = clamp(Math.min(r, rd), 0.85, 1.1);
    const sx = Math.min(clamp(r, u, u * 1.2), (w + 0.08) / pc.w), sz = Math.min(u, (d + 0.06) / pc.d), sy = clamp((sx + sz) / 2, 0.85, 1.1);
    const z = o.center ? 0 : (d - pc.d * sz) / 2;
    this.put(pc, 0, 0, z, { s: [sx, sy, sz] });
    return { ...pc, w: pc.w * sx, h: pc.h * sy, d: pc.d * sz, top: pc.top * sy, sx, sy, sz, z };
  }
  hang(kind: string, x: number, y: number, back: number, s: number | V = 1, v?: number) {
    const pc = this.get(kind, v === undefined ? {} : { n: v });
    return pc && this.put(pc, x, y, back, { s });
  }
}
