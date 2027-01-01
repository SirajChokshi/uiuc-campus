import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { CHEST, HIPS, NB, NECK, fore, shin, sx, thigh, upper, type Rig } from '../../../rig.ts';
import { CLOTH, animated, source } from '../authored.ts';
import { carried, carriedAt } from '../carry.ts';
import { BAKED, FRAME_COUNT, bindRelief, poseRelief, reliefShade, reliefVertex, shareFrames, type Relief } from '../drape/relief.ts';
import type { Binding, Frame, Lane, N, Vertex } from '../lane.ts';
import { RANGE } from '../slots.ts';
import { SLEEVE } from '../runtime/free-swing.ts';
import { isSwung } from '../store.ts';
import { ATTR, LOOSE_STEP, UNEVEN, BACK, ELBOW, HIP, KNEE, PIT, REGIONS, SEAT, layFolds } from './layout.ts';
import { MICRO_SIZE } from '../../../micro.ts';
import { microTex } from '../../../shading.ts';
import { EDGE, TENSION } from './pattern.ts';
import { DRAPE, DRAPED, drapeAt, draped as drapedGeo, drapeOf, layDrape, setDrapeFrames } from './drape.ts';
import { CREASED, creaseAt, creased as creasedGeo, creaseOf, creaseStrengths, layCreases, setCreaseFrames, storeCreases } from './crease.ts';

const T: N = TSL;
const { Fn, If, atan, attribute, clamp, cross, dot, float, floor, int, max, min, mix, normalize, property, select, smoothstep, texture, vec2, vec3, vec4 } = T;
const FIRST = RANGE.folds[0];

const sm = (x: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), d = new THREE.Vector3(), e = new THREE.Euler(0, 0, 0, 'YXZ');

export function strengths(table: Float32Array, at: number, out: Float32Array) {
  const rel = (b: number, p: number) => qa.fromArray(table, at + p * 8).invert().multiply(qb.fromArray(table, at + b * 8));
  const down = (b: number, p: number) => d.set(0, -1, 0).applyQuaternion(rel(b, p));
  const bend = (v: THREE.Vector3) => Math.acos(Math.min(1, Math.max(-1, -v.y)));
  e.setFromQuaternion(rel(CHEST, HIPS), 'YXZ');
  const lean = -e.x, twist = e.y;
  const put = (k: number, c: number, t: number) => { out[k * 2] = Math.min(1, c); out[k * 2 + 1] = Math.min(1, t); };
  for (let s = 0; s < 2; s++) {
    const knee = bend(down(shin(s), thigh(s)));
    put(KNEE + s, sm(knee, 0.38, 0.95), 0.1 * sm(knee, 0.38, 0.9) * (1 - sm(knee, 0.9, 1.5)));

    const elbow = bend(down(fore(s), upper(s)));
    put(ELBOW + s, sm(elbow, 0.32, 0.85), 0);

    const h = down(thigh(s), HIPS), flex = Math.atan2(-h.z, -h.y), spread = h.x * sx(s);
    put(HIP + s, sm(flex, 0.33, 0.85), 0.3 * sm(flex, 0.33, 0.85) * (1 - sm(flex, 0.9, 1.4)) + 0.8 * sm(-flex, 0.05, 0.35) + 0.4 * sm(spread, 0.15, 0.45));

    put(SEAT + s, 0.8 * sm(-flex, 0.05, 0.3) + 0.6 * sm(flex, 0.6, 1.3), 0.7 * sm(flex, 0.35, 1.1) * (1 - 0.5 * sm(flex, 1.2, 1.8)));

    const a = down(upper(s), CHEST), lift = bend(a), fwd = -a.z, out_ = a.x * sx(s);
    const taut = sm(lift, 0.9, 1.8);
    const swing = Math.min(1, sm(Math.abs(fwd), 0.1, 0.5) + 0.5 * sm(out_, 0.2, 0.6));
    put(PIT + s, 0.7 * swing * (1 - taut), (0.5 * swing + 0.6 * sm(lift, 0.5, 1.3)) * (1 - 0.6 * sm(lift, 1.6, 2.4)));

    const turn = twist * -sx(s), stretch = sm(fwd, 0.08, 0.6), bunch = sm(-fwd, 0.08, 0.5);
    const pull = Math.min(1, stretch + 0.6 * sm(turn, 0.06, 0.4) + 0.5 * sm(lean, 0.06, 0.35) + 0.4 * sm(lift, 0.6, 1.5));
    put(BACK + s, 0.6 * Math.min(1, bunch + 0.5 * sm(-turn, 0.06, 0.4) + 0.3 * sm(-lean, 0.05, 0.3)) * (1 - stretch), pull * (1 - 0.5 * sm(lift, 1.8, 2.6)));
  }
  return out;
}

