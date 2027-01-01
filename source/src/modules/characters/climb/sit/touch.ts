import { Quaternion, Vector3 } from 'three/webgpu';
import type { Clip } from '../../anims.ts';
import { addBend, arm, bump, clamp, ease, mix } from '../../motionfx/pose.ts';
import type { PoseFrame, PoseHook } from '../../motionfx/registry.ts';
import { CHEST, HEAD, HIPS, NECK, Rig, SPINE, clav, fing, foot, hand, thigh, upper } from '../../rig.ts';
import { USING, type Use } from './use.ts';

const REACH = new Set(['reach', 'pick_up_table', 'interact']);
const UP = new Vector3(0, 1, 0), ELBOW = new Vector3(0.6, -1, 0.4), PALM = new Vector3(-0.4, -1, 0), PUSH = new Vector3(-0.3, -0.4, -1), LOW = new Vector3(0.5, 0, 1);

function local(p: Vector3, f: PoseFrame, out: Vector3) {
  const cs = Math.cos(f.yaw), sn = Math.sin(f.yaw), S = f.scale, dx = (p.x - f.x) / S, dz = (p.z - f.z) / S;
  return out.set(dx * cs - dz * sn, (p.y - f.y) / S, dx * sn + dz * cs);
}

export function touch(): PoseHook {
  let kind = '', t = 0, len = 0, on = false, aimed = false, last: unknown = null, off = 1;
  let shot = 0, stoop: Clip | null = null, bottom = 0.45, scratch: Rig | null = null, stooping = false;
  const goal = new Vector3(), at = new Vector3(), sh = new Vector3(), turn = new Quaternion(), palm = new Vector3(), point = new Vector3(), l = new Vector3();
  const down = new Float32Array(21), nrm = new Vector3(), face = new Vector3(), flat = new Vector3();
  let use: Use = 'touch', seen = 0, ox = 0, oz = 0, surfaced = false;
  const feet = [new Vector3(), new Vector3()], soles = [new Quaternion(), new Quaternion()];

  const aim = (f: PoseFrame) => {
    if (aimed || t > 0.15) return;
    const p = f.animator.ctl?.target();
    if (p) { goal.set(p.x, p.y, p.z); aimed = true; }
  };

  const bend = (R: Rig, f: PoseFrame) => {
    const c = stoop!, S = (scratch ??= new Rig(R.rest.flatMap((p) => p.toArray())));
    const u = t / len;
    const d = ease(0, 0.4, u) * 20, i = Math.min(19, Math.floor(d));
    const s = u < 0.4 ? mix(down[i], down[i + 1], d - i) : u < 0.6 ? bottom : mix(bottom, 1, (u - 0.6) / 0.4);
    c.pose(S.reset(), clamp(s)); S.fk();
    for (const i of [0, 1]) { feet[i].copy(R.at[foot(i)]); soles[i].copy(R.world[foot(i)]); }
    const k = bump(0, 0.08, 0.86, 1, u) * off;
    R.blend(S, k).fk();
    for (const i of [0, 1]) { R.reach(thigh(i), feet[i], 0.05); R.turnTo(foot(i), soles[i]); }
    R.fk();
    const hold = bump(0.3, 0.4, 0.6, 0.74, u) * off;
    if (hold <= 0) return;
    at.copy(R.at[hand(1)]);
    if (aimed) {
      local(goal, f, l);
      const d = Math.hypot(l.x, l.z);
      if (d > 0.2 && d < 1.2 && l.z < 0) {
        const r = clamp(d, 0.35, 0.62) / d;
        at.x = l.x * r; at.z = l.z * r + 0.03;
      }
    }
    at.y = Math.max(0.2, at.y);
    arm(R, 1, hold, at, LOW, PALM, point.set(0, -1, -0.3), u < 0.46 ? -0.1 : 0.7);
    R.fk();
  };

  return (R, f) => {
    const a = f.animator;
    if (!a.hero) return;
    const L = a.layer, name = L?.clip.clip.name ?? '', cur = a.cur.clip;
    const stoops = a.shotLength > 0 && cur.name === 'pick_up';
    if (stoops && !stooping) {
      stooping = true; kind = 'pick_up'; t = 0; on = true; aimed = false; off = 1; shot = a.shotLength; len = Math.max(shot, 1.8);
      if (stoop !== cur) {
        stoop = cur;
        const S = (scratch ??= new Rig(R.rest.flatMap((p) => p.toArray())));
        let y = Infinity;
        for (let i = 4; i <= 36; i++) { cur.pose(S.reset(), i / 40); S.fk(); if (S.at[hand(1)].y < y) { y = S.at[hand(1)].y; bottom = i / 40; } }
        const sink = (q: number) => { cur.pose(S.reset(), q); S.fk(); return S.at[HIPS].y; };
        const top = sink(0), end = sink(bottom);
        let q = 0;
        for (let i = 0; i <= 20; i++) {
          const want = mix(top, end, i / 20);
          while (q < bottom && sink(q) > want) q = Math.min(bottom, q + bottom / 200);
          down[i] = q;
        }
        down[0] = 0; down[20] = bottom;
      }
    }
    if (!stoops) stooping = false;
    if (L && L !== last && REACH.has(name)) {
      last = L; kind = name; t = 0; on = true; aimed = false; off = 1;
      use = 'touch'; surfaced = false; ox = f.x; oz = f.z;
      if (USING.id !== seen && name !== 'pick_up_table') {
        seen = USING.id; use = USING.use;
        if (USING.at) { goal.set(USING.at.x, USING.at.y, USING.at.z); aimed = true; }
        if (USING.normal) { nrm.set(USING.normal.x, USING.normal.y, USING.normal.z); surfaced = true; }
      }
      len = Math.max(L.length, use === 'knock' ? 1.3 : use === 'counter' ? 1.4 : 1.1);
    }
    if (!L || !REACH.has(name)) seen = USING.id;
    if (!L) last = null;
    if (!on) return;
    aim(f);
    t += f.dt;
    const pick = kind === 'pick_up';
    const broken = pick
      ? !!L || (a.shotLength > 0 && !stoops) || a.anim !== 'idle' || (!stoops && t < shot - 0.05)
      : (L && L !== last) || a.shotLength > 0 || (a.anim !== 'idle' && !a.moving) || Math.hypot(f.x - ox, f.z - oz) > 2;
    if (broken) off -= f.dt / 0.15;
    if (t >= len || off <= 0) { on = false; return; }
    if (pick) { bend(R, f); return; }

    const u = t / len, k = bump(0, 0.36, use === 'knock' ? 0.7 : 0.62, 1, u) * off;
    const idle = a.clip('idle')?.clip;
    if (idle && L && L === last) {
      const S = (scratch ??= new Rig(R.rest.flatMap((p) => p.toArray())));
      idle.pose(S.reset(), 0);
      for (let i = clav(1); i <= fing(1); i++) R.local[i].slerp(S.local[i], 0.85 * L.w);
      R.fk();
    }
    if (k <= 0.001) return;
    const table = kind === 'pick_up_table';
    palm.set(0.12, table ? 0.92 : use === 'knock' ? 1.3 : use === 'press' ? 1.15 : use === 'counter' ? 0.95 : 1.05, -0.55);
    if (aimed) {
      local(goal, f, l);
      const d = Math.hypot(l.x, l.z);
      if (d > 0.2 && d < (use === 'touch' ? 1.6 : 2.4) && l.z < 0.1) {
        const r = clamp(d, 0.4, 0.7) / d;
        palm.set(l.x * r, clamp(l.y, 0.7, 1.5), l.z * r);
      }
    }
    face.set(palm.x, 0, palm.z).normalize();
    if (surfaced && Math.abs(nrm.y) < 0.5) {
      const cs = Math.cos(f.yaw), sn = Math.sin(f.yaw);
      flat.set(-(nrm.x * cs - nrm.z * sn), 0, -(nrm.x * sn + nrm.z * cs));
      if (flat.dot(face) > 0.3) face.copy(flat).normalize();
    }
    const work = bump(0.36, 0.46, 0.6, 0.72, u);
    const yaw = clamp(Math.atan2(-palm.x, -palm.z), -0.8, 0.8), low = clamp((1.15 - palm.y) * 0.8, -0.1, 0.35);
    const body = bump(0, 0.28, 0.58, 0.95, u) * off;
    const shove = use === 'push' ? 0.1 * work : use === 'pull' ? -0.08 * work : use === 'counter' ? 0.08 * work : 0;
    const twist = use === 'pull' ? -0.15 * work : use === 'push' ? 0.1 * work : 0;
    addBend(R, SPINE, (0.05 + low * 0.5) * body + shove * 0.5 * off, (yaw * 0.4 + 0.08) * body + twist * 0.5 * off);
    addBend(R, CHEST, (0.07 + low * 0.5) * body + shove * 0.5 * off, (yaw * 0.4 + 0.12) * body + twist * 0.5 * off);
    addBend(R, NECK, 0.04 * body, -0.08 * body); addBend(R, HEAD, 0.06 * body, -0.1 * body);
    R.local[clav(1)].multiply(turn.setFromAxisAngle(UP, 0.2 * k));
    R.fk();
    const back = ease(use === 'knock' ? 0.7 : 0.62, 0.87, u), hl = R.len(hand(1), fing(1));
    let side = PUSH, grip = u < 0.42 ? -0.1 : 0.15, short = 1.5;
    point.set(-0.1, table ? mix(-0.9, -0.1, back) : 0.35, -1);
    if (table) { side = PALM; grip = u < 0.42 ? -0.1 : 0.4; }
    else switch (use) {
      case 'push': point.set(face.x * 0.4, 1, face.z * 0.4); side = flat.copy(face); grip = -0.1; short = 0.5; break;
      case 'pull': point.set(face.x, 0, face.z); side = flat.set(-face.z, 0, face.x); grip = u < 0.38 ? -0.1 : 0.8; short = 1.0; break;
      case 'press': point.set(face.x, 0.1, face.z); side = PALM; grip = 0.3; short = 1.3; break;
      case 'knock': point.set(face.x * 0.3, 1, face.z * 0.3); side = flat.copy(face); grip = 1; short = 0.6; break;
      case 'counter': point.set(face.x, -0.3, face.z); side = PALM; grip = 0.1; short = 0.8; break;
      case 'touch': break;
      default: { const never: never = use; void never; }
    }
    point.normalize();
    sh.copy(R.at[upper(1)]);
    at.copy(palm).addScaledVector(point, -hl * short);
    if (table) { at.y -= 0.07; at.z += 0.04; }
    else if (use === 'push') at.addScaledVector(face, -0.14 + 0.08 * work);
    else if (use === 'pull') at.addScaledVector(face, -0.16 * ease(0.42, 0.62, u));
    else if (use === 'press') at.addScaledVector(face, -0.05 * (1 - bump(0.4, 0.48, 0.52, 0.6, u)));
    else if (use === 'knock') at.addScaledVector(face, -0.02 - 0.08 * Math.abs(Math.sin(clamp((u - 0.36) / 0.3) * Math.PI * 3)));
    else if (use === 'counter') at.y += 0.05;
    const reach = (R.len(upper(1), upper(1) + 1) + R.len(upper(1) + 1, hand(1))) * 0.97;
    if (at.distanceTo(sh) > reach) at.sub(sh).setLength(reach).add(sh);
    at.y += u < 0.38 ? 0.04 * (1 - ease(0, 0.38, u)) : table ? 0.06 * back : -0.04 * back;
    if (table) at.z += 0.12 * back;
    arm(R, 1, k, at, ELBOW, side, point, grip);
    R.fk();
  };
}
