
import { fing, hand, sx } from '../../rig.ts';
import { again, over, under } from './under.ts';

interface Shape { pos: Float32Array; nrm: Float32Array; bones: Float32Array; weights: Float32Array }

const KNUCKLE = 0.45, TIP = 0.25;
const FIRST = 0.03, SECOND = 0.04;
const BLEND = 0.015;
const LONGEST = 0.16;
const STEPS = 8;

const share = (p: Shape, i: number, b: number) => { let w = 0; for (let c = i * 4; c < i * 4 + 4; c++) if (p.bones[c] === b) w += p.weights[c]; return w; };
const bend = (u: number) => KNUCKLE * Math.min(1, u / FIRST) + TIP * Math.max(0, Math.min(1, (u - FIRST) / SECOND));

export function freeFingers(parts: Shape[], joints: ArrayLike<number> | undefined) {
  let freed = 0;
  if (!joints) return freed;
  for (const s of [0, 1]) {
    const H = hand(s), F = fing(s), kx = joints[F * 3], ky = joints[F * 3 + 1], kz = joints[F * 3 + 2], inward = -sx(s);
    let near = 0, nn = 0, far = 0, nf = 0, bound = false;
    for (const p of parts) for (let i = 0; i < p.pos.length / 3 && !bound; i++) {
      const { pos, bones: B, weights: W } = p, c = i * 4;
      if (share(p, i, F) > 0) { bound = true; break; }
      if (B[c] !== H || W[c] < 0.5) continue;
      const u = ky - pos[i * 3 + 1];
      if (u > LONGEST) { bound = true; break; }
      if (u < 0.005 || Math.abs(pos[i * 3 + 2] - kz) > 0.045) continue;
      const o = (pos[i * 3] - kx) * inward;
      if (u < 0.03) { near += o; nn++; } else if (u > 0.05) { far += o; nf++; }
    }
    if (bound || !nn || !nf || far / nf - near / nn > 0.005) continue;
    freed++;
    for (const p of parts) {
      let own = false;
      for (let i = 0; i < p.pos.length / 3; i++) {
        const u = ky - p.pos[i * 3 + 1], k = Math.min(1, (u + BLEND) / (2 * BLEND));
        if (k <= 0) continue;
        const w = share(p, i, H);
        if (w <= 0) continue;
        if (!own) { own = true; p.pos = p.pos.slice(); p.nrm = p.nrm.slice(); p.bones = p.bones.slice(); p.weights = p.weights.slice(); }
        if (u > 0) {
          let x = 0, y = 0;
          for (let j = 0; j < STEPS; j++) { const a = bend(((j + 0.5) * u) / STEPS); x += (Math.sin(a) * u) / STEPS; y += (Math.cos(a) * u) / STEPS; }
          const a = bend(u), c = Math.cos(a), n = Math.sin(a), o = (p.pos[i * 3] - kx) * inward, v = p.nrm[i * 3] * inward;
          p.pos[i * 3] = kx + inward * (x + o * c);
          p.pos[i * 3 + 1] = ky - y + o * n;
          p.nrm[i * 3] = inward * (v * c - p.nrm[i * 3 + 1] * n);
          p.nrm[i * 3 + 1] = v * n + p.nrm[i * 3 + 1] * c;
        }
        give(p, i * 4, H, F, w * k);
      }
    }
  }
  return freed;
}

function give(p: Shape, o: number, from: number, to: number, w: number) {
  const list: [number, number][] = [[to, w]];
  for (let c = o; c < o + 4; c++) {
    const left = p.weights[c] - (p.bones[c] === from ? w : 0);
    if (left > 1e-4) list.push([p.bones[c], left]);
  }
  list.sort((a, b) => b[1] - a[1]);
  list.length = Math.min(4, list.length);
  const sum = list.reduce((t, e) => t + e[1], 0);
  for (let c = 0; c < 4; c++) { p.bones[o + c] = list[c]?.[0] ?? 0; p.weights[o + c] = list[c] ? list[c][1] / sum : 0; }
}

interface Job { parts: Shape[]; kit?: unknown }
interface Folder { fold(job: Job, ...x: unknown[]): unknown }
interface Batch { R: { joints: ArrayLike<number> }; folders: Folder | null; add(...x: unknown[]): Promise<void> }
const joined = new WeakSet<object>(), freed = new WeakSet<object>(), watched = new WeakMap<object, ReturnType<typeof under<Folder['fold']>>>();

export function freeBatched(M: { prototype: object }) {
  const P = M.prototype as Batch;
  if (joined.has(P)) return;
  joined.add(P);
  const add = P.add;
  P.add = function () {
    if (!joined.has(this)) {
      joined.add(this);
      let f = this.folders;
      const mass = this, own = (g: Folder | null) => {
        if (!g) return;
        const had = watched.get(g);
        if (had) { again(g, 'fold', had); return; }
        const fold = under<Folder['fold']>(g, 'fold');
        watched.set(g, fold);
        over(g, 'fold', fold, function (this: Folder, job: Job) {
          if (job && !job.kit && !freed.has(job)) { freed.add(job); freeFingers(job.parts, mass.R.joints); }
          return fold.get().apply(this, arguments as unknown as [Job]);
        });
      };
      Object.defineProperty(this, 'folders', { configurable: true, enumerable: true, get: () => { own(f); return f; }, set: (g: Folder | null) => { f = g; own(g); } });
      own(f);
    }
    return add.apply(this, arguments as unknown as []);
  };
}
