import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import type { Clip } from '../anims.ts';
import { CHEST, HEAD, HIPS, JAW, NECK, SPINE, type Rig, foot, sx, toe } from '../rig.ts';
import type { BrawlClip, BrawlTiming } from './api.ts';

export interface Take {
  dur: number; loop: boolean;
  windup: number; impact: number;
  hand: 0 | 1;
  reach: number;
  recorded: boolean;
  shelled?: boolean;
  floor?: boolean;
  aimed?: boolean;
  speed?: number;
  timing?: BrawlTiming;
  travel?: { dist: number; from: number; to: number; way?: readonly [number, number] };
  after?: Take;
  pose(r: Rig, t: number): void;
}

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };

interface Hand { x: number; y: number; z: number; ex: number; ey: number; ez: number; px: number; py: number; pz: number }
interface Foot { x: number; z: number; pitch: number; lift: number; yaw: number }
interface Pose {
  x: number; y: number; z: number; lean: number; turn: number; tilt: number;
  nod: number; gaze: number; cock: number;
  jaw: number;
  ride: number;
  h: [Hand, Hand]; f: [Foot, Foot];
}
type PoseIn = Partial<Omit<Pose, 'h' | 'f'>> & { l?: Partial<Hand>; r?: Partial<Hand>; fl?: Partial<Foot>; fr?: Partial<Foot> };

const GUARD: Pose = {
  x: 0.02, y: -0.09, z: 0.02, lean: 0.16, turn: -0.5, tilt: 0, nod: 0.14, gaze: 0, cock: 0, jaw: 0, ride: 1,
  h: [
    { x: -0.07, y: 1.36, z: -0.36, ex: -0.5, ey: -1, ez: 0.1, px: 1, py: 0, pz: 0.3 },
    { x: 0.13, y: 1.38, z: -0.2, ex: 0.4, ey: -1, ez: 0.1, px: -0.8, py: 0, pz: 0.6 },
  ],
  f: [{ x: -0.1, z: -0.2, pitch: 0, lift: 0, yaw: -0.2 }, { x: 0.17, z: 0.2, pitch: -0.3, lift: 0, yaw: -0.75 }],
};
const SCALARS = ['x', 'y', 'z', 'lean', 'turn', 'tilt', 'nod', 'gaze', 'cock', 'jaw', 'ride'] as const;
const HK = ['x', 'y', 'z', 'ex', 'ey', 'ez', 'px', 'py', 'pz'] as const;
const FK = ['x', 'z', 'pitch', 'lift', 'yaw'] as const;

function make(o: PoseIn, base = GUARD): Pose {
  const { l, r, fl, fr, ...rest } = o;
  return { ...base, ...rest, h: [{ ...base.h[0], ...l }, { ...base.h[1], ...r }], f: [{ ...base.f[0], ...fl }, { ...base.f[1], ...fr }] };
}
function blend(a: Pose, b: Pose, k: number, o: Pose) {
  for (const s of SCALARS) o[s] = a[s] + (b[s] - a[s]) * k;
  for (let i = 0; i < 2; i++) {
    for (const s of HK) o.h[i][s] = a.h[i][s] + (b.h[i][s] - a.h[i][s]) * k;
    for (const s of FK) o.f[i][s] = a.f[i][s] + (b.f[i][s] - a.f[i][s]) * k;
  }
  return o;
}

const gq = new Quaternion().setFromEuler(new Euler(-GUARD.lean, GUARD.turn, 0, 'YXZ')).invert();
const tmp = new Vector3(), elbow = new Vector3(), palm = new Vector3(), shift = new Vector3();

