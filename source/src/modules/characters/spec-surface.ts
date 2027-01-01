import * as THREE from 'three/webgpu';
import { layHair } from './cards.ts';
import { dressFaces, dressHair } from './climb/shade/dress.ts';
import { shareStrands } from './climb/shade/hair-strands.ts';
import { dressHair as dressPlayerHair, shareLife } from './climb/playershade/dress.ts';
import { classify } from './classify.ts';
import { eyePoints, fitEyes, layOutEyes, lidShade, placeEyes, type EyeFrame } from './eyes.ts';
import { crowded, inDefault, partsIn, slice } from './kit/apart.ts';
import { HEAD, JAW, fing, type Rig } from './rig.ts';
import { SURF, roleOf, type Role } from './roles.ts';
import { HAIR_NAME, control } from './spec.ts';
import { at, flat, pixels, triangles, type Attr } from './surface-read.ts';

export { SURF };
export const FIBRES = [0.8, 0.55, 1, 0.05, 0.15, 0, 0.5, 0, 0, 0.15];
const clamp = THREE.MathUtils.clamp;

export interface Dressing { geo: THREE.BufferGeometry; src: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial }
export const LAYERS = { cornea: 1, wet: 2, shade: 3 } as const;
type Layer = keyof typeof LAYERS;
const isLayer = (r: Role): r is Layer => r in LAYERS;
function beside(m: THREE.MeshStandardMaterial, hint: unknown): { role: Role; stated: boolean; kit?: boolean } {
  const cut = m.alphaTest > 0 || m.transparent, { role, stated } = roleOf(m, hint);
  if (isLayer(role) && stated && m.transparent) return { role, stated };
  if (cut && (role === 'fringe' || ((stated || hint !== undefined || m.userData?.role !== undefined) && (role === 'cards' || role === 'lashes')))) return { role, stated };
  if (role === 'iris' && stated) return { role, stated: false };
  return { role: cut && HAIR_NAME.test(m.name) ? 'cards' : 'mixed', stated: false };
}
const given = (d: Dressing) => (d.src.attributes._surf?.itemSize === 4 ? d.src.attributes._surf as Attr : undefined);

