import * as THREE from 'three/webgpu';
import type { Feature, Frame, Host } from '../features.ts';
import { LOOK } from '../features/daybounce/balance.ts';
import { WALLS } from '../features/daybounce/walls.ts';
import { PALE } from '../features/dayovercast/light.ts';
import type { Field } from '../features/gi/field.ts';
import { SIZE, SPAN } from '../features/gi/grid.ts';
import type { Lookup } from '../features/gi/lookup.ts';
import { T, Fn, If, Loop, float, vec2, vec3, vec4, mix, max, min, clamp, dot, saturate, smoothstep, texture, uv, type N } from '../tsl.ts';

export type Kind = 'solid' | 'mover' | 'leaf';
const KINDS: Kind[] = ['solid', 'mover', 'leaf'];
const DIRS: [number, number, number][] = [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]];
const TILES = DIRS.length;
const ROWS = KINDS.length + 1;
const RES = 256;
const LOW = 1.2, HIGH = 14;
const EVERY = 20;
const DRIFT = 0.04;
const STRAY = 48;

const shared = (v: THREE.Vector4): N => T.uniform(v).setGroup(T.renderGroup);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function facing(i: N): N {
  let d: N = vec3(...DIRS[0]);
  for (let j = 1; j < TILES; j++) d = i.greaterThan(j - 0.5).select(vec3(...DIRS[j]), d);
  return d;
}

export class AmbientCache {
  private target: THREE.RenderTarget;
  private node: N;
  private quad: THREE.QuadMesh | null = null;
  private place: N = shared(new THREE.Vector4(0, 0, 1 / SPAN, 1));
  private tone: N = shared(new THREE.Vector4(WALLS.paleFrom, WALLS.paleTo, 0, 0));
  private level: N = T.uniform(1);
  private h: Host;
  private field: Field;
  private look: Lookup;
  private hooks: Feature[];
  private baked = 0;
  private age = 1e9;
  private at = [NaN, NaN];
  private version = -1;
  private key = '';
  private strength = [0, 0];
  private eased = false;
  readonly stats = { bakes: 0 };

