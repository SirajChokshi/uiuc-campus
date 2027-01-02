import * as THREE from 'three/webgpu';
import { compressFinal } from '../../core/slim/compress-final.ts';
import { Backoff, STALLED, watchdog } from '../../core/recovery.ts';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { AssetEntry, Assets } from '../../core/assets.ts';
import { tiersOf } from '../../core/hifi.ts';
import { shedClipFile } from './retarget-files.ts';
import type { Appearance, ModelInfo, RideFit } from './api.ts';
import { offerOuter } from './rendering/outer.ts';
import { tuckSkin } from './animdeform/covered.ts';
import { easeCrotch } from './animdeform/crotch.ts';
import { ALL_CLIPS, GAIT_SPEEDS, GAITS, gaitFor, rideClip, type Clip } from './anims.ts';
import { dropLook, noteLook, spareLevel } from './chain.ts';
import { passengerExit } from './climb/carin/passenger.ts';
import { carVariants } from './climb/carin/variants.ts';
import { keepHands } from './climb/hands/life.ts';
import { readIdles } from './climb/npcidle/clips.ts';
import { bindDetail, jawShare } from './detail/bind.ts';
import { followLegs } from './animdeform/hems.ts';
import { lineCloth } from './animdeform/lining.ts';
import { relabel } from './animdeform/labels.ts';
import { readHeld } from './held.ts';
import { playerLead } from './climb/player/lead.ts';
import { takeFit } from './lanes/mix/fitaway.ts';
import { settleJoints as restoreKnees } from './climb/pose/deform/settled.ts';
import { withHomeClips } from './climb/home/load.ts';
import { jackClips } from './climb/jack/clips.ts';
import { loadedPeople } from './hillclimb/mem-folk.ts';
import { collecting, posed, rebindAway, surface } from './hillclimb/fzdrive-rebind.ts';
import type { LevelImages } from './images.ts';
import { OUTFITS, type Look, type Outfit } from './looks.ts';
import { dresses, seatsOf, setSeats, takesColours, uniformFor, uniformOf } from './kit/cast.ts';
import { displaced, isPrime, kitSeats } from './mix.ts';
import { isTrade, workUniform } from './kit/workwear.ts';
import { Summons, isOnCall, sameCrew } from './oncall.ts';
import { drapeSkirts } from './animdeform/skirts.ts';
import { costed, isKit, readKit, type CrowdKit } from './kit/format.ts';
import { layoutOf, setLayout } from './kit/layout.ts';
import { kitLoader } from './kit/load.ts';
import { Humanoid, retargetClip } from './retarget.ts';
import { centreKnees } from './animdeform/knees.ts';
import { HEAD, HIPS, JAW, NB, NECK, PARENT, Rig, clav, fing, foot, fore, hand, shin, thigh, upper } from './rig.ts';
import { INDOOR } from './climb/indoor/names.ts';
import { seatByShare } from './seating.ts';
import { calmMicro, shadingOn } from './shading.ts';
import { specOf } from './spec.ts';
import { nearMost } from './climb/hair/budget.ts';
import { shareMask } from './climb/player/masks.ts';
import { dressHeroEyes } from './climb/face/hero-eyes.ts';
import { settleFace } from './climb/shade/face-form.ts';
import { tuneLife as tuneFace } from './climb/pose/authored.ts';
import { tuneLife } from './climb/life/tune.ts';
import { dressBody, type Dressing } from './spec-surface.ts';
import { addSurface } from './surface.ts';
import { canTint, readTint, type Tinting } from './tint.ts';
import { heroMask } from './hero-cloth.ts';
import { authoredGender, type Gender } from './gender/index.ts';
import { wantedGender as askedGender, shownBy, wearable, wears } from './identity/gender.ts';
import { bodyOf, declaredBody, reservedBody } from './gender/register.ts';

const ALIASES: Record<string, string[]> = {
  idle: ['idle', 'stand'], walk: ['walk'], run: ['run', 'jog'], jog: ['jog'], walk_brisk: ['walk_brisk'], sprint: ['sprint'], jump: ['jump'], fall: ['fall', 'falling', 'jump_loop'],
  sit: ['sit', 'sitting', 'sit_idle'], sit_ground: ['sit_ground', 'ground_sit', 'sit_floor'], drive: ['drive', 'driving'], ride_stand: ['ride_stand', 'ride_scooter'], punch: ['punch', 'jab', 'attack'],
  punch2: ['punch_jab', 'punch2', 'punch_2', 'cross', 'punch_cross', 'punch_alt'], hit: ['hit', 'hitreact', 'hit_react', 'flinch'], down: ['down', 'death', 'die', 'knockdown'],
  wave: ['wave', 'waving'], talk: ['talk', 'talking'], phone_call: ['phone_call'], phone: ['phone', 'text', 'texting'], cheer: ['cheer', 'celebrate'], cower: ['cower', 'crouch_cower', 'scared'], interact: ['interact', 'use'], drink: ['drink', 'drinking'],
  jump_land: ['jump_land'], car_enter: ['car_enter'], car_exit: ['car_exit'], get_up: ['get_up'],
  idle2: ['idle_look'], idle3: ['idle_weight_shift'], idle4: ['idle_arms_crossed'],
  ...Object.fromEntries(INDOOR.map((n) => [n, [n]])),
};
const GAIT_SPEED: Record<string, number> = { walk: 1.4, walk_brisk: 1.95, jog: 3.1, run: 4.3, sprint: 7.5 };
interface ClipMeta { loop?: boolean; speed_mps?: number; impact_s?: number; takeoff_s?: number; land_s?: number; seat_point?: number[]; start_offset?: number[]; end_offset?: number[]; held?: string; hand?: string }

