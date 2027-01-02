import { markRows } from '../../core/gpu-upload.ts';
import * as THREE from 'three/webgpu';
import { attribute, uniform } from 'three/tsl';
import { makeRng } from '../../core/load.ts';
import { stillCranks } from './animseat/still.ts';
import { bakeApart, type playerRows } from './climb/motion/clips.ts';
import { bakeClips, rideClip, type Baked, type Clip } from './anims.ts';
import type { Model, Piece, Wardrobe } from './authored.ts';
import type { Anim, Appearance, RideFit } from './api.ts';
import type { Body } from './body.ts';
import { Cabins } from './cabinfit/occupant.ts';
import { kitLevel } from './kit/assemble.ts';
import { joinBatchLook } from './kit/batch-look.ts';
import { batchLookFor, familyOf, shapeCode, writeKit } from './kit/look.ts';
import { KitFallback } from './kit/fallback.ts';
import { wornParts, type KitLook } from './kit/format.ts';
import { packSkin } from './lanes/draw/skinpack.ts';
import { packPose } from './climb/pose/index.ts';
import { packShared } from './climb/shade/pack.ts';
import { STYLE, bit, type Look } from './looks.ts';
import { makeDetail } from './detail/index.ts';
import { readyCrowd, readyMesh } from './hillclimb/fzdrive-body.ts';
import { laidOut } from './hillclimb/fzdrive-body-pack.ts';
import { drawnPeople } from './hillclimb/mem-folk.ts';
import { ROW, floatTex, makeAuthoredMaterial, makeCasterMaterial, makeMaterial, makeShadowMaterial, makeTables, type Tables } from './material.ts';
import { Shape, buildMesh, type MeshData } from './mesh.ts';
import { Animator, type ClipSet } from './motion.ts';
import { HandItems } from './held.ts';
import { paradeHeld } from './climb/parade/holds.ts';
import { drawParade } from './climb/parade/items.ts';
import { makeProxy, proxyOf } from './impostor.ts';
import { shapeGender, type Gender } from './gender/index.ts';
import { madeOf, standInFor } from './identity/drawn.ts';
import { softEdged } from './spec-shading.ts';
import { edgePass } from './climb/playershade/passes.ts';
import { casterGeometry, enroll } from './climb/player/thrift.ts';
import { TINT_ROW } from './tint.ts';
import { keepGreets, mixGreets } from './animcrowd/greetrows.ts';
import { coverRow, passCover } from './animcrowd/rainpose.ts';
import type { Stature } from './identity/cabin.ts';
import { Hero, PLAYER, type Guise } from './identity/hero.ts';
import { Identities, type Form, type Identity } from './identity/identities.ts';
import type { Lineup, Spot } from './crowds/lineup.ts';
import { wearSkirt } from './animdeform/modest.ts';
import { wearsSkirt } from './animdeform/skirts.ts';
import type { Post } from './posts.ts';
import { NB, mixRow, type Rig } from './rig.ts';
import { SWAP_W, swapCode, swapMesh } from './swap.ts';
import { WornLayers, carryWorn, wornOf, type Worn } from './lanes/memory/worn.ts';

const CAPACITY = 2048;
export const LIVE_ROWS = 128;
const col = new THREE.Color();
export interface Drawable { geometry: THREE.BufferGeometry; material: THREE.Material }

function bound(g: THREE.BufferGeometry) {
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.9);
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-0.4, 0, -0.3), new THREE.Vector3(0.4, 1.8, 0.3));
  return g;
}
function toGeometry(d: MeshData): THREE.BufferGeometry {
  const ready = laidOut(d, () => bound(new THREE.BufferGeometry())); if (ready) return ready;
  const g = bound(new THREE.BufferGeometry());
  const layout: [string, number[], number][] = [['position', d.pos, 3], ['normal', d.nrm, 3], ['aSkin', d.skin, 4], ['aInfo', d.info, 4],
    ['aFem', d.fem, 3], ['aHeavy', d.heavy, 3], ['aCloth', d.cloth, 3], ['aMusc', d.musc, 3]];
  const stride = layout.reduce((s, l) => s + l[2], 0), count = d.pos.length / 3, arr = new Float32Array(count * stride), buf = new THREE.InterleavedBuffer(arr, stride);
  let off = 0;
  for (const [name, a, n] of layout) {
    for (let i = 0; i < count; i++) for (let c = 0; c < n; c++) arr[i * stride + off + c] = a[i * n + c];
    g.setAttribute(name, new THREE.InterleavedBufferAttribute(buf, n, off));
    off += n;
  }
  g.setIndex(d.index); g.userData.shared = true;
  return g;
}

