import * as THREE from 'three/webgpu';
import { compressModel } from '../../core/slim/compress-share.ts';
import { keepOnGpu } from './hillclimb/mem-sign.ts';
import { shareParts } from './hillclimb/mem-sign-parts.ts';
import { cutViews, showViews } from './blur/frontlod-glass.ts';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Assets } from '../../core/assets.ts';
import { holdRoom, RoomParts } from './blur/heroreach-room.ts';
import type { RoomView } from './blur/heroreach-room-view.ts';
import { cutGeometry } from '../../core/inset-mesh.ts';
import type { InsetCut } from '../../core/insets.ts';
import { followFronts } from '../buildings/storefronts/wall-cut.ts';
import { keepModelOnGpu } from '../../core/kept-images.ts';
import { levelFor, limits, ONE_OFF_TRIS, type Box, type Face, type Fixture, type Spot } from './fixtures.ts';
import { bake, boxAround, copies, roleMaterial, roleNode, faceOf, interleave, marker, settle, sliceData, slicedMaterial, sliceGeometry } from './kit/model.ts';
import { dayGlow, glowAt } from './kit/day-glow.ts';
import { Glazing } from './kit/glazed.ts';
import { trimCopy } from './inset.ts';
import { Merger, mergeable, type Copy, type Merged, type MergeOpts, type Source } from './kit/merge.ts';
import type { Claim } from './kit/pages.ts';
import { STRIDE } from './kit/retained.ts';
import { casts, fineReach, reachOf } from './kit/reach.ts';
import { withheld } from './near-only.ts';
import { Refused } from './slim/refused.ts';
import { AT_ONCE, barAt, barred, givers, HANDOVER, NEAR, pressing, rankOf, SHARPEN, type Bar, type Holder } from './kit/room.ts';
import { caps, classOf, levelsOf, FAR_STRIPE, PARTS, sliceX, sliceY, slid, tintOf, type Role } from './kit/spec.ts';

interface Part { geo: THREE.BufferGeometry; mat: THREE.Material; local: THREE.Matrix4; tint?: THREE.Color; role?: Role; base?: THREE.Color; mesh?: THREE.InstancedMesh; slice?: THREE.InstancedInterleavedBuffer;   clipped?: Map<Spot, THREE.InstancedMesh | null> }
interface Model { fx: Fixture; parts: Part[]; tris: number; list: Spot[]; shadow: boolean; box: THREE.Box3; merged?: Merged;   unkeep?: () => void; }
interface Pair { near?: Model; far?: Model }
interface Level { level: number; upTo: number; model?: Model; state?: Promise<void>; seen: { x: number; z: number }; streamed: boolean; failed?: boolean;   rank?: number;   bar?: Bar;   sharp?: boolean; crowded?: boolean;   lent?: number }
interface Chain { levels: Level[]; base: Model; level: number; at: { x: number; z: number } }

const joins = (c: Chain, m: Model) => !c.base.merged || !!m.merged;

const AT = new THREE.Matrix4(), OUT = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), C = new THREE.Color();

function tintFor(p: Part, s: Spot) {
  if (!p.tint) return;
  const hex = (p.role && s.colors?.[p.role]) || s.tint;
  if (!hex) C.copy(p.tint);
  else { C.set(hex); if (p.base) { C.setRGB(C.r / Math.max(p.base.r, 0.01), C.g / Math.max(p.base.g, 0.01), C.b / Math.max(p.base.b, 0.01)); const top = Math.max(C.r, C.g, C.b); if (top > 12) C.multiplyScalar(12 / top); } }
  return C;
}

const unclip = (im: THREE.InstancedMesh | null) => { if (im) { im.removeFromParent(); im.geometry.dispose(); im.dispose(); } };
const boxes = new WeakMap<Spot, { m: Model; b: THREE.Box3 }>();
function boxed(m: Model, s: Spot) {
  let e = boxes.get(s);
  if (e?.m !== m) boxes.set(s, (e = { m, b: m.box.clone().applyMatrix4(AT.compose(P.set(s.x, s.y, s.z), Q.setFromAxisAngle(UP, s.yaw), S.fromArray(s.scale))) }));
  return e.b;
}

