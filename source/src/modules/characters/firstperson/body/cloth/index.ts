import * as THREE from 'three/webgpu';
import { wakeMatrix } from '../../../../../core/matrices.ts';
import { HIPS, type Rig, foot, shin, thigh, upper as shoulderOf } from '../../../rig.ts';
import { TINT_ROW, type Channel } from '../../../tint.ts';
import type { Limb3 } from '../../arms/link.ts';
import type { Profile } from '../../arms/profile.ts';
import { turned } from '../../arms/bones.ts';
import { align } from '../../arms/solve.ts';
import { BANDS, CUFF, FABRIC, PATTERN, type Dress } from '../dress.ts';
import { LIN } from '../read.ts';
import { SH, SW, srgb, type Baked, type Sheet } from './bake.ts';
import { calm, type Grain } from './calm.ts';
import { RELIEF_BYTES, WEAVE_TILE } from './relief.ts';
import { FROM, PER, SHEET_BYTES, STATIONS, makeShade, type ClothShade } from './shade.ts';
import { LAP, build, cuffEnd, type Built } from './shape.ts';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const sm = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));

export interface Legs { cover: number; color: THREE.Color; fabric: number; loose: number }

const LOOK = [[0, 0.5, 0.35, 0.88, 1], [1, 0.6, 0.5, 0.88, 1.3], [2, 0.8, 0.45, 0.9, 1], [3, 0.5, 0.25, 0.5, 1.1], [4, 0.3, 0.15, 0.6, 1.3], [5, 0.45, 0.3, 0.86, 1.2], [6, 0.4, 0.25, 0.85, 1]];
const look = (f: number) => {
  const L = LOOK[f];
  return { kind: f, layer: L[0], tile: WEAVE_TILE[L[0]], relief: L[1], grain: L[2], rough: L[3], deep: L[4], sheen: 1, own: 1 };
};
function sleeveLook(f: number, sh: Sheet | null, D: Dress, dyed: boolean) {
  const o = look(f), G = sh ? calmed(sh) : null, k = sh ? clamp(sh.detail, 0.5, 1.5) : 1;
  const soft = G ? G.soft : D.pattern === PATTERN.none ? 0.5 : 0.7;
  const tone = 0.2126 * D.cloth.r + 0.7152 * D.cloth.g + 0.0722 * D.cloth.b;
  const lift = clamp((1 + (0.08 + 0.12 * soft) * (1 - 0.6 * sm(0.3, 0.6, tone))) * (G?.match ?? 1) - 1, 0, 0.3);
  const weave = 1 - 0.35 * soft;
  const gain = dyed ? undefined : G?.gain;
  return { ...o, deep: o.deep * (1.3 - 0.3 * soft), relief: o.relief * k * weave, grain: o.grain * k * weave, sheen: clamp(sh?.sheen ?? 1, 0.3, 1.6), own: G?.own ?? 1, soft, gain, lift };
}
const grains = new WeakMap<Sheet, Grain>();
function calmed(sh: Sheet) { let G = grains.get(sh); if (!G) grains.set(sh, (G = calm(sh))); return G; }

const Z = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0);
const FROM_HAND = [0, 1].map((s) => align(new THREE.Vector3(0, 0, 1), new THREE.Vector3(s ? -1 : 1, 0, 0), Z, Y, Q()).invert());
const FROM_BODY = align(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), Z, Y, Q()).invert();

const a = V(), b = V(), c = V(), d = V(), e = V(), up = V(), lo = V(), inn = V(), R0 = V(), M0 = V(), E0 = V(), right = V(), over = V(), back = V();
const qa = Q(), qb = Q(), qc = Q(), qu = Q(), ql = Q(), qe = Q(), qt = Q(), qf = Q(), qs = Q();

interface Dye { i: number; r: number; g: number; b: number; lum: number }

