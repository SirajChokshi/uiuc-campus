import { luminance } from '../../atmosphere.ts';
import type { Host } from '../../features.ts';
import { smooth } from '../../weather.ts';
import type { Field } from './field.ts';
import type { Lookup } from './lookup.ts';

const SWAP = 0.45;
const REF = 0.17;
const FACADES = 2;

export function sunFor(h: Host): number[] | null {
  const s = h.state;
  return h.env.sunDirection.y > 0.01 && luminance(s.direct) > 0.25 ? s.keyDir.toArray() : null;
}

export function drive(h: Host, f: Field, q: Lookup, pace: (want: number) => number = (want) => want) {
  const s = h.state, d = s.direct, L = s.keyDir, dl = luminance(d);
  const agree = L.x * f.sun[0] + L.y * f.sun[1] + L.z * f.sun[2];
  const live = pace(smooth(0.92, 0.985, agree) * smooth(0.01, 0.08, h.env.sunDirection.y) * smooth(0.25, 1.2, dl));
  q.bouncing.value = live > 0 ? 1 : 0;
  if (live <= 0) { q.axisA.value.set(0, 0, 0); q.axisB.value.set(0, 0, 0); return; }
  const gr = h.sky.u.ground.value, gl = Math.max(luminance([gr.x, gr.y, gr.z]), 1e-4);
  const sunPart = (dl * Math.max(0.15, L.y)) / Math.PI, skyPart = luminance(s.skyLight);
  const owed = Math.min(4, Math.PI * gl * h.ctx.scene.environmentIntensity * (sunPart / Math.max(sunPart + skyPart, 1e-4)));
  const ref = Math.max(dl * L.y * REF, 1e-3);
  const g = Math.min(2.4, Math.max(0.5, owed / ref)), take = (g * ref) / gl;
  const swap = SWAP * live * smooth(0.12, 0.45, L.y), owe = take * swap, low = g * swap;
  q.owed.value.set(gr.x * owe, gr.y * owe, gr.z * owe);
  q.lowGain.value.set(d[0] * low, d[1] * low, d[2] * low);
  const k = FACADES * live;
  q.highGain.value.set(d[0] * k, d[1] * k, d[2] * k);
  const A = f.axes;
  q.axisA.value.set(A[0] * d[0] * k, A[1] * d[1] * k, A[2] * d[2] * k);
  q.axisB.value.set(A[3] * d[0] * k, A[4] * d[1] * k, A[5] * d[2] * k);
}
