import { Quaternion } from 'three/webgpu';
import { ALL_CLIPS, type Clip } from '../../anims.ts';
import { SIDES, V, arm, bump, clamp, ease, track } from '../../motionfx/pose.ts';
import { CHEST, HEAD, HIPS, JAW, type Rig, SPINE, foot, hand, sx, thigh, upper } from '../../rig.ts';
import { bakeBlows } from './blows.ts';
import { TAKEN } from './takes.ts';
import { amplify, baked, bendHead, bendTorso, ends, posed, putFoot, putHand, raiseShoulder, swingBy, twin } from './shape.ts';

const frames = (c: Clip) => Math.round(clamp(c.dur * 30, 12, 48));

function punch(c: Clip, rig: Rig): Clip {
  const rest = posed(c, twin(rig), 0), hit = 0.12 / c.dur;
  const at = posed(c, twin(rig), hit);
  const s = at.at[hand(0)].z < at.at[hand(1)].z ? 0 : 1, k = sx(s), o = 1 - s;
  const reach = at.at[hand(s)].clone();
  return baked(c, rig, 24, (r, t) => {
    const back = ease(hit + 0.18, 1, t);
    posed(c, r, Math.min(t, hit + 0.3));
    r.blend(rest, back); r.fk();
    const E = ends(r);
    const coil = bump(0, hit * 0.35, hit * 0.4, hit * 0.75, t);
    const hips = track(t, 0, 0, hit * 0.7, 1, hit + 0.2, 0.9, 1, 0);
    const chest = track(t, 0, 0, hit, 1, hit + 0.25, 0.95, 1, 0);
    r.root.x -= k * 0.02 * hips;
    r.root.z += 0.03 * coil - 0.08 * hips;
    r.root.y -= 0.025 * hips;
    swingBy(r, HIPS, 0.04 * hips, k * (0.25 * hips - 0.12 * coil));
    bendTorso(r, 0.06 * chest - 0.04 * coil, k * (0.2 * chest - 0.1 * coil), k * 0.08 * chest);
    bendHead(r, -0.08 * chest, -k * (0.45 * chest - 0.18 * coil));
    raiseShoulder(r, s, 0.06 * chest, 0.18 * chest);
    for (const i of SIDES) putFoot(r, i, E.feet[i], E.soles[i]);
    const fist = E.hands[s].clone().lerp(reach, 0.3 * chest);
    fist.z -= 0.05 * chest;
    putHand(r, s, fist);
    const chin = r.carry(HEAD, sx(o) * 0.1, r.rest[HEAD].y - 0.08, r.rest[HEAD].z - 0.16);
    putHand(r, o, E.hands[o].clone().lerp(chin, 0.6 * chest));
    r.grip(s, 1); r.fk();
  });
}

function hit(c: Clip, rig: Rig): Clip {
  const rest = posed(c, twin(rig), 0);
  return baked(c, rig, 20, (r, t) => {
    posed(c, r, t);
    const E = ends(r);
    amplify(r, rest, 1.25, SPINE, thigh(0));
    const snap = track(t, 0, 0, 0.12, 1, 0.3, 0.75, 0.85, 0);
    const body = track(t, 0, 0, 0.2, 1, 0.4, 0.8, 0.95, 0);
    const step = track(t, 0.08, 0, 0.32, 1, 0.6, 1, 0.95, 0);
    const lift = bump(0.08, 0.18, 0.22, 0.32, t) + bump(0.62, 0.75, 0.8, 0.93, t);
    r.root.x += 0.04 * body; r.root.z += 0.08 * body; r.root.y -= 0.04 * body;
    r.fk();
    swingBy(r, HIPS, -0.05 * body, 0.18 * body);
    bendTorso(r, -0.12 * body, 0.25 * body, 0.08 * body);
    bendHead(r, -0.18 * snap, 0.3 * snap, 0.12 * snap);
    r.rot(JAW, -0.18 * snap);
    putFoot(r, 0, E.feet[0], E.soles[0]);
    const f = E.feet[1].clone(); f.z += 0.2 * step; f.x += 0.03 * step; f.y += 0.06 * lift;
    putFoot(r, 1, f, E.soles[1]);
    for (const s of SIDES) {
      const h = r.at[hand(s)].clone();
      h.x += sx(s) * (s ? 0.12 : 0.05) * body; h.y += (s ? 0.06 : 0.14) * body; h.z -= (s ? 0.02 : 0.1) * body;
      putHand(r, s, h);
    }
    r.fk();
  });
}