export interface HifiOpts {
  reach: number;
  tris: number;
  low: boolean;
  merge?: MergeOpts;
  cuts?: readonly InsetCut[];
  afoot?: () => boolean;
}


export class FixtureModels {
  readonly group = new THREE.Group();
  rooms?: RoomView;
  private src: Pick<Assets, 'gltf'> & Partial<Pick<Assets, 'release'>>;
  private loading = new Map<string, Promise<Model | undefined>>();
  private pairs = new Map<string, Pair>();
  private chains = new Map<string, Chain>();
  private chaining = new Map<string, Promise<void>>();
  private models: Model[] = [];
  private sets = new Set<Spot[]>();
  private glow: { mat: THREE.MeshStandardMaterial; base: number; day: number; of: Model['parts'] }[] = [];
  private night = 0;
  private reach: number;
  private last = { x: 0, z: 0 };
  private from: { x: number; z: number };
  private shown: (s: Spot) => boolean;
  private hifi: HifiOpts;
  private merger?: Merger;
  private due = 0;
  private flying = 0;
  private waiting = false;
  private gate = new Refused(() => this.away());
  passing = false;

  follow() {
    if (!this.streaming || !this.merger || !this.hifi.afoot) return;
    const afoot = this.hifi.afoot();
    if (afoot === !this.passing) return;
    if (afoot) this.refresh(); else this.leave();
  }

  private leave() {
    this.passing = true; this.waiting = false;
    for (const c of this.chains.values()) for (const l of c.levels) { l.bar = undefined; l.rank = Infinity; }
  }

  constructor(src: Pick<Assets, 'gltf'> & Partial<Pick<Assets, 'release'>>, shown: (s: Spot) => boolean, reach = 50, focus = { x: 0, z: 0 }, hifi: HifiOpts = { reach: 1, tris: 900_000, low: false }) {
    this.from = focus; this.src = src; this.shown = shown; this.reach = reach; this.hifi = hifi; this.group.name = 'signage:fixtures';
    if (hifi.merge) this.group.add((this.merger = new Merger(hifi.merge)).group);
    if (this.merger) keepOnGpu(this.merger.group, hifi.merge!.renderer);
    if (this.merger) this.merger.group.userData.owner = () => ({ models: this, sliceX, sliceY, slid, STRIDE });
  }

  async load(list: Iterable<Fixture>, lod: number) {
    await Promise.all([...list].map(async (f) => {
      if (withheld(f.id, lod)) return;
      if (f.scope.hifi) return this.chain(f);
      const pair = this.pairs.get(f.id) ?? {};
      this.pairs.set(f.id, pair);
      const far = this.one(f, levelFor(f.entry, f.oneOff ? ONE_OFF_TRIS[1] : 0));
      if (lod) { pair.far = await far; return; }
      const [near, distant] = await Promise.all([this.one(f, levelFor(f.entry, f.oneOff ? ONE_OFF_TRIS[0] : limits(0).each)), far]);
      pair.near = near ?? distant; pair.far = distant ?? near;
    }));
  }

  private async chain(f: Fixture) {
    let p = this.chaining.get(f.id);
    if (!p) this.chaining.set(f.id, (p = (async () => {
      const cls = classOf(f), cap = caps(cls, this.hifi.low), { base: last, finer } = levelsOf(f.entry, cls, this.hifi.low, this.hifi.reach);
      if (!f.oneOff && (last.triangles ?? 0) > cap.mid) { console.warn(`fixture ${f.id}: its coarsest level is too heavy`); return; }
      const base = await this.one(f, last.level);
      if (!base || (!f.oneOff && base.tris > cap.mid)) return;
      if (!f.oneOff && cls !== 'whole' && finer.length) base.shadow = false;
      const levels = finer.map(({ lod, upTo }): Level => ({ level: lod.level, upTo, seen: { x: 0, z: 0 }, streamed: !!this.src.release }));
      this.chains.set(f.id, { levels, base, level: last.level, at: this.last });
    })()));
    await p;
    const c = this.chains.get(f.id);
    if (c) c.at = { x: this.from.x, z: this.from.z };
  }

