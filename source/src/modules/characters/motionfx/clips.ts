import { Quaternion } from 'three/webgpu';
import type { Clip } from '../anims.ts';
import type { ActionAnim, ReactionAnim } from '../api.ts';
import { HEAD, HIPS, JAW, NB, Rig, foot, shin, sx, thigh, upper } from '../rig.ts';
import { TAU, V, SIDES, air, akimbo, arm, body, bump, chestPt, clamp, ease, env, feet, gesture, hang, inChest, look, loop, mix, onThigh, once, plant, sin, torso, track, tuck } from './pose.ts';


const vault = air('vault', 0.7, (r, t) => {
  const over = bump(0.05, 0.35, 0.6, 0.95, t), hand = bump(0.03, 0.22, 0.6, 0.8, t);
  const crouch = track(t, 0, 0.08, 0.12, 0.12, 0.8, 0.1, 0.92, 0.13, 1, 0.08);
  r.root.set(0.08 * over, -crouch - 0.33 * over, 0);
  r.bend(HIPS, 0.12 + 0.05 * over, 0.35 * over, -0.5 * over);
  torso(r, track(t, 0, 0.25, 0.4, 0.35, 1, 0.2), -0.25 * over, -0.05 * over);
  look(r, -0.3, -0.1 * over, 0.4 * over);
  r.fk();
  const lead = ease(0.08, 0.42, t) * (1 - ease(0.6, 0.95, t));
  tuck(r, 1, mix(0.1, 0.42, over), mix(0.7, 0.08, lead), track(t, 0, -0.1, 0.3, -0.2, 0.6, -0.4, 1, -0.15), -0.3 * (1 - over), 0.3 + over);
  tuck(r, 0, mix(-0.1, 0.25, over), mix(0.75, 0.3, over), track(t, 0, 0.25, 0.5, -0.1, 1, 0.2), -0.5, 0.2 + 0.8 * over);
  hang(r, 0, 0.6, 0.3, 0.9);
  hang(r, 1, mix(0.2, 0.5, over), mix(0.25, 1.2, over), mix(1.1, 0.5, over), 0.2);
  arm(r, 0, hand, V(-0.3, r.at[HIPS].y - 0.4, track(t, 0.05, -0.4, 0.4, -0.05, 0.8, 0.3)), V(-1, 0.2, 0.3), V(0, -1, 0), V(0, -0.1, -1), 0);
  r.fk();
  raise(r, 0.04);
});

const mantle = air('mantle', 0.8, (r, t) => {
  const reach = 1 - ease(0.15, 0.55, t), push = bump(0.05, 0.35, 0.65, 1, t), grip = bump(-0.2, 0.1, 0.6, 0.85, t);
  const hy = r.rest[HIPS].y;
  r.root.set(0, track(t, 0, 0, 0.2, -0.12, 0.55, -0.38, 0.75, -0.3, 1, -0.012), track(t, 0, 0.05, 0.5, 0.12, 1, 0));
  r.bend(HIPS, 0.5 * push); torso(r, 0.45 * push, 0.12 * push); look(r, -0.65 * push - 0.25 * reach);
  for (const s of SIDES) { r.shrug(s, 0.18 * reach, 0.12 * push); hang(r, s, mix(0.02, 0.8, push), 0.13 + 0.2 * push, 0.2 + 0.5 * push); }
  r.fk();
  const y = clamp(hy + r.root.y + track(t, 0, 0.75, 0.3, 0.2, 0.55, -0.45, 1, -0.45), 0.12, 2);
  for (const s of SIDES) {
    arm(r, s, grip, V(sx(s) * 0.24, y, track(t, 0, -0.32, 0.4, -0.3, 0.8, -0.22)), V(sx(s), mix(0, -0.6, reach), mix(0.8, 0, reach)), V(0, mix(-1, 0, reach), -reach - 0.1), V(0, reach, -1 + reach * 0.8), 0.4);
    const on = s ? ease(0.2, 0.55, t) : ease(0.5, 0.88, t), end = ease(0.8, 1, t), free = 1 - ease(0.55, 0.9, t);
    const lifted = s ? 0.05 + 0.25 * bump(0.15, 0.35, 0.4, 0.6, t) * (1 - on * 0.5) : 0.06 * free;
    r.leg(s, sx(s) * mix(0.15, 0.11, end), r.rest[foot(0)].y + (1 - on) * (s ? 0.12 : 0.05) * (1 - end) + lifted * (1 - end),
      mix(mix(s ? 0 : 0.15, s ? -0.2 : -0.08, on), s ? 0.02 : -0.02, end), -0.6 * (1 - on), -sx(s) * 0.1, 0.1 + 0.4 * (1 - end));
  }
  r.fk(); raise(r, 0.02);
});

