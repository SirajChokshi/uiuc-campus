import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { markRows } from '../../../../core/gpu-upload.ts';
import type { Appearance } from '../../api.ts';
import { kitLevel } from '../../kit/assemble.ts';
import { alone } from '../../kit/outline.ts';
import { ROW, floatTex, makeAuthoredMaterial, type Tables } from '../../material.ts';
import type { Animator } from '../../motion.ts';
import type { Member, Roster } from '../../roster.ts';
import { CLOTHES, bodySkin, capeSteps, madeSkin } from './cape.ts';

export type Worn = NonNullable<Appearance['worn']>;
export const WORN_REACH = 60;
const BUDGET = 4;

const MANY = 64;

interface Fit { job: Generator<void, THREE.BufferGeometry> | null; geometry: THREE.BufferGeometry | null }
interface Herd { rows: Float32Array; table: THREE.DataTexture; mat: THREE.Material; list: THREE.Mesh[] }
interface Walker { m: Member; x: number; y: number; z: number; yaw: number; d: number; seen?: boolean }

export const wornOf = (a: { worn?: string } | undefined): Worn | undefined => (a?.worn === 'cape' ? 'cape' : undefined);
export function carryWorn(out: Appearance, a: { worn?: string } | undefined): Appearance {
  const w = wornOf(a);
  if (w) out.worn = w;
  return out;
}

export const seated = (a: Animator) => a.anim === 'sit' && a.cur.clip.name === 'sit' && !a.leaving && !a.layer;

const mesh = (g: THREE.BufferGeometry, mat: THREE.Material) => { const o = new THREE.Mesh(g, mat); o.name = 'cape'; o.receiveShadow = true; return o; };

export class WornLayers {
  private R: Roster; private solo: THREE.Material;
  private src = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
  private fits = new Map<string, Fit>();
  private known = new WeakMap<Member, Fit>();
  private since = -Infinity; private spent = 0;
  private herds = new Map<THREE.Object3D, Herd>();

  constructor(R: Roster, solo: Tables, slot: unknown) {
    this.R = R;
    this.solo = makeAuthoredMaterial(solo, slot, this.src, 4);
  }

  private fit(m: Member): Fit | null {
    const had = this.known.get(m);
    if (had) return had;
    const R = this.R, model = m.model, L = m.look;
    const fem = L.fem > 0.5 ? 1 : 0, weight = Math.ceil(L.weight * 2) / 2, muscle = L.muscle > 0.4 ? 1 : 0.4, parts = L.parts & CLOTHES;
    const level = model && (model.lods.get(model.far) ?? model.lods.values().next().value), kit = level && kitLevel(level)?.wear(m.kit?.parts);
    const id = model ? (kit ? `${model.id}|${kit.key}` : model.id) : `made|${parts}|${fem}|${weight}|${muscle}`;
    let f = this.fits.get(id);
    if (!f) {
      const clip = R.clips.clips.get('sit'), pieces = kit ? alone(kit) : level;
      if (!clip || (model && !pieces)) return null;
      const skin = pieces ? bodySkin(pieces) : madeSkin(R.mesh(1), { ...L, parts, fem, weight, muscle, loose: 1.2 });
      f = { job: skin.n > 100 ? capeSteps(skin, R.poses, clip.start, clip.frames, R.joints) : null, geometry: null };
      this.fits.set(id, f);
    }
    this.known.set(m, f);
    return f;
  }

  private of(m: Member) {
    if (!seated(m.anim)) return null;
    const f = this.fit(m);
    if (!f?.job) return f?.geometry ?? null;
    const t0 = performance.now();
    if (t0 - this.since > 12) { this.since = t0; this.spent = 0; }
    try {
      while (f.job && this.spent + performance.now() - t0 < BUDGET) {
        const r = f.job.next();
        if (r.done) { f.job = null; f.geometry = r.value; }
      }
    } catch (e) { f.job = null; console.warn('characters: worn layer', e); }
    this.spent += performance.now() - t0;
    return f.geometry;
  }

  one(m: Member, holder: THREE.Object3D, dist: number) {
    const g = dist < WORN_REACH ? this.of(m) : null;
    let o = holder.getObjectByName('cape') as THREE.Mesh | undefined;
    if (!g) { if (o) o.visible = false; return; }
    if (!o) { holder.add((o = mesh(g, this.solo))); o.updateMatrixWorld(true); }
    o.geometry = g; o.userData.slot = m.slot; o.visible = true;
  }

  private herd(parent: THREE.Object3D) {
    const width = this.R.tables.people.image.width, rows = new Float32Array(MANY * ROW * 4), table = floatTex(rows, width, (MANY * ROW) / width);
    const slot = uniform(0).onObjectUpdate(({ object }) => (object?.userData.slot as number) ?? 0);
    const h = { rows, table, mat: makeAuthoredMaterial({ ...this.R.tables, people: table }, slot, this.src, 4), list: [] };
    this.herds.set(parent, h);
    return h;
  }

  many(parent: THREE.Object3D, walkers: readonly Walker[]) {
    let h = this.herds.get(parent), n = 0;
    for (const w of walkers) {
      if (!w.m.worn || !w.seen || w.d >= WORN_REACH || n >= MANY) continue;
      const g = this.of(w.m);
      if (!g) continue;
      h ??= this.herd(parent);
      let o = h.list[n];
      if (!o) parent.add((o = h.list[n] = mesh(g, h.mat)));
      const a = w.m.anim, d = h.rows, i = n * ROW * 4;
      d[i + 1] = a.pivot * (1 - a.size); d[i + 4] = a.rowA; d[i + 5] = a.rowB; d[i + 6] = a.mix; d[i + 7] = a.size;
      o.geometry = g; o.userData.slot = n++; o.visible = true;
      o.position.set(w.x, w.y, w.z); o.rotation.y = w.yaw; o.updateMatrixWorld(true);
    }
    if (!h) return;
    if (n) markRows(h.table, 0, Math.ceil((n * ROW) / h.table.image.width));
    for (; n < h.list.length; n++) h.list[n].visible = false;
  }

  forget(parent: THREE.Object3D) {
    const h = this.herds.get(parent);
    if (h) { h.mat.dispose(); h.table.dispose(); this.herds.delete(parent); }
  }
}
