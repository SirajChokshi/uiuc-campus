import { Quaternion, Vector3 } from 'three/webgpu';
import { WORLD, type V3 } from '../../motionfx/controls.ts';
import { addBend, bump, damp, ease, wrap } from '../../motionfx/pose.ts';
import type { PoseHook } from '../../motionfx/registry.ts';
import { CHEST, HEAD, HIPS, NECK, SPINE, clav, fing, fore, hand, sx, upper, type Rig } from '../../rig.ts';
import { isIdleClip, isListening } from './clips.ts';
import { here, partnerNear, present, speak, speaking, type Talker } from './talk.ts';
import type { IdleWeight } from './weight.ts';

const STILL = new Set(['idle', 'idle2', 'idle3', 'idle4', 'talk', 'phone', 'phone_call']);
const h = (seed: number, k: number) => (seed * k) % 1;
const drift = (t: number, p: number) => Math.sin(t * 0.71 + p) * 0.55 + Math.sin(t * 1.37 + p * 2.3) * 0.3 + Math.sin(t * 2.53 + p * 0.7) * 0.15;

const fwd = new Vector3(), side = new Vector3(), flat = new Vector3(), cr = new Vector3(), level = new Quaternion(), spin = new Quaternion();
function levelHead(R: Rig, k: number) {
  const H = R.world[HEAD];
  fwd.set(0, 0, -1).applyQuaternion(H); side.set(1, 0, 0).applyQuaternion(H);
  flat.set(-fwd.z, 0, fwd.x);
  if (flat.lengthSq() < 0.1) return;
  flat.normalize();
  const roll = Math.atan2(cr.crossVectors(side, flat).dot(fwd), side.dot(flat));
  if (Math.abs(roll) < 1e-3) return;
  R.setWorld(HEAD, level.copy(H).premultiply(spin.setFromAxisAngle(fwd, roll * 0.75 * k)));
}

