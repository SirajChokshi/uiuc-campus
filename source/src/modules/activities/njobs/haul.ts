import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { FxKind } from '../../fx/api.ts';
import { dist } from '../graph.ts';
import { BAD, GOOD, WARN, type Bar } from '../packs/jobs/panel.ts';
import { local } from '../packs/jobs/roads.ts';
import { clamp, type CargoKind, type Load } from '../packs/jobs/rules.ts';
import type { Shift } from '../packs/jobs/shift.ts';
import { kit } from '../plan.ts';
import { patchGap, patchHarm, Streak } from './haulrules.ts';
import { Roadworks } from '../play-world/gigs/roadworks.ts';

interface Host extends Shift<unknown> { load: Load | null; phase: string; wait: number; leg: { cargo: CargoKind; name: string }; bed: THREE.Group; squash: number }
interface Patch { at: XZ; yaw: number; o: THREE.Object3D; hit: boolean; hurt?: boolean }

const HALF_W = 1.7, HALF_L = 3;
const WARNS = ['Rough road ahead! Go round or take it slow.', 'Potholes! Swerve gently or crawl over them.', 'Roadworks coming up. Mind my stuff!'];
const PRAISE = ['Smooth as butter.', 'Now this is professional.', 'I could nap back here.', 'Silky driving!'];
const REACT: Record<string, [FxKind, string]> = { fishtank: ['splash', '#7fc8ff'], cake: ['confetti', '#ffd1e0'], bookshelf: ['confetti', '#f4ecd8'], dishes: ['debris', '#f2f2f2'], tv: ['sparks', '#9fd0ff'], dresser: ['debris', '#9a6a40'] };

type G = THREE.BufferGeometry;
function paint(g: G, hex: number) {
  const n = g.index ? g.toNonIndexed() : g, c = new THREE.Color(hex), col = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < col.length; i += 3) c.toArray(col, i);
  n.setAttribute('color', new THREE.BufferAttribute(col, 3)); n.deleteAttribute('uv');
  return n;
}
let geo: G | undefined, mat: THREE.MeshStandardNodeMaterial | undefined;
export function patchMesh(shadows: boolean) {
  if (!geo) {
    const parts: G[] = [paint(new THREE.BoxGeometry(HALF_W * 2, 0.04, HALF_L * 2).translate(0, 0.03, 0), 0x4a4038)];
    for (let i = 0; i < 16; i++) {
      const x = (((i * 37) % 11) / 11 - 0.5) * HALF_W * 1.7, z = (((i * 53) % 13) / 13 - 0.5) * HALF_L * 1.8;
      parts.push(paint(new THREE.CylinderGeometry(0.35 + (i % 3) * 0.15, 0.4 + (i % 3) * 0.15, 0.05, 7).translate(x, 0.06, z), i % 2 ? 0x1e1b19 : 0x7a6a58));
    }
    for (const x of [-HALF_W, HALF_W]) for (const z of [-HALF_L, 0, HALF_L]) {
      parts.push(paint(new THREE.BoxGeometry(0.45, 0.05, 0.45).translate(x, 0.03, z), 0xf26a1b), paint(new THREE.CylinderGeometry(0.05, 0.22, 1.0, 10).translate(x, 0.55, z), 0xf26a1b), paint(new THREE.CylinderGeometry(0.12, 0.15, 0.18, 10).translate(x, 0.55, z), 0xffffff));
    }
    geo = mergeGeometries(parts)!; geo.userData.shared = true;
  }
  if (!mat) { mat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.9 }); mat.userData.shared = true; }
  const m = new THREE.Mesh(geo, mat); m.name = 'jobs-rough'; m.castShadow = shadows; m.receiveShadow = true;
  return m;
}

export class Haul {
  private sh: Host; streak = new Streak();
  patch: Patch | null = null;
  private last?: XZ; private since = 60; private was?: Load; private cond = 1; private puff = 0; private told = 0;
  dodged = 0; struck = 0; steps = 0;

  private works?: Roadworks;
  constructor(sh: object) { this.sh = sh as Host; this.works = Roadworks.of(sh, patchMesh); }

  clear() { if (this.patch) { if (!this.works) this.sh.leaveProp(this.patch.o); this.patch = null; } }

  tick(dt: number) {
    const sh = this.sh, L = sh.load, v = sh.ride, here = sh.here;
    if (!L || sh.phase !== 'haul' || sh.wait > 0) { this.last = here; if (!L) this.clear(); return; }
    if (L !== this.was) { this.was = L; this.cond = L.condition; this.streak = new Streak(); this.since = patchGap(sh.level) * 0.6; this.clear(); }
    const d = this.last ? Math.min(3, dist(this.last, here)) : 0;
    this.last = here;
    const hurt = L.condition < this.cond - 0.0005 && (L.lean > 1 || this.cond - L.condition > 0.01);
    if (L.condition < this.cond && (this.puff -= dt) <= 0) this.react(L);
    else this.puff -= dt;
    this.cond = L.condition;
    const had = this.streak.n, up = this.streak.feed(v.speed > 3 ? d : 0, L.lean, hurt);
    if (had >= 2 && !this.streak.n) sh.panel.callout('Streak lost', BAD, '', true);
    if (up) {
      this.steps++;
      sh.award(Math.max(3, sh.c.pay * 0.02) * (1 + Math.min(up - 1, 3) * 0.5), up > 1 ? `Smooth streak ×${up}` : 'Smooth driving', GOOD);
      if (up % 2 === 0) sh.chat(sh.leg.name, PRAISE, 1);
    }
    this.since += d;
    if (this.works) { if (!this.patch && v.speed > 5) { this.patch = this.works.next(here, v.yaw); if (this.patch) this.warn(); } }
    else if (!this.patch && this.since > patchGap(sh.level) && v.speed > 5 && sh.target && dist(here, sh.target) > 160) { this.since = patchGap(sh.level) - 25; this.lay(); }
    if (this.patch) this.cross(this.patch, L);
  }

