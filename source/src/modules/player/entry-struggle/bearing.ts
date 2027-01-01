import { Quaternion, Vector3 } from 'three/webgpu';
import { CHEST, HIPS, fing, fore, hand, sx, upper, type Rig } from '../../characters/rig.ts';
import type { Frame } from '../brawl/layers.ts';
import { bump, carry, clamp, ease, hold, mix, out2, out3, footAt, plant, shrug, steady, torso, yawOf } from '../entry-recoil/body.ts';
import { GRIP, type Act, type Bearing, type Caught, type Control } from './control.ts';
import type { Wrestle } from './wrestle.ts';

type V = readonly [number, number, number];
interface Arm { at: V; on?: boolean; elbow: V; palm: V; point: V; grip: number }
interface Shape { y: number; z: number; lean: number; turn: number; nod?: number; fix?: number; x?: number; tilt?: number; L: Arm; R: Arm }

const both = (a: Arm) => ({ L: a, R: a });
const STOP: Pick<Arm, 'palm' | 'point' | 'grip'> = { palm: [0, 0.1, -1], point: [0.1, 1, -0.25], grip: -0.1 };
const REACH: Pick<Arm, 'palm' | 'point' | 'grip'> = { palm: [-1, -0.3, -0.3], point: [-0.2, 0.2, -1], grip: 0.25 };
const CLUTCH: Pick<Arm, 'palm' | 'point' | 'grip'> = { palm: [-1, -0.4, 0], point: [-0.5, 0, -1], grip: 1 };
const COLLAR: Arm = { at: [0.11, 0.12, 0.13], on: true, elbow: [0.7, -1, 0.3], palm: [-0.6, 0, -1], point: [-0.5, 0.6, -0.6], grip: 1 };
const SLEEVE: Arm = { at: [0.22, 0.04, 0.06], on: true, elbow: [0.8, -1, 0.3], palm: [-1, 0, -0.3], point: [-0.3, 0.5, -0.8], grip: 1 };

const READY: Shape = {
  y: 0.04, z: 0, lean: -0.08, turn: -0.1,
  L: { at: [0.22, -0.04, -0.46], elbow: [0.5, -1, 0.1], ...STOP },
  R: { at: [0.24, -0.24, -0.24], elbow: [0.6, -1, 0.4], palm: [-0.5, 0, -1], point: [-0.3, 1, -0.5], grip: 0.05 },
};
const COVER: Shape = { y: 0, z: 0, lean: 0, turn: 0, ...both({ at: [0.13, 0.03, -0.32], elbow: [0.4, -1, -0.2], palm: [-0.2, 0.1, -1], point: [-0.1, 1, -0.1], grip: 0 }) };
const OPEN: Shape = { y: -0.03, z: 0, lean: 0.14, turn: 0, ...both({ at: [0.3, -0.36, -0.22], elbow: [0.6, -0.6, 0.6], ...REACH, point: [0.2, -0.6, -1], grip: 0.3 }) };

interface Moves { load: Shape; land: Shape; done: Shape; miss: Shape;   open: Shape;   keep: number }