function dodge(name: string, dx: number, dz: number): Clip {
  return once(name, 0.45, (r, t) => {
    const k = track(t, 0, 0, 0.22, 1, 0.5, 0.9, 1, 0), hop = bump(0.08, 0.3, 0.4, 0.62, t);
    body(r, dx * 0.12 * k, 0.05 + 0.13 * k - 0.05 * hop, dz * 0.12 * k, 0.15 + (-dz * 0.35 + 0.15 * Math.abs(dx)) * k, -dx * 0.3 * k, dx * 0.3 * k, -0.15 * k + dz * 0.2 * k, dx * 0.3 * k, -dx * 0.2 * k);
    const stride = dx || 0;
    for (const s of SIDES) {
      const leads = stride ? sx(s) === stride : !!s === dz > 0, o = (leads ? 0.32 : -0.3) * k;
      plant(r, s, sx(s) * 0.13 + (stride === -sx(s) ? dx * o * 0.6 : dx * o), dz * o + (dx ? (leads ? -0.05 : 0.08) * k : 0), leads ? 0 : -0.5 * k, (leads ? 0.08 : 0.05) * hop, -sx(s) * 0.15, 0.25);
      hang(r, s, 0.3 + 0.3 * k + (leads ? -0.4 : 0.4) * k * Math.abs(dz), 0.25 + 0.35 * k, 0.8 + 0.7 * k, 0.5, 0.3);
    }
    r.fk();
  }, { fade: 0.06 });
}

function raise(r: Rig, floor = 0.05) {
  let lo = Infinity;
  for (const p of r.at) lo = Math.min(lo, p.y);
  if (lo < floor) { r.root.y += floor - lo; r.fk(); }
}

const spin = new Quaternion(), ROLL = V(0.96, 0, 0.28).normalize();
const roll = air('roll', 0.75, (r, t) => {
  const ball = bump(0, 0.22, 0.68, 1, t), a = TAU * mix(clamp((t - 0.08) / 0.8), ease(0.08, 0.88, t), 0.5);
  r.root.set(0, -0.1, 0);
  r.bend(HIPS, 0.15 + 0.5 * ball);
  r.local[HIPS].premultiply(spin.setFromAxisAngle(ROLL, -a));
  torso(r, 0.3 + 0.6 * ball); look(r, -0.2 + 0.8 * ball, 0.4 * ball);
  r.fk();
  for (const s of SIDES) {
    r.rot(thigh(s), mix(s ? 0.1 : 0.75, 2.1 - s * 0.3, ball), 0, sx(s) * 0.15 * ball);
    r.rot(shin(s), -mix(0.6, 2.1, ball));
    r.rot(foot(s), -0.3 * ball);
    r.swing(s, mix(0.5, 1.2, ball), 0.25, mix(0.9, 1.7, ball), 0.4);
    r.grip(s, 0.4);
  }
  r.fk();
  let lo = Infinity;
  for (let i = 0; i < NB; i++) lo = Math.min(lo, r.at[i].y - (i === HEAD ? 0.14 : i < 3 ? 0.13 : i < 16 && i !== 3 ? 0.02 : 0.07) * mix(0.4, 1, ball));
  r.root.y -= lo;
  r.fk(); raise(r, 0.02);
});

