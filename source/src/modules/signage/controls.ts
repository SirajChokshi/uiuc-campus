import type { Business, XZ } from '../../core/data.ts';
import { gardenOf, type Garden } from './garden-site.ts';
import { overridden, type Detail } from './style.ts';
import { clamp } from './util.ts';

export type Form = 'shop' | 'wall' | 'directory' | 'none';
export type Mount = 'wall' | 'canopy' | 'awning' | 'window' | 'door' | 'blade' | 'monument' | 'pylon' | 'top' | 'hidden';

export interface Wrap {
  whole: number; head: number; clear: number; depth?: number;
  lip: number; drop: number; val: number;
  l?: number; r?: number;
  runL?: boolean; runR?: boolean;
}

export interface Controls {
  form?: Form; mount?: Mount;
  w?: number; h?: number; y?: number;
  at?: XZ; edge?: number[]; canopy?: string;
  postAt?: XZ; postYaw?: number;
  entryW?: number; laid?: boolean; own?: boolean;
  span?: 'full' | 'door' | 'bays';
  bandless?: boolean;
  onBand?: boolean;
  exact?: boolean;
  sized?: boolean;
  entrance?: boolean;
  awningD?: number;
  awningEnd?: number;
  mounted?: boolean;
  deferred?: boolean;
  top?: boolean;
  slope?: boolean; ink?: boolean;
  squat?: boolean;
  wrap?: Wrap;
  bladeAt?: 'left' | 'right' | number;
  patio?: { at: XZ; yaw?: number; w: number; d: number; lift: number };
  garden?: Garden;
}

const FORMS: Form[] = ['shop', 'wall', 'directory', 'none'], MOUNTS: Mount[] = ['wall', 'canopy', 'awning', 'window', 'door', 'blade', 'monument', 'pylon', 'top', 'hidden'];
const one = <T extends string>(v: unknown, l: readonly T[]) => l.find((k) => k === v);
const size = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && v > 0 ? clamp(v, lo, hi) : undefined);
const xz = (v: unknown): XZ | undefined => (Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1]) ? [v[0], v[1]] : undefined);

export function bays(openings: unknown): { k: string; w: number }[] {
  if (typeof openings !== 'string') return [];
  return openings.trim().split(/\s+/).flatMap((tok) => {
    const m = /^([a-zA-Z])(\d*\.?\d*)$/.exec(tok);
    return m ? [{ k: m[1], w: (m[1] === 'D' ? 1.5 : 1) * (Number(m[2]) || 1) }] : [];
  });
}

export function controlsOf(b: Business, d: Detail, sideOverride?: Detail | null): Controls {
  const c: Controls = {};
  const edge = Array.isArray(d.signEdge) && d.signEdge.length === 4 && d.signEdge.every(Number.isFinite) && Math.hypot(d.signEdge[2] - d.signEdge[0], d.signEdge[3] - d.signEdge[1]) > 0.3 ? d.signEdge : undefined;
  c.canopy = typeof d.canopy === 'string' && d.canopy ? d.canopy : undefined;
  c.edge = edge;
  c.w = size(d.signW, 0.3, 40); c.h = size(d.signH, 0.2, 30);
  c.y = typeof d.signY === 'number' && d.signY >= 0 ? Math.min(d.signY, 200) : undefined;
  c.at = xz(d.signAt);
  c.postAt = xz(d.postAt); c.postYaw = Number.isFinite(d.postYaw) ? d.postYaw : undefined;
  c.top = d.mount === 'top' || undefined;
  c.mount = c.top ? 'canopy' : one(d.mount, MOUNTS) ?? (c.canopy ? 'canopy' : edge || c.at || d.vertical ? 'wall' : c.postAt ? (/pylon/.test(String(d.type)) || d.feats?.includes?.('pylon') ? 'pylon' : 'monument') : undefined);
  if (d.mount === 'fixture') c.deferred = true;
  if (d.fascia === false && !c.mount && c.y === undefined) c.mount = 'window';
  const lowMount = !!c.top || c.mount === 'door' || c.mount === 'window' || c.mount === 'awning' || c.mount === 'blade';
  if (c.mount && c.mount !== 'wall' && (c.mount !== 'canopy' || c.top) && (d.fascia === false || (lowMount && d.fascia !== true && !overridden(b, 'detail.band')))) c.bandless = true;
  c.bladeAt = one(d.bladeAt, ['left', 'right'] as const) ?? (Number.isFinite(d.bladeAt) ? clamp(d.bladeAt as number, -60, 120) : undefined);
  if ((sideOverride?.h !== undefined || overridden(b, 'detail.h')) && Number(d.h) > 2.8) c.sized = true;
  c.exact = d.exact === true || undefined;
  c.awningD = size(d.awningDepth, 0.4, 6);
  c.awningEnd = size(d.awningEnd, 0.5, 60);
  const terrace = xz(d.patioAt);
  if (terrace) c.patio = { at: terrace, yaw: Number.isFinite(d.patioYaw) ? d.patioYaw : undefined, w: size(d.patioW, 2, 40) ?? 6, d: size(d.patioD, 2, 30) ?? 3.5, lift: size(d.patioLift, 0.05, 2) ?? 0 };
  if (d.patioGarden) c.garden = gardenOf(d.patioGarden);
  c.form = one(d.form, FORMS);
  c.entryW = typeof d.entryW === 'number' && d.entryW >= 0 ? Math.min(d.entryW, 60) : undefined;
  c.span = one(d.awningSpan, ['full', 'door', 'bays'] as const);
  if (sideOverride?.openings !== undefined) c.own = true;
  if (sideOverride && one(sideOverride.mount, MOUNTS) && c.mount !== 'hidden') c.mounted = true;
  if ((sideOverride !== undefined ? sideOverride?.openings !== undefined : overridden(b, 'detail.openings')) && bays(d.openings).some((q) => q.k === 's')) c.laid = true;
  return c;
}

export const SUPPRESSED: Controls = { form: 'wall', mount: 'hidden' };

export function extraControls(b: Business, d: Detail & { standIn?: boolean }): Controls {
  const c = controlsOf(b, d, null), m = c.mount;
  c.mount = m === 'canopy' || m === 'window' || m === 'blade' || m === 'awning' ? m : 'wall';
  c.slope = d.awningTextOn === 'slope' || undefined; c.ink = (c.mount === 'awning' && !!d.fg) || undefined;
  c.form = 'wall'; c.bandless = false; c.deferred = d.standIn === true || undefined;
  return c;
}

export const bladeU = (at: NonNullable<Controls['bladeAt']>, width: number, inset: number) => (at === 'left' ? inset : at === 'right' ? width - inset : at);

export const PLACED: (keyof Detail)[] = ['signAt', 'signY', 'signW', 'signH', 'signEdge', 'canopy', 'postAt', 'postYaw', 'entryW', 'mount', 'vertical', 'sideDetail', 'patioAt', 'patioYaw', 'patioW', 'patioD', 'patioLift', 'patioGarden', 'fascia', 'awningEnd', 'bladeAt', 'extraSigns', 'wrap'];