const MOVES: Record<Control, Moves> = {
  shove: {
    keep: 0.6,
    load: { y: -0.07, z: 0.08, lean: -0.12, turn: 0, fix: 1, ...both({ at: [0.3, -0.04, -0.14], elbow: [0.8, -0.6, 0.8], ...STOP }) },
    land: { y: -0.06, z: -0.1, lean: 0.26, turn: 0, fix: 1, ...both({ at: [0.13, -0.24, 0.08], on: true, elbow: [0.6, -1, 0], ...STOP }) },
    done: { y: -0.07, z: -0.12, lean: 0.3, turn: 0, fix: 1, ...both({ at: [0.15, -0.1, -0.48], elbow: [0.6, -1, 0], ...STOP }) },
    miss: { y: -0.07, z: -0.08, lean: 0.32, turn: 0, nod: 0.1, fix: 1, ...both({ at: [0.24, -0.26, -0.42], elbow: [0.6, -1, 0.2], palm: [-0.3, -1, -0.4], point: [0.1, -0.5, -1], grip: 0 }) },
    open: { y: -0.04, z: 0, lean: 0.14, turn: 0, fix: 1, ...both({ at: [0.3, -0.32, -0.26], elbow: [0.6, -0.8, 0.5], palm: [-0.5, -1, -0.2], point: [0.2, -0.6, -1], grip: 0.1 }) },
  },
  grab: {
    keep: 0.5,
    load: { y: -0.02, z: 0.06, lean: -0.06, turn: -0.6,
      R: { at: [0.52, 0.12, -0.04], elbow: [0.6, -0.8, 0.5], palm: [-0.3, 0, -1], point: [0.5, 0.8, -0.4], grip: 0.15 },
      L: { at: [0.16, -0.14, -0.36], elbow: [0.5, -1, 0.1], ...STOP } },
    land: { y: -0.04, z: -0.06, lean: 0.14, turn: 0.3, fix: 1, R: COLLAR, L: SLEEVE },
    done: { y: -0.08, z: 0.02, lean: 0.1, turn: 0.35, fix: 1, R: { ...COLLAR, at: [0.08, 0.06, 0.14] }, L: { ...SLEEVE, at: [0.2, -0.02, 0.06] } },
    miss: { y: -0.06, z: -0.06, lean: 0.26, turn: 0.8, nod: 0.1, fix: 1,
      R: { at: [-0.3, -0.24, -0.36], elbow: [0.8, -0.5, -0.2], ...CLUTCH, grip: 0.7 },
      L: { at: [0.36, -0.3, 0.02], elbow: [0.6, -0.6, 0.8], ...REACH } },
    open: { y: -0.04, z: 0, lean: 0.12, turn: 0.3, fix: 1,
      R: { at: [-0.08, -0.3, -0.3], elbow: [0.8, -0.6, 0], ...CLUTCH, grip: 0.6 },
      L: { at: [0.34, -0.32, -0.12], elbow: [0.6, -0.6, 0.8], ...REACH } },
  },
  takedown: {
    keep: 0.3,
    load: { y: -0.2, z: 0.08, lean: 0.5, turn: 0, nod: -0.1, ...both({ at: [0.5, -0.22, -0.12], elbow: [1, -0.2, 0.6], ...REACH }) },
    land: { y: -0.24, z: -0.12, lean: 0.8, turn: 0.15, nod: 0.15, fix: 1, ...both({ at: [0.2, -0.06, 0.1], on: true, elbow: [1, -0.4, 0.2], ...CLUTCH, grip: 0.7 }) },
    done: { y: -0.06, z: -0.02, lean: 0.2, turn: 0.1, fix: 1, ...both({ at: [0.2, -0.18, -0.34], elbow: [0.8, -0.8, 0.2], ...CLUTCH, grip: 0.6 }) },
    miss: { y: -0.16, z: -0.06, lean: 0.55, turn: 0.1, nod: 0.1, fix: 1, ...both({ at: [0.22, -0.34, -0.34], elbow: [0.8, -0.3, 0.6], palm: [-0.4, -1, 0], point: [0, -0.8, -0.6], grip: 0.3 }) },
    open: { y: -0.05, z: 0, lean: 0.14, turn: 0.05, fix: 1, ...both({ at: [0.32, -0.36, -0.2], elbow: [0.7, -0.6, 0.6], palm: [-0.5, -1, 0], point: [0.2, -0.7, -0.8], grip: 0.3 }) },
  },
};