export class Garments {
  readonly mesh: THREE.Mesh;
  private shade: ClothShade | null = null;
  private built: Built | null = null;
  private key = ''; private cut = ''; private of: Baked | null = null;
  private fine: boolean;
  private len = new Float32Array(6);
  private slide = new Float32Array(4); private twisted = new Float32Array(4);
  private sway = [V(), V(), V(), V()];
  private last = [V(), V(), V(), V()];
  private vel = [V(), V(), V(), V()];
  private live = false;
  joined = 0;
  private reach = 0;
  arms = false; legs = false;
  end = 9;

  constructor(quality: string) {
    this.fine = quality !== 'low';
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry());
    this.mesh.name = 'firstperson-cloth'; this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = true;
    this.mesh.matrixAutoUpdate = false; this.mesh.visible = false;
  }
  lap(t: number) {
    const L = this.built?.lap;
    if (!L) return 0;
    const f = clamp(1 - t, 0, 0.999) * (LAP - 1), i = Math.floor(f);
    return L[i] + (L[i + 1] - L[i]) * (f - i);
  }
  get bytes() { return this.built ? this.built.bytes + RELIEF_BYTES + SHEET_BYTES : 0; }

  dress(D: Dress, baked: Baked | null, legs: Legs | null, arm: { profile: Profile; upper: number; fore: number } | null, lower: number, upper: number, scale: number, gap: number, channels: readonly Channel[], row: (i: number) => THREE.Color | null, hip: readonly number[] | null = null) {
    const meet = hip ? hip.map((v) => v * scale) : null, met = meet ? meet.map((v) => v.toFixed(3)).join() : '';
    const key = `${D.key}|${arm ? arm.fore : 0}|${lower.toFixed(3)}|${legs ? 1 : 0}|${met}`;
    if (key === this.key) return;
    this.key = key;
    const sleeved = !!arm && D.sleeve > 0.08;
    this.end = sleeved ? cuffEnd(D.sleeve, arm!.upper, arm!.fore) : 9;
    const s0 = -0.04 * scale, s1 = lower + upper + 0.04 * scale;
    const hem = legs ? (legs.cover > 0.9 ? -0.035 : (lower + upper) * (1 - legs.cover)) : 0;
    const fab = (f: number) => clamp(Math.round(f), 0, 6);
    const cut = `${sleeved ? D.cut + arm!.fore : ''}|${legs ? `${lower}|${hem.toFixed(3)}|${legs.fabric}|${legs.loose.toFixed(2)}|${D.female}|${met}` : ''}`;
    if (cut !== this.cut || this.of !== baked) {
      this.cut = cut; this.of = baked;
      this.built?.geometry.dispose();
      this.built = build(
        sleeved ? { end: this.end, upper: arm!.upper, fore: arm!.fore, cuff: D.cuff, loose: D.loose, fabric: fab(D.fabric), profile: arm!.profile, span: D.sleeve, folds: baked?.arm && baked.arm.fill > 0.25 ? calmed(baked.arm).folds : D.pattern === PATTERN.none ? 1 : 0.7 } : null,
        legs ? { lower, upper, end: hem, sec: baked?.leg?.sec ?? null, loose: legs.loose, fabric: fab(legs.fabric), female: D.female, s0, s1, scale, gap, hip: meet } : null, this.fine);
    }
    const B = this.built;
    this.arms = sleeved; this.legs = !!legs;
    if (!B) { this.mesh.visible = false; return; }
    const S = (this.shade ??= makeShade());
    this.mesh.geometry = B.geometry; this.mesh.material = S.material;
    this.len.set([arm?.fore ?? 0.26, arm?.upper ?? 0.26, (arm ? arm.fore + arm.upper : 0.5) + 0.07 - FROM, lower, upper, lower + upper + 0.18 - FROM]);

    const dyes: Dye[] = [], base = new THREE.Color();
    for (const ch of channels) {
      const to = row(TINT_ROW[ch.garment]); if (!to) continue;
      base.set(ch.base);
      if (Math.hypot(to.r - base.r, to.g - base.g, to.b - base.b) >= 0.002) dyes.push({ i: ch.i, r: to.r, g: to.g, b: to.b, lum: ch.lum });
    }
    const thread = new THREE.Color(0, 0, 0);
    const N = SW * SH * 4, usable = (sh: Sheet | null | undefined) => (sh && sh.fill > 0.25 ? sh : null);
    if (sleeved) {
      const sh = usable(baked?.arm);
      if (sh) calmed(sh);
      paint(S.sheet, 0, sh, dyes, D); bumps(S.bump, 0, sh);
      S.set(0, { ...sleeveLook(fab(D.fabric), sh, D, dyes.length > 0), rib: D.cuff === CUFF.rib ? 1 : 0, wear: D.fabric === FABRIC.denim ? 0.5 : 0, seam: sh ? 0 : 0.5, thread });
    }
    if (legs) {
      const denim = legs.fabric === FABRIC.denim, f = legs.fabric === FABRIC.jersey ? 5 : fab(legs.fabric), sh = usable(baked?.leg?.sheet);
      paintLegs(S.sheet, N, sh, legs.color, baked?.leg?.rgb ?? null); bumps(S.bump, N, null);
      if (denim) thread.setRGB(0.32, 0.17, 0.05);
      const o = { ...look(f), deep: 1, sheen: 0.45, rib: 0, wear: denim ? 1 : 0, seam: 1, thread };
      if (denim && sh) Object.assign(o, { tile: o.tile / 2, relief: 0.25, grain: 0.25, wear: 0.5 });
      if (denim && baked?.leg?.matte) Object.assign(o, { matte: true, wear: 0.3, deep: 0.5, rough: 1, gain: [1.15, 1.15, 1.15] });
      S.set(1, o);
    }
    S.paint();
    this.live = false;
  }

  pose(eye: THREE.Vector3, limbs: readonly Limb3[] | null, rig: Rig, toWorld: THREE.Matrix4, bodyQ: THREE.Quaternion, showLegs: boolean, dt: number, fresh: boolean, view?: THREE.Matrix4, loose = 0) {
    const B = this.built, S = this.shade;
    if (!B || !S) return;
    const legs = this.legs && showLegs, arms = this.arms && !!limbs;
    this.mesh.visible = legs || arms;
    if (!this.mesh.visible) return;
    B.geometry.setDrawRange(arms ? 0 : B.sleeves, (legs ? B.all : B.sleeves) - (arms ? 0 : B.sleeves));
    this.mesh.matrix.makeTranslation(eye.x, eye.y, eye.z);
    this.mesh.matrixWorldNeedsUpdate = true; wakeMatrix(this.mesh);
    const jump = fresh || !this.live; this.live = true;
    for (let s = 0; s < 2; s++) {
      if (arms) {
        const L = limbs![s];
        R0.subVectors(L.shoulder, eye); M0.subVectors(L.elbow, eye); E0.subVectors(L.wrist, eye);
        qe.multiplyQuaternions(L.hand, FROM_HAND[s]);
        qf.multiplyQuaternions(L.fore, FROM_HAND[s]);
        if (view && loose > 0) this.tuck(s, view, loose);
        this.reach = this.joined * sm(this.len[0] + 0.02, this.len[0] - 0.04, this.end);
        if (this.reach > 0) {
          a.copy(rig.at[shoulderOf(s)]).applyMatrix4(toWorld).sub(eye);
          R0.lerp(a, this.reach * sm(0.6, 0.4, a.distanceTo(R0)));
        }
        this.limb(s, this.len[0], this.len[1], this.len[2], 1.7, 0, dt, jump, this.end < 0.05 ? L.twist : NaN);
      }
      if (legs) {
        R0.copy(rig.at[thigh(s)]).applyMatrix4(toWorld).sub(eye); M0.copy(rig.at[shin(s)]).applyMatrix4(toWorld).sub(eye); E0.copy(rig.at[foot(s)]).applyMatrix4(toWorld).sub(eye);
        qe.multiplyQuaternions(bodyQ, rig.world[foot(s)]).multiply(FROM_BODY);
        qt.multiplyQuaternions(bodyQ, rig.world[thigh(s)]).multiply(FROM_BODY);
        a.subVectors(rig.at[shin(s)], rig.at[thigh(s)]).normalize().applyQuaternion(qc.copy(rig.world[HIPS]).invert());
        const hip = sm(0.3, 1.2, Math.atan2(-a.z, -a.y));
        this.limb(2 + s, this.len[3], this.len[4], this.len[5], 1.5, hip, dt, jump);
        const T = S.table, o = ((2 + s) * PER + STATIONS * 2 + 2) * 4;
        qt.multiplyQuaternions(bodyQ, rig.world[HIPS]).multiply(FROM_BODY);
        const z = o - 16;
        if (qt.x * T[z] + qt.y * T[z + 1] + qt.z * T[z + 2] + qt.w * T[z + 3] < 0) qt.set(-qt.x, -qt.y, -qt.z, -qt.w);
        qt.toArray(T, o);
        R0.toArray(T, o + 4); T[o + 7] = this.len[3] + this.len[4];
      }
    }
    S.upload();
  }

  private tuck(s: number, view: THREE.Matrix4, loose: number) {
    const m = view.elements, x = s ? 1 : -1;
    right.set(m[0] * x, m[1] * x, m[2] * x); over.set(m[4], m[5], m[6]); back.set(m[8], m[9], m[10]);
    a.subVectors(R0, M0); const len = a.length();
    if (len < 1e-3) return;
    a.multiplyScalar(1 / len);
    b.copy(right).multiplyScalar(0.45).addScaledVector(over, -0.8).addScaledVector(back, 0.6).normalize();
    c.copy(R0);
    const across = sm(0.16, 0.02, c.dot(right)), high = sm(-0.24, -0.12, c.dot(over)), near = sm(0.3, 0.15, c.length());
    const k = Math.max(across, high * near, near * 0.6) * loose;
    if (k <= 0) return;
    a.lerp(b, k).normalize();
    R0.copy(M0).addScaledVector(a, len);
  }

  private limb(l: number, lower: number, upper: number, span: number, full: number, hip: number, dt: number, jump: boolean, skinTwist = NaN) {
    const T = this.shade!.table, o = l * PER * 4, leg = l > 1;
    up.subVectors(R0, M0); lo.subVectors(M0, E0);
    let lu = up.length(), ll = lo.length();
    if (!(lu > 0.02 && ll > 0.02 && lu < 3 && ll < 3 && E0.lengthSq() < 100) || !Number.isFinite(qe.x + qe.y + qe.z + qe.w)) {
      T.fill(0, o, o + PER * 4);
      for (let i = 0; i < STATIONS; i++) T[o + i * 8 + 3] = 1;
      T[o + STATIONS * 8 + 7] = span; T[o + STATIONS * 8 + 11] = 1;
      return;
    }
    up.multiplyScalar(1 / lu); lo.multiplyScalar(1 / ll);
    lu = clamp(lu, upper * 0.7, upper * (leg ? 1.3 : 1.3 + 0.3 * this.reach)); ll = clamp(ll, lower * 0.7, lower * 1.3);
    const bend = Math.acos(clamp(up.dot(lo), -1, 1)), k = sm(0.15, full, bend);
    inn.copy(up).addScaledVector(lo, -up.dot(lo));
    const say = sm(0.08, 0.35, inn.length());
    if (leg) {
      b.copy(Y).applyQuaternion(qt); b.addScaledVector(lo, -b.dot(lo)).normalize();
      if (say > 0) b.lerp(inn.normalize().negate(), say);
      align(Z, Y, lo, b, ql);
    } else {
      b.copy(Y).applyQuaternion(qe); b.addScaledVector(lo, -b.dot(lo));
      if (b.lengthSq() < 1e-6) b.set(0, 1, 0).addScaledVector(lo, -lo.y);
      b.normalize();
      if (say > 0) { inn.normalize(); if (b.dot(inn) < -0.7) b.copy(inn); else b.lerp(inn, say); }
      align(Z, Y, lo, b, ql);
    }
    qa.setFromUnitVectors(lo, up); qu.multiplyQuaternions(qa, ql);
    qc.copy(ql).invert().multiply(qe);
    let twist = wrap(2 * Math.atan2(qc.z, qc.w));
    if (!jump && Math.abs(twist) > 2 && twist * this.twisted[l] < 0) twist += twist < 0 ? 2 * Math.PI : -2 * Math.PI;
    twist = clamp(twist, -2.2, 2.2) * (leg ? 0.5 : 1);
    this.twisted[l] = twist;
    qb.set(0, 0, Math.sin(-twist / 2), Math.cos(-twist / 2));
    qc.premultiply(qb);
    if (qc.w < 0) qc.set(-qc.x, -qc.y, -qc.z, -qc.w);
    const swing = 2 * Math.acos(clamp(qc.w, -1, 1));
    if (swing > 0.9) qc.slerp(ID, 1 - 0.9 / swing);

    let fitted = false;
    if (Number.isFinite(skinTwist) && a.copy(Z).applyQuaternion(qf).dot(lo) > 0.98) {
      qs.copy(ql).invert().multiply(qf);
      twist = wrap(2 * Math.atan2(qs.z, qs.w) + skinTwist);
      qc.copy(ql).multiply(qb.set(0, 0, Math.sin(twist / 2), Math.cos(twist / 2))).invert().multiply(qe);
      if (qc.w < 0) qc.set(-qc.x, -qc.y, -qc.z, -qc.w);
      const sw = 2 * Math.acos(clamp(qc.w, -1, 1));
      if (sw > 1.1) qc.slerp(ID, 1 - 1.1 / sw);
      fitted = true;
    }

    const want = leg ? 0 : 0.003 * sm(0.6, 0.1, bend);
    this.slide[l] = jump ? want : this.slide[l] + (want - this.slide[l]) * (1 - Math.exp(-dt * 6));
    const sw = this.sway[l], vel = this.vel[l];
    if (jump || dt <= 0) { if (jump) { sw.set(0, 0, 0); vel.set(0, 0, 0); } }
    else {
      c.subVectors(E0, this.last[l]).multiplyScalar(1 / Math.max(dt, 1 / 120)).clampLength(0, 6);
      vel.lerp(c, 1 - Math.exp(-dt * 10));
      sw.lerp(c.copy(vel).multiplyScalar(-0.3).clampLength(0, 0.6), 1 - Math.exp(-dt * 8));
    }
    this.last[l].copy(E0);

    const wide = (leg ? 0.07 : 0.05) + 0.03 * k;
    let px = 0, py = 0, pz = 0, pw = 1;
    for (let i = 0; i < STATIONS; i++) {
      const s = FROM + (i / (STATIONS - 1)) * span;
      const t = s - lower, w = sm(-wide, wide, t);
      if (t < 0) d.copy(M0).addScaledVector(lo, (t / lower) * ll); else d.copy(M0).addScaledVector(up, (t / upper) * lu);
      if (Math.abs(t) < wide) {
        e.copy(M0).addScaledVector(lo, -wide * (ll / lower)); c.copy(M0).addScaledVector(up, wide * (lu / upper));
        const f = (t + wide) / (2 * wide), g = 1 - f;
        a.copy(e).multiplyScalar(g * g).addScaledVector(M0, 2 * g * f).addScaledVector(c, f * f);
        d.lerp(a, 0.7);
      }
      qa.slerpQuaternions(ql, qu, w);
      const turn = fitted ? twist * (1 - sm(0.02, lower * 0.95, s)) * (1 - sm(0.16, 0.07, s)) + (twist - skinTwist * (1 - turned(s / lower))) * sm(0.16, 0.07, s) : twist * (1 - sm(0.02, lower * 0.95, s));
      if (turn) qa.multiply(qb.set(0, 0, Math.sin(turn / 2), Math.cos(turn / 2)));
      const follow = fitted ? 0.9 * sm(0.024, -0.02, s) : (leg ? 0.35 : 0.6) * sm(leg ? 0.08 : 0.07, -0.01, s);
      if (follow > 0) qa.multiply(qb.identity().slerp(qc, follow));
      if (i && qa.x * px + qa.y * py + qa.z * pz + qa.w * pw < 0) qa.set(-qa.x, -qa.y, -qa.z, -qa.w);
      px = qa.x; py = qa.y; pz = qa.z; pw = qa.w;
      const j = o + i * 8;
      T[j] = px; T[j + 1] = py; T[j + 2] = pz; T[j + 3] = pw; T[j + 4] = d.x; T[j + 5] = d.y; T[j + 6] = d.z; T[j + 7] = 1;
    }
    const j = o + STATIONS * 8;
    T[j + 11] = 1;
    T[j] = k; T[j + 1] = hip; T[j + 2] = 1; T[j + 3] = this.slide[l];
    c.set(sw.x, sw.y - 1, sw.z).clampLength(0, 1.2).multiplyScalar(leg ? 0.008 : 0.012).toArray(T, j + 4); T[j + 7] = span;
  }

  dispose() { this.built?.geometry.dispose(); this.shade?.dispose(); this.mesh.removeFromParent(); }
}
const ID = Q();

