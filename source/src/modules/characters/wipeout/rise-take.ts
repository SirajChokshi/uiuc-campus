import { Quaternion, Vector3 } from 'three/webgpu';
import { CHEST, HEAD, HIPS, NECK, SPINE, type Rig, foot, sx, thigh, toe } from '../rig.ts';
import { Frames, sample, spare, type Pose } from '../tumble/track.ts';
import { GIRTH, LIMBS, UP, bendOf, bump, carryBody, clamp, ease, headingOf, isLeg, lyingOf, mix, place, pointsOf, reflect, trunkOf, type Lying } from './rise-limb.ts';

export interface Entry { at: number; pts: Float64Array; c: Vector3; turn: Quaternion; lying: Lying }

export interface Take {
  name: string;
  frames: Frames;
  dur: number;
  recorded: boolean;
  speed: number;
  phase: number;
  bias: number;
  entries: Entry[];
}

const v = () => new Vector3();
const tmp = v(), pole = v(), goal = v(), qa = new Quaternion(), qb = new Quaternion();

function bake(r: Rig, pose: Pose, n: number, flip = false) {
  const F = new Frames(n);
  for (let f = 0; f <= n; f++) { sample(r, pose, f / n); if (flip) reflect(r); F.set(f, r); }
  return F;
}
const at = (F: Frames, r: Rig, f: number) => { F.get(r, f / F.n); return r.fk(); };

function lineUp(F: Frames, r: Rig, speed: number, ahead?: number) {
  at(F, r, F.n);
  const turn = new Quaternion().setFromAxisAngle(UP, -(ahead ?? headingOf(r)));
  const end = r.at[HIPS].clone().applyQuaternion(turn);
  const keep = !speed && Math.hypot(end.x, end.z) < 0.08 && turn.angleTo(new Quaternion()) < 0.12;
  if (keep) return;
  for (let f = 0; f <= F.n; f++) { at(F, r, f); carryBody(r, turn, -end.x, 0, -end.z); F.set(f, r); }
}

type Meta = Readonly<Record<string, unknown>>;
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

function follow(F: Frames, r: Rig, meta: Meta | undefined, k: number, flip: boolean) {
  const P = meta?.root_path;
  if (!Array.isArray(P) || P.length < 2 || !P.every((p) => Array.isArray(p) && num(p[0]) && num(p[1]) && num(p[2]))) return undefined;
  const m = P.length - 1, sxn = flip ? -1 : 1;
  if (!P.some((p) => Math.abs(p[0]) + Math.abs(p[1]) + Math.abs(p[2]) > 1e-3)) return undefined;
  for (let f = 0; f <= F.n; f++) {
    const x = (f / F.n) * m, i = Math.min(m - 1, Math.floor(x)), u = x - i, A = P[i], B = P[i + 1];
    at(F, r, f);
    carryBody(r, qa.setFromAxisAngle(UP, sxn * mix(A[2], B[2], u)), sxn * mix(A[0], B[0], u) * k, 0, mix(A[1], B[1], u) * k);
    F.set(f, r);
  }
  return sxn * (P[m][2] as number);
}

function stated(meta: Meta | undefined, dur: number, n: number, flip: boolean) {
  const P = meta?.plants as Record<string, unknown> | undefined;
  if (!P || typeof P !== 'object') return undefined;
  const out = [P.l, P.r].map((l) => {
    const on = new Uint8Array(n + 1);
    if (Array.isArray(l)) for (const w of l) if (Array.isArray(w) && num(w[0]) && num(w[1])) for (let f = Math.ceil((w[0] / dur) * n); f <= Math.min(n, Math.floor((w[1] / dur) * n)); f++) if (f >= 0) on[f] = 1;
    return on;
  });
  return flip ? out.reverse() : out;
}

function unspin(F: Frames, r: Rig) {
  const spun = new Float64Array(F.n + 1), was = new Quaternion(), now = new Quaternion(), d = new Quaternion();
  for (let f = 0; f <= F.n; f++) {
    at(F, r, f);
    now.slerpQuaternions(r.world[HIPS], r.world[CHEST], 0.5);
    if (f) {
      d.copy(was).invert().premultiply(now);
      if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
      spun[f] = spun[f - 1] + 2 * Math.atan2(d.y, d.w) * (1 - ease(0.55, 0.75, r.at[HIPS].y));
    }
    was.copy(now);
  }
  const total = Math.abs(spun[F.n]);
  if (total < 0.9) return;
  const share = 1 - 0.45 / total;
  for (let f = 1; f <= F.n; f++) {
    at(F, r, f);
    const h = r.at[HIPS].clone();
    qa.setFromAxisAngle(UP, -spun[f] * share);
    tmp.copy(h).applyQuaternion(qa);
    carryBody(r, qa, h.x - tmp.x, 0, h.z - tmp.z);
    F.set(f, r);
  }
}

