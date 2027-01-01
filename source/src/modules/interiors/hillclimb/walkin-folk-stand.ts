

interface V3 { x: number; y: number; z: number }
type Cast = (o: V3, d: V3, max: number, mask?: number) => unknown;

export function over<T extends object>(o: T, more: Record<string, unknown>): T {
  const s = Object.create(o) as Record<string, unknown>;
  for (const k in more) Object.defineProperty(s, k, { value: more[k], configurable: true, writable: true, enumerable: true });
  return s as T;
}

export function standingAt<T>(holder: { ctx: object }, at: V3 | null, fn: () => T, cast?: Cast): T {
  const real = holder.ctx as { services: { player: object }; physics?: object };
  const more: Record<string, unknown> = {};
  if (at) more.services = over(real.services, { player: over(real.services.player, { position: at }) });
  if (cast && real.physics) more.physics = over(real.physics, { raycast: cast });
  holder.ctx = over(real, more);
  try { return fn(); } finally { holder.ctx = real; }
}

export function swap<T extends object, K extends keyof T>(o: T, k: K, f: T[K]) {
  const own = Object.prototype.hasOwnProperty.call(o, k), was = o[k];
  o[k] = f;
  return () => { if (own) o[k] = was; else delete o[k]; };
}