function dye(r: number, g: number, b: number, m: Uint8Array, o: number, dyes: Dye[], out: number[], broad: number) {
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  for (const D of dyes) {
    const w = m[o + D.i] / 255; if (w < 0.01) continue;
    const calm = sm(1.4, 3, (0.2126 * D.r + 0.7152 * D.g + 0.0722 * D.b) / D.lum);
    let k = Math.min((l / D.lum) ** (1 - 0.4 * calm), 2.5);
    if (broad > 0) {
      const t = clamp(broad / D.lum, 0.35, 2.5), plain = Math.min(l / D.lum, 3);
      k = plain + (Math.min(t ** 0.15 * clamp(l / (D.lum * t), 0.2, 3), 3) - plain) * calm;
    }
    r += (D.r * k - r) * w; g += (D.g * k - g) * w; b += (D.b * k - b) * w;
  }
  out[0] = r; out[1] = g; out[2] = b;
}

function bumps(out: Uint8Array, at: number, sh: Sheet | null) {
  for (let y = 0; y < SH / 2; y++) for (let x = 0; x < SW / 2; x++) {
    const o = (y * 2 * SW + x * 2) * 3, q = at / 4 + (y * (SW / 2) + x) * 4;
    for (let k = 0; k < 3; k++) out[q + k] = sh ? (sh.bump[o + k] + sh.bump[o + 3 + k] + sh.bump[o + SW * 3 + k] + sh.bump[o + SW * 3 + 3 + k]) >> 2 : k < 2 ? 128 : 255;
    out[q + 3] = 255;
  }
}

