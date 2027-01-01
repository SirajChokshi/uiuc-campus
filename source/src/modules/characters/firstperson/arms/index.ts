import * as THREE from 'three/webgpu';
import { wakeMatrix } from '../../../../core/matrices.ts';
import { GROUP } from '../../../../core/physics.ts';
import { aheadOf } from '../../../../core/prepare-ahead.ts';
import type { Ctx } from '../../../../core/types.ts';
import { dressOf, makeDress, fillBands, cutOf, type Dress } from '../body/dress.ts';
import { cuffEnd } from '../body/cloth/shape.ts';
import { buildSleeve, sleeved } from '../body/sleeve.ts';
import { WEAVE_BYTES } from '../body/weave.ts';
import type { Shape } from '../api.ts';
import type { ArmGoal, Arms, Frame, Hold, Outfit } from '../types.ts';
import { FINGER, LOWER, UPPER, readArm, type ArmAsset } from './asset.ts';
import { B_ELBOW, B_FINGER, B_HAND, B_TWIST, B_UPPER, B_WRIST, PER, TWISTS, share } from './bones.ts';
import { REST, followPitch } from './comfort.ts';
import { Hands, POSE, directed, makeHold, mixPose, shapeIndex } from './hand.ts';
import { Limb3, type Linked } from './link.ts';
import { loadMaps, type Maps } from './maps.ts';
import { buildGeometry, prepareSkin, type Skin } from './mesh.ts';
import { Profile } from './profile.ts';
import { EXTRA, makeShading, type Shading } from './skin.ts';
import { learn } from './surround.ts';
import { Ask, Solved, orient, solve } from './solve.ts';

export { orient };
export { clampGoal, clampToReach } from './comfort.ts';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1), ZAX = new THREE.Vector3(0, 0, 1);
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (lo: number, hi: number, v: number) => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };
const mirrorQ = (q: THREE.Quaternion) => q.set(q.x, -q.y, -q.z, q.w);

const BEND = new THREE.Vector3(0.4, -1, 0.25).normalize();

class Side {
  ask = new Ask(); out = new Solved();
  at = V(); q = Q(); pole = V(); grip = V(); axis = V();
  held = 0; rooted = 0; reach = 0.15; poled = 0;
  pose = new Float32Array(POSE);
  back = 0; wall = 0;
  live = false; tether = 0;
}

const a = V(), b = V(), c = V(), d = V(), e = V(), qa = Q(), qb = Q(), qc = Q(), m4 = new THREE.Matrix4(), m5 = new THREE.Matrix4();
const hold = makeHold(), hold2 = makeHold(), pA = new Float32Array(POSE), pB = new Float32Array(POSE), pC = new Float32Array(POSE);
const ray = { x: 0, y: 0, z: 0 }, way = { x: 0, y: 0, z: 0 };
const jq = [Q(), Q(), Q()], jp = [V(), V(), V()];

export class DrawnArms implements Linked {
  object = new THREE.Group();
  upper: number; fore: number;
  readonly limbs: [Limb3, Limb3] = [new Limb3(), new Limb3()];
  readonly rooted = new Float32Array(2);
  tether = 0;
  readonly girth: [number, number, number];
  readonly hands: Hands;
  readonly skeleton: { asset: ArmAsset; hands: Hands };
  readonly mesh: THREE.Mesh;
  readonly bytes: number;
  readonly asset: ArmAsset;
  private skin: Skin; readonly profile: Profile; private shade: Shading; private maps: Maps;
  private sides = [new Side(), new Side()];
  private world = [new THREE.Matrix4(), new THREE.Matrix4()];
  private holds = new Map<number, Hold>();
  private cut = '';
  private fine: boolean;
  private frameQ = Q(); private invQ = Q();
  private lastCam = new THREE.Matrix4(); private lastBody = new THREE.Matrix4(); private camMove = new THREE.Matrix4(); private bodyMove = new THREE.Matrix4();
  private camTurn = Q(); private bodyTurn = Q();
  private turn = 0;
  private seen = false;

