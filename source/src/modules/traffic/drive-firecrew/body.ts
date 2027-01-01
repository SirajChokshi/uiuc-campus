import * as THREE from 'three/webgpu';
import { shapeGender, type Character } from '../../characters/api.ts';
import { bodyGender } from '../../vehicles/occupant.ts';
import type { Model, Piece } from '../../characters/authored.ts';
import type { Body } from '../../characters/body.ts';
import type { Skin } from '../../characters/cabinfit/hull.ts';
import type { Look } from '../../characters/looks.ts';
import type { Animator } from '../../characters/motion.ts';
import { NB, Rig, fing, hand } from '../../characters/rig.ts';
import { Fit, type Glove } from './fit.ts';

const PERSON = 48, ROW = NB * 8;

interface Member { slot: number; anim: Animator; look: Look; model: Model | null; id?: { id: string } }
interface Roster { joints: ArrayLike<number>; livePoses: Float32Array; liveRows: number; data: Float32Array; shape?: { b: Body; drape: { off: Float32Array; fem: Float32Array } } }
type Share = (c: unknown, d: number, at: THREE.Vector3, row: number, turn: number) => boolean;
type Sync = (d: number, at: THREE.Vector3, ...rest: unknown[]) => void;
interface Figure extends Character {
  member: Member; R: Roster; holder: THREE.Object3D; sync: Sync; share?: Share; owed?: number;
  live?: { rig: Rig; yaw: number } | null; posed?: boolean;
}

export interface Frame {
  rig: Rig;
  anim: Animator;
  local: THREE.Matrix4; world: THREE.Matrix4;
  size: number; turn: number; lift: number;
  dist: number; dt: number;
  table: Float32Array; at: number;
}

const figure = (c: Character | null | undefined): Figure | null => {
  const f = c as Figure | null | undefined;
  return f && f.R?.livePoses && f.R.data && f.R.joints && f.member?.anim && f.holder && typeof f.sync === 'function' ? f : null;
};
export const posable = (c: Character | null | undefined) => !!figure(c);
export const authored = (c: Character) => !!figure(c)?.member.model;
export const whoIs = (c: Character) => figure(c)?.member.id?.id ?? c.appearance?.identity ?? '';

const sc = new THREE.Vector3();

export class Follow {
  readonly body: Character;
  readonly frame: Frame;
  private f: Figure;
  private shape: (f: Frame) => boolean;
  private after: (f: Frame) => void;
  private done = false; private on = true;
  private sync: Sync; private share: Share | undefined;
  private mine: Sync; private early: Share | undefined;
  private own: { sync: boolean; share: boolean };

  constructor(c: Character, shape: (f: Frame) => boolean, after: (f: Frame) => void) {
    const f = (this.f = figure(c)!);
    this.body = c; this.shape = shape; this.after = after;
    this.frame = { rig: new Rig(f.R.joints), anim: f.member.anim, local: new THREE.Matrix4(), world: new THREE.Matrix4(), size: 1, turn: 0, lift: 0, dist: 0, dt: 0, table: f.R.livePoses, at: 0 };
    this.own = { sync: Object.hasOwn(f, 'sync'), share: Object.hasOwn(f, 'share') };
    const sync = (this.sync = f.sync), share = (this.share = f.share);
    if (typeof share === 'function') f.share = this.early = (C, d, at, row, turn) => { if (this.on) this.take(row, turn); return share.call(f, C, d, at, row, turn); };
    f.sync = this.mine = (d, at, ...rest) => {
      if (!this.on) return sync.call(f, d, at, ...rest);
      const F = this.frame, rows = f.R.liveRows;
      this.done = false; F.dist = d; F.dt = Math.min(Math.max(f.owed ?? 1 / 60, 0), 0.1);
      sync.call(f, d, at, ...rest);
      if (!f.holder.visible || f.R.liveRows === rows) { F.dist = -1; this.after(F); return; }
      if (!this.done) { const o = f.member.slot * PERSON; this.take(f.R.data[o + 4], f.R.data[o + 3]); }
      this.after(F);
    };
  }

  private take(row: number, turn: number) {
    const f = this.f, F = this.frame, o = f.member.slot * PERSON, D = f.R.data;
    this.done = true;
    F.anim = f.member.anim; F.table = f.R.livePoses; F.at = row * ROW;
    F.size = D[o + 7] > 0 ? D[o + 7] : 1; F.lift = D[o + 1]; F.turn = turn;
    F.local.makeRotationY(turn).scale(sc.setScalar(F.size)).setPosition(D[o], F.lift, D[o + 2]);
    F.world.multiplyMatrices(f.object.matrixWorld, F.local);
    F.rig.read(F.table, row);
    if (this.shape(F)) {
      F.rig.write(F.table, F.at);
      if (f.posed && f.live && Math.abs(f.live.yaw - turn) < 1e-4) f.live.rig.copy(F.rig);
    }
  }

