
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Ctx } from '../../../core/types.ts';
import type { HeroLightmap } from '../api.ts';
import { FloorLight, type FieldData } from '../hero-daylight.ts';
import type { LayerRef, LightJob, LightOut } from '../hero-measure.ts';
import type { HeroSpec } from '../hero-spec.ts';
import type { Steps } from '../hero-pace.ts';
import { dimmed, duskOf, type AfterDark, type RGB } from './after-dark.ts';

type N = any;
const T: N = TSL;
type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
interface Baked { lm: HeroLightmap; t: THREE.Texture | null; each?: true }

const ATTR = 'nightlight';
const images = new WeakMap<HeroLightmap, THREE.Texture>();

export async function loadNight(id: string, lm: HeroLightmap, files: Record<string, string | undefined>, pic: (path: string | undefined, srgb: boolean) => Promise<THREE.Texture | null>) {
  const key = lm.night?.map;
  if (!key) return;
  const t = await pic(files[key], lm.colorSpace !== 'linear');
  if (t) images.set(lm, t); else console.warn(`[interiors] ${id}: no night map ${key}`);
}

function source(b: Baked | undefined, g?: THREE.BufferGeometry): { t: THREE.Texture | null; a: Attr | null; k: number } | null {
  const n = b?.lm.night;
  if (!b || !n || b.each) return null;
  const k = n.scale ?? b.lm.scale ?? 1;
  if (!b.lm.vertex) { const t = images.get(b.lm); return t ? { t, a: null, k } : null; }
  if (!g) return { t: null, a: null, k };
  if (!g.attributes[ATTR]) {
    const a = g.attributes[(n.attribute ?? '_NIGHT').toLowerCase()], out = new Float32Array(g.attributes.position.count * 3), wide = a?.itemSize > 2;
    if (a) for (let i = 0; i < a.count; i++) { const r = a.getX(i); out[i * 3] = r; out[i * 3 + 1] = wide ? a.getY(i) : r; out[i * 3 + 2] = wide ? a.getZ(i) : r; }
    g.setAttribute(ATTR, new THREE.BufferAttribute(out, 3));
  }
  return { t: null, a: g.attributes[ATTR], k };
}

const beside = new WeakMap<FloorLight, FloorLight>();
export function poolNight(f: FloorLight, from: FloorLight[]) {
  const mine = from.flatMap((o) => beside.get(o) ?? []);
  if (!mine.length) return;
  const s = mine[0].pooled(mine);
  s.finish([], false); beside.set(f, s);
}

export function poolNightAlone(f: FloorLight, from: FloorLight) {
  if (!beside.has(from)) return true;
  const s = settledAlone.get(from);
  if (s) beside.set(f, s);
  return !!s;
}
const settledAlone = new WeakMap<FloorLight, FloorLight>();

export type NightPick = (b: Baked, g: THREE.BufferGeometry, usual: LayerRef, map: (t: THREE.Texture | null, k: number) => LayerRef | null, baked: (a: Attr, k: number) => LayerRef) => LayerRef;
const pick: NightPick = (b, g, usual, map, baked) => {
  const s = source(b, g);
  return (s && (s.t ? map(s.t, s.k) : s.a && baked(s.a, s.k))) || { ...usual, k: 0 };
};
export const measuresNight = (spec: HeroSpec, parts: { b: Baked }[], shared = false) => !!spec.afterDark?.layered && (shared || parts.some((p) => p.b.lm.night));

export function* nightJob(make: (pick: NightPick) => Steps<LightJob>): Steps<LightJob> {
  const J = yield* make(pick);
  return { ...J, day: false, layers: { normalize: false, day: 1, lamps: 1 }, floors: J.floors.map((f) => ({ ...f, windows: [], estimate: false })), parts: J.parts.map((p) => ({ ...p, day: null })) };
}
export function keepNight(floors: FloorLight[], out: LightOut, gain: { lamps: number }[]) {
  floors.forEach((f, i) => {
    const d = out.floors[i], k = gain[i].lamps;
    for (let c = 0; c < d.lamps.length; c++) d.lamps[c] *= k;
    beside.set(f, new FloorLight(f.G, d.base, [], d));
  });
}
export function keepNightShare(floors: FloorLight[], side: FloorLight[], gain: { lamps: number }[], alone?: FieldData[]) {
  floors.forEach((f, i) => {
    const sum = (side[i] as unknown as { sumL: Float32Array }).sumL, k = gain[i].lamps;
    for (let c = 0; c < sum.length; c++) if (c % 4 !== 3) sum[c] *= k;
    beside.set(f, side[i]);
    const d = alone?.[i];
    if (!d) return;
    if (k === 1) settledAlone.set(f, new FloorLight(f.G, d.base, [], d));
  });
}