function sprawl(r: Rig, k: number) {
  if (k <= 0) return;
  const E = ends(r), hip = r.at[HIPS].clone();
  bendHead(r, 0, 0.55 * k, 0.08 * k);
  const L = V(hip.x - 0.48, 0.07, hip.z + 0.22), R = V(hip.x + 0.42, 0.07, hip.z + 0.05);
  arm(r, 0, k, L, V(-1, 0.4, 0.2), V(0, 1, 0), V(-0.6, 0, -0.8), 0);
  arm(r, 1, k, R, V(1, 0.4, 0.2), V(0, 1, 0), V(0.5, 0, -0.8), 0);
  const knee = V(hip.x + 0.2, r.rest[foot(1)].y, hip.z - 0.5);
  const f = E.feet[1].clone().lerp(knee, k);
  const flat = new Quaternion().setFromAxisAngle(V(0, 1, 0), -0.2);
  r.reach(thigh(1), f, 0);
  r.turnTo(foot(1), E.soles[1].clone().slerp(flat, k));
  const l = E.feet[0].clone(); l.x -= 0.08 * k;
  putFoot(r, 0, l, E.soles[0]);
  r.fk();
}

function down(c: Clip, rig: Rig): Clip {
  return baked(c, rig, frames(c), (r, t) => {
    posed(c, r, t);
    const E = ends(r);
    const buckle = bump(0, 0.12, 0.25, 0.45, t);
    r.root.y -= 0.06 * buckle; r.root.z += 0.05 * buckle; r.fk();
    swingBy(r, HIPS, 0, 0.25 * buckle, 0.1 * buckle);
    bendTorso(r, 0.22 * buckle, 0.25 * buckle, 0.1 * buckle);
    bendHead(r, 0.3 * buckle, -0.2 * buckle);
    for (const s of SIDES) {
      const h = r.at[hand(s)].clone();
      h.x += sx(s) * 0.18 * buckle; h.y += 0.18 * buckle * (s ? 0.5 : 1); h.z -= 0.1 * buckle;
      putHand(r, s, h);
      putFoot(r, s, E.feet[s], E.soles[s]);
    }
    sprawl(r, ease(0.35, 0.75, t));
  });
}

function getUp(c: Clip, rig: Rig): Clip {
  return baked(c, rig, 48, (r, t) => {
    posed(c, r, t);
    sprawl(r, 1 - ease(0.05, 0.3, t));
    const hip = r.at[HIPS];
    for (const s of SIDES) {
      const push = s ? bump(0.2, 0.32, 0.58, 0.7, t) : bump(0.2, 0.32, 0.45, 0.56, t);
      if (push <= 0) continue;
      const sh = r.at[upper(s)];
      const at = V(sh.x + sx(s) * 0.14, 0.05, Math.max(sh.z, hip.z) + 0.12);
      arm(r, s, push, at, V(sx(s) * 0.6, 0.2, 1), V(0, -1, 0), V(sx(s) * 0.3, -0.1, -1), -0.1);
    }
    r.fk();
  });
}

function jolt(c: Clip, rig: Rig, kind: 'startle' | 'flinch'): Clip {
  const rest = posed(c, twin(rig), 0);
  return baked(c, rig, frames(c), (r, t) => {
    posed(c, r, t);
    const E = ends(r);
    amplify(r, rest, 1.3, SPINE, thigh(0));
    const k = track(t, 0, 0, 0.15, 1, 0.5, 0.8, 1, 0);
    r.root.y -= 0.05 * k; r.root.z += 0.04 * k; r.fk();
    if (kind === 'startle') {
      bendTorso(r, -0.14 * k, 0.12 * k);
      bendHead(r, 0.08 * k, -0.1 * k);
      for (const s of SIDES) raiseShoulder(r, s, 0.18 * k);
      r.rot(JAW, -0.22 * k);
      for (const s of SIDES) {
        const h = r.at[hand(s)].clone(); h.y += 0.1 * k; h.z -= 0.08 * k;
        putHand(r, s, h);
      }
    } else {
      bendTorso(r, 0.18 * k, -0.25 * k, 0.08 * k);
      bendHead(r, 0.15 * k, -0.2 * k);
      for (const s of SIDES) raiseShoulder(r, s, 0.2 * k, 0.1 * k);
      for (const s of SIDES) {
        const h = r.carry(HEAD, sx(s) * 0.12, r.rest[HEAD].y - 0.02 - s * 0.06, r.rest[HEAD].z - 0.2);
        putHand(r, s, r.at[hand(s)].clone().lerp(h, 0.6 * k));
      }
    }
    for (const s of SIDES) putFoot(r, s, E.feet[s], E.soles[s]);
    r.fk();
  });
}

