import * as THREE from 'three';
import type { AssetEntry } from '../../../core/assets.ts';
import type { VehicleKind } from '../api.ts';
import { looksOf } from '../cabby-fleet/retired.ts';
import { isOwnCar, isRare, seasonOf } from '../assets.ts';
import type { P3 } from '../mesh.ts';
import type { Model } from '../model.ts';
import type { CabinRoom } from './api.ts';
import { spotsOf } from './cabin.ts';
import { SPECS } from '../specs.ts';
import { assetLayout, builtInLayout, type Layout } from './layout.ts';
import type { SeatSpot } from './measure.ts';

const NOWHERE = new THREE.Group(), seen = new WeakMap<AssetEntry, Layout | null>();

function suits(seats: readonly SeatSpot[], r: CabinRoom) {
  const [d, ...rest] = seats;
  return rest.length >= (r.riders ?? 0) && (!r.rear || rest.some((s) => (s.row !== undefined ? s.row > 0 : s.at[2] - d.at[2] > 0.4)));
}

function promised(e: AssetEntry, kind: VehicleKind) {
  let l = seen.get(e);
  if (l === undefined) {
    const a = (e.extra?.anchors as Record<string, unknown> | undefined)?.anchor_seat_driver;
    const d = Array.isArray((a as { position?: unknown })?.position) ? (a as { position: unknown }).position : a;
    seen.set(e, (l = Array.isArray(d) && d.length === 3 && d.every(Number.isFinite) ? assetLayout(e, NOWHERE, kind, d as P3, true, 0, 1.3) : null));
  }
  return l;
}

interface Shelf { want(kind: VehicleKind, id: string): Model | true | null; readonly sets: ReadonlyMap<string, readonly Model[]>; retires?(id: string): boolean }

export const holds = (m: Model, r: CabinRoom) => suits(spotsOf(m), r);

export function roomy(g: Shelf, entries: Iterable<AssetEntry>, kind: VehicleKind, r: CabinRoom, usual: Model, pending: boolean, dice: number): string | undefined {
  if (kind === 'bus' || SPECS[kind]?.two) return undefined;
  for (const id of r.prefer ?? []) if (id !== kind && g.want(kind, id)) return id;
  if (pending || holds(usual, r)) return undefined;
  const near = (g.sets.get(looksOf(kind)) ?? []).filter((m) => !m.rare && holds(m, r));
  if (near.length) return near[Math.floor(dice * 7919) % near.length].key;
  const far = [...entries].filter((e) => { const l = e.category === 'vehicles' && !isRare(e) && !isOwnCar(e) && !seasonOf(e) ? promised(e, kind) : null; return !!l && suits(l.seats, r) && !g.retires?.(e.id); });
  const from = Math.floor(dice * 7919) % (far.length || 1);
  for (let i = 0; i < far.length; i++) { const id = far[(from + i) % far.length].id; if (g.want(kind, id)) return id; }
  return suits(builtInLayout(kind).seats, r) ? kind : undefined;
}
