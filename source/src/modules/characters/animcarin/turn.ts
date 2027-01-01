interface Climbing {
  readonly entering: boolean; readonly phase: string; readonly progress: number; readonly round: boolean;
  readonly step: number; readonly hurry: boolean; readonly outside: { x: number; z: number };
  readonly at: { x: number; z: number };
}
interface Shown { position: { x: number; z: number }; rotation: { y: number } }
interface Turn { from: number; t: number; walk: number; span: number; lean: number; pull: number }

const LEAST = 0.3, LONGEST = 0.5, INTO = 0.2;
const HASTE = 2.6;

const turns = new WeakMap<Climbing, Turn | null>();
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const spread = (u: number) => { u = clamp(u, 0, 1); return 0.7 * u + 0.3 * u * u * (3 - 2 * u); };

function plan(s: Climbing, from: number, dt: number): Turn | null {
  const walking = s.phase === 'walk';
  if (!s.entering || s.round || Math.abs(from) < 0.05 || (!walking && s.progress > 0.12)) return null;
  const walk = walking ? dt - s.progress : 0, span = Math.min(walk + INTO, Math.max(Math.min(walk, LONGEST), LEAST));
  const o = s.outside, dx = o.x - s.at.x, dz = o.z - s.at.z, far = Math.hypot(dx, dz);
  const pull = clamp((far - 1) / 1.5, 0, 0.8), lean = pull ? wrap(Math.atan2(-dx, -dz)) : 0;
  if (Math.abs(lean) > 1 && Math.abs(from) > 2 && lean * from < 0) from += Math.sign(lean) * 2 * Math.PI;
  return { from, t: 0, walk, span, lean, pull };
}

export function turnIn(s: Climbing, o: Shown, car: number, was: number, dt: number) {
  if (!s.entering) return;
  const walking = s.phase === 'walk', step = walking ? s.step : dt * (s.hurry ? HASTE : 1);
  let T = turns.get(s);
  if (T === undefined) turns.set(s, (T = plan(s, wrap(was - car), step)));
  if (!T) return;
  T.t = walking ? T.walk + s.progress : Math.max(T.t, T.walk) + step;
  const u = T.t / T.span;
  if (u >= 1) { turns.set(s, null); return; }
  const base = T.from * (1 - spread(u)), yaw = base + (T.lean - base) * T.pull * Math.sin(Math.PI * u) ** 2;
  o.rotation.y = car + wrap(yaw);
  if (walking) return;
  const out = s.outside, x = s.at.x - out.x, z = s.at.z - out.z, c = Math.cos(yaw), n = Math.sin(yaw);
  const mx = x * c + z * n - x, mz = z * c - x * n - z, C = Math.cos(car), N = Math.sin(car);
  o.position.x += mx * C + mz * N; o.position.z += mz * C - mx * N;
}
