import * as THREE from 'three/webgpu';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const m4 = new THREE.Matrix4(), X = V(), Y = V(), Z = V(), a = V(), b = V(), c = V(), d = V(), e = V(), f = V(), g = V(), h = V();
const qa = Q(), qb = Q(), qc = Q();
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (lo: number, hi: number, v: number) => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };

export function orient(fingers: THREE.Vector3, palm: THREE.Vector3, out: THREE.Quaternion) {
  Z.copy(fingers);
  if (Z.lengthSq() < 1e-10) Z.set(0, 0, -1);
  Z.normalize().negate();
  Y.copy(palm).negate(); Y.addScaledVector(Z, -Y.dot(Z));
  if (Y.lengthSq() < 1e-8) {
    Y.set(0, 1, 0); if (Math.abs(Z.y) > 0.9) Y.set(0, 0, 1);
    Y.addScaledVector(Z, -Y.dot(Z));
  }
  Y.normalize(); X.crossVectors(Y, Z);
  return out.setFromRotationMatrix(m4.makeBasis(X, Y, Z));
}

const m0 = new THREE.Matrix4(), m1 = new THREE.Matrix4();
function frameOf(dir: THREE.Vector3, hint: THREE.Vector3, m: THREE.Matrix4) {
  Z.copy(dir).normalize(); Y.copy(hint).addScaledVector(Z, -hint.dot(Z));
  if (Y.lengthSq() < 1e-10) { Y.set(Z.y, Z.z, Z.x); Y.addScaledVector(Z, -Y.dot(Z)); }
  Y.normalize(); X.crossVectors(Y, Z);
  return m.makeBasis(X, Y, Z);
}
export function align(d0: THREE.Vector3, h0: THREE.Vector3, d1: THREE.Vector3, h1: THREE.Vector3, out: THREE.Quaternion) {
  frameOf(d0, h0, m0).transpose(); frameOf(d1, h1, m1);
  return out.setFromRotationMatrix(m1.multiply(m0));
}

const AHEAD = new THREE.Vector3(0, 0, -1), BACK = new THREE.Vector3(0, 0, 1);
const NEUTRAL = new THREE.Vector3(-Math.cos(0.2), -Math.sin(0.2), 0);

export const LIMIT = { flex: 1.0, extend: 0.95, radial: 0.32, ulnar: 0.5, twist: 1.6 };

export const REACH = { easy: 0.9, most: 0.95, hang: 0.985, least: 0.35, stray: 0.16, grip: 0.26, give: 0.05 };

export const hanging = (d: THREE.Vector3) => smooth(0.6, 0.85, -d.y);

function ease(r: number, knee: number, most: number) {
  if (r <= knee) return r;
  const span = most - knee;
  return knee + span * (1 - Math.exp(-(r - knee) / span));
}

export function clampReach(shoulder: THREE.Vector3, at: THREE.Vector3, full: number, share?: number) {
  h.subVectors(at, shoulder);
  const len = h.length();
  if (len < 1e-5) return at;
  h.multiplyScalar(1 / len);
  const down = share === undefined ? hanging(h) : 0;
  const most = full * (share === undefined ? REACH.easy + (REACH.hang - REACH.easy) * down : clamp(share, REACH.least + 0.1, REACH.hang));
  const r = Math.max(full * REACH.least, ease(len, most - full * (0.06 - 0.04 * down), most));
  return at.copy(shoulder).addScaledVector(h, r);
}

export interface Limb { upper: number; fore: number }

export class Ask {
  at = V(); q = Q();
  grip = V();
  held = 0;
  shoulder = V();
  pole = V();
  rooted = 0;
  axis = V(); bar = V();
  directed = false;
  rest = V();
  tether = 0;
  bend = V();
  right = V(); up = V(); tanX = 0; tanY = 0; loose = 0;
  hand = 1;
}

export class Solved {
  shoulder = V(); elbow = V(); wrist = V();
  upper = Q(); fore = Q();
  hand = Q();
  twist = 0;
  bend = 0;
  side = V(); sign = 0; roll = V(); away = 0;
  reset() { this.side.set(0, 0, 0); this.sign = 0; this.roll.set(0, 0, 0); this.away = 0; }
}

const S = V(), W = V(), E = V(), dir = V(), side = V(), want = V(), hinge = V(), u = V(), l = V(), inner = V(), ideal = V(), anchor = V(), off = V();
const hq = Q(), fq = Q(), tq = Q();
let rolled = 0, stray = 0, hangs = 0;
const home = V();
function leash() {
  h.subVectors(S, home);
  const far = h.length();
  if (far > stray) S.copy(home).addScaledVector(h, stray / far);
}
function follow(most: number, by: number) {
  h.subVectors(W, S);
  const len = h.length();
  if (len > most) S.addScaledVector(h, ((len - most) * by) / len);
  leash();
}

