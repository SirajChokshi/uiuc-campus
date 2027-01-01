import * as THREE from 'three/webgpu';
import { compressFinal } from '../../core/slim/compress-final.ts';
import { attribute, float, int, mix, normalMap, normalView, normalWorld, positionViewDirection, positionWorld, smoothstep, sqrt, step, texture, uniform, uv, vec2, vec3, vec4, max, positionView } from 'three/tsl';
import type { MaterialsService } from '../materials/api.ts';
import { uploadOnce } from '../materials/once.ts';
import { MATTE, SHEET_MARK } from './glass/glass.ts';
import { tracedRooms } from './glass/rooms-shader.ts';
import { PANE, SURFACES, TILE, type SignQuad, type Surface, SPRAY, SPRAY_MARK } from './kit.ts';
import { splitData } from './lmperf/garages-data.ts';
import { surfaceNode } from './lmperf/landmarks-surface.ts';
import { codeVertices } from './lmperf/landmarks-verts.ts';
import { SignAtlas, signMesh, signNodes } from './signs.ts';
import { LAYERS, WEATHER, sources, weatherNoise, type Baked, type LayerJob, type Pixels } from './textures.ts';

const pixels = (t: THREE.Texture | null | undefined): Pixels | null => {
  const im = t?.image as { data?: Uint8Array; width?: number; height?: number } | undefined;
  return im?.data instanceof Uint8Array && im.width && im.width === im.height && im.data.length === im.width * im.width * 4 ? { d: im.data, n: im.width } : null;
};

export function planTextures(quality: string, lib?: MaterialsService) {
  const n = quality === 'low' ? 256 : 512, scale = LAYERS.map(() => [1, 1] as [number, number]);
  const jobs: LayerJob[] = LAYERS.map((name, layer) => {
    const src = sources(layer);
    if (!lib?.info || !src || name === 'pane' || name === 'spray') return { layer, n };
    const [keys, hue, contrast] = src;
    try {
      for (const k of keys) {
        if (!lib.resolve(k)) continue;
        const info = lib.info(k);
        if (!info.asset || !(info.tileSize?.[0] > 0 && info.tileSize[1] > 0)) continue;
        const m = lib.get(k), al = pixels(m.map), nr = pixels(m.normalMap), orm = pixels(m.roughnessMap);
        if (!al || !nr || !orm) continue;
        scale[layer] = [TILE[name] / info.tileSize[0], TILE[name] / info.tileSize[1]];
        return { layer, n, from: { al, nr, orm, hue, contrast } };
      }
    } catch (e) { console.warn(`[landmarks] ${name} stays procedural`, e); }
    return { layer, n };
  });
  return { n, scale, jobs };
}
export type TexturePlan = ReturnType<typeof planTextures>;

function tiled<T extends THREE.Texture>(t: T) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

export interface LandmarkMaterials { body: THREE.MeshStandardNodeMaterial; caster: THREE.MeshBasicNodeMaterial; sign: THREE.MeshStandardNodeMaterial; clear: THREE.MeshStandardNodeMaterial; night: { value: number }; atlas: SignAtlas; ready: Promise<void> }