const landHard = once('land_hard', 0.9, (r, t) => {
  const k = track(t, 0, 0.55, 0.15, 1, 0.5, 0.95, 1, 0);
  body(r, 0, 0.56 * k, 0.1 * k, 1.0 * k, 0.15 * k, 0, -0.55 * k, -0.15 * k);
  plant(r, 0, -mix(0.11, 0.2, k), -mix(0.02, 0.18, k), 0, 0, 0.2, 0.3);
  plant(r, 1, mix(0.11, 0.16, k), mix(0.02, 0.35, k), -0.9 * k, 0);
  hang(r, 0, 0.02 - 0.6 * k, 0.13 + 0.8 * k, 0.2 + 0.3 * k, 0.1);
  arm(r, 1, ease(0.4, 0.9, k), V(0.15, 0.05, -0.38), V(1, 0.2, 0.5), V(0, -1, 0), V(0, -0.2, -1), 0.8);
  r.fk();
}, { fade: 0.06, impact: 0.14 });

const stumble = once('stumble', 1.1, (r, t) => {
  const k = track(t, 0, 0.2, 0.2, 1, 0.5, 0.7, 0.75, 0.3, 1, 0);
  body(r, 0.05 * sin(t, 1.5) * k, 0.12 * k, -0.06 * k, 0.65 * k, 0.2 * sin(t, 1.2) * k, 0.12 * sin(t, 1.5) * k, -0.4 * k);
  plant(r, 0, -0.13 - 0.04 * k, -0.02 + track(t, 0.05, 0, 0.2, -0.3, 0.45, 0.12, 0.7, 0), 0, 0.08 * (bump(0.05, 0.12, 0.13, 0.22, t) + bump(0.5, 0.58, 0.6, 0.7, t)));
  plant(r, 1, 0.14 + 0.04 * k, 0.02 + track(t, 0, 0, 0.2, 0.18, 0.45, -0.25, 0.85, 0), -0.4 * bump(0, 0.2, 0.22, 0.3, t), 0.1 * bump(0.25, 0.33, 0.34, 0.44, t));
  for (const s of SIDES) hang(r, s, 0.1 + (0.9 + 0.6 * sin(t, 2, s * 0.5)) * k, 0.15 + 0.8 * k, 0.3 + 0.5 * k, 0);
  r.fk();
}, { fade: 0.08 });

export function getUp(fallen: Clip['pose']): Clip {
  let from: Rig | undefined;
  return air('get_up', 1.2, (r, t) => {
    from ??= new Rig(r.rest.flatMap((p) => p.toArray()));
    from.reset(); fallen(from, 1);
    const sit = ease(0.05, 0.35, t), crouch = ease(0.3, 0.65, t), stand = ease(0.6, 1, t);
    const y = track(t, 0, 0.16, 0.3, 0.2, 0.65, 0.5, 1, r.rest[HIPS].y - 0.012), z = track(t, 0, 0.4, 0.3, 0.4, 0.65, 0.12, 1, 0);
    r.root.set(0, y - r.rest[HIPS].y, z);
    r.bend(HIPS, track(t, 0, -1.3, 0.32, -0.35, 0.65, 0.55, 1, 0.01), 0.15 * bump(0.3, 0.5, 0.6, 0.9, t));
    torso(r, track(t, 0, 0.2, 0.3, 0.6, 0.65, 0.35, 1, 0.01));
    look(r, track(t, 0, 0.3, 0.3, 0, 0.65, -0.6, 1, -0.02));
    r.fk();
    for (const s of SIDES) {
      const fz = track(t, 0, -0.35, 0.35, s ? -0.02 : -0.12, 0.7, s ? 0.12 : -0.15, 1, s ? 0.02 : -0.02);
      r.leg(s, sx(s) * mix(0.17, 0.11, stand), r.rest[foot(0)].y + (1 - sit) * 0.03, fz, mix(0.9, s ? -0.5 * (1 - stand) : 0, sit), -sx(s) * 0.12, mix(0.35, 0.1, stand));
      hang(r, s, mix(mix(0.4, 0.5, crouch), 0.02, stand), mix(0.5, 0.13, crouch), 0.3);
      arm(r, s, 1 - ease(0.3, s ? 0.55 : 0.45, t), V(sx(s) * 0.3, 0.06, z + 0.12), V(sx(s) * 0.5, 0, 1), V(0, -1, 0), V(sx(s) * 0.4, -0.2, -1), 0);
    }
    const k = ease(0, 0.25, t);
    if (k < 1) { for (let i = 0; i < NB; i++) r.local[i].slerp(from.local[i], 1 - k); r.root.lerp(from.root, 1 - k); }
    r.fk(); raise(r, 0.03);
  }, { fade: 0.2 });
}