export function casterOnly(mesh: THREE.Mesh, g: THREE.InstancedBufferGeometry, count: () => number) {
  mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = false; mesh.visible = false;
  g.instanceCount = 0;
  mesh.onBeforeShadow = () => { g.instanceCount = count(); };
  mesh.onAfterShadow = () => { g.instanceCount = 0; };
  wide(g);
}
export function wide(g: THREE.BufferGeometry) {
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-1e5, -1e5, -1e5), new THREE.Vector3(1e5, 1e5, 1e5)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
}

export interface Member { slot: number; anim: Animator; look: Look; model: Model | null; key: string | null; proxy: boolean;
  id?: Identity; guise?: Guise;
  open: boolean;
  awaited?: boolean;
  worn?: Worn;
  kit?: KitLook }

export class Roster {
  cabins: Cabins;
  items: HandItems; shape: Shape; clips: ClipSet; tables: Tables; wardrobe: Wardrobe;
  poses: Float32Array;
  liveRows = 0;
  get joints() { return this.tables.body.meta.joints; }
  private solo: Tables; private rig: Rig;
  data = new Float32Array(CAPACITY * ROW * 4);
  detail = makeDetail(this.data, ROW * 4, LIVE_ROWS);
  livePoses = this.detail?.live ?? new Float32Array(LIVE_ROWS * NB * 8);
  private meshes: MeshData[] = [];
  private addClip: (c: Clip) => Baked | null;
  private fits = new Map<string, Baked | null>();
  private cache = new Map<string, Drawable[]>();
  private free: number[] = [];
  private next = 0;
  private dirty = true;
  private live = new Map<string, Animator>();
  private slot = uniform(0).onObjectUpdate(({ object }) => (object?.userData.slot as number) ?? 0);
  private inst = attribute('aSlot', 'float');

  constructor(body: Body, rig: Rig, clips: Clip[], wardrobe: Wardrobe, items = new HandItems(), player?: ReturnType<typeof playerRows> | null) {
    this.cabins = new Cabins(body, () => this.mesh(1));
    this.items = items; this.shape = new Shape(body); this.wardrobe = wardrobe; this.rig = rig;
    const baked = bakeClips(rig, clips, 25 * 12);
    this.addClip = baked.add;
    this.clips = baked.set;
    this.poses = bakeApart(player, baked.set, rig, baked.data, baked.rows);
    this.tables = makeTables(body, this.poses === baked.data ? baked.data : this.poses.subarray(0, baked.data.length), baked.rows, this.data);
    joinBatchLook(batchLookFor(body.meta.joints));
    keepGreets(this.poses, baked.set.clips, rig);
    for (let i = 3; i < this.livePoses.length; i += 8) this.livePoses[i] = 1;
    const d = this.detail;
    this.solo = { ...this.tables, poses: d ? floatTex(d.table, NB * 2, d.rows) : floatTex(this.livePoses, NB * 2, LIVE_ROWS), live: true, blocks: d ? LIVE_ROWS : undefined };
  }

  liveRow(m: Member) {
    const row = Math.min(this.liveRows++, LIVE_ROWS - 1);
    this.data[m.slot * ROW * 4 + 4] = row;
    return row;
  }
  mixLive(m: Member, row: number, a: { rowA: number; rowB: number; mix: number } = m.anim) { if (!mixGreets(this.poses, a.rowA, a.rowB, a.mix, this.livePoses, row)) mixRow(this.poses, a.rowA, a.rowB, a.mix, this.livePoses, row); coverRow(m.anim, this.livePoses, row * NB * 8, true); }

