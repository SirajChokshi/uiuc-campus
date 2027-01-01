
import * as THREE from 'three/webgpu';
import { drawnLater } from '../../../../core/later-passes.ts';
import { T, Fn, If, Loop, float, vec2, vec3, vec4, mix, max, clamp, exp, smoothstep, texture, uv, uf, u3, type N } from '../../tsl.ts';
import { SIDE } from './volume.ts';

const HALF = { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false };
const SPOTS = 5;
const TAPS = 10;

export const THROW = {
  near: 1.15, wide: 2.6,
  far: 40,
};

export class SunThrow {
  private data = new Uint16Array(SIDE * SIDE * 4);
  private mask = new THREE.DataTexture(this.data, SIDE, SIDE, THREE.RGBAFormat, THREE.HalfFloatType);
  private past = new THREE.RenderTarget(SIDE, SIDE, HALF);
  readonly frame: N = T.uniform(new THREE.Vector4()).setGroup(T.renderGroup);
  readonly eye = u3();
  readonly rate = uf(1);
  readonly along = u3(0, -1, 0);
  readonly out: N;
  private passes: N[];
  private on = false;
  private fresh = 0;
  private aim = new THREE.Vector3(0, -1, 0);
  private packed: N = null;
  private readonly live = uf(0);

  scene: N;

  constructor(vis: (p: N) => N, scene: N) {
    this.scene = scene;
    this.mask.name = 'roomsbounce.beam'; this.mask.minFilter = this.mask.magFilter = THREE.NearestFilter; this.mask.needsUpdate = true;
    const M = texture(this.mask), F = this.frame;
    const texel = 1 / SIDE;

    const land = T.rtt(Fn(() => {
      const st = uv(), m = M.sample(st).level(0).toVar(), e = float(0).toVar();
      If(m.x.greaterThan(0), () => {
        const p = vec3(F.x.add(st.x.mul(SIDE).mul(F.z)), F.w.add(m.z), F.y.add(st.y.mul(SIDE).mul(F.z))).toVar();
        const sum = float(0).toVar(), high = float(0).toVar(), end = T.step(1.5, m.w).toVar();
        Loop({ start: 0, end: SPOTS, type: 'int', name: 'i' }, ({ i }: N) => {
          const f = float(i).toVar(), a = f.mul(2.4).add(0.6), y = f.mul(mix(float(0.14), float(0.4), end)).add(0.12);
          const v = float(vis(p.add(vec3(T.cos(a).mul(F.z.mul(0.3)), y, T.sin(a).mul(F.z.mul(0.3)))).toVar())).toVar();
          sum.addAssign(v); high.assign(max(high, v));
        });
        const trust = smoothstep(THROW.far * 0.6, THROW.far, T.length(p.sub(this.eye))).oneMinus();
        e.assign(sum.mul(0.3 / SPOTS).add(high.mul(0.7)).mul(m.x).mul(trust));
      });
      return vec4(e, 0, 0, e);
    })(), SIDE, SIDE, { ...HALF, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });

    const spread = (src: N, ax: number, az: number, last: boolean): N => T.rtt(Fn(() => {
      const st = uv().toVar(), here = M.sample(st).level(0).toVar(), id = here.y, acc = vec4(0).toVar();
      If(id.greaterThan(0.5), () => {
        const size = here.w.sub(T.step(1.5, here.w).mul(2)).toVar();
        const gap = clamp(float((THROW.wide * 1.8) / TAPS).div(F.z), 1, 2.2).toVar(), wsum = vec2(0).toVar();
        Loop({ start: -TAPS, end: TAPS + 1, type: 'int', name: 't' }, ({ t }: N) => {
          const d = float(t).mul(gap).toVar(), metres = d.mul(F.z).toVar(), m2 = metres.mul(metres).toVar();
          const wn = exp(m2.div(size.mul(size)).mul(-1 / (THROW.near * THROW.near))).toVar(), ww = exp(m2.mul(-1 / (THROW.wide * THROW.wide))).toVar();
          const q = st.add(vec2(ax * texel, az * texel).mul(d)).toVar();
          const s = src.sample(q).level(0).toVar();
          const same = M.sample(q).level(0).y.sub(id).abs().lessThan(0.5).select(float(1), float(0)).toVar();
          const e = s.x.mul(wn).mul(same).toVar();
          acc.addAssign(vec4(e, last ? s.y.mul(wn).mul(same) : e.mul(metres), last ? e.mul(metres) : float(0), s.w.mul(ww).mul(same)));
          wsum.addAssign(vec2(wn, ww).mul(mix(float(0.45), float(1), same)));
        });
        acc.assign(vec4(acc.xyz.div(max(wsum.x, 1e-4)), acc.w.div(max(wsum.y, 1e-4))));
      });
      return last ? this.rate.greaterThanEqual(1).select(acc, mix(texture(this.past.texture).sample(st).level(0), acc, this.rate)) : acc;
    })(), SIDE, SIDE, { ...HALF, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });

    const across = spread(land, 1, 0, false), out = (this.out = spread(across, 0, 1, true));
    land.value.name = 'roomsbounce.land'; across.value.name = 'roomsbounce.across'; out.value.name = 'roomsbounce.thrown';
    this.passes = [land, across, out];

    const mat = new THREE.NodeMaterial();
    mat.fragmentNode = texture(out.renderTarget.texture);
    mat.depthTest = mat.depthWrite = false; mat.blending = THREE.NoBlending;
    const copy = new THREE.QuadMesh(mat), draw = out.updateBefore.bind(out), saved = {};
    for (const p of this.passes) p.autoUpdate = false;
    drawnLater(...this.passes, [this.past, copy]);
    out.updateBefore = (f: N) => {
      if (!this.on) return draw(f);
      if (this.scene) f.updateBeforeNode(this.scene);
      f.updateBeforeNode(land); f.updateBeforeNode(across);
      draw(f);
      const r = f.renderer, R = THREE.RendererUtils as N;
      R.resetRendererState(r, saved);
      r.setRenderTarget(this.past); copy.render(r);
      R.restoreRendererState(r, saved);
    };
  }