  private fetchLevel(f: Fixture, l: Level, joined: boolean) {
    if (l.state) return l.state;
    const i = joined && this.hifi.afoot && this.merger ? levelsOf(f.entry, classOf(f), this.hifi.low, this.hifi.reach).finer.findIndex((q) => q.lod.level === l.level) : -1;
    const { load, dropped } = this.gate.start(f, l, i >= 0 ? this.merger!.room(i) : undefined, (signal) => this.fetch(f, l.level, joined, undefined, signal));
    return (l.state = load.then((m) => { if (dropped()) return; l.model = m; l.failed = !m; if (this.merger) this.due ||= performance.now() + 200; else this.refresh(); }, (err) => { if (dropped()) return; l.failed = true; console.warn(`fixture ${f.id}`, err); }));
  }

  private fetchAfoot(c: Chain, l: Level) {
    if (l.state) return l.state;
    const f = c.base.fx, joined = !!c.base.merged;
    const space = joined && l.streamed && f.oneOff ? (claim: () => Claim) => { l.crowded = true; this.makeRoom(c, l, claim); } : undefined;
    this.flying++; l.bar = undefined;
    return (l.state = this.fetch(f, l.level, joined, space).then((m) => {
      l.model = m; l.failed = !m;
      if (m && space && !m.merged && l.crowded && !this.away()) { this.evict(f, l); l.bar = barAt(this.merger!.fill, this.last); }
      if (this.merger) this.due ||= performance.now() + 200; else this.refresh();
    }, (err) => { l.failed = true; console.warn(`fixture ${f.id}`, err); }).finally(() => { this.flying--; if (this.waiting && !this.away()) this.due ||= performance.now() + 200; }));
  }

  private sharpen(c: Chain, l: Level) {
    const old = l.model!;
    l.sharp = true;
    void this.fetch(c.base.fx, l.level, true, (claim) => { l.crowded = true; this.makeRoom(c, l, claim); }).then((m) => {
      if (!m) return;
      if (l.model !== old || !m.merged || l.lent || this.away()) { this.drop(m); return; }
      m.list.push(...old.list); this.drop(old);
      l.model = m;
      this.due ||= performance.now() + 1;
    }, (err) => console.warn(`fixture ${c.base.fx.id}`, err));
  }

  private admit(want: [Chain, Level][]) {
    this.waiting = false;
    const key = ([c, l]: [Chain, Level]) => l.rank! - (c.base.fx.oneOff ? 20 : 0);
    want.sort((a, b) => key(a) - key(b));
    for (const [c, l] of want) {
      if (this.flying >= AT_ONCE && l.rank! > NEAR) { this.waiting = true; return; }
      void this.fetchAfoot(c, l);
    }
  }

  private away() { return this.passing || (this.hifi.afoot ? !this.hifi.afoot() : false); }

  private makeRoom(own: Chain, l: Level, claim: () => Claim) {
    const rank = l.rank ?? Infinity, named = own.base.fx.oneOff;
    if (!pressing(rank, named) || this.away()) return;
    const want = claim();
    if (want.fits([])) return;
    const { x, z } = this.last, all: Holder<[Chain, Level]>[] = [];
    for (const c of this.chains.values()) if (c !== own) for (const q of c.levels) {
      if (q.model?.merged && q.streamed && !q.lent) all.push({ of: [c, q], rank: q.rank ?? Infinity, gone: Math.hypot(q.seen.x - x, q.seen.z - z), own: c.base.fx.oneOff });
    }
    const out = givers(all, rank, named), whole = want.fits(out.flatMap((h) => h.of[1].model!.merged!.held ?? []));
    for (const h of out) {
      if (!whole && h.rank < Infinity && !(named && rank <= SHARPEN)) break;
      this.giveWay(...h.of);
      if (whole && want.fits([])) break;
    }
  }

  private giveWay(c: Chain, q: Level) {
    const m = q.model!;
    if (m.list.length) {
      const under = c.levels.slice(c.levels.indexOf(q) + 1).find((o) => o.model?.merged)?.model ?? c.base;
      under.list.push(...m.list); m.list.length = 0;
    }
    this.evict(c.base.fx, q);
    if (q.rank !== undefined && q.rank < Infinity) q.bar = barAt(this.merger!.fill, this.last);
  }

