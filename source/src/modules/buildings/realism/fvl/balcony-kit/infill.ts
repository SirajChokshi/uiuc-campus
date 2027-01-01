
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Chunk } from '../../../../../core/chunks.ts';
import type { Insets } from '../../../../../core/insets.ts';
import type { Ctx } from '../../../../../core/types.ts';
import { castReach } from '../../../../../core/shadow-reach.ts';
import { PieceArena, type Piece } from '../../../arena.ts';
import { tierFor } from '../../../casters.ts';
import type { N } from '../../../material.ts';
import { SURF, type MeshBuf } from '../../../mesh.ts';
import { order, rawMesh, type Owned } from '../../../scene.ts';
import { castParts } from '../../../slim/driftcut.ts';
import type { Texels } from '../../../texels.ts';
import { kit, takeInfill } from './kit.ts';
import { MAKES, SHADE, infill } from './parts.ts';

const T: N = TSL;
const { float, vec3, vec4, mix, min, max, abs, floor, fract, saturate, smoothstep, clamp, dot, normalize, select } = T;

function finishOf(t: Texels | undefined, s: number): [number, number, number] {
  const size = t ? t.N * t.N * 4 : 0, at = t ? Math.round(t.table[s * 4 + 2] ?? 0) * size : 0;
  if (!t || t.alb.length < at + size || t.det.length < at + size || !size) return [0.98, 0.5, s === SURF.metal ? 0.5 : 0];
  let g = 0, r = 0, m = 0, n = 0;
  for (let i = at; i < at + size; i += 4 * 61) { const a = t.alb[i + 1] / 255; g += a * a * 2.5; r += t.det[i + 2] / 255; m += t.det[i + 3] / 255; n++; }
  return [(g / n) * 0.98, r / n, m / n];
}

export function infillMaterial(t?: Texels, sun?: N, light?: N) {
  const mat = new THREE.MeshStandardNodeMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  mat.name = 'buildings.guards';
  mat.userData.weather = false;
  const metal = finishOf(t, SURF.metal), paint = finishOf(t, SURF.plain);
  const rows = T.uniformArray(MAKES.map((k) => { const [lo, hi] = infill(k), F = k.painted ? paint : metal; return new THREE.Vector4(k.bar, hi - lo, F[1], F[2]); }), 'vec4');
  const gains = T.uniformArray(MAKES.map((k) => new THREE.Vector4((k.painted ? paint : metal)[0], k.painted ? 1 : 0, 0, 0)), 'vec4');

  const aF = T.attribute('aFace', 'vec4'), aC = T.attribute('aTint', 'vec4');
  const which = T.int(clamp(aF.z.add(0.5), 0, MAKES.length - 1));
  const row = T.varying(rows.element(which)).setInterpolation('flat'), gain = T.varying(gains.element(which).x).setInterpolation('flat');
  const per = T.varying(aF.w).setInterpolation('flat'), shaded = T.varying(T.step(SHADE - 0.5, aF.z)).setInterpolation('flat');

  const oCol = vec3(0).toVar('gCol'), oN = vec3(0, 0, 1).toVar('gN'), oAo = float(1).toVar('gAo');
  mat.colorNode = T.Fn(() => {
    const u = aF.x.toVar(), h = aF.y.toVar(), P = T.positionWorld;
    const fw = max(T.fwidth(u), 1e-4).toVar();
    const Ng = normalize(T.normalWorldGeometry).toVar(), Tg = vec3(Ng.z, 0, Ng.x.negate()).toVar();
    const toEye = T.cameraPosition.sub(P).toVar(), dist = T.length(toEye).toVar(), V = toEye.div(max(dist, 1e-3)).toVar();
    const facing = dot(V, Ng).toVar(), sg = select(facing.lessThan(0), float(-1), float(1)).toVar();
    const Nv = Ng.mul(sg).toVar();
    const slope = clamp(dot(V, Tg).div(max(abs(facing), 0.12)), -6, 6).toVar();
    const w = min(row.x.mul(per), 0.6).toVar(), flank = min(w.mul(abs(slope)), float(0.97).sub(w)).toVar(), duty = w.add(flank).toVar();

    const far = smoothstep(18, 45, dist).toVar();
    const f = fw.mul(mix(1.1, 1.8, far)).toVar();
    const x = u.sub(0.5).add(duty.mul(0.5)).toVar();
    const area = (s: N): N => floor(s).mul(duty).add(min(fract(s), duty));
    const lifted = min(duty.mul(mix(1, 1.35, smoothstep(0.15, 0.6, fw))), 0.95).toVar(), lift = lifted.div(max(duty, 1e-3));
    const cover = mix(saturate(area(x.add(f.mul(0.5))).sub(area(x.sub(f.mul(0.5)))).div(f).mul(lift)), lifted, smoothstep(0.35, 0.8, fw)).toVar();

    const c = fract(u).sub(0.5).add(duty.mul(0.5)).toVar();
    const dir = select(slope.lessThan(0), float(-1), float(1)).toVar();
    const into = select(dir.greaterThan(0), c.sub(w), flank.sub(c)).toVar();
    const onFlank = saturate(into.div(fw).add(0.5)).mul(saturate(flank.div(fw))).toVar();
    const across = clamp(select(dir.greaterThan(0), c, c.sub(flank)).div(w).mul(2).sub(1), -1, 1).toVar();
    const faceN = normalize(Nv.add(Tg.mul(across.mul(across).mul(across).mul(0.7))));
    const flankN = normalize(Tg.mul(dir).add(Nv.mul(0.25)));
    const sharp = normalize(mix(faceN, flankN, onFlank));
    const mean = normalize(mix(Nv, Tg.mul(dir), flank.div(duty).mul(0.7)));
    const soft = max(smoothstep(0.06, 0.25, fw), far).toVar();
    oN.assign(T.transformNormalToView(normalize(mix(sharp, mean, soft))));

    const tint = min(T.pow(aC.rgb, vec3(2.2)), vec3(0.78)).toVar();
    const col = mix(vec3(T.luminance(tint)), tint, 0.85).mul(gain);
    const ends = min(h, row.y.sub(h));
    const ao = mix(mix(0.72, 1, smoothstep(0, 0.08, ends)), 0.97, soft).toVar();
    oCol.assign(col.mul(mix(0.55, 1, ao)).mul(shaded.oneMinus()));
    oAo.assign(mix(0.25, 1, ao).mul(shaded.oneMinus()));

    const fall = saturate(h.oneMinus()), edge = min(u, per.sub(u)).toVar();
    const spread = mix(smoothstep(-0.05, 0.6, edge), mix(1.25, 0.9, smoothstep(0, 0.8, edge)), aC.b);
    const lit = light ? smoothstep(0.05, 0.5, dot(light, Ng)).mul(smoothstep(0, 0.2, light.y)) : float(0);
    const seen = smoothstep(0.08, 0.35, facing);
    const dim = saturate(fall.mul(fall).mul(aC.r).mul(spread).mul(mix(1, 0.7, lit))).mul(seen);
    return vec4(oCol, mix(cover, dim, shaded));
  })();
  mat.normalNode = oN;
  mat.roughnessNode = mix(row.z, 1, shaded);
  mat.metalnessNode = row.w.mul(shaded.oneMinus());
  mat.aoNode = oAo;
  if (sun) mat.receivedShadowPositionNode = T.positionWorld.add(sun.mul(0.08));
  return mat;
}

