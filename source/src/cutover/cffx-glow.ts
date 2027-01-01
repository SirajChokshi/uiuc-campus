import * as THREE from 'three/webgpu';
import { solveGrade } from '../modules/render/features/grade/model.ts';
import { T, float, mix, type N } from '../modules/render/tsl.ts';
import type { Any } from './api.ts';



export const SPARE = 0.2;
export const LEAST = 0.15;
const ATTR_STORAGE = 3;

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function glowKept(ev: number, was: number, gain: number, night: number) {
  const k = Math.min(1, Math.max(LEAST, 2 ** (was + SPARE - ev) / gain));
  return k + (1 - k) * smooth(0.2, 0.6, night);
}

export class EffectGlow {
  readonly node: N;
  private u: N = T.uniform(new THREE.Vector4(0, 0, 0, 0));
  private buf: GPUBuffer;
  private env: () => Any;
  private weight = 0;
  private age = 0;
  private was = 0;

  constructor(r: Any, env: () => Any) {
    this.env = env;
    const attr: Any = new (THREE as Any).StorageBufferAttribute(1, 4);
    this.buf = r.backend.device.createBuffer({ label: 'cffx.glow', size: 16, usage: 0x88 });
    r.backend.get(attr).buffer = this.buf;
    r._attributes.update(attr, ATTR_STORAGE);
    const ex: N = T.storage(attr, 'vec4').toReadOnly();
    const e = T.vec4(ex.element(T.int(0)));
    const k = T.exp2(this.u.x.sub(e.x)).clamp(LEAST, 1);
    this.node = mix(float(1), k, this.u.y.mul(T.step(0.5, e.w)));
  }

  follow(enc: GPUCommandEncoder, ev: GPUBuffer, gain: number) {
    enc.copyBufferToBuffer(ev, 0, this.buf, 0, 16);
    const E = this.env(), s = E.host.state, night: number = E.night ?? 0;
    if (this.age-- <= 0) {
      this.age = 15;
      this.was = solveGrade({ weather: s.weather, deck: s.deck, sunY: E.sunDirection.y, moonY: 0.5, snow: E.snow ?? 0, indoors: false }).base;
    }
    this.weight = 1 - smooth(0.2, 0.6, night);
    this.u.value.x = this.was + SPARE - Math.log2(gain);
  }

  around(draw: () => void) {
    this.u.value.y = this.weight;
    try { draw(); } finally { this.u.value.y = 0; }
  }
}