function chain(L: Limb, pole: THREE.Vector3, soft: number, keep: THREE.Vector3) {
  dir.subVectors(W, S);
  let len = dir.length();
  if (len < 1e-5) { dir.set(0, 0, -1); len = 1e-5; } else dir.multiplyScalar(1 / len);
  const full = L.upper + L.fore, most = full * (REACH.most + (REACH.hang - REACH.most) * hangs), least = Math.max(Math.abs(L.upper - L.fore) + 0.05, full * 0.28);
  const r = clamp(len + (ease(len, full * (0.9 + 0.065 * hangs), most - full * 0.01 * (1 - hangs)) - len) * soft, least, most);
  W.copy(S).addScaledVector(dir, r);
  side.copy(pole).addScaledVector(dir, -pole.dot(dir));
  const s = side.length();
  if (s < 0.2) {
    a.copy(keep).addScaledVector(dir, -keep.dot(dir));
    if (a.lengthSq() < 1e-6) { a.set(0.3, -1, 0.2); a.addScaledVector(dir, -a.dot(dir)); if (a.lengthSq() < 1e-6) a.set(1, 0, 0); }
    a.normalize();
    if (s > 1e-5) side.multiplyScalar(1 / s).lerp(a, 1 - s / 0.2); else side.copy(a);
    side.addScaledVector(dir, -side.dot(dir));
  }
  side.normalize();
  const along = (L.upper * L.upper - L.fore * L.fore + r * r) / (2 * r), h = Math.sqrt(Math.max(L.upper * L.upper - along * along, 0));
  E.copy(S).addScaledVector(dir, along).addScaledVector(side, h);
}

const ang = new Float64Array(3);
function angles(fore: THREE.Quaternion, hand: THREE.Quaternion) {
  qa.copy(fore).invert().multiply(hand);
  if (qa.w < 0) qa.set(-qa.x, -qa.y, -qa.z, -qa.w);
  let t = 2 * Math.atan2(qa.z, qa.w);
  if (t > Math.PI) t -= 2 * Math.PI; else if (t < -Math.PI) t += 2 * Math.PI;
  tq.set(0, 0, Math.sin(-t / 2), Math.cos(-t / 2));
  qb.multiplyQuaternions(tq, qa);
  a.copy(AHEAD).applyQuaternion(qb);
  ang[0] = t; ang[1] = Math.atan2(-a.y, -a.z); ang[2] = Math.atan2(a.x, -a.z);
  return ang;
}
function strain(flex: number, dev: number) {
  const x = flex / (flex > 0 ? LIMIT.flex : LIMIT.extend), y = dev / (dev > 0 ? LIMIT.ulnar : LIMIT.radial);
  return Math.sqrt(x * x + y * y);
}

function hold(twist: number, st: number, edge: number) {
  const k = st > edge ? edge / st : 1;
  a.set(Math.tan(ang[2] * k), -Math.tan(ang[1] * k), -1).normalize();
  qc.setFromUnitVectors(AHEAD, a);
  tq.set(0, 0, Math.sin(twist / 2), Math.cos(twist / 2));
  hq.copy(fq).multiply(tq).multiply(qc);
}

function foreFrame() {
  u.subVectors(E, S).normalize(); l.subVectors(W, E).normalize();
  hinge.crossVectors(side, dir).normalize();
  inner.crossVectors(hinge, l);
  align(AHEAD, NEUTRAL, l, inner, fq);
}

function aroundBar(k: Ask, o: Solved, from: THREE.Vector3, rate: number) {
  const ax = k.axis;
  a.copy(k.bar).applyQuaternion(hq);
  const lean = a.dot(ax) + 0.35 * (ax.y - ax.x * 0.6) * (k.bar.x < 0 ? 1 : -1) + o.sign * 0.5;
  o.sign = k.directed || lean >= 0 ? 1 : -1;
  b.copy(ax).multiplyScalar(o.sign);
  c.copy(k.grip).negate(); c.addScaledVector(k.bar, -c.dot(k.bar));
  if (c.lengthSq() < 1e-6) { c.copy(BACK); c.addScaledVector(k.bar, -c.dot(k.bar)); }
  c.normalize();
  d.copy(c).applyQuaternion(hq); d.addScaledVector(ax, -d.dot(ax));
  const asked = d.length();
  if (asked > 1e-4) d.multiplyScalar(1 / asked);
  e.subVectors(from, k.at); e.addScaledVector(ax, -e.dot(ax));
  const nat = e.length();
  if (nat > 1e-4) e.multiplyScalar(1 / nat);
  f.copy(e).multiplyScalar(smooth(0.02, 0.15, nat)).addScaledVector(d, 0.6 * smooth(0.1, 0.5, asked));
  if (f.lengthSq() < 1e-6) f.copy(o.roll.lengthSq() > 0 ? o.roll : d.lengthSq() > 0 ? d : g.set(0, -1, 0));
  f.addScaledVector(ax, -f.dot(ax));
  if (f.lengthSq() < 1e-8) { f.set(ax.y, ax.z, ax.x); f.addScaledVector(ax, -f.dot(ax)); }
  f.normalize();
  if (o.roll.lengthSq() > 0 && rate < 1) { f.lerp(o.roll, 1 - rate); f.addScaledVector(ax, -f.dot(ax)); if (f.lengthSq() < 1e-8) f.copy(e); f.normalize(); }
  o.roll.copy(f);
  align(k.bar, c, b, f, hq);
}