export function store(table: Float32Array, out: number, k: Float32Array, w: number) {
  for (let r = 0; r < REGIONS; r++) {
    const i = out + (NB + FIRST + (r >> 1)) * 8 + (r & 1) * 4;
    table[i] = k[r * 2] * w; table[i + 1] = k[r * 2 + 1] * w;
  }
}

const FOLD: N = T.varyingProperty('vec4', 'vFold'), PULL: N = T.varyingProperty('vec4', 'vFoldPull');
const REGION: N = T.varyingProperty('int', 'vFoldRegion');
const SLOPE: N = property('vec3', 'foldSlope'), CAVITY: N = property('float', 'foldCavity');

const frames = Array.from({ length: REGIONS * 2 + FRAME_COUNT }, () => new THREE.Vector4());
shareFrames(frames, REGIONS * 2);
const FRAMES: N = T.uniformArray(frames, 'vec4').setGroup(T.renderGroup);
function setFrames(rig: Rig) {
  const R = rig.rest, C = R[CHEST], Nk = R[NECK];
  for (let k = 0; k < REGIONS; k++) {
    const s = k & 1, o = sx(s), kind = k >> 1, Th = R[thigh(s)], K = R[shin(s)], U = R[upper(s)], E = R[fore(s)];
    const c = frames[k * 2], f = frames[k * 2 + 1];
    if (kind === 0) { c.set(K.x, K.y, K.z, o); f.set(4.6, 0.42, 1, 0); }
    else if (kind === 1) { c.set(E.x, E.y - 0.03, E.z, o); f.set(5.2, 0.4, -1, 0); }
    else if (kind === 2) { c.set(Th.x, Th.y - 0.07, Th.z, o); f.set(0.36, 0.4, 0.6, 1); }
    else if (kind === 3) { c.set(U.x, U.y - 0.1, U.z, o); f.set(0.3, 0.3, 0, 2); }
    else if (kind === 4) { c.set(0.1 * o, (C.y + Nk.y) / 2, C.z, o); f.set(0.36, 0.4, 0.5, 1); }
    else { c.set(Th.x, Th.y - 0.1, Th.z, o); f.set(0.32, 0.34, 0.6, 1); }
  }
}

const LAYER0 = MICRO_SIZE.length;
const inside = (uv: N): N => clamp(uv, 0.5 / EDGE, 1 - 0.5 / EDGE);

const BUMP = 0.006, RELIEF = 1.8, DARK = 0.2, SHADE = 0.3, LIFT = 0.06;
const CREASE_BUMP = 0.005, CREASE_RELIEF = 0.018, CREASE_DARK = 0.5, CREASE_LIFT = 0.4;

function vertex(v: Vertex) {
  const a = attribute(ATTR, 'vec4');
  if (v.spare && v.baked) { If(a.y.greaterThan(BAKED - 1), () => reliefVertex(v, a, REGION)).Else(() => foldVertex(v, a)); return; }
  foldVertex(v, a);
}