export function dressBody(list: Dressing[], rig: Rig, hints?: unknown, player = false) {
  const hint = (m: THREE.Material) => (hints && typeof hints === 'object' ? Object.hasOwn(hints, m.name) ? (hints as Record<string, unknown>)[m.name] : undefined : undefined);
  const roles = list.map((d) => (given(d) ? beside(d.mat, hint(d.mat)) : roleOf(d.mat, hint(d.mat))));
  const balls: number[] = [], irises: number[] = [], bodies: number[] = [], layers: number[] = [], hair: number[] = [];
  const behind = roles.some((r) => r.role === 'eye' || r.role === 'iris');
  list.forEach(({ geo, src, mat }, i) => {
    const { role, stated, kit } = roles[i], n = geo.attributes.position.count, out = new Float32Array(n * 4), idx = triangles(geo), g = given(list[i]);
    geo.setAttribute('aSurf', new THREE.BufferAttribute(out, 4));
    if (player) geo.userData.player = true;
    geo.userData.spec = true; geo.userData.surfAuthored = !!g; geo.userData.surfStated = stated; geo.userData.surfKnown = !!g || !!kit || role !== 'mixed';
    geo.userData.flipNormal = !!src.attributes.tangent;
    if (geo.attributes.uv) geo.userData.metresPerUv = metresPerUv(geo.attributes.position as Attr, geo.attributes.uv as Attr, idx);
    if (role === 'cards' || role === 'fringe' || role === 'lashes') { geo.userData.surf = 'hair'; hair.push(i); return; }
    const solidCornea = role === 'cornea' && !behind && !mat.transparent && !stated;
    if (isLayer(role) && !solidCornea) { geo.userData.surf = 'layer'; layers.push(i); return; }
    geo.userData.surf = 'body'; bodies.push(i);
    if ((g ? roleOf(mat, hint(mat)).role : role) === 'scan') geo.userData.scan = true;
    if (g) for (let v = 0; v < n; v++) { out[v * 4] = Math.min(Math.round((g.getX(v) * 255) / 16), SURF.hair); out[v * 4 + 1] = g.getY(v); out[v * 4 + 2] = g.getZ(v); out[v * 4 + 3] = g.getW(v); }
    else classify(geo, idx, mat, rig, solidCornea ? 'eye' : role, stated, out, kit);
    if (crowded(geo)) {
      const on = inDefault(geo), P = geo.attributes.position, into = role === 'iris' ? irises : balls;
      for (let v = 0; v < n; v++) if (out[v * 4] === SURF.eye && on(v)) into.push(P.getX(v), P.getY(v), P.getZ(v));
    } else eyePoints(geo, role === 'iris' ? irises : balls);
  });
  const eyes = fitEyes(balls, irises), shell = layers.some((i) => roles[i].role === 'cornea');
  for (const i of bodies) {
    const { geo } = list[i];
    const iris = control(list[i].mat.userData, 'iris_ratio');
    geo.userData.eyeShell = placeEyes(geo, eyes, iris) && shell;
    const kit = crowded(geo);
    if (kit) for (const which of partsIn(kit)) {
      if (kit.layers[0].includes(which[0])) continue;
      const S = geo.attributes.aSurf.array as Float32Array;
      if (!which.some((r) => { const { v, vn } = kit.ranges[r]; for (let q = v; q < v + vn; q++) if (S[q * 4] === SURF.eye) return true; return false; })) continue;
      const { sub, back } = slice(geo, kit, which);
      placeEyes(sub, fitEyes(eyePoints(sub, [])), iris);
      back('aSurf');
    }
    if (!given(list[i])) finishBody(geo, rig, list[i].mat.name);
  }
  dressFaces(bodies.map((i) => list[i]), eyes, rig);
  if (player) shareLife(list);
  for (const i of layers) layer(list[i].geo, LAYERS[roles[i].role as Layer], eyes);
  for (const i of hair) {
    const { geo, mat } = list[i];
    geo.userData.fringe = roles[i].role === 'fringe' && mat.transparent && (roles[i].stated || hair.some((j) => roles[j].role === 'cards' && !list[j].mat.transparent));
    const kit = crowded(geo);
    if (kit) {
      for (const which of partsIn(kit)) {
        const { sub, extra, back } = slice(geo, kit, which, given(list[i]));
        delete sub.userData.hairLook;
        layHair(sub, mat, rig, sub.attributes.aSurf.array as Float32Array, { given: extra, lashes: roles[i].role === 'lashes', eyes });
        dressHair(sub, mat, rig, extra, eyes);
        back('aSurf'); back('normal');
        if (sub.userData.hairLook && (!geo.userData.hairLook || kit.layers[0].includes(which[0]))) geo.userData.hairLook = sub.userData.hairLook;
        shareStrands(sub, geo);
      }
      continue;
    }
    layHair(geo, mat, rig, geo.attributes.aSurf.array as Float32Array, { given: given(list[i]), lashes: roles[i].role === 'lashes', eyes });
    (player ? dressPlayerHair : dressHair)(geo, mat, rig, given(list[i]), eyes);
  }
  for (const { geo, mat } of list) {
    const n = geo.attributes.aSurf.count, d = geo.userData;
    if (d.eyes && !mat.map) layOutEyes(geo);
    else if (!geo.attributes.uv) {
      const P = flat(geo.attributes.position as Attr, 3);
      geo.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from({ length: n * 2 }, (_, i) => P[(i >> 1) * 3 + ((i & 1) ? 1 : 0)] + P[(i >> 1) * 3 + 2] * 0.5), 2));
      d.noMaps = true;
      continue;
    }
    const packed = packedMap(mat);
    if (mat.aoMap && mat.aoMap.source !== packed?.source && d.surf !== 'layer') {
      const px = pixels(mat.aoMap), U = flat(geo.attributes.uv as Attr, 2), S = geo.attributes.aSurf.array as Float32Array, o = d.surf === 'hair' ? 3 : 2, k = mat.aoMapIntensity ?? 1;
      if (px) for (let i = 0; i < n; i++) S[i * 4 + o] *= 1 + (px[at(U[i * 2], U[i * 2 + 1])] / 255 - 1) * k;
    }
  }
}