const TUCK: V = [0.25, -1, 0.2];
const NARROW: Record<Control, Moves> = {
  shove: {
    keep: 0.3,
    load: { y: -0.04, z: 0.03, lean: -0.06, turn: 0, fix: 1, ...both({ at: [0.17, -0.08, -0.16], elbow: [0.3, -1, 0.6], ...STOP }) },
    land: { y: -0.03, z: -0.05, lean: 0.12, turn: 0, fix: 1, ...both({ at: [0.12, -0.24, 0.08], on: true, elbow: TUCK, ...STOP }) },
    done: { y: -0.03, z: -0.04, lean: 0.1, turn: 0, fix: 1, ...both({ at: [0.14, -0.1, -0.44], elbow: TUCK, ...STOP }) },
    miss: { y: -0.05, z: -0.05, lean: 0.22, turn: 0, nod: 0.08, fix: 1, ...both({ at: [0.17, -0.24, -0.38], elbow: TUCK, palm: [-0.3, -1, -0.4], point: [0.1, -0.5, -1], grip: 0 }) },
    open: { y: -0.04, z: 0, lean: 0.12, turn: 0, fix: 1, ...both({ at: [0.2, -0.32, -0.24], elbow: TUCK, palm: [-0.5, -1, -0.2], point: [0.1, -0.6, -1], grip: 0.1 }) },
  },
  grab: {
    keep: 0.3,
    load: { y: -0.03, z: 0.03, lean: -0.04, turn: -0.4, fix: 1,
      R: { at: [0.22, 0.04, -0.12], elbow: [0.4, -1, 0.4], palm: [-0.3, 0, -1], point: [0.1, 1, -0.4], grip: 0.15 },
      L: { at: [0.14, -0.14, -0.34], elbow: TUCK, ...STOP } },
    land: { y: -0.03, z: -0.05, lean: 0.14, turn: 0.2, fix: 1, ...both({ ...COLLAR, elbow: TUCK }) },
    done: { y: -0.06, z: 0.02, lean: 0.1, turn: 0.1, fix: 1, ...both({ ...COLLAR, at: [0.11, 0.06, 0.14], elbow: TUCK }) },
    miss: { y: -0.05, z: -0.05, lean: 0.2, turn: 0.5, nod: 0.08, fix: 1,
      R: { at: [0.0, -0.22, -0.38], elbow: TUCK, ...CLUTCH, grip: 0.7 },
      L: { at: [0.2, -0.28, -0.14], elbow: TUCK, ...REACH } },
    open: { y: -0.04, z: 0, lean: 0.12, turn: 0.2, fix: 1,
      R: { at: [0.08, -0.3, -0.28], elbow: TUCK, ...CLUTCH, grip: 0.6 },
      L: { at: [0.2, -0.32, -0.18], elbow: TUCK, ...REACH } },
  },
  takedown: {
    keep: 0.3,
    load: { y: -0.12, z: 0.03, lean: 0.3, turn: 0, nod: -0.08, fix: 1, ...both({ at: [0.22, -0.24, -0.2], elbow: [0.4, -0.8, 0.5], ...REACH }) },
    land: { y: -0.12, z: -0.06, lean: 0.36, turn: 0.1, nod: 0.1, fix: 1, ...both({ at: [0.18, -0.04, 0.04], on: true, elbow: [0.5, -0.8, 0.2], ...CLUTCH, grip: 0.7 }) },
    done: { y: -0.04, z: 0, lean: 0.14, turn: 0.05, fix: 1, ...both({ at: [0.15, -0.16, -0.36], elbow: TUCK, ...CLUTCH, grip: 0.6 }) },
    miss: { y: -0.1, z: -0.04, lean: 0.32, turn: 0.1, nod: 0.08, fix: 1, ...both({ at: [0.18, -0.3, -0.32], elbow: TUCK, palm: [-0.4, -1, 0], point: [0, -0.8, -0.6], grip: 0.3 }) },
    open: { y: -0.05, z: 0, lean: 0.12, turn: 0.05, fix: 1, ...both({ at: [0.2, -0.34, -0.2], elbow: TUCK, palm: [-0.5, -1, 0], point: [0.1, -0.7, -0.8], grip: 0.3 }) },
  },
};
const flip = (s: Shape): Shape => ({ ...s, turn: -s.turn, x: -(s.x ?? 0), tilt: -(s.tilt ?? 0), L: s.R, R: s.L });
const mirror = (m: Moves): Moves => ({ keep: m.keep * 0.5, load: flip(m.load), land: flip(m.land), done: flip(m.done), miss: flip(m.miss), open: flip(m.open) });

const S0 = MOVES.shove, G0 = MOVES.grab, K0 = MOVES.takedown;
const PALM: Moves = { ...S0,
  load: { y: -0.05, z: 0.07, lean: -0.06, turn: -0.55, fix: 1, R: { at: [0.3, -0.1, 0.06], elbow: [0.5, -0.6, 1], ...STOP }, L: { at: [0.14, -0.1, -0.4], elbow: [0.5, -1, 0.1], ...STOP } },
  land: { y: -0.06, z: -0.1, lean: 0.24, turn: 0.6, fix: 1, R: { at: [0.04, -0.24, 0.08], on: true, elbow: [0.6, -1, 0], ...STOP }, L: { at: [0.24, -0.24, -0.12], elbow: [0.6, -1, 0.6], ...REACH } },
  done: { y: -0.07, z: -0.12, lean: 0.28, turn: 0.75, fix: 1, R: { at: [0.02, -0.1, -0.48], elbow: [0.6, -1, 0], ...STOP }, L: { at: [0.26, -0.26, -0.08], elbow: [0.6, -1, 0.6], ...REACH } },
  miss: { ...S0.miss, turn: 0.6, tilt: -0.1 },
};
const HEAVE: Moves = { ...S0,
  load: { y: -0.14, z: 0.06, lean: 0.2, turn: 0, fix: 1, ...both({ at: [0.22, -0.3, -0.16], elbow: [0.6, -0.8, 0.8], ...STOP, palm: [0, 0.6, -1] }) },
  land: { y: -0.04, z: -0.1, lean: 0.18, turn: 0, fix: 1, ...both({ at: [0.14, -0.3, 0.08], on: true, elbow: [0.5, -1, 0], ...STOP, palm: [0, 0.5, -1] }) },
  done: { y: 0, z: -0.1, lean: 0.12, turn: 0, fix: 1, ...both({ at: [0.16, 0.02, -0.46], elbow: [0.5, -1, 0], ...STOP, palm: [0, 0.4, -1] }) },
};
const CLASP: Moves = { ...G0,
  load: { y: -0.08, z: 0.05, lean: 0.12, turn: 0, fix: 1, ...both({ at: [0.5, -0.02, -0.22], elbow: [1, -0.5, 0.4], ...REACH }) },
  land: { y: -0.06, z: -0.06, lean: 0.16, turn: 0, fix: 1, ...both(COLLAR) },
  done: { y: -0.09, z: 0.02, lean: 0.1, turn: -0.3, fix: 1, ...both({ ...COLLAR, at: [0.1, 0.06, 0.14] }) },
  miss: { ...S0.miss, ...both({ at: [0.06, -0.2, -0.4], elbow: [0.9, -0.6, 0], ...CLUTCH, grip: 0.7 }) },
};
const CHARGE: Moves = { ...K0,
  load: { y: -0.18, z: 0.08, x: 0.06, lean: 0.42, turn: 0.6, tilt: 0.12, nod: -0.1, fix: 1, R: { at: [0.2, -0.26, -0.26], elbow: [0.6, -1, 0.3], ...REACH }, L: { at: [0.42, -0.2, -0.2], elbow: [1, -0.3, 0.5], ...REACH } },
  land: { ...K0.land, turn: 0.7, tilt: 0.1 },
  done: { ...K0.done, turn: 0.45 },
};
const FORMS: Record<Control, Moves[]> = { shove: [S0, PALM, HEAVE], grab: [G0, mirror(G0), CLASP], takedown: [K0, CHARGE, mirror(CHARGE)] };
const CLOSE: Record<Control, Moves[]> = { shove: [NARROW.shove], grab: [NARROW.grab, mirror(NARROW.grab)], takedown: [NARROW.takedown] };
const shapes = (a: Act) => { const l = (a.hold.tight ? CLOSE : FORMS)[a.hold.control]; return l[(a.form ?? 0) % l.length]; };

