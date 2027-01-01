import * as THREE from 'three/webgpu';
import type { Model, Piece } from '../../authored.ts';
import { STYLE, type Look } from '../../looks.ts';
import { CHEST, HEAD, JAW, NECK, fing, fore, hand, upper } from '../../rig.ts';
import { SURF, roleOf } from '../../roles.ts';
import { control } from '../../spec.ts';
import { TINT_ROW, type Channel } from '../../tint.ts';
import { BANDS, CUFF, FABRIC, PATTERN, cutOf, fillBands, type Dress } from './dress.ts';
import { LIN, flat, pixelsOf, readable, texel, type Pixels } from './read.ts';

interface Swatch { c: [number, number, number]; m: [number, number, number] }

export interface Survey {
  skin: [number, number, number] | null;
  sleeve: number;
  cloth: Swatch | null;
  bands: Swatch[];
  fabric: number; cuff: number; loose: number; rough: number;
  busy: number;
  tris: number;
  cuffR: number;
  typed: boolean;
  tailored: boolean;
  answer?: [number, number, number];
  fronts?: Map<THREE.BufferGeometry, Uint8Array>;
}

const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const ARM = new Int8Array(256).fill(-1), PART = new Uint8Array(256);
for (const s of [0, 1]) [upper(s), fore(s), hand(s), fing(s)].forEach((b, i) => { ARM[b] = s; PART[b] = i + 1; });
 
const livingOf = (m: THREE.Material | undefined | null) => { const v = m?.userData?.living_face; return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(2, v) : 0; };

export const armOf = (b: number) => ARM[b] ?? -1;
export const partOf = (b: number) => PART[b] ?? 0;

export const isHair = (g: THREE.BufferGeometry, m: THREE.Material) => g.userData.surf === 'hair' || g.userData.surf === 'layer' || !!g.userData.eyes || /hair|brow|lash|beard|eye|cornea|teeth|tongue/i.test(m.name ?? '');

export const alongArm = (J: ArrayLike<number>, y: number) => { const a = J[upper(0) * 3 + 1], b = J[hand(0) * 3 + 1]; return (a - y) / (a - b); };

interface Sample { t: number; r: number; g: number; b: number; kind: number; rough: number; m: [number, number, number]; rad: number; x: number; z: number; s: number; part: number; area: number }

function typical(l: Sample[], lo = 0.25, hi = 0.75): Swatch | null {
  if (l.length < 3) return null;
  const s = [...l].sort((p, q) => lum(p.r, p.g, p.b) - lum(q.r, q.g, q.b)), A = s.slice(Math.floor(s.length * lo), Math.max(Math.floor(s.length * lo) + 1, Math.ceil(s.length * hi)));
  const o: Swatch = { c: [0, 0, 0], m: [0, 0, 0] };
  for (const q of A) { o.c[0] += q.r; o.c[1] += q.g; o.c[2] += q.b; for (let i = 0; i < 3; i++) o.m[i] += q.m[i]; }
  for (let i = 0; i < 3; i++) { o.c[i] /= A.length; o.m[i] /= A.length; }
  return o;
}
function dominant(l: Sample[]): Swatch | null {
  if (l.length < 6) return typical(l);
  const bins = new Map<number, Sample[]>();
  let best: Sample[] = [];
  for (const q of l) {
    const k = (Math.min(5, Math.floor(Math.sqrt(q.r) * 6)) * 6 + Math.min(5, Math.floor(Math.sqrt(q.g) * 6))) * 6 + Math.min(5, Math.floor(Math.sqrt(q.b) * 6));
    let b = bins.get(k); if (!b) bins.set(k, (b = [])); b.push(q);
    if (b.length > best.length) best = b;
  }
  return typical(best, 0.1, 0.9);
}
const warm = (r: number, g: number, b: number) => r > g * 1.08 && g > b * 0.9 && r > b * 1.25 && r < g * 4;
function like(q: Sample, k: [number, number, number]) {
  const s = q.r + q.g + q.b + 1e-4, t = k[0] + k[1] + k[2] + 1e-4;
  return Math.hypot(q.r / s - k[0] / t, q.g / s - k[1] / t) < 0.06 && s / t > 0.45 && s / t < 2;
}

export interface Source { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial; color: Pixels | null; orm: Pixels | null; mask: Pixels | null }

