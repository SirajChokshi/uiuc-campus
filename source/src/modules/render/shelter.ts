import * as THREE from 'three/webgpu';
import { GROUP, groups, type Physics } from '../../core/physics.ts';
import type { Ctx } from '../../core/types.ts';
import type { InteriorVolume } from './interior.ts';
import { CELL, SIZE, SPAN, ShelterGrid, slot } from './shelter-grid.ts';
import { T, max, smoothstep, texture, type N } from './tsl.ts';

const ROOFS = /^(building|landmark|storefront|bus_stop|home|ground|static)$|shelter|canopy|pavilion|gazebo|bridge|carport|awning|overpass|tunnel|^roof$/;
const MASK = groups(GROUP.all, GROUP.ground | GROUP.static);
const HAZE = 0.85;

export class Shelter {
  readonly grid: ShelterGrid;
  private data = new Uint16Array(SIZE * SIZE * 4);
  private tex: THREE.DataTexture;
  private node: N;
  readonly frame: N = T.uniform(new THREE.Vector4()).setGroup(T.renderGroup);
  clear = 0;
  private idle = true;

  constructor(ctx: Ctx) {
    const ph = ctx.physics, ray = new ph.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    const kinds = new Map<string, boolean>();
    const keep = (c: Physics['ground']) => {
      const kind = ph.tagOf(c)?.kind;
      if (kind === undefined) return false;
      let ok = kinds.get(kind);
      if (ok === undefined) kinds.set(kind, (ok = ROOFS.test(kind)));
      return ok;
    };
    this.grid = new ShelterGrid({
      top(x, z, from) {
        ray.origin.x = x; ray.origin.y = from; ray.origin.z = z;
        const hit = ph.world.castRay(ray, 260, true, undefined, MASK, undefined, undefined, keep);
        return hit ? from - hit.timeOfImpact : NaN;
      },
      land: (x, z) => ctx.geo.height(x, z),
    });
    const t = (this.tex = new THREE.DataTexture(this.data, SIZE, SIZE, THREE.RGBAFormat, THREE.HalfFloatType));
    t.name = 'env.shelter';
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    this.node = texture(t);
  }

  update(on: boolean, cam: THREE.Camera, dt: number, now: boolean, all: boolean, haze: number) {
    if (!on) {
      if (!this.idle) { this.idle = true; this.clear = 0; this.grid.reset(); this.frame.value.w = 0; }
      return;
    }
    const fresh = this.idle || now || all, m = cam.matrixWorld.elements;
    this.idle = false;
    this.grid.update(m[12], m[13], m[14], all);
    if (this.grid.dirty) this.upload(m[13]);
    const to = haze > 0 ? this.grid.ahead(m[12], m[13], m[14], -m[8], -m[10], 0.6) * HAZE * haze : 0;
    this.clear = fresh || Math.abs(to - this.clear) < 0.01 ? to : this.clear + (to - this.clear) * (1 - Math.exp(-dt * 5));
  }

  private upload(y: number) {
    const { ceil, cx, cz } = this.grid, d = this.data, half = THREE.DataUtils.toHalfFloat, H = SIZE / 2;
    const base = Math.round(y / 16) * 16, one = half(1), none = half(-500);
    for (let j = cz - H; j < cz + H; j++) for (let i = cx - H; i < cx + H; i++) {
      const k = slot(i, j);
      let c = ceil[k];
      const on = c > -1e3;
      if (!on && i > cx - H && i < cx + H - 1 && j > cz - H && j < cz + H - 1) {
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) c = Math.max(c, ceil[slot(i + a, j + b)]);
      }
      d[k * 4] = c > -1e3 ? half(c - base) : none;
      d[k * 4 + 1] = on ? one : 0;
    }
    this.tex.needsUpdate = true;
    this.frame.value.set(cx * CELL, cz * CELL, base, 1);
    this.grid.dirty = false;
  }

  within(room: InteriorVolume): Pick<InteriorVolume, 'mask'> {
    return { mask: (p: N): N => max(room.mask(p), this.cover(p)) };
  }

  cover(p: N): N {
    const F = this.frame, s = this.node.sample(p.xz.mul(1 / SPAN)).level(0);
    const o = T.abs(p.xz.sub(F.xy));
    const rim = smoothstep(SPAN * 0.36, SPAN * 0.42, max(o.x, o.y)).oneMinus();
    return smoothstep(0.3, 0.7, s.y).mul(smoothstep(-0.1, 0.3, s.x.add(F.z).sub(p.y))).mul(rim).mul(F.w);
  }
}
