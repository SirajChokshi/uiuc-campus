import type { XZ } from '../../../core/data.ts';
import type { Fixture, Look } from './look.ts';

export interface KnownIsland {
  at: XZ; dir: XZ; length?: number; width?: number; pumps?: number; column?: boolean;
  set?: { pumps: number[]; columns: number[]; bins: number[] };
}
interface Placed { at: XZ; facing: XZ }
export interface Known {
  canopy?: string;
  clear?: number; depth?: number;
  look?: Partial<Look>;
  faces?: string[];
  islands?: KnownIsland[];
  apron?: XZ[];
  surface?: 'concrete' | 'asphalt';
  price?: Placed & { height?: number; width?: number; monument?: boolean; prices?: string[] };
  air?: Placed;
  extras?: (Placed & { kind: Fixture; unless?: 'front' | 'store' })[];
  stalls?: { from: XZ; to: XZ; count: number; depth: number; skew?: number }[];
}

export const KNOWN: Record<string, Known> = {
 "circle-k-2": {
  "canopy": "osm:way/234065277",
  "clear": 4.4,
  "depth": 1.1,
  "look": { "fascia": 0xcc2430, "stripe": 0xee8a22, "underside": 0xe8e8e3, "column": 0xe6e4dc, "columnBase": 0x3e4043, "body": 0xecebe6, "lower": 0xc8202c, "header": 0xee8a22, "accent": 0x1c1c1e, "guard": 0xb4b6b8, "bin": 0x34373a, "curb": 0xaaa69d, "digits": 0xff2a20, "air": 0xc42632, "stripeAt": "bottom", "baseKind": "metal", "guardKind": "hoop" },
  "faces": ["N", "E"],
  "islands": [
   { "at": [-1007.22, -276.0], "dir": [1.0, -0.017], "length": 8.6, "width": 1.3, "pumps": 2, "set": { "pumps": [-2.8, 2.8], "columns": [-1.5, 1.5], "bins": [0] } },
   { "at": [-1007.1, -265.3], "dir": [1.0, -0.017], "length": 8.6, "width": 1.3, "pumps": 2, "set": { "pumps": [-2.8, 2.8], "columns": [-1.5, 1.5], "bins": [0] } },
   { "at": [-1006.98, -254.6], "dir": [1.0, -0.017], "length": 8.6, "width": 1.3, "pumps": 2, "set": { "pumps": [-2.8, 2.8], "columns": [-1.5, 1.5], "bins": [0] } }
  ],
  "apron": [[-1043.6, -289.8], [-998.5, -289.8], [-992.5, -283.5], [-992.3, -272.5], [-994.5, -270.5], [-994.5, -263.5], [-992.2, -261.5], [-992.2, -252.5], [-995.5, -248.5], [-1044.6, -248.2], [-1044.4, -255.5], [-1029, -255], [-1028.5, -271.6], [-1031.3, -275.7], [-1040.2, -275.9], [-1040.3, -271.3], [-1043.9, -271.4]],
  "surface": "concrete",
  "price": { "at": [-1002.0, -290.9], "facing": [1.0, 0.0], "height": 6.6, "width": 2, "monument": false, "prices": ["3.29"] },
  "air": { "at": [-995.0, -250.6], "facing": [-0.707, -0.707] },
  "extras": [
   { "kind": "ice", "at": [-1028.35, -256.3], "facing": [1, 0.03], "unless": "front" },
   { "kind": "propane", "at": [-1031.5, -254.4], "facing": [0.03, 1], "unless": "store" }
  ],
  "stalls": [
   { "from": [-1026.2, -271.4], "to": [-1026.35, -266.2], "count": 2, "depth": -5.2 },
   { "from": [-1026.5, -261.6], "to": [-1026.7, -256.2], "count": 2, "depth": -5.2 }
  ]
 },
 "circle-k-3": {
  "canopy": "osm:way/898176306",
  "clear": 4.57,
  "depth": 1.1,
  "look": { "fascia": 0xc8232c, "stripe": 0xee8a1c, "underside": 0xe4e4df, "column": 0xe8e9e8, "columnBase": 0x4a525a, "body": 0xeceeee, "lower": 0xb3262e, "header": 0xe8861e, "accent": 0x1f2124, "guard": 0x4f5a64, "bin": 0x3a4046, "curb": 0xb9b5ad, "digits": 0xff3020, "air": 0x5a5d60, "stripeAt": "bottom", "baseKind": "metal", "guardKind": "bollard" },
  "faces": ["E", "W"],
  "islands": [
   { "at": [-1453.6, 601.6], "dir": [1.0, 0.02], "length": 6.2, "width": 1.3, "pumps": 1, "set": { "pumps": [-0.45], "columns": [-2.05, 2.05], "bins": [0.95] } },
   { "at": [-1453.95, 611.75], "dir": [1.0, 0.02], "length": 6.2, "width": 1.3, "pumps": 1, "set": { "pumps": [-0.45], "columns": [-2.05, 2.05], "bins": [0.95] } }
  ],
  "apron": [[-1476.5, 581.3], [-1465.6, 576.4], [-1464.3, 581.2], [-1459.5, 584.8], [-1454.5, 588.4], [-1449.0, 590.9], [-1442.4, 591.7], [-1442.4, 598.6], [-1440.4, 598.8], [-1444.6, 629.5], [-1447.4, 633.5], [-1447.6, 638.6], [-1451.8, 638.6], [-1451.2, 627.9], [-1472.4, 627.7], [-1472.4, 593.0], [-1469.6, 590.6], [-1473.0, 585.5]],
  "surface": "concrete",
  "price": { "at": [-1442.6, 583.2], "facing": [0.1, 0.995], "height": 3.5, "width": 3.0, "monument": true, "prices": ["3.29", "3.99"] },
  "air": { "at": [-1456.9, 586.9], "facing": [-0.582, 0.813] },
  "extras": [
   { "kind": "propane", "at": [-1469.3, 627.0], "facing": [0.02, -1.0] }
  ],
  "stalls": [
   { "from": [-1471.6, 599.3], "to": [-1471.6, 623.8], "count": 7, "depth": -4.8, "skew": -3.24 }
  ]
 },
 "circle-k-4": {
  "canopy": "osm:way/643246833",
  "clear": 4.3,
  "depth": 1.1,
  "look": { "fascia": 0xcc2430, "stripe": 0xee8a22, "underside": 0xe8e8e3, "column": 0xe6e6e2, "columnBase": 0x5c646b, "body": 0x9da1a5, "lower": 0xc42632, "header": 0xee8a22, "accent": 0x1e2022, "guard": 0xb4b4b0, "bin": 0x4a4d50, "curb": 0xbdbab3, "digits": 0xff3020, "air": 0xc42632, "stripeAt": "bottom", "baseKind": "metal", "guardKind": "hoop" },
  "faces": ["N", "E", "W"],
  "islands": [
   { "at": [1174.0, -979.5], "dir": [1.0, 0.0], "length": 4.2, "width": 1.3, "pumps": 1, "set": { "pumps": [0.45], "columns": [-0.9], "bins": [1.2] } },
   { "at": [1183.8, -979.5], "dir": [1.0, 0.0], "length": 4.2, "width": 1.3, "pumps": 1, "set": { "pumps": [0.45], "columns": [-0.9], "bins": [1.2] } },
   { "at": [1174.0, -969.5], "dir": [1.0, 0.0], "length": 4.2, "width": 1.3, "pumps": 1, "set": { "pumps": [0.45], "columns": [-0.9], "bins": [1.2] } },
   { "at": [1183.8, -969.5], "dir": [1.0, 0.0], "length": 4.2, "width": 1.3, "pumps": 1, "set": { "pumps": [0.45], "columns": [-0.9], "bins": [1.2] } }
  ],
  "apron": [[1154.5, -985.4], [1207.6, -985.9], [1208.5, -979], [1212, -972], [1216, -967.5], [1227.5, -967.3], [1227.5, -960.5], [1224, -960], [1224, -941], [1216, -938], [1204, -937.2], [1196, -936.4], [1160, -936.8], [1157, -943], [1150.8, -948.5], [1150.8, -954.4], [1155.7, -954.5], [1155.4, -970.2], [1150.7, -970.1], [1150.7, -977.5]],
  "surface": "concrete",
  "price": { "at": [1216.3, -981.8], "facing": [1.0, 0.0], "height": 6.0, "width": 2.4, "monument": false, "prices": ["3.29", "3.99"] },
  "air": { "at": [1194.8, -952.8], "facing": [1.0, 0.0] },
  "extras": [
   { "kind": "vacuum", "at": [1194.9, -951.4], "facing": [1.0, 0.0] }
  ],
  "stalls": []
 },
 "circle-k-5": {
  "canopy": "osm:way/620401497",
  "clear": 4.27,
  "depth": 1.1,
  "look": { "fascia": 0xcc2430, "stripe": 0xee8a22, "underside": 0xe8e8e3, "column": 0xe6e4dc, "columnBase": 0x3e4043, "body": 0xecebe6, "lower": 0xc8202c, "header": 0xee8a22, "accent": 0x1c1c1e, "guard": 0xb3262e, "bin": 0x3e4246, "curb": 0xb5b1a8, "digits": 0xff2a20, "stripeAt": "bottom", "baseKind": "metal", "guardKind": "bollard" },
  "faces": ["S", "W"],
  "islands": [
   { "at": [694.08, -381.8], "dir": [1.0, -0.023], "length": 6.2, "width": 1.3, "pumps": 1, "set": { "pumps": [-0.45], "columns": [-2.05, 2.05], "bins": [0.95] } },
   { "at": [694.3, -372.3], "dir": [1.0, -0.023], "length": 6.2, "width": 1.3, "pumps": 1, "set": { "pumps": [-0.45], "columns": [-2.05, 2.05], "bins": [0.95] } },
   { "at": [694.52, -362.8], "dir": [1.0, -0.023], "length": 6.2, "width": 1.3, "pumps": 1, "set": { "pumps": [-0.45], "columns": [-2.05, 2.05], "bins": [0.95] } }
  ],
  "apron": [[685, -388.6], [705.8, -388.8], [705.6, -406.6], [720, -406.6], [720, -401.2], [708.3, -401.0], [708.2, -385.8], [716, -378.2], [723.3, -378.3], [723.3, -380], [727, -380], [727.2, -354], [686.5, -353.8], [685.2, -355.5]],
  "surface": "concrete",
  "price": { "at": [690.5, -389.6], "facing": [0.0, 1.0], "height": 4.0, "width": 2, "monument": true, "prices": ["3.29", "3.99"] },
  "extras": [
   { "kind": "ice", "at": [718.0, -377.75], "facing": [0.014, 1.0] }
  ],
  "stalls": [
   { "from": [726.4, -357.9], "to": [726.3, -371.6], "count": 5, "depth": -5.2 }
  ],
  "air": { "at": [703.6, -387.9], "facing": [0, 1] }
 },
 "circle-k": {
  "canopy": "osm:way/523936746",
  "clear": 4.3,
  "depth": 1.1,
  "look": { "fascia": 0xcc2430, "stripe": 0xee8a22, "underside": 0xe8e8e3, "column": 0xe6e6e2, "columnBase": 0x5c646b, "body": 0xe8e8e4, "lower": 0xc42632, "header": 0xee8a22, "accent": 0x1e2022, "guard": 0x5f666c, "bin": 0x3e4246, "curb": 0xbdbab3, "digits": 0xff3020, "air": 0xc9cacc, "stripeAt": "bottom", "baseKind": "metal", "guardKind": "bollard" },
  "faces": ["N", "E", "W"],
  "islands": [
   { "at": [-188.35, -965.5], "dir": [1.0, 0.0], "length": 10.5, "width": 1.3, "pumps": 2, "set": { "pumps": [-3.6, 3.6], "columns": [-2.1, 2.1], "bins": [-0.7, 0.7] } },
   { "at": [-188.35, -956.35], "dir": [1.0, 0.0], "length": 10.5, "width": 1.3, "pumps": 2, "set": { "pumps": [-3.6, 3.6], "columns": [-2.1, 2.1], "bins": [-0.7, 0.7] } },
   { "at": [-188.35, -947.2], "dir": [1.0, 0.0], "length": 10.5, "width": 1.3, "pumps": 2, "set": { "pumps": [-3.6, 3.6], "columns": [-2.1, 2.1], "bins": [-0.7, 0.7] } },
   { "at": [-188.35, -938.05], "dir": [1.0, 0.0], "length": 10.5, "width": 1.3, "pumps": 2, "set": { "pumps": [-3.6, 3.6], "columns": [-2.1, 2.1], "bins": [-0.7, 0.7] } }
  ],
  "apron": [[-221.5, -972.6], [-211.0, -972.6], [-207.5, -971.2], [-170.8, -971.2], [-170.3, -970.0], [-164.6, -969.6], [-164.6, -931.6], [-226.0, -931.6], [-226.0, -939.3], [-212.0, -939.4], [-212.0, -963.6], [-220.0, -963.6], [-220.0, -960.4], [-224.5, -960.4], [-224.5, -970.5]],
  "surface": "concrete",
  "price": { "at": [-167.6, -971.0], "facing": [1.0, 0.0], "height": 6.0, "width": 2.6, "monument": false, "prices": ["3.29", "3.99"] },
  "air": { "at": [-164.2, -948.8], "facing": [-1.0, 0.0] },
  "extras": [],
  "stalls": [
   { "from": [-210.2, -961.2], "to": [-210.2, -942.3], "count": 7, "depth": -5.2 }
  ]
 }
};