export async function gather(pieces: Piece[]): Promise<Source[]> {
  const seen = new Map<object, Promise<Pixels | null>>();
  const get = (t: THREE.Texture | null | undefined, n: number) => {
    if (!t) return Promise.resolve(null);
    let p = seen.get(t.source);
    if (!p) seen.set(t.source, (p = pixelsOf(t, n)));
    return p;
  };
  return Promise.all(pieces.filter((p) => !isHair(p.geometry, p.material) && !p.material.transparent).map(async (p) => {
    const [color, orm, mask] = await Promise.all([get(p.material.map, 1024), get(p.material.roughnessMap, 256), get(p.mask, 256)]);
    return { geometry: p.geometry, material: p.material, color, orm, mask };
  }));
}

const BINS = 24, TOP = 1.2, NONE: [number, number, number] = [0, 0, 0];

function answerOf(list: Source[]): [number, number, number] {
  const up = list.filter((q) => q.geometry.userData.spec);
  if (!up.length) return [0, 0, 1];
  const m = (up.find((q) => /hand/i.test(q.material.name)) ?? up.find((q) => /skin/i.test(q.material.name)) ?? up[0]).material;
  return [1, Math.min(1, livingOf(m)), Math.min(1.6, control(m.userData, 'scatter'))];
}

function fronts(list: Source[], J: ArrayLike<number>) {
  const out = new Map<THREE.BufferGeometry, Uint8Array>();
  if (list.length < 2) return out;
  const lo = J[1] - 0.15, mid = J[CHEST * 3 + 2];
  for (const { geometry: g, color } of list) {
    const A = g.attributes, I = g.index;
    if (!color || !readable(A.position) || !readable(A.uv) || !readable(I)) continue;
    const P = flat(A.position, 3), U = flat(A.uv, 2), idx = I.array, nt = (idx.length / 3) | 0, col = new Uint8Array(nt * 3);
    let hits = 0;
    for (let t = 0; t < nt; t++) {
      const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
      if (P[a * 3 + 1] < lo || P[a * 3 + 2] > mid || Math.abs(P[a * 3]) > 0.2) continue;
      const o = texel(color, (U[a * 2] + U[b * 2] + U[c * 2]) / 3, (U[a * 2 + 1] + U[b * 2 + 1] + U[c * 2 + 1]) / 3);
      col[t * 3] = color.d[o]; col[t * 3 + 1] = color.d[o + 1]; col[t * 3 + 2] = color.d[o + 2]; hits++;
    }
    if (hits > 100) out.set(g, col);
  }
  return out;
}

