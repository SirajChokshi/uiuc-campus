import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { CHEST, HIPS, NECK, clav, foot, fore, hand, shin, thigh, upper } from '../rig.ts';
import type { BatchLook } from './batch-look.ts';
import { CHANNELS, SLOTS, wornParts, type Channel, type CrowdKit, type KitLook, type Parts } from './format.ts';

type N = any;
const T: N = TSL;

export type KitShape = [build: number, belly: number, shoulders: number];

export const CHANNEL_ROW: Record<Channel, number> = { top: 7, bottom: 8, outer: 9, skin: 5, hair: 6 };
export const SHAPE_ROW = 8;
export const BASE_ROW = { top: 7, bottom: 10, outer: 9, skin: 11, hair: 11 } as const;

export interface KitTone { base: string; rgb: [number, number, number]; lum: number }
export interface KitFamily {
  kit: CrowdKit;
  tones: Record<Channel, KitTone>;
}

 
export const faceBases = new WeakMap<CrowdKit, number>();
export const measuredBases = new WeakMap<CrowdKit, Partial<Record<Channel, string>>>();
export function kitBase(kit: CrowdKit, parts: Parts, ch: Channel): string | undefined {
  return (ch === 'skin' && kit.skin.base) || ownerOf(kit, parts, ch)?.base || measuredBases.get(kit)?.[ch];
}
const ownerOf = (kit: CrowdKit, parts: Parts, ch: Channel) => {
  for (const s of SLOTS) {
    const n = parts[s], p = n ? kit.parts.find((q) => q.slot === s && q.name === n) : undefined;
    if (p?.colour === ch && p.base) return p;
  }
  return undefined;
};

const isHex = (c: unknown): c is string => typeof c === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c);
const luminance = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const FALLBACK: Record<Channel, string> = { top: '#c8c8c8', bottom: '#c8c8c8', outer: '#c8c8c8', skin: '#c8a08a', hair: '#3a2c24' };

export function tone(base: string): KitTone {
  const c = new THREE.Color(base);
  return { base, rgb: [c.r, c.g, c.b], lum: Math.max(luminance(c.r, c.g, c.b), 0.004) };
}
const families = new WeakMap<CrowdKit, KitFamily>();
export function familyOf(kit: CrowdKit): KitFamily {
  let f = families.get(kit);
  if (f) return f;
  const def = wornParts(kit), tones = {} as Record<Channel, KitTone>;
  for (const ch of CHANNELS) {
    const base = kitBase(kit, def, ch) || kit.parts.find((p) => p.colour === ch && p.base)?.base || FALLBACK[ch];
    tones[ch] = tone(base);
  }
  families.set(kit, (f = { kit, tones }));
  return f;
}

function baseOf(f: KitFamily, parts: Parts, ch: Channel): KitTone {
  const b = kitBase(f.kit, parts, ch);
  return b && b !== f.tones[ch].base ? tone(b) : f.tones[ch];
}

export function plausible(kind: 'skin' | 'hair', hex: string): string {
  const c = new THREE.Color(hex), hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl, THREE.SRGBColorSpace);
  const cl = THREE.MathUtils.clamp;
  let { h, s, l } = hsl;
  if (kind === 'skin') {
    const deg = h * 360, d = deg > 180 ? deg - 360 : deg;
    h = ((cl(d, 8, 38) + 360) % 360) / 360;
    l = cl(l, 0.16, 0.86);
    s = cl(s, 0.15, 0.75);
  } else {
    l = cl(l, 0.06, 0.78);
    const deg = h * 360;
    if (s > 0.12) { h = cl(deg > 180 ? 0 : deg, 5, 48) / 360; s = Math.min(s, 0.6); }
  }
  if (h === hsl.h && s === hsl.s && l === hsl.l) return hex;
  return `#${c.setHSL(h, s, l, THREE.SRGBColorSpace).getHexString()}`;
}