  private evict(f: Fixture, l: Level) {
    const m = l.model;
    if (!m || !l.streamed) return;
    this.drop(m);
    l.model = undefined; l.state = undefined; l.sharp = false;
    void this.src.release!(f.id, l.level);
  }

  private drop(m: Model) {
    for (const p of this.glaze?.drop(m)?.parts ?? []) { p.clipped?.forEach(unclip); this.unmesh(p); }
    m.unkeep?.();
    this.models.splice(this.models.indexOf(m), 1);
    this.glow = this.glow.filter((g) => g.of !== m.parts);
    m.merged?.free();
    for (const p of m.parts) {
      p.clipped?.forEach(unclip);
      this.unmesh(p); p.geo.dispose();
      for (const v of Object.values(p.mat)) if ((v as THREE.Texture)?.isTexture) (v as THREE.Texture).dispose();
      p.mat.dispose();
    }
  }

  private unmesh(p: Part) { if (p.mesh) { p.mesh.removeFromParent(); p.mesh.dispose(); p.mesh = undefined; p.slice = undefined; } }

  private sweep(x: number, z: number) {
    if (!this.src.release) return;
    for (const [id, c] of this.chains) {
      if (Math.hypot(c.at.x - x, c.at.z - z) < 250 || c.levels.some((l) => l.state && !l.model && !l.failed && !Refused.holds(l))) continue;
      if ([...this.sets].some((s) => s.some((q) => q.fx.id === id))) continue;
      for (const l of c.levels) this.evict(c.base.fx, l);
      this.drop(c.base);
      void this.src.release(id, c.level);
      this.chains.delete(id); this.chaining.delete(id); this.loading.delete(`${id}|${c.level}`);
    }
  }

  cost(f: Fixture, lod: number) {
    if (withheld(f.id, lod)) return 0;
    if (f.scope.hifi) {
      const c = this.chains.get(f.id), cap = caps(classOf(f), this.hifi.low);
      if (!c) return 0;
      const t = c.base.tris;
      if (f.oneOff) return t;
      return t <= (lod || f.kit ? cap.far : cap.mid) ? t : 0;
    }
    const p = this.pairs.get(f.id), t = (lod ? p?.far : p?.near)?.tris ?? 0;
    return f.oneOff || t <= (lod ? 1500 : limits(0).each * 2) ? t : 0;
  }

  private one(f: Fixture, level: number) {
    const k = `${f.id}|${level}`;
    let p = this.loading.get(k);
    if (!p) this.loading.set(k, (p = this.fetch(f, level).catch((err) => { console.warn(`fixture ${f.id}`, err); return undefined; })));
    return p;
  }

