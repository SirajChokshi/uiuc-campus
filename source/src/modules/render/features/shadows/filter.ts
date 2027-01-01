import * as THREE from 'three/webgpu';
import { T, Fn, If, Loop, float, vec2, vec3, vec4, mix, max, min, dot, saturate, smoothstep, step, type N } from '../../tsl.ts';
import { CRISPNESS } from './crisp.ts';
import { rawDepth } from './raw-depth.ts';

const ROWS = 4, GOLDEN = 2.399963;

type Pt = [number, number];
const disc = (n: number, turn = 0): Pt[] => Array.from({ length: n }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / n), a = i * GOLDEN + turn;
  return [r * Math.cos(a), r * Math.sin(a)];
});
const gate = (rim: number): Pt[] => [[0, 0], [0.3, 0.08], [-0.3, -0.08],
  ...Array.from({ length: rim }, (_, i): Pt => { const a = (i / rim) * 2 * Math.PI + 1.2; return [0.88 * Math.cos(a), 0.88 * Math.sin(a)]; })];
const SMALL = disc(4, 0.4).map(([x, y]): Pt => [x * 1.2, y * 1.2]);

export interface FilterSpec {
  soft: number;
  search: number;
  gate: number;
  taps: number;
}

type Receiver = 'solid' | 'leaf' | 'grass' | 'person' | 'volume' | 'face' | 'locks';

function receiverOf(b: N): Receiver {
  const m = b.material, model = b.context.lightingModel, o = b.object;
  const std = m?.isMeshStandardNodeMaterial || m?.isMeshStandardMaterial;
  if (std && model && !(model instanceof THREE.PhysicalLightingModel)) return 'volume';
  const named = m?.userData?.receiver;
  if (named === 'face' || named === 'locks') return named;
  if ((model?.leaf && model?.glow) || m.receivedShadowPositionNode) return 'leaf';
  if (o?.name === 'nature:grass') return 'grass';
  if (o?.isSkinnedMesh) return 'person';
  for (let p = o; p; p = p.parent) if (p.name === 'character' || p.name === 'crowd') return 'person';
  return 'solid';
}

const LOOK: Record<Receiver, { normal: number; lift: number; pad: number; soft: number; plane: number; open: number }> = {
  solid: { normal: 1, lift: 0.5, pad: 0, soft: 1.05, plane: 6, open: 0 },
  grass: { normal: 0.6, lift: 0.6, pad: 0.02, soft: 1.2, plane: 6, open: 0 },
  person: { normal: 1.3, lift: 1, pad: 0.03, soft: 1.6, plane: 2.5, open: 0 },
  face: { normal: 1.5, lift: 1.2, pad: 0.015, soft: 2.2, plane: 3, open: 0 },
  locks: { normal: 0.6, lift: 1.2, pad: 0.03, soft: 2, plane: 0, open: 0 },
  leaf: { normal: 0, lift: 1.2, pad: 0.12, soft: 2.4, plane: 0, open: 0.035 },
  volume: { normal: 0, lift: 1, pad: 0.1, soft: 2, plane: 0, open: 0 },
};

export class SoftFilter {
  readonly params = new THREE.Vector4(0.00465, 0.001, 0, 0);
  private rows: THREE.Vector4[];
  private arr: N;
  private P: N;
  private cmp: N;
  private raw: ((st: N, layer: N) => N) | null;
  private count: number;
  private size: number;
  private reversed: boolean;
  private spec: FilterSpec;
  private strength: N;

  constructor(renderer: THREE.WebGPURenderer, map: THREE.DepthTexture, size: number, count: number, spec: FilterSpec, strength: N) {
    this.count = count; this.size = size; this.strength = strength;
    this.reversed = !!(renderer as N).reversedDepthBuffer;
    this.rows = Array.from({ length: count * ROWS }, () => new THREE.Vector4());
    for (let i = 0; i < count; i++) this.off(i);
    this.arr = T.uniformArray(this.rows, 'vec4').setGroup(T.renderGroup);
    this.P = T.uniform(this.params).setGroup(T.renderGroup);
    this.cmp = T.texture(map);
    this.raw = rawDepth(renderer, map, size, this.cmp);
    this.spec = this.raw ? spec : { ...spec, soft: 0 };
  }

  get reach() { return this.spec.taps * 0.75; }

  off(i: number) {
    const k = i * ROWS;
    this.rows[k].set(0, 0, 0, 2); this.rows[k + 1].set(0, 0, 0, 2); this.rows[k + 2].set(0, 0, 0, 0);
    this.rows[k + 3].set(-1e9, -2e9, 1, 1);
  }

