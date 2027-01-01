
import * as THREE from 'three/webgpu';

const LEAST = 20000 * 3;
const STRETCH = 256 * 3;
const WORTH = 0.2;
const SLACK = 0.5, SPARE = 0.15;
const PASSES = 4;

interface Cut { version: number; from: number; count: number; n: number; box: Float32Array; all: Float32Array }

interface Pick {
  cam: THREE.Camera;
  ax: Float64Array; lo: Float64Array; hi: Float64Array;
  cut: Cut | null;
  list: THREE.BufferAttribute | null;
  on: Uint8Array; was: Uint8Array;
  count: number; whole: boolean;
}

const grow = (b: Float32Array, o: number, x: number, y: number, z: number) => {
  if (x < b[o]) b[o] = x; if (y < b[o + 1]) b[o + 1] = y; if (z < b[o + 2]) b[o + 2] = z;
  if (x > b[o + 3]) b[o + 3] = x; if (y > b[o + 4]) b[o + 4] = y; if (z > b[o + 5]) b[o + 5] = z;
};
const empty = (n: number) => { const b = new Float32Array(n * 6); for (let o = 0; o < b.length; o += 6) { b[o] = b[o + 1] = b[o + 2] = Infinity; b[o + 3] = b[o + 4] = b[o + 5] = -Infinity; } return b; };

function cut(P: Float32Array, I: Uint32Array, version: number, from: number, count: number): Cut {
  const n = Math.ceil(count / STRETCH), box = empty(n), all = empty(1);
  for (let k = 0; k < n; k++) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = from + k * STRETCH, e = Math.min(from + count, i + STRETCH); i < e; i++) {
      const p = I[i] * 3, x = P[p], y = P[p + 1], z = P[p + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    grow(box, k * 6, x0, y0, z0); grow(box, k * 6, x1, y1, z1);
    grow(all, 0, x0, y0, z0); grow(all, 0, x1, y1, z1);
  }
  return { version, from, count, n, box, all };
}

function touches(S: Pick, b: Float32Array, o: number) {
  const cx = (b[o] + b[o + 3]) / 2, cy = (b[o + 1] + b[o + 4]) / 2, cz = (b[o + 2] + b[o + 5]) / 2;
  const hx = (b[o + 3] - b[o]) / 2, hy = (b[o + 4] - b[o + 1]) / 2, hz = (b[o + 5] - b[o + 2]) / 2, A = S.ax;
  for (let k = 0; k < 2; k++) {
    const x = A[k * 3], y = A[k * 3 + 1], z = A[k * 3 + 2], c = x * cx + y * cy + z * cz, r = Math.abs(x) * hx + Math.abs(y) * hy + Math.abs(z) * hz;
    if (c + r < S.lo[k] || c - r > S.hi[k]) return false;
  }
  return true;
}

function inside(A: Float64Array, lo: Float64Array, hi: Float64Array, b: Float32Array) {
  for (let k = 0; k < 2; k++) {
    const x = A[k * 3], y = A[k * 3 + 1], z = A[k * 3 + 2];
    const c = (x * (b[0] + b[3]) + y * (b[1] + b[4]) + z * (b[2] + b[5])) / 2, r = (Math.abs(x) * (b[3] - b[0]) + Math.abs(y) * (b[4] - b[1]) + Math.abs(z) * (b[5] - b[2])) / 2;
    if (c - r < lo[k] || c + r > hi[k]) return false;
  }
  return true;
}

const axes = new Float64Array(6), lo = new Float64Array(2), hi = new Float64Array(2);

class Caster {
  private g: THREE.BufferGeometry;
  private src: THREE.BufferAttribute;
  private cut: Cut | null = null;
  private picks: Pick[] = [];
  private from = 0; private count = 0;

  constructor(g: THREE.BufferGeometry) {
    this.g = g; this.src = g.index!;
    g.addEventListener('dispose', () => { for (const S of this.picks) S.list?.dispose(); this.picks = []; this.cut = null; });
  }