  constructor(asset: ArmAsset, maps: Maps, quality = 'high') {
    this.asset = asset; this.maps = maps;
    this.hands = new Hands(asset);
    this.skeleton = { asset, hands: this.hands };
    this.fore = Math.max(0.15, asset.rest[LOWER].z);
    const up = asset.rest[UPPER].z - this.fore;
    this.upper = up > 0.2 && up < 0.36 ? up : this.fore * 1.05;
    this.profile = new Profile(asset);
    const P = this.profile;
    this.girth = [P.at(0.02, 3), P.at(0.02, 2), (P.at(this.fore * 0.8, 2) + P.at(this.fore * 0.8, 3)) / 2];
    this.skin = prepareSkin(asset, this.profile, this.upper);
    this.fine = quality !== 'low';
    this.shade = makeShading(maps, { morph: !!this.skin.morph, masked: !!asset.mask, metresPerUv: asset.metresPerUv, rich: quality === 'high' || quality === 'ultra', green: asset.green });
    this.mesh = new THREE.Mesh(buildGeometry(this.skin, null), this.shade.material);
    this.mesh.name = 'firstperson-arms'; this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = true;
    this.mesh.matrixAutoUpdate = false;
    this.object.name = 'firstperson-arms'; this.object.add(this.mesh);
    let g = 0;
    for (const k of ['position', 'aBones', 'aMorph0']) g += (this.mesh.geometry.attributes[k] as THREE.InterleavedBufferAttribute | undefined)?.data.array.byteLength ?? 0;
    this.bytes = maps.bytes + g + WEAVE_BYTES + (this.mesh.geometry.index?.array.byteLength ?? 0);
    const d0 = makeDress(); d0.skin.copy(maps.skin); fillBands(d0, d0.cloth); d0.sleeve = 0; d0.cut = cutOf(d0);
    this.dress(d0);
  }

  dress(o: Outfit) {
    if (o.key) restOthers(this);
    this.worn = o.key;
    const d: Dress = dressOf(o), covered = d.own && sleeved(d.sleeve);
    const z = covered ? cuffEnd(d.sleeve, this.upper, this.fore) + 0.03 : 9;
    const under = covered ? Math.round((z + (d.sleeve > 0.75 ? 0.03 : 0.05)) * 100) / 100 : Infinity;
    const cut = covered ? `under${under}` : !sleeved(d.sleeve) || d.own ? '' : d.cut;
    if (cut !== this.cut) {
      this.cut = cut;
      const s = cut && !covered ? buildSleeve(this.profile, d, this.upper, this.fore, this.fine) : null;
      this.cuff = s ? s.end : 9;
      const old = this.mesh.geometry;
      this.mesh.geometry = buildGeometry(this.skin, s, under);
      old.dispose();
    }
    if (covered) this.shade.dress(d, z, d.girth > 0.02 ? d.girth : 0.045, d.sleeve > 0.75 ? (this.girth[0] + this.girth[1]) / 2 : 0);
    else this.shade.dress(d, this.cuff);
  }
  private cuff = 9;
  worn = '';

  hold(side: number, shape: Shape, radius = 0): Hold {
    const i = shapeIndex(shape), r = radius > 0 ? Math.round(radius * 2000) : 0, key = (i * 2 + (side ? 1 : 0)) * 4096 + Math.min(r, 4095);
    let h = this.holds.get(key);
    if (!h) {
      if (this.holds.size > 512) this.holds.clear();
      h = this.hands.hold(i, r / 2000, makeHold());
      if (!side) { h.at.x = -h.at.x; h.axis.x = -h.axis.x; h.normal.x = -h.normal.x; }
      this.holds.set(key, h);
    }
    return h;
  }

  hand(side: number, out: THREE.Matrix4) { return out.copy(this.world[side ? 1 : 0]); }

