
import * as THREE from 'three/webgpu';
import { agreed, either, pick, uberOf, uberTexture, uberValue, type Joined, type Known } from '../../../core/seamless/uber.ts';
import { bounceOn, bounces, hasBounce } from '../hifi-bounce.ts';
import { T, type N } from '../hifi-reflect.ts';
import type { Lit, Source } from '../hifi-shade.ts';
import { LAYERS, type Encoding, type Layer } from '../hifi-spec.ts';
import { GLINT, type StreetGlass } from '../hifi-street.ts';
import { hasVolume, type HomeBounce } from '../rendering/bounce/index.ts';

type Mixed = { attr: string; scale: number; node: N };
export interface Blend {
  key: string; layers: Partial<Record<Layer, Mixed>>;
  pick(what: Layer | 'any' | 'lamp', baked: N, open: N): N;
  choose(what: Layer, baked: () => N, open: () => N): N;
}

interface Noted {
  id: string; lit: Lit; kind: 'surface' | 'lamp' | 'glass'; sheer: boolean; enc: Encoding; ch: number;
  graph(u: Blend): N;
}
const noted = new WeakMap<object, Noted>();
export const note = (m: object, n: Noted) => { noted.set(m, n); };

interface Pane { id: string; look: THREE.Vector4 | null; over: boolean; pane(): N }
const panes = new WeakMap<object, Pane>();
export const notePane = (m: object, p: Pane) => { panes.set(m, p); };
const windows = new WeakMap<object, { s: StreetGlass; alone: boolean }>();
export const noteWindow = (m: THREE.MeshStandardNodeMaterial, s: StreetGlass) => { windows.set(m, { s, alone: s.aloneOn(m) }); };

const none = new THREE.DataTexture(new Uint8Array(4), 1, 1);
none.magFilter = none.minFilter = THREE.LinearFilter; none.needsUpdate = true;

const mapped = (s?: Source) => !!s && 'map' in s;

export interface Outside { street?: StreetGlass | null; volume?: HomeBounce | null }

export const OUT = 'out';
const PANE = 'pane:', WINDOW = 'window:';

export function knownLight(m: THREE.Material): Known | null {
  const q = m as N, n = noted.get(m);
  const k: Known = { vertexAO: !!q.aoNode, keepNormal: !!q.normalNode };
  if (!n) {
    const p = panes.get(m), w = windows.get(m);
    if (p) return { ...k, family: PANE + p.id, output: true, textures: 1 };
    if (w) return { ...k, family: WINDOW + w.s.key + (w.alone ? '|alone' : ''), gated: true, textures: 1 };
    if (hasVolume(m)) return { ...k, family: OUT, textures: 1 };
    return hasBounce(m) || !(Object.hasOwn(m, 'setupLightingModel') || Object.hasOwn(m, 'customProgramCacheKey')) ? { ...k, family: OUT } : k;
  }
  const used = Object.values(n.lit.layers) as Source[], maps = used.filter(mapped).length;
  if (mapped(n.lit.layers.daylight) && mapped(n.lit.layers.combined)) return null;
  const lean = n.kind === 'surface' && !n.sheer && maps && maps === used.length ? LAYERS.filter((l) => n.lit.layers[l]).join() : undefined;
  return {
    ...k, lean, family: `${n.id}${n.kind === 'glass' ? 'g' : n.sheer ? 's' : ''}`, gated: n.kind === 'lamp', output: n.kind === 'glass',
    attrs: used.flatMap((s) => ('attr' in s ? [s.attr] : [])), uv: maps ? n.ch : 0, textures: n.kind === 'glass' ? 1 : n.sheer ? 0 : 2,
  };
}

const slotOf = (k: Layer) => (k === 'lamps' ? 1 : 0);

export function joinLight(family: string, members: THREE.Material[], o: Outside = {}, common = false): string | Joined {
  const street = o.street?.usable ? o.street : null;
  if (family === OUT) {
    const m0 = members[0], solid = common && !m0.transparent && !(m0.alphaTest > 0);
    if (common && !solid) return '';
    const volume = (solid ? o.volume?.takes(members) : o.volume?.joins(members)) ? o.volume! : null;
    if (!solid && !volume && !members.some((m) => hasBounce(m) || bounces(m as THREE.MeshStandardMaterial))) return '';
    for (const m of members) uberOf(m).bounce = hasBounce(m) ? 1 : 0;
    const on = uberValue('bounce', 'float');
    if (volume) return { key: `bounce|${volume.key}`, light: (model) => { bounceOn(model, on); volume.light(model, uberValue('volume', 'float')); } };
    return { key: 'bounce', light: (model) => bounceOn(model, on) };
  }
  if (family.startsWith(WINDOW)) {
    const { s, alone } = windows.get(members[0])!;
    return alone ? { key: 'alone', gate: s.glaze(true), light: (model) => s.behind(model) } : { key: '', gate: s.glaze(false) };
  }
  if (family.startsWith(PANE)) return street ? reflectStreet(street, members) : '';
  const key = joinIndoor(members);
  return street && panes.has(members[0]) ? { ...reflectStreet(street, members), key: `${key}|street` } : key;
}