const STEPS = 63;
export function packShape(s: readonly number[]) {
  const q = (v: number) => Math.round(THREE.MathUtils.clamp(Number.isFinite(v) ? v : 0, -1, 1) * STEPS) + STEPS;
  const a = q(s[0]), b = q(s[1]), c = q(s[2]);
  return a === STEPS && b === STEPS && c === STEPS ? 0 : 1 + a + b * 128 + c * 16384;
}
export function unpackShape(code: number): KitShape {
  if (code < 1) return [0, 0, 0];
  const v = code - 1;
  return [0, 7, 14].map((k) => (((v >> k) & 127) - STEPS) / STEPS) as KitShape;
}
const col = new THREE.Color();
const SCALE = 2 ** 22, Q = 2 ** 18;
const q8 = (l: number) => Math.max(1, Math.min(254, Math.round(Math.sqrt(Math.min(l, 1)) * 254)));
const MEASURED = 255;

export function writeKit(data: Float32Array, o: number, f: KitFamily, look: KitLook | undefined) {
  const parts = wornParts(f.kit, look?.parts), base = {} as Record<Channel, number>;
  for (const ch of CHANNELS) {
    const b = baseOf(f, parts, ch), asked = look?.colours?.[ch];
    col.set(isHex(asked) ? (ch === 'skin' || ch === 'hair' ? plausible(ch, asked) : asked) : b.base);
    const on = isHex(asked) && Math.hypot(col.r - b.rgb[0], col.g - b.rgb[1], col.b - b.rgb[2]) >= 0.002;
    if (on || ch === 'hair') col.setRGB(...albedoOf(ch, [col.r, col.g, col.b], b.rgb));
    col.toArray(data, o + CHANNEL_ROW[ch] * 4);
    base[ch] = on ? Math.min(b.lum, 1) : 0;
  }
  const w = (r: number) => o + r * 4 + 3;
  data[w(BASE_ROW.top)] = base.top / 4;
  data[w(BASE_ROW.bottom)] = -1 - base.bottom;
  data[w(BASE_ROW.outer)] = -1 - base.outer;
  const eye = Math.max(0, Math.floor(data[w(11)]));
  data[w(11)] = eye + ((base.skin ? q8(base.skin) : 0) * 256 + (base.hair ? (kitBase(f.kit, parts, 'hair') ? q8(base.hair) : MEASURED) : 0)) / Q;
  data[w(SHAPE_ROW)] = packShape(look?.shape ?? [0, 0, 0]) / SCALE;
}
export function shapeCode(data: Float32Array, o: number) {
  const w = data[o + SHAPE_ROW * 4 + 3];
  return w > 0 && w < 0.5 ? Math.round(w * SCALE) : 0;
}
export function baseAt(data: Float32Array, o: number, ch: Channel) {
  const w = data[o + BASE_ROW[ch] * 4 + 3];
  if (ch === 'top') return w * 4;
  if (ch === 'bottom' || ch === 'outer') return -1 - w;
  const v = Math.round((w - Math.floor(w)) * Q), q = ch === 'skin' ? v >> 8 : v & 255;
  return q === MEASURED ? -1 : (q / 254) ** 2;
}

function baseNode(ch: Channel, w: N): N {
  if (ch === 'top') return w.mul(4);
  if (ch === 'bottom' || ch === 'outer') return w.negate().sub(1);
  const v = T.floor(T.fract(w).mul(Q).add(0.5)).toVar(), hi = T.floor(v.add(0.5).div(256)).toVar();
  const c = ch === 'skin' ? hi : v.sub(hi.mul(256)), q = c.div(254);
  return ch === 'hair' ? T.select(c.greaterThan(MEASURED - 0.5), T.float(-1), q.mul(q)) : q.mul(q);
}

export const shapeOfRow = (w: N): N => T.floor(T.select(w.greaterThan(0).and(w.lessThan(0.5)), w, T.float(0)).mul(SCALE).add(0.5));

export function unpackShapeNode(code: N): N {
  const v = T.max(code.sub(1), 0).toVar();
  const c = T.floor(v.add(0.5).div(16384)).toVar(), r = v.sub(c.mul(16384)).toVar(), b = T.floor(r.add(0.5).div(128)).toVar(), a = r.sub(b.mul(128));
  return T.select(code.greaterThan(0.5), T.vec3(a, b, c).sub(STEPS).div(STEPS), T.vec3(0));
}


