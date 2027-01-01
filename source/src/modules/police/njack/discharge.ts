
import type { XZ } from '../../../core/data.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim, Appearance, Character } from '../../characters/api.ts';
import { newOfficer, settle, shownBy, suspectGender } from '../people-cops/persona.ts';
import { pronouns } from '../people-cops/words.ts';
import type { CameraPose } from '../../player/api.ts';
import { clamp, dist } from '../nav.ts';
import type { Station } from '../stations.ts';
import { inTransit } from '../../../core/seamless/lock.ts';

export const HOURS = [0, 1, 1.5, 2, 3, 4];
const LINGER = 0.5, SWING = 1.3, MOST = 7;

export const PARTING = {
  first: ['First time? Let us keep it the last.', 'Off you go, {address}. Read the pamphlet.', 'You are free. Try the library next time.'],
  again: ['Back again? We are not a coffee shop.', 'I kept your chair warm. Please do not need it.', 'Same time tomorrow? That was a joke.'],
  often: ['At this point you should get a staff badge.', 'We named a bench after you. Go away.', 'The front desk knows your order now.'],
  grave: ['That was a long night of paperwork. For both of us.', 'Half the force chased you. Go home.', 'Do not make me see your face again today.'],
};

export function parting(visits: number, level: number) {
  return visits >= 5 ? PARTING.often : level >= 4 ? PARTING.grave : visits >= 2 ? PARTING.again : PARTING.first;
}

interface Sendoff {
  t: number; rest: number; cut: boolean; said: boolean; line: string;
  from: V3; yaw: number;
  guard: { ch: Character; at: V3; yaw: number; home: XZ; going: number } | null;
  pose: CameraPose | null; eye: V3; swing: number;
  clear: () => void;
}

export class Discharge {
  private face: Appearance | null = null;
  private ctx: Ctx;
  private rng: () => number;
  private level = 0;
  private now: Sendoff | null = null;
  constructor(ctx: Ctx) {
    this.ctx = ctx;
    this.rng = ctx.rng('police-discharge');
  }

  get on() { return !!this.now; }

  held(level: number) { this.level = level; this.end(); }

  arrive(st: Station) {
    this.end();
    const ctx = this.ctx, S = ctx.services, P = S.player, level = clamp(Math.round(this.level), 1, 5);
    this.level = 0;
    if (!st.name || P.mode !== 'foot' || P.dead) return;
    try {
      const env = S.env;
      if (env && env.timeScale > 0 && !ctx.config?.capture) env.setTime((env.time + HOURS[level]) % 24);
      const to = { x: P.position.x, y: P.position.y, z: P.position.z };
      const [fx, fz] = yawForward(st.yaw);
      const walked = st.buildingId ? P.arrive?.({ x: st.at[0] - fx * 3.4, z: st.at[1] - fz * 3.4 }, 1.5) ?? 0 : 0;
      if (!walked) return;
      const from = { x: P.position.x, y: P.position.y, z: P.position.z }, yaw = yawFromDir(to.x - from.x, to.z - from.z);
      const lines = parting(Number(ctx.state.flags['police.busts'] ?? 0), level);
      const s: Sendoff = (this.now = {
        t: 0, rest: 0, cut: false, said: false, line: lines[Math.floor(this.rng() * lines.length)], from, yaw, guard: null, pose: null, eye: { ...from }, swing: 0,
        clear: S.pedestrians?.keepOut?.(to.x, to.z, 5) ?? (() => {}),
      });
      const side = this.frame(s, to);
      s.guard = this.post(s, side);
      S.audio?.play('buzzer', { at: from, volume: 0.35 });
      S.audio?.play('door_open', { at: from, volume: 0.7 });
    } catch (e) { console.warn('[police] discharge', e); this.end(); }
  }

  private spot(s: Sendoff, out: number, off: number): XZ {
    const [fx, fz] = yawForward(s.yaw);
    return [s.from.x + fx * out + fz * off, s.from.z + fz * out - fx * off];
  }