function travel(F: Frames, r: Rig, speed: number, dur: number) {
  const n = F.n, dt = dur / n, hips: Vector3[] = [], feet: Vector3[][] = [[], []];
  for (let f = 0; f <= n; f++) { at(F, r, f); hips.push(r.at[HIPS].clone()); for (const s of [0, 1]) feet[s].push(r.at[foot(s)].clone()); }
  const k = Math.max(1, Math.round(n * 0.15)), moved = (hips[n - k].z - hips[n].z) / (k * dt);
  if (moved > speed * 0.4) return;
  const go = new Float64Array(n + 1);
  for (let f = 1; f <= n; f++) {
    const s = feet[0][f].y < feet[1][f].y ? 0 : 1, back = (feet[s][f].z - feet[s][f - 1].z) / dt;
    const ramp = speed * ease(0.45, 1, f / n);
    go[f] = go[f - 1] + dt * (hips[f].y > 0.4 ? clamp(mix(ramp, back, 0.5), 0, speed * 1.3) : 0);
  }
  for (let f = 0; f <= n; f++) { at(F, r, f); r.root.z += go[n] - go[f]; F.set(f, r); }
}

interface Hold { a: number; b: number; x: number; z: number }

function clear(r: Rig) {
  let lo = 0;
  for (const i of [HIPS, SPINE, CHEST, NECK, HEAD, 7, 12, 16, 20]) lo = Math.min(lo, r.at[i].y - GIRTH[i]);
  if (lo < 0) { r.root.y -= lo; r.fk(); }
}