interface Ops<V> {
  v(x: V | number): V; keep(x: V): V;
  add(a: V | number, b: V | number): V; sub(a: V | number, b: V | number): V; mul(a: V | number, b: V | number): V; div(a: V | number, b: V | number): V;
  min(a: V | number, b: V | number): V; max(a: V | number, b: V | number): V; abs(a: V): V; pow(a: V, b: V | number): V; sqrt(a: V): V;
  step(edge: V | number, x: V | number): V;
}
const CPU: Ops<number> = {
  v: (x) => x, keep: (x) => x, add: (a, b) => a + b, sub: (a, b) => a - b, mul: (a, b) => a * b, div: (a, b) => a / b,
  min: Math.min, max: Math.max, abs: Math.abs, pow: Math.pow, sqrt: Math.sqrt, step: (e, x) => (x >= e ? 1 : 0),
};
const f = (x: N) => (typeof x === 'number' ? T.float(x) : x);
const GPU: Ops<N> = {
  v: f, keep: (x) => x.toVar(),
  add: (a, b) => f(a).add(b), sub: (a, b) => f(a).sub(b), mul: (a, b) => f(a).mul(b), div: (a, b) => f(a).div(b),
  min: (a, b) => T.min(f(a), b), max: (a, b) => T.max(f(a), b), abs: (a) => T.abs(a), pow: (a, b) => T.pow(a, b), sqrt: (a) => T.sqrt(a),
  step: (e, x) => T.step(f(e), f(x)),
};
function kit<V>(o: Ops<V>) {
  const clamp01 = (x: V) => o.min(o.max(x, 0), 1);
  const mix = (a: V | number, b: V | number, t: V | number) => o.add(a, o.mul(o.sub(b, a), t));
  const smooth = (a: number, b: number, x: V) => { const t = o.keep(clamp01(o.mul(o.sub(x, a), 1 / (b - a)))); return o.keep(o.mul(o.mul(t, t), o.sub(3, o.mul(t, 2)))); };
  const lum = (c: V[]) => o.add(o.add(o.mul(c[0], 0.2126), o.mul(c[1], 0.7152)), o.mul(c[2], 0.0722));
  return { clamp01, mix, smooth, lum };
}


type C3<V> = [V, V, V];

const shoulder = (x: number, knee: number, room: number) => (x <= knee ? x : knee + (room * (x - knee)) / (room + x - knee));

export function albedoOf(ch: Channel, to: readonly number[], base: readonly number[]): C3<number> {
  let [r, g, b] = to;
  const l = Math.max(luminance(r, g, b), 1e-4), bl = Math.max(luminance(base[0], base[1], base[2]), 1e-4);
  const scale = (k: number) => { r *= k; g *= k; b *= k; };
  if (ch === 'skin') {
    if (l > bl) {
      const lift = Math.min(1, (l / bl - 1) / 0.5), gr = g / Math.max(r, 1e-4), br = b / Math.max(r, 1e-4);
      const g0 = base[1] / Math.max(base[0], 1e-4), b0 = base[2] / Math.max(base[0], 1e-4);
      const hold = (x: number, x0: number, most: number) => (x > x0 ? x0 + (x - x0) * most : x);
      g = r * (gr + (hold(gr, g0, 0.5) - gr) * lift); b = r * (br + (hold(br, b0, 0.35) - br) * lift);
      const now = luminance(r, g, b), knee = Math.max(bl, 0.44);
      scale((l / now) * (shoulder(l, knee, 0.26) / l));
    }
  } else if (ch === 'hair') {
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b), grey = 1 - Math.min(1, Math.max(0, ((hi - lo) / Math.max(hi, 1e-4) - 0.1) / 0.3));
    const want = shoulder(l, 0.16 - 0.08 * grey, 0.3 - 0.2 * grey);
    scale(want / l);
    r *= 1 + 0.05 * grey; b *= 1 - 0.07 * grey;
    const floor = 0.014;
    if (want < floor) scale((want + (floor - want) * 0.6) / want);
  } else {
    const hi = 0.7 * l + 0.3 * Math.max(r, g, b);
    scale(shoulder(hi, 0.5, 0.28) / hi);
    if (l < 0.04) scale((l + (0.04 - l) * 0.35) / l);
  }
  return [r, g, b];
}