function draw(r: Rig, p: Pose) {
  r.reset();
  r.root.set(p.x, p.y, p.z);
  r.bend(HIPS, p.lean * 0.35, p.turn * 0.45, p.tilt * 0.4);
  r.bend(SPINE, p.lean * 0.32, p.turn * 0.27, p.tilt * 0.3);
  r.bend(CHEST, p.lean * 0.33, p.turn * 0.28, p.tilt * 0.3);
  const down = p.nod - p.lean, look = p.gaze - p.turn * 0.9, cock = p.cock - p.tilt * 0.6;
  r.bend(NECK, down * 0.4, look * 0.4, cock * 0.4).bend(HEAD, down * 0.6, look * 0.6, cock * 0.6);
  r.rot(JAW, -p.jaw);
  for (let s = 0; s < 2; s++) r.shrug(s, 0.06, 0.35 * clamp((-p.h[s].z - 0.35) * 4));
  r.fk();
  for (let s = 0; s < 2; s++) {
    const f = p.f[s], hgt = r.rest[foot(0)].y, piv = f.pitch > 0 ? 0.05 : -0.13, c = Math.cos(f.pitch), sn = Math.sin(f.pitch);
    r.leg(s, f.x + p.x * 0.4, f.lift + hgt * c + piv * sn, f.z + piv + (hgt * sn - piv * c), f.pitch, f.yaw, 0.2);
    r.rot(toe(s), Math.max(0, -f.pitch) * clamp(1 - f.lift / 0.08)); r.fk1(toe(s));
  }
  for (let s = 0; s < 2; s++) {
    const h = p.h[s];
    tmp.set(h.x, h.y, h.z);
    if (p.ride > 0) {
      shift.set(h.x - GUARD.x, h.y - GUARD.y - 1.1, h.z - GUARD.z).applyQuaternion(gq).applyQuaternion(r.world[CHEST]);
      shift.x += p.x; shift.y += p.y + 1.1; shift.z += p.z;
      shift.lerp(tmp.set(h.x + p.x - GUARD.x, h.y + p.y - GUARD.y, h.z + p.z - GUARD.z), 0.6);
      tmp.set(h.x, h.y, h.z).lerp(shift, p.ride);
    }
    r.arm(s, tmp, elbow.set(h.ex, h.ey, h.ez), palm.set(h.px, h.py, h.pz));
    r.grip(s, 1);
  }
  r.fk();
}

const work = make({});
type Key = [number, Pose, ((u: number) => number)?];
const out = (u: number) => 1 - (1 - u) * (1 - u);
const snap = (u: number) => u * u * (2 - u) * 0.5 + u * 0.5;

function keyed(keys: Key[], o: Partial<Take> = {}): Take {
  const dur = keys[keys.length - 1][0];
  return {
    dur, loop: false, windup: 0, impact: 0.1, hand: 0, reach: 0, recorded: false, ...o,
    pose(r, t) {
      const s = clamp(t) * dur;
      let i = 0;
      while (i < keys.length - 2 && s > keys[i + 1][0]) i++;
      const [t0, a] = keys[i], [t1, b, e] = keys[i + 1];
      draw(r, blend(a, b, (e ?? smooth)(clamp((s - t0) / Math.max(1e-4, t1 - t0))), work));
    },
  };
}
const looped = (dur: number, at: (ph: number) => Pose): Take => ({ dur, loop: true, windup: 0, impact: 0, hand: 0, reach: 0, recorded: false, pose: (r, t) => draw(r, at(t * Math.PI * 2)) });

const H = (s: number, x: number, y: number, z: number, e: [number, number, number], p: [number, number, number]): Partial<Hand> =>
  ({ x: sx(s) * x, y, z, ex: sx(s) * e[0], ey: e[1], ez: e[2], px: sx(s) * p[0], py: p[1], pz: p[2] });
const side = (s: number, h: Partial<Hand>): PoseIn => (s ? { r: h } : { l: h });

const BLOCK = make({
  y: -0.13, lean: 0.24, turn: -0.25, nod: 0.3, ride: 0.3, z: 0.04,
  l: H(0, 0.08, 1.47, -0.24, [0.15, -1, -0.3], [-0.4, 0, 1]), r: H(1, 0.09, 1.47, -0.23, [0.15, -1, -0.3], [-0.4, 0, 1]),
});

function strike(s: 0 | 1, w: number, hit: number, dur: number, load: PoseIn, land: PoseIn, follow: PoseIn = {}, via?: PoseIn): Take {
  const L = make(load), K = make({ ride: 0, ...land }), F = make(follow, K);
  const reach = -K.h[s].z + 0.1;
  const keys: Key[] = [[0, GUARD], [w, L, out]];
  if (via) keys.push([w + (hit - w) * 0.5, make({ ride: 0, ...via }, blend(L, K, 0.5, make({}))), (u) => u], [hit, K, (u) => u]);
  else keys.push([hit, K, snap]);
  keys.push([hit + Math.min(0.08, (dur - hit) * 0.25), F, out], [dur, GUARD]);
  return keyed(keys, { hand: s, windup: w, impact: hit, reach });
}

const DOWN: [number, number, number] = [-0.1, -1, 0], IN: [number, number, number] = [-1, 0, 0];