const SHOOK: Shape = { y: -0.02, z: 0.08, lean: -0.28, turn: 0.2, nod: -0.15, fix: 1, ...both({ at: [0.42, 0.04, -0.22], elbow: [0.8, -0.8, 0.3], palm: [-0.4, 0.2, -1], point: [0.5, 0.8, -0.3], grip: 0 }) };
const FLUNG: Shape = { y: -0.1, z: 0.02, x: -0.06, lean: 0.25, turn: 1.0, tilt: -0.12, fix: 1, R: { at: [-0.25, -0.2, -0.34], elbow: [0.8, -0.5, -0.2], ...CLUTCH, grip: 0.4 }, L: { at: [0.36, -0.26, 0.0], elbow: [0.6, -0.6, 0.8], ...REACH } };
const HAULED: Shape = { y: -0.1, z: -0.08, lean: 0.3, turn: 0.6, nod: 0.15, fix: 1, R: { at: [0.1, -0.16, -0.46], elbow: [0.6, -1, 0], ...REACH, grip: 0.3 }, L: { at: [0.34, -0.24, 0.04], elbow: [0.6, -0.6, 0.8], ...REACH } };

const SQUARE: Shape = { y: 0.0, z: 0, lean: 0.04, turn: 0, ...both({ at: [0.27, -0.16, -0.36], elbow: [0.7, -1, 0.2], palm: [-0.4, -0.1, -1], point: [0.1, 0.8, -0.6], grip: 0.1 }) };
const LOWSET: Shape = { y: -0.06, z: 0, lean: 0.16, turn: -0.15, L: { at: [0.26, -0.2, -0.4], elbow: [0.7, -1, 0.2], ...REACH }, R: { at: [0.28, -0.24, -0.28], elbow: [0.8, -1, 0.4], ...REACH } };
const STANCES = [READY, SQUARE, LOWSET];
const CALM: Shape = { y: 0.03, z: 0, lean: -0.04, turn: 0, ...both({ at: [0.24, -0.24, -0.36], elbow: [0.7, -0.8, 0.3], palm: [0, -1, -0.2], point: [-0.2, -0.1, -1], grip: -0.1 }) };
const WAVE: Shape = { ...READY, turn: 0.1, L: { at: [0.2, -0.12, -0.44], elbow: [0.5, -1, 0.1], palm: [0, 1, -0.1], point: [0, 0.3, -1], grip: 0.2 } };
const ROLL: Shape = { y: 0.05, z: 0.02, lean: -0.14, turn: 0, nod: -0.1, ...both({ at: [0.3, -0.36, -0.14], elbow: [0.6, -0.6, 0.8], ...REACH, point: [0.1, -1, -0.4], grip: 0.6 }) };
const GESTURES = [CALM, WAVE, ROLL];

const blank = () => ({ x: 0, y: 0, z: 0, lean: 0, turn: 0, tilt: 0, nod: 0, fix: 0, arms: [0, 1].map(() => ({ at: new Vector3(), elbow: new Vector3(), palm: new Vector3(), point: new Vector3(), grip: 0 })) });
type Solved = ReturnType<typeof blank>;
const A = blank(), B = blank(), D = blank(), E = blank(), T = torso(), mid = new Vector3(), mark = new Vector3(), v = new Vector3(), g = new Quaternion();
const kept = [0, 1, 2, 3].map(() => new Quaternion());
const put = (o: Vector3, k: number, p: V) => o.set(k * p[0], p[1], p[2]);