function plant(F: Frames, r: Rig, dur: number, recorded: boolean, until = F.n, told?: Uint8Array[]) {
  const n = F.n, dt = dur / n, N1 = n + 1;
  const E = LIMBS.map(() => [] as Vector3[]), O = LIMBS.map(() => [] as Vector3[]), M = LIMBS.map(() => [] as Vector3[]), T = LIMBS.map(() => [] as Vector3[]);
  const low = new Float64Array(N1);
  for (let f = 0; f <= n; f++) {
    at(F, r, f); clear(r); F.set(f, r);
    low[f] = r.at[CHEST].y;
    LIMBS.forEach((a, l) => { O[l].push(r.at[a].clone()); M[l].push(r.at[a + 1].clone()); E[l].push(r.at[a + 2].clone()); T[l].push(r.at[a + 3].clone()); });
  }
  const step = Math.max(3, Math.round(0.11 / dt)), least = Math.max(2, Math.round(0.06 / dt)), fade = Math.max(2, Math.round(0.1 / dt));
  const fix = LIMBS.map(() => ({ d: Array.from({ length: N1 }, v), w: new Float64Array(N1) }));

  LIMBS.forEach((a, l) => {
    const leg = isLeg(l), e = E[l], reach = (r.len(a, a + 1) + r.len(a + 1, a + 2)) * 0.97;
    const ankle = r.rest[foot(0)].y;
    const pace = (f: number) => { const i = Math.max(0, f - 1), j = Math.min(n, f + 1); return Math.hypot(e[j].x - e[i].x, e[j].z - e[i].z) / ((j - i) * dt); };
    const run = until < n;
    const down = e.map((p, f) => {
      if (f > until) return false;
      if (leg && told?.[l - 2][f] && p.y < 0.25) return true;
      if (leg && run && pace(f) > 1.6) return false;
      if (leg) return p.y < ankle + 0.07 || (p.y < 0.28 && (T[l][f].y < 0.1 || M[l][f].y < 0.16));
      return p.y < (recorded ? 0.24 : 0.1) && low[f] < 0.75;
    });
    const holds: Hold[] = [], drift = leg ? 0.09 : 0.12;
    const fits = (f: number, x: number, z: number, y: number) => tmp.set(x, y, z).distanceTo(O[l][f]) < Math.max(reach, e[f].distanceTo(O[l][f]) + 0.01) + (leg ? 0 : 0.05);
    const rest = (f: number) => (leg ? Math.max(e[f].y, Math.min(ankle, 0.07 + Math.max(0, e[f].y - T[l][f].y - 0.05))) : 0.05);
    for (let f = 0; f <= n;) {
      if (!down[f]) { f++; continue; }
      let g = f;
      while (g < n && down[g + 1]) g++;
      const cut: Hold[] = [];
      const last = g === n && leg;
      if (last) {
        let b = g;
        while (b >= f) {
          let s = b;
          while (s > f && Math.hypot(e[s - 1].x - e[b].x, e[s - 1].z - e[b].z) < drift * 1.3 && fits(s - 1, e[b].x, e[b].z, e[s - 1].y)) s--;
          if (b - s >= least || b === g) cut.unshift({ a: s, b, x: e[b].x, z: e[b].z });
          b = s - step;
        }
      } else {
        let path = 0;
        for (let i = f + 1; i <= g; i++) path += Math.hypot(e[i].x - e[i - 1].x, e[i].z - e[i - 1].z);
        const span = g - f, many = clamp(Math.ceil(path / (drift * 2.2)), 1, Math.max(1, Math.floor((span + step) / (least + step + 1))));
        const each = (span - (many - 1) * step) / many;
        for (let k = 0; k < many; k++) {
          let s = Math.round(f + k * (each + step)), b = k === many - 1 ? g : Math.round(f + k * (each + step) + each);
          if (b - s < least) continue;
          const m = (s + b) >> 1, o = O[l][m];
          let x = e[m].x, z = e[m].z;
          if (!leg) {
            const room = Math.sqrt(Math.max(0, reach * reach * 0.9 - (o.y - 0.05) ** 2)), off = Math.hypot(x - o.x, z - o.z);
            if (off > room && off > 1e-3) { const k2 = Math.max(room / off, 1 - 0.15 / off); x = o.x + (x - o.x) * k2; z = o.z + (z - o.z) * k2; }
          }
          while (b > m && (!fits(b, x, z, rest(b)) || Math.hypot(e[b].x - x, e[b].z - z) > drift * 1.8)) b--;
          while (s < m && (!fits(s, x, z, rest(s)) || Math.hypot(e[s].x - x, e[s].z - z) > drift * 1.8)) s++;
          if (b - s >= least && fits(m, x, z, rest(m))) cut.push({ a: s, b, x, z });
        }
      }
      holds.push(...cut);
      f = g + 1;
    }
    const { d, w } = fix[l];
    for (const h of holds) for (let f = h.a; f <= h.b; f++) {
      d[f].set(h.x - e[f].x, rest(f) - e[f].y, h.z - e[f].z);
      w[f] = 1;
    }
    const off = (f: number) => d[f].clone();
    const joined = (p: Hold | undefined, q2: Hold | undefined) => !!p && !!q2 && (q2.a - p.b <= step * 2.5 || (q2.a - p.b <= step * 5 && down.slice(p.b, q2.a).every(Boolean)));
    holds.forEach((h, i) => {
      const prev = holds[i - 1], A = off(h.a), B = off(h.b);
      if (prev && joined(prev, h)) {
        const P = off(prev.b), far = Math.hypot(h.x - prev.x, h.z - prev.z), lift = clamp(far * 0.4, 0.04, leg ? 0.12 : 0.1);
        for (let f = prev.b + 1; f < h.a; f++) {
          const t = (f - prev.b) / (h.a - prev.b), k = ease(0.1, 0.9, t);
          d[f].set(mix(prev.x, h.x, k) - e[f].x, Math.max(e[f].y, mix(e[prev.b].y + P.y, e[h.a].y + A.y, k) + lift * Math.sqrt(bump(t))) - e[f].y, mix(prev.z, h.z, k) - e[f].z);
          w[f] = 1 - 0.6 * bump(t);
        }
      } else for (let i2 = 1; i2 < fade && h.a - i2 >= 0; i2++) { const k = 1 - ease(0, fade, i2); d[h.a - i2].copy(A).multiplyScalar(k); w[h.a - i2] = k; }
      const next = holds[i + 1];
      if (!joined(h, next)) for (let i2 = 1; i2 < fade && h.b + i2 <= n; i2++) { const k = 1 - ease(0, fade, i2); d[h.b + i2].copy(B).multiplyScalar(k); w[h.b + i2] = k; }
    });
    if (leg && run) {
      const up = new Float64Array(N1);
      for (let f = 0; f <= n; f++) if (w[f] < 0.5) up[f] = 0.1 * ease(1, 3, pace(f)) * (1 - ease(0.12, 0.25, e[f].y)) * (1 - ease(until, n, f));
      for (let f = 0; f <= n; f++) {
        let sum = 0;
        for (let i = -3; i <= 3; i++) sum += up[clamp(f + i, 0, n)] / 7;
        d[f].y += sum * (1 - w[f]);
      }
    }
  });

  for (let f = 0; f <= n; f++) {
    at(F, r, f);
    LIMBS.forEach((a, l) => {
      const { d, w } = fix[l];
      if (d[f].lengthSq() < 1e-8 && w[f] === 0) return;
      goal.copy(r.at[a + 2]).add(d[f]);
      place(r, a, goal, bendOf(r, a, pole));
      if (!isLeg(l) && w[f] > 0 && recorded) flatHand(r, a, l, w[f] * 0.85);
    });
    F.set(f, r);
  }
}