function jab(w = 0.03, hit = 0.13, dur = 0.42) {
  const land = { z: -0.12, y: -0.11, x: 0, lean: 0.26, turn: -0.85, ...side(0, H(0, 0.02, 1.48, -0.62, [0.8, -0.8, 0], DOWN)), fl: { z: -0.3 } };
  return strike(0, w, hit, dur, { z: 0.03 - 0.02, turn: -0.42, l: { z: -0.33 } }, land, { z: -0.13, l: { z: -0.63 } });
}
function cross(w = 0.04, hit = 0.16, dur = 0.5, big = 0) {
  return strike(1, w, hit, dur,
    { turn: -0.62 - 0.35 * big, z: 0.04 + 0.06 * big, lean: 0.14 - 0.12 * big, y: -0.1 - 0.04 * big, ride: 0.5, r: big ? H(1, 0.26, 1.38, 0.02, [0.6, -0.6, 1], IN) : {} },
    { z: -0.12, x: -0.03, y: -0.12, lean: 0.3, turn: 0.55, tilt: -0.08, ...side(1, H(1, 0.0, 1.48, -0.64, [0.8, -0.8, 0], DOWN)), ...side(0, H(0, 0.13, 1.36, -0.3, [0.5, -1, 0.3], IN)), fr: { pitch: -0.6, yaw: -0.2, z: 0.16 }, fl: { z: -0.28 } },
    { turn: 0.65, z: -0.13 });
}
function hook(s: 0 | 1, w = 0.07, hit = 0.2, dur = 0.58, big = 0) {
  const k = sx(s);
  return strike(s, w, hit, dur,
    { turn: -k * (0.55 + 0.5 * big), x: k * 0.06, y: -0.13, tilt: k * 0.1, ride: 0.2, ...(big ? { lean: 0.05 } : {}), ...side(s, H(s, 0.34 + 0.2 * big, 1.4 + 0.08 * big, -0.22 + 0.25 * big, [1, 0, 0.6], IN)) },
    { z: -0.08, x: -k * 0.05, y: -0.11, lean: 0.24, turn: k * 0.75, tilt: -k * 0.14, ...side(s, H(s, 0.1, 1.47, -0.54, [1, 0.15, 0.1], [-0.6, -0.8, 0])), ...(s ? { fr: { pitch: -0.6, yaw: -0.1 } } : { fl: { pitch: -0.45, yaw: -0.8 } }) },
    { turn: k * 1.0, ...side(s, { x: -k * 0.1, z: -0.45 }) },
    side(s, H(s, 0.36, 1.46, -0.42, [1, 0.2, 0.3], [-0.6, -0.8, 0])));
}
function bodyBlow(s: 0 | 1, w = 0.07, hit = 0.19, dur = 0.58, big = 0) {
  const k = sx(s);
  return strike(s, w, hit, dur,
    { y: -0.24, x: k * (0.08 + 0.04 * big), lean: 0.38, tilt: k * 0.25, turn: -k * (0.5 + 0.4 * big), ride: 0.3, ...side(s, H(s, 0.32 + 0.1 * big, 1.0, -0.12 + 0.15 * big, [1, -0.3, 0.6], IN)), ...side(1 - s, { y: 1.22 }) },
    { y: -0.22, z: -0.14, x: -k * 0.03, lean: 0.45, tilt: k * 0.12, turn: k * 0.65, nod: 0.05, ...side(s, H(s, 0.06, 1.1, -0.52, [1, -0.2, 0.2], [-0.8, 0.5, 0])), ...side(1 - s, H(1 - s, 0.13, 1.22, -0.36, [0.5, -1, 0.2], IN)), fl: { z: -0.3 } },
    { turn: k * 0.8 },
    side(s, H(s, 0.3, 1.06, -0.4, [1, -0.2, 0.4], IN)));
}
function uppercut(w = 0.12, hit = 0.25, dur = 0.8) {
  return strike(1, w, hit, dur,
    { y: -0.24, x: 0.07, z: -0.02, lean: 0.34, tilt: 0.2, turn: -0.8, ride: 0.2, ...side(1, H(1, 0.22, 0.98, -0.2, [0.4, -1, 0.5], [-0.3, 0, 1])) },
    { y: -0.04, z: -0.14, x: -0.02, lean: 0.08, tilt: -0.14, turn: 0.6, nod: -0.1, ...side(1, H(1, 0.02, 1.42, -0.52, [0.2, -1, -0.2], [0, 0, 1])), ...side(0, H(0, 0.14, 1.38, -0.32, [0.5, -1, 0.2], IN)), fr: { pitch: -0.65, yaw: -0.1 }, fl: { z: -0.3, pitch: -0.2 } },
    { y: -0.02, lean: 0.0, turn: 0.75, r: { y: 1.62, z: -0.48 } },
    side(1, H(1, 0.1, 1.14, -0.5, [0.3, -1, 0.1], [0, 0, 1])));
}
function overhand(w = 0.13, hit = 0.26, dur = 0.8, big = 0) {
  return strike(1, w, hit, dur,
    { y: -0.12, x: 0.08, z: 0.1, lean: 0.02, tilt: 0.18, turn: -1.1 - 0.2 * big, ride: 0.1, ...side(1, H(1, 0.36 + 0.15 * big, 1.58, 0.12 + 0.08 * big, [1, -0.2, 0.7], [-0.5, 0, -1])), ...side(0, H(0, 0.1, 1.4, -0.45, [0.5, -1, 0], IN)) },
    { y: -0.15, z: -0.18, x: -0.06, lean: 0.4, tilt: -0.25, turn: 0.7, ...side(1, H(1, -0.02, 1.48, -0.66, [1, 0.5, 0], DOWN)), ...side(0, H(0, 0.18, 1.25, -0.25, [0.5, -0.6, 0.8], IN)), fr: { pitch: -0.7, yaw: 0, z: 0.12 }, fl: { z: -0.34 } },
    { turn: 1.0, lean: 0.48, r: { x: -0.16, y: 1.25, z: -0.55 } },
    side(1, H(1, 0.34 + 0.15 * big, 1.68, -0.35, [1, 0.6, 0.2], DOWN)));
}