function paint(out: Uint8Array, at: number, sh: Sheet | null, dyes: Dye[], D: Dress) {
  const c = [0, 0, 0], n = SW * SH;
  if (sh) {
    const broad = sh.body?.even ? Math.max(calmed(sh).tone, 0.004) : 0;
    for (let o = 0; o < n; o++) {
      const q = at + o * 4;
      if (!dyes.length) { out[q] = sh.rgb[o * 3]; out[q + 1] = sh.rgb[o * 3 + 1]; out[q + 2] = sh.rgb[o * 3 + 2]; }
      else { dye(LIN[sh.rgb[o * 3]], LIN[sh.rgb[o * 3 + 1]], LIN[sh.rgb[o * 3 + 2]], sh.mask, o * 3, dyes, c, broad); out[q] = srgb(c[0]); out[q + 1] = srgb(c[1]); out[q + 2] = srgb(c[2]); }
      out[q + 3] = 255;
    }
    return;
  }
  const len = 0.53 * D.sleeve, A = D.accent;
  for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) {
    const m = (y / SH) * len, i = clamp(Math.floor((1 - y / SH) * BANDS), 0, BANDS - 1) * 3, o = at + (y * SW + x) * 4;
    let r = D.bands[i], g = D.bands[i + 1], b = D.bands[i + 2];
    const fr = (v: number) => v - Math.floor(v);
    let acc = 0;
    if (D.pattern === PATTERN.stripes) acc = +(fr(m * 20) > 0.55);
    else if (D.pattern === PATTERN.trim) acc = +((m > 0.04 && m < 0.055) || (m > 0.067 && m < 0.08));
    else if (D.pattern === PATTERN.edge) acc = +(m < 0.016);
    else if (D.pattern === PATTERN.plaid) {
      const p = +(fr((x / SW) * 4) > 0.6) + +(fr(m * 14) > 0.6), k = 1 - p * 0.28, w = (fr(m * 7) > 0.1 && fr(m * 7) < 0.13) || (fr((x / SW) * 2) > 0.1 && fr((x / SW) * 2) < 0.13) ? 0.3 : 0;
      r = r * k * (1 - w) + 0.75 * w; g = g * k * (1 - w) + 0.75 * w; b = b * k * (1 - w) + 0.75 * w;
    }
    if (acc) { r = A.r; g = A.g; b = A.b; }
    out[o] = srgb(r); out[o + 1] = srgb(g); out[o + 2] = srgb(b); out[o + 3] = 255;
  }
}