function retime(c: Clip, from: number, at: number, end: number, to: number, dur: number): Clip {
  return { ...c, dur, frames: Math.round(dur * 40), pose(r, t) {
    const s = t * dur, src = s < to ? from + ((at - from) * s) / to : at + ((end - at) * (s - to)) / (dur - to);
    c.pose(r, src / c.dur);
  } };
}
function adapt(c: Clip, m: ClipMeta): Clip {
  if (c.name.startsWith('punch') && m.impact_s) {
    return retime(c, Math.max(0, m.impact_s - 0.2), m.impact_s, Math.min(c.dur, m.impact_s + 0.5), 0.12, 0.48);
  }
  if (c.name === 'jump' && m.takeoff_s !== undefined && m.land_s) return retime(c, m.takeoff_s, (m.takeoff_s + m.land_s) / 2, m.land_s, (m.land_s - m.takeoff_s) / 2, m.land_s - m.takeoff_s);
  if (c.name === 'interact' || c.name === 'drink') return { ...c, loop: true };
  if (c.name === 'get_up') { const d = Math.min(c.dur, 1.2); return retime(c, 0, c.dur / 2, c.dur, d / 2, d); }
  return c;
}

export async function loadClips(assets: Assets, rig: Rig): Promise<Clip[]> {
  const found = new Map<string, Clip>();
  const rank = (e: AssetEntry) => (e.tags?.includes('core') || /core/.test(e.id) ? 0 : 1);
  const wanted = new Set(Object.values(ALIASES).flat());
  const useful = (e: AssetEntry) => { const names = e.extra?.clips && typeof e.extra.clips === 'object' && !Array.isArray(e.extra.clips) ? Object.keys(e.extra.clips) : []; return !names.length || names.some((n) => wanted.has(n.toLowerCase())); };
  const entries = assets.find('animations').filter(useful).sort((a, b) => rank(a) - rank(b)).slice(0, 6);
  const files = await Promise.all(entries.map((e) => assets.gltf(e.id).then(shedClipFile)));
  entries.forEach((e, i) => {
    const g = files[i]; if (!g) return;
    const h = Humanoid.read(clone(g.scene)); if (!h) return;
    const meta = (e.extra?.clips ?? {}) as Record<string, ClipMeta>;
    const used = new Set<THREE.AnimationClip>();
    for (const c of readIdles(h, g.animations, meta, rig)) found.set(c.name, c);
    for (const [name, names] of Object.entries(ALIASES)) {
      if (found.has(name)) continue;
      const clip = names.map((n) => g.animations.find((c) => c.name.toLowerCase() === n && !used.has(c))).find(Boolean);
      if (!clip) continue;
      used.add(clip);
      const m = meta[clip.name] ?? {}, gait = name in GAIT_SPEED;
      const like = gait ? GAITS.find((c) => c.speed! >= GAIT_SPEED[name]) : ALL_CLIPS.find((c) => c.name === name);
      const c = retargetClip(h, clip, name, { loop: m.loop ?? like?.loop, speed: gait ? m.speed_mps || undefined : undefined }, like, rig);
      if (!c) continue;
      c.held = readHeld(m) ?? (name === 'phone_call' ? { item: 'phone', side: 1 } : like?.held);
      if (name === 'drink') {
        const near = [9, 9];
        for (let i = 0; i <= 20; i++) {
          rig.reset(); c.pose(rig, i / 20); rig.fk();
          const mouth = rig.carry(HEAD, 0, rig.rest[HEAD].y - 0.04, rig.rest[HEAD].z - 0.12);
          for (const s of [0, 1]) near[s] = Math.min(near[s], mouth.distanceTo(rig.at[fing(s)]));
        }
        if (c.held && !m.hand) c.held = { ...c.held, side: near[0] < near[1] ? 0 : 1 };
        if (Math.min(...near) > 0.28) continue;
      }
      if (m.seat_point) {
        const k = h.ratio(rig);
        c.seat = [m.seat_point[1] * k, m.seat_point[2] * k];
      } else if (name === 'ride_stand') c.seat = [0, 0];
      if (like?.door) { const d = m.start_offset ?? m.end_offset, k = h.ratio(rig); c.door = d?.length === 3 ? [d[0] * k, 0, d[2] * k] : like.door; }
      found.set(name, adapt(c, m));
    }
  });
  for (const c of carVariants(entries, files, found, rig)) found.set(c.name, c);
  const passenger = passengerExit(entries, files, found, rig);
  if (passenger) found.set(passenger.name, passenger);
  const bike = libraryBike(assets);
  if (bike) found.set('ride', rideClip(bike));
  await jackClips(assets, found, rig);
  if (!found.size) return ALL_CLIPS;
  const out = ALL_CLIPS.filter((c) => !c.stride).map((c) => found.get(c.name) ?? (c.name === 'punch2' && found.get('punch') ? { ...found.get('punch')!, name: 'punch2' } : c));
  if (found.has('sit_ground')) out.splice(0, out.length, ...out.filter((c) => !/^sit_ground\d/.test(c.name)));
  for (const [n, c] of found) if (!c.stride && !out.some((o) => o.name === n)) out.push(c);
  const authored = [...found.values()].filter((c) => c.stride).sort((a, b) => a.speed! - b.speed!);
  const joints = rig.rest.flatMap((p) => p.toArray()), rest = new Rig(joints);
  (found.get('idle') ?? ALL_CLIPS[0]).pose(rest, 0); rest.local[HIPS].identity();
  rest.local[clav(0)].identity(); rest.local[clav(1)].identity();
  GAIT_SPEEDS.forEach((v, i) => {
    const same = authored.filter((c) => gaitFor(c.speed!).run === gaitFor(v).run);
    if (!same.length) { out.push(GAITS[i]); return; }
    const a = same.findLast((c) => c.speed! <= v) ?? same[0], b = same.find((c) => c.speed! >= v) ?? same[same.length - 1], name = `gait${v}`;
    if (a === b) {
      if (v >= a.speed!) { if (i === 0 || GAIT_SPEEDS[i - 1] < a.speed!) out.push({ ...a, name, speed: v }); return; }
      const stride = a.stride! * Math.pow(v / a.speed!, 0.45), k = stride / a.stride!;
      const stand = [0, 1].map((s) => rig.rest[foot(s)].clone());
      out.push({ name, dur: stride / v, loop: true, speed: v, stride, frames: a.frames, fade: a.fade, pose(r, t) {
        a.pose(r, t); r.fk();
        const z0 = r.root.z, feet = [0, 1].map((s) => ({ p: r.at[foot(s)].clone(), q: r.world[foot(s)].clone() }));
        for (let j = HIPS; j < thigh(0); j++) if (j !== NECK && j !== HEAD) r.local[j].slerp(rest.local[j], (1 - k) * 0.8);
        r.root.set(r.root.x * k, r.root.y * k, r.root.z);
        r.fk();
        for (const s of [0, 1]) {
          const { p, q } = feet[s], up = p.y - stand[s].y;
          p.set(p.x, up > 0 ? stand[s].y + up * (0.5 + 0.5 * k) : p.y, z0 + (p.z - z0) * k);
          r.reach(thigh(s), p, 0.15);
          r.turnTo(foot(s), q.slerp(ID, 1 - k));
        }
        r.fk();
      } });
      return;
    }
    const k = (v - a.speed!) / (b.speed! - a.speed!), stride = a.stride! + (b.stride! - a.stride!) * k, other = new Rig(joints);
    out.push({ name, dur: stride / v, loop: true, speed: v, stride, pose(r, t) {
      a.pose(r, t); b.pose(other, t);
      r.local.forEach((l, j) => l.slerp(other.local[j], k)); r.root.lerp(other.root, k);
    } });
  });
  return withHomeClips(assets, rig, out);
}
const ID = new THREE.Quaternion();

