
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Ctx, Quality } from '../../../core/types.ts';
import { CLUMP, FOAM, FOUNTAINS, G, MIST, SEGMENTS, STREAM, STRIDE, piecesAt, type Stand } from './water-pool-jets.ts';
import { sprayTexels } from './water-pool-spraytex.ts';

type N = any;
const T: N = TSL;
const { If, float, vec2, vec3, vec4, mix, max, min, clamp, smoothstep, saturate, dot, abs, fract, sin, cos, length, normalize, cross, pow } = T;

const TIERS: Record<Quality, { k: number; reach: number; tex: number }> = {
  low: { k: 0.3, reach: 110, tex: 128 },
  medium: { k: 0.5, reach: 160, tex: 256 },
  high: { k: 0.8, reach: 220, tex: 256 },
  ultra: { k: 1, reach: 260, tex: 256 },
};

const THIN = T.property('float', 'sprayThin');

class SprayLight extends THREE.LightingModel {
  override direct({ lightDirection, lightColor, reflectedLight, lightNode }: N) {
    const sun = !!(lightNode?.light?.isSunLight || lightNode?.light?.isDirectionalLight);
    const wrap = dot(T.normalView, lightDirection).mul(0.5).add(0.5);
    const mu = saturate(dot(T.positionViewDirection.negate(), lightDirection));
    const onward = pow(mu, 4).mul(mix(0.5, 1.3, THIN));
    const k = wrap.mul(0.55).add(onward);
    reflectedLight.directDiffuse.addAssign(lightColor.mul(T.diffuseColor.rgb).mul(k.mul(sun ? 1 / Math.PI : 0.6 / Math.PI)));
  }
  override indirect(b: N) {
    const { irradiance, reflectedLight } = b.context;
    reflectedLight.indirectDiffuse.addAssign(irradiance.mul(T.diffuseColor.rgb).mul(1.1 / Math.PI));
  }
}

class SprayMaterial extends THREE.MeshStandardNodeMaterial {
  place: () => void = () => {};
  shade: (b: N) => void = () => {};
  override setupPosition(b: THREE.NodeBuilder) { this.place(); return super.setupPosition(b); }
  override setupDiffuseColor(b: THREE.NodeBuilder) { this.shade(b); super.setupDiffuseColor(b); }
  override setupLightingModel() { return new SprayLight() as unknown as THREE.PhysicalLightingModel; }
}

function strip() {
  const g = new THREE.InstancedBufferGeometry(), P: number[] = [], I: number[] = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    P.push(-1, i / SEGMENTS, 0, 1, i / SEGMENTS, 0);
    if (i) { const o = i * 2; I.push(o - 2, o - 1, o, o - 1, o + 1, o); }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(I);
  return g;
}

