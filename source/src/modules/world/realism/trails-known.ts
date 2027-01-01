import type { XZ } from '../../../core/data.ts';
import { hubSeat, type Hub } from './trails-hub.ts';

export interface Look {
  dzone?: number;
  base?: 'grass' | 'turf' | 'court' | 'track' | 'clay' | 'sand' | 'asphalt' | 'concrete' | 'gravel';
  color?: number;
  inner?: number; outer?: number; accent?: number;
  line?: number;
  mow?: number;
  wear?: number;
  apron?: [number, number]; join?: number;
  fence?: 'club' | 'link' | 'none';
  screen?: number;
  home?: XZ; dir?: number; bases?: number; back?: number; skinned?: boolean; clay?: number;
  hub?: Hub;
  warning?: number; outfield?: 'pad' | 'link' | 'none'; mound?: boolean;
  fields?: { u: number; v: number; hl: number; hw: number; ends?: boolean }[];
  plain?: boolean;
}

const NAVY = 0x1d2f52;
const CLOVER: Hub = { at: [584.7, 1334.7], canopy: 0x2a78d0 };
const clover = (id: number, at: XZ, dir: number) => ({ id: `osm:way/${id}`, at, look: { skinned: true, clay: 0xb09a7a, bases: 19.8, mound: false, warning: 0, outfield: 'none' as const, hub: CLOVER, ...hubSeat(CLOVER, dir) } });

export const REGIONS: { box: [number, number, number, number]; sport: string; look: Look }[] = [
  { box: [-130, 1180, -40, 1300], sport: 'tennis', look: { inner: 0x3e5470, outer: 0x3a7cb4, apron: [6.4, 3.7], join: 6, fence: 'club', screen: NAVY, wear: 0.15 } },
  { box: [20, 1180, 140, 1300], sport: 'tennis', look: { inner: 0x4c7ea8, outer: 0x39608c, apron: [6.4, 3.8], join: 6, fence: 'club', screen: 0x1c222c, wear: 0.2 } },
  { box: [470, 600, 540, 760], sport: 'tennis', look: { inner: 0x4a6c8c, outer: 0x5c7d5a, apron: [5.5, 3.2], join: 9, fence: 'link', wear: 0.45 } },
  { box: [-1200, 380, -990, 435], sport: 'tennis', look: { inner: 0x4d77a0, outer: 0x7d8d98, apron: [6, 3.3], join: 9, wear: 0.3 } },
  { box: [-1200, 380, -990, 435], sport: 'pickleball', look: { inner: 0x45688f, outer: 0x6d8aa3, accent: 0x5f86ad, apron: [3.4, 2.8], join: 9, wear: 0.25 } },
  { box: [-1200, 380, -1140, 435], sport: 'basketball', look: { inner: 0x3f5f86, outer: 0x5d6b78, accent: 0xb5534a, apron: [1.2, 1.4], join: 4, wear: 0.3 } },
  { box: [350, -1620, 400, -1565], sport: 'tennis', look: { inner: 0x58707e, outer: 0x6f8068, apron: [6, 3.6], fence: 'none', wear: 0.8 } },
  { box: [290, 1050, 700, 1440], sport: 'soccer', look: { wear: 0.85, mow: 1, color: 0x52702f } },
];

export const KNOWN: { id: string; at: XZ; look: Look }[] = [
  clover(138048560, [625, 1335], 0), clover(138048545, [585, 1375], 90), clover(138048540, [545, 1335], 180), clover(138048549, [585, 1295], -90),
  { id: 'osm:way/565504083', at: [374, -1591], look: { base: 'court', color: 0x75816f, wear: 0.9 } },
  { id: 'osm:relation/7354126', at: [-250, 1341], look: { base: 'track', color: 0x77797c, accent: 0xb9652e, wear: 0.25, dzone: 44 } },
  { id: 'osm:relation/12212158', at: [1560, 443], look: { base: 'track', color: 0x4b5058, wear: 0.3 } },
  { id: 'osm:way/138048510', at: [-193, 1155], look: { base: 'turf', color: 0x3d6a2e, mow: 2, home: [-235, 1195], dir: -45, bases: 27.43, clay: 0x5a4036, warning: 4.2, outfield: 'pad', accent: NAVY } },
  { id: 'osm:way/138048595', at: [191, 1110], look: { base: 'grass', color: 0x4a702c, mow: 2, home: [171.5, 1132], dir: -45, bases: 18.29, skinned: true, clay: 0x8a5a48, warning: 3.2, outfield: 'pad', accent: NAVY } },
  { id: 'osm:way/26251650', at: [-588, 963], look: { color: 0x4a6c2c, mow: 1, wear: 0.25 } },
  { id: 'osm:way/846786170', at: [-64, 1369], look: { color: 0x45692b, mow: 2, wear: 0.1 } },
  { id: 'osm:way/236355208', at: [1594, 479], look: { color: 0x4b7440, mow: 1, fields: [{ u: 13, v: 0, hl: 54.86, hw: 24.38 }] } },
  { id: 'osm:way/236355209', at: [1603, 571], look: { color: 0x4b7440, mow: 1, fields: [{ u: 22, v: -6, hl: 54.86, hw: 23.4 }] } },
  { id: 'osm:way/1310631287', at: [-218, 1290], look: { base: 'gravel', color: 0xa8a398 } },
  { id: 'osm:way/1428895462', at: [1520, 547], look: { base: 'gravel', color: 0xa8a398 } },
  { id: 'osm:way/1352487163', at: [-237, 1341], look: { base: 'track', color: 0x77797c } },
  { id: 'osm:way/1270440905', at: [-100, 1155], look: { base: 'gravel', color: 0xaeaaa0, plain: true } },
  { id: 'osm:way/1270440906', at: [-69, 1172], look: { base: 'gravel', color: 0xaeaaa0, plain: true } },
];

export const GONE = ['osm:way/1314215732'];

export const GAME_SPOTS: { kind: string; at: XZ }[] = [{ kind: 'basketball', at: [-755.73, 38.99] }, { kind: 'field_goals', at: [-588.71, 908.23] }];
