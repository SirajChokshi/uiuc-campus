

import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { GLASS_METAL, GLASS_ROUGH } from '../glass-look.ts';

type N = any;
const T: N = TSL;
const { Fn, If, float, vec2, vec3, vec4, mix, max, min, step, smoothstep, floor, fract } = T;

interface Night { night: N; busy: N; glow(key: string, make: () => N): N }

type Dressed = THREE.MeshStandardNodeMaterial & {
  _shellMask?: THREE.Vector4;
  _shellLook?: THREE.Vector2;
};

interface Graph { color: N; rough: N; metal: N; glow: N }

function graph(night: Night): Graph {
  const glass = T.property('float'), light = T.property('vec3');
  const color = Fn(() => {
    const at = T.uv().toVar(), base = vec3(T.materialColor).toVar();
    const M = T.materialReference('_shellMask', 'vec4'), S = T.materialReference('_shellLook', 'vec2');
    const mask = T.materialReference('emissiveMap', 'texture'), own = T.materialReference('map', 'texture');
    const k = mask.sample(at).toVar();
    const size = M.xy, ux = at.dFdx(), uy = at.dFdy();
    const foot = max(T.length(ux.mul(size)), T.length(uy.mul(size))).toVar();
    const near = smoothstep(0.35, 0.9, foot).oneMinus().mul(S.y).toVar();
    const c = floor(T.positionGeometry.div(vec3(M.z, M.w, M.z)).add(0.5));
    const id = fract(T.sin(T.dot(c, vec3(12.9898, 78.233, 37.719)).add(S.x)).mul(43758.5453)).toVar();
    const on = step(id.add(0.0001), night.busy.sub(0.45).div(0.55).clamp(0, 1)).toVar();
    const lit = (v: N) => { const e = mix(v.b, v.r, on); return e.mul(e); };
    glass.assign(k.g);
    const glow = float(lit(k)).toVar();
    If(near.greaterThan(0.01), () => {
      const px = vec2(1).div(size).toVar(), tap = (o: N) => mask.sample(at.add(o.mul(px))).level(0).toVar();
      const D = [vec2(1.25, 1.25), vec2(-1.25, 1.25), vec2(1.25, -1.25), vec2(-1.25, -1.25)];
      const t = D.map(tap), c = tap(vec2(0));
      const all = [c, ...t];
      const hi = all.slice(1).reduce((m: N, v: N) => max(m, v.g), c.g).toVar(), lo = all.slice(1).reduce((m: N, v: N) => min(m, v.g), c.g).toVar();
      const grad = vec2(t[0].g.add(t[2].g).sub(t[1].g).sub(t[3].g), t[0].g.add(t[1].g).sub(t[2].g).sub(t[3].g)).toVar();
      const way = grad.div(max(T.length(grad), 1e-3)).toVar();
      const clean = smoothstep(0.5, 0.8, hi.sub(lo)).mul(smoothstep(0.7, 0.9, hi)).toVar();
      const sure = max(clean, smoothstep(0.7, 0.9, lo)).toVar();
      const edge = max(foot.mul(0.7), 0.03).toVar();
      const crisp = smoothstep(float(0.5).sub(edge), float(0.5).add(edge), c.g).toVar();
      glass.assign(mix(k.g, crisp, near.mul(sure)));

      const sum = (fn: (v: N) => N) => all.slice(1).reduce((m: N, v: N) => m.add(fn(v)), fn(c));
      const cover = max(sum((v) => v.g.mul(v.g)), 0.05);
      const mean = sum((v) => lit(v).mul(v.g)).div(cover).toVar();
      const here = lit(c).div(max(c.g, 0.5));
      const peak = all.slice(1).reduce((m: N, v: N) => max(m, lit(v)), lit(c));
      const filled = mix(mix(mean, here, smoothstep(0.5, 1, c.g).mul(0.6)), max(mean, peak.mul(0.6)), 0.5).min(1.5);
      const pane = smoothstep(0.15, 0.4, hi);
      glow.assign(mix(glow, filled.mul(crisp), near.mul(pane).mul(sure)));

      If(clean.greaterThan(0.01), () => {
        const n = way.mul(1.25).mul(px).toVar();
        const inside = own.sample(at.add(n)).level(0).rgb, outside = own.sample(at.sub(n)).level(0).rgb;
        const rim = smoothstep(0.1, 0.5, T.length(grad));
        base.assign(mix(base, mix(outside, inside, crisp), near.mul(clean).mul(rim)));
      });
    });
    const from = fract(id.mul(91.7).add(0.37)).mul(0.45).add(0.2);
    const shine = vec3(T.materialReference('emissive', 'color')).mul(glow).mul(smoothstep(from, from.add(0.08), night.night));
    const graze = T.normalView.dot(T.positionViewDirection).abs().clamp(0, 1).oneMinus().pow(3);
    const sheen = vec3(0.5, 0.62, 0.8).mul(0.035).mul(graze.mul(2.5).add(1)).mul(glass).mul(smoothstep(0.1, 0.7, night.night).oneMinus());
    light.assign(shine.add(sheen));
    return vec4(base, 1);
  })();
  return { color, rough: mix(float(T.materialReference('roughness', 'float')), float(GLASS_ROUGH), glass), metal: glass.mul(GLASS_METAL), glow: vec3(light) };
}

export interface Finish { seed?: number; cell?: readonly number[];   crisp?: number }

export function dressShell(m: Dressed, night: Night, { seed = 0, cell = [3, 4], crisp = 1 }: Finish = {}) {
  if (!m.emissiveMap) return;
  const img = m.emissiveMap.image as { width: number; height: number } | undefined;
  m._shellMask = new THREE.Vector4(img?.width || 1, img?.height || 1, Math.max(cell[0], 1), Math.max(cell[1], 1));
  m._shellLook = new THREE.Vector2(seed % 997, crisp);
  let made: Graph | undefined;
  const get = () => (made ??= graph(night));
  m.colorNode = night.glow('farshell:c', () => get().color);
  m.roughnessNode = night.glow('farshell:r', () => get().rough);
  m.metalnessNode = night.glow('farshell:m', () => get().metal);
  m.emissiveNode = night.glow('farshell:e', () => get().glow);
}

export function crispness(px: ArrayLike<number>, w: number, h: number) {
  const g = (i: number) => px[i * 4 + 1];
  let any = 0, core = 0;
  for (let y = 2; y < h - 2; y += 2) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x, v = g(i);
    if (v < 64) continue;
    any++;
    if (v > 200 && g(i - 2) > 200 && g(i + 2) > 200 && g(i - 2 * w) > 200 && g(i + 2 * w) > 200) core++;
  }
  return any ? THREE.MathUtils.smoothstep(core / any, 0.08, 0.2) : 0;
}
