import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { tailorSwings, type Motion } from '../../characters/animseat/swingover.ts';
import { addBend, bump, clamp, damp, ease, mix } from '../../characters/motionfx/pose.ts';
import { CHEST, HEAD, HIPS, NB, NECK, SPINE, thigh } from '../../characters/rig.ts';
import { grabFirst } from './grab.ts';
import { styleOf, type Style } from './styles.ts';

type Spot = Motion['moves'][0][0]['from'];
type Foot = Motion['feet'][0];

export const FREE = 0.42;
const HURRY_WALK = 1.3, HURRY = 1.6, HURRY_OFF = 1.35;

const K = [0, 1, 2, 3, 4].map(() => new Vector3());
const back = new Matrix4(), rot = new Matrix4(), left = new Vector3(), moved = new Vector3();
const q = new Quaternion(), X = new Vector3(1, 0, 0), aim = new Vector3();
const flat = (a: Vector3, b: Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
const glide = (x: number) => { const t = clamp(x); return mix(t, t * t * (3 - 2 * t), 0.6); };

function spline(t: number, out: Vector3) {
  const n = K.length - 1, x = clamp(t) * n, i = Math.min(n - 1, Math.floor(x)), f = x - i;
  const p0 = K[Math.max(i - 1, 0)], p1 = K[i], p2 = K[i + 1], p3 = K[Math.min(i + 2, n)], f2 = f * f, f3 = f2 * f;
  const c = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f2 + (3 * b - a - 3 * c + d) * f3);
  return out.set(c(p0.x, p1.x, p2.x, p3.x), c(p0.y, p1.y, p2.y, p3.y), c(p0.z, p1.z, p2.z, p3.z));
}

export function crossing(S: Style, out: number, A: Vector3, Z: Vector3, c: number, to: Vector3) {
  const [y, z] = S.gap, side = S.half + 0.12;
  K[0].copy(A); K[4].copy(Z);
  K[2].set(0, y, z);
  K[1].set(out * Math.max(side, Math.min(A.x * out, 0.42) * 0.8), y - 0.1, mix(A.z, z, 0.65));
  K[3].set(-out * Math.max(side * 0.85, Z.x * -out), Math.max(y - 0.1, Z.y + 0.06), mix(z, Z.z, 0.5));
  return spline(glide(c), to);
}