  load(beam: Float32Array, x0: number, z0: number, cell: number, lo: number, moved: boolean, to: readonly number[]) {
    this.aim.set(-to[0], -to[1], -to[2]);
    if (moved) this.along.value.copy(this.aim);
    for (let i = 0; i < beam.length; i++) this.data[i] = THREE.DataUtils.toHalfFloat(beam[i]);
    this.mask.needsUpdate = true;
    this.frame.value.set(x0, z0, cell, lo);
    if (moved) this.fresh = 2;
  }

  pack(tiles: THREE.Texture, cols: number, sets = 1): N {
    if (this.packed) return this.packed;
    const src = texture(tiles), own = texture(this.out.renderTarget.texture);
    const all: N = T.rtt(Fn(() => {
      const st = uv().toVar(), o = vec4(src.sample(st).level(0)).toVar();
      If(this.live.greaterThan(0.5).and(st.x.greaterThan((cols - 1) / cols)).and(st.y.greaterThan(0.5 / sets)).and(st.y.lessThan(1 / sets)), () => {
        o.assign(own.sample(vec2(st.x.mul(cols).sub(cols - 1), st.y.mul(2 * sets).sub(1))).level(0));
      });
      return o;
    })(), SIDE * cols, SIDE * 2 * sets, { ...HALF, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    all.value.name = 'roomsbounce.atlas';
    all.autoUpdate = false;
    const build = all.setup.bind(all);
    all.setup = (b: N) => { for (const p of this.passes) p.setup(b); return build(b); };
    const draw = all.updateBefore.bind(all);
    all.updateBefore = (f: N) => {
      if (this.on) f.updateBeforeNode(this.out);
      draw(f);
    };
    return (this.packed = all);
  }

  touch() { if (this.packed) this.packed.textureNeedsUpdate = true; }

  step(on: boolean, eye: THREE.Vector3, dt: number, cut: boolean, hold = false) {
    if (on !== this.on) {
      this.on = on; this.live.value = on ? 1 : 0;
      for (const p of this.passes) p.autoUpdate = on;
      if (this.packed) { this.packed.autoUpdate = on; this.touch(); }
      if (on) this.fresh = 2;
    }
    if (!on) return false;
    this.eye.value.copy(eye);
    this.rate.value = cut || this.fresh > 0 ? 1 : hold ? 0 : 1 - Math.exp(-Math.max(0, dt) * 4);
    this.along.value.lerp(this.aim, this.rate.value);
    if (this.fresh > 0) this.fresh--;
    return true;
  }
}
