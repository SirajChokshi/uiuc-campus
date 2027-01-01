
type Quad = { quad(a: number[], b: number[], c: number[], d: number[]): void };
export interface DeckQuads { ground: Float64Array; walls: Float64Array }
export interface Alone<D> { solid: D[]; fine: D | null }

const decks = new WeakMap<object, Map<object, Map<number, DeckQuads | null>>>();
export const isKept = (M: object) => decks.has(M);
export const keepDecks = (M: object, d: Map<object, Map<number, DeckQuads | null>>) => { decks.set(M, d); };

const emit = (to: Quad, q: Float64Array) => {
  const P = (i: number) => [q[i], q[i + 1], q[i + 2]];
  for (let i = 0; i < q.length; i += 12) to.quad(P(i), P(i + 3), P(i + 6), P(i + 9));
};
export function bakedDeck(M: object, st: object, s0: number, ground: Quad, walls: Quad): boolean | undefined {
  const d = decks.get(M);
  if (!d) return undefined;
  const q = d.get(st)?.get(s0);
  if (!q) return false;
  emit(ground, q.ground); emit(walls, q.walls);
  return true;
}

const alone = new WeakMap<object, [Alone<unknown>, Alone<unknown>]>();
export const keepAlone = <D>(piece: object, a: [Alone<D>, Alone<D>]) => { alone.set(piece, a); };
export const bakedAlone = <D>(piece: object, lod: number) => alone.get(piece)?.[lod ? 1 : 0] as Alone<D> | undefined;