export const packedMap = (m: THREE.MeshStandardMaterial): THREE.Texture | null => m.roughnessMap ?? m.metalnessMap ?? m.aoMap ?? null;
export const addSurface = (geo: THREE.BufferGeometry, src: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial, rig: Rig) => dressBody([{ geo, src, mat }], rig);

function layer(geo: THREE.BufferGeometry, kind: number, eyes: (EyeFrame | null)[]) {
  const P = flat(geo.attributes.position as Attr, 3), a = geo.attributes.aSurf.array as Float32Array;
  for (let i = 0; i < P.length / 3; i++) {
    const e = eyes[P[i * 3] > 0 ? 1 : 0];
    a[i * 4] = e ? (P[i * 3] - e.c.x) / e.r : 0; a[i * 4 + 1] = e ? (P[i * 3 + 1] - e.c.y) / e.r : 0;
    a[i * 4 + 2] = kind; a[i * 4 + 3] = e ? lidShade(a[i * 4], a[i * 4 + 1]) : 1;
  }
}

function finishBody(geo: THREE.BufferGeometry, rig: Rig, name: string) {
  const out = geo.attributes.aSurf.array as Float32Array, P = flat(geo.attributes.position as Attr, 3), B = flat(geo.attributes.aBones as Attr, 4), head = rig.rest[HEAD];
  const wet = /caruncle|lacrimal|tongue|(^|[^a-z])gums?|mouth/i.test(name), hollow = /eye.?back/i.test(name);
  for (let i = 0; i < P.length / 3; i++) {
    const k = out[i * 4], x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    if (k === SURF.eye) out[i * 4 + 2] = hollow ? 0.1 : lidShade(out[i * 4 + 1], out[i * 4 + 3]);
    else if (k === SURF.skin) {
      if (wet) { out[i * 4 + 1] = 0.2; out[i * 4 + 3] = 0.3; continue; }
      const b = B[i * 4], ax = Math.abs(x), dz = z - head.z, dy = y - head.y;
      out[i * 4 + 1] = b === fing(0) || b === fing(1) ? 0.5 : (b === HEAD || b === JAW) && ax > 0.064 && dz > -0.06 && dz < 0.01 && dy > -0.035 && dy < 0.07 ? 1
        : (b === HEAD || b === JAW) && ax < 0.025 && dz < -0.118 && dy > -0.02 ? 0.5 : 0.1;
    }
  }
}

function metresPerUv(P: Attr, U: Attr, idx: ArrayLike<number>) {
  let a3 = 0, a2 = 0;
  for (let t = 0; t + 2 < idx.length; t += 3 * Math.max(1, Math.floor(idx.length / 3000))) {
    const i = idx[t], j = idx[t + 1], k = idx[t + 2];
    const ax = P.getX(j) - P.getX(i), ay = P.getY(j) - P.getY(i), az = P.getZ(j) - P.getZ(i), bx = P.getX(k) - P.getX(i), by = P.getY(k) - P.getY(i), bz = P.getZ(k) - P.getZ(i);
    a3 += Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
    a2 += Math.abs((U.getX(j) - U.getX(i)) * (U.getY(k) - U.getY(i)) - (U.getX(k) - U.getX(i)) * (U.getY(j) - U.getY(i)));
  }
  return a2 > 1e-9 ? clamp(Math.sqrt(a3 / a2), 0.1, 8) : 1;
}
