
import * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../../core/assets.ts';
import { bounded, type Preload } from '../../../core/preload-pace.ts';
import { canUpload, texturesUnder, uploadAhead, uploadOne } from '../../../core/preload-upload.ts';
import { hidden } from '../../../core/seamless/burst-pace.ts';
import { nextTask } from '../../../core/seamless/homedoor-settle.ts';
import { allAhead, askTrip, bytesAhead, dropAhead, keepDescriptions, readAhead } from '../../../core/seamless/tripload.ts';
import { offerKnown } from '../../../core/seamless/tripload-caps.ts';
import { openSlim } from '../../../core/seamless/tripslim.ts';
import type { Ctx } from '../../../core/types.ts';
import type { HifiSpec } from '../hifi-spec.ts';
import { streetReady } from '../hifi-street.ts';
import { companionsInOrder, type OrderedHome } from '../homes-entry/home-order.ts';
import { companions } from '../preload.ts';
import { coolLight, warmLight } from '../preload-dress.ts';

export interface TripHome {
  readonly entry: AssetEntry;
  readonly model: unknown;
  readonly loading: boolean;
  readonly dressing: TripDressing | null;
}
interface Pace { readonly on: boolean; readonly pace: Preload }
const paces = new WeakMap<object, Pace>();
export const noteTripHome = (h: TripHome, ahead: Pace) => { paces.set(h, ahead); };
export interface TripDressing {
  mapsAhead(ahead: [string, Promise<ArrayBuffer>][], up: (t: THREE.Texture) => void): void;
  lightAhead(shape: THREE.Object3D): Promise<void>;
  dropAhead(): void;
  readonly spec: HifiSpec;
  readonly lit: boolean;
}

const KEEP_AFTER = 3000;
export const LEAD_MS = 150;
const TURN_MS = 12;

export const tripHomeStats = { trips: 0, shapes: 0, textures: 0, geometries: 0 };

const pathOf = (e: AssetEntry) => { const l = e.lods?.find((q) => q.path); return l?.path ?? e.path; };
const able = (ctx: Ctx, h: object) => !!paces.get(h)?.on && !ctx.config?.capture && !ctx.chunks?.opening && !!ctx.assets?.packed;
const fresh = (h: TripHome) => !h.model && !h.loading;

export function chooseTrip(ctx: Ctx, h: TripHome | null | undefined): () => void {
  if (!h || !able(ctx, h) || !fresh(h)) return () => {};
  const lib = ctx.assets.packed, path = pathOf(h.entry);
  if (!readAhead(lib, path, companionsInOrder(h as unknown as OrderedHome, companions(h.dressing?.spec), ctx.services?.player?.position))) return () => {};
  if (h.dressing) { if (!h.dressing.lit) warmLight(); if (ctx.services?.env?.uniforms) void streetReady(); }
  return () => { dropAhead(lib, path); coolLight(); };
}

export function headStart(h: object): Promise<unknown> | null {
  const r = running.get(h);
  return r?.lead ? bounded(r.lead, LEAD_MS) : null;
}

export function keepHomes(ctx: Ctx, homes: TripHome[]) {
  if (homes.length) void openSlim(ctx.assets?.packed, offerKnown);
  const paths = homes.filter((h) => paces.get(h)?.on).map((h) => pathOf(h.entry));
  if (!paths.length || ctx.config?.capture || !ctx.assets?.packed) return;
  const t = setTimeout(() => void keepDescriptions(ctx.assets.packed, paths), KEEP_AFTER);
  (t as { unref?: () => void }).unref?.();
}

class Uploads {
  private r: unknown;
  pace: Preload;
  private first: (() => unknown)[] = [];
  private then: (() => unknown)[] = [];
  private busy = false;
  private sources = new Set<object>();
  private geos = new Set<THREE.BufferGeometry>();
  private stopped = false;
  private boot: () => boolean;
  constructor(r: unknown, pace: Preload, boot: () => boolean) { this.r = r; this.pace = pace; this.boot = boot; }