const ahead = V(), out = V(), swung = V();
function outside(k: Ask, p: THREE.Vector3) {
  const z = p.dot(ahead), r = 0.08;
  if (z < -r) return true;
  return Math.abs(p.dot(k.right)) - r > z * k.tanX || Math.abs(p.dot(k.up)) - r > z * k.tanY;
}

export function solve(L: Limb, k: Ask, o: Solved, rate = 1) {
  const full = L.upper + L.fore, rooted = clamp(k.rooted, 0, 1), free = 1 - rooted;
  hq.copy(k.q); anchor.copy(k.at);
  S.lerpVectors(k.rest, k.shoulder, rooted);
  const held = clamp(k.held, 0, 1);
  home.copy(S); stray = REACH.give + (REACH.stray - REACH.give) * free;

  const given = k.pole.lengthSq() > 1e-6;
  want.copy(given ? k.pole : k.bend).normalize();

  if (k.axis.lengthSq() > 0.5) {
    ideal.copy(S).addScaledVector(want, L.upper * (given ? 0.6 : 0.35));
    aroundBar(k, o, ideal, rate);
  } else { o.sign = 0; o.roll.set(0, 0, 0); }

  off.copy(k.grip).applyQuaternion(hq);
  W.subVectors(anchor, off);
  hangs = rooted * (1 - held) * hanging(b.subVectors(W, S).normalize());
  const far = full * (REACH.easy + 0.03 + (REACH.most - REACH.easy - 0.035) * held + (REACH.hang - REACH.easy - 0.03) * hangs);

  if (free > 0) {
    a.copy(BACK).applyQuaternion(hq);
    b.subVectors(S, W);
    const len = b.length();
    if (len > 1e-5) b.multiplyScalar(1 / len); else b.copy(a);
    const give = given || k.axis.lengthSq() > 0.5 ? 0.12 : 0.3;
    if (a.dot(b) > -0.6) b.lerp(a, give).normalize();
    const easy = clamp(len, full * (k.axis.lengthSq() > 0.5 ? 0.8 : 0.68), full * REACH.easy);
    c.copy(W).addScaledVector(b, easy);
    S.lerp(c, free);
    leash();
    if (k.tether > 0) {
      c.subVectors(S, k.shoulder);
      const gap = c.length(), most = 0.08;
      if (gap > most) { c.multiplyScalar(most / gap).add(k.shoulder); S.lerp(c, k.tether); }
      stray += (REACH.grip - stray) * held * smooth(0, 0.3, free);
      follow(far, free + (1 - free) * held);
    } else stray += (REACH.grip - stray) * held * smooth(0, 0.3, free);
  }
  if (rooted > 0) follow(far, rooted);

  a.copy(BACK).applyQuaternion(hq);
  ideal.copy(W).addScaledVector(a, L.fore);
  b.subVectors(W, S).normalize();
  c.subVectors(ideal, S); c.addScaledVector(b, -c.dot(b));
  const say = smooth(0.02, 0.12, c.length());
  c.normalize();
  d.copy(want).addScaledVector(b, -want.dot(b));
  const own = d.length();
  if (own > 1e-4) d.multiplyScalar(1 / own);
  const barred = k.axis.lengthSq() > 0.5;
  const pull = (given ? 0.25 : barred ? 0.2 : 0.45) * say * smooth(-0.9, -0.3, c.dot(d));
  d.lerp(c, own > 0.05 ? pull : say);

  const soft = 1 - held;
  chain(L, d, soft, o.side);
  foreFrame();

  angles(fq, hq);
  let st = strain(ang[1], ang[2]);
  if (st > 0.8 && say > 0) {
    e.copy(side);
    const more = smooth(0.8, 1.4, st) * (given ? 0.5 : barred ? 0.35 : 0.75);
    g.subVectors(ideal, S); g.addScaledVector(dir, -g.dot(dir)).normalize();
    e.lerp(g, more * say);
    W.subVectors(anchor, off);
    chain(L, e, soft, o.side);
    foreFrame();
    angles(fq, hq);
    st = strain(ang[1], ang[2]);
  }
  if (rate < 1 && o.side.lengthSq() > 0) {
    e.copy(o.side).lerp(side, rate);
    W.subVectors(anchor, off);
    chain(L, e, soft, o.side);
    foreFrame();
    angles(fq, hq);
    st = strain(ang[1], ang[2]);
  }
  o.side.copy(side);

  const excess = Math.abs(ang[0]) - 0.9;
  if (excess > 0 && Math.abs(ang[0]) < 2.9) {
    const give = Math.sign(ang[0]) * Math.min(excess * 0.7, 0.75) * (given ? 0.6 : 1);
    fq.multiply(tq.set(0, 0, Math.sin(give / 2), Math.cos(give / 2)));
    rolled = give;
    angles(fq, hq);
  } else rolled = 0;

  const calm = given ? 0 : rooted * (1 - held) * 0.6 * smooth(0.1, 0.35, S.y - W.y) * smooth(0.4, 0.2, S.z - W.z);
  if (calm > 0.01 && k.axis.lengthSq() < 0.5) {
    ang[1] *= 1 - calm; ang[2] *= 1 - calm;
    a.set(Math.tan(clamp(ang[2], -1.4, 1.4)), -Math.tan(clamp(ang[1], -1.4, 1.4)), -1).normalize();
    qc.setFromUnitVectors(AHEAD, a);
    tq.set(0, 0, Math.sin(ang[0] / 2), Math.cos(ang[0] / 2));
    hq.copy(fq).multiply(tq).multiply(qc);
    st = strain(ang[1], ang[2]);
  }

  let twist = ang[0];
  if (Math.abs(twist) > LIMIT.twist || st > 1) {
    if (Math.abs(twist) > 2.4 && Math.abs(o.twist) > 0.5 && twist * o.twist < 0) twist = Math.sign(o.twist) * LIMIT.twist;
    twist = clamp(twist, -LIMIT.twist, LIMIT.twist);
    hold(twist, st, 1);
    if (k.held > 0) {
      for (let pass = 0; pass < 3; pass++) {
        off.copy(k.grip).applyQuaternion(hq);
        W.subVectors(anchor, off);
        follow(far, 1);
        e.copy(side);
        chain(L, e, soft, o.side);
        foreFrame();
        if (rolled) fq.multiply(tq.set(0, 0, Math.sin(rolled / 2), Math.cos(rolled / 2)));
        angles(fq, hq);
        st = strain(ang[1], ang[2]);
        twist = clamp(ang[0], -LIMIT.twist - 0.2, LIMIT.twist + 0.2);
        if (st <= 1.05) break;
        hold(twist, st, 1.02);
      }
      off.copy(k.grip).applyQuaternion(hq);
      W.subVectors(anchor, off);
      follow(far, 1);
      e.copy(side);
      chain(L, e, soft, o.side);
      foreFrame();
      if (rolled) fq.multiply(tq.set(0, 0, Math.sin(rolled / 2), Math.cos(rolled / 2)));
    }
  }

  if (k.tanY > 0) {
    const share = k.loose * free;
    ahead.crossVectors(k.up, k.right).multiplyScalar(k.hand);
    const deep = clamp(E.dot(ahead), 0.1, 0.3);
    out.copy(ahead).multiplyScalar(deep).addScaledVector(k.up, -deep * k.tanY - 0.2); out.x += 0.15;
    out.sub(E).normalize();
    let need = 0;
    if (share > 0.01) for (let i = 0; i <= 8; i++) {
      need = i / 8;
      swung.copy(u).negate().lerp(out, need).normalize();
      if (outside(k, h.copy(E).addScaledVector(swung, L.upper * 0.55))) break;
    }
    need *= share;
    o.away = rate >= 1 || need > o.away ? need : o.away + (need - o.away) * rate;
    if (o.away > 1e-3) {
      u.negate().lerp(out, o.away).normalize().negate();
      S.copy(E).addScaledVector(u, -L.upper);
      swung.crossVectors(u, l);
      if (swung.lengthSq() > 1e-4) hinge.copy(swung).normalize();
    }
  }

  o.shoulder.copy(S); o.elbow.copy(E); o.wrist.copy(W);
  o.fore.copy(fq); o.hand.copy(hq); o.twist = twist;
  inner.crossVectors(hinge, u);
  align(AHEAD, NEUTRAL, u, inner, o.upper);
  if (rolled) o.upper.multiply(tq.set(0, 0, Math.sin(rolled / 2), Math.cos(rolled / 2)));
  o.bend = Math.acos(clamp(u.dot(l), -1, 1));
  return o;
}
