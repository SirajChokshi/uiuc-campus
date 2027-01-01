import * as THREE from 'three/webgpu';
import type { Building } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { AuthoredSurvey } from '../../../interiors/api.ts';
import { defineFeature } from '../../features.ts';
import { T, Fn, dot, float, max, vec2, vec4, type N } from '../../tsl.ts';
import { boundsOf } from '../../../../core/geo.ts';
import { castersOf, gather, hiddenAround, litOf, markLit, type Shape } from './shape.ts';
import { shellAway } from './trail.ts';
import { Columns, exitsOf, NONE, type Block } from './volume.ts';

const N_GRID = 256;
const CLEAR = 0.4, CLEAR_TEXELS = 3;
const DRIFT = 0.9997;
const LOOK = 20;
const STRETCH = 6;

export function blocksOf(A: Pick<AuthoredSurvey, 'levels' | 'rooms' | 'layout'>): Block[] {
  const levels = new Map(A.levels.map((l) => [l.level, l])), out: Block[] = [];
  for (const r of A.rooms) out.push({ poly: r.room.polygon, lo: Math.min(r.y, levels.get(r.level)?.low ?? r.y) - 0.3, hi: r.y + r.height + 0.5 });
  for (const f of A.layout.floors ?? []) {
    const l = levels.get(f.level);
    if (l && f.outline) out.push({ poly: f.outline, lo: l.low - 0.3, hi: l.y + Math.max(l.height, f.height) + 0.5 });
  }
  return out;
}

export class Space {
  private raw: Columns;
  private done = new WeakSet<THREE.Mesh>();
  private todo: THREE.Mesh[] = [];
  private changed = true;

  constructor(A: Pick<AuthoredSurvey, 'levels' | 'rooms' | 'layout'>, buildings: Building[]) {
    const B = boundsOf(buildings.flatMap((b) => b.polygon[0])), pad = 20;
    this.raw = new Columns(blocksOf(A), { minX: B.minX - pad, minZ: B.minZ - pad, maxX: B.maxX + pad, maxZ: B.maxZ + pad });
  }

  add(lit: THREE.Mesh[]) {
    for (const m of lit) if (!this.done.has(m)) { this.done.add(m); this.todo.push(m); }
  }

  work(ms: number): Columns | null {
    const end = this.todo.length ? performance.now() + ms : 0;
    while (this.todo.length) {
      const m = this.todo.pop()!;
      if (m.geometry.attributes.position?.array) { markLit(m, this.raw); this.changed = true; }
      if (performance.now() > end) break;
    }
    if (this.todo.length || !this.changed) return null;
    this.changed = false;
    return this.raw.grown(Math.max(1, Math.round(1 / this.raw.cell)));
  }
}

class ShellCaster {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private data = new Float32Array(N_GRID * N_GRID).fill(NONE);
  private tex = new THREE.DataTexture(this.data, N_GRID, N_GRID, THREE.RedFormat, THREE.FloatType);
  private U = new THREE.Vector4(); private V = new THREE.Vector4(); private W = new THREE.Vector4();

  constructor(ctx: Ctx, cams: THREE.Camera[], res: number, reversed: boolean) {
    this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.generateMipmaps = false; this.tex.needsUpdate = true;
    const U = T.uniform(this.U), V = T.uniform(this.V), W = T.uniform(this.W);
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    mat.name = 'env.hostShade';
    mat.depthNode = Fn(() => {
      const p = T.positionWorld, st = vec2(dot(U.xyz, p).add(U.w), dot(V.xyz, p).add(V.w)).toVar();
      const within = T.step(0, T.min(st.x, st.y)).mul(T.step(max(st.x, st.y), 1));
      const texel = float(2 / res).div(T.cameraProjectionMatrix.mul(vec4(1, 0, 0, 0)).x);
      const exit = T.texture(this.tex, st).level(float(0)).r.add(texel.mul(CLEAR_TEXELS).add(CLEAR));
      const push = max(exit.sub(dot(W.xyz, p).add(W.w)), 0).mul(within);
      const z = T.positionView.z.sub(push);
      return T.clamp((reversed ? T.viewZToReversedOrthographicDepth : T.viewZToOrthographicDepth)(z, T.cameraNear, T.cameraFar), 0, 1);
    })();
    this.geo.instanceCount = 0;
    const m = (this.mesh = new THREE.Mesh(this.geo, mat));
    m.name = 'env.hostShade'; m.castShadow = true; m.receiveShadow = false; m.visible = false; m.matrixAutoUpdate = false;
    m.raycast = () => {};
    m.onBeforeShadow = (_r, _o, cam) => { if (cams.includes(cam)) this.geo.instanceCount = 1; };
    m.onAfterShadow = () => { this.geo.instanceCount = 0; };
    ctx.scene.add(m);
  }

