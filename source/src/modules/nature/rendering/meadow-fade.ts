import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

type N = any;
const { uniform, varying, vec3, max, min, clamp, mix, step, screenCoordinate, interleavedGradientNoise } = TSL as N;

const REACH: Record<string, number> = { prairie: 0.2, tuft: 0.12 };
const BAND = 0.25, LEAST = 8;
const SPREAD = 0.12;
const SLACK = 8;
const FLOOR = 8;

const marked = new WeakSet<THREE.Vector4>();

interface Hand { reach: number; from: number; end: number; outer: THREE.Vector4; ranges: N[] }

export class MeadowFade {
  private hands = new Map<string, Hand>();
  private range: number;
  private most = 0;

  constructor(range: number) { this.range = range; }

  ranges(kind: string, outer: N): N[] {
    const share = REACH[kind];
    if (!share) return [outer, outer];
    const o = outer.value as THREE.Vector4, ranges = [0, 1].map(() => { const v = o.clone(); marked.add(v); return uniform(v) as N; });
    const h: Hand = { reach: this.range * share, from: 0, end: 0, outer: o, ranges };
    this.hands.set(kind, h);
    this.most = Math.max(this.most, h.reach);
    this.set(h, h.reach);
    return ranges;
  }

  private set(h: Hand, end: number) {
    h.end = end; h.from = end - Math.min(end / 2, Math.max(end * BAND, LEAST));
    h.ranges[0].value.x = h.from; h.ranges[0].value.y = end;
    h.ranges[1].value.x = end; h.ranges[1].value.y = h.from;
  }

  plan<P extends { kind: string }>(near: [number, P][], tris: (p: P) => number, budget: number) {
    if (!this.hands.size) return;
    let spent = 0, limit = Infinity;
    for (const [d, p] of near) {
      if (d >= this.most) break;
      const h = this.hands.get(p.kind);
      if (!h || d >= h.reach) continue;
      if (spent >= budget && d >= FLOOR) { limit = d; break; }
      spent += tris(p);
    }
    for (const h of this.hands.values()) this.set(h, Math.min(h.reach, limit));
  }

  level(kind: string, d: number) {
    const h = this.hands.get(kind);
    return h ? (d < h.end ? 0 : 1) : -1;
  }

  beside(kind: string, d: number, level: number) {
    const h = this.hands.get(kind);
    if (!h) return -1;
    return (level === 0 ? d > h.from / (1 + SPREAD) - SLACK : d < h.end + SLACK) ? 1 - level : -1;
  }

  follow() {
    for (const h of this.hands.values()) for (const r of h.ranges) { r.value.z = h.outer.z; r.value.w = h.outer.w; }
  }
}

export const handsOver = (range: THREE.Vector4) => marked.has(range);

function along(dist: N, range: N, seed: N) {
  const a = min(range.x, range.y), b = max(range.x, range.y), d = dist.mul(seed.mul(SPREAD).add(1));
  return { t: clamp(d.sub(a).div(max(b.sub(a), 1e-3)), 0, 1), coarse: step(range.y, range.x) };
}

export function handoverMask(dist: N, range: N, seed: N): N {
  const { t, coarse } = along(dist, range, seed), k: N = varying(t), noise = interleavedGradientNoise(screenCoordinate.xy);
  return noise.lessThan(k).equal(coarse.greaterThan(0.5));
}

export function handoverPlace(offset: N, at: N, dist: N, range: N, seed: N): N {
  const { t, coarse } = along(dist, range, seed);
  return at.add(mix(t.oneMinus(), t, coarse).lessThanEqual(0).select(vec3(0), offset));
}