  constructor(h: Host, maps: { field: Field; look: Lookup }, hooks: Feature[]) {
    this.h = h; this.field = maps.field; this.look = maps.look; this.hooks = hooks;
    const F: N = this.field, follow = F.follow;
    let ax = NaN, az = NaN;
    F.follow = (x: number, z: number, ...more: N[]) => {
      if (!(Math.abs(x - ax) <= STRAY && Math.abs(z - az) <= STRAY)) { ax = x; az = z; }
      return follow.call(F, ax, az, ...more);
    };
    this.target = new THREE.RenderTarget(RES * TILES, RES * ROWS, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    this.target.texture.name = 'lcache.ambient';
    this.node = texture(this.target.texture);
  }

  private make() {
    const A = this.field.atlas, env = this.h.ctx.scene.environment!;
    const mat = new THREE.NodeMaterial();
    mat.name = 'lcache.ambient';
    mat.depthTest = mat.depthWrite = false; mat.blending = THREE.NoBlending;
    mat.fragmentNode = Fn((b: N) => {
      const q = uv().mul(vec2(TILES, ROWS)).toVar(), cell = T.floor(q).toVar();
      const st = clamp(q.sub(cell), vec2(0.5 / SIZE), vec2(1 - 0.5 / SIZE)).toVar();
      const xz = A.origin.add(st.mul(SPAN)).toVar();
      const rise = A.sample(1, st).x.toVar();
      T.diffuseContribution.assign(vec3(0.2)); T.diffuseColor.assign(vec4(0.2, 0.2, 0.2, 1));
      T.roughness.assign(0.7); T.metalness.assign(0); T.specularColor.assign(vec3(0.04));
      const pale = float(1).toVar();
      const street = float(0).toVar();
      const any = { mover: T.step(0.5, cell.y).mul(T.step(cell.y, 1.5)).toVar(), leaf: T.step(1.5, cell.y).mul(T.step(cell.y, 2.5)).toVar(), pale, street };
      const extra = cell.y.greaterThan(2.5).toVar();
      const pair = cell.x.greaterThan(3.5).toVar();
      const first = extra.select(pair.select(float(0), T.floor(cell.x.mul(0.5)).add(1)), cell.x).toVar();
      const second = pair.select(float(5), T.mod(cell.x, 2).add(3)).toVar();
      const count = extra.select(cell.x.greaterThan(4.5).select(T.int(1), T.int(4)), T.int(2)).toVar();
      const lo = vec4(0).toVar(), hi = float(0).toVar(), shares = vec4(0).toVar();
      Loop({ start: T.int(0), end: count, type: 'int', name: 'lcStep' }, ({ lcStep }: N) => {
        const n = vec3(facing(lcStep.greaterThan(1).select(second, first))).toVar();
        const high = lcStep.bitAnd(T.int(1)).equal(1).toVar();
        const sky = vec3(T.pmremTexture(env, n, float(1))).mul(this.level).mul(Math.PI).toVar();
        const climb = high.select(float(HIGH), n.y.greaterThan(0.5).select(float(0), float(LOW)));
        const p = vec3(xz.x.sub(n.x.mul(1.2)), rise.add(climb), xz.y.sub(n.z.mul(1.2))).toVar();
        const c: N = { irradiance: vec3(sky).toVar(), radiance: vec3(1).toVar(), lcProbe: { p, n, any }, envInside: float(0), ambientOcclusion: float(1).toVar() };
        const fake: N = { context: c, object: { name: 'lcache', parent: null }, material: { name: 'lcache', transparent: false, userData: {} }, geometry: b.geometry };
        const model = {};
        pale.assign(1); street.assign(0);
        this.look.mixed = true;
        try {
          for (const f of this.hooks) f.surface?.(fake, model);
          for (const f of this.hooks) f.ambient?.(fake, model);
        } finally { this.look.mixed = false; }
        const light = max(c.irradiance, 0).toVar();
        If(high, () => { hi.assign(T.luminance(light)); }).Else(() => { lo.assign(vec4(light, c.radiance.g)); });
        const s = float(lcStep).toVar(), one = (k: number) => T.step(T.abs(s.sub(k)), 0.5);
        shares.addAssign(vec4(one(0), one(1), one(2), one(3)).mul(clamp(pale, 0.2, 1.5)));
      });
      const gain = hi.div(max(T.luminance(lo.rgb), 1e-4)).clamp(0.25, 4);
      const alpha = cell.x.lessThan(0.5).select(rise, cell.x.greaterThan(4.5).select(lo.a, gain));
      return extra.select(cell.x.greaterThan(4.5).select(vec4(street), shares), vec4(min(lo.rgb, vec3(60)), alpha));
    })();
    return new THREE.QuadMesh(mat);
  }

  update(f: Frame) {
    const { renderer, scene } = this.h.ctx, F = this.field, s = this.h.state;
    if (!scene.environment || Number.isNaN(F.x)) return;
    this.quad ??= this.make();
    const I = scene.environmentIntensity, o = F.atlas.origin.value;
    const key = `${s.indoors}|${this.look.bouncing.value}|${Math.round(s.night * 20)}|${Math.round(s.deck * 20)}`;
    const day = this.h.shared.dayFill, w: number = day?.w ?? 0, grey: number = this.h.shared.overcastPale?.w ?? 0;
    const cover: number = this.h.shared.overcastPale?.cover ?? 0, [w0, g0] = this.strength;
    const adapted = s.adapted ?? (s.indoors ? 1 : 0), easing = !!this.h.shared.doorLight?.easing || (adapted > 0 && adapted < 1);
    const drift = Math.abs(w - w0) > DRIFT || Math.abs(cover - g0) > DRIFT || (this.eased && !easing && (w !== w0 || cover !== g0));
    this.eased = easing;
    this.age++;
    const jump = f.snap || this.h.capture || o.x !== this.at[0] || o.y !== this.at[1] || F.atlas.tex.version !== this.version || key !== this.key;
    if (jump || drift || this.age >= (s.fast ? 2 : EVERY) || Math.abs(I / this.baked - 1) > 0.25) {
      this.bake(renderer, I);
      this.at = [o.x, o.y]; this.version = F.atlas.tex.version; this.key = key; this.age = 0; this.baked = I;
      this.strength[0] = w; this.strength[1] = cover;
      const fair = day?.hold > 0 ? w : 0, over = grey > 0 ? grey / (grey + fair * 0.5) : 0;
      this.tone.value.set(lerp(WALLS.paleFrom, PALE[0], over), lerp(WALLS.paleTo, PALE[1], over), w, grey > 0 ? 2 : fair > 0 ? 1 : 0);
    }
    this.place.value.set(this.at[0], this.at[1], 1 / SPAN, I / this.baked);
  }

  private bake(r: THREE.WebGPURenderer, I: number) {
    const o = this.field.atlas.origin.value, eye = this.look.eye.value.clone();
    this.look.hold(o.x + SPAN / 2, o.y + SPAN / 2, SPAN / 2 - 60, SPAN / 2 - 6);
    this.level.value = I;
    const prev = r.getRenderTarget();
    r.setRenderTarget(this.target);
    this.quad!.render(r);
    r.setRenderTarget(prev);
    this.look.follow(eye.x, eye.y);
    this.stats.bakes++;
  }

  private tile(st: N, i: N | number, k: number): N {
    return this.node.sample(vec2(st.x.add(i).mul(1 / TILES), st.y.add(k).mul(1 / ROWS))).level(0);
  }

  fetch(p: N, n: N, kind: Kind, albedo?: N, ground = false, b?: N): { light: N; dim: N; sheen: (r: N) => N } {
    const k = KINDS.indexOf(kind), e = 0.5 / RES;
    const st = clamp(p.xz.add(n.xz.mul(1.2)).sub(this.place.xy).mul(this.place.z), vec2(e), vec2(1 - e)).toVar();
    const U = this.tile(st, 0, k).toVar(), D = this.tile(st, 5, k).toVar();
    const climb = saturate(p.y.sub(U.a).sub(LOW).mul(1 / (HIGH - LOW))).toVar();
    const light = vec3(U.rgb).toVar();
    const sx = T.step(n.x, 0).toVar(), sz = T.step(n.z, 0).toVar();
    If(n.y.lessThan(0.97).or(climb.greaterThan(0)), () => {
      const X = this.tile(st, sx.add(1), k).toVar();
      const Z = this.tile(st, sz.add(3), k).toVar();
      const w = n.mul(n).toVar();
      const side = X.rgb.mul(mix(1, X.a, climb).mul(w.x)).add(Z.rgb.mul(mix(1, Z.a, climb).mul(w.z)));
      const lift = mix(1, max(X.a.add(Z.a).mul(0.5), 1), climb);
      light.assign(side.add(mix(D.rgb, U.rgb.mul(lift), T.step(0, n.y)).mul(w.y)));
    });
    const regain = b && this.h.shared.overcastPale?.regain?.(b, n, () => this.tile(st, 5, KINDS.length).x);
    if (regain) light.mulAssign(regain.scale);
    if (albedo && kind === 'solid') this.answer(light, albedo, st, n, climb, sx, sz, ground);
    return { light: light.mul(this.place.w), dim: mix(D.a, 1, climb.mul(0.6)), sheen: regain?.sheen ?? ((r: N) => r) };
  }

  private answer(light: N, albedo: N, st: N, n: N, climb: N, sx: N, sz: N, ground: boolean) {
    const hold: number = this.h.shared.dayFill?.hold ?? 0, u = this.tone;
    const A = vec3(albedo).toVar(), alb = T.luminance(A).toVar(), flat = saturate(dot(n.xz, n.xz)).toVar();
    if (!ground) {
      const stone = smoothstep(u.x, u.y, alb).mul(saturate(u.w)).toVar();
      const every = u.w.greaterThan(1.5).toVar();
      If(stone.greaterThan(0).and(every.or(flat.greaterThan(0.02))), () => {
        const at = (v: N) => mix(v.x, v.y, climb);
        const share = float(1).toVar();
        If(flat.greaterThan(0.02), () => {
          const S = this.tile(st, sx.mul(2).add(sz), KINDS.length).toVar();
          share.addAssign(at(S.xy).sub(1).mul(n.x.mul(n.x)).add(at(S.zw).sub(1).mul(n.z.mul(n.z))));
        });
        If(flat.lessThan(0.98).and(every), () => {
          const V = this.tile(st, 4, KINDS.length).toVar();
          share.addAssign(mix(at(V.zw), at(V.xy), T.step(0, n.y)).sub(1).mul(n.y.mul(n.y)));
        });
        light.mulAssign(mix(1, share, stone));
      });
    }
    if (!this.h.shared.dayFill) return;
    const k = flat.mul(u.z).toVar();
    If(k.greaterThan(0), () => {
      const slope = hold > 0 ? k.mul(mix(lerp(LOOK.dark, WALLS.dark, hold), LOOK.dark, T.step(0.2, alb))) : k.mul(LOOK.dark);
      const lift = clamp(T.pow(float(0.2).div(max(alb, 0.04)), slope), 0.85, 1.5);
      const red = saturate(A.x.sub(A.y).div(max(A.x, 0.02)).sub(0.15).mul(2.5)).mul(k);
      light.mulAssign(mix(vec3(1), vec3(0.87, 1.04, 1.0), red).mul(lift));
    });
  }
}
