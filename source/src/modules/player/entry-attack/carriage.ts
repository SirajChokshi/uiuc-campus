import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import { turnBy } from '../../characters/motionfx/additive.ts';
import { clamp, damp, ease, mix } from '../../characters/motionfx/pose.ts';
import { CHEST, HEAD, NECK, SPINE, fing, foot, fore, hand, sx, thigh, upper, type Rig } from '../../characters/rig.ts';
import type { Frame } from '../brawl/layers.ts';
import { carryAs } from '../brawl/stance.ts';
import type { Style } from '../entry-stance/style.ts';
import type { MeleeStyle } from '../melee/api.ts';
import type { Habits, Mood } from './habits.ts';

type Fist = readonly [number, number, number];

interface Carriage {
  crouch: number; sit: number;
  lean: number; square: number; chin: number;
  lead: Fist; rear: Fist;
  flare: number;
  mill: number; rate: number;
  weave: number;
  holds: number;
  gait: Partial<Style>;
}

export const CARRIAGE: Record<MeleeStyle, Carriage> = {
  brawler: { crouch: 0.02, sit: 0, lean: 0.06, square: 0.3, chin: -0.08, lead: [0.2, -0.1, 0.3], rear: [0.24, -0.12, 0.2], flare: 0.9, mill: 0.035, rate: 3, weave: 0.02, holds: 0,
    gait: { tempo: 1.5, bounce: 0.018, rock: 0.04, sway: 0.04, hold: 1.2, crouch: 0, lean: 0, turn: 0, wide: 0.05, long: -0.03, hands: 0, open: 0, reach: 0, loose: 0.02 } },
  scrapper: { crouch: 0.07, sit: -0.03, lean: 0.3, square: 0.25, chin: 0.05, lead: [0.1, 0.02, 0.3], rear: [0.1, 0.0, 0.24], flare: 0.5, mill: 0.06, rate: 9, weave: 0.05, holds: 0,
    gait: { tempo: 2.8, bounce: 0.05, rock: 0.06, sway: 0.05, hold: 0.6, crouch: 0, lean: 0, turn: 0, wide: 0.02, long: -0.02, hands: 0, open: 0, reach: 0, loose: 0.02, quick: 0.85, lift: 1.25 } },
  bruiser: { crouch: 0.08, sit: 0, lean: 0.24, square: 0.55, chin: 0.08, lead: [0.34, -0.24, 0.26], rear: [0.34, -0.24, 0.22], flare: 1.2, mill: 0.015, rate: 1.6, weave: 0.015, holds: 0,
    gait: { tempo: 0.9, bounce: 0.01, rock: 0.02, sway: 0.05, hold: 2, crouch: 0, lean: 0, turn: 0, wide: 0.13, long: -0.08, hands: 0, open: 0, reach: 0, loose: 0.01, quick: 1.15, lift: 0.8 } },
  shell: { crouch: 0.06, sit: 0.02, lean: 0.16, square: 0.3, chin: 0.22, lead: [0.08, 0.13, 0.22], rear: [0.08, 0.13, 0.19], flare: 0.05, mill: 0.006, rate: 2, weave: 0.01, holds: 0.8,
    gait: { tempo: 1.1, bounce: 0.008, rock: 0.02, sway: 0.015, hold: 1.8, crouch: 0, lean: 0, turn: 0, wide: 0, long: -0.04, hands: 0, open: 0, reach: 0, loose: 0.005 } },
  slick: { crouch: 0, sit: 0.05, lean: -0.14, square: -0.15, chin: -0.1, lead: [0.12, -0.24, 0.3], rear: [0.1, 0.02, 0.24], flare: 0.3, mill: 0.03, rate: 4, weave: 0.07, holds: 0,
    gait: { tempo: 2.2, bounce: 0.035, rock: 0.07, sway: 0.05, hold: 0.8, crouch: 0, lean: 0, turn: 0, wide: -0.02, long: 0.06, hands: 0, open: 0, reach: 0, loose: 0.02, quick: 0.9, lift: 1.15 } },
  thief: { crouch: 0.14, sit: 0.03, lean: 0.42, square: 0.1, chin: -0.05, lead: [0.1, -0.05, 0.62], rear: [0.14, -0.2, 0.16], flare: 0.6, mill: 0.03, rate: 5, weave: 0.04, holds: 0,
    gait: { tempo: 2, bounce: 0.02, rock: 0.05, sway: 0.06, hold: 0.7, crouch: 0, lean: 0, turn: 0, wide: 0.06, long: 0.04, hands: 0, open: 0, reach: 0, loose: 0.02, quick: 0.9, lift: 1 } },
};

const MOODS = ['winded', 'clam', 'bait', 'flee', 'shake'] as const;

class Bearing {
  habits: Habits; style: MeleeStyle;
  k = 0; t = 0; tired = 0; block = 0; lead = -1; shake = 0;
  mood: Record<Exclude<Mood, 'none'>, number> = { winded: 0, clam: 0, bait: 0, flee: 0, shake: 0 };
  constructor(h: Habits, s: MeleeStyle) { this.habits = h; this.style = s; }
}

const all = new WeakMap<object, Bearing>();

export function bear(who: object, h: Habits) {
  if (!h.style) { all.delete(who); return; }
  const b = all.get(who);
  if (b) { b.habits = h; if (b.style === h.style) return; b.style = h.style; } else all.set(who, new Bearing(h, h.style));
  carryAs(who, CARRIAGE[h.style].gait);
}
export const unbear = (who: object) => { all.delete(who); };

