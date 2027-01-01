import * as THREE from 'three/webgpu';
import { wakeMatrix } from '../../../../core/matrices.ts';
import { aheadOf } from '../../../../core/prepare-ahead.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Character } from '../../api.ts';
import type { Model, Piece } from '../../authored.ts';
import { BLOCK } from '../../detail/joints.ts';
import { ROW } from '../../material.ts';
import { CHEST, HEAD, HIPS, JAW, NB, NECK, Rig, clav, fing, foot, fore, hand, shin, thigh, toe, upper } from '../../rig.ts';
import { LIVE_ROWS, type Member, type Roster } from '../../roster.ts';
import { dressAhead, loadedArms } from '../arms/index.ts';
import { linked } from '../arms/link.ts';
import { easeBody } from '../arms/sunlit.ts';
import type { Arms, Body, Frame, Outfit } from '../types.ts';
import { bake, pantsOf, type Baked, type Maps } from './cloth/bake.ts';
import { pixelsOf } from './read.ts';
import { Garments, type Legs } from './cloth/index.ts';
import { reliefReady, warmRelief } from './cloth/relief.ts';
import { CAP, ROWS, clothOf, cutBody, type Cut } from './cut.ts';
import { redress, still } from './deform.ts';
import { Probe } from './footing.ts';
import { gaze, readGaze } from './gaze.ts';
import { Guard, inSeat, lensClear, seated } from './guard.ts';
import { FOLD_BYTES, clothed } from './fabric.ts';
import { layer, slim, trim, tuck, type Cloth } from './tailor.ts';
import { FABRIC, makeDress, type Dress } from './dress.ts';
import { dyed, fromLook, fromSurvey, gather, isHair, keepsSleeves, survey, type Source, type Survey } from './outfit.ts';
import { Placer, wrap, type Plant, type Stance } from './place.ts';
import { Turning } from './turn.ts';

interface Figure extends Character { readonly tier?: { hero: number }; readonly member?: Member; readonly shown?: THREE.Object3D; readonly holder?: THREE.Object3D }

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const a = V(), b = V(), c = V(), d = V(), e = V(), qa = Q(), qb = Q(), qc = Q(),  m4 = new THREE.Matrix4(), m5 = new THREE.Matrix4(), toModel = new THREE.Matrix4(), placed = new THREE.Matrix4();
const bodyQ = Q();
const NONE = Q(), DOWN = new THREE.Vector3(0, -1, 0);
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (lo: number, hi: number, v: number) => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };

const DRAWS = 3;

interface Worn { of: THREE.Object3D; cuts: Cut[]; meshes: THREE.Mesh[]; front: Float32Array; own: boolean; legs: boolean; swings: boolean; hip: number[] | null }

const surveys = new WeakMap<Piece[], Survey | null>();
const asking = new WeakSet<Piece[]>();
const fitted = new WeakMap<Survey, Map<THREE.BufferGeometry, Cloth>>();
const fetched = new WeakSet<Model>();
const bakes = new WeakMap<Survey, Baked>();
const later = () => new Promise<void>((ok) => setTimeout(ok, 0));

function levelOf(m: Model, shown: THREE.Object3D | null | undefined): Piece[] | null {
  const g = (shown?.children[0] as THREE.Mesh | undefined)?.geometry;
  let best: Piece[] | null = null, low = Infinity;
  for (const [l, p] of m.lods) {
    if (g && p.some((q) => q.geometry === g || q.geometry.attributes.position === g.attributes.position)) return p;
    if (l < low) { low = l; best = p; }
  }
  return best;
}

export class OwnBody implements Body {
  object = new THREE.Group();
  private ctx: Ctx;
  private d: Dress = makeDress();
  private of: Member | null = null;
  private from: Piece[] | null = null;
  private version = 0;
  private worn: Worn | null = null;
  private rig: Rig | null = null;
  private placer = new Placer();
  private stance: Stance = { eye: V(), turn: 0, down: 0, clear: 0.2, mode: 'stand' };
  private show = false;
  private yaw = 0;
  private guard = new Guard();
  private probe = new Probe();
  private turning = new Turning();
  private plant: Plant = { k: 0, twist: 0, gather: 0, turn: new Float64Array(2), lift: new Float64Array(2), eye: V() };
  private stood = V();
  private tilt = 0; private fore = 0; private across = 0;
  private clear = true;
  private settled = -1;
  private walked = false;
  private held = 0;
  private fold = 1; private settling = 0;
  private steps = { turn: new Float64Array(2), lift: new Float64Array(2) };
  private stepping = -1; private stepped = 0; private faced = 0;
  private stride = 0;
  private frustum = new THREE.Frustum();
  private ball = new THREE.Sphere();
  private colors = [new THREE.Color(), new THREE.Color(), new THREE.Color()];
  private row = -1;
  private block = -1;
  private src: Rig | null = null;
  private early = false;
  private size = 1;
  seen = false;