export function survey(list: Source[], J: ArrayLike<number>, tags: readonly string[] = []): Survey {
  const arm: Sample[] = [], face: Sample[] = [], chest: Sample[] = [];
  let typed = false, tris = 0, tailored = false;
  const ax = Math.abs(J[upper(1) * 3]), az = J[upper(1) * 3 + 2], headY = J[HEAD * 3 + 1], headZ = J[HEAD * 3 + 2];
  for (const { geometry: g, material: mt, color, orm, mask } of list) {
    const A = g.attributes, I = g.index;
    if (!readable(A.position) || !readable(A.aBones) || !readable(I)) continue;
    const P = flat(A.position, 3), B = flat(A.aBones, 4), U = readable(A.uv) ? flat(A.uv, 2) : null;
    const S = readable(A.aSurf) && g.userData.surf === 'body' ? flat(A.aSurf, 4) : null;
    const C = mt.vertexColors && readable(A.color) ? flat(A.color, 3) : null;
    const known = !!S && !!(g.userData.surfAuthored || g.userData.surfKnown);
    const role = S ? null : roleOf(mt).role;
    const whole = role && role in SURF && role !== 'cloth' ? SURF[role as keyof typeof SURF] : -1;
    if (known) typed = true;
    const tint = mt.color ?? new THREE.Color(1, 1, 1), idx = I.array, before = tris;
    const step = Math.max(1, Math.floor(idx.length / 3 / 8000));
    for (let t = 0, n = 0; t + 2 < idx.length; t += 3, n++) {
      const i = idx[t], j = idx[t + 1], k = idx[t + 2], bone = B[i * 4] | 0, side = armOf(bone);
      const kind = S ? Math.round(S[i * 4]) : whole;
      if (side >= 0 && kind !== SURF.skin && partOf(bone) <= 2) tris++;
      if (side < 0 && n % (step * 4)) continue;
      if (side >= 0 && n % step) continue;
      const x = (P[i * 3] + P[j * 3] + P[k * 3]) / 3, y = (P[i * 3 + 1] + P[j * 3 + 1] + P[k * 3 + 1]) / 3, z = (P[i * 3 + 2] + P[j * 3 + 2] + P[k * 3 + 2]) / 3;
      let into: Sample[] | null = null;
      if (side >= 0) into = arm;
      else if (bone === HEAD || bone === JAW) { if (Math.abs(x) > 0.02 && Math.abs(x) < 0.05 && y > headY - 0.03 && y < headY + 0.03 && z < headZ - 0.06) into = face; }
      else if ((bone === CHEST || bone === 1) && z < 0 && y > 1.1 && y < 1.35) into = chest;
      if (!into || bone === NECK) continue;
      const u = U ? (U[i * 2] + U[j * 2] + U[k * 2]) / 3 : 0, v = U ? (U[i * 2 + 1] + U[j * 2 + 1] + U[k * 2 + 1]) / 3 : 0;
      let r = tint.r, gg = tint.g, b = tint.b;
      if (color && U) { const o = texel(color, u, v); r *= LIN[color.d[o]]; gg *= LIN[color.d[o + 1]]; b *= LIN[color.d[o + 2]]; }
      else if (mt.map) continue;
      if (C) { r *= C[i * 3]; gg *= C[i * 3 + 1]; b *= C[i * 3 + 2]; }
      let rough = mt.roughness ?? 0.8;
      if (orm && U) rough *= orm.d[texel(orm, u, v) + 1] / 255;
      if (S && g.userData.surfAuthored && S[i * 4 + 3] > 0.01 && kind !== SURF.eye) rough = S[i * 4 + 3];
      let m = NONE;
      if (mask && U) { const o = texel(mask, u, v); m = [mask.d[o] / 255, mask.d[o + 1] / 255, mask.d[o + 2] / 255]; }
      const dx = Math.abs(x) - ax, dz = z - az;
      const e1x = P[j * 3] - P[i * 3], e1y = P[j * 3 + 1] - P[i * 3 + 1], e1z = P[j * 3 + 2] - P[i * 3 + 2], e2x = P[k * 3] - P[i * 3], e2y = P[k * 3 + 1] - P[i * 3 + 1], e2z = P[k * 3 + 2] - P[i * 3 + 2];
      const area = Math.hypot(e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x);
      into.push({ t: alongArm(J, y), r, g: gg, b, kind: known || whole >= 0 ? kind : kind === SURF.skin ? -2 : kind, rough, m, rad: Math.hypot(dx, dz), x: dx, z: dz, s: side, part: partOf(bone), area });
    }
    if (tris - before > 400 && g.userData.spec && g.userData.surfAuthored && (/garment|shirt|jacket|coat|outer|top|sleeve|hoodie/i.test(mt.name) || mt.userData?.anim || mt.userData?.limb_creases)) tailored = true;
  }

  const bare = (q: Sample) => q.kind === SURF.skin || ((q.kind < 0) && warm(q.r, q.g, q.b) && q.m[0] + q.m[1] + q.m[2] < 0.3);
  const hands = arm.filter((q) => q.t > 1.04 && q.t < 1.24 && bare(q));
  const sk = typical(hands, 0.25, 0.7) ?? typical(face.filter(bare), 0.3, 0.8);
  const skin = sk ? sk.c : null;

  const cloth = (q: Sample) => {
    if (q.kind === SURF.skin || q.kind === SURF.eye || q.kind === SURF.hair) return false;
    if (q.kind >= 0 && (typed || q.kind !== SURF.cloth)) return true;
    if (q.m[0] + q.m[1] + q.m[2] > 0.5) return true;
    if (q.kind === -2) return false;
    return !(skin && like(q, skin));
  };
  const cover = new Float32Array(BINS), all = new Float32Array(BINS), bins: Sample[][] = Array.from({ length: BINS }, () => []);
  const worn: Sample[] = [];
  for (const q of arm) {
    if (q.t < 0 || q.t >= TOP) continue;
    const i = Math.floor((q.t / TOP) * BINS), w = Math.max(q.area, 1e-7);
    all[i] += w;
    if (cloth(q) && q.kind !== SURF.hard) { cover[i] += w; bins[i].push(q); worn.push(q); }
  }
  let end = 0, gap = 0;
  for (let i = 1; i < BINS; i++) {
    const share = all[i] > 0 ? cover[i] / all[i] : -1;
    if (share < 0) continue;
    const t = ((i + 1) / BINS) * TOP;
    if (share > (t > 1.05 ? 0.5 : 0.3)) { end = t; gap = 0; } else if (++gap > 2 && t > 0.2) break;
  }
  if (end > 0) {
    const tail = worn.filter((q) => q.t <= end + 0.001 && q.t > end - 0.1).map((q) => q.t).sort((p, q) => p - q);
    if (tail.length) end = tail[Math.floor(tail.length * 0.9)];
  }
  const sleeve = end < 0.1 ? 0 : Math.min(1, end);
  const on = worn.filter((q) => q.t > 0.12 && q.t <= end);
  const body = on.filter((q) => q.t < end - 0.1);
  const main = typical(body.length > 10 ? body : on.length > 5 ? on : chest.filter(cloth), 0.2, 0.8);

  let busy = 0;
  const dye = (q: Sample) => (q.m[0] > 0.5 ? 0 : q.m[1] > 0.5 ? 1 : q.m[2] > 0.5 ? 2 : 3);
  const votesD = [0, 0, 0, 0];
  for (const q of body) votesD[dye(q)]++;
  const lead = votesD.indexOf(Math.max(...votesD));
  const strip = body.filter((q) => q.s === 1 && q.x > 0 && dye(q) === lead && q.t > Math.max(0.3, end - 0.5));
  if (strip.length > 20) {
    let sum = 0, sum2 = 0;
    for (const q of strip) { const l = Math.sqrt(lum(q.r, q.g, q.b)); sum += l; sum2 += l * l; }
    const mean = sum / strip.length; busy = Math.sqrt(Math.max(0, sum2 / strip.length - mean * mean)) / Math.max(mean, 0.05);
  }

  const bands: Swatch[] = [];
  if (main) {
    const w = dominant(on.filter((q) => q.t > end - 0.08));
    const apart = w ? Math.hypot(Math.sqrt(w.c[0]) - Math.sqrt(main.c[0]), Math.sqrt(w.c[1]) - Math.sqrt(main.c[1]), Math.sqrt(w.c[2]) - Math.sqrt(main.c[2])) : 0;
    for (let i = 0; i < BANDS; i++) bands.push(w && apart > 0.2 && busy < 0.25 && i >= BANDS - 4 ? w : main);
  }

  const girth = (t0: number, t1: number) => {
    const l = on.filter((q) => q.t >= t0 && q.t < t1 && q.s === 1), use = l.length > 6 ? l : on.filter((q) => q.t >= t0 && q.t < t1);
    if (use.length < 6) return 0;
    const xs = use.map((q) => q.x).sort((p, q) => p - q), zs = use.map((q) => q.z).sort((p, q) => p - q), lo = Math.floor(use.length * 0.05), hi = Math.floor(use.length * 0.95);
    return (xs[hi] - xs[lo] + zs[hi] - zs[lo]) / 4;
  };
  const mid = girth(Math.min(0.55, end * 0.6), Math.min(0.7, end * 0.8)) || girth(0.15, 0.35), cuffR = girth(end - 0.07, end + 0.01) || mid;
  const above = girth(end - 0.2, end - 0.1) || cuffR;

  const votes = new Float32Array(10);
  let rough = 0;
  for (const q of on) { if (q.kind >= 0) votes[q.kind] += q.area; rough += q.rough; }
  rough = on.length ? rough / on.length : 0.85;
  let kind = 0;
  for (let i = 1; i < 7; i++) if (votes[i] > votes[kind]) kind = i;
  const has = (re: RegExp) => tags.some((t) => re.test(t));
  if (kind === SURF.hard) kind = SURF.cloth;
  if (has(/varsity|letterman/) && rough < 0.65) kind = SURF.leather;
  else if (kind === SURF.cloth && has(/sweater|knit|cardigan|jumper/)) kind = SURF.knit;
  else if (kind === SURF.cloth && has(/leather/)) kind = SURF.leather;
  else if (kind === SURF.nylon && rough < 0.55 && !typed) kind = SURF.leather;

  let cuff: number = CUFF.hem;
  if (sleeve > 0.85) cuff = has(/hoodie|sweatshirt|sweater|varsity|letterman|bomber|knit|cardigan/) || kind === SURF.knit || cuffR < above * 0.82 ? CUFF.rib : kind === SURF.poplin || has(/shirt|flannel|button/) ? CUFF.band : CUFF.open;
  else if (sleeve > 0.4) cuff = CUFF.rolled;
  const loose = mid ? THREE.MathUtils.clamp((mid - 0.045) / 0.03, 0.1, 1) : 0.5;
  return { skin, sleeve, cloth: main, bands, fabric: kind, cuff, loose, rough: THREE.MathUtils.clamp(rough, 0.4, 0.95), busy, tris, cuffR, typed, tailored, fronts: tailored ? fronts(list, J) : undefined, answer: answerOf(list) };
}