function stagger(like: Clip, src: Clip, rig: Rig): Clip {
  const rest = posed(src, twin(rig), 0);
  return baked({ ...like, fade: 0.06 }, rig, 20, (r, t) => {
    posed(src, r, t);
    const E = ends(r);
    amplify(r, rest, 0.9, SPINE, thigh(0));
    const k = track(t, 0, 0, 0.22, 1, 0.45, 0.7, 1, 0);
    const step = track(t, 0.05, 0, 0.3, 1, 0.55, 1, 0.95, 0);
    const lift = bump(0.05, 0.15, 0.2, 0.3, t) + bump(0.58, 0.72, 0.78, 0.93, t);
    r.root.x += 0.05 * k; r.root.z += 0.1 * k; r.root.y -= 0.06 * k; r.fk();
    swingBy(r, HIPS, -0.06 * k, 0.2 * k);
    bendTorso(r, -0.04 * k, 0.18 * k, 0.08 * k);
    bendHead(r, 0.15 * k, -0.3 * k);
    putFoot(r, 0, E.feet[0], E.soles[0]);
    const f = E.feet[1].clone(); f.z += 0.24 * step; f.x += 0.05 * step; f.y += 0.07 * lift;
    putFoot(r, 1, f, E.soles[1]);
    for (const s of SIDES) {
      const h = r.at[hand(s)].clone();
      h.x += sx(s) * 0.14 * k; h.y += 0.04 * k; h.z -= 0.06 * k;
      putHand(r, s, h);
    }
    r.fk();
  });
}

function dodge(idle: Clip, rig: Rig): Clip {
  const like: Clip = { name: 'react_dodge', dur: 0.75, loop: false, fade: 0.08, upper: true, pose: idle.pose };
  return baked(like, rig, 20, (r, t) => {
    posed(idle, r, 0);
    const k = track(t, 0, 0.6, 0.15, 1, 0.7, 0.85, 1, 0.3);
    bendTorso(r, 0.45 * k, 0.15 * k);
    bendHead(r, -0.15 * k, 0.5 * k);
    for (const s of SIDES) {
      raiseShoulder(r, s, 0.2 * k);
      const at = r.carry(CHEST, sx(s) * 0.45, 1.4 - s * 0.12, -0.2);
      arm(r, s, k, at, V(sx(s), -0.6, 0.4), V(0, -0.3, -1), V(sx(s) * 0.3, 0.6, -0.6), -0.2);
    }
    r.rot(JAW, -0.2 * k);
    r.fk();
  });
}

export function reactClips(library: readonly Clip[], rig: Rig): Clip[] {
  bakeBlows(library, rig);
  const get = (n: string) => library.find((c) => c.name === n);
  const take = (n: string) => { const c = get(n); return c && !TAKEN.has(c.pose) && !ALL_CLIPS.some((o) => o.pose === c.pose) ? c : undefined; };
  const out: Clip[] = [];
  const add = (n: string, f: (c: Clip) => Clip) => { const c = take(n); if (c) out.push(f(c)); };
  add('punch', (c) => punch(c, rig));
  add('punch2', (c) => punch(c, rig));
  add('hit', (c) => hit(c, rig));
  const fall = take('down'), rise = take('get_up');
  if (fall && rise) out.push(down(fall, rig), getUp(rise, rig));
  add('startle', (c) => jolt(c, rig, 'startle'));
  add('flinch', (c) => jolt(c, rig, 'flinch'));
  const h = take('hit'), st = get('stagger'), idle = get('idle');
  if (h && st && !TAKEN.has(st.pose)) out.push(stagger(st, h, rig));
  if (idle && !get('react_dodge')) out.push(dodge(idle, rig));
  return out;
}