function pass(name: string, give: boolean) {
  return gesture(name, 1, (r, t) => {
    const k = bump(0, give ? 0.38 : 0.42, 0.58, 1, t), take = ease(0.45, 0.55, t);
    body(r, 0, 0, -0.03 * k, 0.03 + 0.1 * k, (give ? 0.2 : 0.12) * k, 0, 0.12 * k + 0.1 * bump(0.4, 0.5, 0.55, 0.7, t), -0.15 * k);
    feet(r);
    r.shrug(1, 0, 0.15 * k);
    arm(r, 1, k, V(0.04, 1.1, -0.45), V(0.5, -1, 0.3), V(-0.3, give ? 0.8 : 1, 0), V(-0.2, 0.05, -1), give ? mix(0.6, -0.1, take) : mix(-0.2, 0.6, take));
    if (!give) hang(r, 0, 0.02 + 0.25 * k, 0.13, 0.2 + 0.9 * k, 0);
    r.fk();
  }, 0.5);
}

const throwBall = gesture('throw', 0.8, (r, t) => {
  const k = env(t, 0.25, 0.3), wind = ease(0, 0.32, t), out = ease(0.32, 0.52, t), fling = bump(0.3, 0.5, 0.6, 1, t);
  const twist = mix(-0.8, 0.75, out) * k;
  body(r, 0, 0.06 * k + 0.04 * fling, mix(0.06, -0.12, out) * k, 0.03 + mix(-0.1, 0.4, out) * k, twist, mix(0.1, -0.05, out) * k, -mix(-0.1, 0.35, out) * k, -twist * 0.9);
  plant(r, 0, -0.13, -0.02 - 0.28 * k, 0, 0.07 * bump(0.1, 0.22, 0.25, 0.38, t));
  plant(r, 1, 0.14, 0.02 + 0.18 * k, -0.6 * fling, 0, -0.4 * k - 0.1);
  r.shrug(1, 0.15 * k * (1 - out), 0.2 * fling);
  const a = out;
  const at = chestPt(r, track(t, 0.3, 0.4, 0.48, 0.18, 0.75, -0.1), track(t, 0.3, 1.52, 0.42, 1.72, 0.52, 1.5, 0.75, 1.08), track(t, 0.3, 0.2, 0.44, -0.25, 0.52, -0.45, 0.7, -0.38));
  arm(r, 1, k, at, inChest(r, 1, -0.6, mix(0.4, -0.2, a)), inChest(r, -0.5, -0.3 * a, -1), inChest(r, 0, 1 - 1.2 * a, -0.3 - a), t < 0.48 ? 0.6 : -0.2);
  hang(r, 0, 0.05 + (1.4 * wind * (1 - fling) - 0.3 * fling) * k, 0.15 + 0.25 * k, 0.3 + 0.6 * fling, 0.2);
  r.fk();
}, 0.38);

const catchBall = gesture('catch', 0.7, (r, t) => {
  const k = env(t, 0.3, 0.4), give = ease(0.38, 0.6, t);
  body(r, 0, 0.05 * k, 0.03 * give * k, -0.02 + 0.1 * give * k, 0, 0, -0.2 * (1 - give) * k + 0.2 * give * k);
  feet(r, 0.13);
  for (const s of SIDES) arm(r, s, k, chestPt(r, sx(s) * mix(0.14, 0.13, give), mix(1.45, 1.15, give), mix(-0.46, -0.26, give)), V(sx(s) * 0.6, -1, 0.2), V(-sx(s), 0, -0.6 + 0.5 * give), V(-sx(s) * 0.2, 0.6, -1), mix(-0.3, 0.4, give));
  r.fk();
}, 0.28);

