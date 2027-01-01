import * as THREE from 'three/webgpu';
import { shaderTrait } from '../../../core/seamless/uber.ts';
import type { Lamp, LampPool } from '../lamps.ts';
import { eased } from '../nearfalloff.ts';
import { T, If, Loop, vec3, vec4, max, saturate, type N } from '../tsl.ts';
import { smooth } from '../weather.ts';
import { KeptHalos, type Glow, type KeptLamp } from './kept-halo.ts';

export const KEPT = 16;
export const KEPT_REACH = 280;
const MARK = 'keptLamps';

shaderTrait((m) => (m.userData?.[MARK] ? MARK : ''));

type Off = () => void;
interface Group { lamps: Off[] }

export class KeptLamps {
  readonly table = Array.from({ length: KEPT * 2 }, () => new THREE.Vector4());
  readonly list: KeptLamp[] = [];
  private halos = new KeptHalos();
  private rows: N = T.uniformArray(this.table, 'vec4').setGroup(T.renderGroup);
  private count: N = T.uniform(0, 'int').setGroup(T.renderGroup);
  private pool: LampPool;
  private groups = new Set<Group>();
  private copies = new WeakMap<THREE.Material, THREE.Material>();
  private level = 0;

  constructor(pool: LampPool) {
    this.pool = pool;
    const update = pool.update.bind(pool);
    pool.update = (dt, cam, level, inside, snap) => { this.level = inside ? 0 : level; this.halos.tick(dt, snap); update(dt, cam, level, inside, snap); };
  }

  keep(meshes: readonly THREE.Object3D[], lamps: Off[]): Off {
    if (!lamps.length) return () => {};
    for (const o of meshes as THREE.Mesh[]) {
      const m = o.material as THREE.MeshStandardMaterial;
      if (o.isMesh && m && !Array.isArray(m) && m.isMeshStandardMaterial && m.transparent) o.material = this.marked(m);
    }
    const g = { lamps: [...lamps] };
    this.groups.add(g);
    return () => { this.groups.delete(g); };
  }

  private marked(m: THREE.MeshStandardMaterial) {
    if (m.userData[MARK]) return m;
    let c = this.copies.get(m);
    if (c) return c;
    c = (m as N).isNodeMaterial ? m : m.clone();
    c.userData[MARK] = true;
    const own = c, key = own.customProgramCacheKey.bind(own);
    own.customProgramCacheKey = () => `${key()}:${MARK}`;
    own.needsUpdate = true;
    if (own !== m) { this.copies.set(m, own); m.addEventListener('dispose', () => own.dispose()); }
    return own;
  }

  fill(eye: { x: number; z: number }, snap = false) {
    if (snap) this.halos.tick(0, true);
    let n = 0;
    this.list.length = 0;
    if (this.level > 0.001 && this.groups.size) {
      const found: { lamp: Lamp; live: number; d: number }[] = [];
      for (const g of this.groups) for (const off of g.lamps) {
        const s = this.pool.street(off);
        if (!s) continue;
        const d = Math.hypot(s.lamp.x - eye.x, s.lamp.z - eye.z);
        if (d < KEPT_REACH) found.push({ ...s, d });
      }
      for (const { lamp: l, live } of found) this.list.push({ x: l.x, y: l.y, z: l.z, range: l.range, color: l.color, full: l.power * this.level, live });
      const rest = found.filter((f) => f.live < 1 && f.lamp.power > 0);
      let edge = Infinity;
      if (rest.length > KEPT) { rest.sort((a, b) => a.d - b.d); edge = rest[KEPT].d; rest.length = KEPT; }
      for (const { lamp: l, live, d } of rest) {
        const I = l.power * l.share * this.level * (1 - live) * (1 - smooth(KEPT_REACH * 0.75, KEPT_REACH, d)) * Math.min(1, (edge - d) / 20);
        this.table[n * 2].set(l.x, l.y, l.z, l.range);
        this.table[n * 2 + 1].set(l.color.r * I, l.color.g * I, l.color.b * I, l.knee);
        n++;
      }
    }
    this.count.value = n;
  }

  glow(list: Glow[], eye: THREE.Vector3, fwd: THREE.Vector3, budget: number) { this.halos.top(list, this.list, eye, fwd, budget); }

  light(b: N, model: N) {
    if (!b.material.userData?.[MARK]) return;
    const R = b.context.reflectedLight, inside = b.context.envInside;
    const surf = vec3(b.context.positionView || T.positionView).toVar();
    const diff = vec3(0).toVar('keptDiffuse'), spec = vec3(0).toVar('keptSpecular');
    If(this.count.greaterThan(0), () => {
      Loop({ start: T.int(0), end: this.count, type: 'int', name: 'kept' }, ({ kept }: N) => {
        const i = kept.mul(T.int(2)).toVar(), p = this.rows.element(i).toVar();
        const v = T.cameraViewMatrix.mul(vec4(p.xyz, 1)).xyz.sub(surf).toVar(), d2 = T.dot(v, v).toVar();
        If(d2.lessThan(p.w.mul(p.w)), () => {
          const c = this.rows.element(i.add(T.int(1))).toVar();
          const d = T.sqrt(d2).toVar(), fall = saturate(d.div(p.w).pow(4).oneMinus());
          let att: N = fall.mul(fall).div(max(eased(d2, c.w), 0.6));
          if (inside) att = att.mul(inside.oneMinus());
          model.direct({ lightDirection: v.div(max(d, 1e-3)).toVar(), lightColor: c.xyz.mul(att).toVar(), lightNode: { light: {}, shadowNode: null }, reflectedLight: { directDiffuse: diff, directSpecular: spec } }, b);
        });
      });
    });
    R.directDiffuse.addAssign(diff);
    R.directSpecular.addAssign(spec);
  }
}