  place(i: number, m: THREE.Matrix4, cam: THREE.OrthographicCamera) {
    const e = m.elements, k = i * ROWS, range = cam.far - cam.near, s = this.reversed ? -range : range;
    this.rows[k].set(e[0], e[4], e[8], e[12]);
    this.rows[k + 1].set(-e[1], -e[5], -e[9], 1 - e[13]);
    this.rows[k + 2].set(e[2] * s, e[6] * s, e[10] * s, (this.reversed ? 1 - e[14] : e[14]) * range);
    this.rows[k + 3].z = (cam.right - cam.left) / this.size;
    this.rows[k + 3].w = range;
  }
  span(i: number, end: number, fade: number) { const r = this.rows[i * ROWS + 3]; r.x = end; r.y = fade; }

  private row(i: N, k: number): N { return this.arr.element(typeof i === 'number' ? T.int(i * ROWS + k) : i.mul(T.int(ROWS)).add(T.int(k))); }
  private stored(z: N, inv: N): N { return this.reversed ? z.mul(inv).oneMinus() : z.mul(inv); }

  maps() {
    return { count: this.count, size: this.size, params: this.P, strength: this.strength,
      row: (i: N, k: number): N => this.row(i, k),
      lit: (st: N, i: N, z: N, inv: N): N => this.cmp.sample(st).depth(i).compare(this.stored(z, inv)) };
  }

  build(b: N, needed?: N): N {
    const kind = receiverOf(b), L = LOOK[kind], n = this.count, spec = this.spec, size = this.size, plane = L.plane > 0;
    const depth = T.positionView.z.negate().toVar();
    const pos = T.shadowPositionWorld.toVar();
    const nrm = kind === 'grass' ? vec3(0, 1, 0) : T.normalWorldGeometry.toVar();
    const out = float(1).toVar('shadowValue');

    const first = T.int(n).toVar();
    for (let i = n - 1; i >= 0; i--) first.assign(depth.lessThan(this.row(i, 3).x).select(T.int(i), first));

    const thin = kind === 'leaf' ? 0.67 : 1;

    If(needed ? first.lessThan(n).and(needed) : first.lessThan(n), () => {
      const head = this.row(first, 3).toVar();
      const blend = smoothstep(head.y, head.x, depth).toVar();
      const final = this.row(min(first.add(T.int(1)), T.int(n - 1)), 3).x.lessThanEqual(head.x).toVar();
      const last = first.add(blend.greaterThan(0).and(final.not()).select(T.int(2), T.int(1))).toVar();
      const sum = float(0).toVar();
      const pixel = depth.mul(this.P.y).mul(0.5).toVar(), angle = this.P.x;
      const grain = T.interleavedGradientNoise(T.screenCoordinate.xy).sub(0.5).toVar();

      Loop({ start: first, end: last, type: 'int', name: 'cs' }, ({ cs }: N) => {
        const A = this.row(cs, 0).toVar(), B = this.row(cs, 1).toVar(), C = this.row(cs, 2).toVar(), D = this.row(cs, 3).toVar();
        const W = C.xyz.toVar(), texel = D.z.toVar(), inv = D.w.reciprocal().toVar(), uvM = float(1 / size).div(texel).toVar();
        const crisp = kind === 'solid' ? this.P.z : null;
        const tight = crisp ? mix(1, CRISPNESS.bias, crisp) : 1, narrow = crisp ? mix(1, CRISPNESS.kernel, crisp) : 1;
        const p = pos.sub(W.mul(texel.mul(L.lift).mul(tight).add(L.pad))).toVar();
        let g: N = null;
        if (plane) {
          const ndl = dot(nrm, W).negate().toVar();
          const slope = T.sqrt(saturate(ndl.mul(ndl).oneMinus()));
          const f = nrm.mul(ndl.lessThan(0).select(float(-1), float(1))).toVar();
          p.addAssign(f.mul(texel.mul(slope.add(0.3).mul(L.normal)).mul(tight)));
          g = vec2(dot(A.xyz, f), dot(B.xyz, f)).div(uvM).div(max(T.abs(ndl), 0.02)).clamp(-L.plane, L.plane).mul(texel.mul(size)).toVar();
        }
        const st = vec2(dot(A.xyz, p).add(A.w), dot(B.xyz, p).add(B.w)).toVar();
        const z = dot(W, p).add(C.w).toVar();
        const at = (o: N): N => (plane ? z.add(dot(g, o)) : z);
        const tap = (o: N): N => this.cmp.sample(st.add(o)).depth(cs).compare(this.stored(at(o), inv));
        const mean = (K: Pt[], r: N): N => T.add(...K.map(([x, y]) => tap(vec2(x, y).mul(r)))).mul(1 / K.length);

        const least = texel.mul(L.soft).mul(narrow).toVar();
        const ahead = this.row(min(cs.add(T.int(1)), T.int(n - 1)), 3).z.mul(L.soft * 0.85).mul(crisp ? mix(1, 0.45, crisp) : 1);
        let f0: N = mix(least, cs.equal(first).and(final).select(least, max(least, ahead)), smoothstep(D.y.mul(crisp ? mix(0.65, 0.85, crisp) : 0.65), D.y, depth));
        f0 = max(f0, min(pixel, texel.mul(3)));
        if (L.open) f0 = max(f0, min(float(L.open), texel.mul(5)));
        const lo = f0.toVar(), s = float(1).toVar();

        const fixed = () => { s.assign(mean(SMALL, angle.mul(20).clamp(lo, max(lo, texel.mul(1.8))).mul(uvM).toVar())); };
        if (spec.soft > 0 && kind !== 'volume') {
          If(cs.lessThan(spec.soft), () => {
            const hi = max(lo, min(texel.mul(cs.equal(0).select(float(this.reach), float(this.reach * 0.7))), angle.mul(45))).toVar();
            const su = hi.mul(uvM).toVar();
            const G = gate(spec.gate);
            const lit = mean(G, max(su, texel.mul(uvM).mul(3)).toVar()).toVar();
            s.assign(step(0.5, lit));
            If(lit.greaterThan(0.001).and(lit.lessThan(0.999)), () => {
              const acc = vec2(0).toVar(), margin = texel.mul(1.5).add(0.01).reciprocal().toVar();
              for (const [x, y] of [[0, 0] as Pt, ...disc(Math.round(spec.search * thin) - 1, 0.7)]) {
                const o = vec2(x, y).mul(su.mul(1.1)).toVar(), d = this.raw!(st.add(o), cs);
                const gap = min(at(o).sub((this.reversed ? d.oneMinus() : d).mul(D.w)), 100).toVar();
                const w = saturate(gap.mul(margin)).toVar();
                acc.addAssign(vec2(gap.mul(w), w));
              }
              const rt = acc.x.div(max(acc.y, 0.05)).mul(angle).clamp(lo, hi).div(texel).toVar();
              If(rt.lessThan(1.9), () => { s.assign(mean(SMALL, rt.mul(1 / size).toVar())); }).Else(() => {
                const many = rt.greaterThan(4).toVar(), N1 = Math.round(spec.taps * 1.33 * thin), N0 = Math.round(spec.taps * 0.67 * thin);
                const cnt = many.select(T.int(N1), T.int(N0)).toVar(), invN = many.select(float(1 / N1), float(1 / N0)).toVar();
                const turn = grain.mul(saturate(rt.sub(3).mul(0.25)).mul(1.6)).add(0.3).toVar();
                const dir = vec2(T.cos(turn), T.sin(turn)).toVar();
                const ru = rt.mul(1.1 / size).toVar(), tot = float(0).toVar();
                const c = +Math.cos(GOLDEN).toFixed(6), sn = +Math.sin(GOLDEN).toFixed(6);
                Loop({ start: 0, end: cnt, type: 'int', name: 'kt' }, ({ kt }: N) => {
                  const u = float(kt).add(0.5).mul(invN).toVar();
                  tot.addAssign(tap(dir.mul(T.sqrt(u).mul(ru)).toVar()).mul(u.mul(-0.6).add(1)));
                  dir.assign(vec2(dir.x.mul(c).sub(dir.y.mul(sn)), dir.x.mul(sn).add(dir.y.mul(c))));
                });
                s.assign(tot.mul(invN).mul(1 / 0.7));
              });
            });
          }).Else(fixed);
        } else fixed();

        sum.addAssign(s.mul(cs.equal(first).select(blend.oneMinus(), blend)));
      });
      out.assign(sum.add(final.select(blend, float(0))));
    });
    return mix(1, out, this.strength);
  }

