import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Body } from './body.ts';
import { poseShade } from './climb/pose/shader.ts';
import { planOf, type Plan } from './climb/pose/plan.ts';
import { wear } from './climb/pose/store.ts';
import { closeCarry } from './climb/pose/carry.ts';
import { detailSkin } from './detail/skin.ts';
import { STYLE, bit } from './looks.ts';
import { keepLean, openLean } from './climb/shade/lean.ts';
import { K } from './mesh.ts';
import { NB } from './rig.ts';
import { generatedMaterial, setSurface, shade, shadingOn, worn, type Shaded } from './shading.ts';
import { SWAP_W } from './swap.ts';
import type { Channel } from './kit/format.ts';
import { SHAPE_ROW, channelNode, channelOf, dyeNode, frameOf, lashNode, shapeOfRow, shaped, type Frame } from './kit/look.ts';
import { creased, deepen } from './kit/cloth.ts';
import { kitGraphs, kitNext, shaping, wornBy } from './kit/worn.ts';
import { drapeNext, draped, draping, graphsFor } from './animdeform/drape.ts';
import { TINT_ROW, type Tinting } from './tint.ts';
import { SPAN } from './hero-tone.ts';
import { FACE, decalTexture, detailTexture, faceTexture } from './textures.ts';

type N = any;
const T: N = TSL;
const { Fn, If, attribute, float, int, ivec2, vec2, vec3, vec4, mix, step, abs, max, min, clamp, floor, fract, sin, cos, cross, dot, normalize, length, select, texture, textureLoad, varyingProperty, positionGeometry, normalGeometry, normalLocal } = T;

export const ROW = 12;
const PER_LINE = 16;

export function floatTex(data: Float32Array, w: number, h: number) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}

export interface Tables { body: Body; poses: THREE.DataTexture; live?: boolean;   blocks?: number; people: THREE.DataTexture; face: THREE.Texture; decal: THREE.Texture; detail: THREE.Texture; morph: THREE.DataTexture }

export function makeTables(body: Body, poses: Float32Array, rows: number, people: Float32Array): Tables {
  const { nface, nfaces } = body.meta, W = 1024, H = Math.ceil((nface * nfaces) / W), md = new Float32Array(W * H * 4);
  body.faces.forEach((f, k) => { for (let i = 0; i < nface; i++) md.set([f[i * 3], f[i * 3 + 1], f[i * 3 + 2], 0], (k * nface + i) * 4); });
  return { body, poses: floatTex(poses, NB * 2, rows), people: floatTex(people, ROW * PER_LINE, people.length / 4 / ROW / PER_LINE),
    face: faceTexture(body), decal: decalTexture(), detail: detailTexture(), morph: floatTex(md, W, H) };
}

const qrot = (q: N, v: N) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));
const hemi = (a: N, b: N) => b.mul(select(dot(a, b).lessThan(0), float(-1), float(1)));
const fetchTexel = (tex: THREE.Texture, idx: N, w: number) => { const i = idx.toVar(), row = floor(i.add(0.5).div(w)); return textureLoad(tex, ivec2(int(i.sub(row.mul(w)).add(0.5)), int(row))); };
const smoothstep = (a: N, b: N, x: N) => { const t = clamp(x.sub(a).div(float(b).sub(a)), 0, 1); return t.mul(t).mul(float(3).sub(t.mul(2))); };
const band = (v: N, a: number, b: number) => step(a, v).mul(step(v, b));

function personRow(t: Tables, slot: N) {
  const s: N = floor(slot.add(0.5)), line = floor(s.div(PER_LINE)), col = s.sub(line.mul(PER_LINE)).mul(ROW);
  const P = (i: number, c: N = col, l: N = line): N => textureLoad(t.people, ivec2(int(c.add(i)), int(l)));
  return { col, line, P };
}

function skinBone(t: Tables, anim: N, b: N, p: N, n: N): [N, N] {
  if (t.live) { const x = b.mul(2), y = int(anim.x); const q = textureLoad(t.poses, ivec2(int(x), y)).toVar(); return [qrot(q, p).add(textureLoad(t.poses, ivec2(int(x.add(1)), y)).xyz), qrot(q, n)]; }
  const bone = (row: N) => {
    const r0 = floor(row).toVar(), f = row.sub(r0), x = int(b.mul(2)), x1 = int(b.mul(2).add(1)), y0 = int(r0), y1 = int(r0.add(1));
    const q0 = textureLoad(t.poses, ivec2(x, y0)).toVar(), q1 = textureLoad(t.poses, ivec2(x, y1));
    return [normalize(mix(q0, hemi(q0, q1), f)), mix(textureLoad(t.poses, ivec2(x1, y0)).xyz, textureLoad(t.poses, ivec2(x1, y1)).xyz, f)];
  };
  const [qa, ta] = bone(anim.x), q = qa.toVar(), tr = ta.toVar();
  If(anim.z.greaterThan(0.001), () => {
    const [qb, tb] = bone(anim.y);
    q.assign(normalize(mix(q, hemi(q, qb), anim.z))); tr.assign(mix(tr, tb, anim.z));
  });
  return [qrot(q, p).add(tr), qrot(q, n)];
}