function foldVertex(v: Vertex, a: N) {
  const z = floor(a.z.add(0.5)).toVar(), r = z.sub(floor(z.add(0.5).div(LOOSE_STEP)).mul(LOOSE_STEP)).toVar();
  const uneven = select(a.x.greaterThan(UNEVEN / 2), float(1), float(0)).toVar();
  const creased = select(a.y.greaterThan(CREASED / 2), float(1), float(0)).toVar();
  REGION.assign(int(r.add(uneven.mul(REGIONS)).add(creased.mul(2 * REGIONS))));
  const on = If(a.w.greaterThan(0), () => {
    const k = floor(r.mul(0.5).add(0.25)).toVar();
    const [q, t] = v.slot(k.add(FIRST));
    const both = select(r.sub(k.mul(2)).greaterThan(0.5), t, q).toVar();
    const pair = select(creased.greaterThan(0.5), vec2(both.z.mul(a.w), both.z), both.xy.mul(a.w)).toVar();
    if (v.spare) v.spare.assign(pair);
    else { FOLD.assign(vec4(T.positionGeometry, pair.x)); PULL.assign(vec4(pair.y, 0, 0, 0)); }
    If(creased.greaterThan(0.5), () => {
      If(a.y.lessThan(DRAPED - 32), () => {
        v.p.addAssign(v.n.mul(creaseAt(int(r), T.positionGeometry, pair.y).h.mul(pair.x).mul(CREASE_BUMP)));
      });
    }).Else(() => {
      const kind = select(k.greaterThan(4.5), float(2), k);
      const hgt = texture(microTex(), inside(vec2(a.x.sub(uneven.mul(UNEVEN)), a.y))).depth(int(kind).add(int(LAYER0))).level(1).w.sub(0.5);
      v.p.addAssign(v.n.mul(hgt.mul(pair.x).mul(BUMP)));
    });
  });
  if (!v.spare) on.Else(() => { FOLD.assign(vec4(T.positionGeometry, 0)); });
}