function react(peak: PoseIn, dur = 0.55, at = 0.09, base = GUARD, mid: PoseIn = {}): Take {
  const P = make(peak, base), M = make(mid, blend(base, P, 0.6, make({})));
  return keyed([[0, base], [at, P, out], [at + (dur - at) * 0.35, M], [dur, base]], { impact: at });
}
const loose = (s: number, x: number, y: number, z: number) => H(s, x, y, z, [0.7, -0.8, 0.3], IN);

function dodge(dx: number, dz: number): Take {
  const A = make({ x: dx * 0.14, z: dz * 0.14, y: -0.24, lean: dz ? -0.12 : 0.3, tilt: dx * 0.38, turn: -0.35 - dx * 0.25, nod: 0.2 });
  const lead = dx > 0 || dz > 0 ? 1 : 0, B = make({ y: -0.17 }, A);
  B.f[lead] = { ...B.f[lead], x: B.f[lead].x + dx * 0.22, z: B.f[lead].z + dz * 0.22, lift: 0.08 };
  B.f[1 - lead] = { ...B.f[1 - lead], x: B.f[1 - lead].x - dx * 0.12, z: B.f[1 - lead].z - dz * 0.12, pitch: -0.5, lift: 0.04 };
  const C = make({ y: -0.2, x: dx * 0.08, z: dz * 0.1 }, A);
  C.f[lead] = { ...C.f[lead], x: C.f[lead].x + dx * 0.1, z: C.f[lead].z + dz * 0.1 };
  return keyed([[0, GUARD], [0.08, A, out], [0.17, B], [0.3, C], [0.46, GUARD]], { impact: 0.12 });
}

const REEL: Record<'back' | 'left' | 'right' | 'forward', PoseIn> = {
  back: { z: 0.12, y: -0.1, lean: -0.22, turn: -0.3, nod: -0.45, jaw: 0.25, ride: 0.9, l: { x: -0.24, y: 1.2 }, r: { x: 0.3, y: 1.22 }, fr: { z: 0.32 } },
  left: { x: -0.1, y: -0.12, lean: 0.15, tilt: -0.28, turn: -0.1, gaze: 0.75, cock: -0.35, nod: 0, jaw: 0.2, ride: 0.9, l: { x: -0.26, y: 1.18 }, r: { y: 1.25 }, fl: { x: -0.24 } },
  right: { x: 0.12, y: -0.12, lean: 0.15, tilt: 0.28, turn: -0.9, gaze: -0.75, cock: 0.35, nod: 0, jaw: 0.2, ride: 0.9, l: { y: 1.2 }, r: { x: 0.32, y: 1.18 }, fr: { x: 0.3 } },
  forward: { z: -0.12, y: -0.14, lean: 0.5, turn: -0.2, nod: 0.35, jaw: 0.2, ride: 0.2, l: loose(0, 0.28, 1.1, -0.5), r: loose(1, 0.3, 1.1, -0.45), fl: { z: -0.34 }, fr: { z: 0.14 } },
};
function reel(way: keyof typeof REEL): Take {
  const o = REEL[way], A = make(o), B = make({ ...o, x: (o.x ?? 0.02) * 1.4, y: -0.15, lean: (o.lean ?? 0) * 1.3, tilt: -(o.tilt ?? 0) * 0.3 + (o.tilt ?? 0) });
  const C = make({});
  blend(GUARD, A, 0.6, C);
  B.f[0] = { ...A.f[0], lift: 0.07 }; C.f[1] = { ...C.f[1], lift: 0.06 };
  return keyed([[0, GUARD], [0.12, A, out], [0.4, B], [0.65, C], [1.0, GUARD]], { impact: 0.12 });
}

