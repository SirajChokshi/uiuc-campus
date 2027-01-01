import * as THREE from 'three/webgpu';
import { stockOf, type Stock } from '../../../core/seamless/stock.ts';
import type { Ctx } from '../../../core/types.ts';
import type { HeroLightmap } from '../api.ts';
import { FloorLight, Plan2 } from '../hero-daylight.ts';
import { NightRig } from '../int-interiors/after-dark-light.ts';
import { Rig, contactMaterial, type Layered } from '../hero-layers.ts';
import { calibrateLit, lit } from '../hero-light.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { STEPS } from './share.ts';
import { evenOut } from './uniform.ts';

const REACH = 250;
const EVERY = 1000;

export interface Kind { from: Layered['from'] | 'copy' | 'glass' | 'contact' | 'caster'; sun: boolean; many: boolean; two: boolean;   dusk?: boolean }

type Spec = Pick<HeroSpec, 'lightmaps' | 'lightmapsLod' | 'parts' | 'windows' | 'furniture' | 'levels' | 'afterDark'>;

export function kindsOf(s: Spec, shadows: boolean, each = false): Kind[] {
  const maps: HeroLightmap[] = [...s.lightmaps, ...Object.values(s.lightmapsLod).flat(), ...(s.parts ?? []).flatMap((p) => [...p.lightmaps, ...Object.values(p.lightmapsLod).flat()])];
  if (!maps.some((m) => m.content === 'lamps') || s.levels.length > STEPS + 1) return [];
  const sky = maps.some((m) => m.daylight), sun = shadows && (sky || s.windows.length > 0);
  const day = (from: Layered['from']): Layered['from'] | null => (sky || !s.windows.length ? from : null);
  const dusk = !!s.afterDark?.lit;
  const out: Kind[] = [], add = (from: Kind['from'] | null, many = false, two = false) => { if (from) out.push({ from, sun: PLAIN.has(from) ? false : sun, many, two, ...(dusk && from !== 'contact' && from !== 'caster' && { dusk }) }); };
  const flat = maps.some((m) => m.content && !m.vertex && (m.texcoord ?? 1) === 1) ? day('map') : null;
  const points = !day('vertex') ? null : each ? 'copy' : maps.some((m) => m.content && m.vertex) ? 'vertex' : null, furnished = s.furniture.length > 0;
  add(flat); add(points, true);
  if (furnished) add('around', true);
  add('around'); add(flat, true);
  add('glass', false, true);
  if (furnished) add('contact');
  if (sun) add('caster', false, true);
  add('around', false, true);
  if (furnished) add('around', true, true);
  add(points, true, true); add(flat, false, true);
  return out;
}
const PLAIN = new Set<string>(['glass', 'contact', 'caster']);
export const keyOf = (k: Kind) => `authored:${k.from}:${+k.sun}:${+k.many}:${+k.two}${k.dusk ? ':dusk' : ''}`;

let rig: Rig | null = null, dark: Rig | null = null, atlas: THREE.Texture | null = null, sky: THREE.Texture | null = null;
function texel(channel: number) {
  const t = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.channel = channel; t.needsUpdate = true;
  return t;
}

export function standIn(k: Kind): THREE.Mesh {
  const g = new THREE.BufferGeometry(), put = (n: string, size: number) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(3 * size), size));
  put('position', 3);
  if (k.from === 'contact') { put('uv', 2); put('edge', 3); return new THREE.Mesh(g, contactMaterial()); }
  if (k.from === 'caster') return new THREE.Mesh(g, new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }));
  put('normal', 3);
  if (!rig) { const G = new Plan2({ x0: 0, z0: 0, x1: 1, z1: 1 }, 4), F = [new FloorLight(G, 0, [])]; rig = new Rig(G, F, 0.1); dark = new Rig(G, F, 0.1); dark.night = NightRig.sample(F); }
  const glass = k.from === 'glass', from = k.from === 'glass' ? 'around' : k.from === 'copy' ? 'vertex' : k.from;
  const src = new THREE.MeshStandardMaterial({ side: k.two ? THREE.DoubleSide : THREE.FrontSide, transparent: glass, depthWrite: !glass, opacity: glass ? 0.3 : 1 });
  const m = lit(src, { fill: 1, shade: false, vertex: false, layers: { rig: k.dusk ? dark! : rig, from, day: from, sun: k.sun, channel: from === 'map' ? 1 : 0, glass } });
  if (from === 'map') {
    m.lightMap = atlas ??= texel(1); put('uv1', 2);
    calibrateLit(m, 1, 1, (sky ??= texel(0)));
  }
  if (k.from === 'vertex') { put('bakelight', 3); put('skylight', 3); }
  if (k.from === 'copy') for (const n of ['bakelight', 'skylight']) g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(3), 3));
  const o = k.many ? new THREE.InstancedMesh(g, m, 1) : new THREE.Mesh(g, m);
  o.receiveShadow = k.sun && !glass;
  if (!glass) evenOut([o]);
  return o;
}

interface Watch { stock: Stock; specs: { at: readonly [number, number]; spec: HeroSpec; each: boolean }[] }
const watches = new WeakMap<Stock, Watch>();

export function forestock(ctx: Ctx, spec: HeroSpec, raw: unknown) {
  const q = ctx.config?.quality;
  if (q !== 'high' && q !== 'ultra') return;
  const stock = stockOf(ctx);
  if (!stock) return;
  let w = watches.get(stock);
  if (!w) {
    const made: Watch = (w = { stock, specs: [] });
    watches.set(stock, made);
    const S = ctx.services;
    const may = () => { const P = S.player; return !!P && P.mode === 'foot' && !P.vehicle && !S.interiors?.inside && !S.homes?.current; };
    const timer = setInterval(() => {
      if (!may()) return;
      const p = S.player!.position, shadows = !!(S.env as { sun?: { light: THREE.Light } } | undefined)?.sun?.light.castShadow;
      const far = (x: Watch['specs'][number]) => Math.hypot(x.at[0] - p.x, x.at[1] - p.z);
      const near = made.specs.filter((x) => far(x) < REACH).sort((a, b) => far(a) - far(b));
      if (!near.length) return;
      made.specs = made.specs.filter((x) => !near.includes(x));
      for (const x of near) for (const k of kindsOf(x.spec, shadows, x.each)) stock.want(keyOf(k), () => standIn(k), may);
      if (!made.specs.length) { clearInterval(timer); watches.delete(stock); }
    }, EVERY);
  }
  w.specs.push({ at: spec.exits[0]?.door?.at ?? spec.spawn.at, spec, each: !!(raw as { instanceLight?: unknown } | undefined)?.instanceLight });
}