  fitted(anim: Anim, fit: RideFit): Baked | null {
    const cm = (p?: readonly number[]) => p?.map((v) => Math.round(v * 100)).join();
    const key = `${anim}|${cm(fit.hand)}|${cm(fit.crank)}|${cm(fit.foot)}|${Math.round((fit.crankRadius ?? 0) * 100)}${fit.still ? '|still' : ''}`;
    if (!this.fits.has(key)) {
      const ok = [fit.hand, fit.crank ?? [0, 0, 0], fit.foot ?? [0, 0, 0]].every((p) => p.length === 3 && p.every((v) => Math.abs(v) < 2));
      const b = ok ? this.addClip(stillCranks(rideClip(fit, anim === 'ride_stand'), fit)) : null;
      if (b) this.tables.poses.needsUpdate = true;
      this.fits.set(key, b);
    }
    return this.fits.get(key)!;
  }

  readonly people = new Identities(this);
  readonly hero = new Hero(this, this.people);

  create(a: Appearance, seed: number, reuse?: Member): Member | null {
    if (reuse?.guise || (!reuse && Hero.wants(a)) || (reuse && a.outfit === 'player' && Hero.wants(a))) {
      const g = reuse?.guise ? this.hero.change(reuse.guise, a) : this.hero.enter(a, seed);
      const key = a.seed === undefined ? null : `${g.who.seed}:${g.form.look.outfit}`;
      const m = this.member(g.form, key ?? reuse?.key ?? null, makeRng(g.who.seed, 'motion')(), false, reuse);
      if (m) m.guise = g;
      return m;
    }
    const i = reuse?.id ? this.people.change(reuse.id, a) : this.people.find(a, () => seed);
    const stays = reuse && ((a.seed === undefined && a.identity === undefined) || i === reuse.id) && i.who === reuse.id?.who;
    const m = this.wearer(i, reuse, stays ? reuse.anim : undefined);
    if (m && (m.worn = wornOf(a))) this.layers ??= new WornLayers(this, this.solo, this.slot);
    return m;
  }
  private wearer(i: Identity, reuse?: Member, kept?: Animator) {
    const m = this.member(i.form, i.key, i.r, true, reuse, kept);
    if (m) { m.id = i; m.open = this.people.expected(i); this.people.hold(i); }
    return m;
  }
  appearanceOf(m: Member): Appearance { return m.id ? carryWorn(this.people.slip(m.id), m) : m.guise ? this.hero.slipOf(m.guise) : this.hero.slip(); }
  private mend(m: Member) {
    if (!m.proxy || !m.model || (this.rowGender(m.slot) === 'female') === m.look.female) return m;
    const o = m.slot * ROW * 4, row = this.data.slice(o + 12, o + ROW * 4);
    this.dress(m.slot, standInFor(m.look, proxyOf(m.model, m.kit)));
    this.data.set(row.subarray(8), o + 20);
    return m;
  }
  genderOf(m: Member): Gender { return m.id ? this.people.genderOf(m.id.asked) : m.guise?.gender ?? (m.look.female ? 'female' : 'male'); }
  rowGender(slot: number): Gender { return shapeGender(this.data[slot * ROW * 4 + 8]); }
  layers: WornLayers | null = null;
  stale(m: Member) { return this.hero.stale(m.guise); }
  follow(m: Member): Member {
    const g = this.hero.change(m.guise!, { identity: PLAYER });
    return this.again(m, this.member(g.form, m.key, makeRng(g.who.seed, 'motion')(), false, m)!, g);
  }
  private again(was: Member, next: Member, g?: Guise) {
    if (g) next.guise = g;
    if (was.worn) next.worn = was.worn;
    next.anim.adopt(was.anim, false); passCover(was.anim, next.anim); wearSkirt(next.anim, wearsSkirt(next.model, next.model?.kit && wornParts(next.model.kit, next.kit?.parts))); next.anim.update(0);
    return next;
  }