function solve(o: Solved, s: Shape) {
  o.y = s.y; o.z = s.z; o.lean = s.lean; o.turn = s.turn; o.nod = s.nod ?? 0; o.fix = s.fix ?? 0; o.x = s.x ?? 0; o.tilt = s.tilt ?? 0;
  for (let i = 0; i < 2; i++) {
    const a = i ? s.R : s.L, b = o.arms[i], k = sx(i);
    put(b.at, k, a.at).add(a.on ? mark : mid);
    put(b.elbow, k, a.elbow); put(b.palm, k, a.palm); put(b.point, k, a.point); b.grip = a.grip;
  }
  return o;
}
function blend(a: Solved, b: Solved, k: number) {
  a.y = mix(a.y, b.y, k); a.z = mix(a.z, b.z, k); a.lean = mix(a.lean, b.lean, k); a.turn = mix(a.turn, b.turn, k); a.nod = mix(a.nod, b.nod, k); a.fix = mix(a.fix, b.fix, k); a.x = mix(a.x, b.x, k); a.tilt = mix(a.tilt, b.tilt, k);
  for (let i = 0; i < 2; i++) {
    const p = a.arms[i], q = b.arms[i];
    p.at.lerp(q.at, k); p.elbow.lerp(q.elbow, k); p.palm.lerp(q.palm, k); p.point.lerp(q.point, k); p.grip = mix(p.grip, q.grip, k);
  }
  return a;
}

function perform(a: Act, t: number) {
  const M = shapes(a), W = Math.max(0.1, a.lead - a.whip), since = t - a.lead;
  const c = a.hold.control, wide = c === 'grab' ? 0.5 : 0.35;
  mark.set(clamp(a.x, -wide, wide), clamp(a.y, 0.95, 1.7), clamp(a.z, -0.95, c === 'grab' ? -0.4 : -0.55));
  if (since < 0) {
    const load = 0.75 * out3(t / Math.min(W, 0.26)) + 0.25 * clamp(t / W), go = clamp((t - W) / (a.lead - W));
    const L = solve(B, M.load), u = clamp(t / W), strain = Math.sin(t * 22) * 0.006 * u;
    L.y -= 0.04 * u; L.z += 0.04 * u; L.turn *= 0.8 + 0.4 * u; L.lean += (c === 'takedown' ? 0.1 : -0.05) * u;
    for (let i = 0; i < 2; i++) { const h = L.arms[i]; h.at.z += 0.05 * u; h.at.y += strain; h.at.x += sx(i) * 0.04 * u; if (c === 'grab') h.grip = 0.15 + 0.25 * Math.abs(Math.sin(t * 14)); }
    if (c === 'takedown') { L.x += Math.sin(t * 9) * 0.03; L.tilt += Math.sin(t * 9) * 0.06; }
    blend(A, L, load);
    if (go > 0) {
      const K = solve(B, M.land), body = out2(go), arms = go * go;
      for (let i = 0; i < 2; i++) {
        const p = A.arms[i], q = K.arms[i];
        p.at.lerp(q.at, arms); p.elbow.lerp(q.elbow, arms); p.palm.lerp(q.palm, arms); p.point.lerp(q.point, arms); p.grip = mix(p.grip, q.grip, arms);
        if (c === 'grab') p.at.x += sx(i) * 0.1 * Math.sin(Math.PI * go);
      }
      A.x = mix(A.x, K.x, body); A.y = mix(A.y, K.y, body); A.z = mix(A.z, K.z, body); A.lean = mix(A.lean, K.lean, body);
      A.turn = mix(A.turn, K.turn, body); A.tilt = mix(A.tilt, K.tilt, body); A.nod = mix(A.nod, K.nod, body); A.fix = mix(A.fix, K.fix, body);
    }
    return;
  }
  if (a.wrestle && a.went === 'hit') { grapple(a, a.wrestle, M, since); return; }
  const failed = a.went === 'evaded' || a.went === 'miss', caught = a.went === 'blocked' || a.went === 'soaked';
  solve(B, M.land);
  const C = solve(D, failed ? M.miss : M.done);
  if (caught) { blend(C, A, 0.6); C.fix = 1; }
  const landed = !failed && !caught;
  blend(B, C, landed && c === 'takedown' ? ease(0.06, 0.36, since) : out2(since / (c === 'shove' || failed ? 0.16 : 0.32)));
  if (failed || caught) {
    const up = a.caught ? out2((t - a.caught[0]) / Math.max(0.08, a.caught[1] - a.caught[0] - 0.04)) : 0;
    if (a.turned && a.caught) { blend(B, solve(E, HAULED), up); blend(A, B, 1); return; }
    blend(B, solve(E, M.open), Math.max(up, ease(0.22, 0.65, since)));
    const wob = Math.sin(since * 11) * (1 - ease(0.2, a.over, since)) * (1 - up);
    B.x += 0.04 * wob; B.tilt += 0.1 * wob; B.arms[0].at.y += 0.06 * wob; B.arms[1].at.y -= 0.06 * wob;
    if (a.caught && t < a.caught[1] + 0.1) { B.y *= 1 - 0.5 * up; B.lean *= 1 - 0.5 * up; blend(A, B, 1); return; }
  }
  if (landed && c !== 'grab') {
    const thru = Math.sin(Math.PI * clamp(since / 0.4));
    B.z -= 0.04 * thru; B.lean += 0.08 * thru; B.turn += 0.15 * thru * Math.sign(M.done.turn);
  }
  const from = landed && c === 'grab' ? GRIP : a.over * (failed ? 0.65 : c === 'shove' ? 0.3 : 0.55);
  blend(A, B, 1 - ease(from, a.over, since));
}

