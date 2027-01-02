import type { AssetEntry } from './assets.ts';
import type { Building, Business, Entrance, XZ } from './data.ts';
import { yawForward, yawFromDir } from './geo.ts';
import { surveyed } from './portal-survey.ts';
import type { BuildingPortalSpec, DoorFinish, DoorKind, PortalDoor, PortalSpec } from './portals.ts';

const KINDS: readonly DoorKind[] = ['swing', 'double', 'glass', 'sliding', 'open'];
const FINISHES: readonly DoorFinish[] = ['wood', 'glazed_wood', 'metal', 'glass'];
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);
export const hexOf = (v: unknown): number | undefined => (typeof v === 'string' && /^#?[0-9a-f]{6}$/i.test(v) ? parseInt(v.replace('#', ''), 16) : typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const obj = (v: unknown): Record<string, any> | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : undefined);
const arr = (v: unknown): Record<string, any>[] => (Array.isArray(v) ? v.map(obj).filter((o): o is Record<string, any> => !!o) : []);

const TONE: Record<DoorFinish, number> = { wood: 0x6e4a30, glazed_wood: 0x5a3a24, metal: 0x6a7078, glass: 0x3c3e42, elevator: 0xb4b8bc };

export function exitHeight(e: AssetEntry | undefined | null, exit: string): number | undefined { return num(arr(obj(obj(e?.extra)?.interior)?.exits).find((d) => d.id === exit)?.height); }

export function buildingPortal(e: AssetEntry | undefined | null): BuildingPortalSpec | undefined {
  const x = obj(e?.extra);
  if (!x) return undefined;
  const all = [obj(x.portal), obj(obj(x.interior)?.portal), obj(obj(x.hero)?.portal)].filter(Boolean) as BuildingPortalSpec[];
  return all.length ? (Object.assign({}, ...all) as BuildingPortalSpec) : undefined;
}

export function portalSpec(e: AssetEntry | undefined | null, at?: XZ, exit?: string): PortalSpec | undefined {
  const x = obj(e?.extra);
  if (!x) return undefined;
  const base = buildingPortal(e), I = obj(x.interior), H = obj(x.hero), home = obj(x.door);
  let own: PortalSpec | undefined;
  const list = I ? arr(I.exits) : H ? arr(H.doors) : [];
  const o = (I ?? H)?.origin, pan = (q: any): XZ | null => (!Array.isArray(q) || !Array.isArray(o) ? null : [o[0] + q[0], o[2] + q[q.length > 2 ? 2 : 1]]);
  const read = (d: Record<string, any> | undefined): PortalSpec | undefined => {
    if (!d) return undefined;
    const p = pan(d.at);
    return mergeSpecs(p ? surveyed(e!.id, p) : undefined, obj(d.portal) as PortalSpec | undefined);
  };
  if (exit !== undefined) own = read(list.find((d) => d.id === exit));
  if (!own && at) {
    let bd = 6;
    let hit: Record<string, any> | undefined;
    for (const d of list) for (const q of [d.at, d.outside?.at, d.replaces]) {
      const p = pan(q), g = p ? Math.hypot(p[0] - at[0], p[1] - at[1]) : Infinity;
      if (g < bd) { bd = g; hit = d; }
    }
    own = read(hit);
  }
  if (!I && !H) own = obj(home?.portal) as PortalSpec | undefined;
  if (!base) return own;
  const all: BuildingPortalSpec = { ...base, ...own };
  delete all.panorama; delete all.outdoors;
  return all;
}

export function modelDoor(e: AssetEntry | undefined | null, at: XZ): Modelled | undefined {
  const H = obj(e?.extra?.hero), o = H?.origin;
  if (!H || !Array.isArray(o)) return undefined;
  for (const d of arr(H.doors)) {
    if (!Array.isArray(d.at)) continue;
    const three = d.at.length > 2;
    if (Math.hypot(o[0] + d.at[0] - at[0], o[2] + d.at[three ? 2 : 1] - at[1]) < 0.05) return { y: three && Number.isFinite(d.at[1]) ? o[1] + d.at[1] : undefined, height: num(d.height) };
  }
  return undefined;
}
export interface Modelled { y?: number; height?: number }

export function unplaced(s: PortalSpec | undefined): PortalSpec | undefined {
  if (!s) return s;
  const r = { ...s };
  delete r.inset; delete r.offsets; delete r.vestibule;
  return r;
}

export function mergeSpecs(...s: (PortalSpec | undefined)[]): PortalSpec | undefined {
  const all = s.filter(Boolean);
  return all.length > 1 ? Object.assign({}, ...all) : all[0];
}

const exteriors = new WeakMap<object, Map<string, AssetEntry>>();
export function exteriorOf(entries: Map<string, AssetEntry> | undefined, b: Pick<Building, 'id'> & { landmark?: string }): AssetEntry | undefined {
  if (!entries) return undefined;
  let m = exteriors.get(entries);
  if (!m) {
    exteriors.set(entries, (m = new Map()));
    for (const e of entries.values()) {
      const h = e.category === 'heroes' ? obj(e.extra?.hero) : undefined;
      if (!h) continue;
      for (const id of Array.isArray(h.buildings) ? h.buildings : []) if (typeof id === 'string') m.set(id, e);
      if (typeof h.landmark === 'string') m.set(`@${h.landmark}`, e);
    }
  }
  return m.get(b.id) ?? (b.landmark ? m.get(`@${b.landmark}`) : undefined);
}

const SLIDERS = /\b(target|walmart|wal-mart|cvs|walgreens|kroger|meijer|aldi|county market|schnucks|jewel|hy-vee|costco|best buy|dollar general|family dollar|dollar tree|fresh thyme|whole foods|trader joe|ross|marshalls|t\.?j\.? maxx|kohl's|menards|lowe's|home depot)\b/i;
export function slides(b: Pick<Building, 'kind' | 'name'>, e: Partial<Entrance>, t?: Pick<Business, 'name' | 'category' | 'subcategory'> & { brand?: string }): boolean {
  if (/slid|automatic/i.test(`${e.kind ?? ''} ${e.name ?? ''} ${e.treatment ?? ''}`)) return true;
  if (e.kind && e.kind !== 'storefront') return false;
  if (e.door && e.door !== 'glass') return false;
  if (e.treatment && /porch|stoop|portico|archway|revolving/.test(e.treatment)) return false;
  if ((e.steps ?? 0) > 1) return false;
  if (t) {
    const what = `${t.name ?? ''} ${t.brand ?? ''}`, sub = `${t.subcategory ?? ''}`;
    if (SLIDERS.test(what) || (/supermarket|pharmacy|drugstore|drug store|department store|discount|grocery store|hypermarket/i.test(sub)) && !/butcher|indian|asian|specialty/i.test(sub)) return true;
    if (t.category === 'hotel' && e.main !== false) return true;
    return false;
  }
  return (b.kind === 'hospital' || b.kind === 'hotel') && !!e.main;
}

export interface Drawn { at: XZ; y: number;   yaw: number; width: number; height: number; leaf?: string; color?: number; leaves?: number;   hinge?: -1 | 1; recess?: number;   id?: string;   material?: string;   offsets?: number[] }

export function applySpec(d: PortalDoor, s: PortalSpec | undefined, outward = false, from?: XZ): PortalDoor {
  if (!s) return d;
  const r = { ...d };
  const kind = KINDS.includes(s.kind as DoorKind) ? s.kind : undefined;
  const fin = s.finish === 'metal' && (kind === 'glass' || kind === 'sliding') ? 'glass' : FINISHES.includes(s.finish as DoorFinish) ? s.finish : undefined;
  if (kind) {
    r.kind = kind;
    if (kind === 'swing') r.leaves = 1;
    if (kind === 'double' || kind === 'sliding') r.leaves = 2;
    if (kind === 'glass' || kind === 'sliding') { if (r.finish !== 'glass') r.color = TONE.glass; r.finish = 'glass'; }
    else if ((kind === 'swing' || kind === 'double') && r.finish === 'glass' && !fin) { r.finish = 'wood'; r.color = TONE.wood; }
  }
  if (fin && fin !== r.finish) {
    r.finish = fin; r.color = TONE[fin];
    if (!kind && r.kind !== 'open' && r.kind !== 'sliding') r.kind = fin === 'glass' ? 'glass' : r.leaves === 2 ? 'double' : 'swing';
  }
  if (s.leaves === 1 || s.leaves === 2) r.leaves = s.leaves;
  const w = num(s.width), h = num(s.height);
  if (w) r.width = clamp(w, 0.8, 3.2);
  if (h) r.height = clamp(h, 1.95, 3.4);
  r.color = hexOf(s.color) ?? r.color;
  if (s.hinge === 'left' || s.hinge === 'right') r.hinge = ((s.hinge === 'left') !== outward ? -1 : 1);
  if (typeof s.vestibule === 'boolean') r.clear = s.vestibule;
  const inset = typeof s.inset === 'number' && Math.abs(s.inset) < 8 ? s.inset * (outward ? -1 : 1) : 0;
  const list = Array.isArray(s.offsets) ? s.offsets.filter((v) => typeof v === 'number' && Math.abs(v) < 20).map((v) => (outward ? -v : v)) : [];
  if (inset || list.length) {
    const [fx, fz] = yawForward(d.yaw), rx = -fz, rz = fx, near = from ? (from[0] - d.at[0]) * rx + (from[1] - d.at[1]) * rz : 0;
    const x = list.length ? list.reduce((a, b) => (Math.abs(b - near) < Math.abs(a - near) ? b : a)) : 0;
    r.at = [d.at[0] + rx * x + fx * inset, d.at[1] + rz * x + fz * inset];
    r.placed = true;
  }
  return r;
}

const kindFor = (f: DoorFinish, n: 1 | 2): DoorKind => (f === 'glass' ? 'glass' : n === 2 ? 'double' : 'swing');
function guessFinish(b: Pick<Building, 'kind'>, e: Partial<Entrance>, t?: unknown): DoorFinish {
  if (e.kind === 'service' || e.kind === 'loading' || e.kind === 'exit' || b.kind === 'utility') return 'metal';
  if (b.kind === 'house' || b.kind === 'religious' || e.treatment === 'porch' || e.treatment === 'stoop') return 'wood';
  if (e.treatment === 'portico' || e.treatment === 'archway') return 'glazed_wood';
  if (t || e.kind === 'storefront' || /commercial|office|hotel|hospital|medical|arena/.test(b.kind ?? '')) return 'glass';
  return 'glazed_wood';
}

export function fit(width: number, f: DoorFinish, leaves?: number): { width: number; leaves: 1 | 2 } {
  const n: 1 | 2 = leaves && leaves > 0 ? (leaves > 1 ? 2 : 1) : width >= (f === 'glass' ? 1.65 : 1.4) ? 2 : 1;
  return { leaves: n, width: n === 2 ? clamp(leaves ? width : width > 2.4 ? 2 : width, 1.4, 2.4) : clamp(width, 0.9, leaves ? 1.6 : 1.35) };
}

export function streetDoor(b: Pick<Building, 'kind' | 'name'>, e: Entrance, y: number, t?: Business, drawn?: Drawn | null, spec?: PortalSpec, model?: Modelled, from?: XZ): PortalDoor {
  const rec = e;
  const leaf = drawn?.leaf ?? rec.door ?? (rec.kind === 'gate' ? 'open' : rec.kind === 'garage' ? 'overhead' : guessFinish(b, rec, t));
  const open = leaf === 'open' || leaf === 'overhead';
  const finish: DoorFinish = (FINISHES as readonly string[]).includes(leaf) ? (leaf as DoorFinish) : open ? 'metal' : guessFinish(b, rec, t);
  const w0 = drawn?.width ?? num(rec.width) ?? (rec.main ? 1.8 : 1.1);
  const slide = !open && !drawn?.offsets && slides(b, rec, t) && w0 >= 1.4;
  const fitted = fit(slide ? Math.max(w0, 1.8) : w0, finish, slide ? 2 : drawn?.leaves), leaves = fitted.leaves;
  const width = drawn?.id ? w0 : fitted.width;
  const h0 = drawn?.height ?? num(rec.height) ?? 2.3;
  const d: PortalDoor = {
    at: drawn ? [drawn.at[0], drawn.at[1]] : [e.at[0], e.at[1]], y: drawn?.y ?? model?.y ?? y, yaw: yawFromDir(...(yawForward((drawn?.yaw ?? e.yaw) + Math.PI))),
    width: open && !drawn?.id ? clamp(w0, 1.4, 3) : width, height: drawn?.id ? h0 : clamp(!drawn && !model?.height && h0 >= 2.55 && !open ? 2.2 : h0, 2.0, 3.2),
    kind: open ? 'open' : slide ? 'sliding' : kindFor(finish, leaves), finish, leaves,
    color: drawn?.color ?? hexOf(rec.doorColor) ?? TONE[finish], hinge: drawn?.hinge ?? -1,
    recess: drawn?.recess ?? 0, exact: !!drawn && (!slide || !!drawn.id) && Math.abs(drawn.width - width) < 0.15,
  };
  const r = applySpec(d, drawn?.offsets ? { offsets: drawn.offsets, ...spec } : spec, false, from);
  if (r !== d && (r.kind !== d.kind || r.width !== d.width || r.height !== d.height || r.leaves !== d.leaves)) r.exact = false;
  return r;
}

export function plainDoor(at: XZ, y: number, yaw: number, o: Partial<PortalDoor> = {}): PortalDoor {
  const finish = o.finish ?? 'wood', { width, leaves } = fit(o.width ?? 1.05, finish, o.leaves);
  return { at: [at[0], at[1]], y, yaw, width, leaves, height: 2.15, kind: kindFor(finish, leaves), finish, color: TONE[finish], hinge: 1, ...o };
}