  private member({ look, model, scale, tints, kit }: Form, key: string | null, r: number, lively: boolean, reuse?: Member, kept?: Animator): Member | null {
    const slot = reuse?.slot ?? this.free.pop() ?? (this.next < CAPACITY ? this.next++ : -1);
    if (slot < 0) return null;
    if (reuse) { this.park(reuse); this.lineup?.drop(slot); this.people.leave(slot); if (reuse.id) this.people.drop(reuse.id); }
    const anim = kept ?? new Animator(this.clips, r, lively);
    anim.scale = scale;
    if (model?.summons?.waiting) void model.summons.call();
    if (model && model.proxy === undefined && model.lods.has(model.far)) model.proxy = makeProxy(model, this.rig);
    const before = key ? this.live.get(key) : undefined;
    if (before && before !== reuse?.anim) anim.adopt(before);
    wearSkirt(anim, wearsSkirt(model, model?.kit && wornParts(model.kit, kit?.parts)));
    if (key) this.live.set(key, anim);
    this.place(slot, 0, 0, 0, 0);
    const proxy = !!model?.proxy && !look.parts;
    this.dress(slot, proxy ? { ...look, ...proxyOf(model!, kit) } : look);
    if (model?.kit) writeKit(this.data, slot * ROW * 4, familyOf(model.kit), kit);
    else if (model?.tint) for (const c of model.tint.channels) { col.set(tints[c.garment] ?? c.base); col.toArray(this.data, slot * ROW * 4 + TINT_ROW[c.garment] * 4); }
    return { slot, anim, look, model, key, proxy, open: false, ...(kit && model?.kit && { kit }), ...(model?.summons && model.summons.state !== 'here' && { awaited: true }) };
  }
  arrived(m: Member): Member {
    const model = m.model!, who = (m.id ?? m.guise)!;
    if (model.summons!.waiting) return m;
    m.awaited = false;
    if (model.summons!.state === 'lost') {
      if (m.id) { this.people.forsake(m.id); return this.again(m, this.wearer(m.id, m)!); }
      const g = m.guise!;
      this.hero.forsake(g);
      return this.again(m, this.member(g.form, m.key, makeRng(g.who.seed, 'motion')(), false, m)!, g);
    }
    m.anim.scale = who.form.scale;
    m.anim.update(0);
    wearSkirt(m.anim, wearsSkirt(model));
    if (model.proxy === undefined) model.proxy = makeProxy(model, this.rig);
    m.proxy = !!model.proxy && !m.look.parts;
    if (m.proxy) {
      this.dress(m.slot, { ...m.look, ...model.proxy });
      const tints = who.form.tints;
      if (model.tint) for (const c of model.tint.channels) { col.set(tints[c.garment] ?? c.base); col.toArray(this.data, m.slot * ROW * 4 + TINT_ROW[c.garment] * 4); }
    }
    return m;
  }
  posts: ((x: number, z: number, anim: string, body?: THREE.Object3D) => Post) | null = null;
  cab?: (kind: string) => Post;
  stature: Stature | null = null;
  lineup: Lineup | null = null;
  uncast(m: Member) { return m.open && m.id?.waits !== 'post' && m.id?.asked.outfit !== 'staff' && !!this.lineup; }
  defer(m: Member, cast: () => void) { this.lineup!.defer(m.id!.asked, m.id!.key, cast, !m.id!.waits); }
  appear(m: Member, x: number, z: number, spot: () => Spot | null, body?: THREE.Object3D): Member {
    const i = m.id!; m.open = false;
    this.people.appear(i, m.slot, x, z, m.anim.anim, body, spot);
    if (i.form.model === m.model && i.form.look.female === m.look.female && (!m.model?.kit || i.form.kit === m.kit)) return m;
    const next = this.again(m, this.wearer(i, m)!);
    next.open = false;
    if (i.asked.outfit !== 'staff' && next.model) this.lineup?.join(next.slot, i.key, next.model, spot, next.kit);
    this.people.staffed(i, next.slot, spot);
    return next;
  }
  fix(m: Member) { if (m.id) this.people.fix(m.id); }
  private park(m: Member) {
    if (this.live.size > 600) for (const k of [...this.live.keys()].slice(0, 200)) this.live.delete(k);
    if (m.key) { this.live.delete(m.key); this.live.set(m.key, m.anim); }
  }
  release(m: Member) { this.park(m); this.lineup?.drop(m.slot); this.people.leave(m.slot); if (m.id) this.people.drop(m.id); this.free.push(m.slot); }