function cloth<V>(o: Ops<V>, src: C3<V>, to: C3<V>, baseL: V | number): C3<V> {
  const { lum, mix, clamp01, smooth } = kit(o);
  const rel = o.keep(o.max(o.div(lum(src), baseL), 1e-3));
  const tl = o.keep(o.max(lum(to), 1e-4));
  const ratio = o.keep(o.div(tl, baseL));
  const up = o.keep(o.mul(clamp01(o.mul(o.sub(ratio, 1), 0.25)), smooth(0.16, 0.06, o.v(baseL))));
  const down = o.keep(clamp01(o.sub(1, ratio)));
  const d = o.keep(o.sub(rel, 1)), a = o.keep(o.abs(d));
  const gain = o.keep(mix(0.55, 0.9, down));
  const lifted = o.keep(o.add(a, o.div(o.mul(a, gain), o.add(1, o.mul(a, 6)))));
  const below = o.keep(o.max(o.sub(1, lifted), 0.2));
  const above = o.keep(o.add(1, o.div(lifted, o.add(1, o.mul(lifted, 0.4)))));
  const full = o.keep(mix(below, above, o.step(0, d)));
  const eased = o.keep(o.min(o.max(o.pow(rel, 0.45), 0.6), 1.5));
  const k = o.keep(mix(full, eased, up));
  const top = o.keep(o.mul(o.max(o.max(to[0], to[1]), to[2]), k));
  const over = o.keep(o.max(o.sub(top, 0.8), 0));
  const held = o.keep(o.div(o.add(o.min(top, 0.8), o.div(over, o.add(1, o.mul(over, 5)))), o.max(top, 1e-4)));
  const kk = o.keep(o.mul(k, held));
  return to.map((c) => o.mul(c, kk)) as C3<V>;
}

function skin<V>(o: Ops<V>, src: C3<V>, to: C3<V>, base: C3<V>, baseL: V | number): C3<V> {
  const { lum, smooth, mix, clamp01 } = kit(o);
  const l = o.keep(o.max(lum(src), 1e-4));
  const rel = o.keep(o.max(o.div(l, baseL), 1e-3));
  const lift = o.keep(clamp01(o.mul(o.sub(o.div(lum(to), baseL), 1), 3)));
  const deep = smooth(0.8, 0.45, rel);
  const calm = o.keep(mix(o.pow(rel, 0.7), o.pow(rel, 1.35), deep));
  const shaped = o.keep(o.min(mix(rel, calm, lift), 1.6));
  const calmC = o.keep(o.mul(lift, 0.5));
  const out = src.map((c, i) => {
    const b = o.keep(o.max(base[i], 0.002));
    const dev = o.div(o.div(c, b), rel);
    return o.keep(o.mul(o.mul(to[i], shaped), mix(dev, 1, calmC)));
  });
  const top = o.keep(o.max(o.max(out[0], out[1]), out[2]));
  const over = o.keep(o.max(o.sub(top, 0.85), 0));
  const held = o.keep(o.div(o.add(o.min(top, 0.85), o.div(over, o.add(1, o.mul(over, 7)))), o.max(top, 1e-4)));
  const own = o.keep(o.mul(smooth(0.04, 0.15, rel), smooth(3.2, 2.0, rel)));
  return src.map((c, i) => mix(c, o.mul(out[i], held), own)) as C3<V>;
}

function hair<V>(o: Ops<V>, src: C3<V>, to: C3<V>, baseL: V | number): C3<V> {
  const { lum, mix, clamp01 } = kit(o);
  const rel = o.keep(o.max(o.div(lum(src), baseL), 0));
  const pale = o.keep(clamp01(o.mul(o.sub(lum(to), 0.06), 8)));
  const r = o.keep(o.pow(o.max(rel, 1e-3), mix(1.1, 1.8, pale)));
  const over = o.keep(o.max(o.sub(r, 1), 0));
  const s = o.keep(o.add(o.min(r, 1), o.div(over, o.add(1, o.mul(over, 1.2)))));
  const k = o.keep(mix(o.add(o.mul(s, 0.8), 0.2), s, pale));
  return to.map((c) => o.mul(c, k)) as C3<V>;
}

export const FACIAL_TOP = 0.5;