const q = new Quaternion(), e = new Euler(), v = new Vector3(), mid = new Vector3(), pole = new Vector3(), head = new Quaternion();
const at = [new Vector3(), new Vector3()], rot = [new Quaternion(), new Quaternion()];
const kept = [new Quaternion(), new Quaternion(), new Quaternion(), new Quaternion()];
const bend = (r: Rig, b: number, lean: number, turn = 0, tilt = 0) => turnBy(r, b, q.setFromEuler(e.set(-lean, turn, -tilt, 'YXZ')));

function through(f: Frame) {
  const m = f.move;
  if (f.stance === 'none') return 0;
  if (!m || m.clip === 'guard' || m.clip === 'block') return 1;
  if (m.upper || m.reel || m.hold) return 0;
  const I = m.impact ?? m.seconds * 0.3, D = m.seconds;
  if (/^(hit|stagger|block_hit)/.test(m.clip)) return f.t < I ? 0 : ease(mix(I, D, 0.4), D, f.t);
  return f.t < I ? 1 - ease(0, Math.max(0.05, Math.min(0.25, I * 0.5)), f.t) : ease(mix(I, D, 0.35), D, f.t);
}

export function carry(r: Rig, f: Frame) {
  const b = all.get(f.who);
  if (!b) return;
  const C = CARRIAGE[b.style], H = b.habits, dt = f.dt, want = through(f);
  b.k += (want - b.k) * damp(want < b.k ? 25 : 10, dt);
  if (b.k < 0.01) return;
  b.t += dt;
  b.tired += ((H.tired ? 1 : 0) - b.tired) * damp(2, dt);
  b.block += ((f.stance === 'block' ? 1 : 0) - b.block) * damp(12, dt);
  for (const m of MOODS) b.mood[m] += ((H.mood === m ? 1 : 0) - b.mood[m]) * damp(7, dt);
  if (b.lead < 0) b.lead = r.at[foot(0)].z <= r.at[foot(1)].z ? 0 : 1;
  const M = b.mood, t = b.t, k = b.k * mix(1, C.holds, b.block);
  if (k < 0.01) return;
  const side = b.lead ? -1 : 1, puff = M.winded + b.tired * 0.4, breath = Math.sin(t * 7) * puff;
  const calm = 1 - 0.6 * b.tired;
  const weave = Math.sin(t * 2.6) * C.weave * calm;
  const nod = M.shake * Math.sin(t * 22);

  for (let n = 0; n < 2; n++) { at[n].copy(r.at[foot(n)]); rot[n].copy(r.world[foot(n)]); }
  head.copy(r.world[HEAD]);
  r.root.y -= (C.crouch + 0.04 * M.winded + 0.03 * M.clam + 0.04 * M.flee + 0.02 * b.tired + 0.012 * breath) * k;
  r.root.z += (C.sit + 0.05 * M.bait) * k;
  r.root.x += weave * 0.5 * k;
  r.fk();
  for (let n = 0; n < 2; n++) { r.reach(thigh(n), at[n], 0.05); r.turnTo(foot(n), rot[n]); }

  const lean = (C.lean + 0.3 * M.winded + 0.08 * M.clam - 0.15 * M.bait + 0.1 * b.tired + 0.03 * breath) * k;
  const turn = C.square * side * k, tilt = weave * 2.5 * k;
  bend(r, SPINE, lean * 0.5, turn * 0.5, tilt * 0.5);
  bend(r, CHEST, lean * 0.5 - 0.04 * breath * k, turn * 0.5, tilt * 0.5);
  r.setWorld(NECK, q.copy(r.world[NECK]).slerp(head, 0.5)); r.fk1(HEAD);
  r.setWorld(HEAD, q.copy(r.world[HEAD]).slerp(head, 0.8));
  bend(r, HEAD, (C.chin + 0.1 * M.clam - 0.15 * M.bait) * k, 0.35 * nod * k, 0.2 * M.bait * k);

  mid.addVectors(r.at[upper(0)], r.at[upper(1)]).multiplyScalar(0.5);
  for (let n = 0; n < 2; n++) {
    const front = n === b.lead, F = front ? C.lead : C.rear, s = sx(n), ph = t * C.rate + (front ? 0 : Math.PI), mill = C.mill * calm;
    let out = F[0], up = F[1] + Math.sin(ph) * mill - 0.1 * b.tired, fwd = F[2] + Math.cos(ph) * mill;
    out = mix(out, 0.2, M.winded); up = mix(up, -0.42, M.winded) + 0.015 * breath; fwd = mix(fwd, 0.22, M.winded);
    out = mix(out, 0.42, M.bait); up = mix(up, -0.22, M.bait); fwd = mix(fwd, 0.12, M.bait);
    out = mix(out, 0.05, M.clam); up = mix(up, 0.15, M.clam);
    v.set(mid.x + s * out, mid.y + up, mid.z - fwd);
    for (let i = 0; i < 4; i++) kept[i].copy(r.local[upper(n) + i]);
    r.arm(n, v, pole.set(s * (C.flare + 0.6 * M.bait), -1, 0.3));
    const w = clamp(k, 0, 1);
    for (let i = 0; i < 3; i++) r.local[upper(n) + i].copy(kept[i].slerp(r.local[upper(n) + i], w));
    r.local[fing(n)].copy(kept[3]);
    r.fk1(upper(n)); r.fk1(fore(n)); r.fk1(hand(n)); r.fk1(fing(n));
  }
  r.fk();
}