  pose(f: Frame, goals: readonly [ArmGoal, ArmGoal], shoulders: readonly [THREE.Vector3, THREE.Vector3]) {
    const cam = f.camera, fresh = f.fresh || !this.seen, dt = f.dt;
    this.seen = true;
    const carried = f.view === 'drive' || f.view === 'ride';
    if (carried) { f.toWorld.decompose(a, this.frameQ, b); } else this.frameQ.setFromAxisAngle(UP, f.yaw);
    this.invQ.copy(this.frameQ).invert();

    m5.makeRotationFromQuaternion(this.frameQ).setPosition(f.eye);
    if (carried) m5.copy(f.toWorld);
    if (fresh) { this.camMove.identity(); this.bodyMove.identity(); }
    else { this.camMove.multiplyMatrices(cam.matrixWorld, m4.copy(this.lastCam).invert()); this.bodyMove.multiplyMatrices(m5, m4.copy(this.lastBody).invert()); }
    this.lastCam.copy(cam.matrixWorld); this.lastBody.copy(m5);
    this.camTurn.setFromRotationMatrix(this.camMove); this.bodyTurn.setFromRotationMatrix(this.bodyMove);

    this.turn ^= 1;
    const near = Math.max(cam.near, 0.05);
    for (let s = 0; s < 2; s++) this.one(s, f, goals[s], shoulders[s], fresh, dt, near, carried);

    this.mesh.matrix.makeTranslation(f.eye.x, f.eye.y, f.eye.z);
    this.mesh.matrixWorldNeedsUpdate = true; wakeMatrix(this.mesh);
    this.shade.upload();
    this.shade.follow(f, this.object, this.limbs);
  }

  private toLocal(s: number, v: THREE.Vector3, eye: THREE.Vector3, out: THREE.Vector3) { out.subVectors(v, eye).applyQuaternion(this.invQ); if (!s) out.x = -out.x; return out; }
  private dirLocal(s: number, v: THREE.Vector3, out: THREE.Vector3) { out.copy(v).applyQuaternion(this.invQ); if (!s) out.x = -out.x; return out; }
  private toWorld(s: number, v: THREE.Vector3, eye: THREE.Vector3, out: THREE.Vector3) { out.copy(v); if (!s) out.x = -out.x; return out.applyQuaternion(this.frameQ).add(eye); }
  private qWorld(s: number, q: THREE.Quaternion, out: THREE.Quaternion) { out.copy(q); if (!s) mirrorQ(out); return out.premultiply(this.frameQ); }