export function makeMaterials(quality: string, plan: TexturePlan, bake: (j: LayerJob) => Promise<Baked>, renderer?: THREE.WebGPURenderer): LandmarkMaterials {
  const N = plan.n, size = N * N * 4, A = new Uint8Array(size * LAYERS.length), packed = splitData(N, renderer), B = new Uint8Array(packed ? 0 : size * LAYERS.length);
  const tex = { a: tiled(new THREE.DataArrayTexture(A, N, N, LAYERS.length)), b: packed ? null : tiled(new THREE.DataArrayTexture(B, N, N, LAYERS.length)) };
  tex.a.anisotropy = 8; if (tex.b) tex.b.anisotropy = 8;
  const ready = Promise.all(plan.jobs.map(async (j) => {
    const r = await bake(packed ? { ...j, split: true } : j);
    A.set(r.a, j.layer * size);
    if (packed) return packed.put(j.layer, r);
    B.set(r.b, j.layer * size);
    if (j.layer === SURFACES.facade || j.layer === SURFACES.curtain || j.layer === PANE || j.layer === SURFACES.glass) for (let i = j.layer * size; i < (j.layer + 1) * size; i += 4) B[i + 2] = A[i + 1];
  })).then(() => { tex.a.needsUpdate = true; if (tex.b) tex.b.needsUpdate = true; uploadOnce(compressFinal(tex.a)); if (tex.b) uploadOnce(tex.b); packed?.done(); plan.jobs.length = 0; });

  const night = uniform(0);
  const col = attribute('color', 'vec3'), srf = surfaceNode();
  const spray = step(SURFACES.foliage - 0.5, srf.x).mul(step(srf.x, SURFACES.foliage + 0.5)).mul(step(SPRAY_MARK - 0.5, srf.y));
  const layer = int(mix(srf.x, float(SPRAY), spray).add(0.5));
  const isLayer = (s: Surface | number) => { const i = typeof s === 'number' ? s : SURFACES[s]; return step(i - 0.5, srf.x).mul(step(srf.x, i + 0.5)); };
  const far = isLayer('facade'), grid = max(far, isLayer('curtain')), glazed = max(grid, isLayer(PANE)), brz = isLayer('bronze'), cut = max(far, spray), plainL = float(1).sub(max(glazed, spray));
  const st = uv().mul(mix(float(1), float(0.25), grid));
  const sheet = max(glazed, isLayer('glass'));
  const a = texture(tex.a, st).depth(layer), b = packed ? packed.read(st, layer, srf, sheet) : texture(tex.b!, st).depth(layer);
  const marked = step(SHEET_MARK - 0.5, srf.z), metal = srf.z.sub(marked.mul(SHEET_MARK));
  const rooms = quality === 'low' ? null : tracedRooms(srf, st);
  const near = rooms ? rooms.out.w : float(0);
  const baked = mix(a.rgb.mul(a.rgb), vec3(a.x.mul(a.x)), sheet).mul(3);
  const detail = rooms ? mix(baked, vec3(rooms.out.x), near) : baked;
  const glow = rooms ? mix(b.z.mul(2), rooms.out.y, near) : b.z.mul(2);
  const lit = mix(float(1), glow, max(glazed, sheet.mul(float(1).sub(step(2, srf.w)))));
  const rough = rooms ? mix(a.w.sub(0.5), rooms.out.z.mul(MATTE), near) : a.w.sub(0.5);

  const wt = tiled(new THREE.DataTexture(weatherNoise(), WEATHER, WEATHER)), up = normalWorld.y.abs();
  const along = positionWorld.x.add(positionWorld.z);
  const wp = mix(vec2(along, positionWorld.y), positionWorld.xz, step(0.7, up));
  const broad = texture(wt, wp.mul(1 / 41)).x.sub(0.5);
  const streak = texture(wt, vec2(along.mul(1 / 13), positionWorld.y.mul(1 / 60))).y.sub(0.5);
  const weather = broad.mul(0.22).add(streak.mul(0.06).mul(float(1).sub(up))).add(1);
  let c = col.mul(detail).mul(mix(weather, float(1), max(glazed, isLayer('glass'))));
  const cover = rough.div(MATTE), cloth = cover.mul(2).clamp(0, 1).mul(float(1).sub(smoothstep(0.55, 0.8, cover)));
  const inner = max(glazed, marked);
  const daylight = inner.mul(float(1).sub(smoothstep(0.1, 0.6, night))).mul(float(1).sub(smoothstep(0.07, 0.16, col.y)));
  c = c.add(vec3(1, 0.96, 0.88).mul(detail.x.sub(0.8).max(0).mul(0.045).add(cloth.mul(0.13))).mul(daylight)) as typeof c;
  c = mix(c, mix(vec3(0.42, 0.4, 0.36), vec3(0.16, 0.3, 0.24), brz), b.w.mul(plainL)) as typeof c;
  const alpha = mix(float(1), b.w.mul(float(1).add(spray.mul(smoothstep(15, 90, positionView.z.negate())).mul(0.6))), cut);

  const body = new THREE.MeshStandardNodeMaterial();
  const color = vec4(c.clamp(0, 1), alpha);
  body.colorNode = rooms ? rooms.within(color) : color;
  body.alphaTest = 0.5;
  body.aoNode = max(b.z, sheet);
  body.roughnessNode = srf.y.add(rough).clamp(0.04, 1);
  body.metalnessNode = metal.mul(float(1).sub(rough.max(0).mul(4).min(1).mul(inner)));
  if (rooms) {
    const flat = b.xy.mul(2).sub(1), nxy = flat.add(vec2(rooms.tilt));
    body.normalNode = normalMap(vec3(nxy.mul(0.5).add(0.5), sqrt(max(float(1).sub(nxy.dot(nxy)), 0)).mul(0.5).add(0.5)));
  }
  const lampish = step(2, srf.w);
  const lampLight = rooms ? mix(vec3(1.0, 0.72, 0.42), mix(vec3(1.0, 0.66, 0.36), vec3(0.92, 0.8, 0.62), rooms.tint), near) : vec3(1.0, 0.72, 0.42);
  const glowCol = mix(lampLight, col, lampish);
  const screen = col.mul(srf.w.negate().max(0));
  body.emissiveNode = glowCol.mul(srf.w.max(0)).mul(lit).mul(smoothstep(0.15, 0.8, night)).mul(mix(float(0.9), float(1.6), lampish)).add(screen);

  const atlas = new SignAtlas();
  if (renderer) { atlas.sheet.host(renderer); codeVertices(renderer); }
  const sign = new THREE.MeshStandardNodeMaterial({ roughness: 0.6 });
  const s = signNodes(atlas);
  sign.colorNode = s.color;
  sign.alphaTest = 0.5;
  sign.emissiveNode = s.rgb.mul(attribute('glow', 'float')).mul(night.mul(0.8).add(0.2));
  sign.polygonOffset = true; sign.polygonOffsetFactor = -2; sign.polygonOffsetUnits = -2;
  const caster = new THREE.MeshBasicNodeMaterial();
  const clear = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, roughness: 0.06, metalness: 0.6 });
  const tint = attribute('color', 'vec4'), graze = float(1).sub(normalView.dot(positionViewDirection).abs().clamp(0, 1)).pow(4);
  clear.colorNode = tint.rgb;
  clear.opacityNode = mix(tint.a, float(0.85), graze);
  return { body, caster, sign, clear, night, atlas, ready };
}

export function clearGeometry(v: { pos: Float32Array; nor: Float32Array; col: Float32Array }) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(v.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(v.nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(v.col, 4));
  g.computeBoundingSphere();
  return g;
}

export { leanGeometry as toGeometry } from './lmperf/landmarks-verts.ts';

export function signGeometry(signs: SignQuad[], atlas: SignAtlas) { return signMesh(signs, atlas); }
