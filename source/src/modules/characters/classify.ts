import * as THREE from 'three/webgpu';
import { CHEST, HEAD, JAW, NECK, SPINE, fing, foot, hand, toe, type Rig } from './rig.ts';
import { SURF, type Role } from './roles.ts';
import { at, flat, islands, pixels, type Attr } from './surface-read.ts';

interface Isle { k: number; r: number; g: number; b: number; rough: number; metal: number; warm: number; bare: number; foot: number; tris: number[]; box: THREE.Box3 }

const isHand = (b: number) => b === hand(0) || b === hand(1) || b === fing(0) || b === fing(1);
const isFoot = (b: number) => b === foot(0) || b === foot(1) || b === toe(0) || b === toe(1);
const isHead = (b: number) => b === HEAD || b === JAW || b === NECK;
const warm = (r: number, g: number, b: number) => r > g * 1.05 && r < g * 2 && g > b * 0.97 && r > b * 1.12;

function worn(rough: number, metal: number, r: number, b: number, onFoot: boolean, low: boolean, mapped: boolean) {
  if (metal > 0.5 || rough < 0.4) return SURF.hard;
  if (onFoot) return rough > 0.82 ? SURF.cloth : SURF.leather;
  if (mapped && rough < 0.72) return SURF.nylon;
  if (b > r * 1.15 && low) return SURF.denim;
  return SURF.cloth;
}

