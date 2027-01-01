import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { isCut } from '../../../core/inset-mesh.ts';
import type { P3, PeekBox, PeekSite, PeekWindow } from './peek-api.ts';
import type { Steps } from '../hero-pace.ts';
import { ahead, along, facing, front, offset, openingOf, pointOf, reach, rise, type Opening } from './peek-opening.ts';
import { Dissolve, arrivingStep, follow } from '../popin/turns-dissolve.ts';

type N = any;
const T: N = TSL;

const GLASS = /glass|glaz|window/i;
const NOT_GLASS = /decal|grime|vinyl|poster|sticker|neon|film|print|frost|opaque|spandrel|mirror|stained|rail|canopy|skylight|frame/i;
const STAND_IN = /^emissive_.*(room|furn|inside|interior|_int$|int_|shell|goods|stock|lobby)/i;
const HUNG = /neon|poster|decal|sticker|vinyl|sign/i;
const SLACK = 0.12;
const BATCH = 3000;
const TINT = 0.25, CLEAR = [0.04, 0.1];
const F0 = 0.03, MIRROR = 0.2;

export { ahead, along, facing, front, offset, openingOf, pointOf, reach, rise, type Opening };

const boxesOf = (s: PeekSite): PeekBox[] => (Array.isArray(s.clear) ? s.clear : [s.clear]);
const inBox = (b: PeekBox, x: number, y: number, z: number) => x >= b.min[0] && x <= b.max[0] && y >= b.min[1] && y <= b.max[1] && z >= b.min[2] && z <= b.max[2];

export function isGlassName(s: PeekSite, name: string) { return s.glass ? s.glass.includes(name) : GLASS.test(name) && !NOT_GLASS.test(name); }
const renamed = (name: string) => name.replace(/^emissive_always_(room)/, 'emissive_$1').replace(/^(emissive_room)_deep$/, '$1').replace(/^emissive_room_furn$/, 'emissive_furniture');
export function isStandInName(s: PeekSite, name: string) { return s.standIn ? s.standIn.includes(name) || s.standIn.includes(renamed(name)) : STAND_IN.test(name) && !HUNG.test(name); }

const daylight = T.uniform(1).setGroup(T.renderGroup);
const dusk = T.uniform(0).setGroup(T.renderGroup);
export const lightPanes = (k: number, night = 0) => { daylight.value = k; dusk.value = night; };

let graph: { color: N; out: N } | null = null;
function paneGraph() {
  if (graph) return graph;
  const open = T.materialReference('peekOpen', 'float'), shut = T.materialReference('peekShut', 'float'), spec = T.property('vec3', 'totalSpecular');
  const color = T.vec4(T.materialColor, T.mix(shut, shut.mul(TINT).clamp(CLEAR[0], CLEAR[1]).min(shut).mul(T.mix(1, 0.3, dusk)), T.max(open, 0)));
  const out = T.Fn(() => {
    const a = T.diffuseColor.a, body = T.output.rgb.sub(spec).max(0), k = T.max(open, 0);
    const graze = T.saturate(T.abs(T.dot(T.normalView, T.positionViewDirection))).oneMinus();
    const F = T.float(F0).add(T.float(1 - F0).mul(graze.pow(4)));
    const at = T.uv(), r = T.reflectVector, s = at.x.mul(0.9).add(at.y.mul(0.45)).add(r.x.add(r.z).mul(1.5));
    const band = T.smoothstep(0.55, 0.95, T.sin(s.mul(4.2)).mul(0.5).add(0.5)).mul(0.6).add(T.smoothstep(0.2, 1.1, at.y));
    const sheen = T.vec3(0.5, 0.62, 0.8).mul(band.mul(0.012)).mul(graze.pow(3).mul(3).add(1)).mul(daylight);
    const mirror = T.mix(MIRROR, 0.8, graze.pow(3)).mul(T.mix(1, 0.5, dusk));
    const lit = body.mul(a).add(T.min(spec, 6).mul(T.mix(a, mirror, k))).add(sheen.mul(k));
    const cover = a.add(a.oneMinus().mul(F).mul(k)), pass = T.attribute('peekThrough', 'vec3'), veil = T.mix(pass.y, pass.x, T.saturate(at.y).pow(2)).oneMinus().mul(k).mul(T.mix(pass.z, 1, dusk));
    return T.vec4(lit, cover.add(cover.oneMinus().mul(veil))).mul(T.step(0, open)).mul(arrivingStep());
  })();
  return (graph = { color, out });
}