function grapple(a: Act, w: Wrestle, M: Moves, since: number) {
  solve(B, M.land);
  blend(B, solve(D, M.done), out2(since / 0.3));
  const sway = Math.sin(since * 7), jolt = w.on || w.end === 'broke' ? Math.exp(-w.since * 9) * (w.got ? 1 : 0) : 0;
  B.x += 0.06 * sway; B.tilt += 0.12 * sway; B.turn += 0.3 * sway; B.y -= 0.03;
  B.lean -= 0.18 * jolt; B.z += 0.05 * jolt; B.nod -= 0.15 * jolt;
  for (let i = 0; i < 2; i++) B.arms[i].at.y += 0.05 * sway * sx(i);
  if (w.on) { blend(A, B, 1); return; }
  const after = since - w.at;
  if (w.end === 'broke') blend(B, solve(D, SHOOK), out3(after / 0.14));
  else blend(B, solve(D, FLUNG), out2(after / 0.16));
  blend(A, B, 1 - ease(w.at + 0.15, a.over, since));
}

function place(r: Rig, s: number, k: number, a: Solved['arms'][number], reach = 0.97) {
  const u = upper(s);
  for (let i = 0; i < 4; i++) kept[i].copy(r.local[u + i]);
  const most = (r.len(u, fore(s)) + r.len(fore(s), hand(s))) * reach;
  v.subVectors(a.at, r.at[u]);
  if (v.length() > most) v.setLength(most);
  r.arm(s, v.add(r.at[u]), a.elbow, a.palm, a.point);
  r.grip(s, a.grip);
  if (k < 0.999) for (let i = 0; i < 4; i++) r.local[u + i].copy(g.copy(kept[i]).slerp(r.local[u + i], k));
  for (let i = 0; i <= fing(s) - u; i++) r.fk1(u + i);
}

interface Ease { k: number; open: number; cover: number; fresh: boolean; idle: number; g: number; n: number; wait: number; live: number }
const eases = new WeakMap<object, Ease>();
const STEPS = /^(dodge_|guard$)/, COVERS = /^block/;

function spin(r: Rig, t: number, way: number) {
  const k = out3(t / 0.12) * (1 - ease(0.3, 0.7, t));
  if (k <= 0.001) return;
  hold(r);
  T.x = 0.05 * way * k; T.y = -0.08 * k; T.z = 0; T.lean = 0.3 * k; T.tilt = 0.15 * way * k; T.chest = 1.1 * way * k; T.hip = 0.6 * way * k;
  carry(r, T); steady(r, 0.3, 0.25 * k);
  for (let s = 0; s < 2; s++) plant(r, s, 0, 0, 0, 0.4 * way * k, 0, T.hip);
  r.fk();
}

