import type { Prop, WorldData, XZ } from '../../core/data.ts';
import { SpatialHash } from '../../core/geo.ts';

export interface Blob { x: number; z: number; ux: number; uz: number; hu: number; hv: number; round?: boolean; kind?: string; h?: number }

export const disc = (x: number, z: number, r: number, kind?: string): Blob => ({ x, z, ux: 1, uz: 0, hu: r, hv: r, round: true, kind });
export const rect = (x: number, z: number, ux: number, uz: number, hu: number, hv: number, kind?: string): Blob => ({ x, z, ux, uz, hu, hv, kind });

const SIZE: Record<string, [number, number?]> = {
  lamp: [0.25], post_lamp: [0.22], lot_lamp: [0.25], floodlight: [0.5], flagpole: [0.2], bench: [0.9, 0.35], lawn_chair: [0.5], cafe_table: [1.3],
  hydrant: [0.25], bike_rack: [2.2, 0.7], bicycle_parking: [2.2, 0.7], bike_share: [1.9, 1.2], bike_shelter: [4, 2.3], bike_repair: [0.6, 0.4],
  emergency_phone: [0.3, 0.3], bin: [0.35], trash_can: [0.35], recycling: [0.4], bollard: [0.15], block: [0.6], mailbox: [0.35, 0.35], book_drop: [0.4, 0.4],
  picnic: [0.95, 0.8], picnic_table: [0.95, 0.8], grill: [0.5], give_box: [0.6, 0.45], little_library: [0.35, 0.3], vending_machine: [0.6, 0.5],
  fountain: [3], statue: [1, 1], installation: [1.5], cabinet: [0.7, 0.5], dumpster: [1.05, 0.85], street_cabinet: [0.7, 0.5], planter: [0.75],
  drinking: [0.3], drinking_fountain: [0.3], kiosk: [0.6], transit_kiosk: [0.8, 0.55], notice_board: [1.5, 0.25], info_board: [1, 0.25],
  building_sign: [0.8, 0.2], guide_sign: [0.5, 0.2], billboard: [1.2],
  crossbuck: [0.6], sculpture: [1], jet: [1.5], utility_pole: [0.25], power_pylon: [4, 4], tower: [2.5], chimney: [2], clock: [0.4], siren: [0.4],
  charger: [0.35, 0.3], charging_station: [0.35, 0.3], meter: [0.15], parking_meter: [0.15], asset: [0.8], tree: [0.35],
  signal_pole: [0.3], gate: [1.5], swing_gate: [2], lift_gate: [2], parking_entrance: [2], chain: [1], motorcycle_parking: [1.8], deck: [2], shelter: [2.5],
};
const FLAT = /cross(ing|walk)$|manhole|storm_drain|grate|power_line|mural|parking_block/;
const RESERVED = /^(signal_pole|gate|swing_gate|lift_gate|parking_entrance|bike_repair|little_library|book_drop|give_box|info_board|vending_machine|grill|clock|block|motorcycle_parking)$/;

export const flatProp = (kind: string) => FLAT.test(kind);
const sized = (b: Blob, h?: number) => { if (h && h > 0) b.h = h; return b; };

export function propBlob(kind: string, x: number, z: number, yaw = 0, radius?: number, src?: Pick<Prop, 'kind' | 'tags' | 'height'>): Blob {
  const t = src?.tags ?? {};
  const k = src && /share|rental/.test(src.kind) ? 'bike_share' : src && SIZE[src.kind] && kind === 'asset' ? src.kind : kind;
  const known = SIZE[k];
  if (radius && (!known || /^(fountain|statue|asset|motorcycle_parking|tower)$/.test(k))) return sized(disc(x, z, Math.min(Math.max(radius, 0.2), 12), k), src?.height);
  let [u, v] = known ?? [/sign/.test(k) ? 0.35 : 0.4];
  if (t.dual === 'yes' && v === undefined) { u = 0.65; v = 0.4; }
  else if (k === 'signal_pole' && t.pole_type === 'mast_arm') u = 0.5;
  const cap = parseInt(t.capacity) || 0;
  if (k === 'bike_rack' && cap) u = Math.min(14, Math.max(2, Math.round(cap / 2))) * 0.45;
  return sized(v === undefined ? disc(x, z, u, k) : rect(x, z, Math.cos(yaw), -Math.sin(yaw), u, v, k), src?.height);
}