let dark: THREE.DataTexture | null = null;
function darkField() {
  const t = new THREE.DataTexture(new Uint16Array(4), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

const dusk = (k: string, type: string): N => T.materialReference(`look.layers.rig.night.${k}`, type);
function sharedShift(c: N, more: N | null): N {
  const keep = dusk('keep', 'vec4'), base = T.mix(T.vec3(c), T.vec3(T.luminance(c)), keep.w);
  let night = base.mul(keep.xyz);
  if (more) night = night.add(more);
  return T.mix(T.vec3(c), night, dusk('on.value', 'float'));
}
export const sharedAround = (lamps: N, st: N): N => sharedShift(lamps, dusk('glow', 'texture').sample(T.vec2(st.x, st.y.mul(2))).level(0).rgb);
export function sharedOwn(lamps: N, from: 'map' | 'vertex' | null, channel: number, relief: N): N {
  if (!from) return sharedShift(lamps, null);
  const more = from === 'map' ? T.materialReference('look.layers.night.t', 'texture').sample(T.uv(channel)).rgb : T.attribute(ATTR, 'vec3');
  return sharedShift(lamps, more.mul(T.materialReference('look.layers.night.k', 'float')).mul(relief));
}

export interface NightOwn { from: 'map' | 'vertex'; t: THREE.Texture | null; k: number; key: string }

export function writeNight(data: Uint16Array, floors: FloorLight[]) {
  const half = THREE.DataUtils.toHalfFloat;
  data.fill(0);
  floors.forEach((f, i) => {
    const s = beside.get(f);
    if (s) for (let k = 0; k < f.G.n; k++) for (let c = 0; c < 3; c++) data[(i * f.G.n + k) * 4 + c] = half(s.lamps[k * 3 + c]);
  });
}

export class NightRig {
  readonly on: { value: number } = { value: 0 };
  readonly keep: THREE.Vector4;
  private d: AfterDark; private ctx: Ctx;
  private field: THREE.DataTexture | null = null; private tex: N = null;
  private keys = new Map<string, number>();
  private live: N = null;

  static of(ctx: Ctx, spec: HeroSpec, floors: FloorLight[]) { return spec.afterDark?.lit ? new NightRig(ctx, spec.afterDark, floors) : null; }
  static sample(floors: FloorLight[]) { return new NightRig({ services: {} } as unknown as Ctx, { lamps: [], keep: [1, 1, 1], tinted: false, glow: new Set(), layered: true, lit: true, folk: null }, floors); }
  private constructor(ctx: Ctx, d: AfterDark, floors: FloorLight[]) {
    this.ctx = ctx; this.d = d;
    this.keep = new THREE.Vector4(d.keep[0], d.keep[1], d.keep[2], d.tinted ? 1 : 0);
    if (d.layered) {
      const G = floors[0].G, h = G.nz * floors.length;
      this.field = new THREE.DataTexture(new Uint16Array(G.nx * h * 4), G.nx, h, THREE.RGBAFormat, THREE.HalfFloatType);
      this.field.magFilter = this.field.minFilter = THREE.LinearFilter;
      this.tex = T.texture(this.field);
    }
    this.fill(floors); this.update();
  }

  fill(floors: FloorLight[], same?: () => Uint16Array) {
    if (!this.field) return;
    const data = this.field.image.data as Uint16Array;
    if (same) data.set(same()); else writeNight(data, floors);
    this.field.needsUpdate = true;
  }
  update() { this.on.value = duskOf(this.ctx.services.env); }
  dispose() { this.field?.dispose(); }

  get glow(): THREE.Texture { return this.field ?? (dark ??= darkField()); }

  private shift(c: N, more: N | null): N {
    const [r, g, b] = this.d.keep, base = this.d.tinted ? T.vec3(T.luminance(c)) : T.vec3(c);
    let night = base.mul(T.vec3(r, g, b));
    if (more) night = night.add(more);
    return T.mix(T.vec3(c), night, (this.live ??= T.uniform(0).setGroup(T.renderGroup).onRenderUpdate(() => this.on.value)));
  }
  around(lamps: N, st: N): N { return this.shift(lamps, this.tex && this.tex.sample(T.vec2(st.x, st.y.mul(2))).level(0).rgb); }
  own(lamps: N, o: NightOwn | undefined, channel: number, relief: N): N {
    const more = !o ? null : (o.t ? T.texture(o.t, T.uv(channel)).rgb : T.attribute(ATTR, 'vec3')).mul(o.k).mul(relief);
    return this.shift(lamps, more);
  }
  plan(b: Baked | undefined, gain: number): NightOwn | undefined {
    const s = source(b);
    if (!s) return undefined;
    const from = s.t ? 'map' : 'vertex', k = s.k * gain, id = `${s.t?.uuid ?? ATTR}*${k}`;
    if (!this.keys.has(id)) this.keys.set(id, this.keys.size);
    return { from, t: s.t, k, key: `n${this.keys.get(id)}` };
  }
  at(f: FloorLight, x: number, z: number, lamps: RGB): RGB {
    const k = this.on.value as number;
    if (k <= 0) return lamps;
    const out = dimmed(this.d, lamps, k), s = beside.get(f)?.at(x, z).lamps;
    if (s) for (let c = 0; c < 3; c++) out[c] += s[c] * k;
    return out;
  }
}