  private place(s: number, x: number, y: number, z: number, yaw: number) { const o = s * ROW * 4, d = this.data; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = yaw; this.dirty = true; }
  pose(m: Member, x = 0, y = 0, z = 0, yaw = 0) {
    const o = m.slot * ROW * 4, d = this.data, a = m.anim;
    this.place(m.slot, x, y + a.pivot * (1 - a.size), z, yaw);
    d[o + 4] = a.rowA; d[o + 5] = a.rowB; d[o + 6] = a.mix; d[o + 7] = a.size;
    this.dirty = true;
  }
  flush() {
    if (this.liveRows) {
      markRows(this.solo.poses, 0, Math.min(this.liveRows, LIVE_ROWS)); this.liveRows = 0;
      const d = this.detail;
      if (d && d.used > LIVE_ROWS) markRows(this.solo.poses, LIVE_ROWS, d.used);
    }
    if (this.dirty) { markRows(this.tables.people, 0, Math.ceil((this.next * ROW) / this.tables.people.image.width), true); this.dirty = false; }
  }

  private dress(s: number, L: Look) {
    const d = this.data, o = s * ROW * 4;
    const put = (i: number, a: number, b: number, c: number, w: number) => { d[o + i * 4] = a; d[o + i * 4 + 1] = b; d[o + i * 4 + 2] = c; d[o + i * 4 + 3] = w; };
    const tint = (i: number, c: string, w: number) => { col.set(c); put(i, col.r, col.g, col.b, w); };
    const dip = L.style === STYLE.jersey ? 0.06 : L.style === STYLE.button || L.style === STYLE.polo ? 0.045 : L.female ? 0.04 : 0.028;
    put(2, L.fem, L.weight * 1.5, L.muscle, L.face + Math.min(L.faceW, 1.9) / 2);
    put(3, L.sleeve, L.legs > 0.95 ? 1.01 : L.legs, L.hem, L.loose);
    put(4, dip, L.parts, swapCode(L.parts), L.variant < 0.5 ? 1 : 0);
    tint(5, L.skin, L.female ? 0.85 : 0.45); tint(6, L.hair, L.beard); tint(7, L.shirt, L.style); tint(8, L.pants, L.denim);
    tint(9, L.accent, L.print); tint(10, L.shoes, L.backPrint); tint(11, L.pack, L.eye);
    this.dirty = true;
  }

  vary = 0;
  lean: (() => MeshData) | null = null;
  mesh(lod: number) { return (this.meshes[lod] ??= readyMesh(lod) ?? buildMesh(this.shape, lod)); }
  private once(k: string, f: () => Drawable[]) { let v = this.cache.get(k); if (!v) this.cache.set(k, (v = f())); return v; }

