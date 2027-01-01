import type { Any } from './api.ts';




export const NIGHT = {
  most: 1,
  full: -7,
  none: -2.5,
  share: 1,
  sky: 1,
  from: 0.6,
};

const clamp01 = (x: number) => (x > 0 ? (x < 1 ? x : 1) : 0);
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lum = (c: ArrayLike<number>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export function nightLift(E: Any, fill: number, gain: number) {
  if (!E?.live || !E.skyColor) return 0;
  const w = smooth(NIGHT.from, 1, E.night ?? 0), theirs = lum(E.skyColor) * gain;
  if (w <= 0 || !(theirs > 1e-5) || !(fill > 1e-5)) return 0;
  return w * Math.min(NIGHT.most, Math.max(0, Math.log2(fill / theirs) * NIGHT.share));
}

export const skyLift = (E: Any) => (E?.live ? smooth(NIGHT.from, 1, E.night ?? 0) * NIGHT.sky : 0);

export const liftAt = (lift: number, l: number) => lift * (1 - smooth(NIGHT.full, NIGHT.none, l));

const SLOT = 16, MARK = 'var<uniform> nightin: vec4f;';
export const liftSlot = (code: string) => Math.max(SLOT, ...[...code.matchAll(/@binding\(\s*(\d+)\s*\)/g)].map((m) => +m[1] + 1));
export const liftWGSL = (slot = SLOT) =>   `
@group(0) @binding(${slot}) ${MARK}
fn nightinLift(c: vec3f, solid: bool) -> vec3f {
  let k = select(nightin.w, nightin.x, solid);
  if (k <= 0.0) { return c; }
  let l = log2(max(dot(c, vec3f(0.2126, 0.7152, 0.0722)), 1e-5));
  return c * exp2(k * (1.0 - smoothstep(nightin.y, nightin.z, l)));
}
`;

const lifted = new WeakMap<object, number>();
export const nightTone: { on: boolean; lift: number; sky: number; buf: GPUBuffer | null; dev: GPUDevice | null } = { on: false, lift: 0, sky: 0, buf: null, dev: null };
const U = new Float32Array(4), sent = new Float32Array(4).fill(NaN);

const near = (i: number) => Math.abs(U[i] - sent[i]) < 0.002 && (U[i] > 0) === (sent[i] > 0);

export function sendLift(lift: number, sky = 0) {
  nightTone.lift = lift; nightTone.sky = sky;
  if (!nightTone.buf || !nightTone.dev) return;
  U[0] = lift; U[1] = NIGHT.full; U[2] = NIGHT.none; U[3] = sky;
  if (U[1] === sent[1] && U[2] === sent[2] && near(0) && near(3)) return;
  sent.set(U);
  nightTone.dev.queue.writeBuffer(nightTone.buf, 0, U as Float32Array<ArrayBuffer>);
}

export function withLift(code: string) {
  const at = 'let solid = d < 1.0;';
  if (!nightTone.on || !code.includes(at) || !code.includes('@binding(6) var<storage, read> cells') || code.includes(MARK)) return code;
  return code.replace(at, `${at}\n  c = nightinLift(c, solid);`) + liftWGSL(liftSlot(code));
}

export function liftPass<P extends object>(dev: GPUDevice, code: string, p: P): P {
  const at = new RegExp(`@binding\\((\\d+)\\) ${MARK}`).exec(code);
  if (!at) return p;
  lifted.set(p, +at[1]);
  if (nightTone.dev !== dev) {
    nightTone.dev = dev; nightTone.buf = dev.createBuffer({ label: 'nightin.tone', size: 16, usage: 0x48 });
    sent.fill(NaN); sendLift(nightTone.lift, nightTone.sky);
  }
  return p;
}

export function liftBinds(p: object, list: Any[]): Any[] {
  const slot = lifted.get(p);
  if (slot === undefined || !nightTone.buf) return list;
  const out = list.slice();
  out[slot] = nightTone.buf;
  return out;
}