class Pane extends THREE.MeshStandardNodeMaterial {
  peekOpen = -1; peekShut: number;
  constructor(was: THREE.MeshStandardMaterial, tint?: THREE.Color) {
    super({ name: 'peek_glass', roughness: 0.05, metalness: 0, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, forceSinglePass: true,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendEquationAlpha: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    if (was.color) this.color.copy(was.color); else this.color.set('#1a2026');
    if (tint) this.color.multiply(tint);
    if (was.transparent && was.metalness > 0 && !was.metalnessMap) this.color.multiplyScalar(1 - Math.min(1, was.metalness));
    this.peekShut = was.transparent ? was.opacity : 1;
    const g = paneGraph();
    this.colorNode = g.color; this.outputNode = g.out;
    this.userData.weather = false; follow(this);
  }
}

interface Part { mesh: THREE.Mesh; g: THREE.BufferGeometry; kept: number; was: number; shown: boolean }

export interface Opened {
  level: THREE.Object3D;
  panes: THREE.Mesh;
  hidden: number; saved: number;
  set(open: boolean): void;
  fade(k: number): number;
  mix?: Dissolve;
  dispose(): void;
}

function partition(ix: THREE.BufferAttribute, drop: Uint8Array) {
  const a = ix.array as Uint16Array | Uint32Array, back = new (a.constructor as Uint32ArrayConstructor)(a.length);
  let f = 0, b = 0;
  for (let t = 0; t < drop.length; t++) {
    const i = t * 3;
    if (drop[t]) { back[b++] = a[i]; back[b++] = a[i + 1]; back[b++] = a[i + 2]; } else { a[f++] = a[i]; a[f++] = a[i + 1]; a[f++] = a[i + 2]; }
  }
  a.set(back.subarray(0, b), f);
  ix.clearUpdateRanges(); ix.needsUpdate = true;
  return f;
}

export function* opening(site: PeekSite, level: THREE.Object3D, origin: readonly number[], dissolve = false): Steps<Opened | null> {
  const O = site.windows.map(openingOf), boxes = boxesOf(site), keep = site.keep ?? [];
  const parts: Part[] = [], marks: Uint8Array[] = [], pos: number[] = [], nor: number[] = [], uv: number[] = [], pass: number[] = [], through = new Map(site.windows.map((w, i) => [O[i], w]));
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], n = new THREE.Vector3(), e1 = new THREE.Vector3();
  let hidden = 0, work = 0, was: THREE.Material | null = null, shades = 0;
  const shade = new THREE.Color(0, 0, 0);
  for (const child of level.children) {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || Array.isArray(mesh.material)) continue;
    const name = mesh.name || mesh.material.name, glass = isGlassName(site, name);
    if (!glass && !isStandInName(site, name)) continue;
    const g = mesh.geometry, ix = g.index, P = g.attributes.position, C = mesh.material.vertexColors ? g.attributes.color : undefined;
    if (!ix || !P?.array || isCut(g) || g.drawRange.start !== 0 || g.drawRange.count < ix.count || g.groups.length > 1) continue;
    const m = new THREE.Matrix4().makeTranslation(origin[0], origin[1], origin[2]).multiply(mesh.matrix), e = m.elements;
    const count = Math.floor(ix.count / 3), drop = new Uint8Array(count), arr = ix.array;
    const raw = !(P as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && P.array instanceof Float32Array && P.itemSize === 3 ? P.array : null;
    let any = 0;
    for (let t = 0; t < count; t++) {
      if (++work % BATCH === 0) yield;
      for (let k = 0; k < 3; k++) {
        const i = arr[t * 3 + k], x = raw ? raw[i * 3] : P.getX(i), y = raw ? raw[i * 3 + 1] : P.getY(i), z = raw ? raw[i * 3 + 2] : P.getZ(i);
        v[k].set(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
      }
      const cx = (v[0].x + v[1].x + v[2].x) / 3, cy = (v[0].y + v[1].y + v[2].y) / 3, cz = (v[0].z + v[1].z + v[2].z) / 3;
      if (!glass) {
        if (boxes.some((b) => inBox(b, cx, cy, cz)) && !keep.some((b) => inBox(b, cx, cy, cz))) { drop[t] = 1; any++; }
        continue;
      }
      n.subVectors(v[1], v[0]).cross(e1.subVectors(v[2], v[0]));
      const len = n.length();
      if (len < 1e-8) continue;
      n.divideScalar(len);
      const o = O.find((q) => Math.abs(facing(q, n.x, n.y, n.z)) > 0.9 && Math.abs(front(q, cx, cy, cz)) <= q.depth
        && v.every((p) => Math.abs(along(q, p.x, p.z)) <= q.hw + SLACK && Math.abs(rise(q, p.x, p.y, p.z)) <= q.hh + SLACK));
      if (!o) continue;
      drop[t] = 1; any++; was ??= mesh.material;
      if (C) { for (let k = 0; k < 3; k++) { const i = arr[t * 3 + k]; shade.r += C.getX(i); shade.g += C.getY(i); shade.b += C.getZ(i); } shades += 3; }
      const flip = facing(o, n.x, n.y, n.z) < 0, [nx, ny, nz] = offset(o, 0, 0, 1);
      for (const k of flip ? [0, 2, 1] : [0, 1, 2]) { pos.push(v[k].x - origin[0], v[k].y - origin[1], v[k].z - origin[2]); nor.push(nx, ny, nz); const up = rise(o, v[k].x, v[k].y, v[k].z) / o.hh / 2 + 0.5, w = through.get(o), th = w?.through;
        uv.push(along(o, v[k].x, v[k].z) / o.hw / 2 + 0.5, up); pass.push(th?.[0] ?? 1, th?.[1] ?? 1, w?.throughDay ? 0 : 1); }
    }
    if (!any) continue;
    hidden += any;
    parts.push({ mesh, g, kept: 0, was: g.drawRange.count, shown: mesh.visible }); marks.push(drop);
  }
  if (!was) return null;
  for (let i = 0; i < parts.length; i++) { yield; parts[i].kept = partition(parts[i].g.index!, marks[i]); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('peekThrough', new THREE.Float32BufferAttribute(pass, 3));
  geo.computeBoundingSphere();
  const mat = new Pane(was as THREE.MeshStandardMaterial, shades ? shade.multiplyScalar(1 / shades) : undefined), panes = new THREE.Mesh(geo, mat);
  panes.name = 'peek:glass'; panes.position.set(origin[0], origin[1], origin[2]); panes.updateMatrix(); panes.matrixAutoUpdate = false;
  panes.raycast = () => {}; panes.userData.noOcclude = true;
  let on = false;
  const set = (open: boolean) => {
    if (open === on) return;
    on = open;
    for (const p of parts) {
      if (p.kept) p.g.setDrawRange(0, open ? p.kept : p.was); else p.mesh.visible = open ? false : p.shown;
    }
  };
  const mix = dissolve ? Dissolve.of(parts) : null;
  if (mix) follow(mat, mix.share);
  return {
    level, panes, hidden, saved: parts.filter((p) => !p.kept).length, set, mix: mix ?? undefined,
    fade: (k) => { const s = mix ? mix.fade(k) : 1; mat.peekOpen = mix?.live && k >= 0 ? 1 : k; return s; },
    dispose: () => { mix?.dispose(); set(false); panes.removeFromParent(); geo.dispose(); mat.dispose(); },
  };
}