function facial<V>(o: Ops<V>, src: C3<V>, share: V, skinTo: C3<V>, base: C3<V>, baseL: V | number, to: C3<V>, faceL: V | number): C3<V> {
  const { lum, mix, clamp01 } = kit(o);
  const l = o.keep(o.max(lum(src), 1e-4));
  const plain = skin(o, src, skinTo, base, baseL);
  const shade = o.keep(o.sub(1, o.mul(share, 0.2)));
  const under = skinTo.map((c) => o.mul(c, shade));
  const tl = o.keep(o.max(lum(to), 1e-4));
  const over = o.keep(o.max(o.sub(tl, 0.04), 0));
  const tone = o.keep(o.div(o.add(o.max(o.min(tl, 0.04), 0.016), o.div(o.mul(over, 0.5), o.add(1, o.mul(over, 8)))), tl));
  const expect = o.keep(mix(baseL, faceL, share));
  const detail = o.keep(o.min(o.max(o.pow(o.max(o.div(l, expect), 1e-3), 1.5), 0.5), 2));
  const k = o.keep(o.mul(tone, detail));
  const light = o.keep(clamp01(o.mul(over, 10)));
  const cover = o.keep(o.mul(o.pow(o.max(clamp01(share), 1e-4), mix(1, 0.7, light)), mix(0.93, 0.97, light)));
  const into = o.keep(clamp01(o.mul(share, 4)));
  return src.map((_, i) => mix(mix(plain[i], under[i], into), o.mul(to[i], k), cover)) as C3<V>;
}

function weights<V>(o: Ops<V>, m: [V, V, V, V]): V[] {
  const h = o.keep(o.min(o.min(m[0], m[1]), m[2]));
  return [o.max(o.sub(m[0], h), 0), o.max(o.sub(m[1], h), 0), o.max(o.sub(m[2], h), 0), m[3], o.min(o.mul(h, 1 / FACIAL_TOP), 1)];
}

export function recolour(ch: Channel, src: C3<number>, to: C3<number>, base: KitTone, baseL = base.lum): C3<number> {
  const t = albedoOf(ch, to, base.rgb);
  switch (ch) {
    case 'top': case 'bottom': case 'outer': return cloth(CPU, src, t, baseL);
    case 'skin': return skin(CPU, src, t, base.rgb, baseL);
    case 'hair': return hair(CPU, src, t, baseL);
    default: { const never: never = ch; return never; }
  }
}
export const recolourFacial = (src: C3<number>, share: number, skinTo: C3<number>, base: KitTone, to: C3<number>, faceL: number) =>
  facial(CPU, src, share, albedoOf('skin', skinTo, base.rgb), base.rgb, base.lum, albedoOf('hair', to, base.rgb), faceL);
export const maskWeights = (m: [number, number, number, number]) => weights(CPU, m);

const split = (v: N): C3<N> => { const x = T.vec3(v).toVar(); return [x.x, x.y, x.z]; };
const join = (c: C3<N>): N => T.vec3(c[0], c[1], c[2]);

export const clothNode = (src: N, to: N, baseL: N): N => join(cloth(GPU, split(src), split(to), baseL));
export const skinNode = (src: N, to: N, base: N, baseL: N): N => join(skin(GPU, split(src), split(to), split(base), baseL));
export const hairNode = (src: N, to: N, baseL: N): N => join(hair(GPU, split(src), split(to), baseL));
const facialNode = (src: N, share: N, skinTo: N, base: N, baseL: N, to: N, faceL: N): N =>
  join(facial(GPU, split(src), share, split(skinTo), split(base), baseL, split(to), faceL));

export function channelNode(ch: Channel, src: N, t: N, skinBase: N, hairL: N): N {
  const w = T.max(t.w, 1e-4);
  if (ch === 'skin') return skinNode(src, t.xyz, skinBase.xyz.mul(w.div(skinBase.w)), w);
  if (ch === 'hair') return hairNode(src, t.xyz, T.select(t.w.lessThan(0), hairL, w));
  return clothNode(src, t.xyz, w);
}

export function lashNode(src: N, t: N, hairL: N): N {
  const c = hairNode(src, t.xyz, T.select(t.w.lessThan(0), hairL, T.max(t.w, 1e-4))).toVar();
  const l = T.max(T.dot(c, T.vec3(0.2126, 0.7152, 0.0722)), 1e-4);
  return T.mix(src, c.mul(T.min(T.float(0.03).div(l), 1)), 0.6);
}