export function modelBlob(kind: string, x: number, z: number, yaw: number, radius: number, height?: number, size?: readonly number[]): Blob | null {
  if (!(radius > 0) || (height !== undefined && height < 0.15)) return null;
  const r = Math.min(Math.max(radius, 0.25), 30);
  if (!size || Math.max(size[0], size[2]) < 1.8 * Math.min(size[0], size[2])) return sized(disc(x, z, r, kind), height);
  const [w, , d] = size, big = Math.max(w, d) / 2, small = Math.min(r, Math.max(0.2, (Math.min(w, d) / 2) * Math.min(1, r / big))) + 0.1;
  return sized(w >= d ? rect(x, z, Math.cos(yaw), -Math.sin(yaw), r, small, kind) : rect(x, z, Math.sin(yaw), Math.cos(yaw), r, small, kind), height);
}

export function segmentBlob(a: XZ, b: XZ, half: number, kind?: string): Blob | null {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return l < 0.05 ? null : rect((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (b[0] - a[0]) / l, (b[1] - a[1]) / l, l / 2 + half * 0.5, half, kind);
}

export function touches(a: Blob, b: Blob, pad = 0) {
  const rx = b.x - a.x, rz = b.z - a.z, far = a.hu + a.hv + b.hu + b.hv + pad;
  if (Math.abs(rx) > far || Math.abs(rz) > far) return false;
  const u = rx * a.ux + rz * a.uz, v = rz * a.ux - rx * a.uz;
  if (b.round) return Math.hypot(Math.max(0, Math.abs(u) - a.hu), Math.max(0, Math.abs(v) - a.hv)) < b.hu + pad;
  const c = Math.abs(a.ux * b.ux + a.uz * b.uz), s = Math.abs(a.ux * b.uz - a.uz * b.ux);
  if (Math.abs(u) > a.hu + pad + b.hu * c + b.hv * s || Math.abs(v) > a.hv + pad + b.hu * s + b.hv * c) return false;
  const bu = rx * b.ux + rz * b.uz, bv = rz * b.ux - rx * b.uz;
  return Math.abs(bu) < b.hu + pad + a.hu * c + a.hv * s && Math.abs(bv) < b.hv + pad + a.hu * s + a.hv * c;
}

export class Barriers {
  private hash = new SpatialHash<Blob>(32);
  crossings = new SpatialHash<XZ>(32);

  constructor(data: WorldData, props: boolean, trees: boolean) {
    for (const p of data.props ?? []) {
      if (p.points) {
        if (!/fence|wall|hedge|guard|railing|barrier|handrail|^chain$/.test(p.kind)) continue;
        const half = /hedge/.test(p.kind) ? 0.45 : /wall|guard/.test(p.kind) ? 0.25 : 0.15;
        for (let i = 1; i < p.points.length; i++) {
          const b = segmentBlob(p.points[i - 1], p.points[i], half, p.kind);
          if (b) this.add(sized(b, p.height));
        }
        continue;
      }
      if (!p.at) continue;
      if (/cross/.test(p.kind)) { this.crossings.insert(p.at, { minX: p.at[0], minZ: p.at[1], maxX: p.at[0], maxZ: p.at[1] }); continue; }
      const keep = RESERVED.test(p.kind) || (props && !flatProp(p.kind) && !/shelter|bus_stop|^signal$|traffic_light|entrance/.test(p.kind));
      if (p.kind === 'tree' ? trees : keep) this.add(propBlob(p.kind, p.at[0], p.at[1], p.yaw, p.radius, p));
    }
  }

  private add(b: Blob) {
    const ex = Math.abs(b.ux) * b.hu + Math.abs(b.uz) * b.hv, ez = Math.abs(b.uz) * b.hu + Math.abs(b.ux) * b.hv;
    this.hash.insert(b, { minX: b.x - ex, minZ: b.z - ez, maxX: b.x + ex, maxZ: b.z + ez });
  }

  near(x: number, z: number, r: number) { return this.hash.query(x, z, r); }
}