export const keepsSleeves = (s: Survey) => s.sleeve > 0.08 && (s.tailored || s.tris >= 5000 || (s.busy > 0.2 && s.tris > 300));

const base = new THREE.Color();
export function dyed(s: Swatch, channels: readonly Channel[], row: (i: number) => THREE.Color | null, out: THREE.Color) {
  out.setRGB(s.c[0], s.c[1], s.c[2]);
  const l = lum(s.c[0], s.c[1], s.c[2]);
  for (const ch of channels) {
    const m = s.m[ch.i], to = row(TINT_ROW[ch.garment]);
    if (!to || m < 0.01) continue;
    base.set(ch.base);
    if (Math.hypot(to.r - base.r, to.g - base.g, to.b - base.b) < 0.002) continue;
    const k = Math.min(l / ch.lum, 3);
    out.r += (to.r * k - out.r) * m; out.g += (to.g * k - out.g) * m; out.b += (to.b * k - out.b) * m;
  }
  return out;
}

const tmp = new THREE.Color();
export function fromSurvey(d: Dress, s: Survey, model: Model, look: Look, row: (i: number) => THREE.Color | null) {
  const ch = model.tint?.channels ?? [];
  if (s.skin) d.skin.setRGB(s.skin[0], s.skin[1], s.skin[2]); else d.skin.set(model.proxy?.skin ?? look.skin);
  [d.answer, d.living, d.scatter] = s.answer ?? [0, 0, 1];
  d.girth = s.cuffR * (model.scale || 1); d.sleeve = s.sleeve; d.fabric = s.fabric; d.cuff = s.cuff; d.loose = s.loose; d.rough = s.rough; d.pattern = PATTERN.none;
  if (s.cloth) dyed(s.cloth, ch, row, d.cloth); else d.cloth.set(model.proxy?.shirt ?? look.shirt);
  d.accent.copy(d.cloth);
  if (s.bands.length === BANDS) for (let i = 0; i < BANDS; i++) dyed(s.bands[i], ch, row, tmp).toArray(d.bands, i * 3); else fillBands(d, d.cloth);
  d.cut = cutOf(d);
}