export function dyeNode(src: N, mask: N, at: (ch: Channel) => N, skinBase: N, hairL: N, faceL: N = hairL): N {
  const s = T.vec3(src).toVar(), m = T.vec4(mask).toVar(), w = weights(GPU, [m.x, m.y, m.z, m.w]);
  const on = (t: N) => T.step(1e-4, T.abs(t.w));
  const h = T.min(T.min(m.x, m.y), m.z).toVar();
  const scalp = T.smoothstep(0.6, 0.85, h).toVar();
  let c: N = s;
  (['top', 'bottom', 'outer'] as const).forEach((ch, i) => {
    const t = T.vec4(at(ch)).toVar();
    c = c.add(channelNode(ch, s, t, skinBase, hairL).sub(s).mul(w[i].mul(on(t))));
  });
  const st = T.vec4(at('skin')).toVar(), ht = T.vec4(at('hair')).toVar(), sOn = on(st).toVar(), hOn = on(ht).toVar();
  const baseL = T.mix(skinBase.w, T.max(st.w, 1e-4), sOn).toVar();
  const base = skinBase.xyz.mul(baseL.div(skinBase.w)).toVar(), skinTo = T.mix(base, st.xyz, sOn).toVar();
  const share = T.float(w[4]).toVar();
  const face = T.step(0.002, share).mul(T.float(1).sub(scalp)).toVar();
  const bare = T.mix(s, skinNode(s, skinTo, base, baseL), m.w.mul(sOn));
  const hairy = T.mix(s, facialNode(s, share, skinTo, base, baseL, ht.xyz, T.max(faceL, 1e-3)), T.max(sOn, hOn));
  const head = T.mix(s, channelNode('hair', s, ht, skinBase, hairL), hOn);
  c = c.add(T.mix(T.mix(bare, hairy, face), head, scalp).sub(s));
  return T.max(c, 0);
}

export function channelOf(ch: Channel, texel: (row: number) => N): N {
  const c = T.vec4(texel(CHANNEL_ROW[ch])).toVar(), w = BASE_ROW[ch] === CHANNEL_ROW[ch] ? c.w : texel(BASE_ROW[ch]).w;
  return T.vec4(c.xyz, baseNode(ch, w));
}

export const CLOTH_AT = 0, HAIR_AT = 4, SKIN_AT = 8;
const KEPT = -2;
const want = new THREE.Color(), was = new THREE.Color();

function packBase(r: number, g: number, b: number) {
  const q = (x: number) => Math.round(Math.min(1, Math.max(0, x / Math.max(r, 1e-4))) * 63);
  return Math.round(Math.sqrt(Math.min(1, Math.max(luminance(r, g, b), 0.004))) * 1023) * 4096 + q(g) * 64 + q(b);
}
export const batchSkinBase = (w: number) => (Math.floor((w - SKIN_AT) / 4096) / 1023) ** 2;
function unpackBase(code: N): [N, N] {
  const v = T.floor(code.add(0.5)).toVar(), lq = T.floor(v.add(0.5).div(4096)).toVar(), rest = v.sub(lq.mul(4096)).toVar();
  const gq = T.floor(rest.add(0.5).div(64)).toVar(), bq = rest.sub(gq.mul(64));
  const l = lq.div(1023).mul(lq.div(1023)).toVar(), c = T.vec3(1, gq.div(63), bq.div(63)).toVar();
  return [c.mul(l.div(T.dot(c, T.vec3(0.2126, 0.7152, 0.0722)))).toVar(), l];
}

export function batchColour(out: Float32Array, at: number, ch: Channel, target: string | undefined, base: string) {
  out[at] = out[at + 1] = out[at + 2] = 0; out[at + 3] = -1;
  was.set(base);
  const b = [was.r, was.g, was.b];
  if (isHex(target)) want.set(ch === 'skin' || ch === 'hair' ? plausible(ch, target) : target); else want.copy(was);
  const on = isHex(target) && Math.hypot(want.r - was.r, want.g - was.g, want.b - was.b) >= 0.002;
  if (!on) {
    if (ch === 'skin') { out[at] = b[0]; out[at + 1] = b[1]; out[at + 2] = b[2]; out[at + 3] = KEPT; }
    else if (ch === 'hair') { const t = albedoOf(ch, b, b); out[at] = t[0]; out[at + 1] = t[1]; out[at + 2] = t[2]; out[at + 3] = KEPT; }
    return;
  }
  const t = albedoOf(ch, [want.r, want.g, want.b], b), l = Math.min(Math.max(luminance(was.r, was.g, was.b), 0.004), 1);
  out[at] = t[0]; out[at + 1] = t[1]; out[at + 2] = t[2];
  out[at + 3] = ch === 'skin' ? SKIN_AT + packBase(was.r, was.g, was.b) : (ch === 'hair' ? HAIR_AT : CLOTH_AT) + l;
}
export function batchPaint(albedo: N, tint: N, strength: N): N {
  return T.Fn(() => {
    const src = T.vec3(albedo).toVar(), t = T.vec4(tint).toVar(), out = T.vec3(src).toVar();
    T.If(t.w.greaterThan(0), () => {
      T.If(t.w.greaterThan(SKIN_AT - 0.5), () => { const [base, l] = unpackBase(t.w.sub(SKIN_AT)); out.assign(T.mix(src, skinNode(src, t.xyz, base, l), strength)); })
        .ElseIf(t.w.greaterThan(HAIR_AT - 0.5), () => { out.assign(T.mix(src, hairNode(src, t.xyz, t.w.sub(HAIR_AT)), strength)); })
        .Else(() => { out.assign(T.mix(src, clothNode(src, t.xyz, t.w), strength)); });
    });
    return out;
  })();
}