function placePerson(place: N, sp: N, sn: N) {
  const cs = cos(place.w).toVar(), si = sin(place.w).toVar();
  const yaw = (v: N) => vec3(v.x.mul(cs).add(v.z.mul(si)), v.y, v.z.mul(cs).sub(v.x.mul(si)));
  normalLocal.assign(yaw(sn));
  return yaw(sp).add(place.xyz);
}

interface Graphs { row: N; skins: Map<string, N>; dyes: Map<string, N> }
const graphs = new WeakMap<Tables, WeakMap<N, Graphs>>();
const SLOTS = [0, 1, 2];
function graphsOf(t: Tables, slot: N): Graphs {
  let bySlot = graphs.get(t);
  if (!bySlot) graphs.set(t, (bySlot = new WeakMap()));
  let g = bySlot.get(slot);
  if (!g) { const { col, line } = personRow(t, slot); bySlot.set(slot, (g = { row: T.varying(ivec2(int(col), int(line)), 'vTintRow'), skins: new Map(), dyes: new Map() })); }

  if (!g) bySlot.set(slot, (g = { row: varyingProperty('ivec2', 'vTintRow'), skins: new Map(), dyes: new Map() }));
  return kitGraphs(graphsFor(g));
}

function skinGraph(t: Tables, slot: N, bones: 2 | 4, carry?: Shaded['carry'], kind = '', rich = false, shared = false, plan: Plan | null = null): N {
  const g = graphsOf(t, slot), key = `${bones}${carry ? kind : ''}${rich ? '+' : ''}${plan?.key ?? ''}`, have = g.skins.get(key);
  if (have) return have;
  const { P } = personRow(t, slot);
  const node = Fn(() => {
    openLean(carry);
    const place = P(0).toVar(), told = P(1).toVar(), bi = attribute('aBones', 'vec4'), bw = attribute('aWeights', 'vec4');
    const fine = rich ? detailSkin(t.poses, t.blocks!, told, shared, plan) : null, anim = fine ? fine.anim.toVar() : told;
    let sp: N = null, sn: N = null;
    const total = bones === 2 ? bw.x.add(bw.y) : float(1);
    const bent = fine?.p ?? positionGeometry, kit = shaping(g);
    const at = kit ? shaped(frameFor(t), bent, positionGeometry, bi.x, bi.y, bw.x.div(max(bw.x.add(bw.y), 1e-6)), shapeOfRow(P(SHAPE_ROW).w)) : bent;
    for (const c of ['x', 'y', 'z', 'w'].slice(0, bones)) {
      const [a, b] = skinBone(t, anim, bi[c], at, fine?.n ?? normalGeometry), w = bw[c].div(total);
      sp = sp ? sp.add(a.mul(w)) : a.mul(w); sn = sn ? sn.add(b.mul(w)) : b.mul(w);
    }
    if (draping(g)) [sp, sn] = draped(t.poses, anim, at, fine?.n ?? normalGeometry, sp, sn);
    carry?.((d) => {
      const f = skinBone(t, anim, bi.x, positionGeometry, fine ? fine.turn(d) : d)[1], cs = cos(place.w), si = sin(place.w);
      return vec3(f.x.mul(cs).add(f.z.mul(si)), f.y, f.z.mul(cs).sub(f.x.mul(si)));
    }, fine?.p ?? positionGeometry);
    closeCarry(); keepLean(carry, fine?.p);
    return placePerson(place, sp.mul(anim.w).toVar(), normalize(sn).toVar());
  })();
  g.skins.set(key, node);
  return node;
}

const BROAD = 0.15;

function dyeGraph(t: Tables, slot: N, mapped: boolean, rich: Shaded | null, hero = false): N {
  const g = graphsOf(t, slot), key = (rich?.key ?? `${mapped}`) + (hero ? '~' : ''), have = g.dyes.get(key);
  if (have) return have;
  const mask4 = worn('tintMask', 'texture').sample(T.uv()), mask = mask4.xyz;
  const src4: N = rich?.base ?? vec4(T.materialColor, ...(mapped ? [] : [1]));
  const W = vec3(0.2126, 0.7152, 0.0722), lum = dot(src4.xyz, W);
  const broad = hero ? T.exp2(mask4.w.sub(0.5).mul(2 * SPAN)) : null;
  let c: N = src4.xyz;
  for (const i of SLOTS) {
    const base = worn(`tintBase${i}`, 'vec4'), pick = worn(`tintPick${i}`, 'vec4');
    const to = textureLoad(t.people, g.row.add(ivec2(int(pick.w.add(0.5)), 0))).xyz, on = step(0.002, length(to.sub(base.xyz)));
    let k: N = min(lum.div(base.w), 3);
    if (broad) {
      const calm = smoothstep(1.4, 3, dot(to, W).div(base.w)), fine = clamp(lum.div(base.w.mul(broad)), 0.2, 3);
      k = mix(k, min(T.pow(broad, BROAD).mul(fine), 3), calm);
    }
    c = mix(c, to.mul(k), dot(mask, pick.xyz).mul(on));
  }
  const node = vec4(c, src4.w);
  g.dyes.set(key, node);
  return node;
}