export function libraryBike(assets: Assets): RideFit | null {
  type P = [number, number, number];
  const list = assets.find('vehicles').filter((e) => e.subcategory === 'bike' && e.extra?.anchors);
  const e = list.find((b) => b.extra!.shared === true) ?? list[0];
  const A = e?.extra!.anchors as Record<string, P> | undefined;
  if (!A?.anchor_hand_r || !A.anchor_foot_r || !A.anchor_foot_l) return null;
  const o = A.anchor_seat_driver ?? A.anchor_rider;
  if (!o) return null;
  const rel = (p: P): P => [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
  const l = rel(A.anchor_foot_l), r = rel(A.anchor_foot_r), radius = Math.hypot(r[1] - l[1], r[2] - l[2]) / 2;
  if (radius < 0.08) return { hand: rel(A.anchor_hand_r), foot: r };
  return { hand: rel(A.anchor_hand_r), foot: r, crank: [0, (l[1] + r[1]) / 2, (l[2] + r[2]) / 2], crankRadius: radius };
}

export interface Piece { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial; mask?: THREE.Texture }

export function rebind(g: GLTF, rig: Rig, dress = false, roles?: unknown, face?: unknown, spec?: 'body' | 'crowd', player = false): { pieces: Piece[]; scale: number; top: number } | null {
  const root = clone(g.scene), h = Humanoid.read(root);
  if (!h) return null;
  const k = h.ratio(rig);
  const next = new Map<number, number>();
  for (const s of [0, 1]) { next.set(upper(s), fore(s)); next.set(fore(s), hand(s)); next.set(thigh(s), shin(s)); next.set(shin(s), foot(s)); }

  for (const s of [0, 1]) {
    const palm = new THREE.Vector3(s ? -1 : 1, 0, 0).applyQuaternion(h.A[hand(s)]);
    for (const f of h.fingers[s]) {
      const c = f.children[0]; if (!c) continue;
      root.updateMatrixWorld(true);
      const d = h.pos(c).sub(h.pos(f)).normalize(), ax = d.clone().cross(palm);
      if (ax.lengthSq() < 1e-6) continue;
      const wq = h.quat(f), pq = h.quat(f.parent!);
      f.quaternion.copy(pq.invert().multiply(new THREE.Quaternion().setFromAxisAngle(ax.normalize(), 0.3).multiply(wq)));
    }
  }
  root.updateMatrixWorld(true);

  const mid = (a: THREE.Vector3, b: THREE.Vector3) => a.clone().add(b).multiplyScalar(0.5);
  const hipF = mid(h.restP[thigh(0)], h.restP[thigh(1)]), hipC = mid(rig.rest[thigh(0)], rig.rest[thigh(1)]);
  const M: THREE.Matrix4[] = [], R: THREE.Matrix3[] = [];
  for (let i = 0; i < NB; i++) {
    const src = h.bone[i] ?? h.bone[PARENT[i]]!, inv = h.A[i].clone().invert();
    const here = h.pos(src);
    let m: THREE.Matrix4;
    if (i <= 5 || i === clav(0) || i === clav(1)) m = new THREE.Matrix4().makeTranslation(hipC.x, hipC.y, hipC.z).multiply(new THREE.Matrix4().makeScale(k, k, k)).multiply(new THREE.Matrix4().makeTranslation(-hipF.x, -hipF.y, -hipF.z));
    else {
      let sy = k; const c = next.get(i);
      if (c !== undefined) sy = rig.len(i, c) / Math.max(h.restP[i].distanceTo(h.restP[c]), 1e-3);
      const base = h.bone[i] ? i : PARENT[i];
      m = new THREE.Matrix4().makeTranslation(rig.rest[base].x, rig.rest[base].y, rig.rest[base].z)
        .multiply(new THREE.Matrix4().makeScale(k, sy, k)).multiply(new THREE.Matrix4().makeRotationFromQuaternion(inv))
        .multiply(new THREE.Matrix4().makeTranslation(-here.x, -here.y, -here.z));
    }
    M[i] = m; R[i] = new THREE.Matrix3().getNormalMatrix(m);
  }
  keepHands(root, M);

  const pieces: Piece[] = [], dressing: Dressing[] = [], jaw = h.bone[JAW] ? jawShare(face) : 1;
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const geo = mesh.geometry, P = geo.attributes.position, N = geo.attributes.normal, SI = geo.attributes.skinIndex, SW = geo.attributes.skinWeight;
    if (!P || !N || !SI || !SW) return;
    const map = mesh.skeleton.bones.map((b) => h.owner.get(b) ?? HIPS);
    mesh.skeleton.update();
    const bm = mesh.skeleton.boneMatrices!, toMesh = map.map((_, j) => new THREE.Matrix4().multiplyMatrices(mesh.bindMatrixInverse, boneM(bm, j)).multiply(mesh.bindMatrix).premultiply(mesh.matrixWorld));
    const nmj = toMesh.map((m) => new THREE.Matrix3().getNormalMatrix(m));
    if (collecting(geo, mesh.material, map, toMesh, nmj, M, R, jaw)) return;
    const made = posed(), n = P.count, pos = made?.pos ?? new Float32Array(n * 3), nrm = made?.nrm ?? new Float32Array(n * 3), bones = made?.bones ?? new Float32Array(n * 4), wts = made?.wts ?? new Float32Array(n * 4);
    const v = new THREE.Vector3(), nv = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), acc = new Float32Array(NB), pv = new THREE.Vector3(), pn = new THREE.Vector3();
    for (let i = made ? n : 0; i < n; i++) {
      v.fromBufferAttribute(P, i); nv.fromBufferAttribute(N, i); acc.fill(0);
      pv.set(0, 0, 0); pn.set(0, 0, 0);
      for (let c = 0; c < 4; c++) {
        const w = SW.getComponent(i, c); if (w <= 0) continue;
        const j = SI.getComponent(i, c), bi = map[j];
        pv.addScaledVector(a.copy(v).applyMatrix4(toMesh[j]).applyMatrix4(M[bi]), w);
        pn.addScaledVector(b.copy(nv).applyMatrix3(nmj[j]).applyMatrix3(R[bi]), w);
        acc[bi] += w;
      }
      pv.toArray(pos, i * 3); pn.normalize().toArray(nrm, i * 3);
      if (acc[JAW] > 0) { acc[HEAD] += acc[JAW] * (1 - jaw); acc[JAW] *= jaw; }
      let sum = 0;
      for (let c = 0; c < 4; c++) {
        let best = 0; for (let q = 1; q < NB; q++) if (acc[q] > acc[best]) best = q;
        bones[i * 4 + c] = best; wts[i * 4 + c] = acc[best]; sum += acc[best]; acc[best] = 0;
      }
      if (sum > 0) for (let c = 0; c < 4; c++) wts[i * 4 + c] /= sum; else wts[i * 4] = 1;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    out.setAttribute('aBones', new THREE.BufferAttribute(bones, 4));
    out.setAttribute('aWeights', new THREE.BufferAttribute(wts, 4));
    for (const key of ['uv', 'color']) if (geo.attributes[key]) out.setAttribute(key, geo.attributes[key]);
    out.setIndex(geo.index);
    out.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.9);
    out.boundingBox = new THREE.Box3(new THREE.Vector3(-0.4, 0, -0.3), new THREE.Vector3(0.4, 1.8, 0.3));
    out.userData.shared = true;
    const kit = layoutOf(geo); if (kit) setLayout(out, kit);
    if (dress && !spec) { if (made?.surf) surface(out, made); else addSurface(out, geo, mesh.material as THREE.MeshStandardMaterial, rig); }
    pieces.push({ geometry: out, material: mesh.material as THREE.MeshStandardMaterial });
    if (spec) dressing.push({ geo: out, src: geo, mat: mesh.material as THREE.MeshStandardMaterial });
  });
  if (spec === 'crowd') noteLook(pieces, dressing.map((d) => d.src), rig, roles);
  else if (spec && dressing.length) dressBody(dressing, rig, roles, player);
  drapeSkirts(pieces, rig);
  if (dress) bindDetail(h, rig, M, pieces, face, roles);
  let top = 0;
  const solid = pieces.filter((p) => !(p.material.alphaTest > 0 || p.material.transparent)).map((p) => p.geometry), fitted = takeFit(solid);
  if (!fitted) easeCrotch(solid, rig);
  for (const p of pieces) { const P = p.geometry.attributes.position.array; for (let i = 1; i < P.length; i += 3) if (P[i] > top) top = P[i]; }
  if (!fitted) followLegs(solid, rig);
  if (!fitted) centreKnees(solid, rig);
  restoreKnees(solid);
  return pieces.length ? { pieces, scale: 1 / k, top } : null;
}
const boneM = (bm: Float32Array, j: number) => new THREE.Matrix4().fromArray(bm, j * 16);