  private cloth: Garments;
  private loose = 1;
  private legs: Legs | null = null;
  private baked: Baked | null = null;
  private tints: (THREE.Color | null)[] = [null, null, null];
  private tint = (i: number) => this.tints[i - 7] ?? null;

  constructor(ctx: Ctx) { this.ctx = ctx; this.cloth = new Garments(ctx.config?.quality ?? 'high'); this.object.name = 'firstperson-body'; this.object.matrixAutoUpdate = false; }

  prepare(ch: Character | null, R: Roster, arms: (female: boolean) => void) {
    this.want = arms;
    void warmRelief();
    if (ch) this.ready(ch, R);
    if (this.watch || typeof window === 'undefined') return;
    this.watch = setInterval(() => {
      const now = this.ctx.services.player?.character;
      if (now && !this.object.parent?.parent) try { this.ready(now, R); } catch (err) { console.warn('characters: first-person body', err); clearInterval(this.watch); }
    }, this.ctx.config.capture ? 500 : 1000);
  }
  private ahead: { of: Piece[]; grp: THREE.Group } | null = null;
  private rehearse(R: Roster) {
    this.rig ??= new Rig(R.joints); this.src ??= new Rig(R.joints);
    this.src.reset().fk();
    const st = this.stance; st.eye.set(0, 1.6, 0); st.mode = 'stand'; st.down = 1; st.clear = 0.16; st.turn = 0;
    for (let i = 0; i < 3; i++) this.placer.place(this.src, this.rig, st, this.worn!.front, 0.016);
    this.placer.reset();
  }
  private want?: (female: boolean) => void;
  private later: (() => void) | null = null;
  private watch: ReturnType<typeof setInterval> | 0 = 0;
  private ready(ch: Character, R: Roster) {
    const f = ch as Figure, m = f.member;
    if (!m || !f.shown) return;
    let shown: THREE.Object3D = f.shown;
    const model = m.model;
    if (model && model.role === 'player') {
      const level = model.levels[Math.min(f.tier?.hero ?? 0, model.levels.length - 1)], p = model.lods.get(level);
      if (!p) { if (!fetched.has(model)) { fetched.add(model); void model.load(level).then(() => this.later?.()); this.later = () => this.ready(ch, R); } return; }
      if (levelOf(model, shown) !== p || (shown.children[0] as THREE.Mesh).geometry !== p[0].geometry) {
        if (this.ahead?.of !== p) { const grp = new THREE.Group(); for (const d of R.singleModel(model, level, p)) grp.add(new THREE.Mesh(d.geometry, d.material)); this.ahead = { of: p, grp }; }
        shown = this.ahead.grp;
      }
    }
    this.read(m, shown, R);
    this.want?.(this.d.female);
    if (m.model && !(this.from && surveys.has(this.from))) { this.later = () => this.ready(ch, R); return; }
    dressAhead(this.d);
    const was = this.worn;
    this.wear(shown, m, R);
    if (this.worn !== was) this.rehearse(R);
    if (reliefReady()) this.clothe(m, R, R.data[m.slot * ROW * 4 + 7] || 1);
    if (this.worn !== was && !this.ctx.config.capture) aheadOf(this.ctx.renderer)?.prepare({ roots: [this.object], passes: ['view'], hidden: () => true, seconds: 5 });
  }

  outfit(f: Frame): Outfit {
    this.read(f.member, f.meshes, f.roster);
    return this.d;
  }

