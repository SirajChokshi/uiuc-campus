import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { SIDES } from './outline.ts';
import { BODIES, RAYS, REACH, ROWS, TRIM } from './shape.ts';

type N = any;
const T: N = TSL;
const { Fn, If, float, vec2, vec3, vec4, mix, max, min, clamp, smoothstep, saturate, dot, length, exp, select } = T;

export interface SceneGraph {
  S: { texel: N; dist(st: N): N; pos(st: N, d: N): N; world(p: N): N; dir(v: N): N };
  buf: { normal: N; indirect: N };
  sunlit(st?: N): N;
}
export interface ContactLayer {
  readonly k: number;
  add(name: string, geometry: THREE.BufferGeometry, vertex: N, kept: N, live: () => boolean): (on: boolean) => void;
}

const along = (p: N, a: N, b: N): N => { const e = b.sub(a).toVar(); return saturate(dot(p.sub(a), e).div(max(dot(e, e), 1e-6))); };

export class ContactPass {
  readonly rows = Array.from({ length: BODIES * ROWS }, () => new THREE.Vector4());
  readonly data = new Float32Array(BODIES * ROWS * 4);
  readonly fan = new Float32Array(BODIES * RAYS);
  readonly corners = new Float32Array(BODIES * SIDES * 3);
  private attr = new THREE.BufferAttribute(this.corners, 3).setUsage(THREE.DynamicDrawUsage);
  private geo = new THREE.BufferGeometry();
  private bytes = new Uint8Array(BODIES * RAYS);
  private fanTex: THREE.DataTexture;
  private g: SceneGraph; private k: number;
  private show: (on: boolean) => void;
  n = 0;

  constructor(g: SceneGraph, layer: ContactLayer) {
    this.g = g; this.k = layer.k;
    const tex = (this.fanTex = new THREE.DataTexture(this.bytes, RAYS, BODIES, THREE.RedFormat, THREE.UnsignedByteType));
    tex.name = 'homecontact.reach'; tex.wrapS = THREE.RepeatWrapping; tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
    const idx: number[] = [];
    for (let i = 0; i < BODIES; i++) {
      for (let c = 0; c < SIDES; c++) this.corners[(i * SIDES + c) * 3 + 2] = i;
      for (let c = 1; c < SIDES - 1; c++) idx.push(i * SIDES, i * SIDES + c, i * SIDES + c + 1);
    }
    this.geo.setAttribute('position', this.attr); this.geo.setIndex(idx);
    this.show = layer.add('homecontact.find', this.geo, vec4(T.positionGeometry.xy, 0.5, 1), this.shade(), () => this.n > 0);
  }

  attach(on: boolean) { if (!on) this.n = 0; this.show(on); }

  upload() {
    const d = this.data;
    for (let i = 0; i < this.n * ROWS; i++) this.rows[i].fromArray(d, i * 4);
    for (let i = 0; i < this.n * RAYS; i++) this.bytes[i] = Math.round(Math.min(1, this.fan[i] / REACH) * 255);
    this.fanTex.needsUpdate = true;
    this.attr.needsUpdate = true;
    this.geo.setDrawRange(0, this.n * (SIDES - 2) * 3);
  }