  shape(s: Shape | null) {
    this.geo.dispose();
    const g = (this.geo = new THREE.InstancedBufferGeometry());
    g.instanceCount = 0;
    if (s) {
      g.setAttribute('position', new THREE.BufferAttribute(s.pos, 3));
      g.setIndex(new THREE.BufferAttribute(s.idx, 1));
      g.computeBoundingBox(); g.computeBoundingSphere();
    }
    this.mesh.geometry = g;
    this.mesh.visible = !!s;
  }

  aim(C: Columns, w: THREE.Vector3) {
    const E = exitsOf(C, [w.x, w.y, w.z], N_GRID), k = 1 / E.size;
    const o = w.x * C.x0 + w.y * C.bottom + w.z * C.z0;
    this.U.set(E.u[0] * k, E.u[1] * k, E.u[2] * k, -E.u0 * k);
    this.V.set(E.v[0] * k, E.v[1] * k, E.v[2] * k, -E.v0 * k);
    this.W.set(w.x, w.y, w.z, -o);
    for (let i = 0; i < this.data.length; i++) this.data[i] = E.depth[i] === NONE ? NONE : E.depth[i] - o;
    this.tex.needsUpdate = true;
  }
}

export default defineFeature({
  name: 'hostshade',
  order: 36,
  create(h) {
    const cs = h.sun.cascades, ctx = h.ctx;
    if (!cs) return null;
    const caster = new ShellCaster(ctx, cs.cams, cs.mapSize.x, !!(ctx.renderer as N).reversedDepthBuffer);
    let of: string | null = null, space: Space | null = null, cols: Columns | null = null, shape: Shape | null = null;
    let had: THREE.Mesh[] = [], plain = '', tries = 0, wait = 0, fresh = false, swap = false;
    const dir = new THREE.Vector3(), aimed = new THREE.Vector3();
    const hide = () => { if (caster.mesh.visible) { caster.shape(null); cs.dirty = true; } };
    let host: string | null = null;
    const drop = () => { hide(); of = host = space = cols = shape = null; had = []; plain = ''; tries = wait = 0; swap = false; };

    return {
      preRender() {
        if (host !== null && !h.state.indoors && caster.mesh.visible && shellAway(ctx, host)) return;
        const s = h.state, A = s.indoors && s.shell && s.building ? ctx.services.interiors?.authoredSurvey : null;
        if (!A?.inside || !s.building?.polygon?.[0]) { if (of) drop(); return; }
        if (of !== A.id) { drop(); of = A.id; }
        if (wait-- <= 0) {
          wait = LOOK;
          const H = hiddenAround(ctx, s.building), now = castersOf(H.groups);
          host = s.building.id;
          if (now.length !== had.length || now.some((m, i) => m !== had[i]) || H.plain.join() !== plain) {
            const shapes = H.plain.map((id) => ctx.services.buildings.hiddenShape?.(id)).filter((q): q is Shape => !!q);
            const got = gather(now, shapes);
            had = now;
            if (shapes.length === H.plain.length || ++tries > 10) plain = H.plain.join();
            shape = got.idx.length ? got : null; swap = true;
            if (!shape) hide();
          }
          if (shape) {
            space ??= new Space(A, H.buildings.length ? H.buildings : [s.building]);
            const model = ctx.services.interiors.heroInteriors?.find((q) => q.id === A.id)?.object;
            if (model) space.add(litOf(model));
          }
        }
        if (!shape || !space) return;
        const next = space.work(h.capture ? Infinity : STRETCH);
        if (next) { cols = next; fresh = true; }
        if (!cols) return;
        if (cols.empty) { hide(); return; }
        dir.copy(h.sun.light.position).negate().normalize();
        if (fresh || dir.dot(aimed) < DRIFT) {
          caster.aim(cols, dir); aimed.copy(dir); fresh = false; cs.dirty = true;
        }
        if (swap) { caster.shape(shape); swap = false; cs.dirty = true; }
      },
    };
  },
});
