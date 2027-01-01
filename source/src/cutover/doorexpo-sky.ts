import type { Any } from './api.ts';
import { doorexpo } from './doorexpo.ts';




const PIVOT = 0.7, SHARE = 0.85, MOST = 3.6;

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

export function skyLift(sunY: number, deck = 0) {
  const T = doorexpo.tune;
  return T.lift * smooth(T.low, T.high, sunY) * (1 - Math.min(1, Math.max(0, deck)));
}

export function skyExposure(lift: number, env: Any, share = 0) {
  const live = !!env?.live, s = live ? Math.min(1, Math.max(0, num(share))) : 0;
  const pivot = PIVOT + s * num(env?.exposure) * 0.5;
  const k = 1 + s * ((1 - 0.6 * num(env?.night)) * (1 - 0.85 * num(env?.deck)) - 1);
  const o = Math.min(0.9, Math.max(-0.9, lift / Math.max(k, 0.15) / MOST)), o4 = o ** 4;
  return pivot - (o / (1 - o4) ** 0.25) * (MOST / SHARE);
}

const BLEND =   `
@group(0) @binding(0) var<storage, read> kept: vec4f;
@group(0) @binding(1) var<uniform> want: vec4f;
@group(0) @binding(2) var<storage, read_write> ev: vec4f;
@compute @workgroup_size(1) fn main() {
  let k = select(1.0, want.y, kept.w > 0.5);
  ev = vec4f(mix(kept.x, want.x, k), kept.y, kept.z, 1.0);
}`;

export class SkyHold {
  private dev: GPUDevice;
  private X: Any;
  private ev: GPUBuffer;
  private kept: GPUBuffer;
  private want: GPUBuffer;
  private U = new Float32Array(4);
  private pipe: GPUComputePipeline;
  private group: GPUBindGroup;
  private on = false;
  renew = 0;
  held = false;

  static of(E: Any): SkyHold | null {
    const app = E?.app, X = app?.shade?.ultra, ev: GPUBuffer | undefined = E?.lighting?.exposure;
    if (!X?.shared?.rSky || !ev || (ev.usage & 0x8c) !== 0x8c || typeof app.hooks?.tail !== 'function') return null;
    return new SkyHold(app, X, ev);
  }

  private constructor(app: Any, X: Any, ev: GPUBuffer) {
    const d = (this.dev = app.device); this.X = X; this.ev = ev;
    this.kept = d.createBuffer({ label: 'doorexpo.kept', size: 16, usage: 0x8c });
    this.want = d.createBuffer({ label: 'doorexpo.sky', size: 16, usage: 0x48 });
    this.pipe = d.createComputePipeline({ label: 'doorexpo.sky', layout: 'auto', compute: { module: d.createShaderModule({ code: BLEND }), entryPoint: 'main' } });
    this.group = d.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: [this.kept, this.want, ev].map((buffer, binding) => ({ binding, resource: { buffer } })) });
    const H = app.hooks, tail = H.tail, run = H.run, self = this;
    let now: GPUCommandEncoder | null = null;
    H.run = function (k: string, ...a: Any[]) {
      const was = !!app.solo;
      try { return run.call(this, k, ...a); } finally {
        if (k === 'late' && now && was && !app.solo) {
          if (self.held) { self.held = false; doorexpo.stats.lent++; now.copyBufferToBuffer(self.kept, 0, ev, 0, 16); }
          if (self.renew > 0) { self.renew--; now.clearBuffer(ev, 12, 4); }
        }
      }
    };
    H.tail = function (enc: GPUCommandEncoder) {
      const T = tail.call(this, enc);
      now = self.on || self.renew > 0 ? enc : null;
      if (!now) return T;
      const copy = T.copyBufferToBuffer;
      T.copyBufferToBuffer = (src: GPUBuffer, ...a: Any[]) => (src === ev && self.held ? (enc.copyBufferToBuffer as Any)(src, ...a) : copy(src, ...a));
      return T;
    };
    this.end = () => { this.on = false; now = null; };
  }

  end: () => void;

  begin(sunY: number, k = 1) {
    const R = this.X.shared.rEnv, lift = skyLift(sunY, R?.live ? num(R.deck) : 0);
    this.U[0] = skyExposure(lift, R, this.X.shared.rEnvSky?.share) + num(this.X.U?.[this.X.AT?.post + 2]);
    this.U[1] = k;
    doorexpo.stats.lift = +lift.toFixed(3); doorexpo.stats.sky++;
    this.dev.queue.writeBuffer(this.want, 0, this.U);
    const enc = this.dev.createCommandEncoder({ label: 'doorexpo.sky' });
    if (!this.held) enc.copyBufferToBuffer(this.ev, 0, this.kept, 0, 16);
    const p = enc.beginComputePass(); p.setPipeline(this.pipe); p.setBindGroup(0, this.group); p.dispatchWorkgroups(1); p.end();
    this.dev.queue.submit([enc.finish()]);
    this.held = this.on = true;
  }

  release(afresh = false) {
    if (!this.held && !afresh) return;
    const enc = this.dev.createCommandEncoder({ label: 'doorexpo.sky' });
    if (this.held) enc.copyBufferToBuffer(this.kept, 0, this.ev, 0, 16);
    if (afresh) enc.clearBuffer(this.ev, 12, 4);
    this.held = false;
    this.dev.queue.submit([enc.finish()]);
  }
}