function gated(mat: THREE.MeshStandardNodeMaterial, limbs: boolean, drape = false) {
  const at = carriedAt, [press, pull] = carried();
  const m = mat as N, color = m.colorNode, normal = m.normalNode ?? T.materialNormal, ao = m.aoNode ?? T.materialAO;
  const tex = microTex();
  m.colorNode = Fn(() => {
    const creased = REGION.greaterThan(int(2 * REGIONS - 1)), reg = select(creased, REGION.sub(int(2 * REGIONS)), REGION);
    const uneven = reg.greaterThan(int(REGIONS - 1)), raw = select(uneven, reg.sub(int(REGIONS)), reg);
    const r = clamp(raw, int(0), int(REGIONS - 1)).toVar(), kind0 = r.div(int(2)), kind = select(kind0.greaterThan(int(4)), int(2), kind0);
    const c0 = FRAMES.element(r.mul(int(2))).toVar(), f0 = FRAMES.element(r.mul(int(2)).add(int(1))).toVar();
    const across = uneven.and(kind0.equal(int(BACK / 2)));
    const c1 = select(across, vec4(0, c0.y, c0.z, 1), c0).toVar();
    const p = at.sub(c1.xyz).toVar(), side = p.x.mul(c1.w);
    const u = select(f0.w.lessThan(0.5), atan(side, p.z.mul(f0.z)), select(f0.w.lessThan(1.5), side.add(p.z.mul(f0.z)), p.z)).div(f0.x);
    const wide = vec2(p.x.div(0.62), p.y.div(0.62).add(p.x.mul(0.35)));
    const uv = select(across, wide, vec2(u, p.y.div(f0.y))).add(0.5).toVar();
    const near = smoothstep(10, 16, T.positionView.z.negate()).oneMinus().toVar();
    const turned = select(across, vec2(uv.y, uv.x.oneMinus()), uv.sub(0.5).mul(0.9).add(0.5)).toVar();
    const n = T.normalViewGeometry, pv = T.positionView;
    const p1 = pv.dFdx().toVar(), p2 = pv.dFdy().toVar(), u1 = uv.dFdx().toVar(), u2 = uv.dFdy().toVar(), t1 = turned.dFdx().toVar(), t2 = turned.dFdy().toVar();
    const a1 = at.dFdx().toVar(), a2 = at.dFdy().toVar();
    const q2 = cross(p2, n), q1 = cross(n, p1);
    const base = vec4(color).toVar(), out = vec3(base.rgb).toVar();
    SLOPE.assign(vec3(0)); CAVITY.assign(0);
    const folds = () => {
      const A = texture(tex, inside(uv)).depth(kind.add(int(LAYER0))).grad(u1, u2).toVar(), B0 = texture(tex, inside(turned)).depth(int(LAYER0 + TENSION)).grad(t1, t2).toVar();
      const B = select(across, vec4(B0.y.oneMinus(), B0.x, B0.z, B0.w), B0).toVar();
      const reach = T.length(uv.sub(0.5)).mul(2);
      const grow = (s: N) => s.mul(clamp(s.mul(1.6).add(0.1).sub(reach).mul(2), 0, 1).mul(0.5).add(0.5)).mul(near);
      const kc = grow(press).toVar(), kt = grow(pull).toVar();
      const slope = A.xy.sub(0.5).mul(kc).add(B.xy.sub(0.5).mul(kt)).mul(2 * RELIEF).toVar();
      const cav = A.z.mul(kc).add(B.z.mul(kt)).min(1).toVar();
      const crest = max(A.w.sub(0.5), 0).mul(kc).add(max(B.w.sub(0.5), 0).mul(kt)).mul(2).min(1);
      const tx = q2.mul(u1.x).add(q1.mul(u2.x)), ty = q2.mul(u1.y).add(q1.mul(u2.y));
      const inv = max(max(dot(tx, tx), dot(ty, ty)), 1e-20).inverseSqrt();
      SLOPE.assign(tx.mul(slope.x).add(ty.mul(slope.y)).mul(inv));
      CAVITY.assign(cav);
      const dark = smoothstep(0.03, 0.2, dot(base.rgb, vec3(0.2126, 0.7152, 0.0722))).oneMinus().toVar();
      out.assign(base.rgb.mul(cav.mul(mix(float(DARK), float(DARK * 0.6), dark)).negate().add(1)).add(base.rgb.mul(0.6).add(LIFT).mul(crest).mul(mix(float(0.25), float(1), dark))));
    };
    const folded = press.add(pull).mul(near).greaterThan(0.002);
    if (!limbs && !drape) { If(folded, folds); return vec4(out, base.a); }
    if (drape) {
      If(creased, () => {
        If(press.mul(near).greaterThan(0.002), () => {
          const ck = press.mul(near).toVar(), D = drapeAt(clamp(r, int(0), int(5)).toVar(), at, pull), ch = D.h.mul(ck).toVar();
          const gb = D.slope.toVar(), hx = dot(gb, a1).mul(ck), hy = dot(gb, a2).mul(ck);
          const det = dot(p1, q2), grad = q2.mul(hx).add(q1.mul(hy)).div(select(det.lessThan(0), min(det, -1e-12), max(det, 1e-12)));
          const bump = grad.mul(-DRAPE.relief).toVar(), trough = max(ch.negate(), 0).toVar();
          SLOPE.assign(bump.mul(min(float(1), float(0.9).div(max(T.length(bump), 1e-4))))); CAVITY.assign(trough.mul(0.8));
          out.assign(base.rgb.mul(max(trough.mul(-DRAPE.dark).add(1), 0.5)).add(base.rgb.mul(0.8).add(0.015).mul(max(ch, 0)).mul(DRAPE.lift * 2)));
        });
      }).ElseIf(folded, folds);
      return vec4(out, base.a);
    }
    If(creased, () => {
      If(press.mul(near).greaterThan(0.002), () => {
        const ck = press.mul(near).toVar(), C = creaseAt(clamp(r, int(0), int(5)).toVar(), at, pull, true), ch = C.h.mul(ck).toVar();
        const gb = C.slope.toVar(), hx = dot(gb, a1).mul(ck), hy = dot(gb, a2).mul(ck);
        const det = dot(p1, q2), grad = q2.mul(hx).add(q1.mul(hy)).div(select(det.lessThan(0), min(det, -1e-12), max(det, 1e-12)));
        const bump = grad.mul(-CREASE_RELIEF).toVar(), trough = max(ch.negate(), 0).toVar();
        SLOPE.assign(bump.mul(min(float(1), float(0.8).div(max(T.length(bump), 1e-4))))); CAVITY.assign(trough);
        out.assign(base.rgb.mul(max(trough.mul(-CREASE_DARK).add(1), 0.35)).add(base.rgb.mul(0.8).add(0.01).mul(max(ch, 0)).mul(CREASE_LIFT)));
      });
    }).ElseIf(folded, folds);
    return vec4(out, base.a);
  })();
  m.normalNode = normalize(vec3(normal).add(SLOPE));
  m.aoNode = float(ao).mul(CAVITY.mul(-SHADE).add(1));
}