export interface Model {
  id: string; role: Outfit; height: number; backpack: boolean; scale: number;
  proxy?: Partial<Look> | null;
  name: string; job: string; female?: boolean; season: string; tags: string[]; roles?: string[]; for?: string;
  common: boolean;
  summons?: Summons;
  retired?: boolean;
  tint: Tinting | null;
  kit?: CrowdKit;
  levels: number[];
  spare?: number;
  far: number;
  lods: Map<number, Piece[]>;
  load(level: number): Promise<Piece[] | null>;
}

export function stature(stated: number, top: number, legs: number) {
  const want = top > 0.5 ? stated / top : legs, d = want / legs;
  return Math.abs(d - 1) < 0.04 || d < 0.6 || d > 1.6 ? legs : want;
}

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export function inSeason(made: string, now: Season) {
  if (/^(winter|cold|snow)$/.test(made)) return now === 'winter';
  if (/^(warm|summer|hot)$/.test(made)) return now !== 'winter';
  if (made === 'spring' || made === 'autumn' || made === 'fall') return now === (made === 'fall' ? 'autumn' : made);
  return true;
}
const ON_DUTY = /driver|pilot|surgeon/;
const norm = (s: string) => s.toLowerCase().trim().replace(/[\s-]+/g, '_');

export const dyeable = (m: Model, a: Appearance, role: Outfit = a.outfit ?? 'student') => (m.summons ? true : m.kit ? takesColours(m.kit, a, role) : canTint(m.tint, a));

