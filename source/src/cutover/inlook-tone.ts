import type { Any } from './api.ts';




export const TONE = {
  day: { from: -1.6, share: 0.4, most: 1.6, deep: -5.2, more: 0.6, deepMost: 1.3, warm: 0.22, rich: 0.3, leaf: 0.12 },
  floor: [-13, -9.5] as [number, number],
  metered: { lift: 0.4, gain: 0.6 },
  home: { lift: 0.4, gain: 0.6, tint: 0 },
  open: { fill: 1.8 },
  follow: 0.7,
};

export const TONE_SIZE = 16;

const clamp01 = (x: number) => (x > 0 ? (x < 1 ? x : 1) : 0);

export function fillTone(o: Float32Array, E: Any, k = 1, metered = false, open = 0, home = 0) {
  const live = !!E?.live, D = TONE.day, H = TONE.home, h = metered ? 0 : clamp01(home);
  const lift = metered ? TONE.metered.lift : 1 + (H.lift - 1) * h, tint = 1 + (H.tint - 1) * h;
  const night = live ? clamp01(E.night ?? 0) : 0, deck = live ? clamp01(E.deck ?? 0) : 0, w = k * (1 - night);
  const drop = live ? Math.min(Math.max(0, (E.exposure ?? 0) / 0.6) * TONE.follow, 3) : 0;
  o[0] = D.from - drop; o[1] = D.share; o[2] = Math.max(D.most * w * lift, 1e-3); o[3] = D.deep - drop;
  o[4] = D.warm * (1 - 0.6 * deck) * w * tint; o[5] = D.rich * w * tint; o[6] = D.leaf * w * tint; o[7] = w > 0.01 ? 1 : 0;
  o[8] = TONE.floor[0] - drop; o[9] = TONE.floor[1] - drop; o[10] = D.more; o[11] = Math.max(D.deepMost * w * lift, 1e-3);
  o[12] = (metered ? TONE.metered.gain : H.gain * h) * w;
  o[13] = metered ? 0 : (TONE.open.fill ** (clamp01(open) * w)) - 1;
  return o;
}

export function toneStops(o: ArrayLike<number>, l: number) {
  const t = clamp01((l - o[8]) / (o[9] - o[8]));
  const ease = (from: number, share: number, most: number) => most * (1 - Math.exp((-Math.max(from - l, 0) * share) / most));
  return (ease(o[0], o[1], o[2]) + ease(o[3], o[10], o[11]) + o[12]) * t * t * (3 - 2 * t);
}

const SLOT = 10, TAKEN = 11, MARK = 'var<uniform> inlook: InlookU;';
export const toneSlot = (code: string) => {
  const s = Math.max(SLOT, ...[...code.matchAll(/@binding\(\s*(\d+)\s*\)/g)].map((m) => +m[1] + 1));
  return s === TAKEN ? s + 1 : s;
};

export const toneWGSL = (slot = SLOT) =>   `
struct InlookU { a: vec4f, b: vec4f, c: vec4f, d: vec4f };
@group(0) @binding(${slot}) ${MARK}
fn inlookLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn inlookEase(l: f32, start: f32, share: f32, most: f32) -> f32 { return most * (1.0 - exp(-max(start - l, 0.0) * share / most)); }
fn inlookFill(c: vec3f, sun: f32) -> vec3f { return c * (1.0 + inlook.d.y * (1.0 - saturate(sun))); }
fn inlookTone(c0: vec3f, solid: bool) -> vec3f {
  if (!solid || inlook.b.w <= 0.0) { return c0; }
  let y = inlookLum(c0);
  if (y <= 1e-6) { return c0; }
  let l = log2(y);
  let up = inlookEase(l, inlook.a.x, inlook.a.y, inlook.a.z) + inlookEase(l, inlook.a.w, inlook.c.z, inlook.c.w);
  let stops = (up + inlook.d.x) * smoothstep(inlook.c.x, inlook.c.y, l);
  let hi = max(max(c0.r, max(c0.g, c0.b)), 1e-6); let viv = (hi - min(c0.r, min(c0.g, c0.b))) / hi;
  let leaf = smoothstep(0.0, 0.12, (c0.g - c0.r) / hi) * smoothstep(0.15, 0.4, (c0.g - c0.b) / hi);
  // Warmth belongs to shade; foliage turns a little toward yellow.
  let w = inlook.b.x * mix(0.4, 1.0, smoothstep(0.0, 0.8, up)) + inlook.b.z * leaf;
  var c = c0 * exp2(vec3f(0.5 * w, 0.05 * w, -0.5 * w));
  let y1 = max(inlookLum(c), 1e-6);
  let rich = inlook.b.y * smoothstep(0.05, 0.2, viv) * (1.0 - 0.7 * smoothstep(0.6, 0.95, viv));
  c = max(mix(vec3f(y1), c, 1.0 + rich), vec3f(0.0));
  return min(c * (y / max(inlookLum(c), 1e-6)) * exp2(stops), vec3f(6e4));
}
`;

const toned = new WeakMap<object, number>();

export class StreetTone {
  readonly buf: GPUBuffer;
  strength = 1;
  metered = false;
  open = 0;
  home = 0;
  private U = new Float32Array(TONE_SIZE);
  private sent = new Float32Array(TONE_SIZE).fill(NaN);
  private dev: GPUDevice;
  private app: () => Any;

  constructor(dev: GPUDevice, app: () => Any) {
    this.dev = dev; this.app = app;
    this.buf = dev.createBuffer({ label: 'inlook.tone', size: TONE_SIZE * 4, usage: 0x48 });
    this.follow();
  }

  follow() {
    const U = fillTone(this.U, this.app()?.shade?.ultra?.shared?.rEnv, this.strength, this.metered, this.open, this.home);
    let same = true;
    for (let i = 0; i < TONE_SIZE; i++) if (U[i] !== this.sent[i]) { same = false; this.sent[i] = U[i]; }
    if (!same) this.dev.queue.writeBuffer(this.buf, 0, U as Float32Array<ArrayBuffer>);
  }
}

export const streetTone: { on: boolean; now: StreetTone | null; app: () => Any } = { on: false, now: null, app: () => null };


const SUN = /(?:let|var) sun = select\([^\n]*\n/;

export function withTone(code: string) {
  const at = 'let solid = d < 1.0;';
  if (!streetTone.on || !code.includes(at) || !code.includes('@binding(6) var<storage, read> cells')) return code;
  const sun = SUN.exec(code)?.[0];
  const out = sun ? code.replace(sun, () => `${sun}  c = inlookTone(inlookFill(c, sun), solid);\n`) : code.replace(at, `${at}\n  c = inlookTone(c, solid);`);
  return out + toneWGSL(toneSlot(code));
}

export function tonePass<P extends object>(dev: GPUDevice, code: string, p: P): P {
  const at = new RegExp(`@binding\\((\\d+)\\) ${MARK}`).exec(code);
  if (at) { toned.set(p, +at[1]); streetTone.now ??= new StreetTone(dev, () => streetTone.app()); }
  return p;
}

export function toneBinds(p: object, list: Any[]): Any[] {
  const slot = toned.get(p);
  if (slot === undefined || !streetTone.now) return list;
  const out = list.slice();
  out[slot] = streetTone.now.buf;
  return out;
}