  texture(t: THREE.Texture) {
    if (this.sources.has(t.source)) return;
    this.sources.add(t.source);
    this.add(this.first, () => { tripHomeStats.textures++; return uploadOne(this.r, t, this.pace); });
  }
  material(m: THREE.Material) {
    for (const t of texturesUnder(new THREE.Mesh(NONE, m))) if (t.channel === 0) this.texture(t);
  }
  geometry(list: THREE.BufferGeometry[]) {
    for (const g of list) {
      if (this.geos.has(g)) continue;
      this.geos.add(g);
      this.add(this.then, () => { tripHomeStats.geometries++; return uploadAhead(this.r, new THREE.Mesh(g, PLAIN), this.pace); });
    }
  }
  private add(line: (() => unknown)[], f: () => unknown) {
    if (this.stopped) return;
    line.push(f);
    if (!this.busy) { this.busy = true; queueMicrotask(() => void this.run()); }
  }
  private async run() {
    let since = performance.now();
    while (!this.stopped && (hidden() || this.boot())) {
      if (performance.now() - since > TURN_MS) { await nextTask(); since = performance.now(); continue; }
      const t = this.first.shift();
      if (t) { void t(); continue; }
      const g = this.then.shift();
      if (!g) break;
      await g();
    }
    this.first = []; this.then = []; this.busy = false;
  }
  stop(model?: THREE.Object3D | null) {
    this.stopped = true; this.first = []; this.then = [];
    if (model) {
      const drawn = new Set<THREE.BufferGeometry>();
      model.traverse((o) => { const g = (o as THREE.Mesh).geometry; if (g) drawn.add(g); });
      for (const g of this.geos) if (!drawn.has(g)) g.dispose();
    }
    this.sources.clear(); this.geos.clear();
  }
}
const NONE = new THREE.BufferGeometry(), PLAIN = new THREE.MeshBasicMaterial();

const running = new WeakMap<object, { end(model?: THREE.Object3D | null): void; lead: Promise<void> | null }>();

export function tripLoad<T>(ctx: Ctx, h: TripHome, start: () => T, boot: () => boolean = () => false): T {
  if (!(hidden() || boot()) || !able(ctx, h) || !fresh(h)) return start();
  tripLoaded(h);
  const d = h.dressing, up = canUpload(ctx.renderer) ? new Uploads(ctx.renderer, paces.get(h)!.pace, boot) : null;
  tripHomeStats.trips++;
  const path = pathOf(h.entry), lib = ctx.assets.packed, extra = companionsInOrder(h as unknown as OrderedHome, companions(d?.spec), ctx.services?.player?.position);
  if (d && readAhead(lib, path, extra)) {
    const maps = extra.flatMap((p): [string, Promise<ArrayBuffer>][] => { const b = p !== d.spec.collider ? bytesAhead(lib, path, p) : undefined; return b ? [[p, b]] : []; });
    d.mapsAhead(maps, (t) => up?.texture(t));
  }
  let go = () => {};
  const lights = !!d && !d.lit, lead = allAhead(lib, path) ? new Promise<void>((r) => (go = r)) : null;
  const handed = () => { if (lead) setTimeout(go, 0); };
  const off = askTrip(path, {
    extra,
    begun: lights ? undefined : handed,
    shape: lights ? (s) => { tripHomeStats.shapes++; d!.lightAhead(s).catch((e) => console.warn('[homes]', e)); handed(); } : undefined,
    material: up ? (m) => up.material(m) : undefined,
    geometry: up ? (g) => up.geometry(g) : undefined,
  });
  running.set(h, { lead, end: (model) => { go(); up?.stop(model); d?.dropAhead(); dropAhead(lib, path); } });
  try { return start(); } finally { off(); if (up) up.pace = paces.get(h)!.pace; }
}

export function tripLoaded(h: object, model?: THREE.Object3D | null) { running.get(h)?.end(model); running.delete(h); }
