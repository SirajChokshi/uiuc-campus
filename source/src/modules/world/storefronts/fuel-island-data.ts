

import type { XZ } from '../../../core/data.ts';

export interface Offer { lines: string[]; field: number; ink: number; band: number }
export interface IslandEnd {
  at: XZ;
  bollards?: number;
  offer?: Offer;
}
export interface SignAd { lines: [string, string]; price: string; field: number; glow: number; ink: number; badge: number }
export interface Topper { lines: string[]; field: number; ink: number }
export interface Lid { at: XZ; r: number }
export interface IslandFit {
  canopy: string;
  flush?: boolean;
  pads?: boolean;
  plates?: boolean;
  ends?: IslandEnd[];
  bumpers?: number;
  binsOff?: boolean;
  toppers?: { at: XZ[]; box: Topper };
  clearance?: { at: XZ; text: string }[];
  ad?: SignAd;
  stalls?: { paint?: number; unpainted?: boolean; accessible?: XZ };
  lids?: Lid[];
}

const RED = 0xc8202c, WHITE = 0xf2f0ea;
const DRINKS: Offer = { lines: ['BUY 3', 'GET 1', 'FREE'], field: WHITE, ink: RED, band: 0x8fc3dc };
const FUEL: Offer = { lines: ['SAVE', '30C', 'PER GAL'], field: RED, ink: WHITE, band: 0xee8a22 };
const COFFEE: Offer = { lines: ['ANY', 'SIZE', '1.00'], field: WHITE, ink: RED, band: 0x6b4a36 };
const SNACKS: Offer = { lines: ['2 FOR', '5.00', 'TODAY'], field: RED, ink: WHITE, band: 0x1f5fae };

export const ISLAND_FITS: Record<string, IslandFit> = {
  'circle-k-2': {
    canopy: 'osm:way/234065277',
    flush: true, pads: true, plates: true,
    ends: [
      { at: [-1003.4, -276.1], offer: COFFEE },
      { at: [-1003.3, -265.4], bollards: 0xf0c21c, offer: FUEL },
      { at: [-1003.1, -254.7], offer: DRINKS },
      { at: [-1011.1, -275.9], offer: SNACKS },
      { at: [-1010.8, -254.5], offer: FUEL },
    ],
    clearance: [{ at: [-1001.2, -260], text: `CLEARANCE 14' 0"` }],
    ad: { lines: ['POLAR', 'POP'], price: '1.00', field: 0x123f9c, glow: 0x2f7fe0, ink: 0xf4f6fa, badge: RED },
    stalls: { paint: 0xe8b830, accessible: [-1024, -260.2] },
  },
  'circle-k-3': {
    canopy: 'osm:way/898176306', flush: true,
    clearance: [{ at: [-1448.4, 606.5], text: "CLEARANCE 15'" }],
    stalls: { unpainted: true },
  },
  'circle-k-4': {
    canopy: 'osm:way/643246833', plates: true, bumpers: 0xc9c9c4, binsOff: true,
    toppers: { at: [[1184.2, -979.5], [1174.4, -969.5]], box: { lines: ['SAVE 30C', 'PER GALLON'], field: RED, ink: WHITE } },
  },
  'circle-k-5': {
    canopy: 'osm:way/620401497',
    lids: [
      { at: [713.3, -370.2], r: 0.5 }, { at: [713.3, -367.3], r: 0.5 }, { at: [713.2, -364.5], r: 0.5 },
      { at: [713.2, -361.6], r: 0.35 }, { at: [715.3, -361.6], r: 0.45 }, { at: [716.6, -361.6], r: 0.25 },
    ],
  },
};