const VARY = 0.3, MOST = 0.15;

function paintLegs(out: Uint8Array, at: number, sh: Sheet | null, col: THREE.Color, mean: [number, number, number] | null) {
  const L = mean ? Math.max(0.004, 0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2]) : 1;
  const GW = 24, GH = 48, cw = SW / GW, ch = SH / GH;
  let G = new Float32Array(GW * GH).fill(1);
  if (sh && mean) {
    G.fill(0);
    for (let y = 0; y < SH; y += 2) for (let x = 0; x < SW; x += 2) {
      const o = (y * SW + x) * 3, l = 0.2126 * LIN[sh.rgb[o]] + 0.7152 * LIN[sh.rgb[o + 1]] + 0.0722 * LIN[sh.rgb[o + 2]];
      G[Math.floor(y / ch) * GW + Math.floor(x / cw)] += clamp(l / L, 0.5, 1.5) / ((cw * ch) / 4);
    }
    for (let pass = 0; pass < 3; pass++) {
      const N = new Float32Array(GW * GH);
      for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
        let sum = 0;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sum += G[clamp(y + j, 0, GH - 1) * GW + ((x + i + GW) % GW)];
        N[y * GW + x] = sum / 9;
      }
      G = N;
    }
    for (let i = 0; i < G.length; i++) G[i] = 1 + clamp((G[i] - 1) * VARY, -MOST, MOST);
  }
  for (let y = 0; y < SH; y++) {
    const fy = clamp((y + 0.5) / ch - 0.5, 0, GH - 1.001), j = Math.floor(fy), v = fy - j;
    for (let x = 0; x < SW; x++) {
      const fx = (x + 0.5) / cw - 0.5 + GW, i = Math.floor(fx), u = fx - i, a = i % GW, b = (i + 1) % GW, p = j * GW, q = p + GW;
      const k = (G[p + a] * (1 - u) + G[p + b] * u) * (1 - v) + (G[q + a] * (1 - u) + G[q + b] * u) * v, o = at + (y * SW + x) * 4;
      out[o] = srgb(col.r * k); out[o + 1] = srgb(col.g * k); out[o + 2] = srgb(col.b * k); out[o + 3] = 255;
    }
  }
}