export function bearPose(r: Rig, f: Frame, b: Bearing) {
  let e = eases.get(f.who);
  const seed = b.seed, home = STANCES[Math.floor(seed * 7) % STANCES.length];
  if (!e) eases.set(f.who, (e = { k: 1, open: 0, cover: 0, fresh: true, idle: seed * 3, g: -1, n: Math.floor(seed * 5), wait: 0.8 + (seed % 1) * 1.5, live: 1 }));
  if (b.spun && f.move && /^(hit|stagger)/.test(f.move.clip)) spin(r, b.spun.t, b.spun.way);
  const m = f.move, a = b.act && (!m || m.take === b.act.hold.take) ? b.act : null;
  const step = !!m && !a && STEPS.test(m.clip), cover = !a && (m ? COVERS.test(m.clip) : f.stance === 'block');
  const mine = f.stance !== 'none' && (!m || !!a || step || cover);
  if (m || e.fresh) { e.k = mine ? 1 : 0; if (mine) e.cover = cover ? 1 : 0; }
  else { e.k = clamp(e.k + (mine ? 6 : -8) * f.dt); e.cover = clamp(e.cover + (cover ? 9 : -7) * f.dt); }
  e.fresh = false;
  e.open = clamp(e.open + (b.open ? 5 : -4) * f.dt);
  const k = e.k;
  if (k <= 0.001) return;

  hold(r);
  const t = a ? (m ? f.t : b.t) : 0, breath = Math.sin(f.clock * 2.4), c = ease(0, 1, e.cover);
  const fake = step && m!.take === 'feint' ? 0.45 * bump(0, 0.3, 0.45, 1, f.t / m!.seconds) : 0;
  e.idle += f.dt;
  const free = !m && !cover && !b.open;
  e.live = clamp(e.live + (free ? 4 : -6) * f.dt);
  if (e.g >= 0) { if ((e.g += f.dt) > 1.3) { e.g = -1; e.n++; e.wait = 1.8 + ((seed * 13 + e.n * 0.618) % 1) * 2.5; } }
  else if (free && (e.wait -= f.dt) <= 0) e.g = 0;
  const live = e.live, ph = e.idle * (0.9 + (seed % 0.3)), G = GESTURES[e.n % GESTURES.length], gk = e.g >= 0 ? bump(0, 0.3, 0.95, 1.3, e.g) * live : 0, gt = e.g;
  mid.addVectors(r.at[upper(0)], r.at[upper(1)]).multiplyScalar(0.5);
  const rest = () => {
    solve(A, home);
    const sway = Math.sin(ph * 2.1) * 0.7 + Math.sin(ph * 0.9 + 1) * 0.3, bob = Math.sin(ph * 4.2);
    A.x += 0.045 * sway * live; A.y -= (0.015 + 0.015 * bob) * live; A.tilt += 0.05 * sway * live; A.turn += 0.14 * Math.sin(ph * 1.3) * live; A.lean += 0.04 * bob * live;
    for (let i = 0; i < 2; i++) { const h = A.arms[i].at, o = ph * 2.6 + i * 2; h.x += 0.02 * Math.sin(o) * live; h.y += 0.025 * Math.sin(o * 1.3) * live; h.z += 0.03 * Math.cos(o) * live; }
    if (gk > 0) {
      blend(A, solve(B, G), gk);
      const beat = Math.sin(gt * 13) * gk;
      if (G === CALM) for (const h of A.arms) h.at.y += 0.06 * beat;
      else if (G === WAVE) { A.arms[0].at.z += 0.1 * (0.5 + 0.5 * beat) * gk; A.arms[0].at.y += 0.05 * beat; A.arms[0].grip += 0.5 * (0.5 + 0.5 * beat) * gk; }
      else A.tilt += 0.1 * Math.sin(gt * 5) * gk;
    }
    A.arms[0].at.y += breath * 0.012 - f.weary * 0.12; A.arms[1].at.y += breath * 0.008 - f.weary * 0.08;
    A.lean += f.weary * 0.08;
    if (e.open > 0) blend(A, solve(B, OPEN), ease(0, 1, e.open));
    if (fake > 0) blend(A, solve(B, MOVES.takedown.load), fake);
    if (c > 0) blend(A, solve(B, COVER), c);
    if (a) perform(a, t);
  };
  rest();
  const keep = a ? shapes(a).keep * (1 - A.fix * 0.7) : mix(step ? 0.8 : 0.35, 1, c);
  const chest = yawOf(r, CHEST), hips = yawOf(r, HIPS);
  T.x = A.x; T.y = A.y; T.z = A.z; T.lean = A.lean; T.tilt = A.tilt;
  if (A.fix > 0.001) {
    const H = r.at[HIPS], S = r.rest[HIPS].y / 0.95, dx = mid.x - H.x, dy = mid.y - H.y, dz = mid.z - H.z;
    T.x -= (H.x - r.rest[HIPS].x) * A.fix;
    T.y -= (H.y - 0.88 * S) * A.fix; T.z -= (H.z - 0.05 * S) * A.fix;
    T.lean -= (Math.atan2(-dz, dy) - 0.15) * 1.15 * A.fix; T.tilt -= Math.atan2(dx, dy) * A.fix;
  }
  T.x *= k; T.y *= k; T.z *= k; T.lean *= k; T.tilt *= k;
  T.chest = (A.turn - chest * (1 - keep)) * k; T.hip = (A.turn * 0.4 - hips * (1 - keep) * 0.6) * k;
  carry(r, T);
  steady(r, 0.9 * k, A.nod * k);
  const near = a && a.gap !== undefined && (a.went === null || a.went === 'hit') ? ease(a.lead - a.whip, a.lead, t) * (1 - ease(a.lead + a.over * 0.7, a.lead + a.over, t)) : 0;
  const heel = a && a.went === 'hit' && !a.wrestle ? 0.35 * bump(0, 0.1, 0.2, 0.45, t - a.lead) : 0, rear = footAt(0).p.z > footAt(1).p.z ? 0 : 1;
  for (let s = 0; s < 2; s++) {
    const over = near > 0 ? clamp(-(a!.gap! - 0.55) - footAt(s).p.z, 0, 0.25) * near : 0;
    plant(r, s, 0, 0, over, 0, s === rear ? heel : 0, T.hip * 0.6);
  }
  mid.addVectors(r.at[upper(0)], r.at[upper(1)]).multiplyScalar(0.5);
  rest();
  for (let s = 0; s < 2; s++) {
    const arm = A.arms[s], out = clamp((mid.z - arm.at.z - 0.3) / 0.25);
    shrug(r, s, 0.04 * k, 0.14 * out * k);
    place(r, s, k, arm, a?.hold.control === 'grab' && a.went === 'hit' ? 0.9 : 0.97);
  }
  r.fk();
}