const DOWN = new Vector3(0, -1, 0), fingers = v(), palmN = v(), aim = v(), inward = v();
function flatHand(r: Rig, a: number, s: number, k: number) {
  const h = a + 2;
  fingers.set(0, -1, 0).applyQuaternion(r.world[h]);
  aim.subVectors(r.at[h], r.at[a + 1]); aim.y = 0;
  if (aim.lengthSq() < 0.002) aim.set(fingers.x, 0, fingers.z);
  if (aim.lengthSq() < 1e-4) aim.set(sx(s) * 0.3, 0, -1).applyQuaternion(r.world[CHEST]).setY(0);
  aim.normalize(); aim.y = -0.12; aim.normalize();
  qa.setFromUnitVectors(fingers, aim).multiply(r.world[h]);
  inward.set(-sx(s), 0, 0);
  palmN.copy(inward).applyQuaternion(qa); palmN.addScaledVector(aim, -palmN.dot(aim)).normalize();
  tmp.copy(DOWN).addScaledVector(aim, -DOWN.dot(aim)).normalize();
  const ang = Math.atan2(fingers.crossVectors(palmN, tmp).dot(aim), palmN.dot(tmp));
  qa.premultiply(qb.setFromAxisAngle(aim, ang));
  fingers.subVectors(r.at[h], r.at[a + 1]).normalize();
  r.setWorld(a + 1, qb.setFromAxisAngle(fingers, ang * 0.6 * k).multiply(r.world[a + 1]));
  r.fk1(h);
  r.setWorld(h, qb.copy(r.world[h]).slerp(qa, k));
  r.local[h + 1].slerp(qb.identity(), k * 0.8);
  r.fk1(h + 1);
}

function entriesOf(F: Frames, r: Rig) {
  const out: Entry[] = [];
  for (const t of [0, 0.12, 0.24, 0.36]) {
    F.get(r, t); r.fk();
    const pts = pointsOf(r), c = trunkOf(pts, v());
    if (t > 0 && c.y > 0.62) break;
    out.push({ at: t, pts, c, turn: new Quaternion().slerpQuaternions(r.world[HIPS], r.world[CHEST], 0.5), lying: lyingOf(r) });
  }
  return out;
}

const count = (dur: number) => clamp(Math.round(dur * 36), 24, 60);

function phaseLike(r: Rig, gait: Pose) {
  const g = spare(r), rel = (o: Rig, s: number, out: Vector3) => out.subVectors(o.at[foot(s)], o.at[HIPS]);
  let best = 0, low = Infinity;
  for (let i = 0; i < 32; i++) {
    sample(g, gait, i / 32);
    const c = rel(g, 0, tmp).distanceToSquared(rel(r, 0, goal)) + rel(g, 1, tmp).distanceToSquared(rel(r, 1, goal));
    if (c < low) { low = c; best = i / 32; }
  }
  return best;
}

export function makeTake(like: Rig, name: string, pose: Pose, dur: number, o: { recorded?: boolean; flip?: boolean; speed?: number; phase?: number; bias?: number; meta?: Meta; k?: number; gait?: Pose } = {}): Take {
  const r = spare(like), F = bake(r, pose, count(dur), o.flip), speed = o.speed ?? 0;
  const ahead = follow(F, r, o.meta, o.k ?? 1, !!o.flip);
  if (o.recorded && !speed) unspin(F, r);
  lineUp(F, r, speed, ahead);
  if (speed && ahead === undefined) travel(F, r, speed, dur);
  plant(F, r, dur, !!o.recorded, speed ? Math.floor(F.n * 0.85) : F.n, stated(o.meta, dur, F.n, !!o.flip));
  const phase = speed && o.gait ? phaseLike(at(F, r, F.n), o.gait) : o.phase ?? 0.25;
  return { name, frames: F, dur, recorded: !!o.recorded, speed, phase, bias: o.bias ?? 0, entries: entriesOf(F, r) };
}