const roleOf = (e: AssetEntry): Outfit | null => {
  const named = [e.extra?.role, e.subcategory].find((r) => typeof r === 'string');
  if (typeof named === 'string') return OUTFITS.includes(named as Outfit) ? named as Outfit : (OUTFITS.find((o) => named.includes(o)) ?? (/cop|officer/.test(named) ? 'police' : /faculty|professor|teacher|worker|employee|barista/.test(named) ? 'staff' : /runner|jogger|sport/.test(named) ? 'athlete' : /civil|pedestrian|npc|person|human|adult|man|woman/.test(named) ? 'casual' : null));
  return OUTFITS.find((o) => e.tags?.includes(o)) ?? null;
};

export class Wardrobe {
  models: Model[] = [];
  onCall: Model[] = [];
  reserved: Model[] = [];
  season: Season = 'summer';
  hero: Appearance | null = null;
  images: LevelImages | null = null;
  replaced = new Map<string, string>();
  kitless = false;
  async init(assets: Assets, rig: Rig, limit: number, near: number, season: Season = 'summer') {
    this.season = season;
    const lead = (e: AssetEntry) => playerLead(e, roleOf(e) === 'player');
    const every = assets.find('characters').map(declaredBody).filter((e) => roleOf(e) && /\.(glb|gltf)$/i.test(e.path)).sort((a, b) => lead(a) - lead(b) || (a.id < b.id ? -1 : 1));
    const all = every.filter((e) => !reservedBody(e));
    const str = (v: unknown, d: string) => (typeof v === 'string' && v ? norm(v) : d);
    const worn = (e: AssetEntry) => str(e.extra?.season, (e.tags ?? []).some((t) => /^(winter|snow|puffer|parka|beanie)$/.test(t)) || /(^|_)winter(_|$)/.test(e.id) ? 'winter' : 'any');
    const called = (e: AssetEntry) => !isKit(e) && roleOf(e) !== 'player' && isOnCall(str(e.extra?.occupation, ''));
    const reserve = all.filter((e) => called(e) && inSeason(worn(e), season));
    const kits = new Map<AssetEntry, number>(), found = all.filter((e) => !called(e) && (!isKit(e) || readKit(e)));
    for (const e of found) if (isKit(e) && limit > 3) kits.set(e, Math.min(kitSeats(e, found.filter((o) => roleOf(o) !== 'player')), Math.max(2, limit >> 2)));
    const gone = kits.size ? displaced([...kits.keys()], found, roleOf, (e) => inSeason(worn(e), season)) : new Map<string, AssetEntry>();
    for (const [old, k] of gone) this.replaced.set(old, k.id);
    const kept = found.filter((e) => !gone.has(e.id) && (!isKit(e) || kits.has(e))).map((e) => {
      if (!kits.has(e)) return e;
      const c = costed(e), { tint: _, ...extra } = c.extra ?? {};
      const own = { ...c, extra }; kits.set(own, kits.get(e)!); kits.delete(e);
      return own;
    });
    all.splice(0, all.length, ...kept);
    const fits = (e: AssetEntry) => inSeason(worn(e), season) && !ON_DUTY.test(str(e.extra?.occupation, ''));
    const rank = (e: AssetEntry) => (worn(e) === 'any' ? 1 : 0), feat = (e: AssetEntry) => (isPrime(e) ? -1 : e.extra?.featured === true ? 0 : 1);
    const byRole = OUTFITS.filter((o) => o !== 'player').map((o) => all.filter((e) => roleOf(e) === o && fits(e) && !kits.has(e)).sort((x, y) => feat(x) - feat(y) || rank(x) - rank(y)));
    const players = all.filter((e) => roleOf(e) === 'player' && inSeason(worn(e), season)), common = new Set<AssetEntry>(kits.keys());
    let taken = 0;
    for (const n of kits.values()) taken += n;
    limit = kits.size ? Math.max(kits.size, limit - taken + kits.size) : limit;
    for (const e of seatByShare(byRole.filter((l) => l.length).map((looks) => ({ role: roleOf(looks[0])!, looks })), limit - common.size, (e) => feat(e) <= 0)) common.add(e);
    for (let i = 0; common.size < limit && byRole.some((l) => l[i]); i++) for (const l of byRole) if (l[i] && common.size < limit) common.add(l[i]);
    let shown = all.filter((e) => roleOf(e) !== 'player' || players.includes(e));
    if (shown.length > 64) {
      const order = (e: AssetEntry) => (players.includes(e) || kits.has(e) ? 0 : !inSeason(worn(e), season) ? 4 : feat(e) <= 0 ? 1 - (feat(e) < 0 ? 0.5 : 0) : common.has(e) ? 2 : 3);
      const kept = new Set([...shown].sort((x, y) => order(x) - order(y)).slice(0, 64));
      shown = shown.filter((e) => kept.has(e));
    }
    let booting = true;
    const models = await Promise.all([...shown, ...reserve, ...every.filter(reservedBody)].map(async (e): Promise<Model | null> => {
      const role = roleOf(e)!, levels = tiersOf(e, nearMost(role), 15000, (e.lods?.filter((l) => l.path).map((l) => l.level) ?? [0]).sort((a, b) => a - b));
      if (!levels.length) levels.push(0);
      const pending = new Map<number, Promise<Piece[] | null>>(), lods = new Map<number, Piece[]>(), missed = new Backoff();
      const height = Number(e.extra?.height_m ?? e.scale?.size_m?.[1] ?? 1.72) || 1.72;
      const sex = authoredGender({ gender: e.extra?.gender, sex: e.extra?.sex, id: e.id, name: e.name, tags: e.tags, kit: kits.has(e) ? readKit(e) : null });
      const stated = Number(e.extra?.height_m) > 0, tint = readTint(e), spec = specOf(e) === 1;
      if (spec) calmMicro();
      const m: Model = {
        id: e.id, role, height, scale: 1, tint, levels, lods, spare: spareLevel(e, levels, role === 'player'), name: e.name ?? e.id, job: str(e.extra?.occupation, ''), season: worn(e), tags: e.tags ?? [],
        female: sex ? sex === 'female' : undefined, common: common.has(e), ...(e.extra?.roles !== undefined || e.extra?.for !== undefined ? { roles: bodyOf(e).roles, for: bodyOf(e).for } : {}),
        far: levels.includes(e.extra?.crowd_lod as number) ? e.extra!.crowd_lod as number : levels[levels.length - 1], backpack: e.extra?.backpack === true || !!e.tags?.includes('backpack'),
        load(level) {
          const have = pending.get(level);
          if (have) return have.then((q) => { if (q) lods.set(level, q); return q; });
          let from: THREE.Object3D | null = null;
          if (missed.resting(`${level}`)) return Promise.resolve(null);

          const stop = new AbortController(), calm = booting ? undefined : watchdog(STALLED * 2000 * 2 ** Math.min(missed.count(`${level}`), 3), () => stop.abort());
          let again = false;
          const p: Promise<Piece[] | null> = assets.gltf(e.id, level, booting ? undefined : stop.signal).finally(() => calm?.()).then(async (g) => {
            if (!g) { again = true; return null; }
            from = g.scene;
            try {
              const dress = shadingOn() && level !== m.far, look = spec && shadingOn() ? (level === m.far ? 'crowd' : 'body') : undefined;
              const r = await rebindAway(() => rebind(g, rig, dress, e.extra?.material_roles, e.extra?.face_range, look, role === 'player'), rig, dress && !look); if (r && e.extra?.hero_eyes) dressHeroEyes(r.pieces, e.extra.hero_eyes); if (r && level !== m.spare) { m.scale = stated ? stature(height, r.top, r.scale) : r.scale; }
              if (r && dress && !spec && role !== 'player') relabel(r.pieces.filter((q) => /^(body|character|human|$)/i.test(q.material.name)).map((q) => q.geometry), e.tags ?? [], rig);
              if (role === 'player' && dress && !look) for (const q of r?.pieces ?? []) q.geometry.userData.hero = true;
              if (r && dress && !spec && role !== 'player') tuckSkin(r.pieces.filter((q) => !(q.material.alphaTest > 0 || q.material.transparent)).map((q) => q.geometry), rig);
              if (role === 'player' && look === 'crowd' && r) dropLook(r.pieces);
              if (r && !spec && role !== 'player') lineCloth(r.pieces);
              return await offerOuter(r?.pieces, g.scene, rig, e.extra);
            } catch (err) { console.warn(`characters: cannot use ${e.id}`, err); return null; }
          }).then(async (pieces) => {
            if (pieces) tuneFace(pieces[0].geometry, e.extra?.face_life);
            if (pieces && spec) await settleFace(pieces.map((q) => q.geometry));
            if (pieces) tuneLife(pieces[0].geometry, e);
            const path = pieces && tint?.mask(level), target = pieces?.find((q) => q.material.name === tint?.material) ?? (pieces?.length === 1 ? pieces[0] : undefined);
            const tex = path && target && (await assets.texture(path));
            if (tex && target) {
              const mask = tex.clone(); mask.flipY = false; mask.colorSpace = THREE.NoColorSpace; mask.needsUpdate = true;
              const hero = (target.geometry.userData.hero || (spec && role === 'player' && level !== m.far)) && tint ? await heroMask(mask, target.material, tint, target.geometry.userData.metresPerUv ?? 2.5, () => assets.fetch(path).then((r) => (r.ok ? r.blob() : null))) : null;
              target.mask = hero ? compressFinal(hero) : compressFinal(mask, { mask: 7 });
              if (spec && tint) await shareMask(assets, e, level, pieces!, target, tint, role === 'player' && level !== m.far);
            }
            if (pieces) { lods.set(level, pieces); loadedPeople(from!, pieces); missed.ok(`${level}`); }
            else if (again) { pending.delete(level); missed.fail(`${level}`); }
            from = null;
            return pieces;
          }).catch((err) => { console.warn(`characters: cannot load ${e.id}`, err); pending.delete(level); missed.fail(`${level}`); return null; });
          pending.set(level, p);
          return p;
        },
      };
      const kit = kits.has(e) ? readKit(e) : null;
      if (kit) {
        m.kit = kit; m.backpack = false; m.female = kit.family === 'f'; setSeats(kit, kits.get(e)!);
        const K = kitLoader({ assets, e, m, kit, rig, spec, booting: () => booting, bind: (g, dress, look) => rebind(g, rig, dress, e.extra?.material_roles, e.extra?.face_range, look), scale: (top, k) => (stated ? stature(height, top, k) : k) });
        m.load = K.load;
        if (await m.load(m.far)) return m;
        if (!K.missed.count(`${m.far}`)) return null;
        await new Promise((r) => setTimeout(r, 1000));
        K.missed.ok(`${m.far}`);
        return (await m.load(m.far)) ? m : null;
      }
      if (called(e)) {
        const load = m.load, summons = (m.summons = new Summons(async () => {
          let p = await load(m.far);
          if (!p && missed.count(`${m.far}`)) {
            await new Promise((r) => setTimeout(r, 1000));
            missed.ok(`${m.far}`);
            p = await load(m.far);
          }
          if (!p) this.onCall = this.onCall.filter((o) => o !== m);
          return p;
        }));
        m.load = (level) => summons.call().then((ok) => (ok ? load(level) : null));
        return m;
      }

      const first = e === players[0] ? levels[Math.min(near + (near === 0 && feat(e) <= 0 ? 1 : 0), levels.length - 1)] : m.far;
      if (await m.load(first)) return m;
      if (!missed.count(`${first}`)) return null;
      await new Promise((r) => setTimeout(r, 1000));
      missed.ok(`${first}`);
      return (await m.load(first)) ? m : null;
    }));
    booting = false;
    const apart = new Set(every.filter(reservedBody).map((e) => e.id));
    this.reserved = models.filter((m): m is Model => !!m && apart.has(m.id));
    this.models = models.filter((m): m is Model => !!m && !m.summons && !apart.has(m.id));
    this.onCall = models.filter((m): m is Model => !!m?.summons);
    this.kitless = !kits.size && found.some(isKit);
  }