let made: Partial<Record<BrawlClip, Take>> | null = null;
export function generated(name: BrawlClip): Take | undefined {
  made ??= {
    guard: looped(1.6, (a) => make({ x: 0.02 + 0.02 * Math.sin(a), y: -0.09 - 0.015 * Math.sin(2 * a), turn: -0.5 + 0.05 * Math.sin(a), l: { y: 1.36 + 0.02 * Math.cos(2 * a) } })),
    block: looped(1.2, (a) => make({ y: -0.13 - 0.008 * Math.sin(a) }, BLOCK)),
    jab: jab(), cross: cross(), hook_left: hook(0), hook_right: hook(1), body: bodyBlow(0), body_right: bodyBlow(1), jab_right: cross(0.03, 0.13, 0.42), hook_heavy: hook(0, 0.13, 0.26, 0.8, 1),
    block_hit_left: react({ x: -0.06, tilt: -0.15, z: 0.08, l: { x: -0.12, z: -0.17 }, r: { x: 0.05, z: -0.17 } }, 0.35, 0.06, BLOCK),
    block_hit_right: react({ x: 0.1, tilt: 0.15, z: 0.08, l: { x: -0.04, z: -0.16 }, r: { x: 0.13, z: -0.16 } }, 0.35, 0.06, BLOCK),
    uppercut: uppercut(), overhand: overhand(), haymaker: overhand(0.2, 0.33, 1.0, 1),
    enemy_jab: cross(0.33, 0.46, 1.0, 1), enemy_hook: hook(1, 0.4, 0.53, 1.1, 1), enemy_hook_left: hook(0, 0.4, 0.53, 1.1, 1),
    enemy_body: bodyBlow(0, 0.37, 0.5, 1.05, 1), enemy_uppercut: uppercut(0.4, 0.53, 1.1),
    hit_back: react(REEL.back), hit_left: react(REEL.left), hit_right: react(REEL.right), hit_forward: react(REEL.forward, 0.6, 0.11),
    hit_body: react({ y: -0.2, z: 0.14, lean: 0.7, turn: -0.15, nod: 0.5, jaw: 0.3, ride: 0, l: loose(0, 0.06, 0.98, -0.2), r: loose(1, 0.06, 1.04, -0.18) }, 0.7, 0.12),
    block_hit: react({ z: 0.1, lean: 0.08, nod: 0.4, l: { z: -0.16 }, r: { z: -0.15 } }, 0.35, 0.06, BLOCK),
    stagger: reel('back'), stagger_left: reel('left'), stagger_right: reel('right'), stagger_forward: reel('forward'),
    dodge_left: dodge(-1, 0), dodge_right: dodge(1, 0), dodge_back: dodge(0, 1),
    taunt: keyed([[0, GUARD], [0.4, make({ y: -0.04, lean: 0.02, turn: -0.1, nod: -0.1, ride: 0, l: loose(0, 0.45, 1.3, -0.3), r: loose(1, 0.45, 1.3, -0.3) })], [1.0, make({ y: -0.05, lean: 0.0, turn: -0.1, nod: -0.12, cock: 0.15, ride: 0, l: loose(0, 0.5, 1.36, -0.28), r: loose(1, 0.5, 1.36, -0.28) })], [1.5, GUARD]], { impact: 0.4 }),
  };
  return made[name];
}

export function borrowed(c: Clip | undefined, impact: number): Take | undefined {
  return c && { dur: c.dur, loop: false, windup: 0, impact, hand: 1, reach: 0, recorded: false, floor: true, pose: (r, t) => { r.reset(); c.pose(r, t); r.fk(); } };
}
