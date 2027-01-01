import { yawForward } from '../../../core/geo.ts';
import type { Doorway } from './walkin-api.ts';
import { shiftOn } from './walkin-dh-deps.ts';
import { fixedId } from './walkin-dh-pair.ts';

type Obj = Record<string, unknown>;
export const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
export const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
export const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
export const pts = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every(fin);
const size = (v: unknown, lo: number, hi: number) => (fin(v) && v >= lo && v <= hi ? v : undefined);

export type Kind = 'swing' | 'slide' | 'none';
export type Swing = 'in' | 'out' | 'both';

export interface Hint {
  id: string;
  kind: Kind | undefined;
  said: string;
  leaves: number | undefined;
  x: number; y: number; z: number; nx: number; nz: number;
  width: number; height: number;
  sized: boolean;
  row: boolean;
  hinge: number;
  swing: Swing | undefined;
  handle: string;
  node: string;
  thick: number | undefined;
  glazed: boolean | undefined;
  shop: string;
}

const SLIDERS = /\b(target|walmart|walgreens|cvs|costco|kroger|meijer|aldi|schnucks|county market|supermarket|grocery|grocer|hospital|clinic|carle|osf|hotel|marriott|hilton|hyatt|terminal|mall|pharmacy|whole foods|trader joe|dollar|fresh market|iga)\b/i;
export const slidesByName = (s: string) => SLIDERS.test(s);

export function recordOf(d: Pick<Doorway, 'hero' | 'spec' | 'exit'>): { raw: Obj; interior: Obj; portal: Obj } {
  const extra = obj(d.hero?.e?.extra), interior = obj(extra.interior);
  const given = list(interior.exits).filter((x) => pts(x.at, 2) || pts(x.at, 3));
  const order = [...given.filter((x) => x.main === true), ...given.filter((x) => x.main !== true)];
  const i = d.spec?.exits?.indexOf(d.exit) ?? -1;
  const raw = (i >= 0 && order.length === d.spec.exits.length ? order[i] : list(interior.exits).find((x, k) => (str(x.id) || `exit${k}`) === d.exit?.id)) ?? {};
  const wide = { ...obj(extra.portal), ...obj(interior.portal) };
  for (const k of ['id', 'at', 'yaw', 'node', 'offsets', 'inset']) delete wide[k];
  return { raw, interior, portal: { ...wide, ...obj(raw.portal) } };
}

export function kindOf(k: string): Kind | undefined {
  if (/slid|auto/.test(k)) return 'slide';
  if (/revolv|overhead|roll|^open$|archway|none/.test(k)) return 'none';
  if (/swing|double|glass|hinge|single/.test(k)) return 'swing';
  return undefined;
}

export const SAME = 0.6;

export function slotOf(d: Doorway): number | null {
  const ex = d.exit?.at;
  if (!ex?.at) return null;
  const [fx, fz] = fin(ex.yaw) ? yawForward(ex.yaw) : [d.nx, d.nz];
  const s = (d.at.z - ex.at[1]) * fx - (d.at.x - ex.at[0]) * fz;
  return Math.abs(s) < 0.05 ? 0 : s;
}

export function hintOf(d: Doorway): Hint {
  const { raw, interior, portal: p } = recordOf(d);
  const said = str(p.kind).toLowerCase() || (d.door?.door === 'overhead' ? 'overhead' : d.door?.treatment === 'revolving' ? 'revolving' : '');
  let nx = d.nx, nz = d.nz;
  if (fin(p.yaw)) { const [fx, fz] = yawForward(p.yaw); if (fx * nx + fz * nz > 0.8) { nx = fx; nz = fz; } }
  let x = d.at.x, z = d.at.z, y = d.at.y;
  const ex = d.exit?.at;
  const ox = ex ? ex.at[0] : x, oz = ex ? ex.at[1] : z;
  if (pts(p.at, 3) && Math.hypot(p.at[0] - ox, p.at[2] - oz) < 2 && Math.hypot(x - ox, z - oz) < 0.05) {
    x = p.at[0]; z = p.at[2];
    const given = p.at[1] + shiftOn(d.spec, ex?.level, interior);
    if (Math.abs(given - y) < 0.3) y = given;
  }
  if (fin(p.inset) && Math.abs(p.inset) < 3 && !pts(p.at, 3)) { x -= nx * p.inset; z -= nz * p.inset; }
  const offs = (Array.isArray(p.offsets) ? p.offsets : []).filter((n): n is number => fin(n) && Math.abs(n) < 20);
  const slot = slotOf(d);
  if (offs.length) {
    const mid = pts(p.at, 3) && Math.hypot(p.at[0] - ox, p.at[2] - oz) < 2 ? [p.at[0], p.at[2]] : [ox, oz];
    const here = slot !== null ? -slot : -((d.at.z - mid[1]) * nx - (d.at.x - mid[0]) * nz);
    const o = offs.reduce((m, n) => (Math.abs(n - here) < Math.abs(m - here) - 0.01 ? n : m));
    x = mid[0] + nz * o; z = mid[1] - nx * o;
  } else if (slot !== null && slot !== 0 && pts(p.at, 3) && Math.hypot(p.at[0] - ox, p.at[2] - oz) < 2) {
    x += p.at[0] - ox; z += p.at[2] - oz;
  }
  const w = size(p.width, 0.5, 4.5), h = size(p.height, 1.6, 4);
  const width = w ?? Math.min(6, Math.max(0.7, size(raw.width, 0.5, 12) ?? d.exit?.width ?? d.width ?? 1.2));
  const height = h ?? size(raw.height, 1.6, 4) ?? 2.25;
  const leaves = fin(p.leaves) && p.leaves >= 1 ? (p.leaves >= 2 ? 2 : 1) : said === 'double' ? 2 : said === 'swing' ? 1 : undefined;
  const g = p.glazing;
  return {
    id: fixedId(d.spec, d.exit) ?? str(p.id), kind: kindOf(said), said, leaves, x, y, z, nx, nz, width, height, sized: w !== undefined, row: offs.length > 1,
    hinge: p.hinge === 'left' ? 1 : p.hinge === 'right' ? -1 : 0,
    swing: p.swing === 'in' || p.swing === 'out' || p.swing === 'both' ? p.swing : undefined,
    handle: str(p.handle), node: slot && !offs.length ? '' : str(p.node), thick: size(p.thickness, 0.01, 0.2),
    glazed: g === false ? false : g && typeof g === 'object' ? true : undefined,
    shop: [str(raw.name), str(interior.name), d.hero?.e?.name ?? '', d.spec?.layout?.name ?? '', d.exit?.id ?? ''].join(' '),
  };
}