  private one(s: number, f: Frame, g: ArmGoal, shoulder: THREE.Vector3, fresh: boolean, dt: number, near: number, carried: boolean) {
    const S = this.sides[s], H = this.hands, k = S.ask, eye = f.eye;
    const i1 = shapeIndex(g.shape), i2 = shapeIndex(g.shape2), mixK = clamp(g.mix || 0, 0, 1), radius = g.radius > 0 ? g.radius : 0;
    H.pose(i1, radius, pA);
    H.hold(i1, radius, hold);
    let reach = H.reach[i1];
    if (mixK > 0 && i2 !== i1) {
      H.pose(i2, radius, pB); mixPose(pC, pA, pB, mixK);
      H.hold(i2, radius, hold2);
      hold.at.lerp(hold2.at, mixK);
      if (mixK > 0.5) hold.axis.copy(hold2.axis);
      reach += (H.reach[i2] - reach) * mixK;
    } else pC.set(pA);
    if (g.digits) pC.set(g.digits); else H.bend(pC, g.curl);
    const held = g.anchor === 'grip' ? 1 : 0;
    if (!s) { hold.at.x = -hold.at.x; hold.axis.x = -hold.axis.x; }
    orient(g.fingers, g.palm, qa);
    const rooted = clamp(g.rooted || 0, 0, 1);
    const jump = fresh || !S.live;
    S.live = true;

    if (!jump) {
      a.copy(S.at).applyMatrix4(this.camMove); b.copy(S.at).applyMatrix4(this.bodyMove);
      S.at.lerpVectors(a, b, S.rooted);
      qb.copy(this.camTurn).slerp(this.bodyTurn, S.rooted);
      S.q.premultiply(qb); S.pole.applyQuaternion(qb);
    }
    const ease = g.ease > 0 ? g.ease : 0, t = jump || ease <= 0 ? 1 : 1 - Math.exp((-2.5 * dt) / ease);
    const tf = jump || ease <= 0 ? 1 : 1 - Math.exp((-2.5 * dt) / Math.max(ease, 0.06));
    if (!held) hold.at.set(0, 0, 0);
    if (t >= 1) { S.at.copy(g.at); S.q.copy(qa); S.grip.copy(hold.at); S.held = held; S.rooted = rooted; S.reach = reach; }
    else {
      a.copy(S.grip).applyQuaternion(S.q); b.copy(hold.at).applyQuaternion(qa);
      c.subVectors(S.at, a); d.subVectors(g.at, b);
      c.lerp(d, t);
      S.q.slerp(qa, t); S.grip.lerp(hold.at, t);
      S.at.copy(S.grip).applyQuaternion(S.q).add(c);
      S.held += (held - S.held) * t; S.rooted += (rooted - S.rooted) * t; S.reach += (reach - S.reach) * t;
    }
    const poled = g.elbow.lengthSq() > 1e-8 ? 1 : 0;
    if (poled) { e.copy(g.elbow).normalize(); if (jump || S.poled < 0.01) S.pole.copy(e); else S.pole.lerp(e, t); }
    S.poled = jump ? poled : S.poled + (poled - S.poled) * Math.max(t, 1 - Math.exp(-12 * dt));
    mixPose(S.pose, S.pose, pC, tf);
    this.rooted[s] = S.rooted;

    a.copy(S.at);
    this.clear(s, f, S, a, jump, dt, carried);
    this.offLens(f, S, a, near);

    this.toLocal(s, a, eye, k.at);
    k.q.multiplyQuaternions(this.invQ, S.q); if (!s) mirrorQ(k.q);
    k.grip.copy(S.grip); if (!s) k.grip.x = -k.grip.x;
    k.held = carried ? 1 : S.held; k.rooted = S.rooted;
    S.tether = jump ? this.tether : S.tether + (this.tether - S.tether) * (1 - Math.exp(-dt * 6));
    k.tether = S.tether;
    this.toLocal(s, shoulder, eye, k.shoulder);
    if (held && g.axis.lengthSq() > 1e-8) { this.dirLocal(s, g.axis, k.axis).normalize(); k.bar.copy(hold.axis); if (!s) k.bar.x = -k.bar.x; k.directed = directed(mixK > 0.5 ? i2 : i1); } else k.axis.set(0, 0, 0);

    const pitch = carried ? 0 : f.pitch;
    qb.setFromAxisAngle(e.set(1, 0, 0), followPitch(pitch));
    k.rest.copy(REST).applyQuaternion(qb);
    k.bend.copy(BEND).applyQuaternion(qb);
    if (S.poled > 0.01) { this.dirLocal(s, S.pole, k.pole).normalize(); if (S.poled < 0.99) k.pole.lerp(k.bend, 1 - S.poled); } else k.pole.set(0, 0, 0);

    const m = f.camera.matrixWorld.elements;
    this.dirLocal(s, e.set(m[0], m[1], m[2]), k.right); this.dirLocal(s, e.set(m[4], m[5], m[6]), k.up);
    k.tanY = Math.tan((f.camera.fov * Math.PI) / 360); k.tanX = k.tanY * f.camera.aspect;
    k.loose = 1 - S.tether; k.hand = s ? 1 : -1;

    if (jump) S.out.reset();
    const rate = jump ? 1 : 1 - Math.exp(-dt * (ease <= 0 ? 40 : 18));
    solve(this, k, S.out, rate);
    this.write(s, eye);
  }

