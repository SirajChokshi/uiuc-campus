const FIELDS = [
  'x', 'y', 'z', 'vx', 'vy', 'vz', 'ox', 'oz', 'age', 'life', 's0', 's1', 'size', 'rise', 'drag', 'rot', 'spin', 'tile',
  'r', 'g', 'b', 'a', 'steam', 'soot', 'glow', 'sun', 'sky', 'floor', 'ceiling', 'clear', 'flat', 'churn', 'fade',
  'fresh', 'calm', 'ahead', 'tall', 'nx', 'ny', 'nz', 'root', 'seed', 'alpha', 'erode', 'lean', 'leanz', 'y0', 'key', 'spread', 'dim', 'stretch', 'loose', 'taper', 'low', 'tear', 'show', 'kx', 'kz', 'slope', 'neck',
] as const;
type Field = (typeof FIELDS)[number];

export class PuffPool {
  readonly max: number;
  readonly f: Record<Field, Float32Array>;
  readonly src: Int16Array;
  readonly order: Int32Array;
  readonly alive: Uint8Array;
  count = 0;
  private free: Int32Array;
  private left: number;

  constructor(max: number) {
    this.max = max;
    this.f = {} as Record<Field, Float32Array>;
    for (const k of FIELDS) this.f[k] = new Float32Array(max);
    this.src = new Int16Array(max);
    this.order = new Int32Array(max);
    this.alive = new Uint8Array(max);
    this.free = new Int32Array(max);
    this.left = max;
    this.clear();
  }

  clear() {
    for (let i = 0; i < this.max; i++) this.free[i] = this.max - 1 - i;
    this.alive.fill(0); this.src.fill(-1);
    this.left = this.max; this.count = 0;
  }

  get load() { return this.count / this.max; }

  add() {
    if (this.left === 0) return -1;
    const i = this.free[--this.left], f = this.f;
    f.vx[i] = f.vy[i] = f.vz[i] = f.ox[i] = f.oz[i] = f.age[i] = 0;
    f.steam[i] = f.glow[i] = f.clear[i] = f.flat[i] = f.lean[i] = f.leanz[i] = f.spread[i] = 0;
    f.neck[i] = f.kx[i] = f.kz[i] = f.slope[i] = f.stretch[i] = f.loose[i] = f.taper[i] = f.tear[i] = f.alpha[i] = f.erode[i] = f.fresh[i] = f.tall[i] = f.nx[i] = f.ny[i] = f.nz[i] = 0; f.root[i] = f.low[i] = -1e5; f.ahead[i] = -1;
    f.show[i] = -1; f.sun[i] = f.sky[i] = f.dim[i] = f.calm[i] = 1;
    f.ceiling[i] = 1e5; f.key[i] = -1;
    this.alive[i] = 1; this.src[i] = -1;
    this.order[this.count++] = i;
    return i;
  }

  kill(i: number) { this.alive[i] = 0; }

  sweep() {
    let n = 0;
    for (let j = 0; j < this.count; j++) {
      const i = this.order[j];
      if (this.alive[i]) this.order[n++] = i;
      else this.free[this.left++] = i;
    }
    this.count = n;
  }

  sort() {
    const o = this.order, k = this.f.key;
    for (let j = 1; j < this.count; j++) {
      const i = o[j], v = k[i];
      let m = j - 1;
      while (m >= 0 && k[o[m]] < v) { o[m + 1] = o[m]; m--; }
      o[m + 1] = i;
    }
  }
}
