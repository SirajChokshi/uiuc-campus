import * as THREE from 'three/webgpu';
import type { Split } from './hillclimb/mem-tex-split.ts';
import {
  abs, attribute, cameraPosition, clamp, float, floor, fract, max, min, mix, mx_noise_float,
  positionWorld, pow, reference, sin, step, texture, uniform, uv, varying, vec2, vec3, smoothstep, oneMinus, length, hash,
} from 'three/tsl';
import type { EnvUniforms } from '../render/api.ts';
import { shopGlass } from './glass.ts';

type N = any;

export const STATE_W = 64;

export class SignMaterials {
  readonly night = uniform(0);
  readonly clock = uniform(0);
  readonly state: THREE.DataTexture;
  readonly solid: THREE.MeshStandardNodeMaterial;
  readonly window: THREE.MeshStandardNodeMaterial;
  readonly glow: THREE.MeshBasicNodeMaterial;
  private stateH: number;
  split: Split | null = null;

  constructor(count: number, env?: EnvUniforms, small = false) {
    this.stateH = Math.max(1, Math.ceil((count + 1) / STATE_W));
    const data = new Uint8Array(STATE_W * this.stateH * 4).fill(255);
    this.state = new THREE.DataTexture(data, STATE_W, this.stateH, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.state.needsUpdate = true;

    this.solid = this.makeSolid();
    this.window = shopGlass(this.night, (slot) => this.look(slot), env, small);
    this.glow = this.makeGlow();
  }

  setState(i: number, on: number, vary = 1) {
    const d = this.state.image.data as Uint8Array, o = (i + 1) * 4;
    d[o] = Math.round(on * 255); d[o + 1] = Math.round(vary * 255);
  }

  private look(slot: N): N {
    const x = slot.mod(STATE_W), y = floor(slot.div(STATE_W));
    return varying(texture(this.state, vec2(x.add(0.5).div(STATE_W), y.add(0.5).div(this.stateH))).level(float(0) as N));
  }

  private makeSolid() {
    const m = new THREE.MeshStandardNodeMaterial();
    const base: N = attribute('color', 'vec3'), s: N = attribute('surf', 'vec4'), g: N = attribute('glow', 'vec3');
    const st = this.look(g.z);
    const p: N = positionWorld;
    const dist: N = length((positionWorld as N).sub(cameraPosition)), fade: N = oneMinus(smoothstep(12, 45, dist));
    const big: N = mx_noise_float(p.mul(1.3)), fine: N = (mx_noise_float(p.mul(vec3(9, 9, 9))) as N).mul(fade);
    const grainN: N = (mx_noise_float(p.mul(vec3(3, 40, 3))) as N).mul(fade);
    const kind = s.z, is = (k: number): N => step(abs(kind.sub(k)) as N, 0.5);
    const t: N = uv();
    const masonry = (su: number, sv: number, k: number): { mortar: N; tone: N } => {
      const row: N = floor(t.y.mul(sv)), cell: N = vec2(t.x.mul(su).add(row.mul(0.5)), t.y.mul(sv));
      const f: N = fract(cell), edge: N = min((min(f.x, oneMinus(f.x)) as N).div(su), (min(f.y, oneMinus(f.y)) as N).div(sv));
      const on: N = (oneMinus(smoothstep(6, 22, dist)) as N).mul(is(k));
      return { mortar: (oneMinus(smoothstep(0.003, 0.009, edge)) as N).mul(on), tone: (hash((floor(cell) as N).x.add(row.mul(57)).add(5000)) as N).sub(0.5).mul(on) };
    };
    const br = masonry(4.4, 13, 6), bl = masonry(1.4, 3, 3), tl = masonry(9, 9, 7);
    const slat: N = (oneMinus(smoothstep(0.08, 0.2, fract(t.x.mul(11)))) as N).mul(oneMinus(smoothstep(8, 26, dist))).mul(is(8));
    const seamP: N = (oneMinus(smoothstep(0.004, 0.012, abs((fract(t.x.mul(0.8)) as N).sub(0.5)).div(0.8))) as N).mul(fade).mul(is(9));
    const mortar: N = br.mortar.add(bl.mortar.mul(0.6)).add(tl.mortar.mul(1.1)), tone: N = br.tone.mul(0.35).add(bl.tone.mul(0.1)).add(tl.tone.mul(0.14)).sub(slat.mul(0.7)).sub(seamP.mul(0.45));

    let k: N = float(1).add(big.mul(0.06)).add(fine.mul(0.05));
    k = k.add(grainN.mul(0.22).mul(is(1).add(is(8)))).add((mx_noise_float(p.mul(vec3(14, 1.5, 14))) as N).mul(0.08).mul(is(2)));
    k = k.add(big.mul(0.1).add(fine.mul(0.12)).mul(is(3))).add((mx_noise_float(p.mul(11)) as N).mul(0.45).mul(is(5))).add(tone);
    const c: N = mix(base.mul(k), base.mul(1.25).add(0.05), mortar.mul(0.6)).mul(s.w);
    m.colorNode = max(c, vec3(0));
    m.roughnessNode = clamp(s.x.add(fine.mul(0.08)), 0.05, 1);
    m.metalnessNode = s.y;
    m.emissiveNode = base.mul(g.x.mul(this.night).mul(st.x).add(g.y));
    return m;
  }

  atlas(tex: THREE.Texture, masked = false) {
    const G = (this.graph ??= this.makeAtlas());
    const m = new THREE.MeshStandardNodeMaterial({ map: tex, roughness: 0.55, metalness: 0 });
    if (masked) { m.opacityNode = G.a; m.alphaTest = 0.35; }
    m.colorNode = G.color; m.emissiveNode = G.glow;
    m.userData.weather = false;
    this.split?.join(m);
    return m;
  }

  private graph?: { a: N; color: N; glow: N };
  private makeAtlas() {
    const tex: N = this.split?.sample ?? (reference('material.map', 'texture', null) as N).sample(uv());
    const raw: N = tex.rgb, tc: N = raw.mul(attribute('color', 'vec3'));
    const g: N = attribute('glow', 'vec4'), bgc: N = attribute('back', 'vec4');
    const small: N = min(min(bgc.x, bgc.y), bgc.z), span: N = float(0.03).add((max(max(bgc.x, bgc.y), bgc.z) as N).add(small).mul(0.12));
    const even: N = step(1.001, bgc.w), letter: N = mix(mix(bgc.w, float(1), smoothstep(span.mul(0.4), span.mul(1.5).add(0.04), length(raw.sub(bgc.xyz)))), float(1), even);
    const st = this.look(g.z);
    const t: N = (this.clock as N).add(g.w.mul(13));
    const burst: N = (smoothstep(0.97, 0.99, sin(t.mul(0.45)) as N) as N);
    const jitter: N = mix(float(1), step(0.35, fract((sin(floor(t.mul(13))) as N).mul(4375.85))), burst);
    const fl: N = mix(float(1), mix(float(0.35), float(1), jitter), step(0.5, g.w));
    return { a: tex.a, color: tc, glow: raw.mul(letter).mul(g.x.mul(this.night).mul(st.x).mul(fl).add(g.y.mul(oneMinus(this.night)).mul(st.x))) };
  }

  private makeGlow() {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    const c: N = attribute('color', 'vec3'), g: N = attribute('glow', 'vec3');
    const st = this.look(g.z);
    const q: N = uv();
    const r: N = length(q.mul(2).sub(1));
    const radial: N = pow(clamp(oneMinus(r), 0, 1) as N, 2);
    const side: N = smoothstep(0, 0.25, q.x).mul(smoothstep(0, 0.25, oneMinus(q.x)) as N);
    const spill: N = (pow(clamp(oneMinus(q.y), 0, 1) as N, 1.8) as N).mul(side);
    m.colorNode = c.mul(mix(radial, spill, g.y) as N).mul(g.x).mul(this.night).mul(st.x);
    return m;
  }
}

function dropCanvas(t: THREE.Texture) {
  const cv = t.image as HTMLCanvasElement;
  t.source.data = { width: cv.width, height: cv.height };
  t.source.dataReady = false;
  t.onUpdate = null;
  cv.width = cv.height = 0;
}

export function canvasTex(cv: HTMLCanvasElement, once = false) {
  const t = new THREE.CanvasTexture(cv);
  if (once) t.onUpdate = dropCanvas;
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

export function disposePage(t: THREE.Texture) {
  t.dispose();
  if (t.source.dataReady) dropCanvas(t);
}