  private clear(s: number, f: Frame, S: Side, at: THREE.Vector3, jump: boolean, dt: number, carried: boolean) {
    const ph = f.ctx?.physics;
    if (carried || f.view === 'scene' || f.player?.vehicle) { S.back = S.wall = 0; return; }
    b.subVectors(at, f.eye);
    const len = b.length();
    if (len < 1e-3) return;
    b.multiplyScalar(1 / len);
    const margin = S.reach * 0.75 * (1 - S.held * S.rooted) + 0.03;
    if (jump || this.turn === s) {
      let room = Infinity;
      const told = f.feed?.clearance;
      if (told !== undefined && told >= 0) {
        c.set(0, 0, -1).transformDirection(f.camera.matrixWorld);
        const flat = Math.hypot(c.x, c.z);
        if (flat > 1e-3 && c.y < -0.5) { const q = Math.sqrt(0.75) / flat; c.set(c.x * q, -0.5, c.z * q); }
        const along = b.dot(c);
        if (along > 0.2 && told < 2.99) room = told / along;
      } else if (ph) {
        ray.x = f.eye.x; ray.y = f.eye.y; ray.z = f.eye.z; way.x = b.x; way.y = b.y; way.z = b.z;
        const hit = ph.raycast(ray, way, len + margin + 0.05, GROUP.static | GROUP.prop);
        if (hit && hit.dist > 0.02) room = hit.dist;
      }
      S.wall = room < len + margin ? Math.min(len + margin - room, Math.max(0, len - 0.16)) : 0;
    }
    S.back = jump ? S.wall : S.back + (S.wall - S.back) * (1 - Math.exp(-dt * (S.wall > S.back ? 25 : 10)));
    if (S.back > 1e-4) {
      at.addScaledVector(b, -S.back);
      at.y -= S.back * 0.35 * (1 - S.held);
    }
  }

  private offLens(f: Frame, S: Side, at: THREE.Vector3, near: number) {
    const m = f.camera.matrixWorld.elements;
    c.set(-m[8], -m[9], -m[10]);
    d.set(0, 0, -S.reach * 0.8).applyQuaternion(S.q);
    e.copy(S.grip).applyQuaternion(S.q);
    b.subVectors(at, e).sub(f.eye);
    const w = b.dot(c), tip = w + d.dot(c), least = near + 0.07;
    const cam = f.camera, tanY = Math.tan((cam.fov * Math.PI) / 360), tanX = tanY * cam.aspect;
    const x = b.x * m[0] + b.y * m[1] + b.z * m[2], y = b.x * m[4] + b.y * m[5] + b.z * m[6];
    const depth = Math.max(w, tip);
    if (depth < -0.05) return;
    const inside = 1 - smooth(1, 1.6, Math.max(Math.abs(x) / (Math.max(depth, near) * tanX + 0.08), Math.abs(y) / (Math.max(depth, near) * tanY + 0.08)));
    const need = Math.max(least - w, near + 0.04 - tip);
    if (need > 0 && inside > 0) at.addScaledVector(c, need * inside);
  }

  private bone(s: number, i: number, q: THREE.Quaternion, at: THREE.Vector3, rest: THREE.Vector3) {
    const T = this.shade.table, o = (s * PER + i) * 8;
    qc.copy(q); if (!s) mirrorQ(qc);
    qc.premultiply(this.frameQ);
    a.set(s ? rest.x : -rest.x, rest.y, rest.z).applyQuaternion(qc);
    b.copy(at); if (!s) b.x = -b.x;
    b.applyQuaternion(this.frameQ).sub(a);
    T[o] = qc.x; T[o + 1] = qc.y; T[o + 2] = qc.z; T[o + 3] = qc.w; T[o + 4] = b.x; T[o + 5] = b.y; T[o + 6] = b.z; T[o + 7] = 1;
  }

