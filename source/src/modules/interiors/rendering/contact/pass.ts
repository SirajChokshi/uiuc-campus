
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { SIDES } from '../../../homes/rendering/contact/outline.ts';
import type { ContactLayer, SceneGraph as Graph } from '../../../homes/rendering/contact/pass.ts';
import { BAND, MOST, RAYS, REACH, ROWS, TRIM } from './shape.ts';

export type { ContactLayer };
export type SceneGraph = Graph & { S: { normal(st: N, p: N): N } };
type N = any;
const T: N = TSL;
const { Fn, If, Loop, float, vec2, vec3, vec4, mix, max, min, clamp, smoothstep, saturate, dot, length, exp, select } = T;

const along = (p: N, a: N, b: N): N => { const e = b.sub(a).toVar(); return saturate(dot(p.sub(a), e).div(max(dot(e, e), 1e-6))); };

export class CrowdPass {
  readonly data = new Float32Array(MOST * ROWS * 4);
  readonly fan = new Float32Array(MOST * RAYS);
  readonly corners = new Float32Array(MOST * SIDES * 3);
  n = 0;
  private rows = Array.from({ length: MOST * ROWS }, () => new THREE.Vector4());
  private boxes = Array.from({ length: MOST }, () => new THREE.Vector4());
  private sides = Array.from({ length: MOST * 3 }, () => new THREE.Vector4());
  private count = T.uniform(0, 'int').setGroup(T.renderGroup);
  private bytes = new Uint8Array(MOST * RAYS);
  private fanTex: THREE.DataTexture;
  private attr = new THREE.BufferAttribute(this.corners, 3).setUsage(THREE.DynamicDrawUsage);
  private geo = new THREE.BufferGeometry();
  private g: SceneGraph; private k: number;
  private show: (on: boolean) => void;

  constructor(g: SceneGraph, layer: ContactLayer) {
    this.g = g; this.k = layer.k;
    const tex = (this.fanTex = new THREE.DataTexture(this.bytes, RAYS, MOST, THREE.RedFormat, THREE.UnsignedByteType));
    tex.name = 'hallcontact.reach'; tex.wrapS = THREE.RepeatWrapping; tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
    const idx: number[] = [];
    for (let i = 0; i < MOST; i++) {
      for (let c = 0; c < SIDES; c++) this.corners[(i * SIDES + c) * 3 + 2] = i;
      for (let c = 1; c < SIDES - 1; c++) idx.push(i * SIDES, i * SIDES + c, i * SIDES + c + 1);
    }
    this.geo.setAttribute('position', this.attr); this.geo.setIndex(idx);
    this.show = layer.add('hallcontact.find', this.geo, vec4(T.positionGeometry.xy, 0.5, 1), this.shade(), () => this.n > 0);
  }

  attach(on: boolean) { if (!on) this.n = 0; this.show(on); }
  begin() { this.n = 0; }