export function batchFace(albedo: N, skinT: N, hairT: N, share: N, faceL: N): N {
  return T.Fn(() => {
    const s = T.vec3(albedo).toVar(), k = T.vec4(skinT).toVar(), t = T.vec4(hairT).toVar(), out = T.vec3(s).toVar();
    T.If(k.w.greaterThan(0).or(t.w.greaterThan(0)), () => {
      const [packed, pl] = unpackBase(T.max(k.w.sub(SKIN_AT), 0));
      const on = k.w.greaterThan(0);
      const base = T.select(on, packed, k.xyz).toVar(), l = T.max(T.select(on, pl, T.dot(k.xyz, T.vec3(0.2126, 0.7152, 0.0722))), 1e-3).toVar();
      out.assign(facialNode(s, T.float(share).toVar(), k.xyz, base, l, t.xyz, T.max(faceL, 1e-3)));
    });
    return out;
  })();
}


export interface Frame { hip: number; chest: number; neck: number; shoulderX: number; shoulderY: number; armZ: number; elbow: number; wrist: number; legX: number; legZ: number; knee: number; ankle: number; mid: number }
export function frameOf(joints: ArrayLike<number>): Frame {
  const J = (b: number, c: number) => joints[b * 3 + c];
  return {
    hip: J(HIPS, 1), chest: J(CHEST, 1), neck: J(NECK, 1), shoulderX: Math.abs(J(upper(1), 0)), shoulderY: J(upper(1), 1), armZ: J(upper(1), 2),
    elbow: J(fore(1), 1), wrist: J(hand(1), 1), legX: Math.abs(J(thigh(1), 0)), legZ: J(thigh(1), 2), knee: J(shin(1), 1), ankle: J(foot(1), 1), mid: J(HIPS, 2) - 0.025,
  };
}

export const REACH = { build: 0.07, belly: 0.028, shoulders: 0.012, limb: 0.06, gut: 0.045 };

function regions<V>(o: Ops<V>, b: V) {
  const within = (lo: number, hi: number) => o.mul(o.step(lo - 0.5, b), o.sub(1, o.step(hi + 0.5, b)));
  const is = (k: number) => within(k, k);
  const torso = o.add(o.add(o.sub(1, o.step(NECK - 0.5, b)), is(clav(0))), is(clav(1)));
  const arm = o.add(within(upper(0), hand(0) + 1), within(upper(1), hand(1) + 1));
  const leg = o.step(thigh(0) - 0.5, b);
  return { torso, neck: is(NECK), arm, leg };
}