const pickUp = once('pick_up', 1.3, (r, t) => {
  const k = bump(0, 0.4, 0.55, 1, t);
  body(r, 0.02 * k, 0.5 * k, 0.12 * k, 0.02 + 1.15 * k, 0.15 * k, 0.05 * k, -0.45 * k + 0.1 * k, -0.1 * k, 0, 0.55);
  plant(r, 0, -0.17, -0.1, 0, 0, 0.25, 0.45); plant(r, 1, 0.17, 0.08, -0.6 * k, 0, -0.25, 0.4);
  r.shrug(1, 0, 0.2 * k);
  arm(r, 1, k, V(0.08, 0.14, -0.38), V(0.7, 0.3, 0.8), V(-0.2, -1, 0.3), V(-0.1, -0.7, -0.7), t < 0.48 ? -0.1 : 0.7);
  onThigh(r, 0, k, r.at[shin(0)], r.at[thigh(0)]);
  r.fk();
}, { impact: 0.62, fade: 0.2 });

const highFive = gesture('high_five', 0.8, (r, t) => {
  const k = env(t, 0.3, 0.4), slap = bump(0.3, 0.42, 0.45, 0.65, t);
  body(r, 0, 0, -0.04 * slap, 0.02 + 0.06 * slap, 0.25 * k, 0, -0.12 * k, -0.2 * k);
  for (const s of SIDES) plant(r, s, sx(s) * 0.11, s ? 0.02 : -0.02, -0.25 * slap);
  r.shrug(1, 0.12 * k, 0.12 * slap); r.rot(JAW, -0.15 * slap);
  arm(r, 1, k, V(0.16, 1.6, -0.26 - 0.2 * slap), V(1, -1, 0), V(-0.1, 0, -1), V(0.05, 1, -0.15), -0.35);
  r.fk();
}, 0.34);


const nod = gesture('nod', 1, (r, t) => { const k = env(t); body(r, 0, 0, 0, 0.02 + 0.03 * k, 0, 0, -0.02 + (0.12 + 0.16 * sin(t, 2.5, -0.2)) * k); feet(r); });
const shakeHead = gesture('shake_head', 1.1, (r, t) => { const k = env(t); body(r, 0, 0, 0, 0.03, 0.04 * sin(t, 3) * k, 0, -0.02 + 0.12 * k, 0.42 * sin(t, 3) * k); feet(r); });
const shrug = gesture('shrug', 1.2, (r, t) => {
  const k = env(t, 0.28, 0.35);
  body(r, 0, 0.01 * k, 0, 0.02 - 0.06 * k, 0, 0.03 * k, 0, 0.1 * k, 0.16 * k);
  feet(r);
  for (const s of SIDES) { r.shrug(s, 0.28 * k); arm(r, s, k, chestPt(r, sx(s) * 0.33, 1.1, -0.24), V(sx(s) * 0.1, -1, 0.6), V(-sx(s) * 0.2, 1, 0), V(sx(s) * 0.6, 0.1, -1), -0.3); }
  r.fk();
});
const point = gesture('point', 1.4, (r, t) => {
  const k = env(t, 0.2, 0.25), jab = 0.03 * bump(0.2, 0.28, 0.3, 0.4, t);
  body(r, 0, 0, 0, 0.03, 0.25 * k, 0, -0.04, -0.25 * k); feet(r);
  r.shrug(1, 0.05 * k, 0.12 * k);
  arm(r, 1, k, V(r.at[upper(1)].x - 0.08, 1.4, r.at[upper(1)].z - 0.44 - jab), V(0.8, -1, 0.2), V(-1, -0.4, 0), V(0, 0.05, -1), 0.7);
  r.fk();
});