function kitGraph(t: Tables, slot: N, mapped: boolean, rich: Shaded | null, hair: boolean): N {
  const g = graphsOf(t, slot), key = `kit${+hair}${rich?.key ?? `${mapped}`}`, have = g.dyes.get(key);
  if (have) return have;
  const src4: N = rich?.base ?? vec4(T.materialColor, ...(mapped ? [] : [1]));
  const { col, line } = personRow(t, slot), row = slot.isUniformNode ? ivec2(int(col), int(line)).toVar('tintRow') : g.row;
  const texel = (i: number) => textureLoad(t.people, row.add(ivec2(i, 0))), at = (ch: Channel) => channelOf(ch, texel);
  const node = Fn(() => {
    const c = vec4(src4).toVar(), skinBase = worn('tintSkin', 'vec4'), hl = vec4(worn('tintHair', 'vec4')).toVar(), hairL = hl.x;
    if (!hair) {
      const dyed = dyeNode(c.xyz, worn('tintMask', 'texture').sample(T.uv()), at, skinBase, hairL, hl.y);
      return vec4(rich?.shared ? creased(dyed) : dyed, c.w);
    }
    const h = vec4(at('hair')).toVar();
    let to = channelNode('hair', c.xyz, h, skinBase, hairL);
    if (rich?.key.startsWith('spec-')) to = mix(lashNode(c.xyz, h, hairL), to, step(0.4, length(varyingProperty('vec4', 'vFlow').xyz)));
    return vec4(mix(c.xyz, to, step(1e-4, abs(h.w))), c.w);
  })();
  g.dyes.set(key, node);
  return node;
}

export function skinPulled(t: Tables, slot: N, p: N, n: N, b0: N, b1: N, w: N, more: N): N {
  const { P } = personRow(t, slot), place = P(0).toVar(), anim = P(1).toVar();
  const [p0, n0] = skinBone(t, anim, b0, p, n), [p1, n1] = skinBone(t, anim, b1, p, n);
  const sp = mix(p1, p0, w).toVar(), sn = mix(n1, n0, w).toVar();
  If(more.y.greaterThan(0), () => {
    const rest = float(1).sub(more.y).sub(more.w).toVar();
    sp.assign(sp.mul(rest)); sn.assign(sn.mul(rest));
    for (const [b, k] of [[more.x, more.y], [more.z, more.w]]) {
      const [q, m] = skinBone(t, anim, b, p, n);
      sp.addAssign(q.mul(k)); sn.addAssign(m.mul(k));
    }
  });
  return placePerson(place, sp.mul(anim.w).toVar(), normalize(sn).toVar());
}

const frames = new WeakMap<Body, Frame>();
const frameFor = (t: Tables) => { let f = frames.get(t.body); if (!f) frames.set(t.body, (f = frameOf(t.body.meta.joints))); return f; };

export function makeAuthoredMaterial(t: Tables, slot: N, src: THREE.MeshStandardMaterial, bones: 2 | 4, tint?: { of: Tinting; mask: THREE.Texture }, geo?: THREE.BufferGeometry, edge = false) {
  const rich = bones === 4 ? shade(geo, src, edge) : null;
  const mat: THREE.MeshStandardNodeMaterial = rich?.mat ?? new THREE.MeshStandardNodeMaterial();
  for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'roughness', 'metalness', 'alphaTest', 'transparent', 'opacity', 'side', 'vertexColors'] as const) (mat as N)[k] = src[k];
  if (bones === 2) { mat.normalMap = mat.roughnessMap = mat.metalnessMap = mat.aoMap = null; mat.roughness = 0.75; mat.metalness = 0; }
  if (src.color) mat.color.copy(src.color);
  if (src.emissive) mat.emissive.copy(src.emissive);
  if (src.normalScale) mat.normalScale.copy(src.normalScale);
  if (mat.transparent) mat.depthWrite = false;
  mat.userData.weather = 'moving';
  let base: N = rich?.base;
  drapeNext(!!t.live && !!geo?.attributes.aDrape);
  if (tint) {
    (mat as N).tintMask = tint.mask;
    for (const i of SLOTS) {
      const ch = tint.of.channels[i], b = new THREE.Color(ch?.base ?? 0);
      (mat as N)[`tintBase${i}`] = new THREE.Vector4(b.r, b.g, b.b, ch?.lum ?? 1);
      (mat as N)[`tintPick${i}`] = ch ? new THREE.Vector4(+(ch.i === 0), +(ch.i === 1), +(ch.i === 2), TINT_ROW[ch.garment]) : new THREE.Vector4(0, 0, 0, 0);
    }
    mat.colorNode = base = dyeGraph(t, slot, !!src.map, rich, bones === 4 && !!tint.mask.userData.broad);
  }
  const dressed = bones === 4 ? wornBy(geo) : undefined, kit = dressed?.kit;
  kitNext(!!kit);
  if (kit && (dressed!.mask || kit.hair)) {
    if (dressed!.mask) (mat as N).tintMask = dressed!.mask;
    const k = kit.of.tones.skin;
    (mat as N).tintSkin = new THREE.Vector4(k.rgb[0], k.rgb[1], k.rgb[2], k.lum);
    const hl = kit.hairLum ?? kit.of.tones.hair.lum;
    (mat as N).tintHair = new THREE.Vector4(hl, kit.faceLum ?? hl, 0, 0);
    mat.colorNode = base = kitGraph(t, slot, !!src.map, rich, !!kit.hair);
  }
  if (kit && rich?.shared) { const finish = rich.finish; rich.finish = (b) => { finish(b); deepen(mat); }; }
  rich?.finish(base);
  const fine = bones === 4 && t.blocks !== undefined && !!geo?.attributes.aDetail, shared = fine && !!rich?.shared;
  const plan = fine ? planOf(geo!, wear(mat, geo)) : null;
  if (rich && t.blocks !== undefined) poseShade(mat, geo, shared);
  mat.positionNode = skinGraph(t, slot, bones, rich?.carry, rich?.key, fine, shared, plan);
  return mat;
}