function shade(mat: THREE.MeshStandardNodeMaterial, shared = false, limbs = false, own = false, drape = false, baked = false) {
  if (own && shared && baked) {
    const m = mat as N, was = { color: m.colorNode, normal: m.normalNode ?? T.materialNormal, ao: m.aoNode ?? T.materialAO };
    gated(mat, limbs, drape); reliefShade(mat, REGION, was, FRAMES, REGIONS * 2); return;
  }
  if (own && shared) { gated(mat, limbs, drape); return; }
  const at = shared ? carriedAt : FOLD.xyz, [press, pull] = shared ? carried() : [FOLD.w, PULL.x];
  const m = mat as N, color = m.colorNode, normal = m.normalNode ?? T.materialNormal, ao = m.aoNode ?? T.materialAO;
  const tex = microTex();
  m.colorNode = Fn(() => {
    const creased = REGION.greaterThan(int(2 * REGIONS - 1)), reg = select(creased, REGION.sub(int(2 * REGIONS)), REGION);
    const uneven = reg.greaterThan(int(REGIONS - 1)), raw = select(uneven, reg.sub(int(REGIONS)), reg);
    const r = clamp(raw, int(0), int(REGIONS - 1)).toVar(), kind0 = r.div(int(2)), kind = select(kind0.greaterThan(int(4)), int(2), kind0);
    const c0 = FRAMES.element(r.mul(int(2))).toVar(), f0 = FRAMES.element(r.mul(int(2)).add(int(1))).toVar();
    const across = uneven.and(kind0.equal(int(BACK / 2)));
    const c1 = select(across, vec4(0, c0.y, c0.z, 1), c0).toVar();
    const p = at.sub(c1.xyz).toVar(), side = p.x.mul(c1.w);
    const round = atan(side, p.z.mul(f0.z));
    const flat = side.add(p.z.mul(f0.z));
    const u = select(f0.w.lessThan(0.5), round, select(f0.w.lessThan(1.5), flat, p.z)).div(f0.x);
    const wide = vec2(p.x.div(0.62), p.y.div(0.62).add(p.x.mul(0.35)));
    const uv = select(across, wide, vec2(u, p.y.div(f0.y))).add(0.5).toVar();
    const near = smoothstep(10, 16, T.positionView.z.negate()).oneMinus();
    const turned = select(across, vec2(uv.y, uv.x.oneMinus()), uv.sub(0.5).mul(0.9).add(0.5));
    const A = texture(tex, inside(uv)).depth(kind.add(int(LAYER0))).toVar(), B0 = texture(tex, inside(turned)).depth(int(LAYER0 + TENSION)).toVar();
    const B = select(across, vec4(B0.y.oneMinus(), B0.x, B0.z, B0.w), B0).toVar();
    const reach = T.length(uv.sub(0.5)).mul(2);
    const grow = (s: N) => s.mul(clamp(s.mul(1.6).add(0.1).sub(reach).mul(2), 0, 1).mul(0.5).add(0.5)).mul(near);
    const kc = grow(press).toVar(), kt = grow(pull).toVar();
    const slope = A.xy.sub(0.5).mul(kc).add(B.xy.sub(0.5).mul(kt)).mul(2 * RELIEF).toVar();
    const cav = A.z.mul(kc).add(B.z.mul(kt)).min(1).toVar();
    const crest = max(A.w.sub(0.5), 0).mul(kc).add(max(B.w.sub(0.5), 0).mul(kt)).mul(2).min(1).toVar();
    const n = T.normalViewGeometry, pv = T.positionView;
    const p1 = pv.dFdx(), p2 = pv.dFdy(), u1 = uv.dFdx(), u2 = uv.dFdy();
    const q2 = cross(p2, n), q1 = cross(n, p1);
    const tx = q2.mul(u1.x).add(q1.mul(u2.x)), ty = q2.mul(u1.y).add(q1.mul(u2.y));
    const inv = max(max(dot(tx, tx), dot(ty, ty)), 1e-20).inverseSqrt();
    SLOPE.assign(tx.mul(slope.x).add(ty.mul(slope.y)).mul(inv));
    CAVITY.assign(cav);
    let trough: N = null, ridge: N = null;
    if (limbs) {
      const cr = clamp(r, int(0), int(5)).toVar(), ck = press.mul(near).toVar(), C = creaseAt(cr, at, pull, true), ch = C.h.mul(ck).toVar();
      const gb = C.slope.toVar(), hx = dot(gb, at.dFdx()).mul(ck), hy = dot(gb, at.dFdy()).mul(ck);
      const det = dot(p1, q2), grad = q2.mul(hx).add(q1.mul(hy)).div(select(det.lessThan(0), min(det, -1e-12), max(det, 1e-12)));
      const bump = grad.mul(-CREASE_RELIEF).toVar();
      trough = max(ch.negate(), 0).toVar(); ridge = max(ch, 0);
      If(creased, () => { SLOPE.assign(bump.mul(min(float(1), float(0.8).div(max(T.length(bump), 1e-4))))); CAVITY.assign(trough); });
    }
    const base = vec4(color).toVar();
    const lum = dot(base.rgb, vec3(0.2126, 0.7152, 0.0722));
    const dark = smoothstep(0.03, 0.2, lum).oneMinus();
    const lit = base.rgb.mul(cav.mul(mix(float(DARK), float(DARK * 0.6), dark)).negate().add(1));
    const lift = base.rgb.mul(0.6).add(LIFT).mul(crest).mul(mix(float(0.25), float(1), dark));
    if (!limbs) return vec4(lit.add(lift), base.a);
    const creases = base.rgb.mul(max(trough.mul(-CREASE_DARK).add(1), 0.35)).add(base.rgb.mul(0.8).add(0.01).mul(ridge).mul(CREASE_LIFT));
    return vec4(select(creased, creases, lit.add(lift)), base.a);
  })();
  m.normalNode = normalize(vec3(normal).add(SLOPE));
  m.aoNode = float(ao).mul(CAVITY.mul(-SHADE).add(1));
}

