import * as THREE from 'three/webgpu';
import { wrapAngle } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { BrawlMove } from '../../characters/melee/api.ts';
import { still } from '../brawl/impact.ts';
import { clamp, damp } from '../camrig/math.ts';
import { flying } from '../entry-recoil/shown.ts';
import { inView } from '../entry-tactics/inview.ts';
import type { Field, MakePart } from '../fray/api.ts';
import type { Foe } from '../melee/foe.ts';
import { wanted } from '../move-steady/wanted.ts';
import { DODGE, type Move } from '../melee/rules.ts';
import { OwnFists, beforeBodies, type Figure } from './draw.ts';
import { Fists, type Blow, type Stance } from './fists.ts';
import { Gaze, type Look, type Mark } from './gaze.ts';

type Act =
  | { k: 'idle' }
  | { k: 'swing'; m: Move; t: number; impact: number; windup: number; struck: boolean; mark: unknown; slipped?: boolean; lag?: number }
  | { k: 'dodge'; t: number; dx: number; dz: number; yaw: number }
  | { k: 'hurt'; t: number; len: number; dx: number; dz: number };
interface Inner { act?: Act; aim?: V3; draw?: (dt: number) => void; h?: { free(): boolean; aimByView(): boolean } }
interface Rigged { cam?: { yaw: number; reach: number; idle: number; director: { showing: boolean } } }
interface Posed { cur?: { m: BrawlMove & { about?: { broke?: boolean } }; take: { hand: number } } | null }

const LINGER = 1.3;
const ROLL = 0.06;

const v3 = (): V3 => ({ x: 0, y: 0, z: 0 });

export class EyesFight {
  private F: Field;
  private M: Inner;
  readonly gaze = new Gaze();
  readonly fists = new Fists();
  private own = new OwnFists();
  private look: Look = { eye: v3(), yaw: 0, pitch: 0, tall: 0.7, idle: 9, mouse: false };
  private mark: Mark = { who: {}, feet: v3(), head: v3(), chest: v3(), fallen: false };
  private blow: Blow = { key: {}, move: 'jab', hand: 0, t: 0, windup: 0, impact: 0, total: 0, aim: null, went: null };
  private aim = v3();
  private beside = v3();
  private s: Stance = { up: false, block: false, blow: null, dodge: -1, way: 0, hurt: -1, push: 0, broke: false, weary: 0, vx: 0, vz: 0 };
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private inv = new THREE.Quaternion();
  private roll = 0; private duck = 0;
  private beaten: Foe | null = null;
  private since = 0;
  private live = false;
  private draw = (ground: Parameters<OwnFists['draw']>[3]) => this.own.draw(this.F.player.character as unknown as Figure, this.F.ctx.camera, this.fists.arms, ground);

  constructor(F: Field) {
    this.F = F; this.M = F.melee as unknown as Inner;
    const ev = F.ctx.events;
    ev.on('melee:hit', (e) => {
      if (!this.live || e.by !== 'opponent' || e.outcome !== 'blocked') return;
      const y = F.player.cameraYaw;
      this.fists.knock(e.strength, clamp((e.dirX * Math.cos(y) - e.dirZ * Math.sin(y)) * 2, -1, 1));
    });
    ev.on('melee:ko', (e) => { if (this.live) { this.beaten = e.fighter as Foe; this.since = 0; } });
    ev.on('player:teleport', () => this.stop());
    ev.on('player:died', () => this.stop());
  }

  private stop() {
    if (!this.live) return;
    this.live = false; this.beaten = null; this.roll = this.duck = 0;
    this.gaze.reset(); this.fists.reset(); this.own.hide(); beforeBodies(null);
  }

  frame(dt: number) {
    const F = this.F, P = F.player, cam = F.ctx.camera, rig = (P as Rigged).cam, act = this.M.act;
    if (!rig || !act || P.dead || P.vehicle || rig.director.showing || (!P.firstPerson && !this.live)) { this.stop(); return; }
    const free = !!P.firstPerson && P.mode === 'foot' && (this.M.h?.free() ?? true);
    const foe = free && F.guarding ? F.focus : null;
    if (!this.live) {
      if (!foe && !(free && act.k === 'swing')) return;
      this.live = true;
    }
    this.e.setFromQuaternion(cam.quaternion, 'YXZ');
    const L = this.look;
    L.eye = cam.position; L.yaw = rig.yaw; L.pitch = -this.e.x; L.tall = Math.tan((cam.fov * Math.PI) / 360);
    L.idle = rig.idle; L.mouse = !!this.M.h?.aimByView() && !F.ctx.input.usingPad;

    let who = P.cameraFocused || wanted(F.ctx) ? null : foe;
    if (this.beaten) {
      this.since += dt;
      if (foe || !free || this.beaten.closed || this.since > LINGER || (this.since > 0.5 && F.wish()[2] > 0)) this.beaten = null;
      else if (!P.cameraFocused && !wanted(F.ctx)) who = this.beaten;
    }
    const group = who && who === foe ? inView(F)?.gaze(who, dt) : undefined;
    if (group?.who) who = group.who;
    const G = this.gaze.update(dt, L, who ? this.seen(who, group?.shift, group?.urged) : null, act.k === 'dodge');

    let way = 0, roll = 0, duck = 0;
    if (act.k === 'dodge') {
      way = clamp(act.dx * Math.cos(act.yaw) - act.dz * Math.sin(act.yaw), -1, 1);
      if (Math.abs(way) < 0.5) way = 0;
      if (!still()) { roll = -way * ROLL; duck = way ? 0.07 : 0.03; }
    }
    this.roll += (roll - this.roll) * damp(roll ? 14 : 8, dt);
    this.duck += (duck - this.duck) * damp(duck ? 14 : 8, dt);
    if (G.turn) { rig.yaw = wrapAngle(rig.yaw + G.turn); cam.quaternion.premultiply(this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, G.turn)); }
    if (G.dip) cam.rotateX(-G.dip);
    if (Math.abs(this.roll) > 1e-4) cam.rotateZ(this.roll);
    cam.position.y -= this.duck;
    cam.updateMatrixWorld();