export function idleLayer(weight?: IdleWeight): PoseHook {
  let k = 0, t = 0, seed = -1, r = 1;
  let partner: Talker | null = null, kept = 0, away = 0, glance = 3, seen = 0, reply = -1, nod = 0, nods = 2, rest = 0, lone = 2;
  let heed = 0, beat = 0, echo = 0, cock = 0, cockTo = 0, was = '';
  const eye: V3 = { x: 0, y: 0, z: 0 };
  const rand = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  return (R, f) => {
    const a = f.animator;
    if (a.hero) return;
    if (!WORLD.rich) { if (a.ctl) a.ctl.partner = null; return; }
    const dt = Math.min(f.dt, 0.1), c = a.ctl, name = a.cur.clip.name;
    if (seed !== a.whim) {
      seed = a.whim; k = heed = 0; r = Math.floor(seed * 2 ** 30) + 1; t = h(seed, 911) * 10;
      partner = null; kept = away = nod = rest = 0; reply = -1; glance = 2 + rand() * 3; lone = 1 + rand() * 2;
    }
    const on = !a.moving && !a.layer && STILL.has(name) && a.shotLength === 0;
    const chat = on && (name === 'talk' || name === 'idle' || isListening(a.cur));
    const p = c?.target() ?? null, d = p ? Math.hypot(p.x - f.x, p.z - f.z) : 0;
    const facing = (x: number, z: number) => Math.abs(wrap(Math.atan2(f.x - x, f.z - z) - f.yaw)) < 1.1;
    const close = !!p && d > 0.5 && d < 2.6 && Math.abs(p.y - f.y - 1.6) < 0.6 && facing(p.x, p.z);

    let me: Talker | null = null;
    if (chat && (name === 'talk' || close || partner || isListening(a.cur))) me = present(seed, f.x, f.y, f.z);
    if (!chat) partner = null;
    else if (close && p) {
      const o = partnerNear(seed, p.x, p.z, 0.8);
      if (o && o !== partner) { partner = o; seen = o.beats; }
      if (o) kept = 6;
    } else if (!partner && (name === 'talk' || isListening(a.cur))) {
      const o = partnerNear(seed, f.x, f.z, 2.6);
      if (o && facing(o.x, o.z)) { partner = o; seen = o.beats; kept = 4; }
    }
    if (partner) {
      kept -= dt;
      if (!here(partner) || kept <= 0 || Math.hypot(partner.x - f.x, partner.z - f.z) > 2.8 || !facing(partner.x, partner.z)) partner = null;
      else if (speaking(partner) || name === 'talk') kept = Math.max(kept, 3);
    }
    if (c) {
      c.near = close || (!!partner && name !== 'talk');
      if (partner && !p) {
        if ((glance -= dt) <= 0) { away = 0.6 + rand() * 0.9; glance = (name === 'talk' ? 1.5 : 3) + rand() * 3; }
        away -= dt;
        eye.x = partner.x; eye.y = partner.y + 1.6; eye.z = partner.z;
        c.partner = away > 0 ? null : eye;
      } else c.partner = null;
    }

    k += ((on ? 1 : 0) - k) * damp(4, dt);
    if (k < 0.01) return;
    t += dt;
    const lean = (h(seed, 3571) - 0.5) * 0.05, tilt = (h(seed, 6151) - 0.5) * 0.03, twist = (h(seed, 2909) - 0.5) * 0.1;
    const ph = h(seed, 1237) * 6.28, breath = Math.sin(t * (1.5 + h(seed, 1777) * 0.5));
    const sway = drift(t, ph), roll = drift(t * 0.83, ph + 2), turn = drift(t * 0.61, ph + 4);
    addBend(R, SPINE, (lean * 0.5 + sway * 0.012) * k, (twist * 0.5 + turn * 0.025) * k, (tilt + roll * 0.012) * k);
    addBend(R, CHEST, (lean * 0.5 - breath * 0.014 + sway * 0.01) * k, (twist * 0.5 + turn * 0.03) * k, (-tilt * 0.6 + roll * 0.01) * k);
    addBend(R, NECK, -lean * 0.6 * k, -twist * 0.7 * k);
    const held = a.held;
    if (!held) {
      const s = h(seed, 5381) < 0.5 ? 0 : 1, bend = name === 'talk' ? 0 : h(seed, 4441) * 0.18 * k * ease(0.1, 0.0, R.at[hand(s)].y - R.at[HIPS].y);
      if (bend) { addBend(R, fore(s), -bend); addBend(R, upper(s), -bend * 0.3); }
    }
    for (let s = 0; s < 2; s++) {
      if (held && held.side === s) continue;
      const q = ph + s * 1.9, m = drift(t * 1.3, q), n = drift(t * 1.7, q + 3);
      addBend(R, clav(s), 0, 0, -sx(s) * breath * 0.012 * k);
      addBend(R, upper(s), m * 0.03 * k, 0, -sx(s) * (0.01 + n * 0.015) * k);
      addBend(R, fore(s), -Math.abs(n) * 0.05 * k);
      addBend(R, hand(s), m * 0.06 * k);
      addBend(R, fing(s), 0, 0, sx(s) * n * 0.12 * k);
    }

    const hears = chat && name !== 'talk' && (isListening(a.cur) || close || !!partner);
    heed += ((hears ? 1 : 0) - heed) * damp(2.5, dt);
    if (heed > 0.01) addBend(R, CHEST, 0.035 * heed * k);
    if (name !== was) {
      if (was === 'talk' || name === 'talk') weight?.shift();
      was = name;
    }
    if (name === 'talk' && me) {
      const up = Math.max(R.at[hand(0)].y, R.at[hand(1)].y) - R.at[HIPS].y;
      speak(me, up);
      beat += (ease(0.05, 0.3, up) - beat) * damp(5, dt);
      addBend(R, HEAD, 0.05 * beat * k);
      addBend(R, CHEST, 0.015 * beat * k, 0.05 * beat * k * (h(seed, 7331) < 0.5 ? -1 : 1));
    }
    const said = hears && partner && speaking(partner) ? partner : null;
    echo += ((said && said.up > 0.12 ? 1 : 0) - echo) * damp(2, dt);
    if (echo > 0.01) addBend(R, CHEST, -0.03 * echo * k);
    rest -= dt;
    if (said && said.beats !== seen) {
      seen = said.beats;
      if (rest <= 0 && reply < 0) { reply = 0.2 + rand() * 0.3; rest = 1.1 + rand() * 1.2; }
    } else if (partner) seen = partner.beats;
    if (hears && reply < 0 && nod <= 0 && (lone -= dt) <= 0) { reply = 0; lone = 2.5 + rand() * 2.5; }
    if (reply >= 0 && (reply -= dt) < 0 && hears) {
      nod = 1; nods = rand() < 0.6 ? 2 : 1; lone = 2 + rand() * 2;
      cockTo = (rand() - 0.5) * 0.16;
      if (rand() < 0.3) weight?.shift();
    }
    if (reply < 0) reply = -1;
    if (nod > 0) {
      nod = Math.max(0, nod - dt);
      const u = 1 - nod, e = bump(0, 0.15, 0.75, 1, u);
      const dip = (0.5 - 0.5 * Math.cos(u * Math.PI * 2 * nods)) * e * 0.16 * k;
      addBend(R, NECK, dip * 0.4); addBend(R, HEAD, dip * 0.6);
    }
    cockTo *= Math.exp(-dt * 0.6);
    cock += (cockTo * heed - cock) * damp(3, dt);
    if (!p && !c?.partner) addBend(R, HEAD, drift(t * 1.1, ph + 1) * 0.02 * k, drift(t * 0.7, ph + 5) * 0.05 * k);
    R.fk(SPINE);
    if (isIdleClip(a.cur)) levelHead(R, k);
    if (Math.abs(cock) > 1e-3) { addBend(R, HEAD, 0, 0, cock * k); R.fk(HEAD); }
  };
}