  vis(p: N): N {
    return Fn((b: N) => {
      const q = vec3(p).toVar(), pick = vec4(0, 0, 0, -1).toVar();
      for (let i = this.count - 1; i >= 0; i--) {
        const A = this.row(i, 0).toVar(), B = this.row(i, 1).toVar(), C = this.row(i, 2).toVar(), D = this.row(i, 3).toVar();
        const st = vec2(dot(A.xyz, q).add(A.w), dot(B.xyz, q).add(B.w)).toVar();
        const z = dot(C.xyz, q).add(C.w).sub(D.z.mul(1.5)).toVar(), e = T.abs(st.sub(0.5));
        const inside = max(e.x, e.y).lessThan(0.495).and(z.lessThan(D.w));
        pick.assign(inside.select(vec4(st, this.stored(max(z, 0), D.w.reciprocal()), i), pick));
      }
      const layer = T.int(max(pick.w, 0).add(0.5)), st = pick.xy;
      let v: N = float(1);
      if (b.shaderStage === 'fragment') v = this.cmp.sample(st).depth(layer).compare(pick.z);
      else if (this.raw) { const d = this.raw(st, layer); v = this.reversed ? step(d, pick.z) : step(pick.z, d); }
      return mix(1, v, step(0, pick.w));
    })();
  }
}
