import { Quaternion, Vector3 } from 'three/webgpu';
import type { Baked } from '../anims.ts';
import type { Animator, Layer } from '../motion.ts';
import { damp, ease } from '../motionfx/pose.ts';
import { CHEST, HEAD, JAW, NB, SPINE, Rig, clav, fing, fore, hand, sx, upper } from '../rig.ts';

const SOCIAL = /^(nod|shake_head|look_around|wave|point|check_watch|talk|drink|phone|phone_call|high_five)(_|$)/;
const CHATTY = /^talk(_|$)/;

interface Mask {
  arms: [number, number];
  over: Float32Array[] | null;
  trunk: number;
  from: Quaternion | null;
}
const masks = new WeakMap<Baked, Mask | null>();
const v = new Vector3(), inv = new Quaternion(), q = new Quaternion(), d = new Quaternion(), none = new Quaternion();

function use(o: Rig, s: number) {
  const L = o.len(upper(s), fore(s)) + o.len(fore(s), hand(s));
  v.subVectors(o.at[hand(s)], o.at[upper(s)]).applyQuaternion(inv.copy(o.world[CHEST]).invert()).divideScalar(L);
  return Math.hypot(Math.max(0, v.y + 0.82), Math.max(0, -v.z - 0.18), Math.max(0, -sx(s) * v.x - 0.05), Math.max(0, sx(s) * v.x - 0.35));
}

export function maskOf(c: Baked, o: Rig, data: Float32Array): Mask | null {
  let m = masks.get(c);
  if (m !== undefined) return m;
  m = null;
  if (SOCIAL.test(c.clip.name)) {
    const n = Math.max(1, Math.min(c.frames, 32)), over = [new Float32Array(n + 1), new Float32Array(n + 1)];
    for (let i = 0; i <= n; i++) {
      o.read(data, c.start + (i / n) * c.frames);
      for (let s = 0; s < 2; s++) over[s][i] = ease(0.12, 0.24, use(o, s));
    }
    const held = c.clip.held?.side;
    const arms = over.map((w, s) => (s === held ? 1 : Math.max(...w))) as [number, number];
    const chatty = CHATTY.test(c.clip.name) && c.clip.loop;
    if (chatty) for (let s = 0; s < 2; s++) {
      const w = over[s], r = Math.max(1, Math.round((0.3 / c.clip.dur) * n)), out = new Float32Array(n + 1);
      for (let i = 0; i <= n; i++) for (let j = -r; j <= r; j++) out[i] = Math.max(out[i], w[(i + j + n) % n] * (1 - (Math.abs(j) / (r + 1)) ** 2));
      over[s] = out;
    }
    if (chatty || arms[0] < 1 || arms[1] < 1) {
      o.read(data, c.start);
      m = { arms, over: chatty ? over : null, trunk: 0.3 + 0.4 * Math.max(...arms), from: c.clip.loop ? null : o.world[CHEST].clone().invert() };
    }
  }
  masks.set(c, m);
  return m;
}

interface State { rig: Rig; now: Layer | null; was: Layer | null; age: number; still: number }
const states = new WeakMap<Rig, State>();
let cur: State | null = null, table: Float32Array | null = null, spare: Rig | null = null;

export function gesturesOf(R: Rig, a: Animator, data: Float32Array, dt: number) {
  const L = a.layer;
  let st = states.get(R);
  cur = null;
  if (!st && !L) return;
  const goal = a.gaits && a.moving ? 0 : 1;
  if (!st) states.set(R, (st = { rig: R, now: null, was: null, age: 0, still: goal }));
  if (st.was && (st.age += dt) > 1) st.was = null;
  if (L !== st.now) {
    if (st.now) { st.was = st.now; st.age = 0; } else if (!st.was) st.still = L && L.w > 0.5 ? 1 : goal;
    st.now = L;
  }
  if (!L && !st.was) return;
  st.still += (goal - st.still) * damp(8, dt);
  cur = st; table = data;
}

const TELL = [HEAD, hand(0), hand(1)];
function holds(o: Rig, data: Float32Array, row: number) {
  const n = Math.floor(row), f = row - n, W = NB * 8;
  for (const b of TELL) {
    const i = n * W + b * 8, w = o.world[b];
    q.fromArray(data, i);
    if (f > 0) q.slerp(d.fromArray(data, i + W), f);
    if (Math.abs(q.x - w.x) + Math.abs(q.y - w.y) + Math.abs(q.z - w.z) + Math.abs(q.w - w.w) > 1e-4) return false;
  }
  return true;
}

let sampled: Rig | null = null;
export const sampledLayer = (o: Rig | null) => { sampled = o; };

export function layMasked(R: Rig, o: Rig, k: number): boolean {
  if (!cur || !table || cur.rig !== R || cur.still > 0.995) return false;
  const { now, was, still } = cur;
  const L = now && (o === sampled || holds(o, table, now.row)) ? now : was && holds(o, table, was.row) ? was : null;
  if (!L) return false;
  let m = masks.get(L.clip);
  if (m === undefined) {
    spare ??= new Rig(o.rest.flatMap((r) => r.toArray()));
    m = maskOf(L.clip, spare, table);
  }
  if (!m) return false;
  const t = m.trunk + (1 - m.trunk) * still;
  if (m.from) {
    d.multiplyQuaternions(o.world[CHEST], m.from);
    q.slerpQuaternions(none, d, k * 0.5 * (1 - still));
    R.local[SPINE].multiply(q).slerp(o.local[SPINE], k * 0.5 * still);
    R.local[CHEST].multiply(q).slerp(o.local[CHEST], k * still);
  } else {
    R.local[SPINE].slerp(o.local[SPINE], k * 0.5 * t);
    R.local[CHEST].slerp(o.local[CHEST], k * t);
  }
  for (let i = CHEST + 1; i <= JAW; i++) R.local[i].slerp(o.local[i], k);
  for (let s = 0; s < 2; s++) {
    let share = m.arms[s];
    if (m.over) {
      const W = m.over[s], f = Math.min(W.length - 1, Math.max(0, ((L.row - L.clip.start) / L.clip.frames) * (W.length - 1))), i = Math.min(W.length - 2, Math.floor(f));
      share = W[i] + (W[i + 1] - W[i]) * (f - i);
    }
    const w = k * (share + (1 - share) * still);
    if (w > 0) for (let i = clav(s); i <= fing(s); i++) R.local[i].slerp(o.local[i], w);
  }
  return true;
}
