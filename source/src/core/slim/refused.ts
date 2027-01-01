import type * as THREE from 'three/webgpu';

export interface Outline {
  json: any;
  key(i: number): string | undefined;
  shared(key: string): THREE.Texture | null | undefined;
}
export type Screen = (o: Outline) => Promise<void> | void;

const asked = new WeakMap<AbortSignal, Screen>();
interface Held { screen?: Screen; open?: () => void }
const held = new WeakMap<object, Held>();

export function screened<T>(signal: AbortSignal, screen: Screen, start: () => T): T {
  asked.set(signal, screen);
  try { return start(); } finally { asked.delete(signal); }
}

export const screenOf = (signal?: AbortSignal) => (signal ? asked.get(signal) : undefined);
export function holdBack(hold: object, screen: Screen | undefined) { if (screen) held.set(hold, { screen }); }

export function letThrough(hold: object) {
  const h = held.get(hold);
  if (h) { held.delete(hold); h.open?.(); }
}

export function pass(hold: object | null, json: unknown, key: Outline['key'], shared: (key: string) => { textures: THREE.Texture[] } | undefined): Promise<void> | undefined {
  const h = hold && held.get(hold);
  if (!h?.screen) return;
  let wait: Promise<void> | void;
  try { wait = h.screen({ json, key, shared: (k) => { const e = shared(k); return e && (e.textures[0] ?? null); } }); } catch { wait = undefined; }
  h.screen = undefined;
  if (!wait) { held.delete(hold!); return; }
  return new Promise<void>((ok) => { h.open = ok; wait.then(() => ok(), () => ok()); }).finally(() => { held.delete(hold!); });
}