export function makeCasterMaterial(t: Tables, slot: N) {
  const mat = new THREE.MeshBasicNodeMaterial();
  drapeNext(false); kitNext(false);
  mat.positionNode = skinGraph(t, slot, 4);
  mat.shadowSide = THREE.DoubleSide;
  return mat;
}

export function makeShadowMaterial(t: Tables, kit = false) {
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.positionNode = Fn(() => {
    const place = attribute('aPlace', 'vec4'), who = attribute('aWho', 'vec4'), s = attribute('aBind', 'vec4');
    let row: N = who.x, bind: N = positionGeometry;
    if (kit) {
      const who1 = floor(who.x.add(0.5).div(256)).toVar();
      row = who.x.sub(who1.mul(256));
      const code = shapeOfRow(personRow(t, max(who1.sub(1), 0)).P(SHAPE_ROW).w).mul(step(0.5, who1));
      bind = shaped(frameFor(t), positionGeometry, positionGeometry, s.x, s.y, s.z, code);
    }
    const at = (b: N) => { const x = b.mul(2), y = int(row); return qrot(textureLoad(t.poses, ivec2(int(x), y)), bind).add(textureLoad(t.poses, ivec2(int(x.add(1)), y)).xyz); };
    const kind = s.w, skirt = step(1.5, who.w), pack = who.w.sub(skirt.mul(2));
    const on = select(kind.greaterThan(3.5), skirt, select(kind.greaterThan(2.5), pack, select(kind.greaterThan(0.5), step(abs(kind.sub(who.z)), 0.5), float(1))));
    const p = mix(at(s.y), at(s.x), s.z).mul(who.y).mul(on);
    return placePerson(place, p, vec3(0, 1, 0));
  })();
  return mat;
}