  upload() {
    if (!this.n) return;
    for (let i = 0; i < this.n * ROWS; i++) this.rows[i].fromArray(this.data, i * 4);
    for (let i = 0; i < this.n * RAYS; i++) this.bytes[i] = Math.round(Math.min(1, this.fan[i] / REACH) * 255);
    const C = this.corners, d = new Float64Array(SIDES);
    for (let i = 0; i < this.n; i++) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      d.fill(-Infinity);
      for (let c = 0; c < SIDES; c++) {
        const x = C[(i * SIDES + c) * 3], y = C[(i * SIDES + c) * 3 + 1];
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        for (let s = 0; s < SIDES; s++) { const a = (s / SIDES) * Math.PI * 2; d[s] = Math.max(d[s], x * Math.cos(a) + y * Math.sin(a)); }
      }
      this.boxes[i].set(x0, y0, x1, y1);
      for (let s = 0; s < 3; s++) this.sides[i * 3 + s].fromArray(d, s * 4);
    }
    this.count.value = this.n;
    this.fanTex.needsUpdate = true;
    this.attr.needsUpdate = true;
    this.geo.setDrawRange(0, this.n * (SIDES - 2) * 3);
  }

  private shade(): N {
    const g = this.g, S = g.S, arr = (a: THREE.Vector4[]): N => T.uniformArray(a, 'vec4').setGroup(T.renderGroup);
    const A = arr(this.rows), X = arr(this.boxes), E = arr(this.sides), fan = T.texture(this.fanTex);
    const G = g.buf.indirect;
    const at = T.varying(T.positionGeometry.xyz);
    return Fn(() => {
      const v = at.toVar(), mine = T.int(T.floor(v.z.add(0.5))).toVar();
      const shade = float(0).toVar(), free = float(1).toVar();
      const boxed = (i: N): N => { const r = X.element(i).toVar(); return v.x.greaterThanEqual(r.x).and(v.y.greaterThanEqual(r.y)).and(v.x.lessThanEqual(r.z)).and(v.y.lessThanEqual(r.w)); };
      Loop({ start: 0, end: mine, type: 'int', name: 'e' }, ({ e }: N) => {
        If(boxed(e), () => {
          let inside: N = float(1);
          for (let q = 0; q < 3; q++) {
            const s4 = E.element(e.mul(3).add(q)).toVar();
            for (let j = 0; j < 4; j++) {
              const a = ((q * 4 + j) / SIDES) * Math.PI * 2;
              inside = inside.mul(T.step(dot(v.xy, vec2(Math.cos(a), Math.sin(a))), s4['xyzw'[j]]));
            }
          }
          free.mulAssign(inside.oneMinus());
        });
      });
      If(free.greaterThan(0), () => {
        const st = T.floor(T.screenCoordinate.xy).mul(this.k).add(0.5).mul(S.texel).toVar(), d = S.dist(st).toVar();
        const G4 = G.sample(st).toVar(), tag = G4.a;
        If(d.lessThan(30).and(tag.greaterThan(0.25)).and(tag.lessThan(0.75)).and(G4.r.greaterThanEqual(0)), () => {
          const view = S.pos(st, d).toVar();
          const face = smoothstep(0.55, 0.85, S.dir(S.normal(st, view)).y).toVar();
          If(face.greaterThan(0), () => {
            const p = S.world(view).toVar(), sun = g.sunlit(st).toVar();
            Loop({ start: 0, end: this.count, type: 'int', name: 'i' }, ({ i }: N) => {
              const b = float(i).toVar(), base = i.mul(ROWS).toVar(), row = (r: number): N => A.element(base.add(r));
              const C = row(0).toVar(), rel = p.sub(C.xyz).toVar(), far = length(rel.xz).toVar();
              If(far.lessThan(C.w).and(T.abs(rel.y).lessThan(row(2).w)), () => {
                const L = row(1).toVar(), B = row(2).toVar(), k = B.x, half = B.y, lean = B.z, band = B.w;
                const stairs = T.step(BAND.level + 0.01, band).toVar();
                const hips = row(11).toVar(), under = row(12).w.toVar(), head = row(13).xyz.toVar();
                const turn = T.atan(rel.z, rel.x.add(1e-5)).div(Math.PI * 2).add(0.5 / RAYS);
                const room = fan.sample(vec2(turn, b.add(0.5).div(MOST))).level(0).r.mul(REACH).toVar();
                const inside = select(room.greaterThan(REACH - 0.02), float(1), smoothstep(room.sub(0.02), room.add(0.06), far).oneMinus());
                const level = smoothstep(band.mul(0.5), band, T.abs(rel.y)).oneMinus().toVar();
                const touch = float(0).toVar(), cast = float(0).toVar();
                const limb = (a: N, e: N, r0: number, r1: number, gain: N | number) => {
                  const ha = max(a.y.sub(p.y), 0).toVar(), he = max(e.y.sub(p.y), 0).toVar();
                  const qa = a.xz.add(L.xy.mul(ha)).toVar(), qe = e.xz.add(L.xy.mul(he)).toVar();
                  const t = along(p.xz, qa, qe).toVar(), h = mix(ha, he, t).toVar();
                  const r = mix(float(r0), float(r1), t).mul(k).toVar(), soft = h.mul(0.24).add(0.035).toVar();
                  const cover = smoothstep(r.sub(soft.mul(0.7)), r.add(soft), length(p.xz.sub(mix(qa, qe, t)))).oneMinus();
                  const fade = r.mul(3).div(r.mul(3).add(soft)).mul(exp(h.mul(-0.6)));
                  const o = cover.mul(fade).mul(gain).toVar();
                  cast.assign(max(cast, o).add(min(cast, o).mul(0.2)));
                };
                const away = L.xy.div(max(length(L.xy), 1e-3)).toVar();
                const nudge = vec3(away.x, 0, away.y).mul(lean.mul(0.022)).toVar();
                const legs: N[][] = [];
                for (let s = 0; s < 2; s++) {
                  const heel = row(3 + s * 4).xyz.toVar(), ball = row(4 + s * 4).xyz.toVar(), tip = row(5 + s * 4).xyz.toVar(), knee = row(6 + s * 4).xyz.toVar();
                  legs.push([mix(heel, ball, 0.5).toVar(), knee]);
                  const back = mix(heel, ball, 0.3).add(nudge).toVar(), front = mix(tip, ball, 0.6).add(nudge).toVar();
                  If(length(p.xz.sub(mix(back.xz, front.xz, 0.5))).lessThan(0.75), () => {
                    const t = along(p.xz, back.xz, front.xz).toVar(), q = mix(back, front, t).toVar(), off = p.xz.sub(q.xz).toVar(), r = length(off).toVar();
                    const gap = max(q.y.sub(p.y).sub(0.025), 0).toVar();
                    const out = max(r.sub(half.mul(0.9)), 0).toVar();
                    const side = dot(off, away).div(max(r, 1e-3));
                    const lee = mix(float(1), mix(float(0.6), float(1), smoothstep(-0.7, 0.6, side)), lean).toVar();
                    const arch = mix(float(1), float(0.8), smoothstep(0.1, 0.55, T.abs(t.sub(0.4))));
                    const core = exp(out.div(gap.mul(0.4).add(mix(float(0.025), float(0.05), lee))).negate()).mul(exp(gap.mul(-12)));
                    const near = smoothstep(0, gap.mul(0.8).add(mix(float(0.08), float(0.18), lee)), out).oneMinus().toVar();
                    const o = core.mul(0.8).add(near.mul(near).mul(0.4).mul(exp(gap.mul(-5)))).mul(lee).mul(arch);
                    touch.assign(max(touch, min(o, 1).mul(level).mul(smoothstep(0.05, mix(float(0.12), float(0.16), stairs), p.y.sub(q.y)).oneMinus())));
                  });
                }
                If(L.z.greaterThan(0).and(level.greaterThan(0)), () => {
                  const thigh = hips.w.mul(0.6).add(0.4).toVar();
                  for (const [foot, knee] of legs) { limb(foot, knee, 0.07, 0.09, 1); limb(knee, hips.xyz, 0.095, 0.12, thigh); }
                  limb(hips.xyz, head, 0.2, 0.14, hips.w);
                  cast.assign(min(cast.mul(1.25), 1).mul(L.z));
                  const m0 = legs[0][0].xz, m1 = legs[1][0].xz, u = along(p.xz, m0, m1);
                  const pool = smoothstep(k.mul(0.12), k.mul(0.68), length(p.xz.sub(mix(m0, m1, u)).sub(L.xy.mul(0.25)))).oneMinus().toVar();
                  cast.assign(max(cast, pool.mul(mix(pool, float(1), 0.5)).mul(under)));
                });
                const a = touch.mul(L.w).mul(sun.mul(0.3).oneMinus()), c = cast.mul(sun.oneMinus()).mul(level);
                const both = max(a, c).add(min(a, c).mul(0.3));
                shade.assign(max(shade, clamp(min(both, 0.9).mul(face).mul(inside).mul(smoothstep(C.w.mul(0.8), C.w, far).oneMinus()), 0, 1)));
              });
            });
          });
        });
      });
      return shade.mul(TRIM).oneMinus();
    })();
  }
}