  private write(s: number, eye: THREE.Vector3) {
    const S = this.sides[s], o = S.out, R = this.asset.rest, L = this.limbs[s];
    const zero = d.set(0, 0, 0);
    this.bone(s, B_UPPER, o.upper, o.elbow, R[LOWER]);
    qa.slerpQuaternions(o.upper, o.fore, 0.5);
    this.bone(s, B_ELBOW, qa, o.elbow, R[LOWER]);
    for (let i = 0; i < TWISTS; i++) {
      qa.setFromAxisAngle(ZAX, o.twist * share(i)).premultiply(o.fore);
      c.lerpVectors(o.elbow, o.wrist, share(i));
      e.set(0, 0, R[LOWER].z * (1 - share(i)));
      this.bone(s, B_TWIST + i, qa, c, e);
      if (i === TWISTS - 1) qb.copy(qa);
    }
    qa.slerpQuaternions(qb, o.hand, 0.5);
    this.bone(s, B_WRIST, qa, o.wrist, zero);
    this.bone(s, B_HAND, o.hand, o.wrist, zero);
    for (let f = 0; f < 5; f++) for (let j = 0; j < 3; j++) {
      const n = f * 3 + j, r = R[FINGER + n], pq = j ? jq[j - 1] : o.hand, pp = j ? jp[j - 1] : o.wrist;
      jp[j].copy(r); if (j) jp[j].sub(R[FINGER + n - 1]);
      jp[j].applyQuaternion(pq).add(pp);
      jq[j].fromArray(S.pose, n * 4).premultiply(pq);
      this.bone(s, B_FINGER + n, jq[j], jp[j], r);
    }
    const T = this.shade.table, x = (EXTRA + s) * 4;
    T[x] = S.pose[60]; T[x + 1] = S.pose[61]; T[x + 2] = clamp(o.bend / 1.8, 0, 1);

    this.toWorld(s, o.shoulder, eye, L.shoulder); this.toWorld(s, o.elbow, eye, L.elbow); this.toWorld(s, o.wrist, eye, L.wrist);
    this.qWorld(s, o.upper, L.upper); this.qWorld(s, o.fore, L.fore); this.qWorld(s, o.hand, L.hand);
    L.twist = s ? o.twist : -o.twist;
    this.world[s].compose(L.wrist, L.hand, ONE);
  }

  dispose() {
    this.object.removeFromParent();
    this.mesh.geometry.dispose(); this.shade.dispose();
    this.maps.color.dispose(); this.maps.normal.dispose(); this.maps.orm.dispose();
  }
  rest() { this.mesh.geometry.dispose(); this.maps.color.dispose(); this.maps.normal.dispose(); this.maps.orm.dispose(); }
}

const made: (DrawnArms | undefined)[] = [];
export function dressAhead(o: Outfit) { const a = made[+o.female]; if (a && a.worn !== o.key) a.dress(o); }

function restOthers(keep: Arms) { for (const m of made) if (m && m !== keep) m.rest(); }

export const loadedArms = (female: boolean): DrawnArms | undefined => made[+female];

export async function loadArms(ctx: Ctx, female: boolean): Promise<Arms> {
  const id = `prop_fp_arm_${female ? 'f' : 'm'}`, owned = !!ctx.assets.owned;
  const g = await (owned ? ctx.assets.owned(id) : ctx.assets.gltf(id));
  if (!g) throw new Error(`${id} is missing`);
  const asset = readArm(g);
  const maps = await loadMaps(asset, ctx.renderer, ctx.config.quality);
  if (owned) for (const t of [asset.material.map, asset.material.normalMap, asset.material.roughnessMap, asset.material.aoMap]) (t?.image as ImageBitmap | undefined)?.close?.();
  learn(ctx);
  const arms = new DrawnArms(asset, maps, ctx.config.quality);
  made[+female] = arms;
  if (!ctx.config.capture) {
    aheadOf(ctx.renderer)?.prepare({ roots: [arms.object], passes: ['view'], seconds: 5 });
    try { for (const t of [maps.color, maps.normal, maps.orm]) ctx.renderer.initTexture?.(t); } catch {   }
  }
  return arms;
}
