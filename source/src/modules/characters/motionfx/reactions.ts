import type { Clip } from '../anims.ts';
import { FILMING, film } from '../climb/film/film.ts';
import type { ReactionAnim } from '../api.ts';
import { HEAD, JAW, type Rig, shin, sx, thigh, toe } from '../rig.ts';
import { SIDES, TAU, V, akimbo, arm, body, bump, chestPt, ease, env, feet, inHead, loop, mix, onThigh, once, plant, sin, track } from './pose.ts';

const mouth = (r: Rig, x: number, y: number, z: number) => r.carry(HEAD, x, 1.53 + y, -0.12 + z);
const phone = { item: 'phone', side: 1 };

export const REACTIONS: Record<ReactionAnim, Clip> = {
  stagger: once('stagger', 0.6, (r, t) => {
    const k = track(t, 0, 0.3, 0.3, 1, 1, 0);
    body(r, 0.03 * k, 0.07 * k, 0.12 * k, -0.25 * k, 0.25 * k, 0.08 * k, 0.2 * k, -0.2 * k);
    plant(r, 0, -0.12, -0.05); plant(r, 1, 0.14, 0.02 + 0.28 * k, 0, 0.07 * bump(0, 0.15, 0.16, 0.3, t));
    for (const s of SIDES) { r.swing(s, 0.1 + 0.6 * k, 0.15 + 0.5 * k, 0.3 + 0.6 * k, 0.2); r.grip(s, 0); }
    r.fk();
  }, { fade: 0.06 }),

  flinch: once('flinch', 0.6, (r, t) => {
    const k = bump(-0.1, 0.25, 0.55, 1.15, t);
    body(r, 0, 0.08 * k, 0.05 * k, 0.05 + 0.1 * k, 0.35 * k, 0, 0.2 * k, 0.3 * k);
    feet(r, 0.13);
    for (const s of SIDES) { r.shrug(s, 0.2 * k); arm(r, s, k, mouth(r, sx(s) * 0.1, -0.08 + s * 0.05, -0.12 - s * 0.04), V(sx(s) * 0.6, -1, 0), V(0, 0, -1), V(-sx(s) * 0.4, 1, 0), 0.1); }
    r.fk();
  }, { fade: 0.06, upper: true }),

  startle: once('startle', 1, (r, t) => {
    const k = track(t, 0, 0.2, 0.15, 1, 0.6, 0.8, 1, 0);
    body(r, 0, 0.05 * k, 0.06 * k, -0.15 * k, 0, 0, 0.1 * k);
    plant(r, 0, -0.13, -0.02); plant(r, 1, 0.14, 0.02 + 0.16 * k);
    r.rot(JAW, -0.25 * k);
    for (const s of SIDES) { r.shrug(s, 0.2 * k); arm(r, s, k, chestPt(r, sx(s) * 0.17, 1.3, -0.24), V(sx(s) * 0.6, -1, 0.2), V(0, 0, -1), V(sx(s) * 0.1, 1, -0.1), -0.3); }
    r.fk();
  }, { fade: 0.06, upper: true }),

  gasp: once('gasp', 1.6, (r, t) => {
    const k = env(t, 0.15, 0.3);
    body(r, 0, 0, 0.03 * k, -0.12 * k, 0, 0, 0.05 * k);
    feet(r);
    r.rot(JAW, -0.3 * k * (1 - ease(0.5, 0.8, t)));
    for (const s of SIDES) r.shrug(s, 0.15 * k);
    arm(r, 1, k, mouth(r, 0.05, -0.12, -0.07), V(0.4, -1, 0), V(0, 0, 1), V(-0.4, 1, 0), 0.1);
    arm(r, 0, k, chestPt(r, -0.09, 1.22, -0.19), V(-0.6, -1, 0.3), V(0.2, 0, 1), V(1, 0.6, 0), 0);
    r.fk();
  }, { fade: 0.12, upper: true, frames: 24 }),

  duck: once('duck', 1.2, (r, t) => {
    const k = bump(-0.1, 0.18, 0.7, 1, t);
    body(r, 0, 0.3 * k, 0.1 * k, 0.02 + 0.75 * k, 0, 0, 0.1 * k);
    for (const s of SIDES) {
      plant(r, s, sx(s) * mix(0.11, 0.17, k), 0, -0.2 * k, 0, -sx(s) * 0.2, 0.1 + 0.3 * k);
      r.shrug(s, 0.15 * k);
      arm(r, s, k, mouth(r, sx(s) * 0.13, 0.13, 0.02), inHead(r, sx(s) * 0.4, -1, -0.6), inHead(r, -sx(s), 0, 0.5), inHead(r, -sx(s) * 0.6, 1, 0.2), 0.1);
    }
    r.fk();
  }, { fade: 0.08, upper: true, frames: 22 }),

  shove: once('shove', 0.7, (r, t) => {
    const k = bump(-0.1, 0.15, 0.6, 1, t), push = track(t, 0, 0, 0.15, -0.3, 0.35, 1, 0.55, 0.9, 1, 0);
    body(r, 0, 0.06 * k, -0.1 * push, 0.05 + 0.28 * push, 0, 0, -0.2 * push);
    plant(r, 0, -0.14, -0.04 - 0.2 * k); plant(r, 1, 0.15, 0.04 + 0.18 * k, -0.3 * k);
    for (const s of SIDES) { r.shrug(s, 0, 0.15 * push); arm(r, s, k, chestPt(r, sx(s) * 0.14, 1.25, -0.2 - 0.32 * push), V(sx(s) * 0.8, -1, 0.3), V(0, 0, -1), V(0, 1, -0.2), -0.3); }
    r.fk();
  }, { fade: 0.08, upper: true, impact: 0.22 }),

  angry: loop('angry', 2.4, (r, t) => {
    const w = sin(t), jab = Math.pow(0.5 + 0.5 * sin(t, 4), 2), both = bump(0.45, 0.6, 0.85, 1, t);
    body(r, 0.015 * w, 0.02, -0.03, 0.22 + 0.08 * jab, 0.22 * w, 0, -0.28 + 0.1 * jab, -0.12 * w);
    plant(r, 0, -0.15, -0.08); plant(r, 1, 0.15, 0.08, 0, 0, -0.3);
    r.rot(JAW, -0.22 * Math.abs(sin(t, 7)));
    for (const s of SIDES) r.shrug(s, 0.1, 0.08);
    arm(r, 1, 1, chestPt(r, 0.16 + 0.2 * both, 1.38 + 0.06 * jab - 0.15 * both, -0.3 - 0.15 * jab + 0.15 * both), V(0.8, -1, 0.3), V(-0.6 + 0.4 * both, 0.8 * both - 0.2, 0), V(0.5 * both, 0.2, -1), 0.8 - both);
    arm(r, 0, 1, chestPt(r, -0.27, 1.0, -0.12).lerp(chestPt(r, -0.36, 1.2, -0.26), both), V(-0.6, -1, 0.6), V(0.8 - 0.5 * both, both, 0), V(-0.4 * both, 0.1, -1), 0.9 - both);
    r.fk();
  }, { upper: true, frames: 36 }),

  calm_down: loop('calm_down', 1.6, (r, t) => {
    const pat = Math.sin(TAU * 2 * t);
    body(r, 0, 0.02, 0.03, -0.04, 0.06 * sin(t), 0, 0.05 + 0.03 * pat, 0.1 * sin(t));
    feet(r, 0.13);
    for (const s of SIDES) arm(r, s, 1, chestPt(r, sx(s) * 0.18, 1.2 + 0.05 * pat, -0.38), V(sx(s) * 0.7, -1, 0.3), V(0, -0.4, -1), V(-sx(s) * 0.1, 1, -0.4), -0.3);
  }, { upper: true, frames: 16 }),

  guard: loop('guard', 1.6, (r, t) => {
    const b = Math.sin(TAU * 2 * t), w = sin(t);
    body(r, 0.025 * w, 0.07 + 0.015 * b, 0, 0.15, -0.5 + 0.08 * w, 0, -0.05, 0.5 - 0.08 * w, 0, 0.6);
    plant(r, 0, -0.12, -0.2, 0, 0, -0.15); plant(r, 1, 0.17, 0.2, -0.25, 0, -0.7, 0.3);
    for (const s of SIDES) arm(r, s, 1, chestPt(r, sx(s) * 0.12, 1.36 + 0.02 * b * sx(s), s ? -0.2 : -0.32), V(sx(s) * 0.5, -1, 0.3), V(-sx(s), 0, 0.3), undefined, 1);
  }, { fade: 0.15, frames: 16 }),

  laugh: loop('laugh', 2.4, (r, t) => {
    const ha = Math.sin(TAU * 8 * t), back = Math.sin(TAU * t);
    body(r, 0.02 * back, 0.02 + 0.02 * back, 0.02 * back, 0.12 + 0.3 * back, 0.1 * back, 0.05 * back, -0.3 + 0.25 * back + 0.04 * ha);
    feet(r, 0.12);
    r.rot(JAW, -0.22 - 0.08 * ha);
    for (const s of SIDES) r.shrug(s, 0.08 + 0.08 * ha);
    for (const s of SIDES) arm(r, s, 1, chestPt(r, sx(s) * 0.13, 1.08 + s * 0.05 + 0.01 * ha, -0.18), V(sx(s), -0.6, 0.5), V(-sx(s) * 0.2, 0, 1), V(-sx(s), -0.1, 0), 0.1);
    r.fk();
  }, { upper: true, frames: 36 }),

  apologize: once('apologize', 1.3, (r, t) => {
    const k = env(t, 0.25, 0.3);
    body(r, 0, 0, 0, 0.02 + 0.28 * k + 0.08 * bump(0.3, 0.45, 0.5, 0.65, t), 0, 0, 0.15 * k, 0, 0.1 * k);
    feet(r);
    arm(r, 1, k, chestPt(r, 0.08, 1.2, -0.19), V(0.8, -1, 0.2), V(-0.2, 0, 1), V(-1, 0.5, 0), 0);
    r.fk();
  }, { upper: true, frames: 20 }),

  film: loop('film', 4, film, { upper: true, held: FILMING, frames: 12 }),

  phone_call: loop('phone_call', 5, (r, t) => {
    body(r, 0.015 * sin(t), 0, 0, 0.02, 0, 0, 0.05 + 0.04 * sin(t, 3), 0.25 * sin(t, 1, 0.2), 0.1);
    feet(r);
    r.rot(JAW, -0.1 * Math.max(0, sin(t, 14)) * bump(0.1, 0.15, 0.5, 0.55, t));
    arm(r, 1, 1, r.carry(HEAD, 0.13, 1.5, -0.06), V(0.3, -1, -0.5), inHead(r, -1, 0, 0), inHead(r, 0, 0.7, 0.7), 0.5);
    r.fk();
  }, { held: phone, frames: 40 }),

  look_up: loop('look_up', 4, (r, t) => {
    body(r, 0.01 * sin(t), 0, 0.03, -0.12, 0.05 * sin(t), 0, -0.75, 0.25 * sin(t, 1, 0.2));
    feet(r, 0.13);
    akimbo(r, 0);
  }, { frames: 12, fade: 0.35 }),

  shiver: loop('shiver', 2, (r, t) => {
    const shake = Math.sin(TAU * 12 * t), rub = Math.sin(TAU * 4 * t);
    body(r, 0, 0.015, 0, 0.15, 0.03 * shake, 0.04 * sin(t), 0.1 + 0.02 * shake);
    feet(r, 0.09);
    for (const s of SIDES) r.shrug(s, 0.25);
    for (const s of SIDES) arm(r, s, 1, chestPt(r, sx(s) * 0.04, 1.15, -0.25 - 0.03 * rub * sx(s)), V(sx(s) * 0.3, -1, 0.4), V(-sx(s), 0, 0), V(0, 0.4, -1), 0);
  }, { upper: true, frames: 36 }),

  kneel: loop('kneel', 4, (r, t) => {
    const b = sin(t);
    body(r, 0, 0.42, 0.02, 0.55 + 0.03 * b, 0, 0, 0.1, 0.15 * sin(t, 1, 0.3), 0, 0.5);
    plant(r, 0, -0.15, -0.36, 0, 0, 0.15, 0.2);
    r.leg(1, 0.14, 0.14, 0.4, -1.0, 0, 0.1);
    r.rot(toe(1), 0.9); r.fk1(toe(1));
    onThigh(r, 0, 1, r.at[shin(0)], r.at[thigh(0)]);
    arm(r, 1, 1, V(0.12, 0.4 + 0.05 * b, -0.52), V(1, -0.2, 0.5), V(-0.2, -1, 0), V(-0.2, -0.5, -1), 0.1);
  }, { fade: 0.45, frames: 12 }),
};
