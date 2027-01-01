
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

type N = any;
const { uniform, vec2, fract, screenCoordinate } = TSL as N;

export const DISSOLVE = 0.5;
const JUMP = 40;

const WHOLE = new THREE.Vector2(0, 1);

interface Dressed { dissolve?: THREE.Vector2 }
interface Slot { readonly mesh: object; count: number; data: Float32Array; readonly stride: number; commit(): void; load(src: Float32Array, n: number): void }
interface Level<B> { readonly lods: readonly (readonly B[])[]; readonly step: readonly B[] }
interface Eye { x: number; y: number; z: number }
interface Open<B> { old: readonly B[]; fresh: Set<B>; into: THREE.Vector2; out: THREE.Vector2; t: number; done: (() => void) | null }

const dressOf = (o: object): Dressed | undefined => (o as { userData?: { dress?: Dressed } }).userData?.dress;

export const keptBy = (o: object): THREE.Vector2 => dressOf(o)?.dissolve ?? WHOLE;

export function dissolveKeeps(): N {
  const keep: N = uniform(new THREE.Vector2(0, 1)).onObjectUpdate((f: N) => keptBy(f.object));
  const n: N = fract(screenCoordinate.xy.dot(vec2(0.7548776662, 0.569840291)));
  return n.greaterThanEqual(keep.x).and(n.lessThan(keep.y));
}

export class Dissolve<B extends Slot, M extends Level<B>> {
  private open = new Map<M, Open<B>>();
  private at = [NaN, 0, 0];
  private pack = new Float32Array(0);

  hold(m: M, old: readonly B[]) {
    this.drop(m);
    if (!this.shows(m) || ![...old, ...m.lods[0], ...m.step].every((b) => dressOf(b.mesh))) return;
    const h: Open<B> = { old, fresh: new Set(), into: new THREE.Vector2(0, 0), out: new THREE.Vector2(0, 1), t: 0, done: null };
    for (const b of old) dressOf(b.mesh)!.dissolve = h.out;
    this.open.set(m, h);
    this.join(m, m.lods[0]); this.join(m, m.step);
    this.cover(m, h);
  }

  join<L extends readonly B[]>(m: M, batches: L): L {
    const h = this.open.size ? this.open.get(m) : undefined;
    if (h) for (const b of batches) {
      const d = dressOf(b.mesh);
      if (d && !h.fresh.has(b)) { d.dissolve = h.into; h.fresh.add(b); }
    }
    return batches;
  }

  filled() {
    if (this.open.size) for (const [m, h] of this.open) { this.join(m, m.lods[0]); this.cover(m, h); }
  }

  begin(m: M, done: () => void) {
    const h = this.open.get(m);
    if (!h) return false;
    if (!this.shows(m)) { this.drop(m); return false; }
    h.done = done;
    return true;
  }

  drop(m: M) {
    const h = this.open.get(m);
    if (!h) return;
    this.open.delete(m);
    for (const b of [...h.old, ...h.fresh]) delete dressOf(b.mesh)!.dissolve;
  }

  step(dt: number, eye: Eye) {
    const a = this.at, jumped = Math.hypot(eye.x - a[0], eye.y - a[1], eye.z - a[2]) > JUMP;
    a[0] = eye.x; a[1] = eye.y; a[2] = eye.z;
    if (!this.open.size) return;
    for (const [m, h] of this.open) {
      if (!h.done) continue;
      h.t += dt;
      if (jumped || h.t >= DISSOLVE) { this.drop(m); h.done(); continue; }
      this.join(m, m.lods[0]);
      const p = h.t / DISSOLVE;
      h.into.y = h.out.x = p;
    }
  }

  private shows(m: M) { return m.lods[0].some((b) => b.count > 0) || m.step.some((b) => b.count > 0); }

  private cover(m: M, h: Open<B>) {
    const A = m.lods[0][0], B = m.step[0], S = h.old[0].stride;
    const na = A?.stride === S ? A.count : 0, nb = B?.stride === S ? B.count : 0;
    if (this.pack.length < (na + nb) * S) this.pack = new Float32Array((na + nb) * S * 2);
    const P = this.pack;
    let n = na;
    if (na) P.set(A.data.subarray(0, na * S));
    for (let i = 0; i < nb * S; i += S) {
      let twice = false;
      for (let j = 0; j < na * S && !twice; j += S) twice = P[j] === B.data[i] && P[j + 2] === B.data[i + 2];
      if (!twice) P.set(B.data.subarray(i, i + S), n++ * S);
    }
    for (const b of h.old) if (n) b.load(P, n); else { b.count = 0; b.commit(); }
  }
}