function addShadows(mesh: THREE.Mesh) {
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  mat.name = 'buildings.guards-caster';
  const aF = T.attribute('aFace', 'vec4');
  mat.maskShadowNode = abs(fract(aF.x).sub(0.5)).lessThan(0.13).and(aF.z.lessThan(SHADE - 0.5));
  const g0 = mesh.geometry, g = new THREE.InstancedBufferGeometry();
  for (const k of ['position', 'normal', 'aFace']) g.setAttribute(k, g0.attributes[k]);
  g.setIndex(g0.index);
  g.boundingBox = g0.boundingBox; g.boundingSphere = g0.boundingSphere;
  g.instanceCount = 0;
  const c = new THREE.Mesh(g, mat);
  c.name = 'balcony-guards-caster'; c.castShadow = true; c.receiveShadow = false; c.matrixAutoUpdate = false; c.raycast = () => {};
  c.onBeforeShadow = (_r, _o, cam) => { const r = castReach(cam); g.instanceCount = r && tierFor(r.texel) < 0 && castParts(g, g0, cam, r) ? 1 : 0; };
  c.onAfterShadow = () => { g.instanceCount = 0; };
  g0.addEventListener('dispose', () => { g.dispose(); c.dispose(); mat.dispose(); });
  mesh.add(c);
}

interface Held extends Piece { key: number }
let host: { arena: PieceArena<Held>; live: Set<Held>; insets?: Insets; queued: boolean } | undefined;

export function hostGuards(ctx: Ctx, track: (o: Owned) => () => void, insets?: Insets, tex?: Texels) {
  const casts = ctx.renderer.shadowMap.enabled, sun = (ctx.services.env?.uniforms as N)?.sunDirection;
  const mat = infillMaterial(tex, casts ? sun : undefined, sun), root = new THREE.Group();
  root.name = 'balcony-guards';
  ctx.scene.add(root);
  kit.on = true;
  kit.spared.clear();
  for (const h of ctx.data.homes ?? []) if (h.buildingId) kit.spared.add(h.buildingId);
  const arena = new PieceArena<Held>({
    track, place: (p) => p.key,
    raw: (p) => { const mesh = rawMesh(p, mat); mesh.name = 'balcony-guards'; mesh.castShadow = false; mesh.raycast = () => {}; if (casts && sun) addShadows(mesh); return mesh; },
  }, root);
  host = { arena, live: new Set(), insets, queued: false };
}

function sync() {
  const H = host;
  if (!H || H.queued) return;
  H.queued = true;
  queueMicrotask(() => { H.queued = false; H.arena.sync(H.live); });
}

export function showGuards(ch: Chunk, buf: MeshBuf, spans: [string, number, number][]) {
  const all = takeInfill(buf), H = host;
  if (!all || !H) return;
  const mine: Held[] = [];
  for (const [id] of spans) {
    const b = all.get(id);
    if (!b) continue;
    let idx = b.idx.slice(0, b.ni);
    if (H.insets?.any) {
      const cut = H.insets, f = b.f;
      idx = idx.filter((_, i) => { const v = b.idx[i - (i % 6)] * 10; return !cut.cuts(f[v], f[v + 1] + 0.4, f[v + 2], 0.3); });
      if (!idx.length) continue;
    }
    const p: Held = { id, f: b.f.slice(0, b.nv * 10), c: b.c.slice(0, b.nv * 4), idx, key: order(b.f[0], b.f[2]) };
    mine.push(p); H.live.add(p);
  }
  if (!mine.length) return;
  sync();
  ch.onDispose(() => { for (const p of mine) H.live.delete(p); sync(); });
}