const stretch = once('stretch', 3.2, (r, t) => {
  const up = bump(0.05, 0.3, 0.72, 0.95, t), side = track(t, 0.3, 0, 0.45, 1, 0.65, -1, 0.78, 0), yawn = bump(0.2, 0.3, 0.4, 0.5, t);
  body(r, -0.03 * side, 0, 0.02 * up, 0.02 - 0.16 * up, 0, 0.3 * side, -0.25 * up, 0, 0.1 * side, 0.3);
  for (const s of SIDES) {
    plant(r, s, sx(s) * 0.12, s ? 0.02 : -0.02, -0.3 * yawn);
    r.shrug(s, 0.25 * up);
    const wide = ease(0, 0.6, up), over = ease(0.5, 1, up);
    r.swing(s, 0.02 + 0.15 * up, 0.13 + 2.3 * wide + 0.3 * over, 0.2 + 0.5 * bump(0, 0.4, 0.5, 1, up) + 0.35 * over, mix(0.15, -1.4, wide), 0.2);
    r.grip(s, 0.2);
  }
  r.rot(JAW, -0.3 * yawn); r.fk();
}, { fade: 0.3 });

const lookAround = once('look_around', 3.4, (r, t) => {
  const g = track(t, 0, 0, 0.2, 1.1, 0.4, 1.15, 0.62, -1, 0.8, -1.05, 1, 0), k = env(t);
  body(r, 0.015 * g, 0, 0, 0.02, 0.4 * g, 0, -0.06 * k, 0.65 * g, 0, 0.35);
  feet(r);
}, { fade: 0.3 });

const checkWatch = once('check_watch', 2.2, (r, t) => {
  const k = env(t, 0.25, 0.28);
  body(r, 0, 0, 0, 0.02 + 0.05 * k, -0.08 * k, 0, 0.5 * k, 0.15 * k); feet(r);
  r.shrug(0, 0.05 * k, 0.1 * k);
  arm(r, 0, k, chestPt(r, -0.03, 1.18, -0.28), V(-0.7, -1, 0.2), V(0, -1, 0.2), V(1, 0.1, -0.3), 0.4);
  r.fk();
}, { upper: true, fade: 0.25 });

const breath = loop('catch_breath', 1.6, (r, t) => {
  const b = sin(t);
  body(r, 0, 0.13 + 0.008 * b, 0.12, 0.95 - 0.05 * b, 0, 0, -0.55 + 0.05 * b, 0, 0, 0.55);
  for (const s of SIDES) { r.shrug(s, 0.08 + 0.08 * b, 0.1); plant(r, s, sx(s) * 0.18, 0, 0, 0, -sx(s) * 0.2, 0.35); }
  r.fk();
  for (const s of SIDES) onThigh(r, s, 1, r.at[shin(s)], r.at[thigh(s)]);
  r.rot(JAW, -0.15 - 0.08 * b); r.fk();
}, { fade: 0.35 });

const hips = loop('hands_on_hips', 5, (r, t) => {
  const w = sin(t), b = sin(t, 2);
  body(r, 0.02 * w, 0, 0, -0.02 + 0.015 * b, 0.05 * w, 0.03 * w, -0.03, 0.3 * sin(t, 1, 0.2));
  feet(r, 0.14);
  for (const s of SIDES) akimbo(r, s);
}, { fade: 0.35 });

const crossed = loop('idle4', 5, (r, t) => {
  const w = sin(t), b = sin(t, 2);
  body(r, -0.025 + 0.01 * w, 0.005, 0.01, -0.03 + 0.012 * b, 0.12, -0.04, 0, 0.2 * sin(t, 1, 0.3) - 0.1, 0.04);
  plant(r, 0, -0.1, 0.02); plant(r, 1, 0.15, -0.08, 0, 0, -0.35);
  for (const s of SIDES) r.shrug(s, 0.02, 0.12);
  arm(r, 0, 1, chestPt(r, 0.1, 1.17, -0.13), V(-0.6, -1, 0.2), V(0, 0.2, 1), V(1, 0.3, 0.3), 0.3);
  arm(r, 1, 1, chestPt(r, -0.11, 1.2, -0.17), V(0.6, -1, 0.2), V(0, -0.2, 1), V(-1, 0.25, 0.4), 0.3);
}, { fade: 0.4 });


