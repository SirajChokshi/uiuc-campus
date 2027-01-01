import type { Host } from '../../features.ts';
import type { Screen } from '../../screen.ts';
import { T, float, vec2, vec4, mix, type N } from '../../tsl.ts';
import { LOCAL } from './cine.ts';

export const DAYTONE_CLEAR = 1;

export const clearStrength = (fx: string | null) => ((fx ?? '').split(',').includes('-daytoneclear') ? 0 : Math.min(1, Math.max(0, DAYTONE_CLEAR)));

export const CLEAR = {
  far: 0.97,
  above: 0.2,
};

export function clearCell(broad: number, around: number, cover: number, strength = 1): [number, number] {
  const w = 1 - strength * (1 - cover);
  return [broad * w, LOCAL.hold + CLEAR.above + (around - LOCAL.hold - CLEAR.above) * w];
}

const pending = new WeakMap<object, ClearSky>();

export class ClearSky {
  private S: Screen;
  private far: number;
  private strength: number;

  constructor(S: Screen, far: number, strength: number) { this.S = S; this.far = far * CLEAR.far; this.strength = strength; }

  static prepare(h: Host, S: Screen, ev: N) {
    const k = clearStrength(h.ctx.config.params.get('fx'));
    if (k > 0) pending.set(ev, new ClearSky(S, h.ctx.camera.far, k));
    else pending.delete(ev);
  }
  static of(ev: N) { return pending.get(ev); }

  cell(st: N, x: N, y: N, z: N): N {
    const [W, H] = LOCAL.grid;
    const taps = [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]].map(([i, j]) => T.step(this.S.dist(st.add(vec2(i / W, j / H))), this.far));
    const w = taps.reduce((a: N, b: N) => a.add(b)).mul(0.25 * this.strength).add(1 - this.strength).toVar();
    return vec4(x.mul(w), mix(float(LOCAL.hold + CLEAR.above), y, w), z, 1);
  }
}