  private react(L: Load) {
    const sh = this.sh, [kind, color] = REACT[sh.leg.cargo.id] ?? REACT.dresser;
    this.puff = 0.5;
    const p = sh.bed.getWorldPosition(new THREE.Vector3());
    sh.burst(kind, { x: p.x, y: p.y + 1, z: p.z }, { count: L.lean > 1.2 ? 18 : 10, color, scale: 0.8 });
  }

  private lay() {
    const sh = this.sh, v = sh.ride, here = sh.here, route = sh.s.sites.graph('car').route(here, sh.target!);
    if (!route || route.length < 170) return;
    for (const s of [85, 100, 70, 115]) {
      const q = route.sample(s);
      if (q.width < 7 || kit.bendAt(route, s, 25) > 0.03 || kit.bendAt(route, s - 30, 20) > 0.2) continue;
      const yaw = yawFromDir(q.dx, q.dz);
      const q0 = route.sample(route.project(here).s), y0 = yawFromDir(q0.dx, q0.dz);
      const off = (here[0] - q0.at[0]) * Math.cos(y0) - (here[1] - q0.at[1]) * Math.sin(y0);
      const at = local(q.at, yaw, 0, clamp(off, -(q.width / 2 - HALF_W), q.width / 2 - HALF_W));
      if (sh.S.vehicles?.near?.(at[0], at[1], 6).some((o) => Math.abs(o.speed) < 1)) continue;
      const o = patchMesh(!sh.low), g = sh.s.ground(at);
      o.position.set(g.x, g.y, g.z); o.rotation.y = yaw; sh.root.add(o);
      this.patch = { at, yaw, o, hit: false }; this.since = 0;
      this.warn();
      return;
    }
  }
  private warn() {
    const sh = this.sh;
    sh.panel.callout('Rough patch ahead', WARN, (sh.load?.cooldown ?? 0) > 3 && !sh.load!.braced ? 'Steer round or slow down' : 'Steer round, slow down or brace');
    sh.sound('notify', 0.6);
    if (this.told++ < 2) sh.chat(sh.leg.name, WARNS, -2);
  }

  private cross(p: Patch, L: Load) {
    const sh = this.sh, v = sh.ride, x = v.position.x - p.at[0], z = v.position.z - p.at[1], s = Math.sin(p.yaw), c = Math.cos(p.yaw);
    const right = x * c - z * s, fwd = -(x * s + z * c);
    if (!p.hit && Math.abs(right) < HALF_W + 0.5 && Math.abs(fwd) < HALF_L + 1) {
      p.hit = true;
      const harm = patchHarm(Math.abs(v.speed), L.braced, sh.level);
      sh.sound('bump_suspension', harm ? 1 : 0.4); sh.feel(harm ? 0.6 : 0.2, 200);
      if (harm > 0) {
        this.struck++; p.hurt = true;
        L.condition = clamp(L.condition - harm); L.z += 0.5; sh.squash = 1;
        sh.panel.callout('Bumpy!', BAD, `Cargo −${Math.max(1, Math.round(harm * 100))}%`);
        this.react(L);
      }
    }
    if (fwd > HALF_L + 4 || Math.hypot(x, z) > 160) {
      if (fwd > 0 && Math.abs(right) < 15 && !p.hurt) {
        this.dodged++; this.streak.bonus(40);
        sh.award(Math.max(3, sh.c.pay * 0.02), p.hit ? 'Eased over' : 'Nicely avoided', GOOD);
      }
      this.clear();
    }
  }

  bars(list: Bar[]): Bar[] {
    const k = this.streak;
    return [...list, { label: k.n ? `Smooth streak ×${k.n}` : 'Smooth streak', value: k.share, color: '#c792ff', text: `${Math.round(k.share * 100)}%` }];
  }
  hint(usual: string) {
    const p = this.patch, L = this.sh.load;
    if (p && !p.hit && L && L.lean <= 0.75 && dist(p.at, this.sh.here) < 90) return L.braced ? 'Braced for the rough patch' : L.cooldown > 0 ? 'Rough patch! Steer round or slow down' : 'Rough patch! Steer round, slow down or [E] brace';
    return usual;
  }
  paint() { if (this.patch && !this.patch.hit) this.sh.beacon(this.patch, this.patch.at, 2.6, BAD, 'dash', false); }
}