export function tailor(M: Motion) {
  if (grabFirst(M)) return;
  const S = styleOf(M.ride.model);
  if (!S) return;
  M.kind = S.how; M.span = S.span;
  M.dip = (u) => Math.asin(S.dip * Math.sin(Math.PI * u)) / Math.PI;
  const over = S.how === 'over';
  const planOn = M.planOn.bind(M), planOff = M.planOff.bind(M), hips = M.hips.bind(M), grip = M.gripAt.bind(M), advance = M.advance.bind(M), pose = M.pose.bind(M), swing = M.cross.bind(M);
  let drop = 0, dt = 0, fresh = true, set: Vector3 | null = null;

  const stand = () => {
    M.B.x = M.out * S.stand[0]; M.B.z = S.stand[1];
    M.via.lerpVectors(M.G, M.B, 0.5);
    if (Math.abs(M.G.x) < 0.5 && Math.abs(M.G.z - M.B.z) > 0.6) M.via.x = M.out * Math.max(0.8, Math.abs(M.G.x));
  };

  M.planOn = () => {
    stand();
    planOn();
    const span = M.c1 - M.c0, L = M.moves[M.far], N = M.moves[M.near], cross = L[L.length - 1];
    for (let s = 0; s < 2; s++) {
      const first = M.moves[s][0], at = M.from.ends[s + 2].at;
      if (!first) continue;
      const air = at.y - M.ankle - M.floor;
      if (air > 0.06) first.t0 = Math.min(first.t0, 0.02);
      else if (first.t0 > 0.1 && flat(at, M.G) > 0.3) first.t0 = Math.min(first.t0, 0.06);
    }
    for (const list of [L, N]) for (let i = 0; i < list.length; i++) {
      const m = list[i], want = flat(m.from.at, m.to.at) / 5.5;
      if (m.t1 - m.t0 < want) m.t0 = Math.max(i ? list[i - 1].t1 : 0, m.t1 - want);
    }
    cross.t0 = Math.max(L.length > 1 ? L[L.length - 2].t1 : 0, Math.min(cross.t0, M.c0 + span * 0.04));
    cross.t1 = Math.max(cross.t1, M.c0 + span * 0.88);
  };

  M.planOff = () => {
    stand();
    planOff();
    if (M.short) return;
    if (M.moves[M.far][0]) M.moves[M.far][0].t0 = 0;
  };

  M.advance = (d: number, hurry: boolean) => {
    if (d <= 0 || !M.planned) { advance(d, hurry); return; }
    dt = d;
    M.age += d;
    const walking = !M.off && M.t < M.c0;
    M.pace += ((hurry ? (walking ? HURRY_WALK : M.off ? HURRY_OFF : HURRY) : 1) - M.pace) * damp(10, d);
    M.t = Math.min(M.T, M.t + d * M.pace);
    if (M.off && hurry) M.going = true;
    if (M.going) M.free = Math.min(1, M.free + d / FREE);
  };

  M.settleDrop = (want: number) => {
    if (fresh) { drop = want; fresh = false; }
    else drop += clamp((want - drop) * damp(14, dt), -0.5 * dt, 0.5 * dt);
    dt = 0;
    return drop;
  };

  M.hips = (o: Vector3) => {
    if (M.short) return hips(o);
    const k = M.near01, u = M.u, H = M.sat.hip;
    M.path(k, o);
    if (M.off) { const f = 1 - k; o.x += (M.to.hip.x - M.aim.x) * f; o.y += (M.to.hip.y - M.aim.y) * f; o.z += (M.to.hip.z - M.aim.z) * f; }
    const a = ease(S.across[0], S.across[1], u), r = ease(S.rise[0], S.rise[1], u);
    o.x = mix(o.x, H.x, a); o.z = mix(o.z, H.z, a); o.y = mix(o.y, H.y, r);
    o.y += -0.02 * bump(0, 0.1, 0.1, 0.25, u) + S.lift * bump(0.1, 0.4, 0.55, 0.9, u) - 0.02 * bump(0.78, 0.9, 0.9, 1, u);
    o.y -= 0.03 * Math.sin(Math.PI * k) * ease(0.2, 1, flat(M.G, M.B));
    return o;
  };

  M.bend = (W, u) => {
    if (M.short) return;
    const s = bump(0.05, 0.35, 0.55, 0.95, u), out = M.out;
    addBend(W, HIPS, S.fold * 0.4 * s, out * S.open * s, out * 0.08 * s);
    addBend(W, SPINE, S.fold * 0.4 * s, -out * S.open * 0.5 * s, -out * 0.05 * s);
    addBend(W, CHEST, S.fold * 0.2 * s, -out * S.open * 0.3 * s);
    addBend(W, NECK, -S.fold * 0.4 * s); addBend(W, HEAD, -S.fold * 0.3 * s);
  };

  M.gripAt = (s: number) => {
    if (M.short || !M.off) return grip(s);
    return s === M.near ? ease(0.15, 0.8, M.u) : ease(0.3, 1, M.u);
  };

  M.cross = (s: number, A: Spot, Z: Spot, c: number, st: Foot) => {
    const sock = M.W.at[thigh(s)], inn = -M.out, L = M.leg, arc = Math.sin(Math.PI * c), g = glide(c);
    if (over) {
      swing(s, A, Z, c, st);
      const w = bump(0.05, 0.45, 0.55, 0.95, c);
      st.at.y += S.gap[0] * w; st.at.z += S.gap[1] * w;
      st.at.x += (c < 0.5 ? M.out : inn) * S.half * Math.sin(2 * Math.PI * c) ** 2;
      aim.subVectors(st.at, sock);
      if (aim.length() > L * 0.97 && w > 0) st.at.copy(aim.setLength(mix(aim.length(), L * 0.97, w))).add(sock);
      return;
    }
    crossing(S, M.out, A.at, Z.at, c, st.at);
    aim.subVectors(st.at, sock);
    const most = mix(Math.max(L, aim.length()), L * 0.97, ease(0, 0.3, arc));
    if (aim.length() > most) st.at.copy(aim.setLength(most)).add(sock);
    st.at.y = Math.max(st.at.y, Math.min(A.at.y, Z.at.y));
    st.pole.set(inn * 0.5, S.knee, -0.85).normalize();
    st.air = ease(0, 0.6, arc);
    st.turn.slerpQuaternions(A.turn, Z.turn, g);
    st.turn.multiply(q.setFromAxisAngle(X, -0.25 * arc));
  };

  M.pose = (R, a, data, yaw) => {
    if (!M.going || !M.planned) { pose(R, a, data, yaw); return; }
    const free = M.free;
    M.free = 0; pose(R, a, data, yaw); M.free = free;
    back.makeScale(a.size, a.size, a.size).setPosition(0, a.pivot * (1 - a.size), 0).premultiply(rot.makeRotationY(yaw)).premultiply(M.body.matrixWorld).premultiply(M.inv).invert();
    q.setFromRotationMatrix(rot.extractRotation(back));
    const L = M.live, k = glide(free);
    set ??= M.t < 0.1 ? M.aim.clone() : L.hip.clone();
    moved.subVectors(L.hip, set).setY(0);
    left.copy(R.root).add(R.rest[HIPS]).applyMatrix4(rot.copy(back).invert()).addScaledVector(moved, M.near01).lerp(L.hip, k);
    R.root.copy(left).applyMatrix4(back).sub(R.rest[HIPS]);
    R.local[HIPS].slerp(q.multiply(L.hipQ), k);
    for (let i = 1; i < NB; i++) R.local[i].slerp(L.rig.local[i], k);
    R.fk();
  };
}

export const fitMounts = () => tailorSwings(tailor);