  private read(m: Member, shown: THREE.Object3D | null, R: Roster) {
    const model = m.model, pieces = model ? (m === this.of && shown === this.worn?.of ? this.from : levelOf(model, shown)) : null;
    const known = pieces ? surveys.get(pieces) : null;
    const stamp = known ? 1 : 0;
    if (m === this.of && pieces === this.from && stamp === this.stamp) return;
    this.of = m; this.from = pieces; this.stamp = stamp;
    const d = this.d;
    d.female = model?.female ?? m.look.female;
    this.legs = null; this.baked = null; this.tints.fill(null);
    if (!model) {
      fromLook(d, m.look); d.own = true;
      const L = m.look;
      if (L.legs > 0.3) this.legs = { cover: L.legs > 0.95 ? 1 : L.legs, color: new THREE.Color(L.pants), fabric: L.denim === 1 ? FABRIC.denim : L.denim === 2 ? FABRIC.nylon : FABRIC.jersey, loose: clamp((L.loose - 0.9) * 2, 0.2, 1) };
    }
    else {
      if (pieces && known === undefined) this.ask(pieces, model, R);
      let s = known ?? null;
      if (!s) for (const p of model.lods.values()) s ??= surveys.get(p) ?? null;
      const o = m.slot * ROW * 4, data = R.data;
      const row = (i: number) => this.colors[i - 7]?.setRGB(data[o + i * 4], data[o + i * 4 + 1], data[o + i * 4 + 2]) ?? null;
      if (s) {
        fromSurvey(d, s, model, m.look, row);
        d.own = true;
        for (let i = 0; i < 3; i++) this.tints[i] = row(7 + i);
        const B = (this.baked = bakes.get(s) ?? null), F = B?.leg;
        if (F) {
          const mid = F.sec[12 * 4 + 2];
          const color = dyed({ c: F.rgb, m: F.mask }, model.tint?.channels ?? [], row, new THREE.Color());
          const fabric = F.fabric === FABRIC.denim && color.r > color.b * 1.2 ? FABRIC.jersey : F.fabric;
          this.legs = { cover: F.cover, color, fabric, loose: clamp((mid - 0.055) / 0.03, 0.15, 0.9) };
        }
      } else {
        fromLook(d, { ...m.look, ...(model.proxy ?? {}), sleeve: model.proxy?.sleeve ?? 0.96, style: 0 });
        const ch = model.tint?.shirt;
        if (ch) d.cloth.copy(row(7 + ['top', 'bottom', 'outer'].indexOf(ch.garment))!);
        d.own = true;
      }
    }
    d.key = `${model?.id ?? 'made'}#${++this.version}`;
  }
  private stamp = 0;

  private ask(pieces: Piece[], model: Model, R: Roster) {
    if (asking.has(pieces)) return;
    asking.add(pieces);
    gather(pieces).then(async (src) => {
      const s = survey(src, R.joints, model.tags);
      const full = s.tailored && keepsSleeves(s);
      const fits = new Map<THREE.BufferGeometry, Cloth>();
      for (const q of src) { const c = clothOf(q.geometry); if (c) { c.col = s.fronts?.get(q.geometry) ?? null; fits.set(q.geometry, c); } }
      const all = [...fits.values()];
      if (full) { await later(); layer(all, R.joints); }
      await later();
      const maps = new Map<Source, Maps>();
      for (const q of src) if (q.color && !/skin|hand|head|face/i.test(q.material.name)) maps.set(q, { color: await pixelsOf(q.material.map, 2048), normal: await pixelsOf(q.material.normalMap, 1024) });
      await later();
      const baked = bake(src, R.joints, s.sleeve, s.skin, (g) => !!fits.get(g)?.outer, maps);
      bakes.set(s, baked);
      if (baked.leg) for (const q of src) { const c = fits.get(q.geometry); if (c && !c.outer) c.pants = pantsOf(q, baked.leg, R.joints) ?? undefined; }
      await later(); slim(all, R.joints); trim(all, R.joints); tuck(all, R.joints);
      for (const c of all) c.col = null;
      if (fits.size) fitted.set(s, fits);
      s.fronts = undefined;
      surveys.set(pieces, s);
    }).catch((err) => { console.warn('characters: first-person outfit', err); surveys.set(pieces, null); })
      .then(() => { const go = this.later; this.later = null; if (go && !this.object.parent?.parent) setTimeout(() => { try { go(); } catch (err) { console.warn('characters: first-person body', err); } }, 0); });
  }

  private strip() {
    if (!this.worn) return;
    for (const c of this.worn.cuts) c.dispose();
    for (const m of this.worn.meshes) if (m.material !== m.userData.of) (m.material as THREE.Material).dispose();
    this.object.clear(); this.worn = null;
  }