interface Bound { k: Float32Array; c: Float32Array | null; r?: Relief | null }

export const folds: Lane<Bound> = {
  name: 'folds',
  attrs: [ATTR],
  varyings: [FOLD, PULL, REGION],
  shared: [REGION],
  bodyOnly: true,
  bind(b: Binding) {
    setFrames(b.rig);
    let n = 0;
    b.parts.forEach((p, m) => {
      n += layFolds(p, b.rig);
      const k = (b.skins[m]?.material as THREE.Material | undefined)?.userData?.pose_folds;
      if (typeof k !== 'number' || !Number.isFinite(k)) return;
      const a = p.g.attributes[ATTR].array as Float32Array, g = Math.min(1.5, Math.max(0, k));
      for (let i = 3; i < a.length; i += 4) a[i] *= g;
    });
    if (n && animated(b)) b.parts.forEach((p, m) => {
      const C = source(b.skins[m], CLOTH, p.n), A = p.g.attributes[ATTR]?.array as Float32Array | undefined;
      if (C && A) for (let i = 0; i < p.n; i++) A[i * 4 + 3] *= Math.min(1, Math.max(0, C.getZ(i) || 0));
    });
    let c = 0, d = 0;
    b.parts.forEach((p, m) => {
      const D = drapeOf(b.skins[m]?.material), M = D ? creaseOf(b.skins[m], p.n) : null;
      if (M) { d += layDrape(p, M, D); return; }
      const C = creaseOf(b.skins[m], p.n), k = (b.skins[m]?.material as THREE.Material | undefined)?.userData?.limb_creases;
      if (C) c += layCreases(p, C, typeof k === 'number' && Number.isFinite(k) ? Math.min(1.5, Math.max(0, k)) : 1);
    });
    if (c) setCreaseFrames(b.rig);
    if (d) { setDrapeFrames(b.rig); c += d; }
    const r = animated(b) ? bindRelief(b) : null;
    for (const p of b.parts) {
      const A = p.g.attributes[ATTR]?.array as Float32Array | undefined, C = p.g.attributes.aCloth?.array as Float32Array | undefined;
      if (A && C && isSwung(p.g)) for (let i = 0; i < p.n; i++) if (C[i * 4 + 2] > 0 && C[i * 4 + 3] < SLEEVE - 5) { A[i * 4 + 3] = 0; if (A[i * 4 + 1] > BAKED - 1) A[i * 4 + 1] = 0; }
    }
    return n || c || r ? { k: new Float32Array(REGIONS * 2), c: c ? new Float32Array(6) : null, r } : null;
  },
  pose(f: Frame, b: Bound) {
    store(f.table, f.out, strengths(f.table, f.out, b.k), f.w);
    if (b.c) storeCreases(f.table, f.out, creaseStrengths(f.table, f.out, b.c), f.w);
    if (b.r) poseRelief(f.table, f.out, b.r, f.w);
  },
  vertex,
  shade,
  variant: creasedGeo,
  draped: drapedGeo,
};
