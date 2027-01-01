

export const FADE = 0.5;
export const AT = 3;
const SOLID = 5;

export interface Span {
  k: number;
  late: number;
}

const ease = (k: number) => k * k * (3 - 2 * k);

export class MarkFade implements Span {
  k = 1;
  late = 1;
  private entered = false;
  private was = false;

  step(dt: number, inside: boolean, leaving: boolean, far: number, due: number) {
    if (inside && !this.was) this.entered = true;
    this.was = inside;
    if (!inside) {
      this.k = Math.min(1, this.k + dt / FADE);
      this.late = Math.min(1, this.late + dt / FADE);
      return;
    }
    if (this.entered && (Number.isFinite(due) || far > AT + 1)) this.entered = false;
    const want = !this.entered && (leaving || far < AT);
    const time = want ? Math.max(0.2, Math.min(FADE, due)) : FADE;
    this.k = Math.max(0, Math.min(1, this.k + (want ? dt : -dt) / time));
    this.late = Math.max(0, this.late - dt / FADE);
  }

  snap(inside: boolean) {
    this.was = inside; this.entered = false;
    this.k = this.late = inside ? 0 : 1;
  }

  get share() { return ease(this.k); }
  get later() { return ease(this.late); }
}

interface Batch { n: number; col: Float32Array; pos: Float32Array; uvs: Float32Array; ex: Float32Array }
export interface Layer { glow: Batch; solid: Batch; icons: Batch; gems?: { instanceMatrix: { array: ArrayLike<number> } }; gemCount?: number }
export interface Mark { glow: number; solid: number; icons: number; gems: number }

export const markOf = (L: Layer): Mark => ({ glow: L.glow.n, solid: L.solid.n, icons: L.icons.n, gems: L.gemCount ?? 0 });

export function dim(L: Layer, from: Mark, s: number) {
  if (s >= 1) return;
  const G = L.glow, S = L.solid, I = L.icons;
  const n = Math.max(0, Math.min(S.n - from.solid, G.ex.length / 4 - G.n)), o = G.n;
  if (n) {
    G.pos.set(S.pos.subarray(from.solid * 12, (from.solid + n) * 12), o * 12);
    G.uvs.set(S.uvs.subarray(from.solid * 8, (from.solid + n) * 8), o * 8);
    for (let c = 0; c < n * 16; c++) G.col[o * 16 + c] = (c & 3) === 3 ? S.col[from.solid * 16 + c] : S.col[from.solid * 16 + c] * 0.8;
    G.ex.fill(SOLID, o * 4, (o + n) * 4);
    G.n += n; S.n = from.solid;
  }
  for (let c = from.glow * 16 + 3, e = G.n * 16; c < e; c += 4) G.col[c] *= s;
  for (let c = from.icons * 16 + 3, e = I.n * 16; c < e; c += 4) I.col[c] *= s;
  const A = L.gems?.instanceMatrix.array as Float32Array | undefined, g = L.gemCount ?? 0;
  if (A) for (let i = from.gems; i < g; i++) for (let j = 0; j < 11; j++) if ((j & 3) !== 3) A[i * 16 + j] *= s;
}