  private wear(shown: THREE.Object3D, m: Member, R: Roster) {
    const own = this.d.own, s = this.from ? surveys.get(this.from) : null;
    const W0 = this.worn;
    if (W0 && W0.own === own && W0.legs === !!this.legs && this.cutFor === !!s && !W0.cuts[0]?.gone) {
      if (W0.of === shown) return;
      const a0 = W0.of.children[0] as THREE.Mesh | undefined, b0 = shown.children[0] as THREE.Mesh | undefined;
      if (a0 && b0 && a0.geometry.attributes === b0.geometry.attributes && a0.material === b0.material && W0.of.children.length === shown.children.length) { W0.of = shown; return; }
    }
    this.strip(); this.cutFor = !!s;
    const cuts: Cut[] = [], src: THREE.Mesh[] = [], whole: THREE.BufferGeometry[] = [], seen = new Set<THREE.BufferGeometry>(), list: THREE.Mesh[] = [];
    const J = R.joints, ank = J[foot(0) * 3 + 1], hip = J[thigh(0) * 3 + 1], Lg = this.legs;
    const gone: [number, number] | undefined = Lg ? [Lg.cover > 0.9 ? ank - 0.02 : ank + (hip - ank) * (1 - Lg.cover) + 0.03, hip - 0.07] : undefined;
    const fits = s ? fitted.get(s) : undefined;
    for (const o of shown.children) {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) continue;
      const mat = mesh.material as THREE.Material;
      if (mat.transparent || (mesh.geometry as THREE.InstancedBufferGeometry).isInstancedBufferGeometry) continue;
      const piece = this.from?.find((p) => p.geometry === mesh.geometry || p.geometry.attributes === mesh.geometry.attributes);
      const g = piece?.geometry ?? mesh.geometry;
      if (seen.has(g)) continue;
      seen.add(g);
      if (isHair(g, piece?.material ?? mat) || (mat.alphaTest > 0 && !piece)) continue;
      if (piece && piece.material.alphaTest > 0 && !g.userData.surf) continue;
      list.push(mesh); whole.push(g);
    }
    list.forEach((mesh, i) => {
      const g = whole[i], fit = fits?.get(g);
      const cut = cutBody(g, R.joints, { sleeves: false, cap: Math.min(CAP, 0.15), tuck: true, fit, legs: fit?.outer ? undefined : gone, legKind: this.baked?.leg?.kind });
      if (!cut) return;
      cuts.push(cut); src.push(mesh);
    });
    const order = cuts.map((_, i) => i).sort((i, j) => cuts[j].all - cuts[i].all);
    const keep = order.slice(0, DRAWS).filter((i, k) => k === 0 || cuts[i].all > cuts[order[0]].all * (k < DRAWS ? 0.03 : 0.15));
    for (const i of order) if (!keep.includes(i)) cuts[i].dispose();
    const front = new Float32Array(ROWS).fill(1), meshes: THREE.Mesh[] = [];
    for (const i of keep) {
      const mesh = new THREE.Mesh(cuts[i].geometry, easeBody(clothed(src[i].material as THREE.Material, cuts[i].geometry, R.joints), src[i].material as THREE.Material));
      mesh.userData.of = src[i].material;
      mesh.userData.slot = m.slot; mesh.receiveShadow = true; mesh.castShadow = false; mesh.frustumCulled = false; mesh.renderOrder = src[i].renderOrder;
      mesh.matrixAutoUpdate = false;
      for (let r = 0; r < ROWS; r++) front[r] = Math.min(front[r], cuts[i].front[r]);
      meshes.push(mesh); this.object.add(mesh);
    }
    this.worn = { of: shown, cuts: keep.map((i) => cuts[i]), meshes, front, own, legs: !!Lg, hip: keep.map((i) => cuts[i].hip).find((h) => !!h) ?? null, swings: !!this.from?.some((p) => p.material.userData?.anim) };
  }

  private clothe(m: Member, R: Roster, size: number, arms = loadedArms(this.d.female) as ReturnType<typeof linked>) {
    this.rig ??= new Rig(R.joints);
    const rig = this.rig, lower = Math.round(rig.len(shin(0), foot(0)) * size * 200) / 200, upper = rig.len(thigh(0), shin(0)) * size;
    this.cloth.dress(this.d, this.baked, this.legs, arms, lower, upper, size, Math.abs(rig.rest[thigh(1)].x) * size, m.model?.tint?.channels ?? [], this.tint, this.worn?.hip ?? null);
  }

  private cutFor = false;

  get bytes() { return this.worn ? this.worn.cuts.reduce((s, c) => s + c.bytes, FOLD_BYTES) + this.cloth.bytes : 0; }

  private lap = (t: number) => (this.legs ? this.cloth.lap(t) : 0);

  place(f: Frame) {
    f.lap = this.lap;
    this.src ??= new Rig(f.roster.joints);
    for (let i = 0; i < NB; i++) { this.src.world[i].copy(f.rig.world[i]); this.src.at[i].copy(f.rig.at[i]); }
    this.set(f);
    this.early = true;
    if (this.row < 0) return;
    const rig = this.rig!;
    for (let i = 0; i < NB; i++) { f.rig.world[i].copy(rig.world[i]); f.rig.at[i].copy(rig.at[i]); }
    f.toWorld.copy(placed);
  }

  pose(f: Frame, show: boolean) {
    if (!this.early) this.set(f);
    if (this.row < 0) return;
    this.show = show && this.clear && this.stance.lap !== 0 && this.inView(f, this.rig!, this.size);
    this.seen = this.show;
    const arms = linked(f.arms);
    if (arms) arms.tether = (this.stance.lap === undefined ? this.show : show) && this.d.sleeve > 0.08 ? 1 : 0;
  }

  private set(f: Frame) {
    const R = f.roster, m = f.member;
    this.rig ??= new Rig(R.joints);
    const rig = this.rig;
    this.early = false;
    if (!f.meshes) { this.object.visible = false; this.show = false; this.row = -1; return; }
    this.wear(f.meshes, m, R);
    const W = this.worn!;
    this.object.visible = true;

    const o = m.slot * ROW * 4, data = R.data;
    this.row = data[o + 4];
    const code = data[o + 6];
    this.block = code < 0 && R.detail ? LIVE_ROWS + (Math.floor(-code - 0.5) % 16) * BLOCK : -1;

    const size = (this.size = a.setFromMatrixColumn(f.toWorld, 1).length() || 1);

    const view = f.view;
    if (f.fresh && !(this.walked && (view === 'foot' || view === 'seat') && f.dt > 0)) { this.placer.reset(); this.guard.reset(); this.probe.reset(); this.turning.reset(); this.yaw = NaN; this.settled = -1; this.held = 0; }
    this.walked = view === 'foot' || view === 'seat';
    let mode: Stance['mode'] = view === 'drive' ? 'ride' : view === 'ride' ? 'astride' : 'stand';
    if (mode === 'stand') {
      const A = f.anim;
      const clip = A.cur?.clip.name ?? '', want = f.player.traversing ? 0 : seated(f.rig, A.shown, clip, A.crossing, view === 'seat');
      this.held = view === 'seat' || clip === 'sit_down' || clip === 'stand_up' ? 1 : Math.max(0, this.held - f.dt * 1.2);
      if (this.settled < 0) this.settled = want;
      else this.settled += clamp(want - this.settled, -f.dt * 3, f.dt * 3);
      if (this.settled > 0 || view === 'seat') mode = 'sit';
    }
    this.stance.settled = mode === 'sit' ? this.settled : undefined;
    this.stance.held = this.walked ? this.held : 0;
    this.stance.fold = this.walked ? this.folding(f) : 1;
    this.stance.steps = this.steps; this.stance.settling = this.walked ? this.settling : 0;

    toModel.copy(f.toWorld).invert();
    b.set(-Math.sin(f.yaw), 0, -Math.cos(f.yaw)).transformDirection(toModel);
    const turn = Math.atan2(-b.x, -b.z);
    placed.copy(f.toWorld);
    if (f.driver) this.aboard(f);
    const follow = mode === 'stand' ? 1 : mode === 'sit' ? 1 - this.settled : 0;
    const speed = Math.hypot(f.vel.x, f.vel.z), stride = smooth(0.4, 1.5, speed);
    const Tn = this.turning, Pl = this.plant;
    this.stance.plant = undefined;
    if (follow > 0) {
      const M = f.toWorld.elements, own = Math.atan2(M[8], M[10]);
      const free = mode !== 'stand' || view !== 'foot' || !f.player || f.player.grounded === false || f.player.traversing ? 1 : Math.max(this.held, smooth(0.1, 0.6, speed));
      const at = f.player?.position ?? f.eye;
      if (Number.isNaN(this.yaw) || Math.hypot(at.x - this.stood.x, at.z - this.stood.z) > 0.5 + speed * f.dt) Tn.reset();
      this.stood.set(at.x, at.y, at.z);
      Tn.update(f.yaw, free, f.dt);
      this.yaw = wrap(Tn.body - own);
      const h = f.rig.at[HIPS];
      Pl.k = f.fresh ? 1 - free : Pl.k + (1 - free - Pl.k) * (1 - Math.exp(-f.dt * 8));
      placed.multiply(m4.makeTranslation(h.x, 0, h.z)).multiply(m5.makeRotationY(this.yaw * follow)).multiply(m4.makeTranslation(-h.x, 0, -h.z));
      if (mode === 'stand' && f.player) {
        const E = placed.elements;
        E[12] += (at.x - E[12]) * Pl.k; E[14] += (at.z - E[14]) * Pl.k;
      }
      toModel.copy(placed).invert();
      if (mode === 'stand' && f.player) {
        const o = f.player.position, dx = f.eye.x - o.x, dz = f.eye.z - o.z, cs = Math.cos(f.yaw), sn = Math.sin(f.yaw);
        const fw = -(dx * sn + dz * cs), rt = dx * cs - dz * sn, k = f.fresh ? 1 : 1 - Math.exp(-f.dt * (Math.abs(f.pitch - this.tilt) > 0.002 ? 30 : 6));
        this.tilt = f.pitch;
        this.fore += (fw - this.fore) * k; this.across += (rt - this.across) * k;
        const c2 = Math.cos(Tn.body), s2 = Math.sin(Tn.body);
        Pl.eye.set(o.x - s2 * this.fore + c2 * this.across, f.eye.y, o.z - c2 * this.fore - s2 * this.across).applyMatrix4(toModel);
        Pl.twist = Tn.twist; Pl.gather = Tn.gather;
        for (let s = 0; s < 2; s++) { Pl.turn[s] = wrap(Tn.feet[s] - Tn.body); Pl.lift[s] = Tn.lift[s] / size; }
        this.stance.plant = Pl;
      }
    } else if (mode === 'sit') { this.yaw = 0; Tn.reset(); }
    placed.decompose(a, bodyQ, c);

    const st = this.stance;
    st.eye.copy(f.eye).applyMatrix4(toModel);
    st.turn = turn; st.mode = mode; st.down = smooth(0.2, 1.3, -f.pitch);

    this.stride = f.fresh ? stride : this.stride + clamp(stride - this.stride, -f.dt * 1.5, f.dt * 2);
    st.stride = smooth(0, 1, this.stride);
    st.clear = (Math.max(f.camera.near, 0.05) + 0.07) / size;
    st.lap = undefined;
    if (mode === 'ride') {
      if (!readGaze((f.player as { cam?: object }).cam)) {
        b.set(0, 0, -1).transformDirection(f.camera.matrixWorld).transformDirection(toModel);
        const down = Math.asin(clamp(-b.y, -1, 1));
        gaze.down = down - 0.22; gaze.edge = Math.min(down, 0.22) + (f.camera.fov * Math.PI) / 360;
      }
      st.lap = smooth(0.08, 0.4, gaze.down); st.edge = gaze.edge;
    }
    st.footing = undefined;
    const over = mode === 'stand' && !!f.player?.traversing;
    st.rim = -f.pitch + (f.camera.fov * Math.PI) / 360;
    if (mode === 'stand' && st.down > 0 && view === 'foot' && f.player) st.footing = this.probe.look(placed, f.player.position, size, f.ground, f.ctx?.physics, f.player.grounded !== false, f.dt);
    else this.probe.reset();
    this.placer.place(f.rig, rig, st, W.front, f.dt);
    const carried = mode === 'ride' || mode === 'astride';
    this.clear = this.guard.pass(over ? false : carried ? lensClear(rig, st.eye, st.clear * 0.85, 1.2, 0.8, mode === 'astride') : lensClear(rig, st.eye, st.clear * 0.85, 0.9, this.stance.settling ? 0.8 : 0.5) && (mode !== 'sit' || this.settled < 0.5 || inSeat(f.rig, st.eye, turn)), f.dt);
    if (mode === 'ride') { if (!f.ownShoulders) for (let s = 0; s < 2; s++) f.shoulders[s].set(st.eye.x + (s ? 0.18 : -0.18), st.eye.y - 0.24, st.eye.z + 0.06).applyMatrix4(placed); }
    else if (mode !== 'astride') for (let s = 0; s < 2; s++) f.shoulders[s].copy(rig.at[upper(s)]).applyMatrix4(placed);

    m4.makeTranslation(data[o], data[o + 1], data[o + 2]).multiply(m5.makeRotationY(data[o + 3])).multiply(m5.makeScale(data[o + 7] || 1, data[o + 7] || 1, data[o + 7] || 1)).invert();
    this.object.matrix.multiplyMatrices(placed, m4);
    this.object.matrixWorldNeedsUpdate = true; wakeMatrix(this.object);
  }

  private folding(f: Frame) {
    const A = f.anim, clip = A.cur?.clip.name ?? '', W = this.steps;
    const turned = wrap(f.yaw - this.faced); this.faced = f.yaw;
    if (f.view !== 'seat' || this.settled >= 1) {
      W.turn.fill(0); W.lift.fill(0); this.stepping = -1;
      if (f.view === 'seat' || this.settled >= 0.99) { this.fold = 1; this.settling = 0; }
      else if (this.settling > 0) { this.settling = Math.max(0, this.settling - f.dt * 3); this.fold = Math.min(1, this.fold + f.dt * 3); }
      return this.settling > 0 ? this.fold : 1;
    }
    const want = clip === 'sit_down' && A.crossing >= 0 ? clamp((A.crossing - 0.1) / 0.8, 0, 1) : this.settled > 0 || seated(f.rig, A.shown, clip, A.crossing, true) > 0 ? 1 : 0;
    if (this.settling <= 0) this.fold = want;
    this.settling = 1;
    this.fold += clamp(want - this.fold, -f.dt * 3, f.dt * 2.5);
    if (Math.abs(turned) < 1.2) for (let s = 0; s < 2; s++) W.turn[s] = clamp(W.turn[s] - turned, -0.25, 0.25);
    if (this.stepping < 0) {
      const s = Math.abs(W.turn[0]) > Math.abs(W.turn[1]) ? 0 : 1;
      if (Math.abs(W.turn[s]) > 0.06) { this.stepping = s; this.stepped = 0; }
    }
    if (this.stepping >= 0) {
      const s = this.stepping;
      this.stepped = Math.min(1, this.stepped + f.dt / 0.16);
      W.turn[s] *= 1 - Math.min(1, f.dt / (0.16 * (1 - this.stepped) + f.dt));
      W.lift[s] = Math.sin(Math.PI * this.stepped) * 0.04;
      if (this.stepped >= 1) { W.lift[s] = 0; this.stepping = -1; }
    }
    return this.fold;
  }

  private aboard(f: Frame) {
    const D = f.driver!, car = f.player.vehicle?.object;
    if (!car || !D.seat) return;
    const L = D.lean, [x, y, z] = D.seat;
    if (L) e.set(x - (y - 0.4) * L.roll, y + x * L.roll - z * L.pitch + L.heave, z + (y - 0.4) * L.pitch); else e.set(x, y, z);
    e.applyMatrix4(car.matrixWorld);
    if (!f.cabin?.space) {
      a.copy(f.rig.at[HIPS]).applyMatrix4(placed);
      b.subVectors(e, a);
      const far = b.length();
      if (far > 0.25 && far < 3) {
        c.set(0, 1, 0).transformDirection(car.matrixWorld);
        b.addScaledVector(c, 0.1);
        placed.elements[12] += b.x; placed.elements[13] += b.y; placed.elements[14] += b.z;
        toModel.copy(placed).invert();
      }
    }
  }

  private inView(f: Frame, rig: Rig, size: number) {
    const cam = f.camera;
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    this.frustum.setFromProjectionMatrix(m5.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
    const pad = this.seen ? 0.06 : 0;
    for (let i = 0; i < PROBES.length; i++) {
      const [bone, r] = PROBES[i];
      this.ball.center.copy(rig.at[bone]).applyMatrix4(placed); this.ball.radius = r * size + pad;
      if (this.frustum.intersectsSphere(this.ball)) return true;
    }
    return false;
  }

  follow(f: Frame, arms: Arms) {
    const W = this.worn, rig = this.rig, src = this.early ? this.src! : f.rig;
    this.early = false;
    const G = this.cloth.mesh;
    if (!W || this.row < 0 || !rig) { G.visible = false; return; }
    const L = linked(arms);
    this.clothe(f.member, f.roster, this.size, L);
    if (G.parent !== this.object.parent && this.object.parent) this.object.parent.add(G);
    const free = this.show && this.stance.mode !== 'ride' ? 0 : 1;
    this.loose += f.fresh ? free - this.loose : (free - this.loose) * (1 - Math.exp(-f.dt * 10));
    const join = this.show ? 1 : 0;
    this.cloth.joined += f.fresh ? join - this.cloth.joined : (join - this.cloth.joined) * (1 - Math.exp(-f.dt * 10));
    if (this.show) for (let s = 0; s < 2; s++) rig.at[upper(s)].subVectors(rig.rest[upper(s)], rig.rest[CHEST]).applyQuaternion(rig.world[CHEST]).add(rig.at[CHEST]);
    this.cloth.pose(f.eye, L && arms.object.visible ? L.limbs : null, rig, placed, bodyQ, this.show, f.dt, f.fresh, f.camera.matrixWorld, this.loose);
    let any = false;
    for (let i = 0; i < W.cuts.length; i++) {
      const mesh = W.meshes[i];
      mesh.visible = this.show;
      mesh.userData.slot = f.member.slot;
      if (mesh.visible) any = true;
    }
    if (!any) return;
    for (const i of [NECK, HEAD, JAW]) { rig.world[i].copy(rig.world[CHEST]); rig.at[i].subVectors(rig.rest[i], rig.rest[CHEST]).applyQuaternion(rig.world[CHEST]).add(rig.at[CHEST]); }
    for (let s = 0; s < 2; s++) {
      const u = upper(s), c0 = clav(s);
      rig.at[c0].subVectors(rig.rest[c0], rig.rest[CHEST]).applyQuaternion(rig.world[CHEST]).add(rig.at[CHEST]);
      rig.world[c0].copy(rig.world[CHEST]);
      rig.at[u].subVectors(rig.rest[u], rig.rest[c0]).applyQuaternion(rig.world[c0]).add(rig.at[c0]);
      rig.world[u].copy(rig.world[CHEST]);
      if (L && arms.object.visible) {
        a.copy(L.limbs[s].elbow).applyMatrix4(toModel).sub(rig.at[u]).normalize();
        b.subVectors(rig.rest[u + 1], rig.rest[u]).normalize().applyQuaternion(rig.world[CHEST]);
        if (a.lengthSq() > 0.5) {
          const turn = b.angleTo(a);
          qa.setFromUnitVectors(b, a);
          if (turn > 1.6) qa.slerp(NONE, 1 - 1.6 / turn);
          rig.world[u].premultiply(qa);
        }
      }
      for (let i = u + 1; i <= fing(s); i++) { rig.world[i].copy(rig.world[u]); rig.at[i].subVectors(rig.rest[i], rig.rest[i - 1]).applyQuaternion(rig.world[u]).add(rig.at[i - 1]); }
    }
    const R = f.roster;
    rig.write(R.livePoses, this.row * NB * 8);
    if (this.block >= 0 && R.detail) {
      const T = R.detail.table, o = this.block * NB * 8;
      const own = this.stance.mode === 'stand' ? this.stance.down * (1 - this.held) : 0;
      for (let i = 0; i < NB; i++) {
        if (i >= NECK && i < thigh(0)) continue;
        const k = o + i * 8;
        qa.fromArray(T, k); a.fromArray(T, k + 4);
        qb.copy(src.world[i]).invert();
        b.copy(src.rest[i]).applyQuaternion(src.world[i]).negate().add(src.at[i]);
        b.applyQuaternion(qb).negate();
        qc.multiplyQuaternions(qb, qa); c.copy(a).applyQuaternion(qb).add(b);
        if (own > 0 && i >= thigh(0)) { qc.slerp(NONE, own); c.multiplyScalar(1 - own); }
        d.copy(rig.rest[i]).applyQuaternion(rig.world[i]).negate().add(rig.at[i]);
        qc.premultiply(rig.world[i]); c.applyQuaternion(rig.world[i]).add(d);
        qc.toArray(kept, i * 8); c.toArray(kept, i * 8 + 4); kept[i * 8 + 7] = T[k + 7];
      }
      rig.write(T, o);
      for (let i = 0; i < NB; i++) if (i < NECK || i >= thigh(0)) for (let j = 0; j < 8; j++) T[o + i * 8 + j] = kept[i * 8 + j];
      redress(T, o, rig.rest);
      if (W.swings) still(T, o, 0.15);
    }
  }
  dispose() { if (this.watch) clearInterval(this.watch); this.strip(); this.cloth.dispose(); this.object.removeFromParent(); }
}

const kept = new Float32Array(NB * 8);
const PROBES: [number, number][] = [[CHEST, 0.2], [HIPS, 0.24], [shin(0), 0.16], [shin(1), 0.16], [foot(0), 0.16], [foot(1), 0.16], [toe(0), 0.12], [toe(1), 0.12]];

export const makeBody = (ctx: Ctx): Body => new OwnBody(ctx);
