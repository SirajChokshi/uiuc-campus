
import type * as THREE from 'three/webgpu';

export type PreloadEvent =
  | 'coming' | 'gone'
  | 'loaded'
  | 'uploaded'
  | 'sharp'
  | 'freed';

export interface PreloadState {
  readonly id: string;
  readonly kind: string;
  readonly owner: object;
  coming: boolean;
  distance: number; eta: number;
  model: THREE.Object3D | null;
  uploaded: boolean;
  sharp: boolean;
}

type Listener = (s: PreloadState, e: PreloadEvent) => void;
type Gate = (s: PreloadState, urgent: boolean) => Promise<unknown> | void;

interface Hub { all: Map<string, PreloadState>; on: Set<Listener>; gates: Set<Gate> }
const hubs = new WeakMap<object, Hub>();
function hub(ctx: object) {
  let h = hubs.get(ctx);
  if (!h) hubs.set(ctx, (h = { all: new Map(), on: new Set(), gates: new Set() }));
  return h;
}

export const preloads = (ctx: object): PreloadState[] => [...hub(ctx).all.values()];
export const preloadOf = (ctx: object, id: string) => hub(ctx).all.get(id);

export function onPreload(ctx: object, f: Listener) {
  const h = hub(ctx); h.on.add(f);
  return () => { h.on.delete(f); };
}

export function gatePreload(ctx: object, f: Gate) {
  const h = hub(ctx); h.gates.add(f);
  return () => { h.gates.delete(f); };
}

export class PreloadSite {
  readonly state: PreloadState;
  private h: Hub;
  constructor(ctx: object, id: string, kind: string, owner: object) {
    this.h = hub(ctx);
    this.state = { id, kind, owner, coming: false, distance: Infinity, eta: Infinity, model: null, uploaded: false, sharp: false };
    this.h.all.set(id, this.state);
  }
  private tell(e: PreloadEvent) {
    for (const f of this.h.on) try { f(this.state, e); } catch (err) { console.warn('[preload]', err); }
  }
  near(coming: boolean, distance: number, eta: number) {
    const s = this.state; s.distance = distance; s.eta = eta;
    if (coming !== s.coming) { s.coming = coming; this.tell(coming ? 'coming' : 'gone'); }
  }
  loaded(model: THREE.Object3D) { Object.assign(this.state, { model, uploaded: false, sharp: false }); this.tell('loaded'); }
  uploaded() { if (this.state.model && !this.state.uploaded) { this.state.uploaded = true; this.tell('uploaded'); } }
  sharp(on: boolean) { const s = this.state; if (!s.model || s.sharp === on) return; s.sharp = on; if (on) this.tell('sharp'); }
  gate(urgent: boolean): Promise<unknown> | undefined {
    const all: Promise<unknown>[] = [];
    for (const g of this.h.gates) try { const p = g(this.state, urgent); if (p) all.push(Promise.resolve(p).catch((err) => console.warn('[preload]', err))); } catch (err) { console.warn('[preload]', err); }
    return all.length ? Promise.all(all) : undefined;
  }
  freed() {
    if (!this.state.model) return;
    this.tell('freed');
    Object.assign(this.state, { model: null, uploaded: false, sharp: false });
  }
}
