import type { Building, Entrance, Prop, XZ } from '../../core/data.ts';
import { inPolygon, yawForward } from '../../core/geo.ts';
import type { Frontage, LayoutWorld } from './layout.ts';
import { rebuiltCanopy } from './rebuilt-canopy.ts';
import { clamp, parseColor } from './util.ts';

export type GardenSide = 'front' | 'back' | 'left' | 'right';
export interface Crest { bg: string; fg?: string; text?: string; icon?: string }
export interface Gate { side: GardenSide; at?: number; w?: number }

export interface PatioGarden {
  over: string;
  coverColor?: string;
  rise?: number;
  enclosureH?: number; wallColor?: string; pierColor?: string;
  gates?: Gate[];
  bar?: 'trailer';
  text?: string; textColor?: string; font?: string; repeat?: boolean;
  crests?: Crest[];
}

export interface Garden {
  over: string;
  ring: XZ[]; under: number; top: number;
  fall?: { dir: XZ; rise: number };
  doors: { at: XZ; out: XZ }[]; taken: { at: XZ; r: number }[];
  walled: GardenSide[];
  coverColor?: string; rise?: number;
  enclosureH: number; wallColor: string; pierColor: string;
  gates?: Required<Gate>[];
  bar: boolean;
  text?: string; textColor?: string; font?: string; repeat: boolean;
  crests: Crest[];
}

export const SIDES: GardenSide[] = ['front', 'right', 'back', 'left'];
export const OUT: Record<GardenSide, [number, number]> = { front: [0, 1], right: [1, 0], back: [0, -1], left: [-1, 0] };
const MARGIN = 0.2;
const SHELTER = /canopy|^roof$|carport|shelter|gazebo/i;

const size = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && v > 0 ? clamp(v, lo, hi) : undefined);
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const sideOf = (v: unknown) => SIDES.find((k) => k === v);
const list = <T>(v: unknown): T[] => (Array.isArray(v) ? v : []);

export function gardenOf(v: unknown): Garden | undefined {
  if (!v || typeof v !== 'object') return;
  const g = v as PatioGarden, over = str(g.over);
  if (!over) return;
  return {
    over, ring: [], under: 0, top: 0, doors: [], taken: [], walled: [],
    coverColor: parseColor(g.coverColor), rise: size(g.rise, 0.3, 5),
    enclosureH: size(g.enclosureH, 0.8, 2.2) ?? 1.4, wallColor: parseColor(g.wallColor) ?? '#dcdad2', pierColor: parseColor(g.pierColor) ?? '#8a5240',
    gates: Array.isArray(g.gates) ? g.gates.slice(0, 4).flatMap((o) => {
      const side = sideOf(o?.side);
      return side ? [{ side, at: typeof o.at === 'number' && o.at >= 0 && o.at <= 1 ? o.at : 0.5, w: size(o.w, 1.6, 6) ?? 2.4 }] : [];
    }) : undefined,
    bar: g.bar === 'trailer',
    text: str(g.text), textColor: parseColor(g.textColor), font: str(g.font), repeat: g.repeat === true,
    crests: list<Crest>(g.crests).slice(0, 3).flatMap((c) => {
      const bg = parseColor(c?.bg);
      return bg ? [{ bg, fg: parseColor(c.fg), text: str(c.text), icon: str(c.icon) }] : [];
    }),
  };
}