    this.arms(dt, act, free && rig.reach < 0.1, !!foe, way);
    const ch = P.character as unknown as Partial<Figure>;
    if (this.fists.shown > 0 && ch.hero && ch.sync) beforeBodies(this.draw);
    else { beforeBodies(null); this.own.hide(); }
    if (!foe && !this.beaten && act.k === 'idle' && !G.dip && this.fists.shown <= 0 && Math.abs(this.roll) < 1e-3 && this.duck < 1e-3) this.stop();
  }

  private seen(f: Foe, shift = 0, urged = false) {
    const m = this.mark, p = f.position, pose = f.doll.pose, fallen = f.state === 'down' || f.state === 'out';
    m.who = f; m.feet = p; m.urged = urged; m.fallen = fallen || (f.state === 'rising' && !!pose && pose.point('head', m.head).y - p.y < 0.9 * f.size);
    if (pose) { pose.point('head', m.head); pose.point('body', m.chest); }
    else {
      const h = fallen ? 0.3 : 1.5 * f.size;
      m.head.x = m.chest.x = p.x; m.head.z = m.chest.z = p.z; m.head.y = p.y + h; m.chest.y = p.y + h * 0.8;
    }
    if (shift) {
      const e = this.look.eye, c = Math.cos(shift), n = Math.sin(shift), dx = p.x - e.x, dz = p.z - e.z, o = this.beside;
      o.x = e.x + dx * c + dz * n; o.y = p.y; o.z = e.z + dz * c - dx * n;
      m.head.x += o.x - p.x; m.head.z += o.z - p.z; m.chest.x += o.x - p.x; m.chest.z += o.z - p.z;
      m.feet = o;
    }
    return m;
  }

  private arms(dt: number, act: Act, free: boolean, fighting: boolean, way: number) {
    const s = this.s, P = this.F.player, cam = this.F.ctx.camera, pose = this.F.pose, cur = (pose as Posed | null)?.cur;
    s.up = free && fighting && this.gaze.down < 0.5; s.block = this.F.melee.action === 'block';
    s.blow = null; s.dodge = s.hurt = -1; s.way = way; s.broke = false;
    s.weary = pose?.weary ?? 0;
    const y = P.cameraYaw, c = Math.cos(y), n = Math.sin(y), v = P.velocity;
    s.vx = v.x * c - v.z * n; s.vz = -v.x * n - v.z * c;
    if (free && act.k === 'swing') {
      const b = this.blow, m = act.m;
      if (b.key !== act) {
        b.key = act; b.move = m.name; b.went = null; b.aim = null;
        b.hand = cur && cur.m.clip === m.clip ? cur.take.hand : pose?.info(m.clip).hand ?? 1;
      }
      b.t = act.t; b.impact = act.impact; b.windup = act.windup; b.total = act.impact + (m.total - m.impact) + (act.lag ?? 0);
      if (act.struck && !b.went) b.went = act.slipped || !act.mark ? 'whiff' : flying.mine?.about?.went ?? null;
      const a = this.M.aim;
      if (act.mark && a && !act.slipped) {
        const q = this.p.set(a.x - cam.position.x, a.y - cam.position.y, a.z - cam.position.z).applyQuaternion(this.inv.copy(cam.quaternion).invert());
        this.aim.x = q.x; this.aim.y = q.y; this.aim.z = -q.z; b.aim = this.aim;
      } else if (!act.struck) b.aim = null;
      s.blow = b;
    } else if (act.k === 'dodge') s.dodge = act.t / DODGE;
    else if (act.k === 'hurt') {
      s.hurt = act.t / Math.max(0.1, act.len); s.push = clamp(act.dx * c - act.dz * n, -1, 1); s.broke = !!cur?.m.about?.broke;
    }
    if (!free) { this.fists.reset(); return; }
    if (dt > 0) this.fists.update(dt, s);
  }
}

export const eyesFight: MakePart = (F) => {
  const M = F.melee as unknown as Inner;
  if (!F.ctx.camera || !F.ctx.events || typeof M.draw !== 'function') return {};
  const E = new EyesFight(F), draw = M.draw.bind(M);
  (M as Inner & { eyesFight?: EyesFight }).eyesFight = E;
  M.draw = (dt) => { E.frame(dt); draw(dt); };
  return {};
};