export function fromLook(d: Dress, L: Look) {
  d.skin.set(L.skin); d.cloth.set(L.shirt); d.accent.set(L.accent);
  d.sleeve = L.sleeve <= 0.05 ? 0 : L.sleeve > 0.95 ? 1 : L.sleeve;
  d.fabric = FABRIC.jersey; d.pattern = PATTERN.none; d.rough = 0.9;
  d.cuff = d.sleeve > 0.85 ? CUFF.rib : CUFF.hem;
  d.loose = THREE.MathUtils.clamp((L.loose - 0.9) * 2, 0.2, 1);
  switch (L.style) {
    case STYLE.stripes: d.pattern = PATTERN.stripes; break;
    case STYLE.plaid: d.pattern = PATTERN.plaid; d.cuff = d.sleeve > 0.85 ? CUFF.band : d.cuff; break;
    case STYLE.raglan: d.cloth.set(L.accent); break;
    case STYLE.jacket: d.pattern = PATTERN.trim; d.loose = Math.max(d.loose, 0.6); break;
    case STYLE.hoodie: d.fabric = FABRIC.jersey; d.loose = Math.max(d.loose, 0.7); d.rough = 0.95; break;
    case STYLE.button: case STYLE.police: d.fabric = FABRIC.poplin; d.rough = 0.8; if (d.sleeve > 0.85) d.cuff = CUFF.band; break;
    case STYLE.jersey: d.pattern = PATTERN.edge; d.fabric = FABRIC.nylon; d.rough = 0.7; break;
    case STYLE.polo: d.cuff = d.sleeve > 0.85 ? CUFF.rib : CUFF.hem; break;
  }
  fillBands(d, d.cloth);
  d.own = false; d.answer = 0; d.living = 0; d.scatter = 1;
  d.cut = cutOf(d);
}
