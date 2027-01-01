import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { ATLAS_GRID } from './atlas.ts';
import { DSTRIDE, type Decals } from './decals.ts';
import { AtlasAhead } from './drive-fx/atlas-ahead.ts';
import { dropEmpty } from './drive-fx/shade.ts';
import { STRIDE, type Pool } from './pool.ts';
import type { PlumeLight } from './rendering/lightpop/plume-light.ts';
import { LAMPS, type Lamps } from './driving/lamps.ts';
import { ChipLight, VolumeLight } from './driving/light.ts';
import { smeared } from './ngarage/smear.ts';

type N = any;
const {
  Fn, If, abs, cameraFar, cameraNear, cameraPosition, cameraViewMatrix, cameraWorldMatrix, cos, depthToViewZ,
  diffuseColor, float, floor, fract, length, max, min, mix, normalView, positionGeometry, positionView, positionViewDirection,
  positionWorld, rotate, select, sin, smoothstep, step, texture, uniform, varying, vec2, vec3, vec4, viewportDepthTexture,
}: N = TSL;

class SoftLight extends THREE.LightingModel {
  wrap: number;
  scatter: number;
  constructor(wrap: number, scatter: number) { super(); this.wrap = wrap; this.scatter = scatter; }
  override direct({ lightDirection, lightColor, reflectedLight }: { lightDirection: N; lightColor: N; reflectedLight: { directDiffuse: N } }) {
    const ndl = (normalView as N).dot(lightDirection).mul(1 - this.wrap).add(this.wrap).saturate();
    let k = ndl;
    if (this.scatter > 0) k = ndl.add((positionViewDirection as N).negate().dot(lightDirection).saturate().pow(4).mul(this.scatter));
    reflectedLight.directDiffuse.addAssign(lightColor.mul(k).mul((diffuseColor as N).rgb).mul(1 / Math.PI));
  }
  override indirect(builder: THREE.NodeBuilder) {
    const { irradiance, reflectedLight } = builder.context as N;
    reflectedLight.indirectDiffuse.addAssign(irradiance.mul((diffuseColor as N).rgb).mul(1 / Math.PI));
  }
}

class FxMaterial extends THREE.MeshStandardNodeMaterial {
  light: THREE.LightingModel;
  additive: N = null;
  dropEmpty = false;
  constructor(wrap: number, scatter = 0) { super({ roughness: 1, metalness: 0 }); this.light = new SoftLight(wrap, scatter); this.userData.weather = false; }
  override setupLightingModel() { return this.light as unknown as THREE.PhysicalLightingModel; }
  override setupDiffuseColor(builder: THREE.NodeBuilder) { super.setupDiffuseColor(builder); if (this.dropEmpty) dropEmpty(); }
  override setupOutput(builder: THREE.NodeBuilder, out: N) {
    if (!this.additive) return super.setupOutput(builder, out);
    const o = vec4(out).toVar() as N;
    let lit: N = o.rgb;
    if ((builder as N).fogNode) {
      const fogged = (v: number) => { TSL.output.assign(vec4(v, v, v, 1)); return vec4(TSL.isolate((builder as N).fogNode)).rgb.toVar(); };
      const haze = fogged(0);
      const through = fogged(1).g.sub(haze.g).saturate();
      lit = o.rgb.mul(through).add(haze.mul(this.additive.oneMinus()));
    }
    return vec4(lit.mul(o.a), o.a.mul(this.additive.oneMinus()));
  }
}

function instanced(base: THREE.BufferGeometry, pool: Pool) {
  const g = new THREE.InstancedBufferGeometry();
  if (base.index) g.index = base.index;
  for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
  const buf = new THREE.InstancedInterleavedBuffer(pool.out, STRIDE, 1);
  for (let i = 0; i < STRIDE / 4; i++) g.setAttribute(`fx${i}`, new THREE.InterleavedBufferAttribute(buf, 4, i * 4));
  g.instanceCount = 0;
  return { g, buf };
}