  begin(o: THREE.Object3D, cam: THREE.OrthographicCamera) {
    const g = this.g, R = g.drawRange, src = this.src, e = o.matrixWorld.elements;
    if (g.index !== src) return true;
    const count = Math.min(R.count, src.count - R.start);
    if (count < LEAST || !cam.isOrthographicCamera || cam.view?.enabled || cam.zoom !== 1) return true;
    if (e[0] !== 1 || e[5] !== 1 || e[10] !== 1 || e[1] || e[2] || e[4] || e[6] || e[8] || e[9]) return true;
    let C = this.cut;
    if (!C || C.version !== src.version || C.from !== R.start || C.count !== count) C = this.cut = cut(g.attributes.position.array as Float32Array, src.array as Uint32Array, src.version, R.start, count);
    const m = cam.matrixWorld.elements, px = m[12] - e[12], py = m[13] - e[13], pz = m[14] - e[14];
    for (let k = 0; k < 2; k++) {
      const x = (axes[k * 3] = m[k * 4]), y = (axes[k * 3 + 1] = m[k * 4 + 1]), z = (axes[k * 3 + 2] = m[k * 4 + 2]), c = x * px + y * py + z * pz;
      lo[k] = c + (k ? cam.bottom : cam.left) - SLACK; hi[k] = c + (k ? cam.top : cam.right) + SLACK;
    }
    if (inside(axes, lo, hi, C.all)) return true;
    let S = this.picks.find((q) => q.cam === cam);
    if (!S) {
      if (this.picks.length >= PASSES) this.picks.shift()!.list?.dispose();
      this.picks.push((S = { cam, ax: new Float64Array(6), lo: new Float64Array(2), hi: new Float64Array(2), cut: null, list: null, on: new Uint8Array(0), was: new Uint8Array(0), count: 0, whole: true }));
    }
    if (!this.holds(S, C)) this.choose(S, C);
    if (S.whole) return true;
    if (!S.count) return false;
    this.from = R.start; this.count = R.count;
    g.index = S.list; R.start = 0; R.count = S.count;
    return true;
  }

  end() {
    const g = this.g;
    if (g.index === this.src) return;
    g.index = this.src; g.drawRange.start = this.from; g.drawRange.count = this.count;
  }

  private holds(S: Pick, C: Cut) {
    if (S.cut !== C) return false;
    for (let i = 0; i < 6; i++) if (S.ax[i] !== axes[i]) return false;
    return lo[0] >= S.lo[0] && hi[0] <= S.hi[0] && lo[1] >= S.lo[1] && hi[1] <= S.hi[1];
  }

  private choose(S: Pick, C: Cut) {
    let same = S.cut === C && !S.whole;
    S.cut = C; S.ax.set(axes);
    for (let k = 0; k < 2; k++) { const more = ((hi[k] - lo[k]) / 2) * SPARE; S.lo[k] = lo[k] - more; S.hi[k] = hi[k] + more; }
    if (S.on.length < C.n) { S.on = new Uint8Array(C.n); S.was = new Uint8Array(C.n); same = false; }
    let n = 0;
    for (let k = 0; k < C.n; k++) {
      const v = touches(S, C.box, k * 6) ? 1 : 0;
      S.on[k] = v;
      if (v) n += Math.min(STRETCH, C.count - k * STRETCH);
      if (v !== S.was[k]) same = false;
    }
    if (same) return;
    S.whole = n > C.count * (1 - WORTH); S.count = n;
    if (S.whole || !n) { S.was.fill(0); return; }
    [S.on, S.was] = [S.was, S.on];
    if (!S.list || S.list.count < n) {
      S.list?.dispose();
      S.list = new THREE.BufferAttribute(new Uint32Array(Math.min(this.src.count, Math.ceil((n * 1.5) / 3) * 3)), 1);
    }
    const I = this.src.array as Uint32Array, out = S.list.array as Uint32Array;
    let at = 0;
    for (let k = 0; k < C.n; k++) {
      if (!S.was[k]) continue;
      let j = k;
      while (j + 1 < C.n && S.was[j + 1]) j++;
      const a = C.from + k * STRETCH, b = C.from + Math.min(C.count, (j + 1) * STRETCH);
      out.set(I.subarray(a, b), at); at += b - a; k = j;
    }
    S.list.clearUpdateRanges(); S.list.addUpdateRange(0, n); S.list.needsUpdate = true;
  }
}

const casters = new WeakMap<THREE.BufferGeometry, Caster | null>();

export function beginShade(g: THREE.BufferGeometry, renderer: unknown, o: THREE.Object3D, cam: THREE.Camera) {
  if (!renderer || !o) return true;
  const r = renderer as { _precompilationState?: unknown; _currentRenderContext?: { camera?: THREE.Camera } | null };
  if (r._precompilationState || (r._currentRenderContext?.camera ?? cam) !== cam) return true;
  let c = casters.get(g);
  if (c === undefined) {
    const ok = g.index && g.index.array instanceof Uint32Array && g.index.count >= LEAST && g.attributes.position?.array instanceof Float32Array;
    casters.set(g, (c = ok ? new Caster(g) : null));
  }
  return !c || c.begin(o, cam as THREE.OrthographicCamera);
}

export function endShade(g: THREE.BufferGeometry) { casters.get(g)?.end(); }