  release() {
    this.on = false;
    const f = this.f as Figure & Record<string, unknown>;
    if (f.sync === this.mine) { if (this.own.sync) f.sync = this.sync; else delete (f as { sync?: Sync }).sync; }
    if (this.early && f.share === this.early) { if (this.own.share) f.share = this.share; else delete f.share; }
  }
}

export function madeSkin(b: Body, drape: { off: Float32Array; fem: Float32Array }, L: Pick<Look, 'fem' | 'weight' | 'muscle' | 'loose'>): Skin {
  const n = b.meta.count, s: Skin = { n, pos: new Float32Array(n * 3), bone: new Uint8Array(n * 4), w: new Float32Array(n * 4) };
  const [, heavy, thin, musc] = b.morphs, g = L.weight * 0.75, wr = b.meta.joints[hand(0) * 3 + 1];
  for (let i = 0; i < n; i++) {
    const bare = b.mask[i * 4] > 128 && b.pos[i * 3 + 1] < wr - 0.01;
    for (let c = 0; c < 3; c++) { const j = i * 3 + c; s.pos[j] = b.pos[j] + drape.fem[j] * L.fem + (heavy[j] - thin[j]) * g + musc[j] * L.muscle + (bare ? 0 : drape.off[j] * L.loose); }
    const w = b.skin[i * 3 + 2] / 255;
    s.bone[i * 4] = b.skin[i * 3]; s.w[i * 4] = w; s.bone[i * 4 + 1] = b.skin[i * 3 + 1]; s.w[i * 4 + 1] = 1 - w;
  }
  return s;
}

export function madeGloves(b: Body, s: Skin, lod = 0): Glove[] {
  const idx = b.lods[Math.min(lod, b.lods.length - 1)];
  return [0, 1].map((side) => {
    const G: Glove = { pos: [], nrm: [], bind: [], index: [] }, map = new Map<number, number>();
    const on = (i: number) => b.skin[i * 3] === hand(side) || b.skin[i * 3] === fing(side);
    for (let t = 0; t < idx.length; t += 3) {
      if (!on(idx[t]) || !on(idx[t + 1]) || !on(idx[t + 2])) continue;
      for (let k = 0; k < 3; k++) {
        const i = idx[t + k];
        let v = map.get(i);
        if (v === undefined) {
          map.set(i, (v = G.bind.length));
          G.pos.push(s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]); G.nrm.push(b.nrm[i * 3], b.nrm[i * 3 + 1], b.nrm[i * 3 + 2]);
          G.bind.push([s.bone[i * 4], s.w[i * 4], s.bone[i * 4 + 1], s.w[i * 4 + 1], 0, 0]);
        }
        G.index.push(v);
      }
    }
    return G;
  });
}

function wornSkin(pieces: readonly Piece[]): Skin | null {
  const list = pieces.filter((p) => p.geometry.attributes.aBones && p.geometry.attributes.aWeights && p.geometry.attributes.position);
  const n = list.reduce((t, p) => t + p.geometry.attributes.position.count, 0);
  if (n < 200 || n > 60000) return null;
  const s: Skin = { n, pos: new Float32Array(n * 3), bone: new Uint8Array(n * 4), w: new Float32Array(n * 4) };
  let o = 0;
  for (const { geometry: { attributes: A } } of list) for (let i = 0; i < A.position.count; i++, o++) {
    s.pos[o * 3] = A.position.getX(i); s.pos[o * 3 + 1] = A.position.getY(i); s.pos[o * 3 + 2] = A.position.getZ(i);
    for (let k = 0; k < 4; k++) { const b = A.aBones.getComponent(i, k); s.bone[o * 4 + k] = b < NB ? b : 0; s.w[o * 4 + k] = b < NB ? A.aWeights.getComponent(i, k) : 0; }
  }
  return s;
}

export function buildOf(c: Pick<Character, 'appearance' | 'gender' | 'drawnGenders'>, look: Pick<Look, 'fem' | 'weight' | 'muscle' | 'loose'>) {
  const g = bodyGender(c);
  if (!g || g === shapeGender(look.fem)) return look;
  return { fem: g === 'female' ? 0.97 : 0.05, weight: look.weight, muscle: look.muscle, loose: look.loose };
}

export function fitOf(c: Character): Fit {
  const f = figure(c)!, { model, look } = f.member, S = f.R.shape;
  try {
    if (model) return new Fit(model.kit ? null : wornSkin(model.lods.get(model.far) ?? []), f.R.joints);
    if (S?.b && S.drape) {
      const s = madeSkin(S.b, S.drape, buildOf(c, look)), F = new Fit(s, f.R.joints);
      F.gloves = madeGloves(S.b, s, 0);
      return F;
    }
  } catch (e) { console.warn('traffic: crew fit', e); }
  return new Fit(null, f.R.joints);
}
