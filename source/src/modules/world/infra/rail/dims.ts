import { RAIL_H, ROAD_Y } from '../../layout.ts';

export const GAUGE = 0.755;
export const SECTION = 0.17;
export const PLATE = 0.016;
export const TIE = RAIL_H;
export const BED = RAIL_H - 0.012;
export const TOP = TIE + PLATE + SECTION;
export const FLUSH = ROAD_Y + 0.014;
export const PANEL = 1.35;
export const TIE_L = 1.3, TIE_W = 0.23;