const pump = loop('cheer_pump', 1.2, (r, t) => {
  const p = Math.pow(0.5 + 0.5 * Math.cos(TAU * t * 2), 2), yay = 0.5 + 0.5 * sin(t);
  body(r, 0.01, 0.03 + 0.05 * p, 0, 0.08 + 0.15 * p, 0.2 + 0.15 * yay, -0.06, -0.2 - 0.1 * p, -0.2);
  plant(r, 0, -0.16, -0.08); plant(r, 1, 0.15, 0.1, -0.1 * p, 0, -0.4);
  r.shrug(1, 0.12 * (1 - p)); r.rot(JAW, -0.2 - 0.15 * p);
  arm(r, 1, 1, chestPt(r, mix(0.36, 0.32, p), mix(1.74, 1.42, p), mix(-0.12, -0.2, p)), V(1, -1, 0), V(-1, 0, -0.3), V(0.1, 1, -0.1), 1);
  arm(r, 0, 1, chestPt(r, -0.25, 1.08 + 0.04 * p, -0.2), V(-0.6, -1, 0.8), V(0.8, 0.5, 0), undefined, 1);
  r.fk();
}, { upper: true, fade: 0.2 });

const hop = loop('cheer_jump', 1, (r, t) => {
  const y = track(t, 0, -0.13, 0.12, -0.1, 0.32, 0.24, 0.42, 0.26, 0.62, 0, 0.72, -0.1, 1, -0.13), fly = Math.max(0, y);
  const lift = ease(0.05, 0.3, t) * (1 - ease(0.65, 0.95, t)), sway = sin(t);
  body(r, 0, -y, 0.03 - 0.03 * lift, 0.3 - 0.38 * lift, 0.08 * sway, 0, -0.3, 0);
  r.rot(JAW, -0.3);
  for (const s of SIDES) {
    if (y > -0.02) r.leg(s, sx(s) * 0.15, r.rest[foot(0)].y + fly + 0.09, (s ? 0.04 : 0) + 0.25 * fly, -0.7, 0);
    else plant(r, s, sx(s) * 0.15, s ? 0.04 : 0, -0.3 * clamp(1 + y / 0.08));
    r.shrug(s, 0.2 * lift);
    arm(r, s, 1, chestPt(r, sx(s) * mix(0.25, 0.4, lift), mix(1.2, 1.8, lift), mix(-0.25, -0.05, lift)), V(sx(s), -0.7, 0), V(-sx(s) * 0.4, 0, -1), V(sx(s) * 0.4, 1, 0), -0.3);
  }
  r.fk();
}, { planted: false, fade: 0.15 });

const clap = loop('clap', 0.8, (r, t) => {
  const o = Math.abs(Math.sin(TAU * t)), b = sin(t);
  body(r, 0.01 * b, 0.005, 0, 0.05, 0.12, 0.02 * b, -0.04 + 0.03 * o, -0.12);
  feet(r);
  for (const s of SIDES) { r.shrug(s, 0, 0.1); arm(r, s, 1, chestPt(r, sx(s) * (0.05 + 0.11 * o), 1.2 + s * 0.02, -0.25), V(sx(s), -1, 0.3), V(-sx(s), 0, 0), V(-sx(s) * 0.15, 0.55, -1), 0); }
}, { upper: true });

