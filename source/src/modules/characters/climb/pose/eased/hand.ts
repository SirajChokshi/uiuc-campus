import { Quaternion, Vector3 } from 'three/webgpu';
import type { Hand } from '../../../detail/bind.ts';
import { REST_CURL, REST_SPREAD, REST_THUMB, THUMB, THUMB_MOST, closure } from '../../../detail/joints.ts';
import type { HandShape } from '../../../express/driver.ts';
import { EASE, THUMB_REST, THUMB_ROOM } from '../../hands/mark.ts';
import { CAPTURED_CURL, CAPTURED_SPREAD, CAPTURED_WALK_CURL, CAPTURED_WALK_SPLIT, CAPTURED_RUN, CAPTURED_RUN_THUMB, CAPTURED_LAP, CAPTURED_LAP_SPLIT, CAPTURED_SPLIT, CAPTURED_THUMB, TUNE } from './tune.ts';

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const sm = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const NONE = new Quaternion();

export interface Laid {
  q: Quaternion[];
  at: Vector3[][];
  curl: number[][];
  spread: number[];
}

export function curls(lap: boolean) {
  const base = lap ? CAPTURED_LAP : CAPTURED_CURL, split = lap ? CAPTURED_LAP_SPLIT : CAPTURED_SPLIT;
  const mean = base.reduce((a, b) => a + b) / 4;
  return base.map((c, f) => {
    const total = lap ? c * TUNE.lapCurl + (f - 1.5) * TUNE.lapCascade : (mean + (c - mean) * TUNE.cascade) * TUNE.curl;
    const c3 = split.map((s) => total * s);
    if (lap) { c3[0] -= TUNE.lapArch; c3[1] += TUNE.lapArch * 1.3; c3[2] += TUNE.lapArch * 0.4; }
    return c3;
  });
}

function finger(H: Hand, f: number, curl: number[], lean: number, q: Quaternion[], at: Vector3[]) {
  const d = H.digits[f], world = new Quaternion();
  at[0] = d.at[0].clone();
  let total = 0;
  for (let j = 0; j < 3; j++) {
    total += curl[j];
    const want = H.along.clone().multiplyScalar(Math.cos(total)).addScaledVector(H.palm, Math.sin(total)).applyAxisAngle(H.fan, lean).normalize();
    const from = d.at[j + 1].clone().sub(d.at[j]).normalize();
    const r = new Quaternion().setFromUnitVectors(from.applyQuaternion(world), want);
    const local = world.clone().invert().multiply(r).multiply(world);
    q[f * 3 + j] = local;
    world.multiply(local);
    at[j + 1] = d.at[j + 1].clone().sub(d.at[j]).applyQuaternion(world).add(at[j]);
  }
}