function mesh(name: string, g: THREE.BufferGeometry, m: THREE.Material, order: number) {
  const o = new THREE.Mesh(g, m);
  o.name = name; o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = order; o.visible = false;
  o.castShadow = false; o.receiveShadow = true;
  return o;
}

function upload(buf: { clearUpdateRanges(): void; addUpdateRange(s: number, c: number): void; needsUpdate: boolean }, start: number, count: number) {
  buf.clearUpdateRanges(); buf.addUpdateRange(start, count); buf.needsUpdate = true;
}

const attr = (n: string, t: 'vec2' | 'vec3' | 'vec4'): N => TSL.attribute(n, t);
const atlasUv = (tile: N, uv: N): N => {
  const cell = vec2(tile.mod(ATLAS_GRID), floor(tile.div(ATLAS_GRID)));
  return cell.add(uv.clamp(0.01, 0.99)).div(ATLAS_GRID);
};

function chipGeometry() {
  const ring = 6, pos: number[] = [], nor: number[] = [];
  const rim = (i: number) => { const a = (i / ring) * Math.PI * 2; return new THREE.Vector3(Math.cos(a), 0, Math.sin(a)); };
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    for (const v of [a, b, c]) { pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); }
  };
  for (let i = 0; i < ring; i++) {
    tri(new THREE.Vector3(0, 1, 0), rim(i + 1), rim(i));
    tri(new THREE.Vector3(0, -1, 0), rim(i), rim(i + 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

export class FxRender {
  readonly group = new THREE.Group();
  lightPlumes: (l: PlumeLight | null) => void;
  readonly atlas: AtlasAhead;
  private lamps = Array.from({ length: LAMPS }, () => ({ p: uniform(new THREE.Vector4(0, 0, 0, 1)) as N, c: uniform(new THREE.Vector4()) as N, d: uniform(new THREE.Vector4()) as N }));
  readonly fill = uniform(1);
  readonly glow = uniform(1);
  readonly time = uniform(0);
  readonly soft: THREE.Mesh;
  readonly chips: THREE.Mesh;
  readonly decals: THREE.Mesh;
  private lamp = new THREE.PointLight(0xff8a3a, 0, 18, 2);
  private softBuf: THREE.InstancedInterleavedBuffer;
  private chipBuf: THREE.InstancedInterleavedBuffer;
  private decalBuf: THREE.InterleavedBuffer;

  constructor(soft: Pool, chips: Pool, decals: Decals, opts: { cell: number; softDepth: boolean }) {
    this.group.name = 'fx';
    const tex = (this.atlas = new AtlasAhead(opts.cell)).texture;
    tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true; this.atlas.release();

    {
      const { g, buf } = instanced(new THREE.PlaneGeometry(1, 1), soft);
      this.softBuf = buf;
      const A = attr('fx0', 'vec4'), C = attr('fx1', 'vec4'), V = attr('fx2', 'vec4'), P = attr('fx3', 'vec4'), E = attr('fx4', 'vec4');
      const center = A.xyz, sz = A.w, q: N = (positionGeometry as N).xy;
      const cam = cameraWorldMatrix as N;
      const right = cam.mul(vec4(1, 0, 0, 0)).xyz, up = cam.mul(vec4(0, 1, 0, 0)).xyz;
      const toCam: N = (cameraPosition as N).sub(center);
      const dist = length(toCam);
      const mode = P.y;
      const rq: N = rotate(q, V.w);

      const pos = (Fn(() => {
        const p: N = center.add(right.mul(rq.x).add(up.mul(rq.y)).mul(sz)).toVar();
        If(mode.greaterThan(0.5).and(mode.lessThan(1.5)), () => {
          const view = toCam.div(max(dist, 1e-3));
          const len = length(V.xyz);
          const dir = select(len.greaterThan(1e-5), V.xyz.div(max(len, 1e-5)), up);
          const side0 = dir.cross(view);
          const side = select(length(side0).greaterThan(1e-3), side0.normalize(), right);
          const w = max(sz, dist.mul(0.0018));
          const l = max(len, w);
          p.assign(center.add(dir.mul(q.x.sub(0.3).mul(l))).add(side.mul(q.y.mul(w))));
        }).ElseIf(mode.greaterThan(1.5).and(mode.lessThan(2.5)), () => {
          p.assign(center.add(vec3(rq.x, 0, rq.y.negate()).mul(sz)));
        }).ElseIf(mode.greaterThan(3.5), () => {
          const view = toCam.div(max(dist, 1e-3));
          const len = length(V.xyz);
          const dir = select(len.greaterThan(1e-5), V.xyz.div(max(len, 1e-5)), up);
          const side0 = dir.cross(view);
          const facing = length(side0);
          const side = select(facing.greaterThan(0.05), side0.div(max(facing, 0.05)), right);
          const along: N = mix(up, dir, smoothstep(0.15, 0.7, facing)).add(up.mul(0.02)).normalize();
          p.assign(center.add(along.mul(q.x.mul(max(len.mul(facing), sz)))).add(side.mul(q.y.mul(sz))));
        }).ElseIf(mode.greaterThan(2.5), () => {
          const r = vec3(toCam.z, 0, toCam.x.negate()).add(vec3(1e-4, 0, 0)).normalize();
          p.assign(center.add(r.mul(q.x.mul(sz))).add(vec3(0, q.y.add(0.5).mul(sz).mul(V.y), 0)));
        });
        return p;
      }) as N)();

      const m = new FxMaterial(0.4, 0.4);
      m.positionNode = pos;
      const vC: N = varying(C), vP: N = varying(P);
      const vQ: N = varying(vec4(q.add(0.5), cos(V.w), sin(V.w)));
      const isFlat = step(1.5, mode).mul(step(mode, 2.5));
      const isBillboard = step(mode, 0.5).add(step(3.5, mode));
      const near = smoothstep(0.3, max(sz.mul(1.05), 1.0), dist);
      const vE: N = varying(vec4(E.x, near, mix(0.02, sz.mul(0.45).clamp(0.02, 1.3), isBillboard), E.y.add(E.z.mul(3))));
      let lamps: N = vec3(0);
      for (const { p: lp, c: lc, d: ld } of this.lamps) {
        const to = center.sub(lp.xyz), dd = length(to).max(0.05), fall = dd.div(lp.w).oneMinus().saturate();
        lamps = lamps.add(lc.rgb.mul(fall.mul(fall)).mul(mix(float(1), smoothstep(0.8, 0.97, to.div(dd).dot(ld.xyz)), lc.w)));
      }
      const vX: N = varying(vec4(lamps, E.w));
      const tile = floor(vP.x.add(0.5));
      const isPuff = step(tile, 3.5);
      const isFlame = step(5.5, tile).mul(step(tile, 7.5));
      const ph = vE.w.mul(6.28);
      const warp = vec2(sin(vQ.y.mul(5).add(ph)), cos(vQ.x.mul(5).add(ph.mul(0.8)))).mul(isPuff.mul(0.025))
        .add(vec2(sin(vQ.y.mul(9).sub(ph.mul(4))).mul(vQ.y).mul(isFlame).mul(0.05), 0));
      const t: N = texture(tex, atlasUv(tile, vQ.xy.add(warp))).toVar();
      let flow: N = t.g;
      if (opts.softDepth) {
        const fu = vec2(vQ.x.mul(0.5).add(0.25), fract(vQ.y.mul(0.6).sub(vE.w.mul(0.5))).sub(0.5).abs().mul(1.2).add(0.2));
        flow = mix(t.g, t.g.mul(0.5).add((texture(tex, atlasUv(float(12), fu)) as N).level(0).g.mul(0.5)), isFlame).toVar();
      }
      const erode = vP.w.add(isFlame.mul(vQ.y).mul(0.3));
      const cover = t.a.mul(smoothstep(erode.sub(0.4), erode.add(0.1), flow.mul(0.7).add(t.a.mul(0.5))));
      let fade: N = vE.y;
      if (opts.softDepth) {
        const sceneZ = Fn(({ camera }: N) => depthToViewZ(viewportDepthTexture(), cameraNear, cameraFar, camera))();
        fade = fade.mul(positionView.z.sub(sceneZ).div(vE.z).saturate());
      } else {
        fade = fade.mul(positionWorld.y.sub(vE.x).div(vE.z.mul(0.7)).saturate());
      }
      const glow = vP.z;
      const tn = t.rb.mul(2).sub(1);
      const n2 = vec2(tn.x.mul(vQ.z).sub(tn.y.mul(vQ.w)), tn.x.mul(vQ.w).add(tn.y.mul(vQ.z))).mul(isPuff);
      const worldUp: N = cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz;
      const flatV = varying(isFlat);
      m.normalNode = mix(vec3(n2, mix(float(0.75), float(0.55), isPuff)).add(worldUp.mul(0.45)), worldUp, flatV).normalize();
      const lit = glow.saturate().oneMinus().toVar();
      m.light = new VolumeLight(mix(float(0.5), t.a.mul(vC.a.mul(1.2).add(0.45)).saturate(), isPuff).toVar(), vX.w, this.fill);
      this.lightPlumes = (l) => l?.attach(m.light, center);
      const shade = mix(t.r, t.g.mul(0.45).add(0.74), isPuff);
      m.colorNode = vec4(vC.rgb.mul(shade).mul(glow.saturate().oneMinus()), 1);
      const hot = t.r.mul(flow.mul(0.7).add(0.65)).saturate();
      const heat = mix(vec3(1), mix(vec3(1, 0.32, 0.06), vec3(1.2, 1.25, 1.0), hot.mul(hot)), isFlame);
      const caught = vX.rgb.mul(vC.rgb.max(0.1)).mul(t.g.mul(0.7).add(0.6)).mul(lit);
      m.emissiveNode = vC.rgb.mul(heat).mul(glow).mul(this.glow).add(caught);
      m.opacityNode = cover.mul(vC.a).mul(fade).saturate();
      m.dropEmpty = true;
      m.additive = glow.mul(1.5).saturate().mul(mix(0.85, 0.55, isFlame));
      Object.assign(m, {
        transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      });
      this.soft = mesh('fx:sprites', g, m, 20);
    }

    {
      const { g, buf } = instanced(chipGeometry(), chips);
      this.chipBuf = buf;
      const A = attr('fx0', 'vec4'), C = attr('fx1', 'vec4'), R = attr('fx2', 'vec4'), K = attr('fx3', 'vec4');
      const ang = R.x, seed = R.y, kind = K.x, settled = K.y;
      const gp: N = positionGeometry;
      const isChunk = step(kind, 0.5), isShard = step(0.5, kind).mul(step(kind, 1.5)), isLeaf = step(1.5, kind).mul(step(kind, 2.5)), isPaper = step(2.5, kind).mul(step(kind, 3.5)), isPanel = step(3.5, kind);
      const jit = fract(sin(gp.dot(vec3(12.9, 78.2, 37.7)).add(seed.mul(91))).mul(437.58)).mul(0.7).add(0.65);
      const sq = vec3(gp.x.sign().mul(min(abs(gp.x).mul(2), 1)), gp.y, gp.z.sign().mul(min(abs(gp.z).mul(2), 1)));
      const leaf = vec3(gp.x.mul(1.25), gp.y.add(abs(gp.z).mul(4)), gp.z.mul(0.8));
      const panel = vec3(sq.x.mul(1.2).mul(jit), gp.y, sq.z.mul(0.7).mul(jit));
      const shape = mix(mix(mix(mix(leaf, sq, isPaper), vec3(gp.x.mul(1.4), gp.y, gp.z.mul(0.6)).mul(jit), isShard), gp.mul(jit), isChunk), panel, isPanel);
      const scale = vec3(R.w, R.z, 1).mul(A.w);
      const axis = vec3(sin(seed.mul(50)), cos(seed.mul(31)).mul(0.6), cos(seed.mul(77))).normalize();
      const spin = (v: N): N => {
        const c = cos(ang), s = sin(ang);
        const tumbled = v.mul(c).add(axis.cross(v).mul(s)).add(axis.mul(axis.dot(v)).mul(c.oneMinus()));
        const flat = vec3(v.x.mul(c).sub(v.z.mul(s)), v.y, v.x.mul(s).add(v.z.mul(c)));
        return mix(tumbled, flat, settled);
      };
      const m = new FxMaterial(0.3, 0.25);
      m.light = new ChipLight(varying(K.z)); m.roughnessNode = float(0.35);
      m.positionNode = A.xyz.add(spin(shape.mul(scale)));
      const gn = attr('normal', 'vec3');
      const nrm = mix(gn.div(vec3(R.w, max(R.z, 0.15), 1)).normalize(), vec3(0, gn.y.sign(), 0), isLeaf.add(isPaper));
      m.normalNode = (cameraViewMatrix as N).mul(vec4(varying(spin(nrm)), 0)).xyz.normalize();
      const vC: N = varying(C);
      const vL: N = varying(vec2(isLeaf.mul(float(1).sub(smoothstep(0.0, 0.12, abs(gp.z)))), 0));
      m.colorNode = vec4(vC.rgb.mul(float(1).sub(vL.x.mul(0.3))), 1);
      m.emissiveNode = vec3(1, 0.35, 0.08).mul(vC.a).mul(this.glow);
      this.chips = mesh('fx:chips', g, m, 0);
    }

    {
      const g = new THREE.BufferGeometry();
      const buf = (this.decalBuf = new THREE.InterleavedBuffer(decals.data, DSTRIDE));
      g.setAttribute('position', new THREE.InterleavedBufferAttribute(buf, 3, 0));
      g.setAttribute('uv', new THREE.InterleavedBufferAttribute(buf, 2, 3));
      g.setAttribute('fxc', new THREE.InterleavedBufferAttribute(buf, 4, 5));
      g.setAttribute('fxp', new THREE.InterleavedBufferAttribute(buf, 4, 9));
      const idx = new Uint32Array(decals.cap * 6);
      for (let i = 0; i < decals.cap; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.setDrawRange(0, 0);
      const C = attr('fxc', 'vec4'), P = attr('fxp', 'vec4'), uv = attr('uv', 'vec2');
      const age = (this.time as N).sub(P.x).div(max(P.y, 0.01));
      const v: N = varying(vec4(uv, float(1).sub(smoothstep(0.6, 1, age)), P.z));
      const vC: N = varying(C);
      const strip = step(v.w, 1.5);
      const rut = step(0.5, v.w).mul(step(v.w, 1.5));
      const tri = (x: N): N => fract(x).sub(0.5).abs().mul(0.8).add(0.3);
      const tuv = atlasUv(float(14), mix(v.xy, vec2(v.x.mul(0.35).add(0.32), tri(v.y.mul(0.12))), strip));
      const u = abs(v.x.sub(0.5)).mul(2), fine = float(1).sub(smoothstep(0.04, 0.2, (TSL as N).fwidth(v.x)));
      const t: N = (texture(tex, tuv) as N).level(0.5).toVar();
      const groove = (at: number): N => smoothstep(0.03, 0.1, abs(u.sub(at)));
      const grain = positionWorld.xz.mul(23);
      const grit = sin(grain.x.add(sin(grain.y.mul(0.7)).mul(2))).mul(sin(grain.y)).mul(fine).mul(0.1).add(0.9);
      const ribs = mix(float(0.88), groove(0.16).mul(groove(0.48)).mul(0.4).add(0.6), fine);
      const patch = sin(v.y.mul(1.3)).mul(sin(v.y.mul(0.47).add(1))).mul(0.1).add(0.95);
      const body = float(1).sub(smoothstep(0.72, 1, u));
      const skid = body.mul(ribs).mul(mix(0.82, 1.05, smoothstep(0.1, 0.7, u))).mul(t.g.mul(0.35).add(0.75)).mul(patch).mul(grit);
      const lug = mix(float(0.8), smoothstep(0.1, 0.35, abs(fract(v.y.mul(5).add(u.mul(0.7))).sub(0.5))).mul(0.35).add(0.65), fine);
      const dust = float(1).sub(smoothstep(0.3, 1, u.add(t.g.mul(0.4)).sub(0.2))).mul(lug).mul(patch);
      const tread = mix(t.a, mix(smeared(skid, v, t.g, fine), dust, rut), strip);
      const m = new FxMaterial(0);
      m.normalNode = (cameraViewMatrix as N).mul(vec4(0, 1, 0, 0)).xyz;
      m.colorNode = vec4(vC.rgb, 1);
      const g2 = v.xy.sub(0.5), edge = max(abs(g2.x), abs(g2.y));
      const grate = smoothstep(0.5, 0.47, edge).mul(max(step(0.4, edge), mix(0.55, 1, step(0.5, fract(v.y.mul(9))))));
      m.opacityNode = mix(tread, grate, step(4.5, v.w)).mul(vC.a).mul(v.z).saturate();
      Object.assign(m, { transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
      this.decals = mesh('fx:decals', g, m, 5);
    }
    this.group.add(this.decals, this.chips, this.soft);
  }

  sync(soft: Pool, chips: Pool, decals: Decals, cam: THREE.Vector3, now: number) {
    this.time.value = now;
    const s = soft.packSoft(cam.x, cam.y, cam.z), c = chips.packChips();
    (this.soft.geometry as THREE.InstancedBufferGeometry).instanceCount = s;
    (this.chips.geometry as THREE.InstancedBufferGeometry).instanceCount = c;
    this.soft.visible = s > 0; this.chips.visible = c > 0;
    if (s) upload(this.softBuf, 0, s * STRIDE);
    if (c) upload(this.chipBuf, 0, c * STRIDE);
    if (decals.hi > decals.lo) {
      this.decalBuf.addUpdateRange(decals.lo * 4 * DSTRIDE, (decals.hi - decals.lo) * 4 * DSTRIDE);
      this.decalBuf.needsUpdate = true;
      decals.lo = Infinity; decals.hi = 0;
    }
    this.decals.geometry.setDrawRange(0, decals.used * 6);
    this.decals.visible = decals.used > 0 && (now < decals.until || decals.visible);
    if (this.atlas.pending && (this.soft.visible || this.decals.visible)) this.atlas.ensure();
  }

  shine(l: Lamps) {
    for (let i = 0; i < LAMPS; i++) {
      const u = this.lamps[i];
      u.p.value.fromArray(l.pos, i * 4); u.c.value.fromArray(l.col, i * 4); u.d.value.fromArray(l.dir, i * 4);
    }
  }

  light(f: { x: number; y: number; z: number; power: number; hold: number }, level: number, t: number, dt: number) {
    const l = this.lamp;
    const want = f.hold > 0 ? 30 * f.power * level * (0.8 + 0.12 * Math.sin(t * 23) + 0.08 * Math.sin(t * 37.1)) : 0;
    l.intensity += (want - l.intensity) * (1 - Math.exp(-dt * 15));
    if (f.hold > 0) l.position.set(f.x, f.y + 1.3, f.z);
    if (want > 0.05 && !l.parent) this.group.add(l);
    else if (want <= 0.05 && l.intensity < 0.05 && l.parent) l.removeFromParent();
  }

  get drawCalls() { return +this.soft.visible + +this.chips.visible + +this.decals.visible; }
}