  private floor(x: number, z: number, y: number) {
    const g = this.ctx.services.world?.groundY(x, z, y);
    return Number.isFinite(g) ? g! : y;
  }

  private open(a: V3, b: V3) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz);
    if (l < 0.05) return true;
    return !this.ctx.physics.raycast(a, { x: dx / l, y: dy / l, z: dz / l }, l, GROUP.static | GROUP.prop | GROUP.vehicle);
  }

  private frame(s: Sendoff, to: V3) {
    const P = this.ctx.services.player, len = dist(s.from.x, s.from.z, to.x, to.z);
    const [mx, mz] = this.spot(s, len * 0.6, 0), mid = { x: mx, y: to.y + 1.2, z: mz };
    const trees = this.ctx.services.nature?.treesNear?.(mx, mz, 12) ?? [];
    for (const [out, off] of [[4.2, 2.6], [4.2, -2.6], [3.6, 1.4], [3.6, -1.4], [3, 2.6], [3, -2.6], [5, 0]]) {
      const [x, z] = this.spot(s, len + out, off), eye = { x, y: to.y + 1.5, z };
      if (!this.open(mid, eye) || !this.open({ x: s.from.x, y: s.from.y + 1.2, z: s.from.z }, eye)) continue;
      const l2 = (x - mx) ** 2 + (z - mz) ** 2;
      if (trees.some((t) => { const u = clamp(((t.x - mx) * (x - mx) + (t.z - mz) * (z - mz)) / l2, 0, 1); return dist(t.x, t.z, mx + (x - mx) * u, mz + (z - mz) * u) < 1.2; })) continue;
      s.eye = eye;
      s.pose = { from: { ...eye }, at: { x: mx, y: to.y + 1.5, z: mz }, fov: 55 };
      const pose = s.pose;
      P.cameraShot?.(() => (this.now === s && !s.cut ? pose : null), { blend: 0, seconds: MOST + 1, releaseOnLook: true });
      return off < 0 ? -1 : 1;
    }
    return 1;
  }

  private around(s: Sendoff, u: number): V3 {
    const p = this.ctx.services.player.position, e = u * u * (3 - 2 * u);
    const a = yawFromDir(s.eye.x - p.x, s.eye.z - p.z), r0 = dist(p.x, p.z, s.eye.x, s.eye.z) + 0.6;
    const [fx, fz] = yawForward(a + wrapAngle(s.yaw + Math.PI - a) * e), r = r0 + (2.6 - r0) * e;
    return { x: p.x + fx * r, y: s.eye.y + (p.y + 2 - s.eye.y) * e, z: p.z + fz * r };
  }
  private orbit(s: Sendoff, u: number) {
    const p = this.ctx.services.player.position, pose = s.pose!;
    pose.from = this.around(s, u);
    pose.at.x += (p.x - pose.at.x) * 0.15; pose.at.z += (p.z - pose.at.z) * 0.15;
  }

  private post(s: Sendoff, side: number): Sendoff['guard'] {
    const C = this.ctx.services.characters;
    if (!C) return null;
    for (const k of [side, -side]) for (const off of [1.4, 1.1]) {
      const [x, z] = this.spot(s, 0.5, k * off), y = this.floor(x, z, s.from.y);
      if (Math.abs(y - s.from.y) > 0.5 || !this.open({ x: s.from.x, y: s.from.y + 1, z: s.from.z }, { x, y: y + 1, z })) continue;
      const asked = (this.face ??= settle(C, newOfficer(C, Math.floor(this.rng() * 1e6)))), ch = C.create(asked);
      this.face = shownBy(C, ch, asked) ?? asked;
      ch.object.position.set(x, y, z); ch.object.rotation.y = s.yaw;
      ch.play(this.clip('hands_on_hips', 'idle')); ch.update(0.5);
      this.ctx.scene.add(ch.object);
      return { ch, at: { x, y, z }, yaw: s.yaw, home: this.spot(s, -0.3, 0), going: -1 };
    }
    return null;
  }

  private clip(a: Anim, or: Anim): Anim { return this.ctx.services.characters?.clipInfo?.(a) ? a : or; }

  update(dt: number) {
    const s = this.now;
    if (!s) return;
    const S = this.ctx.services, P = S.player, p = P.position;
    if (inTransit(this.ctx)) { s.guard?.ch.update(dt); return; }
    s.t += dt;
    if (P.dead || (S.police?.level ?? 0) > 0 || S.interiors?.inside || dist(p.x, p.z, s.from.x, s.from.z) > 60) { this.end(); return; }
    if (!s.said && s.t > 0.5) {
      s.said = true;
      S.hud?.subtitle('Officer', pronouns(s.line, suspectGender(S)), 3.4);
      if (s.guard) { s.guard.ch.play('talk'); s.guard.ch.lookAt?.(() => ({ x: p.x, y: p.y + 1.6, z: p.z })); }
    }
    if (!s.cut) {
      if (s.pose && !s.swing) {
        const k = Math.min(1, s.t / 4) * 0.6, l = dist(s.from.x, s.from.z, s.eye.x, s.eye.z) || 1;
        s.pose.from.x = s.eye.x + ((s.eye.x - s.from.x) / l) * k; s.pose.from.z = s.eye.z + ((s.eye.z - s.from.z) / l) * k;
      }
      const I = this.ctx.input, steering = Math.abs(I.axis('back', 'forward')) + Math.abs(I.axis('left', 'right')) > 0.1;
      if (!P.arriving) {
        if (s.rest === 0 && !steering && P.mode === 'foot' && S.characters?.clipInfo?.('look_around')) P.character.oneShot?.('look_around', { seconds: 2.2, upper: true });
        s.rest += dt;
      }
      if (s.pose && s.rest > LINGER) {
        if (!s.swing && ![0.4, 0.7, 1].every((u) => this.open({ x: p.x, y: p.y + 1.5, z: p.z }, this.around(s, u)))) s.swing = 1;
        else this.orbit(s, (s.swing = Math.min(1, s.swing + dt / SWING)));
      }
      if (steering || P.mode !== 'foot' || s.swing >= 1 || (!s.pose && s.rest > LINGER) || s.t > MOST) {
        s.cut = true; s.clear();
        if (s.pose && P.cameraShotActive) P.cameraShot?.(null, { blend: s.swing >= 1 && dist(s.pose.from.x, s.pose.from.z, p.x, p.z) > 3 ? 0 : 0.6 });
      }
    }
    const g = s.guard;
    if (!g) { if (s.cut) this.end(); return; }
    let face = yawFromDir(p.x - g.at.x, p.z - g.at.z);
    if (g.going < 0 && s.t > 4.2) { g.going = 0; g.ch.lookAt?.(null); g.ch.play('walk', 1.2); }
    if (g.going >= 0) {
      g.going += dt;
      const dx = g.home[0] - g.at.x, dz = g.home[1] - g.at.z, l = Math.hypot(dx, dz), k = 1.2 * dt;
      if (l <= k || g.going > 4) { S.audio?.play('door_close', { at: g.at, volume: 0.6 }); this.end(); return; }
      g.at.x += (dx / l) * k; g.at.z += (dz / l) * k; face = yawFromDir(dx, dz);
    }
    g.yaw = wrapAngle(g.yaw + clamp(wrapAngle(face - g.yaw), -4 * dt, 4 * dt));
    g.ch.object.position.set(g.at.x, g.at.y, g.at.z); g.ch.object.rotation.y = g.yaw;
    g.ch.update(dt);
  }

  end() {
    const s = this.now;
    if (!s) return;
    this.now = null;
    if (!s.cut) { s.clear(); const P = this.ctx.services.player; if (s.pose && P.cameraShotActive) P.cameraShot?.(null, { blend: 0.3 }); }
    if (s.guard) { s.guard.ch.object.removeFromParent(); s.guard.ch.dispose(); }
  }
}