export function makeMaterial(t: Tables, slot: N, o: { detail: boolean; swap?: THREE.Texture }) {
  const m = t.body.meta, J = (i: number) => m.joints.slice(i * 3, i * 3 + 3);
  const hipY = J(16)[1], ankY = J(18)[1], neckY = J(3)[1], neckZ = J(3)[2], eyeY = m.eyes[1], eyeZ = m.eyes[2], eyeX = Math.abs(m.eyes[0]), eyeR = m.eyes[3];
  const hemY = hipY - 0.035, legX = Math.abs(J(16)[0]), legZ = J(16)[2], mouthY = (m.mouth[1] + m.mouth[2]) / 2;

  const { col, line, P } = personRow(t, slot);

  const cover = (p: N, inf: N, g: N, g2: N) => {
    const onArm = step(0.5, inf.y), legT = float(hipY).sub(p.y).div(hipY - ankY);
    const dz = p.z.sub(neckZ - 0.012), nr = length(vec2(p.x, dz)), fw = max(dz.div(max(nr, 0.01)).negate(), 0);
    const neckCut = p.y.sub(neckY - 0.022).add(g2.x.mul(fw).mul(fw)).sub(nr.sub(0.07).mul(1.2)).max(min(p.y.sub(neckY + 0.005), fw.mul(0.1).add(p.y.sub(neckY + 0.05))));
    const hem = float(hemY).sub(g.z);
    const sleeved = mix(min(p.y.sub(hem), neckCut.negate()), g.x.add(step(0.95, g.x).mul(0.07)).sub(inf.x).mul(0.5), onArm);
    const top = mix(sleeved, min(sleeved, float(Math.abs(J(7)[0]) - 0.045).add(max(float(J(7)[1] - 0.08).sub(p.y), 0).mul(2)).sub(abs(p.x))), step(g.x, 0.05));
    const bottom = mix(min(hem.sub(p.y), g.y.sub(legT).mul(0.8)), float(-1), onArm);
    return { top, bottom, legT, onArm };
  };

  const skinA: N = attribute('aSkin', 'vec4'), infoA: N = attribute('aInfo', 'vec4'), clothA: N = attribute('aCloth', 'vec3');
  const vPerson = varyingProperty('ivec3', 'vPerson'), vBind = varyingProperty('vec3', 'vBind'), vInfo = varyingProperty('vec4', 'vInfo'), vN = varyingProperty('vec3', 'vBindN');

  const rich = o.detail && shadingOn(), mat = rich ? generatedMaterial() : new THREE.MeshStandardNodeMaterial();
  mat.roughness = 0.8; mat.metalness = 0;
  const surf = (skin: number, eye: number, fuzz: number, open: N = 1) => { if (rich) setSurface(skin, eye, fuzz, 0.15, open); };
  mat.positionNode = Fn(() => {
    const place = P(0).toVar(), anim = P(1).toVar(), shape = P(2).toVar(), g = P(3).toVar(), g2 = P(4).toVar();
    const code = skinA.w, part = floor(code.add(0.5).div(16)).toVar(), kind = code.sub(part.mul(16)).toVar();
    const bind = positionGeometry.add(clothA).toVar(), bn = vec3(normalGeometry).toVar(), inf = vec4(infoA).toVar(), w = skinA.z.toVar(), b0 = skinA.x.toVar(), b1 = skinA.y.toVar();
    const on = select(part.lessThan(0.5), float(1), step(0.5, T.mod(floor(g2.y.div(T.exp2(max(part.sub(1), 0))).add(0.001)), 2))).toVar();
    const p = positionGeometry.add(attribute('aFem', 'vec3').mul(shape.x)).add(attribute('aHeavy', 'vec3').mul(shape.y)).add(attribute('aMusc', 'vec3').mul(shape.z)).toVar();
    const sw = o.swap;
    if (sw) If(code.lessThan(-0.5), () => {
      const pick = T.mod(floor(g2.z.div(T.exp2(skinA.z.mul(4))).add(0.001)), 16).toVar();
      const i = skinA.x.add(max(pick.sub(1), 0).mul(skinA.y)).toVar();
      const a = fetchTexel(sw, i, SWAP_W).toVar(), b = fetchTexel(sw, i.add(1), SWAP_W).toVar(), c = fetchTexel(sw, i.add(2), SWAP_W).toVar();
      p.assign(a.xyz); bind.assign(a.xyz); kind.assign(a.w); bn.assign(b.xyz); w.assign(b.w);
      inf.assign(vec4(c.xyz, 0)); on.assign(step(0.5, pick));
      b1.assign(floor(c.w.add(0.5).div(32))); b0.assign(c.w.sub(b1.mul(32)));
    });
    If(kind.lessThan(0.5), () => {
      const c = cover(bind, infoA, g, g2), worn = smoothstep(-0.02, 0.015, max(c.top, c.bottom)).toVar();
      p.addAssign(clothA.mul(worn).mul(g.w));
      If(infoA.w.lessThan(m.nface + 0.5), () => { p.addAssign(fetchTexel(t.morph, floor(shape.w).mul(m.nface).add(infoA.w).sub(1), 1024).xyz.mul(fract(shape.w).mul(2))); })
        .Else(() => {
          const hi = floor(infoA.w.div(4096)).toVar(), lo = infoA.w.sub(hi.mul(4096)).toVar(), u = hi.div(4095).mul(2).sub(1).toVar(), v = lo.div(4095).mul(2).sub(1).toVar();
          const z = float(1).sub(abs(u)).sub(abs(v)).toVar(), f = max(z.negate(), 0).toVar();
          const cn = normalize(vec3(u.sub(select(u.lessThan(0), f.negate(), f)), v.sub(select(v.lessThan(0), f.negate(), f)), z));
          bn.assign(normalize(mix(normalGeometry, cn, worn)));
          inf.assign(vec4(infoA.xyz, 0));
        });
    });
    vPerson.assign(T.ivec3(int(col), int(line), int(kind.add(0.5)))); vBind.assign(bind); vInfo.assign(inf); vN.assign(bn);

    const [p0, n0] = skinBone(t, anim, b0, p, bn), [p1, n1] = skinBone(t, anim, b1, p, bn);
    const sp = mix(p1, p0, w).mul(anim.w).mul(on).toVar(), sn = normalize(mix(n1, n0, w).add(vec3(0, 1e-5, 0))).toVar();
    return placePerson(place, sp, sn);
  })();
  const rough = float(0.85).toVar('cRough'), bump = float(0).toVar('cBump');
  const out = Fn(() => {
    const F = (i: number) => textureLoad(t.people, ivec2(vPerson.x.add(int(i)), vPerson.y)).toVar();
    const g = F(3), g2 = F(4), c5 = F(5), c6 = F(6), c7 = F(7), c8 = F(8), c9 = F(9), c10 = F(10), c11 = F(11);
    const skinC = c5.xyz, hairC = c6.xyz, shirtC = c7.xyz, pantsC = c8.xyz, accC = c9.xyz, shoeC = c10.xyz, packC = c11.xyz;
    const p = vBind, inf = vInfo, bn = vN, k = float(vPerson.z);
    const is = (v: number) => abs(k.sub(v)).lessThan(0.5), st = (v: number) => abs(c7.w.sub(v)).lessThan(0.5);
    const color = vec3(0.5).toVar();
    surf(0, 0, 0);

    const uvA = vec2(p.x.add(p.z.mul(0.7)), p.y.add(p.z.mul(0.3)));
    const det = texture(t.detail, uvA.mul(2.2)).toVar();
    const fine = o.detail ? texture(t.detail, uvA.mul(12)).toVar() : vec4(0.5);
    const strands = texture(t.detail, vec2(p.x.add(p.z.mul(1.3)).mul(16), p.y.add(p.z).mul(3))).b.toVar();
    const decal = (id: N, cx: number, cy: number, size: number, back = false) => {
      const i = max(id, 0), u = (back ? p.x : p.x.negate()).sub(cx).div(size).add(0.5), v = p.y.sub(cy).div(size).add(0.5);
      const inside = band(u, 0, 1).mul(band(v, 0, 1)).mul(back ? step(0.02, p.z) : step(p.z, -0.02)).mul(step(0, id));
      return texture(t.decal, vec2(clamp(u, 0.01, 0.99).add(T.mod(i, 4)).div(4), clamp(v, 0.01, 0.99).add(float(1).sub(floor(i.div(4)))).div(2))).r.mul(inside).toVar();
    };
    const dFront = decal(c9.w, 0, 1.26, 0.2), dBack = decal(c10.w, 0, 1.25, 0.27, true), dLogo = decal(float(1), -0.085, 1.31, 0.055);
    const fuv = vec2(p.x.add(FACE.w / 2).div(FACE.w), p.y.sub(eyeY - FACE.below).div(FACE.h));
    const face = texture(t.face, clamp(fuv, 0, 1)).mul(step(p.z, eyeZ + 0.035)).mul(band(fuv.y, 0, 1)).toVar();
    const cloth = (c: N) => c.mul(mix(0.95, 1.04, det.r)).mul(mix(0.93, 1.06, fine.g));
    const drape = o.detail ? texture(t.detail, vec2(p.x.add(p.z.mul(0.8)).mul(1.3).add(p.y.mul(0.25)), p.y.add(p.x.mul(0.15)).mul(2.6))).a.toVar() : float(0.5);

    If(is(K.body), () => {
      const c = cover(p, inf, g, g2), top = c.top.toVar(), bot = c.bottom.toVar();
      const ax = abs(p.x).toVar(), fr = step(p.z, 0).toVar(), torso = float(1).sub(c.onArm).toVar();
      If(top.greaterThan(0), () => {
        const cc = mix(shirtC, accC, max(dFront, dBack).mul(torso)).toVar();
        const frontT = fr.mul(torso);
        If(st(STYLE.stripes), () => { cc.assign(mix(shirtC, accC, step(0.55, fract(p.y.mul(20))))); })
          .ElseIf(st(STYLE.plaid), () => {
            const a = step(0.6, fract(p.x.add(p.z).mul(12))), b = step(0.6, fract(p.y.mul(12)));
            cc.assign(mix(shirtC.mul(float(1).sub(a.add(b).mul(0.28))), vec3(0.75), band(fract(p.y.mul(6)), 0.1, 0.13).mul(0.3)));
          })
          .ElseIf(st(STYLE.raglan), () => { cc.assign(mix(shirtC, accC, step(0.4, inf.y))); })
          .ElseIf(st(STYLE.jacket), () => {
            const trim = max(band(inf.x, 0.87, 0.9).add(band(inf.x, 0.925, 0.95)).mul(c.onArm), band(p.y.sub(hemY), 0.012, 0.026).mul(torso));
            const gap = float(0.022).add(max(p.y.sub(1.3), 0).mul(0.25));
            cc.assign(mix(shirtC, accC, max(max(trim, dLogo), step(ax, gap).mul(frontT))));
            cc.mulAssign(float(1).sub(step(gap, ax).mul(step(ax, gap.add(0.008))).mul(frontT).mul(0.45)));
          })
          .ElseIf(st(STYLE.hoodie), () => {
            const pocket = band(p.y, hemY + 0.05, hemY + 0.19).mul(step(ax, float(0.12).sub(p.y.sub(hemY + 0.05).mul(0.3)))).mul(frontT);
            cc.assign(mix(cc.mul(float(1).sub(pocket.mul(0.14))), vec3(0.8), band(ax, 0.024, 0.031).mul(band(p.y, 1.34, 1.46)).mul(frontT)));
          })
          .ElseIf(st(STYLE.button).or(st(STYLE.polo)), () => {
            const pl = step(ax, 0.013).mul(frontT).mul(step(select(st(STYLE.polo), float(1.34), float(0)), p.y));
            const btn = step(length(vec2(p.x, fract(p.y.mul(12)).sub(0.5).div(12))), 0.005).mul(pl);
            cc.assign(mix(shirtC.mul(float(1).sub(pl.mul(0.12))), vec3(0.85), btn));
            If(st(STYLE.polo), () => { cc.assign(mix(cc, accC, dLogo)); });
          })
          .ElseIf(st(STYLE.police), () => {
            const pk = band(ax, 0.05, 0.13).mul(band(p.y, 1.19, 1.27)).mul(frontT);
            cc.assign(shirtC.mul(float(1).sub(pk.mul(0.25))));
            cc.assign(mix(cc, accC, max(dBack.mul(torso), band(inf.x, 0.12, 0.2).mul(c.onArm).mul(step(0.75, bn.x.mul(T.sign(p.x)))))));
            cc.assign(mix(cc, accC, step(length(vec2(p.x.add(0.09), p.y.sub(1.31))), 0.022).mul(frontT)));
          })
          .ElseIf(st(STYLE.jersey), () => { cc.assign(mix(cc, accC, max(step(top, 0.016), step(0.14, ax).mul(torso).mul(step(p.y, 1.22))))); })
          .ElseIf(st(STYLE.vest), () => {
            const refl = max(max(band(p.y, 1.02, 1.06), band(p.y, 1.12, 1.16)), band(ax, 0.08, 0.11).mul(step(1.16, p.y)));
            cc.assign(mix(shirtC, mix(accC, vec3(0.7), refl), torso.mul(step(p.y, 1.44)).mul(max(step(0.012, ax), float(1).sub(fr)))));
          });
        const packed = T.mod(floor(g2.y.div(bit('backpack')).add(0.001)), 2);
        const sx = float(0.1).add(max(float(1.3).sub(p.y), 0).mul(0.35)), low = mix(1.3, 1.13, fr);
        const strap = packed.mul(band(ax.sub(sx), -0.022, 0.022)).mul(step(low, p.y)).mul(step(inf.y, 0.6));
        const edge = smoothstep(0.0, 0.006, top), seam = step(top, 0.02);
        const slack = max(smoothstep(hemY + 0.3, hemY + 0.02, p.y).mul(torso), c.onArm.mul(smoothstep(0.25, 0.02, abs(inf.x.sub(0.52))).add(0.35))).clamp(0, 1);
        const fold = drape.sub(0.5).mul(mix(0.35, 1, slack));
        bump.assign(edge.mul(0.0012).sub(band(top, 0.018, 0.02).mul(0.0006)).add(fold.mul(0.011)).add(strap.mul(0.003)));
        cc.assign(mix(cc.mul(mix(1, 0.86, seam.mul(0.8))).mul(mix(0.72, 1, edge)), packC.mul(0.6), strap));
        color.assign(cloth(cc).mul(inf.z).mul(fold.mul(0.5).add(1))); rough.assign(0.92); surf(0, 0, 0.7, inf.z);
      }).ElseIf(bot.greaterThan(0), () => {
        const cc = vec3(pantsC).toVar();
        If(c8.w.greaterThan(1.5), () => { cc.assign(mix(cc, accC, max(step(bot, 0.02), band(p.z.sub(legZ), -0.012, 0.012).mul(step(legX + 0.03, ax)).mul(step(0.1, c.legT))))); })
          .ElseIf(c8.w.greaterThan(0.5), () => {
            const fade = smoothstep(0.4, 0.95, bn.z.negate()).mul(smoothstep(0.02, 0.2, c.legT)).mul(smoothstep(0.75, 0.5, c.legT));
            cc.assign(mix(cc, cc.mul(1.6).add(0.025), fade.mul(det.r).mul(0.8)));
          });
        if (o.detail) {
          const outer = step(legX + 0.02, ax).mul(step(abs(p.z.sub(legZ)), 0.003)).mul(step(0.08, c.legT));
          const above = float(hemY).sub(p.y), fly = step(g.z, -0.02).mul(fr);
          const pocket = step(abs(length(vec2(ax.sub(0.165), above.add(0.03))).sub(0.085)), 0.0025).mul(fly).mul(step(ax, 0.165));
          const zip = step(abs(p.x.sub(0.018)), 0.002).mul(band(above, 0.03, 0.14)).mul(fly);
          cc.mulAssign(float(1).sub(max(outer, max(pocket, zip)).mul(0.3)));
        }
        const under = mix(0.6, 1, smoothstep(0, 0.05, float(hemY).sub(g.z).sub(p.y)).max(step(g.z, -0.01)));
        const bunch = max(smoothstep(0.7, 0.95, c.legT), smoothstep(0.16, 0, abs(c.legT.sub(0.5))).mul(0.8)).max(smoothstep(0.25, 0.1, c.legT).mul(0.5));
        const fold = drape.sub(0.5).mul(mix(0.25, 1, bunch));
        bump.assign(smoothstep(0, 0.005, bot).mul(0.001).add(fold.mul(0.012)));
        cc.assign(mix(cc, vec3(0.04, 0.03, 0.025), step(g.z, -0.01).mul(step(float(hemY).sub(g.z).sub(p.y), 0.035))));
        color.assign(cloth(cc.mul(mix(0.82, 1, step(0.014, bot)))).mul(inf.z).mul(under).mul(fold.mul(0.6).add(1))); rough.assign(0.92); surf(0, 0, 0.6, inf.z);
      }).Else(() => {
        const cc = skinC.mul(mix(0.94, 1.05, det.r)).toVar();
        cc.mulAssign(mix(0.62, 1, smoothstep(0, 0.035, max(top, bot).negate())));
        cc.assign(mix(cc, cc.mul(vec3(1.06, 0.8, 0.76)), face.b.mul(0.7)));
        cc.assign(mix(cc, mix(cc.mul(vec3(0.82, 0.52, 0.52)), vec3(0.3, 0.09, 0.085), 0.4), face.g.mul(c5.w)));
        cc.mulAssign(mix(vec3(1), vec3(0.24, 0.15, 0.13), face.a));
        if (o.detail) cc.mulAssign(mix(0.97, 1.03, fine.g));
        const rel = p.y.sub(eyeY).toVar(), dz = p.z.sub(eyeZ).toVar();
        const cheek = float(mouthY - eyeY + 0.004).add(smoothstep(0.005, 0.075, dz).mul(0.065));
        const jaw = smoothstep(cheek.add(0.008), cheek.sub(0.01), rel).mul(smoothstep(0.09, 0.075, dz)).mul(smoothstep(-0.16, -0.13, rel));
        const stache = smoothstep(0.03, 0.022, ax).mul(band(p.y, mouthY, mouthY + 0.017)).mul(step(dz, 0));
        const bm = max(jaw, stache).mul(float(1).sub(face.g)).mul(c6.w).mul(step(neckY, p.y));
        cc.assign(mix(cc, mix(hairC, cc.mul(vec3(0.6, 0.58, 0.6)), 0.3), clamp(bm.mul(mix(0.6, 1.2, fine.g)), 0, 0.85)));
        cc.assign(mix(cc, hairC.mul(0.8), face.r.mul(mix(1.1, 0.8, step(0.6, c5.w))).clamp(0, 0.92)));
        const hz = p.z.sub(eyeZ + 0.085), el = T.atan(rel.sub(0.005), length(vec2(p.x, hz))), az = abs(T.atan(p.x, hz.negate()));
        const hl = mix(mix(0.58, 0.15, smoothstep(0.6, 1.3, az)), -0.62, smoothstep(1.8, 2.5, az));
        cc.assign(mix(cc, hairC.mul(0.8), smoothstep(hl.sub(0.08), hl.add(0.03), el).mul(step(0.5, T.mod(g2.z, 16))).mul(step(eyeY - 0.1, p.y)).mul(0.9)));
        if (!o.detail) {
          const e = length(vec2(ax.sub(eyeX).div(0.013), rel.div(0.006)));
          cc.assign(mix(cc, vec3(0.06, 0.04, 0.03), step(e, 1).mul(step(dz, 0.01)).mul(0.8)));
        }
        cc.assign(mix(cc, vec3(0.8), step(0.9, c.legT).mul(torso)));
        color.assign(cc.mul(mix(vec3(0.5, 0.36, 0.32), vec3(1), inf.z))); rough.assign(mix(0.5, 0.36, face.g)); surf(1, 0, 0, inf.z);
      });
    }).ElseIf(is(K.eye), () => {
      const r = length(vec2(abs(p.x).sub(eyeX), p.y.sub(eyeY))).div(eyeR).toVar(), ang = T.atan(p.y.sub(eyeY), abs(p.x).sub(eyeX));
      const iris = mix(mix(vec3(0.09, 0.04, 0.016), vec3(0.15, 0.09, 0.03), step(0.5, c11.w)), mix(vec3(0.08, 0.15, 0.22), vec3(0.1, 0.13, 0.07), step(2.5, c11.w)), step(1.5, c11.w));
      const ring = iris.mul(mix(1.5, 0.35, smoothstep(0.2, 0.42, r))).mul(sin(ang.mul(23)).mul(0.12).add(1));
      const white = mix(vec3(0.58, 0.54, 0.5), vec3(0.42, 0.26, 0.22), smoothstep(0.55, 0.95, r));
      const cc = mix(white, ring, smoothstep(0.45, 0.4, r));
      color.assign(mix(cc, vec3(0.008), smoothstep(0.19, 0.16, r)).mul(mix(1, 0.4, smoothstep(0.0, 0.007, p.y.sub(eyeY)))));
      rough.assign(0.08); surf(0, 1, 0);
    }).ElseIf(is(K.hair), () => {
      const hairCol = hairC.mul(inf.z).mul(mix(0.6, 1.45, strands));
      color.assign(hairCol); rough.assign(mix(0.68, 0.42, strands)); bump.assign(strands.mul(0.0012)); surf(0, 0, 0.4);
    })
      .ElseIf(is(K.shirt), () => { surf(0, 0, 0.6); color.assign(cloth(shirtC).mul(inf.z)); })
      .ElseIf(is(K.pants), () => { surf(0, 0, 0.6); color.assign(cloth(pantsC)); })
      .ElseIf(is(K.hat), () => { surf(0, 0, 0.6); color.assign(cloth(mix(packC, shirtC, g2.w)).mul(inf.z)); })
      .ElseIf(is(K.pack), () => { surf(0, 0, 0.6); color.assign(cloth(packC).mul(inf.z).mul(mix(0.6, 1, step(0.015, abs(inf.y.sub(0.62)))))); rough.assign(0.7); })
      .ElseIf(is(K.shoe), () => {
        const lace = step(abs(inf.x.sub(0.5)), 0.08).mul(band(inf.y, 0.45, 0.72)).mul(step(0.4, fract(inf.y.mul(18))));
        color.assign(mix(shoeC, vec3(0.8), lace.mul(0.7))); rough.assign(0.6);
      })
      .ElseIf(is(K.sole), () => { color.assign(mix(vec3(0.78, 0.77, 0.74), vec3(0.03), step(dot(shoeC, vec3(0.33)), 0.06))); rough.assign(0.7); })
      .ElseIf(is(K.dark), () => { color.assign(vec3(0.02)); rough.assign(0.45); })
      .ElseIf(is(K.metal), () => { color.assign(vec3(0.8, 0.6, 0.22)); rough.assign(0.3); })
      .ElseIf(is(K.teeth), () => { color.assign(vec3(0.2, 0.16, 0.14)); });
    return color;
  })();
  mat.colorNode = out;
  mat.roughnessNode = rough;
  if (o.detail) mat.normalNode = bumped(bump);
  mat.userData.weather = 'moving';
  return mat;
}

function bumped(h: N, strength = 1) {
  const P = T.positionView, N0 = T.normalView, dx = P.dFdx(), dy = P.dFdy(), r1 = cross(dy, N0), r2 = cross(N0, dx), det = dot(dx, r1), side = T.sign(det);
  const g = r1.mul(h.dFdx()).add(r2.mul(h.dFdy())).mul(side).mul(strength);
  return normalize(abs(det).mul(N0).sub(g).add(N0.mul(1e-12)));
}