export function siteGardens(fronts: Frontage[], w: Pick<LayoutWorld, 'geo' | 'site' | 'entrances'>, props: (x: number, z: number, r: number) => Prop[]) {
  const done = new Set<string>();
  for (const f of fronts) {
    const c = f.ctl, g = c?.garden;
    if (!c || !g) continue;
    const host = w.geo.buildings.get(g.over), ring = host?.polygon?.[0];
    if (!host || !ring || ring.length < 3 || done.has(g.over) || rebuiltCanopy(g.over)) { f.ctl = { ...c, garden: undefined }; continue; }
    done.add(g.over);
    const y = (Number.isFinite(host.baseY) ? host.baseY : 0) + (host.height > 0.5 ? host.height : 3.1);
    const roof = host.roof, rise = roof && roof.shape !== 'flat' ? roof.height ?? 1 : 0;
    Object.assign(g, { ring, under: y - 0.45, top: y + rise + 0.05, fall: roof?.shape === 'skillion' && rise && Number.isFinite(roof.slopeYaw) ? { dir: yawForward(roof.slopeYaw!), rise } : undefined });
    const yaw = host.front ?? f.yaw, [nx, nz] = yawForward(yaw), tx = nz, tz = -nx;
    const us = ring.map(([x, z]) => x * tx + z * tz), ds = ring.map(([x, z]) => x * nx + z * nz);
    let u0 = Math.min(...us), u1 = Math.max(...us), d0 = Math.min(...ds), d1 = Math.max(...ds);
    const world = (a: number, b: number): XZ => [a * tx + b * nx, a * tz + b * nz];
    const [mx, mz] = world((u0 + u1) / 2, (d0 + d1) / 2);
    const near = w.geo.buildingsNear(mx, mz, Math.hypot(u1 - u0, d1 - d0) / 2 + 4).filter((b: Building) => b !== host && !SHELTER.test(b.kind ?? ''));
    for (const s of SIDES) {
      const [ou, od] = OUT[s];
      let hits = 0;
      for (let i = 0; i < 7; i++) {
        const t = (i + 0.5) / 7, [x, z] = world(ou ? (ou > 0 ? u1 + 1.2 : u0 - 1.2) : u0 + t * (u1 - u0), od ? (od > 0 ? d1 + 1.2 : d0 - 1.2) : d0 + t * (d1 - d0));
        if (near.some((b) => inPolygon(b.polygon, x, z))) hits++;
      }
      if (hits >= 5) g.walled.push(s);
    }
    const over = roof && roof.shape !== 'flat' ? (Number.isFinite(roof.overhang) ? clamp(roof.overhang!, 0, 2) : 0.4) : 0;
    const room = (s: GardenSide) => (g.walled.includes(s) ? MARGIN : Math.max(MARGIN, over + 0.1));
    u0 -= room('left'); u1 += room('right'); d0 -= room('back'); d1 += room('front');
    const [cx, cz] = world((u0 + u1) / 2, (d0 + d1) / 2);
    const p = (c.patio = { at: [cx, cz] as XZ, yaw, w: clamp(u1 - u0, 2, 40), d: clamp(d1 - d0, 2, 30), lift: 0 });
    f.extras = f.extras?.filter((x) => x.ctl.canopy !== g.over);

    const R = Math.hypot(p.w, p.d) / 2;
    const inside = ([x, z]: XZ, pad: number) => Math.abs((x - cx) * tx + (z - cz) * tz) < p.w / 2 + pad && Math.abs((x - cx) * nx + (z - cz) * nz) < p.d / 2 + pad;
    for (const b of near) for (const e of (w.entrances?.(b) ?? b.entrances ?? []) as Entrance[]) if (e?.at && inside(e.at, 2.5)) g.doors.push({ at: e.at, out: yawForward(e.yaw || 0) });
    if (f.door >= 0) { const at: XZ = [f.ox + f.tx * f.door, f.oz + f.tz * f.door]; if (inside(at, 2.5)) g.doors.push({ at, out: [f.nx, f.nz] }); }
    const gate = host.entrances?.find((e) => e?.at);
    if (gate && !g.gates) {
      const [ox, oz] = yawForward(gate.yaw || 0), ou = ox * tx + oz * tz, od = ox * nx + oz * nz;
      const side: GardenSide = Math.abs(od) >= Math.abs(ou) ? (od > 0 ? 'front' : 'back') : ou > 0 ? 'right' : 'left';
      const [su, sd] = OUT[side], along = (gate.at[0] - cx) * (tx * sd - nx * su) + (gate.at[1] - cz) * (tz * sd - nz * su);
      g.gates = [{ side, at: clamp(along / (sd ? p.w : p.d) + 0.5, 0, 1), w: clamp((gate.width ?? 2) + 0.6, 2.2, 6) }];
    }
    const live = w.site?.(cx, cz, R)?.obstacles;
    for (const o of live ?? []) if (inside([o.x, o.z], 1)) g.taken.push({ at: [o.x, o.z], r: Math.min(o.r, 2) });
    if (!live) for (const q of props(cx, cz, R)) if (inside(q.at, 1) && !/manhole|marking/.test(q.kind)) g.taken.push({ at: q.at, r: /tree/.test(q.kind) ? 1 : 0.7 });
  }
}