function field<V>(o: Ops<V>, F: Frame, p: C3<V>, b0: V, b1: V, w0: V, s: C3<V>): C3<V> {
  const { smooth, mix } = kit(o), { add, sub, mul, div, max, min, keep } = o;
  const [x, y, z] = p, [build, belly, shoulders] = s;
  const r0 = regions(o, b0), r1 = regions(o, b1), w1 = keep(sub(1, w0));
  const share = (k: keyof typeof r0) => keep(add(mul(r0[k], w0), mul(r1[k], w1)));
  const neck = share('neck'), arm = share('arm');
  const trunk = keep(add(share('torso'), share('leg'))), low = smooth(F.hip + 0.04, F.hip - 0.16, y);
  const leg = keep(mul(trunk, low)), torso = keep(sub(trunk, leg));
  const ax = keep(o.abs(x)), side = keep(min(max(mul(x, 1 / 0.06), -1), 1));

  const radial = (dx: V, dz: V, most: number, k: V) => {
    const len = keep(max(o.sqrt(add(mul(dx, dx), mul(dz, dz))), 1e-4)), g = keep(mul(min(div(most, len), 1), k));
    return [keep(mul(dx, g)), keep(mul(dz, g))];
  };

  const dz = keep(sub(z, F.mid));
  const rise = smooth(F.neck + 0.02, F.shoulderY - 0.06, y);
  const [tx, tz] = radial(x, dz, 0.2, keep(mul(mul(build, REACH.build), mix(0.55, 1, rise))));
  const waist = F.hip + 0.1;
  const gut = keep(mul(smooth(waist - 0.22, waist - 0.02, y), smooth(waist + 0.26, waist + 0.04, y)));
  const front = smooth(0.04, -0.1, dz);
  const bz = keep(mul(mul(mul(belly, -REACH.belly), gut), front));
  const bx = keep(mul(mul(x, mul(belly, REACH.gut)), gut));
  const yoke = keep(mul(smooth(F.chest, F.shoulderY - 0.04, y), smooth(F.neck + 0.06, F.shoulderY, y)));
  const sx = keep(mul(mul(mul(side, shoulders), REACH.shoulders), mul(yoke, smooth(0.04, F.shoulderX, ax))));

  const down = smooth(F.wrist, F.shoulderY - 0.05, y);
  const carry = keep(mul(side, mul(add(mul(build, REACH.build * F.shoulderX), mul(shoulders, REACH.shoulders)), mix(0.35, 1, down))));
  const armK = keep(mul(mul(build, REACH.limb), smooth(F.wrist - 0.02, F.elbow, y)));
  const [ax2, az2] = radial(keep(sub(x, mul(side, F.shoulderX))), keep(sub(z, F.armZ)), 0.07, armK);

  const legK = keep(mul(mul(build, REACH.limb), smooth(F.ankle, F.knee + 0.1, y)));
  const [lx, lz] = radial(keep(sub(x, mul(side, F.legX))), keep(sub(z, F.legZ)), 0.1, legK);
  const apart = keep(mul(side, mul(mul(build, REACH.build * F.legX), smooth(F.ankle, F.hip - 0.1, y))));

  const [nx, nz] = radial(x, dz, 0.08, keep(mul(build, REACH.limb * 0.6)));

  const X = add(add(add(mul(torso, add(tx, sx)), mul(trunk, bx)), mul(arm, add(carry, ax2))), add(mul(leg, add(lx, apart)), mul(neck, nx)));
  const Z = add(add(add(mul(torso, tz), mul(trunk, bz)), mul(arm, az2)), add(mul(leg, lz), mul(neck, nz)));
  return [X, o.v(0), Z];
}

export function displace(F: Frame, p: C3<number>, b0: number, b1: number, w0: number, w1: number, s: KitShape): C3<number> {
  return field(CPU, F, p, b0, b1, w0 / Math.max(w0 + w1, 1e-6), s);
}

export function displaceNode(F: Frame, p: N, b0: N, b1: N, w0: N, shape: N): N {
  return join(field(GPU, F, split(p), b0, b1, w0, split(shape)));
}

export function shapedBy(F: Frame, p: N, bind: N, b0: N, b1: N, w0: N, shape: N): N {
  const out = T.vec3(p).toVar(), s = T.vec3(shape).toVar();
  T.If(T.dot(s, s).greaterThan(1e-6), () => { out.addAssign(displaceNode(F, bind, b0, b1, w0, s)); });
  return out;
}

export function shaped(F: Frame, p: N, bind: N, b0: N, b1: N, w0: N, code: N): N {
  const out = T.vec3(p).toVar(), c = T.float(code).toVar();
  T.If(c.greaterThan(0.5), () => { out.addAssign(displaceNode(F, bind, b0, b1, w0, unpackShapeNode(c))); });
  return out;
}

export function batchLookFor(joints: ArrayLike<number>): BatchLook {
  const F = frameOf(joints);
  return { colour: batchColour, paint: batchPaint, face: batchFace, shape: ({ pos, bone0, bone1, weight }, shape) => shapedBy(F, pos, pos, bone0, bone1, weight, shape.xyz) };
}