export function sprayMaterial(U: { time: N; wind: N; reach: N; pixel: N }, tex: THREE.Texture) {
  const [A, B, C, D, E] = [0, 1, 2, 3, 4].map((i) => T.attribute(`spray${i}`, 'vec4'));
  const Q = T.property('vec4', 'sprayQ'), S = T.property('vec4', 'sprayS'), W = T.property('vec3', 'sprayW');
  const ALB = T.property('vec4', 'sprayC'), NRM = T.property('vec3', 'sprayN');

  const place = () => {
    const q = T.positionGeometry.xy, kind = C.w, life = A.w, seed = D.x, time = U.time;
    const cam = T.cameraWorldMatrix, right = cam.mul(vec4(1, 0, 0, 0)).xyz, up = cam.mul(vec4(0, 1, 0, 0)).xyz;
    const cyc = time.div(life).add(B.w).toVar(), age = fract(cyc).toVar();
    const pos = vec3(0).toVar(), o1 = Q, o2 = S;
    const fromMid = length(T.cameraPosition.xz.sub(E.xy));
    const far = smoothstep(U.reach.mul(0.75), U.reach, fromMid).oneMinus().toVar();
    If(kind.lessThan(CLUMP + 0.5), () => {
      const t = float(0).toVar(), fade = float(1).toVar().toStack();
      If(kind.lessThan(STREAM + 0.5), () => { t.assign(mix(D.y, D.z, q.y)); }).Else(() => {
        const head = age.mul(life.add(D.y));
        t.assign(clamp(head.sub(q.y.oneMinus().mul(D.y)), 0, life));
        fade.assign(smoothstep(0.05, 0.4, age));
      });
      const u = t.div(life).toVar();
      const born = time.sub(t).toVar();
      const gust = sin(born.mul(0.9).add(E.x)).mul(0.35).add(sin(born.mul(2.3).add(E.y)).mul(0.15)).add(1);
      const push = U.wind.xz.mul(gust).mul(E.w).mul(0.05).toVar();
      const waver = vec2(sin(born.mul(5.1).add(seed.mul(40))), cos(born.mul(4.3).add(seed.mul(70)))).mul(C.y.mul(0.35)).mul(u);
      const off = push.mul(t.mul(t)).add(waver).toVar();
      const c = A.xyz.add(B.xyz.mul(t)).add(vec3(off.x, t.mul(t).mul(-G / 2), off.y)).toVar();
      const dir = normalize(vec3(B.x, B.y.sub(t.mul(G)), B.z).add(vec3(push.x, 0, push.y).mul(t.mul(2))).add(vec3(0, 1e-4, 0))).toVar();
      const toEye = T.cameraPosition.sub(c).toVar(), dist = max(length(toEye), 0.05).toVar(), eye = toEye.div(dist);
      const s0 = cross(dir, eye).toVar(), sl = length(s0).toVar();
      const side = T.select(sl.greaterThan(0.05), s0.div(max(sl, 0.05)), right);
      const w = mix(C.x, C.y, mix(T.sqrt(u), smoothstep(0, 0.6, u), D.w)).toVar(), px = dist.mul(U.pixel).mul(1.2), wide = max(w, px).toVar();
      pos.assign(c.add(side.mul(q.x.mul(wide))));
      o1.assign(vec4(q.x, u, born, q.y));
      const rate = T.reciprocal(max(life, 0.3)).mul(1.7);
      o1.z.assign(rate.mul(t).negate().add(fract(time.mul(rate))));
      o2.assign(vec4(C.z.mul(fade).mul(w.div(wide)).mul(smoothstep(0.2, 1.2, dist)).mul(far), clamp(C.y.div(max(life, 0.3).mul(1.6)), 0.12, 0.6), 0, 0));
    }).ElseIf(kind.lessThan(MIST + 0.5), () => {
      const c = A.xyz.add(B.xyz.add(vec3(U.wind.x, 0, U.wind.z).mul(E.w.mul(0.25))).mul(age.mul(life))).toVar();
      const r = mix(C.x, C.y, age), an = seed.mul(6.283).add(age.mul(0.6)), y = q.y.mul(2).sub(1);
      const o = vec2(q.x.mul(cos(an)).sub(y.mul(sin(an))), q.x.mul(sin(an)).add(y.mul(cos(an))));
      pos.assign(c.add(right.mul(o.x).add(up.mul(o.y)).mul(r)));
      o1.assign(vec4(q.x, y, age, seed));
      o2.assign(vec4(C.z.mul(sin(age.mul(Math.PI))).mul(smoothstep(r, r.mul(3), length(T.cameraPosition.sub(c)))).mul(far), r, 0, 0));
    }).ElseIf(kind.lessThan(FOAM + 0.5), () => {
      const y = q.y.mul(2).sub(1);
      pos.assign(A.xyz.add(vec3(q.x, 0, y).mul(C.x)));
      o1.assign(vec4(q.x, y, D.y, seed));
      o2.assign(vec4(C.z.mul(far), C.x, 0, 0));
    }).Else(() => {
      const toEye = T.cameraPosition.sub(A.xyz), side = normalize(vec3(toEye.z, 0, toEye.x.negate()).add(vec3(1e-4, 0, 0)));
      const grow = sin(age.mul(Math.PI));
      pos.assign(A.xyz.add(side.mul(q.x.mul(C.x).mul(age.mul(0.6).add(0.7)))).add(vec3(0, q.y.mul(C.y).mul(grow.mul(0.6).add(0.6)), 0)));
      o1.assign(vec4(q.x, q.y, age, seed));
      o2.assign(vec4(C.z.mul(grow).mul(far), C.x, 0, 0));
    });
    const out = vec3(pos.x.sub(E.x), 0.6, pos.z.sub(E.y));
    W.assign(normalize(normalize(out).add(normalize(T.cameraPosition.sub(pos)).mul(0.35))));
    T.positionLocal.assign(pos);
  };

  const vQ = T.varying(Q), vS = T.varying(S), vW = T.varying(W), vK = T.varying(vec4(C.w, D.x, D.w, E.z));
  const Z = T.texture(tex);
  const shade = () => {
    const kind = vK.x, seed = vK.y, froth = vK.z, P = T.positionWorld;
    const a = float(0).toVar(), tone = float(1).toVar(), nrm = normalize(vW).toVar();
    const st = vec2(vQ.x.mul(vS.y).add(seed.mul(7.3)), vQ.z.add(seed.mul(3.1))).toVar();
    const gx = st.dFdx().toVar(), gy = st.dFdy().toVar();
    const fl = vQ.xy.mul(max(vS.y.mul(0.9), 0.6)).toVar(), fx = fl.dFdx().toVar(), fy = fl.dFdy().toVar();
    const sq = vQ.xy.mul(0.35).add(seed.mul(5.1)).toVar(), sx = sq.dFdx().toVar(), sy = sq.dFdy().toVar();
    If(kind.lessThan(CLUMP + 0.5), () => {
      const n1 = Z.sample(st).grad(gx, gy).toVar();
      const k2 = vec2(1.6, 2);
      const n2 = Z.sample(st.mul(k2).add(0.37)).grad(gx.mul(k2), gy.mul(k2)).toVar();
      const u = vQ.y, edge = vQ.x.abs().oneMinus().toVar();
      const body = smoothstep(0, 0.8, edge);
      const breakup = smoothstep(mix(-0.1, 0.2, froth), mix(0.5, 1.0, froth), u).toVar();
      const surge = n2.z.sub(0.5).mul(mix(0.5, 0.8, froth));
      const dens = n1.x.mul(0.6).add(n2.x.mul(0.4)).add(surge).toVar();
      const cut = mix(mix(0.4, 0.15, froth), mix(0.78, 0.66, froth), breakup);
      const rope = smoothstep(cut.sub(0.15), cut.add(0.3), dens.add(body.sub(0.6).mul(0.5)));
      const beads = saturate(max(n1.y, n2.y).mul(1.6)).mul(smoothstep(0, 0.35, edge)).toVar();
      const veil = body.mul(body).mul(froth).mul(saturate(n1.z.mul(0.6).add(surge))).mul(mix(1, 0.7, breakup));
      a.assign(max(rope.mul(body).mul(mix(1, 0.65, breakup)).mul(mix(0.75, 1, froth)), beads.mul(0.9)).add(veil));
      If(kind.greaterThan(0.5), () => {
        const puff = saturate(length(vec2(vQ.x, vQ.w.mul(2).sub(1))).oneMinus());
        a.assign(max(smoothstep(0.35, 0.8, dens.add(puff.mul(0.5)).sub(0.25)).mul(froth), beads).mul(smoothstep(0, 0.5, puff)));
      });
      a.mulAssign(smoothstep(0, 0.04, u).mul(smoothstep(0.65, 1, u).mul(mix(0.3, 0.6, froth)).oneMinus()));
      tone.assign(saturate(dens).mul(0.7).add(0.5).add(beads.mul(0.5)).mul(mix(mix(0.95, 0.75, froth), 1.1, smoothstep(0, 3, P.y.sub(vK.w)))));
      THIN.assign(saturate(a.oneMinus()));
    }).ElseIf(kind.lessThan(MIST + 0.5), () => {
      const n = Z.sample(sq.add(vec2(0, vQ.z.mul(0.2)))).grad(sx, sy).z;
      const r = saturate(length(vQ.xy).oneMinus());
      a.assign(r.mul(r).mul(smoothstep(0.2, 0.8, n.add(r.mul(0.3)))).mul(smoothstep(0, vS.y, P.y.sub(vK.w))));
      THIN.assign(1);
    }).ElseIf(kind.lessThan(FOAM + 0.5), () => {
      const r = length(vQ.xy).toVar(), ring = smoothstep(0.2, 1, r).oneMinus();
      const dir = vQ.xy.div(max(r, 0.05));
      const ph = fract(U.time.mul(0.5)).toVar(), ph2 = fract(U.time.mul(0.5).add(0.5)).toVar(), wgt = abs(ph.mul(2).sub(1)).oneMinus();
      const f1 = Z.sample(fl.sub(dir.mul(ph.mul(0.25)))).grad(fx, fy), f2 = Z.sample(fl.sub(dir.mul(ph2.mul(0.25))).add(0.5)).grad(fx, fy);
      const f = mix(f2, f1, wgt).toVar();
      a.assign(smoothstep(ring.oneMinus(), ring.oneMinus().add(0.6), f.w.mul(0.75).add(f.z.mul(0.3))).mul(smoothstep(0, 0.4, ring)));
      nrm.assign(vec3(0, 1, 0));
      THIN.assign(0);
    }).Else(() => {
      const n = Z.sample(vec2(sq.x.mul(1.5), sq.y.sub(vQ.z.mul(0.5)))).grad(sx, sy).toVar();
      const shape = saturate(length(vec2(vQ.x, vQ.y.mul(0.9))).oneMinus());
      a.assign(smoothstep(0.1, 0.7, shape.mul(1.4).add(n.x.sub(0.6)).add(n.y.mul(0.5))).mul(smoothstep(0, 0.15, vQ.y)));
      THIN.assign(0.5);
    });
    ALB.assign(vec4(vec3(0.72, 0.77, 0.8).mul(tone), saturate(a.mul(vS.x))));
    NRM.assign(nrm);
  };

  const m = new SprayMaterial({ roughness: 1, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  m.name = 'world.jets';
  m.userData.weather = false; m.userData.noOcclude = true;
  m.place = place; m.shade = shade;
  m.colorNode = ALB.rgb; m.opacityNode = ALB.a;
  m.normalNode = T.cameraViewMatrix.mul(vec4(NRM, 0)).xyz;
  return m;
}

type Placed = Stand & { away?: boolean; owner?: { off?: boolean } };
interface Model { e: { id: string }; steps: readonly { made?: unknown }[] }

export const liveSpray = (id: string) => Object.hasOwn(FOUNTAINS, id);
export const frozenSpray = (id: string, material: string) => liveSpray(id) && material.startsWith('spray');

const placed = new WeakMap<object, [Placed, Model][]>();
export function placeFountain(by: object, o: Placed, m: Model) {
  if (!liveSpray(m.e.id)) return;
  let l = placed.get(by);
  if (!l) placed.set(by, (l = []));
  l.push([o, m]);
}

interface Live { o: Placed; m: Model; r: number; h: number; near?: Float32Array; far?: Float32Array; now?: Float32Array }

export class LiveSpray {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private by: object;
  private sites: Live[] = [];
  private held: (Float32Array | undefined)[] = [];
  private buf!: THREE.InstancedInterleavedBuffer;
  private tier: (typeof TIERS)[Quality];
  private U = { time: T.uniform(0), wind: T.uniform(new THREE.Vector3(1.5, 0, -1)), reach: T.uniform(200), pixel: T.uniform(0.0015) };
  private ball = new THREE.Sphere();
  private size = new THREE.Vector2();
  private ctx: Ctx;

  constructor(ctx: Ctx, by: object) {
    this.ctx = ctx; this.by = by;
    this.tier = TIERS[ctx.config.quality] ?? TIERS.high;
    this.U.reach.value = this.tier.reach;
    const n = this.tier.tex, tex = new THREE.DataTexture(sprayTexels(n), n, n);
    tex.name = 'world.jets'; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
    this.mesh = new THREE.Mesh(strip(), sprayMaterial(this.U, tex));
    Object.assign(this.mesh, { name: 'world.jets', frustumCulled: false, matrixAutoUpdate: false, castShadow: false, receiveShadow: true, visible: false, renderOrder: 10 });
    this.alloc(1024);
    ctx.scene.add(this.mesh);
  }

  private alloc(cap: number) {
    const g = strip();
    this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * STRIDE), STRIDE, 1);
    for (let i = 0; i < STRIDE / 4; i++) g.setAttribute(`spray${i}`, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4));
    g.instanceCount = 0;
    this.mesh.geometry.dispose(); this.mesh.geometry = g;
  }

  view(cam: THREE.PerspectiveCamera, f: THREE.Frustum, t: number) {
    const from = placed.get(this.by);
    if (!from) return;
    for (let i = this.sites.length; i < from.length; i++) {
      const [o, m] = from[i], F = FOUNTAINS[m.e.id];
      this.sites.push({ o, m, r: F.r * o.sx, h: F.h * o.sy });
    }
    const { x, z } = cam.position;
    let changed = false, total = 0;
    for (let i = 0; i < this.sites.length; i++) {
      const L = this.sites[i], o = L.o;
      let now: Float32Array | undefined;
      const d = Math.abs(o.x - x) < this.tier.reach ? Math.hypot(o.x - x, o.z - z) : Infinity;
      if (d < this.tier.reach && !o.away && !o.owner?.off && L.m.steps.some((s) => s.made)) {
        this.ball.center.set(o.x, o.y + L.h / 2, o.z); this.ball.radius = Math.hypot(L.r, L.h / 2) + 1;
        if (f.intersectsSphere(this.ball)) {
          const edge = (30 + L.h * 8) * (L.now && L.now === L.near ? 1.1 : 1);
          now = d > edge ? (L.far ??= piecesAt(L.m.e.id, o, this.tier.k, true)!) : (L.near ??= piecesAt(L.m.e.id, o, this.tier.k)!);
          L.now = now; total += now.length;
        }
      }
      if (this.held[i] !== now) { this.held[i] = now; changed = true; }
    }
    if (changed) {
      if (total > this.buf.array.length) this.alloc(Math.ceil((total / STRIDE) * 1.3));
      const arr = this.buf.array as Float32Array;
      let n = 0;
      for (const p of this.held) if (p) { arr.set(p, n); n += p.length; }
      if (n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, n); this.buf.needsUpdate = true; }
      this.mesh.geometry.instanceCount = n / STRIDE;
      this.mesh.visible = n > 0;
      this.mesh.userData.tris = (n / STRIDE) * SEGMENTS * 2;
    }
    if (!this.mesh.visible) return;
    this.U.time.value = t % 3600;
    const w = this.ctx.services.env?.uniforms?.wind?.value;
    if (w) this.U.wind.value.copy(w).clampLength(0, 6);
    this.ctx.renderer.getDrawingBufferSize(this.size);
    this.U.pixel.value = 2 / Math.max(1e-6, cam.projectionMatrix.elements[5] * Math.max(this.size.y, 64));
  }
}
