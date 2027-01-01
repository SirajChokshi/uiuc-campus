

export const street = {
  kept: false,
  full: false,
  lawn: false,
  props: false,
  trees: 0,
  glide: false,
  far: 0,
  stroll: 0,
  hero: null as ((h: { x: number; z: number; radius: number; d: number }) => boolean) | null,
};

let gate: ((on: boolean, parked: boolean, own: boolean) => boolean) | null = null;
let own = false;

export const gateThinning = (g: typeof gate) => { gate = g; };
export const asking = () => { own = true; };
export function thinningHeld(on: boolean, parked: boolean) {
  const o = own; own = false;
  return gate !== null && gate(on, parked, o);
}

export const treeShare = (thin: number, whole: number) => (street.trees > 0 ? thin + (whole - thin) * street.trees : thin);

export type LawnMask = (x: number, z: number, n: number, cell: number, out: Uint8Array) => void;
const lawns = new WeakMap<object, LawnMask>();
export const offerLawn = (ctx: object, f: LawnMask) => void lawns.set(ctx, f);
export const lawnOf = (ctx: object) => lawns.get(ctx);

export type Scenery = 'trees' | 'heroes' | 'props';
const followers = new Map<Scenery, () => void>();
export function scenery<F extends () => void>(kind: Scenery, f: F): F { followers.set(kind, f); return f; }
export const tell = (kind: Scenery) => followers.get(kind)?.();

const lent = new WeakMap<object, Map<string, unknown>>();
export function lend(ctx: object, what: string, v: unknown) {
  let m = lent.get(ctx);
  if (!m) lent.set(ctx, (m = new Map()));
  m.set(what, v);
}
export const lentBy = <T>(ctx: object, what: string) => lent.get(ctx)?.get(what) as T | undefined;

export function clearStreet() {
  street.kept = street.full = street.lawn = street.props = false;
  street.trees = 0; street.glide = false; street.far = 0; street.stroll = 0; street.hero = null;
}

export const outside: { at: { x: number; y: number; z: number } | null } = { at: null };
export function outsideEye<T extends { x: number; y: number; z: number; set(x: number, y: number, z: number): T }>(eye: T): T {
  const a = outside.at;
  return a ? eye.set(a.x, a.y, a.z) : eye;
}