export function scramble(like: Rig, name: string, base: Take, gait: Pose, cycle: number, speed: number): Take {
  const r = spare(like), g = spare(like), B = base.frames;
  let cut = Math.floor(B.n * 0.7);
  for (let f = Math.floor(B.n * 0.3); f < B.n * 0.8; f++) if (at(B, r, f).at[HIPS].y > 0.5) { cut = f; break; }
  at(B, r, cut);
  const score = (s: number) => r.at[foot(s)].z + r.at[foot(s)].y * 1.5;
  const push = score(0) < score(1) ? 0 : 1, swing = 1 - push;
  let phase = 0, best = Infinity;
  for (let i = 0; i < 24; i++) {
    sample(g, gait, i / 24);
    const p = g.at[foot(swing)], c = p.z + Math.max(0, p.y - 0.12) * 2;
    if (c < best) { best = c; phase = i / 24; }
  }
  const early = (cut / B.n) * base.dur * 0.75, late = 0.45, dur = early + late, n = count(dur);
  const F = new Frames(n), split = Math.round((n * early) / dur), span = ((n - split) / n) * dur;
  const from = spare(like); at(B, from, cut);
  const hip0 = from.at[HIPS].clone();
  const feet0 = [0, 1].map((s) => from.at[foot(s)].clone()), turn0 = [0, 1].map((s) => from.world[foot(s)].clone());
  const gone = (u: number) => (speed * span * u * u) / 2, total = gone(1);
  const after = Math.min(B.n, cut + Math.round(B.n * 0.25));
  const lean = new Quaternion(), X = new Vector3(1, 0, 0);
  for (let f = 0; f <= split; f++) { B.get(r, ((f / split) * cut) / B.n); F.set(f, r); }
  for (let f = split + 1; f <= n; f++) {
    const u = (f - split) / (n - split);
    B.get(r, mix(cut, after, u) / B.n);
    sample(g, gait, (((phase - ((1 - u) * span * 0.8) / cycle) % 1) + 1) % 1);
    const k = ease(0, 1, u), z = -gone(u);
    r.blend(g, k);
    r.root.x = mix(hip0.x, g.at[HIPS].x, k) - r.rest[HIPS].x;
    r.root.z = mix(hip0.z, g.at[HIPS].z, k) + z - r.rest[HIPS].z;
    r.root.y -= 0.04 * bump(u);
    r.fk();
    const tilt = 0.32 * ease(0, 0.4, u) * (1 - 0.5 * ease(0.5, 1, u));
    lean.setFromAxisAngle(X, -tilt);
    r.turnTo(SPINE, qa.copy(lean).multiply(r.world[SPINE]));
    r.fk();
    r.turnTo(NECK, qa.setFromAxisAngle(X, tilt * 0.5).multiply(r.world[NECK]));
    r.fk();
    for (const s of [0, 1]) {
      const a = thigh(s), end = g.at[foot(s)];
      if (s === push) {
        const off = ease(0.45, 1, u);
        goal.set(mix(feet0[s].x, end.x, off), mix(feet0[s].y + 0.08 * ease(0.1, 0.5, u), end.y, off) + 0.06 * bump(off), mix(feet0[s].z, end.z + z, off));
      } else {
        const t = ease(0.05, 0.95, u);
        goal.set(mix(feet0[s].x, end.x, t), mix(feet0[s].y, end.y, t) + 0.16 * bump(u), mix(feet0[s].z, end.z + z, t));
      }
      bendOf(r, a, pole); pole.z -= 0.6 * bump(u);
      place(r, a, goal, pole);
      if (s === push) {
        qb.setFromAxisAngle(X, -0.7 * ease(0.1, 0.5, u)).multiply(turn0[s]).slerp(r.world[foot(s)], ease(0.4, 0.9, u));
        r.setWorld(foot(s), qb); r.fk1(toe(s));
      }
    }
    F.set(f, r);
  }
  for (let f = 0; f <= n; f++) { at(F, r, f); r.root.z += total; F.set(f, r); }
  F.soften(split - 2, split + 3);
  return { name, frames: F, dur, recorded: false, speed, phase, bias: base.bias, entries: entriesOf(F, r) };
}