export function layHand(H: Hand, width: number[], lap: boolean, run = false, walk = false, marked = false): Laid {
  const easy = marked && !lap && !run;
  const curl = curls(lap).map((c, f) => (run ? c.map((x, j) => x + (CAPTURED_RUN[f] * CAPTURED_SPLIT[j] - x) * TUNE.runCurl)
    : walk ? c.map((x, j) => x + (CAPTURED_WALK_CURL[f] * CAPTURED_WALK_SPLIT[j] * TUNE.curl * 1.25 - x) * 0.6) : c)).map((c) => (easy ? c.map((x, j) => Math.max(0, x + EASE[j])) : c)), q: Quaternion[] = [], at: Vector3[][] = [0, 1, 2, 3, 4].map(() => []);
  const gap = lap ? TUNE.lapGap : run ? TUNE.gap * 0.3 : TUNE.gap;
  const spread = CAPTURED_SPREAD.map((x) => x * (lap ? 1.5 : 1));
  for (let f = 0; f < 4; f++) finger(H, f, curl[f], spread[f], q, at[f]);
  for (let it = 0; it < 12; it++) {
    for (let f = 0; f < 3; f++) {
      const sep = at[f][2].clone().sub(at[f + 1][2]).dot(H.across);
      const need = Math.max(width[f] + width[f + 1], H.digits[f].at[0].distanceTo(H.digits[f + 1].at[0]) * 0.8) + gap;
      const len = H.digits[f].at[0].distanceTo(H.digits[f].at[2]);
      const step = clamp((need - sep) / len * 0.5, -0.03, 0.03);
      spread[f] += step; spread[f + 1] -= step;
    }
    for (let f = 1; f < 4; f++) spread[f] = Math.min(spread[f], spread[f - 1] + 0.02);
    const m = spread.reduce((x, y) => x + y) / 4;
    for (let f = 0; f < 4; f++) spread[f] = clamp(spread[f] - m, -TUNE.fan, TUNE.fan);
    for (let f = 0; f < 4; f++) finger(H, f, curl[f], spread[f], q, at[f]);
  }
  const t = H.digits[THUMB];
  const thumb = (out: number) => {
    const world = new Quaternion();
    at[THUMB][0] = t.at[0].clone();
    for (let j = 0; j < 3; j++) {
      const [a, c, p] = easy ? THUMB_REST[j] : run ? CAPTURED_THUMB[j].map((x, i) => x + (CAPTURED_RUN_THUMB[j][i] - x) * TUNE.runCurl * 1.5) : CAPTURED_THUMB[j];
      const bendIn = j * TUNE.thumbCurl * (lap ? 0.6 : 1);
      const want = easy ? new Vector3().addScaledVector(H.along, a).addScaledVector(H.across, c + out * (j ? 0.5 : 1)).addScaledVector(H.palm, p).normalize() : new Vector3().addScaledVector(H.along, a).addScaledVector(H.across, c + TUNE.thumbOut + (lap ? TUNE.lapThumb : 0) + out * (j ? 0.5 : 1) - bendIn * 0.6)
        .addScaledVector(H.palm, lap ? (j ? -0.12 : 0.05) : p + TUNE.thumbPalm + bendIn).normalize();
      const from = t.at[j + 1].clone().sub(t.at[j]).normalize();
      if (!j && !run && !lap && !easy) {
        const wide = clamp((from.dot(H.across) - 0.5) * 3, 0, 0.5);
        if (wide > 0) want.lerp(from.clone().addScaledVector(H.palm, -0.2).normalize(), wide).normalize();
      }
      const r = new Quaternion().setFromUnitVectors(from.clone().applyQuaternion(world), want);
      const local = world.clone().invert().multiply(r).multiply(world);
      const turn = 2 * Math.acos(Math.min(1, Math.abs(local.w)));
      const most = THUMB_MOST[j] * 0.6;
      if (turn > most) local.slerp(NONE, 1 - most / turn);
      q[THUMB * 3 + j] = local;
      world.multiply(local);
      at[THUMB][j + 1] = t.at[j + 1].clone().sub(t.at[j]).applyQuaternion(world).add(at[THUMB][j]);
    }
  };
  let out = 0;
  thumb(out);
  if (!run) for (let it = 0; it < 6; it++) {
    const tip = at[THUMB][3], i0 = at[0][0], i1 = at[0][1];
    const u = clamp(tip.clone().sub(i0).dot(H.along) / Math.max(1e-3, i1.clone().sub(i0).dot(H.along)), 0, 1);
    const side = tip.clone().sub(i0.clone().lerp(i1, u)).dot(H.across);
    const need = H.size * (easy ? THUMB_ROOM : TUNE.thumbRoom);
    if (side >= need) break;
    const len = t.at[0].distanceTo(t.at[3]);
    out = Math.min(0.5, out + (need - side) / len);
    thumb(out);
  }
  return { q, at, curl, spread };
}

export function restShare(st: HandShape) {
  let off = 0;
  for (let f = 0; f < 4; f++) {
    const u = closure(f, clamp(st.curl[f] || 0, 0, 1));
    off = Math.max(off, u > 0 ? sm(0.08, 0.35, u) : sm(0.25, 0.7, -u));
  }
  const th = clamp(st.thumb || 0, 0, 1) - REST_THUMB;
  off = Math.max(off, th > 0 ? sm(0.05, 0.25, th) : sm(0.06, 0.18, -th));
  const sp = clamp(st.spread || 0, 0, 1) - REST_SPREAD;
  off = Math.max(off, sp > 0 ? sm(0.06, 0.4, sp) : sm(0.07, 0.12, -sp));
  return 1 - off;
}

const LOOSE = [0.55, 0.62, 0.68, 0.74];
export function looseShare(st: HandShape) {
  const c = st.curl[1] || 0, k = clamp((c - REST_CURL[1]) / (LOOSE[1] - REST_CURL[1]), 0, 1);
  let off = Math.abs((st.thumb || 0) - (REST_THUMB + (0.5 - REST_THUMB) * k));
  for (let f = 0; f < 4; f++) off = Math.max(off, Math.abs((st.curl[f] || 0) - (REST_CURL[f] + (LOOSE[f] - REST_CURL[f]) * k)));
  off = Math.max(off, (st.spread || 0) - REST_SPREAD);
  return 1 - sm(0.06, 0.2, off);
}