  list(outfit?: Outfit): ModelInfo[] {
    return (this.onCall.length ? [...this.models, ...this.onCall] : this.models).filter((m) => !outfit || m.role === outfit).map((m) => ({ id: m.id, name: m.name, outfit: m.role, occupation: m.job || undefined,
      sex: shownBy(m) ?? undefined, gender: shownBy(m) ?? undefined, season: m.season, backpack: m.backpack, tintable: !m.summons && (!!m.tint || !!m.kit), ...(m.kit && m.common && { uniforms: Object.keys(m.kit.uniforms) }),
      ...(m.summons && { onCall: true as const }) }));
  }
  streetStaff: ((m: Model) => boolean) | null = null;
  post(jobs: string[], r: number, mixed = false, gender?: Gender): Model | null | undefined {
    const staff = wearable(this.models.filter((m) => m.role === 'staff' && !m.kit && inSeason(m.season, this.season)), gender), kits = this.kits(gender);
    if (!staff.length && !kits.length) return undefined;
    const list = this.fitting(jobs, mixed, gender);
    const street = mixed && this.streetStaff ? list.filter((m) => this.streetStaff!(m)) : [];
    if (street.length && !kits.length) return street[Math.floor(r * street.length) % street.length];
    const own = street.length ? street : list;
    if (own.length && r < 0.55) return own[Math.floor((r / 0.55) * own.length) % own.length];
    if (kits.length) return this.kitStaff(r, own.length ? 0.55 : 0, { gender });
    if (!this.kitless) return null;
    const spare = this.spareStaff({ gender }, jobs);
    return spare.length ? spare[Math.floor(((r * 7919) % 1) * spare.length) % spare.length] : null;
  }
  fitting(jobs: string[], mixed = false, gender?: Gender) {
    const staff = wearable(this.models.filter((m) => m.role === 'staff' && !m.kit && inSeason(m.season, this.season)), gender);
    const fits = (j: string) => staff.filter((m) => m.job === j).concat(staff.filter((m) => m.job !== j && m.tags.includes(j) && !ON_DUTY.test(m.job)));
    return mixed ? [...new Set(jobs.flatMap(fits))] : jobs.map(fits).find((l) => l.length) ?? [];
  }
  spareStaff(a: Appearance, jobs: string[] = []) {
    const staff = wearable(this.models.filter((m) => m.role === 'staff' && !m.kit && inSeason(m.season, this.season) && dyeable(m, a, 'staff')), askedGender(a));
    const fit = staff.filter((m) => jobs.includes(m.job) || jobs.some((j) => m.tags.includes(j) && !ON_DUTY.test(m.job)));
    if (fit.length) return fit;
    const plain = staff.filter((m) => /professor|clerk|receptionist|librarian|office|business/.test(m.job));
    return plain.length ? plain : staff.filter((m) => !ON_DUTY.test(m.job));
  }
  kitStaff(r: number, from = 0, a: Appearance = {}) {
    const all = this.kits(askedGender(a)), ok = all.filter((m) => dyeable(m, a, 'casual')), kits = ok.length ? ok : all;
    return kits[Math.floor(Math.max(0, (r - from) / (1 - from)) * kits.length) % kits.length];
  }
  crew(job: string, gender?: Gender) {
    const want = norm(job), all = wearable(this.onCall, gender), exact = all.filter((m) => m.job === want);
    return exact.length ? exact : all.filter((m) => sameCrew(m.job, want));
  }
  kits(gender?: Gender | null) { return wearable(this.models.filter((m) => m.kit && m.common), gender); }
  named(a: Appearance) { return (a.model && (this.models.find((m) => m.id === a.model) ?? this.onCall.find((m) => m.id === a.model) ?? this.reserved.find((m) => m.id === a.model))) || null; }
  namedFor(a: Appearance) { const m = this.named(a); return m && wears(m, askedGender(a)) ? m : null; }