  private fallbacks = new Map<Model, KitFallback | null>();
  kitBatch(m: Model) {
    let f = this.fallbacks.get(m);
    if (f === undefined) this.fallbacks.set(m, (f = KitFallback.of(m, this.tables, this.inst, CAPACITY)));
    return f;
  }
  batch(lod: number, model: Model | null): Drawable[] {
    if (model?.kit) { const f = this.kitBatch(model); return f ? [f.drawable] : []; }
    if (model) return this.once(`c:${model.id}`, () => model.lods.get(model.far)!.map((p) => ({ geometry: p.geometry, material: makeAuthoredMaterial(this.tables, this.inst, p.material, 2, model.tint && p.mask ? { of: model.tint, mask: p.mask } : undefined) })));
    return this.once(`c:${lod}`, () => {
      const s = readyCrowd(lod) ?? swapMesh(lod === 3 ? this.lean!() : lod ? this.mesh(lod) : buildMesh(this.shape, 0, false));
      return [{ geometry: toGeometry(s.mesh), material: makeMaterial(this.tables, this.inst, { detail: lod === 0 || lod === 3, swap: floatTex(s.table, SWAP_W, s.height) }) }];
    });
  }
  single(parts: number, lod: number, propsOnly = false): Drawable {
    const [{ geometry: src, material }] = this.once(`s:${lod}`, () => [{ geometry: toGeometry(this.mesh(lod)), material: makeMaterial(this.solo, this.slot, { detail: !lod }) }]);
    const d = this.mesh(lod), keep = parts, idx: number[] = [];
    for (const p of d.parts) if (p.part ? keep & (1 << (p.part - 1)) : !propsOnly) for (let i = p.start; i < p.start + p.count; i++) idx.push(d.index[i]);
    const g = bound(new THREE.BufferGeometry());
    for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);
    g.setIndex(idx);
    return { geometry: g, material };
  }
  singleModel(m: Model, level: number, pieces: Piece[]) {
    return this.once(`s:${m.id}:${level}`, () => {
      const list = pieces.map((p) => ({ geometry: p.geometry, material: makeAuthoredMaterial(this.solo, this.slot, p.material, 4, m.tint && p.mask ? { of: m.tint, mask: p.mask } : undefined, p.geometry) }));
      if (m.role === 'player') for (const p of pieces) if (softEdged(p.geometry, p.material, true)) list.push({ geometry: edgePass(p.geometry, p.material.map), material: makeAuthoredMaterial(this.solo, this.slot, p.material, 4, undefined, p.geometry, true) });
      for (const p of pieces) { packShared(p.geometry); packPose(p.geometry); packSkin(p.geometry); }
      enroll(m, level, list, () => this.caster(m));
      drawnPeople(pieces);
      return list;
    });
  }
  wornModel(who: Member, level: number, pieces: Piece[]): Drawable[] {
    const kit = kitLevel(pieces), list = madeOf(this.singleModel(who.model!, level, kit?.all ?? pieces), who.model!, pieces);
    if (!kit) return list;
    const a = kit.wear(who.kit?.parts);
    let d = this.worn.get(a);
    if (!d || d[0].material !== this.kitMaterial(list, kit.all[a.from[0]])) this.worn.set(a, (d = a.pieces.map((p, i) => ({ geometry: p.geometry, material: this.kitMaterial(list, kit.all[a.from[i]]) }))));
    return madeOf(d, who.model!, pieces);
  }
  private worn = new WeakMap<object, Drawable[]>();
  private spare = new WeakMap<Drawable[], Map<Piece, THREE.Material>>();
  private kitMaterial(list: Drawable[], p: Piece) {
    const had = list.find((q) => q.geometry === p.geometry);
    if (had) return had.material;
    let more = this.spare.get(list);
    if (!more) this.spare.set(list, (more = new Map()));
    let mat = more.get(p);
    if (!mat) {
      more.set(p, (mat = makeAuthoredMaterial(this.solo, this.slot, p.material, 4, undefined, p.geometry)));
      packPose(p.geometry); packSkin(p.geometry);
    }
    return mat;
  }
  caster(m: Model): Drawable | null {
    const pieces = m.lods.get(m.levels[1]);
    if (!pieces) { if (!this.fetching.has(m)) { this.fetching.add(m); void m.load(m.levels[1]); } return null; }
    return this.once(`k:${m.id}`, () => {
      const geometry = casterGeometry(pieces);
      return geometry ? [{ geometry, material: (this.casting ??= makeCasterMaterial(this.solo, this.slot)) }] : [];
    })[0] ?? null;
  }
  private casting?: THREE.Material;
  private fetching = new WeakSet<Model>();
  held(m: Member, crowd: boolean) {
    const h = m.anim.held, parade = paradeHeld(h);
    if (parade) return drawParade(parade, this.rig, crowd, (src, many) => makeAuthoredMaterial(many ? this.tables : this.solo, many ? this.inst : this.slot, src, 4));
    const item = h && this.items.get(h, this.rig);
    if (!item) return null;
    return { key: 'h:' + item.key, list: this.once(`${crowd ? 'c' : 's'}h:${item.key}`, () => item.pieces.map((p) => ({ geometry: p.geometry, material: makeAuthoredMaterial(crowd ? this.tables : this.solo, crowd ? this.inst : this.slot, p.material, 2) }))) };
  }
  unload(m: Model, level: number) {
    const k = `s:${m.id}:${level}`, list = this.cache.get(k), pieces = m.lods.get(level);
    if (!list || !pieces || level === m.far) return;
    list.forEach((d) => d.material.dispose()); this.cache.delete(k);
    for (const { geometry, material: s, mask } of kitLevel(pieces)?.all ?? pieces) { geometry.dispose(); for (const t of [s.map, s.normalMap, s.roughnessMap, s.metalnessMap, s.aoMap, s.emissiveMap, mask]) t?.dispose(); }
    m.lods.delete(level);
    this.wardrobe.images?.shed(pieces);
  }

  static {
    const P = Roster.prototype, member = P.member, arrived = P.arrived, single = P.singleModel, batch = P.batch;
    P.member = function (...a) {
      const m = member.apply(this, a);
      if (m) this.mend(m);
      return m;
    };
    P.arrived = function (...a) { return this.mend(arrived.apply(this, a)); };
    P.singleModel = function (...a) { return madeOf(single.apply(this, a), a[0], a[0].lods.get(a[1])); };
    P.batch = function (...a) { const list = batch.apply(this, a), m = a[1]; return m ? madeOf(list, m, m.lods.get(m.far)) : list; };
  }
  shadows(cap: number, lod: number) {
    const d = this.mesh(lod), kindOf = new Map([[0, 0], [bit('hairCrop'), 1], [bit('hairLong'), 2], [bit('backpack'), 3], [bit('skirt'), 4]]);
    const pos: number[] = [], bind: number[] = [], index: number[] = [], map = new Map<number, number>();
    for (const p of d.parts) {
      const kind = kindOf.get(p.part ? 1 << (p.part - 1) : 0);
      if (kind === undefined) continue;
      for (let i = p.start; i < p.start + p.count; i++) {
        const v = d.index[i];
        let k = map.get(v);
        if (k === undefined) {
          map.set(v, (k = pos.length / 3));
          for (let c = 0; c < 3; c++) pos.push(d.pos[v * 3 + c] + d.cloth[v * 3 + c] * 0.6 - d.nrm[v * 3 + c] * 0.008);
          bind.push(d.skin[v * 4], d.skin[v * 4 + 1], d.skin[v * 4 + 2], kind);
        }
        index.push(k);
      }
    }
    const g = new THREE.InstancedBufferGeometry(), place = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), who = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    place.setUsage(THREE.DynamicDrawUsage); who.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('aBind', new THREE.Float32BufferAttribute(bind, 4));
    g.setAttribute('aPlace', place); g.setAttribute('aWho', who); g.setIndex(index);
    const kits = this.wardrobe.models.some((m) => m.kit), data = this.data, mesh = new THREE.Mesh(g, makeShadowMaterial(this.solo, kits));
    const out = {
      mesh, n: 0,
      push(m: Member, at: THREE.Vector3, size: number, row: number, yaw: number) {
        if (out.n >= cap) return;
        const a = m.anim, parts = m.model ? proxyOf(m.model, m.kit)?.parts ?? (m.model.backpack ? bit('backpack') : 0) | bit(m.look.female ? 'hairLong' : 'hairCrop') : m.look.parts, pk = (m.look.parts | parts) & bit('backpack') ? 1 : 0;
        place.setXYZW(out.n, at.x, at.y + a.pivot * (1 - a.size) * size, at.z, yaw);
        who.setXYZW(out.n++, kits && m.model?.kit && shapeCode(data, m.slot * ROW * 4) > 0 ? row + 256 * (m.slot + 1) : row, a.size * size, parts & (bit('hairLong') | bit('hairBob') | bit('hairPony') | bit('hairBun')) ? 2 : 1, pk + (parts & (bit('skirt') | bit('coat')) ? 2 : 0));
      },
      done() { mesh.visible = out.n > 0; if (out.n) place.needsUpdate = who.needsUpdate = true; out.last = out.n; out.n = 0; },
      last: 0,
    };
    casterOnly(mesh, g, () => out.last);
    mesh.name = 'crowd';
    return out;
  }
}