  private shade(): N {
    const g = this.g, S = g.S, A = T.uniformArray(this.rows, 'vec4').setGroup(T.renderGroup), fan = T.texture(this.fanTex);
    const { indirect: G, normal: NB } = g.buf;
    const who = T.varying(T.positionGeometry.z);
    return Fn(() => {
      const st = T.floor(T.screenCoordinate.xy).mul(this.k).add(0.5).mul(S.texel).toVar();
      const b = T.floor(who.add(0.5)).toVar(), base = T.int(b).mul(ROWS).toVar(), row = (i: number): N => A.element(base.add(i));
      const kept = float(1).toVar();
      const d = S.dist(st).toVar(), p = S.world(S.pos(st, d)).toVar();
      const C = row(0).toVar(), rel = p.sub(C.xyz).toVar(), far = length(rel.xz).toVar();
      If(d.lessThan(30).and(far.lessThan(C.w)).and(T.abs(rel.y).lessThan(row(2).w)), () => {
        const tag = G.sample(st).a.toVar();
        const face = smoothstep(0.55, 0.85, S.dir(T.normalize(NB.sample(st).xyz.add(vec3(0, 1e-5, 0)))).y).toVar();
        If(tag.greaterThan(0.25).and(tag.lessThan(0.75)).and(face.greaterThan(0)), () => {
          const sun = g.sunlit(st).toVar();
          const L = row(1).toVar(), B = row(2).toVar(), k = B.x, half = B.y, lean = B.z, band = B.w;
          const hips = row(11).toVar(), stair = row(12).w.toVar(), head = row(13).xyz.toVar();
          const level = smoothstep(band.mul(0.6), band, T.abs(rel.y)).oneMinus();
          const turn = T.atan(rel.z, rel.x.add(1e-5)).div(Math.PI * 2).add(0.5 / RAYS);
          const room = fan.sample(vec2(turn, b.add(0.5).div(BODIES))).level(0).r.mul(REACH).toVar();
          const inside = select(room.greaterThan(REACH - 0.02), float(1), smoothstep(room.sub(0.02), room.add(0.06), far).oneMinus());
          const mask = level.mul(inside).mul(smoothstep(C.w.mul(0.8), C.w, far).oneMinus()).toVar();

          const touch = float(0).toVar(), cast = float(0).toVar();
          const limb = (a: N, e: N, r0: number, r1: number, gain: N | number) => {
            const ha = max(a.y.sub(p.y), 0).toVar(), he = max(e.y.sub(p.y), 0).toVar();
            const qa = a.xz.add(L.xy.mul(ha)).toVar(), qe = e.xz.add(L.xy.mul(he)).toVar();
            const t = along(p.xz, qa, qe).toVar(), h = mix(ha, he, t).toVar();
            const r = mix(float(r0), float(r1), t).mul(k).toVar(), soft = h.mul(0.24).add(0.035).toVar();
            const dist = length(p.xz.sub(mix(qa, qe, t)));
            const cover = smoothstep(r.sub(soft.mul(0.7)), r.add(soft), dist).oneMinus();
            const fade = r.mul(3).div(r.mul(3).add(soft)).mul(exp(h.mul(-0.6)));
            const o = cover.mul(fade).mul(gain).toVar();
            cast.assign(max(cast, o).add(min(cast, o).mul(0.2)));
          };
          const away = L.xy.div(max(length(L.xy), 1e-3)).toVar();
          for (let s = 0; s < 2; s++) {
            const h4 = row(3 + s * 4).toVar(), b4 = row(4 + s * 4).toVar(), t4 = row(5 + s * 4).toVar(), knee = row(6 + s * 4).xyz.toVar();
            const heel = h4.xyz, ball = b4.xyz, tip = t4.xyz;
            const flat = (q: N): N => vec3(q.x, mix(q.y, h4.w, stair), q.z);
            const nudge = vec3(away.x, 0, away.y).mul(lean.mul(0.022)).toVar();
            const back = flat(mix(heel, ball, 0.3)).add(nudge).toVar(), front = flat(mix(tip, ball, 0.6)).add(nudge).toVar();
            const t = along(p.xz, back.xz, front.xz).toVar(), q = mix(back, front, t).toVar(), off = p.xz.sub(q.xz).toVar(), r = length(off).toVar();
            const gap = mix(max(q.y.sub(p.y).sub(0.025), 0), b4.w, stair).toVar();
            const out = max(r.sub(half.mul(0.55)), 0).toVar();
            const side = dot(off, away).div(max(r, 1e-3));
            const lee = mix(float(0.85), mix(float(0.25), float(1), smoothstep(-0.7, 0.6, side)), lean).toVar();
            const arch = mix(float(1), float(0.65), smoothstep(0.1, 0.55, T.abs(t.sub(0.4))));
            const core = exp(out.div(gap.mul(0.4).add(mix(float(0.014), float(0.036), lee))).negate()).mul(exp(gap.mul(-12)));
            const near = smoothstep(0, gap.mul(0.8).add(mix(float(0.04), float(0.12), lee)), out).oneMinus().toVar();
            const o = core.mul(0.75).add(near.mul(near).mul(0.25).mul(exp(gap.mul(-5)))).mul(lee).mul(arch);
            const under = mix(smoothstep(0.05, 0.1, p.y.sub(q.y)).oneMinus(), smoothstep(0.02, 0.04, T.abs(p.y.sub(h4.w))).oneMinus().mul(t4.w), stair);
            touch.assign(max(touch, o.mul(under)));
            const drop = smoothstep(0.04, 0.16, h4.w.sub(p.y)).mul(stair).toVar();
            limb(flat(mix(heel, ball, 0.5)), knee, 0.07, 0.09, drop.oneMinus());
            limb(knee, hips.xyz, 0.095, 0.12, hips.w.mul(0.6).add(0.4).mul(drop.mul(0.5).oneMinus()));
          }
          limb(hips.xyz, head, 0.2, 0.14, hips.w);
          const a = touch.mul(L.w).mul(sun.mul(0.3).oneMinus()).mul(face), c = min(cast.mul(1.25), 1).mul(L.z).mul(sun.oneMinus()).mul(face);
          kept.assign(clamp(max(a, c).mul(mask).mul(TRIM).oneMinus(), 0, 1));
        });
      });
      return kept;
    })();
  }
}