  choose(a: Appearance, outfit: Outfit, r: number): Model | null {
    if (a.skin) return null;
    if (outfit !== 'staff' || this.namedFor(a)) return this.pick(a, outfit, r);
    const g = askedGender(a), kits = this.kits(g);
    if (!kits.length && !this.kitless) return this.pick(a, outfit, r);
    const job = a.occupation ? norm(a.occupation) : '';
    if (job && kits.length && isTrade(job) && !kits.some((m) => workUniform(m.kit!, job)) && !this.crew(job, g ?? undefined).length
      && !wearable(this.models, g).some((m) => !m.kit && m.role !== 'player' && inSeason(m.season, this.season) && (m.job === job || m.tags.includes(job)))) return this.kitStaff(r, 0, a);
    const m = this.pick(a, outfit, r);
    if (m) return m;
    if (kits.length) return this.kitStaff((r * 7919) % 1, 0, a);
    const spare = this.spareStaff(a, job ? [job] : []);
    return spare.length ? spare[Math.floor(((r * 7919) % 1) * spare.length) % spare.length] : null;
  }
  private pick(a: Appearance, outfit: Outfit, r: number): Model | null {
    const ok = (m: Model) => dyeable(m, a, outfit), dyed = !!(a.shirt || a.pants);
    const g = askedGender(a), named = this.namedFor(a);
    if (named) return ok(named) ? named : null;
    const models = wearable(this.models, g);
    if (outfit === 'player') {
      const list = models.filter((m) => m.role === 'player');
      const first = list[0];
      if (first && !ok(first)) return null;
      return !first || !a.backpack || first.backpack ? first ?? null : list.find((m) => m.backpack && shownBy(m) === shownBy(first)) ?? first;
    }
    if (a.occupation && this.onCall.length) {
      const want = norm(a.occupation), exact = wearable(this.onCall, g).filter((m) => m.job === want);
      const list = !exact.length && g && this.onCall.some((m) => m.job === want) ? this.crew(want, g) : exact;
      if (list.length) return list[Math.floor(r * list.length) % list.length];
    }
    const kits = this.kits(g);
    if (kits.length) {
      const job = a.occupation ? norm(a.occupation) : '';
      const fit = kits.filter((m) => (job ? !!workUniform(m.kit!, job) || (outfit === 'police' && !!uniformFor(m.kit!, 'police'))
        : outfit === 'police' || outfit === 'staff' ? !!uniformOf(m.kit!, a, outfit, 0) : false));
      if (fit.length && (!dyed || (job && fit.some((m) => workUniform(m.kit!, job))))) return fit[Math.floor(r * fit.length) % fit.length];
    }
    if (a.occupation) {
      const want = norm(a.occupation), exact = models.filter((m) => m.job === want && m.role !== 'player' && !m.kit);
      let list = exact.length ? exact : models.filter((m) => m.role !== 'player' && !m.kit && m.tags.includes(want));
      const seasonal = list.filter((m) => inSeason(m.season, this.season));
      list = seasonal;
      if (list.length) { const m = list[Math.floor(r * list.length) % list.length]; return ok(m) ? m : list.find(ok) ?? null; }
    }
    const usual = (o: Outfit) => models.filter((m) => m.common && (m.kit ? dresses(m.kit, o) : m.role === o) && (!dyed || ok(m)));
    let list = usual(outfit);
    if (!list.length && (outfit === 'student' || outfit === 'casual')) list = usual(outfit === 'student' ? 'casual' : 'student');
    if (!list.length) list = models.filter((m) => m.retired && m.role === outfit && ok(m));
    if (!list.length) return null;
    const seasonal = list.filter((m) => /^(winter|cold|snow)$/.test(m.season));
    if (seasonal.length && r < 0.6) list = seasonal;
    let pool = a.backpack === undefined ? list : [...list, ...list.filter((m) => m.kit || m.backpack === a.backpack)];
    if (kits.length) pool = pool.flatMap((m) => (m.kit ? Array<Model>(seatsOf(m.kit)).fill(m) : [m]));
    const each = (outfit === 'staff' || outfit === 'athlete' ? 0.45 : 0.18) * (g ? 2 : 1), p = Math.min(0.85, list.reduce((n, m) => n + seatsOf(m.kit), 0) * each);
    if (outfit === 'police') return pool[Math.floor(r * pool.length) % pool.length];
    const u = seasonal.length && r < 0.6 ? r / 0.6 : r;
    if (u >= p && list !== seasonal) return null;
    return pool[Math.floor((list === seasonal ? u : u / p) * pool.length) % pool.length];
  }
}