  private async fetch(f: Fixture, level: number, joined = false, space?: (claim: () => Claim) => void, signal?: AbortSignal): Promise<Model | undefined> {
    const g = await this.src.gltf(f.id, level, signal, true);
    if (!g) return;
    const hifi = f.scope.hifi;
    g.scene.updateMatrixWorld(true);
    const byMat = new Map<THREE.Material, { m: THREE.Mesh; at: THREE.Matrix4 }[]>(), split = new Map<string, THREE.Material>(), parts: Part[] = [], box = new THREE.Box3(), part = new THREE.Box3();
    const marks: [THREE.Mesh, THREE.Matrix4][] = [], faces: Face[] = [], boxes: Box[] = [], moved = new THREE.Matrix4().makeTranslation(-f.pivot[0], -f.pivot[1], -f.pivot[2]);
    let tris = 0;
    const sources: Source[] = [], room = new RoomParts(f);
    g.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as THREE.SkinnedMesh).isSkinnedMesh || Array.isArray(m.material) || !m.geometry?.attributes.position || !m.visible) return;
      const at = moved.clone().multiply(m.matrixWorld), mark = marker(m);
      if (room.take(m, at)) return;
      if (mark === 'face') { marks.push([m, at]); return; }
      if (mark === 'collider') { boxes.push(boxAround(m, at)); return; }
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      let key: THREE.Material = m.material;
      const role = hifi ? roleNode(m) ?? (f.tints.by.has(m.name) ? m.name : undefined) : undefined;
      if (role && !/^(tint|emissive)/i.test(key.name ?? '') && !f.tints.by.has(key.name ?? '')) {
        const id = `${key.uuid}|${role}`;
        let c = split.get(id);
        if (!c) split.set(id, (c = roleMaterial(key as THREE.MeshStandardMaterial, role)));
        key = c;
      }
      let l = byMat.get(key);
      if (!l) byMat.set(key, (l = []));
      for (const k of hifi ? copies(m, at) : [at]) {
        box.union(part.copy(m.geometry.boundingBox!).applyMatrix4(k));
        tris += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3;
        l.push({ m, at: k });
      }
    });
    for (const [m, at] of marks) { const q = faceOf(m, at, box); if (q) faces.push(q); }
    const lone = byMat.size === 1 ? [...byMat.keys()][0] : undefined;
    const declared = hifi && !f.oneOff && lone && !tintOf(f.tints, lone.name ?? '', false) ? [f.tints.all, ...f.tints.by.values()].find((t) => t?.base) : undefined;
    cutViews(this, f, level, byMat, parts);
    for (const [src, list] of byMat) {
      let mat = src as THREE.MeshStandardMaterial, tint: THREE.Color | undefined;
      const name = mat.name ?? '';
      const t = declared ?? (hifi || f.tints.named ? tintOf(f.tints, name, f.oneOff) : /^tint(?![a-z])/i.test(name) ? {} : undefined);
      if (hifi) mat = settle(mat);
      const lit = name.startsWith('emissive_') || (hifi && f.glow.includes(name));
      let base = 0, own = false, day = 0;
      const look: Pick<Part, 'role' | 'base'> = {};
      if (t && mat.color) {
        tint = mat.color.clone(); mat = mat.clone(); mat.color.set(0xffffff);
        if (hifi) look.role = t.role ?? (f.kit ? PARTS[f.kit.type].role : undefined);
        if (t.base) look.base = new THREE.Color(t.base);
        else if (t.role === 'stripe' && mat.vertexColors && [...split.values()].includes(src)) look.base = new THREE.Color(FAR_STRIPE);
      } else if (lit) {
        mat = mat.clone(); base = mat.emissiveIntensity || 1;
        own = [...split.values()].includes(src) && !!(mat as unknown as THREE.MeshStandardNodeMaterial).emissiveNode;
        day = dayGlow(name);
        mat.emissiveIntensity = base * glowAt(day, this.night);
      }
      if (hifi && mat.transparent) mat.depthWrite = false;
      const plainMat = mat;
      if ((f.kit ?? f.board)?.border) mat = slicedMaterial(mat) as unknown as THREE.MeshStandardMaterial;
      if (base) this.glow.push({ mat, base, day, of: parts });
      const add = (geo: THREE.BufferGeometry, local: THREE.Matrix4) => parts.push({ geo, mat, local, tint, ...look });
      if (hifi) {
        let geos = list.map(({ m, at }) => bake(m, at));
        const count = (q: THREE.BufferGeometry) => q.attributes.position.count, uv1 = geos.every((q) => q.attributes.uv1);
        for (const q of geos) {
          if (!uv1) q.deleteAttribute('uv1');
          if (!q.attributes.uv) q.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count(q) * 2), 2));
          if (!mat.vertexColors) q.deleteAttribute('color');
          else if (!q.attributes.color) q.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count(q) * 3).fill(1), 3));
        }
        if (geos.length > 1) geos = [mergeGeometries(geos)];
        const geo = (f.kit ?? f.board)?.border && !this.merger ? interleave(geos[0]) : geos[0];
        if (this.merger) sources.push({ geo, mat: plainMat, tinted: !!tint, glow: base, own });
        geo.userData = { shared: true }; geo.computeBoundingBox(); geo.computeBoundingSphere();
        add(geo, new THREE.Matrix4());
        continue;
      }
      const lean = (geo: THREE.BufferGeometry) => {
        if (!geo.attributes.tangent) return geo;
        const c = geo.clone(); c.deleteAttribute('tangent'); c.userData.shared = true; return c;
      };
      const packed = ({ m }: { m: THREE.Mesh }) => m.matrixWorld.determinant() < 0 || Object.values(m.geometry.attributes).some((a) => !(a.array instanceof Float32Array));
      const merged = list.length > 1 && !list.some(packed) ? mergeGeometries(list.map(({ m, at }) => (m.geometry.index ? lean(m.geometry).toNonIndexed() : lean(m.geometry).clone()).applyMatrix4(at))) : null;
      if (merged) { merged.userData = { shared: true }; add(merged, new THREE.Matrix4()); }
      else for (const { m, at } of list) add(lean(m.geometry), at);
    }
    if (!(tris > 0) || box.isEmpty()) return;
    if (f.tinted === undefined) {
      box.min.toArray(f.min); box.max.toArray(f.max);
      if (f.wall) f.min[2] = Math.min(f.min[2], -0.01);
      f.tinted = parts.some((p) => p.tint) || (hifi && !f.oneOff && f.tints.named);
      if (faces.length && !f.faces.length) f.faces = faces;
      if (boxes.length) f.boxes = boxes;
    }
    const size = Math.max(...box.getSize(S).toArray());
    const model: Model = { fx: f, parts, tris, list: [], shadow: size > 0.8, box };
    holdRoom(model, room.build());
    if (this.merger && hifi) {
      const { finer } = levelsOf(f.entry, classOf(f), this.hifi.low, this.hifi.reach), i = finer.findIndex((l) => l.lod.level === level);
      const tier = i >= 0 ? i : finer.length ? 2 : 1;
      const M = this.merger;
      if (space && sources.every((q) => mergeable(q.mat))) space(() => M.claim(sources, tier));
      model.merged = await M.ready(sources, tier);
    }
    if (this.merger && hifi && (f.kit ?? f.board)?.border) for (const p of parts) p.geo = interleave(p.geo);
    model.unkeep = keepModelOnGpu(g, model.merged || joined ? [] : undefined);
    this.models.push(model);
    if (hifi) this.glaze?.add(model);
    compressModel(model.parts);
    shareParts(model.parts, model.merged);
    return model;
  }

  setNight(n: number) {
    this.night = n;
    this.merger?.setNight(n);
    this.rooms?.setNight(n);
    for (const g of this.glow) g.mat.emissiveIntensity = g.base * glowAt(g.day, n);
  }

  add(spots: Spot[]) {
    if (!spots.length) return () => {};
    this.sets.add(spots); this.refresh();
    return () => {
      this.sets.delete(spots);
      if (this.hifi.cuts) for (const m of this.models) for (const p of m.parts) if (p.clipped) for (const s of spots) { const im = p.clipped.get(s); if (im !== undefined) { unclip(im); p.clipped.delete(s); } }
      this.refresh();
    };
  }

  piecesOf(spots: Spot[]) {
    return spots.flatMap((s) => {
      const p = this.pairs.get(s.fx.id), m = this.chains.get(s.fx.id)?.base ?? p?.far ?? p?.near;
      if (!m) return [];
      const at = new THREE.Matrix4().compose(P.set(s.x, s.y, s.z), Q.setFromAxisAngle(UP, s.yaw), S.fromArray(s.scale));
      return m.parts.map((q) => ({ geo: q.geo, m: at.clone().multiply(q.local), name: `${s.fx.id} ${q.mat.name ?? ''}` }));
    });
  }

  lend() {
    return { group: this.group, sets: this.sets, pairs: this.pairs, chains: this.chains, shared: this.merger?.group, shown: this.shown, tint: tintFor as (p: object, s: Spot) => THREE.Color | undefined, redraw: () => { this.due = 1; } };
  }

  private glaze?: Glazing<Model>;
  glazeWith(glass: THREE.MeshStandardNodeMaterial) {
    const glaze = (this.glaze = new Glazing<Model>(glass)), place = this.refresh.bind(this);
    this.refresh = () => { place(); for (const o of glaze.over.values()) this.fill(o); };
  }

  streaming = true;
  stream() { this.streaming = true; this.refresh(); }

  update() { if ((this.due && performance.now() >= this.due) || ((this.sets.size || this.chains.size) && Math.hypot(this.from.x - this.last.x, this.from.z - this.last.z) >= 4)) this.refresh(); }

  refresh() {
    const { x, z } = this.from;
    this.last = { x, z }; this.due = 0;
    const afoot = !!this.merger && (!this.hifi.afoot || (this.streaming && this.hifi.afoot()));
    if (afoot) { this.passing = false; this.gate.clear(this.chains.values()); } else if (!this.passing) this.leave();
    for (const m of this.models) m.list.length = 0;
    const fine: { s: Spot; c: Chain; d: number }[] = [];
    for (const set of this.sets) for (const s of set) {
      if (!this.shown(s)) continue;
      const d = Math.hypot(s.x - x, s.z - z);
      if (s.fx.scope.hifi) {
        const c = this.chains.get(s.fx.id);
        if (!c || (this.merger && d > reachOf(s.fx) * this.hifi.reach)) continue;
        if (!s.far && c.levels.length && d < c.levels[c.levels.length - 1].upTo * 1.5 + (s.fx.kit?.type === 'storefront' ? s.fx.kit.w / 2 : 0)) fine.push({ s, c, d });
        else c.base.list.push(s);
        continue;
      }
      const p = this.pairs.get(s.fx.id), close = !s.far && d < this.reach * (s.fx.oneOff ? 1.6 : 1);
      const m = close ? p?.near : p?.far;
      m?.list.push(s);
    }
    if (afoot) for (const c of this.chains.values()) for (const l of c.levels) l.rank = Infinity;
    const want: [Chain, Level][] = [], asked = afoot ? new Set<Level>() : undefined;
    if (fine.length) {
      fine.sort((a, b) => a.d - b.d);
      let left = this.hifi.tris;
      const fill = afoot ? this.merger!.fill : 0;
      for (const { s, c, d: d0 } of fine) {
        const d = Math.max(0, d0 - (s.fx.kit?.w ?? 0) * 0.4);
        if (!asked) { if (this.streaming) for (const l of c.levels) if (d < l.upTo * 1.4 + 4 && left > 0) { l.seen = this.last; void this.fetchLevel(s.fx, l, !!c.base.merged); } }
        const reach = this.merger ? fineReach(s.fx) : 1;
        if (asked && this.streaming && left > 0) for (const l of c.levels) {
          if (d >= l.upTo * 1.4 + 4) continue;
          const upTo = l.upTo * reach, rank = rankOf(d, upTo);
          l.seen = this.last;
          if (rank < l.rank!) l.rank = rank;
          if (s.fx.oneOff && l.model && c.base.merged && l.streamed && !l.sharp && !l.lent && rank <= SHARPEN && (l.model.merged ? l.model.merged.small : l.crowded !== false)) this.sharpen(c, l);
          if (!l.state && !asked.has(l) && !barred(l.bar, fill, rank, s.fx.oneOff, this.last)) { asked.add(l); want.push([c, l]); }
          if (d <= upTo - HANDOVER && (l.state || asked.has(l)) && !l.failed && !Refused.holds(l) && (!l.model || (joins(c, l.model) && (l.model.tris <= left || s.fx.oneOff)))) break;
        }
        const l = c.levels.find((l) => l.model && d <= l.upTo * reach && (l.model.tris <= left || s.fx.oneOff) && (!c.base.merged || l.model.merged));
        if (l?.model) left -= l.model.tris;
        (l?.model ?? c.base).list.push(s);
      }
    }
    for (const c of this.chains.values()) for (const l of c.levels) if (l.model && Math.hypot(l.seen.x - x, l.seen.z - z) > 150) this.evict(c.base.fx, l); else if (!l.model) Refused.forget(l, this.last);
    showViews(this, this.models);
    if (!afoot) this.gate.pass(this.last);
    if (afoot) this.admit(want);
    for (const c of this.chains.values()) if (c.base.list.length || c.levels.some((l) => l.model?.list.length)) c.at = this.last;
    this.sweep(x, z);
    this.rooms?.follow(this.models, x, z);
    if (this.merger) this.gather(x, z);
    for (const m of this.models) if (!m.merged) this.fill(m);
    followFronts(this.src, this.models);
  }

  private gather(x: number, z: number) {
    const out: Copy[] = [], r = this.hifi.reach;
    const cuts = this.hifi.cuts;
    for (const m of this.models) if (m.merged) for (const s of m.list) {
      const c: Copy = { of: m.merged, id: m.fx.id, s, margins: m.fx.kit ?? m.fx.board, box: boxed(m, s), cast: m.shadow && casts(s.fx, Math.hypot(s.x - x, s.z - z) / r), color: (i) => tintFor(m.parts[i], s) };
      const left = cuts ? trimCopy(c, cuts) : c;
      if (left) out.push(left);
    }
    this.merger!.show(out);
  }

  private clip(m: Model, p: Part): Spot[] {
    const cuts = this.hifi.cuts!, M = m.fx.kit ?? m.fx.board;
    if (M?.border) return m.list;
    const cast = m.shadow && !(m.fx.scope.hifi && p.mat.transparent), now = new Set(m.list);
    p.clipped?.forEach((im, s) => { if (im && !now.has(s)) im.visible = false; });
    return m.list.filter((s) => {
      let im = p.clipped?.get(s);
      if (im === undefined) {
        const b = boxed(m, s);
        if (!cuts.some((c) => c.touches([b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]))) return true;
        const at = new THREE.Matrix4().compose(P.set(s.x, s.y, s.z), Q.setFromAxisAngle(UP, s.yaw), S.fromArray(s.scale)).multiply(p.local);
        const r = cutGeometry(p.geo, cuts, { matrix: at, final: true });
        im = r && new THREE.InstancedMesh(r.geometry, p.mat, 1);
        (p.clipped ??= new Map()).set(s, im);
        if (im) {
          im.name = `signage-fixture-${m.fx.id}`; im.receiveShadow = true; im.castShadow = cast;
          if (m.fx.scope.hifi && p.mat.transparent) im.renderOrder = 1;
          im.matrixAutoUpdate = false; im.setMatrixAt(0, at);
          if (p.tint) im.setColorAt(0, tintFor(p, s)!);
          im.computeBoundingSphere(); im.computeBoundingBox();
          this.group.add(im);
        }
      }
      if (!im) return true;
      im.visible = im.geometry.index!.count > 0;
      return false;
    });
  }

  private fill(m: Model) {
    for (const p of m.parts) {
      const list = this.hifi.cuts ? this.clip(m, p) : m.list;
      if (p.mesh && p.mesh.instanceMatrix.count < list.length) this.unmesh(p);
      if (!list.length) { if (p.mesh) p.mesh.visible = false; continue; }
      if (!p.mesh) {
        const count = Math.max(4, list.length * 2), sl = (m.fx.kit ?? m.fx.board)?.border ? sliceGeometry(p.geo, count) : undefined;
        p.slice = sl?.buf;
        p.mesh = new THREE.InstancedMesh(sl?.out ?? p.geo, p.mat, count);
        p.mesh.name = `signage-fixture-${m.fx.id}`; p.mesh.receiveShadow = true; p.mesh.castShadow = m.shadow && !(m.fx.scope.hifi && p.mat.transparent);
        if (m.fx.scope.hifi && p.mat.transparent) p.mesh.renderOrder = 1;
        p.mesh.matrixAutoUpdate = false;
        this.group.add(p.mesh);
      }
      const im = p.mesh;
      list.forEach((s, i) => {
        AT.compose(P.set(s.x, s.y, s.z), Q.setFromAxisAngle(UP, s.yaw), S.fromArray(s.scale));
        im.setMatrixAt(i, OUT.multiplyMatrices(AT, p.local));
        if (p.slice) sliceData(p.slice.array as Float32Array, i, (m.fx.kit ?? m.fx.board)!, s.scale, s.yaw, s.slide);
        if (p.tint) {
          im.setColorAt(i, tintFor(p, s)!);
        }
      });
      im.visible = true; im.count = list.length; im.instanceMatrix.needsUpdate = true;
      if (p.slice) p.slice.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere(); im.computeBoundingBox();
    }
  }
}