const WRISTS: Shape = { y: -0.05, z: 0.04, lean: -0.12, turn: 0, fix: 1, ...both({ at: [0.16, 0.02, -0.3], elbow: [0.8, -1, 0.2], palm: [-1, 0, -0.3], point: [-0.2, 0.6, -0.8], grip: 0.9 }) };
const BURST: Shape = { y: -0.03, z: -0.04, lean: 0.1, turn: 0, fix: 1, ...both({ at: [0.4, 0.06, -0.34], elbow: [0.8, -0.8, 0.2], palm: [0.3, 0, -1], point: [0.4, 0.8, -0.4], grip: 0 }) };
const SNATCH: Shape = { y: -0.04, z: -0.04, lean: 0.12, turn: -0.3, fix: 1, L: { at: [0.1, 0.1, 0.2], on: true, elbow: [0.6, -1, 0.2], ...CLUTCH }, R: { at: [0.2, 0.0, -0.3], elbow: [0.6, -1, 0.3], ...REACH } };
const KNEE: Shape = { y: 0.0, z: -0.04, lean: -0.06, turn: 0.25, tilt: -0.08, fix: 1, ...both({ at: [0.16, -0.2, -0.3], elbow: [0.7, -0.8, 0.6], ...CLUTCH }) };

export function caughtPose(r: Rig, c: Caught) {
  const w = c.wrestle, q = c.turn;
  let k = 0, knee = 0;
  hold(r);
  mid.addVectors(r.at[upper(0)], r.at[upper(1)]).multiplyScalar(0.5);
  mark.set(clamp(c.x, -0.5, 0.5), clamp(c.y, 0.95, 1.6), clamp(c.z, -0.95, -0.4));
  const shape = () => {
    if (q) {
      const u = q.t - q.impact;
      k = ease(0, 0.07, q.t) * (1 - ease(0.12, 0.36, u));
      knee = ease(-0.12, 0, u) * (1 - ease(0.06, 0.28, u));
      blend(solve(A, SNATCH), solve(B, KNEE), ease(-0.12, 0.02, u));
    } else if (w) {
      const sway = Math.sin(w.t * 7), jolt = w.got ? Math.exp(-w.since * 9) : 0;
      k = ease(0, 0.12, w.t);
      solve(A, WRISTS);
      A.x -= 0.05 * sway; A.tilt -= 0.12 * sway; A.turn -= 0.35 * sway + 0.4 * jolt; A.lean -= 0.1 * jolt;
      for (let i = 0; i < 2; i++) A.arms[i].at.y -= 0.05 * sway * sx(i);
      if (!w.on) {
        const after = w.t - w.at;
        if (w.end === 'broke') blend(A, solve(B, BURST), out3(after / 0.1));
        else { const q2 = out2(after / 0.15); A.turn -= 1.0 * q2; A.lean += 0.45 * q2; A.y -= 0.08 * q2; A.tilt += 0.15 * q2; }
        k *= 1 - ease(0.1, w.end === 'broke' ? 0.2 : 0.3, after);
      }
    }
  };
  shape();
  if (k <= 0.001) return;
  const H = r.at[HIPS], S = r.rest[HIPS].y / 0.95, dx = mid.x - H.x, dy = mid.y - H.y, dz = mid.z - H.z;
  T.x = (A.x - (H.x - r.rest[HIPS].x)) * k; T.y = (A.y - (H.y - 0.88 * S)) * k; T.z = (A.z - (H.z - 0.05 * S)) * k;
  T.lean = (A.lean - (Math.atan2(-dz, dy) - 0.15) * 1.15) * k; T.tilt = (A.tilt - Math.atan2(dx, dy)) * k;
  T.chest = (A.turn - yawOf(r, CHEST) * 0.8) * k; T.hip = (A.turn * 0.4 - yawOf(r, HIPS) * 0.5) * k;
  carry(r, T);
  steady(r, 0.8 * k, A.nod * k);
  for (let s = 0; s < 2; s++) {
    if (s === 1 && knee > 0.001) {
      const p = footAt(1).p;
      plant(r, 1, (0.1 - p.x) * knee, 0.5 * knee, (-0.12 - p.z) * knee);
    } else plant(r, s, 0, 0, 0, 0, 0, T.hip * 0.6);
  }
  mid.addVectors(r.at[upper(0)], r.at[upper(1)]).multiplyScalar(0.5);
  shape();
  for (let s = 0; s < 2; s++) place(r, s, k, A.arms[s], 0.92);
  r.fk();
}