const dance = loop('dance', 2, (r, t) => {
  const sw = sin(t), tw = sin(t, 2), beat = Math.abs(Math.sin(TAU * 2 * t));
  body(r, 0.08 * sw, 0.03 + 0.06 * (1 - beat), 0, 0.08, 0.4 * tw, -0.14 * sw, 0.02 + 0.12 * (1 - beat), -0.3 * tw, 0.1 * sw, 0.5);
  for (const s of SIDES) {
    const off = Math.max(0, -sx(s) * sw);
    plant(r, s, sx(s) * (0.17 - 0.05 * off), 0.04 * sx(s) * tw, -0.4 * off, 0.04 * off, -sx(s) * 0.25 + 0.2 * tw, 0.3);
    r.shrug(s, 0.1 * sx(s) * tw);
    const g = ease(0.2, 1, sin(t, 1, s * 0.5));
    r.swing(s, mix(0.6 + 0.2 * tw * sx(s), 2.4, g), mix(0.3, 0.5, g), mix(1.6, 0.6, g) + 0.25 * beat, mix(0.5, -0.6, g), 0.2);
    r.grip(s, mix(0.8, 0.2, g));
  }
  r.fk();
}, { frames: 32 });

const slouch = loop('idle2', 6, (r, t) => {
  const w = sin(t), b = sin(t, 2);
  body(r, 0.035 + 0.008 * w, 0.012, 0.01, 0.015 * b, -0.1, 0, -0.02, 0.35 * sin(t, 1, 0.25) + 0.1, 0.05);
  r.bend(HIPS, 0, -0.04, -0.07); torso(r, 0.015 * b, -0.06, 0.1); r.fk();
  plant(r, 1, 0.09, 0.03); plant(r, 0, -0.16, -0.1, -0.12, 0, 0.4, 0.3);
  akimbo(r, 1);
}, { fade: 0.4 });
const clasp = loop('idle3', 6, (r, t) => {
  const w = sin(t), b = sin(t, 2);
  body(r, 0.015 * w, 0, 0, 0.02 + 0.012 * b, 0.05 * w, 0.02 * w, 0.02, -0.3 * sin(t, 1, 0.1));
  feet(r, 0.13);
  for (const s of SIDES) r.shrug(s, 0, 0.1);
  arm(r, 0, 1, chestPt(r, -0.08, 1.04, -0.17), V(-1, -0.5, 0.4), V(0.3, -0.2, 1), V(1, -0.3, -0.2), 0.3);
  arm(r, 1, 1, chestPt(r, 0.08, 1.05, -0.19), V(1, -0.5, 0.4), V(-0.3, -0.2, 1), V(-1, -0.3, -0.1), 0.4);
}, { fade: 0.4 });
const loosen = once('idle_loosen', 3, (r, t) => {
  const k = env(t, 0.2, 0.25), c = Math.sin(TAU * 3 * t), d = Math.cos(TAU * 3 * t);
  body(r, 0, 0.005 * k, 0, 0.02 - 0.05 * k + 0.03 * d * k, 0, 0, 0.04 * k, 0, 0.25 * sin(t, 1.25) * k);
  for (const s of SIDES) { r.shrug(s, (0.12 + 0.12 * c) * k, 0.12 * d * k); hang(r, s, 0.02 - 0.08 * d * k, 0.13 + 0.06 * k, 0.25); }
  feet(r);
}, { fade: 0.3, frames: 36 });

export const ACTION_CLIPS: Record<Exclude<ActionAnim, 'get_up' | 'leap_left' | 'leap_right' | ReactionAnim>, Clip> = {
  vault, mantle, dodge: dodge('dodge', 0, -1), dodge_left: dodge('dodge_left', -1, 0), dodge_right: dodge('dodge_right', 1, 0), dodge_back: dodge('dodge_back', 0, 1),
  roll, land_hard: landHard, stumble,
  handoff: pass('handoff', true), receive: pass('receive', false), throw: throwBall, catch: catchBall, pick_up: pickUp, high_five: highFive,
  nod, shake_head: shakeHead, shrug, point, stretch, look_around: lookAround, check_watch: checkWatch, catch_breath: breath, hands_on_hips: hips,
  cheer_pump: pump, cheer_jump: hop, clap, dance,
};
export const MORE_IDLES: Clip[] = [slouch, clasp, crossed, loosen];