function reflectStreet(street: StreetGlass, members: THREE.Material[]): Joined {
  for (const m of members) {
    const v = uberOf(m), { look, over } = panes.get(m)!;
    v.streetOn = look ? 1 : 0; v.streetLook = look ?? new THREE.Vector4(1, 1, 1, 0.5); v.streetOver = over ? 1 : 0;
  }
  return {
    key: street.key,
    output: street.output(panes.get(members[0])!.pane, uberValue('streetLook', 'vec4'), uberValue('streetOn', 'float'), noted.has(members[0]) ? false : uberValue('streetOver', 'float')),
    light: (model) => {
      const finish = Object.getPrototypeOf(model).finish;
      model.finish = (b: N) => { GLINT.assign(b.context.reflectedLight.directSpecular); finish.call(model, b); };
    },
  };
}

function joinIndoor(members: THREE.Material[]): string {
  const all = members.map((m) => noted.get(m)!), { enc, ch } = all[0];
  const layers: Blend['layers'] = {}, sig: string[] = [];
  const on = uberValue('litOn', 'vec4'), from = uberValue('litFrom', 'vec4'), gain = uberValue('litGain', 'vec4');
  const comp = ['x', 'y', 'z', 'w'];
  for (const [i, k] of LAYERS.entries()) {
    const used = all.map((n) => n.lit.layers[k]).filter((s): s is Source => !!s);
    if (!used.length) continue;
    const maps = used.some(mapped), attrs = [...new Set(used.flatMap((s) => ('attr' in s ? [s.attr] : [])))].sort();
    let node: N = null;
    if (maps) {
      const t = uberTexture(`lit${slotOf(k)}`, uvOf(ch));
      node = enc === 'rgbm' ? T.sRGBTransferEOTF(t.rgb).mul(t.a) : t.rgb;
    }
    if (attrs.length) {
      const a = T.attribute(attrs[0], 'vec3');
      const t = node; node = t ? either(from[comp[i]], 'vec3', () => a, () => t) : a;
    }
    layers[k] = { attr: k, scale: 0, node: node.mul(gain[comp[i]]) };
    sig.push(`${k}${+maps}${attrs.join()}`);
  }
  const has = (n: Noted, what: Layer | 'any' | 'lamp') => { const L = n.lit.layers; return what === 'any' ? Object.keys(L).length > 0 : what === 'lamp' ? !!(L.lamps || L.combined) : !!L[what]; };
  const which = (what: Layer | 'any' | 'lamp'): N => agreed(all, (n) => has(n, what)) ?? (what === 'any' ? on.w : what === 'lamp' ? T.max(on.y, on.z) : on[comp[LAYERS.indexOf(what)]]);
  for (const w of [...LAYERS, 'any', 'lamp'] as const) { const v = agreed(all, (n) => has(n, w)); sig.push(v === undefined ? '?' : String(+v)); }
  const u: Blend = {
    key: sig.join(), layers,
    pick: (what, a, b) => pick(which(what), a, b),
    choose: (what, a, b) => either(which(what), 'vec3', a, b),
  };
  const run = all[0].graph(u);
  members.forEach((m, j) => {
    const n = all[j], v = uberOf(m), L = n.lit.layers;
    v.litOn = new THREE.Vector4(); v.litFrom = new THREE.Vector4(); v.litGain = new THREE.Vector4();
    v.lit0 = v.lit1 = none;
    LAYERS.forEach((k, i) => {
      const s = L[k];
      if (!s || 'node' in s) return;
      v.litOn.setComponent(i, 1); v.litOn.w = 1; v.litGain.setComponent(i, s.scale);
      if ('attr' in s) v.litFrom.setComponent(i, 1); else v[`lit${slotOf(k)}`] = s.map;
    });
    relight(m, run);
  });
  return u.key;
}

const uvNodes = new Map<number, N>();
const uvOf = (ch: number) => { let n = uvNodes.get(ch); if (!n) uvNodes.set(ch, (n = T.uv(ch))); return n; };

function relight(m: N, run: N) {
  const was = (m._uberLight ??= m.setupLightingModel);
  m.setupLightingModel = (b: N) => {
    const model = was(b), { direct, indirect } = Object.getPrototypeOf(model);
    model.indirect = (bb: N) => run(bb, model, direct, indirect);
    return model;
  };
}