export function classify(geo: THREE.BufferGeometry, idx: ArrayLike<number>, mat: THREE.MeshStandardMaterial, rig: Rig, role: Role, stated: boolean, out: Float32Array, outfit = false) {
  const P = flat(geo.attributes.position as Attr, 3), U = geo.attributes.uv ? flat(geo.attributes.uv as Attr, 2) : null, B = flat(geo.attributes.aBones as Attr, 4);
  const n = P.length / 3, head = rig.rest[HEAD], hipY = rig.rest[0].y, v = new THREE.Vector3(), size = new THREE.Vector3();
  const one = role === 'iris' ? SURF.eye : role in SURF ? SURF[role as keyof typeof SURF] : -1;
  for (let i = 0; i < n; i++) { out[i * 4] = Math.max(one, 0); out[i * 4 + 2] = 1; }
  const skinMesh = one === SURF.skin && !stated;
  const col = U && (one < 0 || skinMesh) ? pixels(mat.map) : null;
  if (!col || !U) return;
  const orm = pixels(mat.roughnessMap);
  const C = mat.vertexColors && geo.attributes.color ? flat(geo.attributes.color as Attr, 3) : null;
  const tint = new THREE.Color().copy(mat.color ?? new THREE.Color(1, 1, 1)).convertLinearToSRGB();
    const tc = [tint.r, tint.g, tint.b];
  const ch = C ? (i: number, o: number, c: number) => col[o + c] * tc[c] * Math.sqrt(C[i * 3 + c]) + 4 : (_i: number, o: number, c: number) => col[o + c] * tc[c] + 4;
  const onFace = (i: number) => isHead(B[i * 4]) && P[i * 3 + 2] < head.z - 0.05 && P[i * 3 + 1] < head.y + 0.1;
  const texel = (t: number) => at((U[idx[t] * 2] + U[idx[t + 1] * 2] + U[idx[t + 2] * 2]) / 3, (U[idx[t] * 2 + 1] + U[idx[t + 1] * 2 + 1] + U[idx[t + 2] * 2 + 1]) / 3);
  const roughAt = (o: number) => (orm ? orm[o + 1] / 255 : 1) * mat.roughness, metalAt = (o: number) => (orm ? orm[o + 2] / 255 : 1) * mat.metalness;

  const of = islands(idx, n), isles = new Map<number, Isle>();
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const i = idx[t], j = idx[t + 1], k = idx[t + 2];
    let s = isles.get(of[i]);
    if (!s) isles.set(of[i], (s = { k: 0, r: 0, g: 0, b: 0, rough: 0, metal: 0, warm: 0, bare: 0, foot: 0, tris: [], box: new THREE.Box3() }));
    const o = texel(t), r = ch(i, o, 0), g = ch(i, o, 1), b = ch(i, o, 2);
    s.k++; s.tris.push(t); s.r += r; s.g += g; s.b += b; s.rough += roughAt(o); s.metal += metalAt(o);
    for (const q of [i, j, k]) s.box.expandByPoint(v.fromArray(P, q * 3));
    const bone = B[i * 4];
    if (warm(r, g, b)) s.warm++;
    if (isHand(bone) || onFace(i)) s.bare++;
    else if (isFoot(bone)) s.foot++;
  }
  const ref = [0, 0, 0];
  let refRough = 0, refs = 0;
  for (const s of isles.values()) if (s.bare > s.k * 0.4 && s.warm > s.k * 0.6 && (!skinMesh || s.k > 100)) {
    const w = skinMesh ? s.k : 1;
    ref[0] += (s.r / s.k) * w; ref[1] += (s.g / s.k) * w; ref[2] += (s.b / s.k) * w; refRough += (s.rough / s.k) * w; refs += w;
  }
  if (skinMesh && !refs) {
    let big: Isle | null = null; for (const s of isles.values()) if (!big || s.k > big.k) big = s;
    if (big) { ref[0] = big.r / big.k; ref[1] = big.g / big.k; ref[2] = big.b / big.k; refRough = big.rough / big.k; refs = 1; }
  }
  const rs = ref[0] + ref[1] + ref[2], kind = new Map<number, number>(), fused: number[] = [];
  refRough /= refs || 1;

  const classic = /^body$/i.test(mat.name) && !!orm;
  const kit = outfit || (role === 'mixed' && /(^|[^a-z])(gear|kit|accessor\w*|equip\w*|props?)([^a-z]|$)/i.test(mat.name));
  const whole = role === 'scan' || (!classic && !kit && !stated && !skinMesh && onePiece(idx, P, head, hipY));
  for (const [id, s] of isles) {
    const rough = s.rough / s.k, metal = s.metal / s.k, sum = s.r + s.g + s.b;
    s.box.getSize(size); s.box.getCenter(v);
    const wide = Math.max(size.x, size.y, size.z), round = Math.max(size.x, size.y) / Math.max(Math.min(size.x, size.y), 1e-4) < 1.4 && Math.min(size.x, size.y) > 0.018 && size.z > 0.01;
    if (!kit && Math.abs(v.x) < 0.075 && v.y > head.y - 0.06 && v.y < head.y + 0.14 && v.z < head.z - 0.03 && wide < 0.05
      && (orm ? rough < 0.35 || (!classic && rough < 0.45 && round && metal < 0.3) : round && Math.abs(v.x) > 0.018 && wide < 0.042 && s.k > 20 && s.warm < s.k * 0.7)) { kind.set(id, SURF.eye); continue; }
    if (whole) { for (const t of s.tris) fused.push(t); continue; }
    const near = rs > 0 ? Math.hypot(s.r / sum - ref[0] / rs, s.g / sum - ref[1] / rs) : 1, dim = rs > 0 ? sum / s.k / (rs / refs) : 1;
    if (skinMesh) {
      const sameFinish = !!orm && Math.abs(rough - refRough) < 0.05;
      const inside = v.z < head.z + 0.03 && v.y > head.y - 0.12 && v.y < head.y + 0.12 && wide < 0.13 && Math.abs(v.x) < 0.07 && s.r > s.g * 1.15;
      const like = inside || ((warm(s.r / s.k, s.g / s.k, s.b / s.k) || near < 0.025) && near < 0.07 && dim > (sameFinish ? 0.3 : 0.45) && dim < 1.8);
      const matte = !!orm && rough > Math.max(0.78, refRough + 0.15), glossy = !!orm && (rough < Math.min(0.36, refRough - 0.1) || metal > 0.4);
      const shoe = s.foot > s.k * 0.6 && (near > 0.04 || dim < (sameFinish ? 0.45 : 0.65));
      if (like && !matte && !glossy && !shoe) kind.set(id, SURF.skin);
      else kind.set(id, glossy ? SURF.hard : matte && isHead(B[idx[s.tris[0]] * 4]) ? SURF.knit : worn(rough, metal, s.r, s.b, s.foot > s.k * 0.5, v.y < hipY, false));
      continue;
    }
    const skin = !kit && s.warm > s.k * 0.5 && (near < 0.04 || (s.bare > s.k * 0.3 && near < 0.07));
    const skinRough = classic ? rough > 0.44 && rough < 0.7 : rough > 0.36 && rough < 0.8 && Math.abs(rough - refRough) < 0.15 && dim > 0.5 && dim < 1.7;
    if (orm ? skin && skinRough && metal < 0.3 : skin && s.bare > s.k * 0.2) kind.set(id, SURF.skin);
    else if (s.foot > s.k * 0.6) kind.set(id, SURF.leather);
    else if (rough < 0.4) kind.set(id, SURF.hard);
    else kind.set(id, worn(rough, classic ? 0 : metal, s.r, s.b, false, v.y < hipY, true));
  }
  for (let i = 0; i < n; i++) out[i * 4] = kind.get(of[i]) ?? (skinMesh ? SURF.skin : SURF.cloth);
  if (!fused.length) return;

  const sum = new Float32Array(n * 5);
  for (const t of fused) {
    const o = texel(t), r = ch(idx[t], o, 0), g = ch(idx[t], o, 1), b = ch(idx[t], o, 2), ro = roughAt(o);
    for (let q = 0; q < 3; q++) { const i = idx[t + q] * 5; sum[i] += r; sum[i + 1] += g; sum[i + 2] += b; sum[i + 3] += ro; sum[i + 4]++; }
  }
  const used: number[] = [];
  for (let i = 0; i < n; i++) if (sum[i * 5 + 4]) { used.push(i); for (let c = 0; c < 4; c++) sum[i * 5 + c] /= sum[i * 5 + 4]; }
  let tone: number[] | null = null;
  for (const pick of [(i: number) => isHead(B[i * 4]) && Math.abs(P[i * 3]) > 0.015 && Math.abs(P[i * 3]) < 0.05 && P[i * 3 + 2] < head.z - 0.06 && P[i * 3 + 1] > head.y - 0.04 && P[i * 3 + 1] < head.y + 0.03, (i: number) => isHand(B[i * 4])]) {
    const l = used.filter((i) => pick(i) && warm(sum[i * 5], sum[i * 5 + 1], sum[i * 5 + 2])).sort((a, b) => sum[a * 5] - sum[b * 5]);
    if (l.length < 8) continue;
    const mid = l.slice(Math.floor(l.length * 0.3), Math.ceil(l.length * 0.8)); tone = [0, 1, 2, 3].map((c) => mid.reduce((a, i) => a + sum[i * 5 + c], 0) / mid.length); break;
  }
  let like = new Float32Array(n);
  if (tone) {
    const ts = tone[0] + tone[1] + tone[2];
    for (const i of used) {
      const r = sum[i * 5], g = sum[i * 5 + 1], b = sum[i * 5 + 2], s = r + g + b, bone = B[i * 4];
      if (bone === 0 || bone === SPINE || isFoot(bone)) continue;
      const near = Math.hypot(r / s - tone[0] / ts, g / s - tone[1] / ts), dim = s / ts, open = isHand(bone) || isHead(bone);
      const reach = open ? 0.04 : bone === CHEST ? 0.018 : 0.024;
      like[i] = warm(r, g, b) && near < reach && dim > (open ? 0.45 : 0.6) && dim < 1.6 && (!orm || Math.abs(sum[i * 5 + 3] - tone[3]) < 0.2) ? 1 : 0;
    }
    const edges: number[] = []; for (const t of fused) edges.push(idx[t], idx[t + 1], idx[t + 1], idx[t + 2], idx[t + 2], idx[t]);
    for (let it = 0; it < 4; it++) {
      const acc = Float32Array.from(like), cnt = new Float32Array(n).fill(1);
      for (let e = 0; e < edges.length; e += 2) { const a = edges[e], b = edges[e + 1]; acc[a] += like[b]; cnt[a]++; acc[b] += like[a]; cnt[b]++; }
      like = acc.map((x, i) => x / cnt[i]);
    }
  }
  for (const i of used) {
    const bone = B[i * 4], r = sum[i * 5], b = sum[i * 5 + 2], y = P[i * 3 + 1];
    let k: number;
    if (like[i] > 0.5) k = SURF.skin;
    else if (tone && (bone === HEAD || bone === JAW) && (y > head.y + 0.1 || (P[i * 3 + 2] > head.z - 0.01 && y > head.y - 0.02))) k = SURF.hair;
    else k = worn(sum[i * 5 + 3], 0, r, b, isFoot(bone), y < hipY, !!orm);
    out[i * 4] = k;
    if (k !== SURF.skin) out[i * 4 + 1] = 0.6;
  }
}

function onePiece(idx: ArrayLike<number>, P: Float32Array, head: THREE.Vector3, hipY: number) {
  const of = islands(idx, P.length / 3, P), span = new Map<number, [number, number]>();
  for (let t = 0; t < idx.length; t += 3) {
    const i = idx[t], y = P[i * 3 + 1], s = span.get(of[i]);
    if (s) { if (y < s[0]) s[0] = y; if (y > s[1]) s[1] = y; } else span.set(of[i], [y, y]);
  }
  for (const [lo, hi] of span.values()) if (hi > head.y + 0.05 && lo < hipY) return true;
  return false;
}
