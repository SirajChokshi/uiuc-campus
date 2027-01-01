import type { RoofPlan } from '../roof.ts';
import type { P3, XZ } from './_api.ts';

export const C = 435.25;
export const HALF = 26.9;
export const XE = -569.3, XW = -581.7, XJ = -582.0, XP = -566.15, XT = -596.9;
export const PH = 6.65, WH = 6.5, JOG = 16.6;

export const EAVE = 12.6, CORNICE = 0.85, OVER = 0.5;
export const BELT: [number, number] = [4.85, 5.13];
export const LOW: [number, number] = [1.2, 4.15];
export const LOW_C: [number, number] = [1.65, 4.15];
export const MID: [number, number] = [6.1, 8.15];
export const TOP: [number, number] = [9.75, 11.28];
export const TABLE = 1.1;

export const PTOP = 13.15, PENT = 1.1, POVER = 0.6, PRISE = 2.95;
export const PWIN: [number, number] = [10.2, 11.92];
export const PBAY = 4.0, PIL = [2.05, 5.95];

export const BAY = 3.25;
export const EAST = [0, 1, 2, 3, 4, 5].map((i) => 8.5 + BAY * i);
export const INNER = [8.5, 11.6];
export const BREAST = 14.9, BREAST_HW = 1.65;
export const OUTER = [18.4, 21.5];
export const WING = [4.2, 7.3, 10.4, 13.5].map((d) => XW - d);

export const RE = XE + OVER, RW = XJ - OVER, RX = (RE + RW) / 2, RB = (RE - RW) / 2;
export const RT = XT - OVER, RWG = WH + OVER;
export const PITCH = 0.62;
export const RIDGE = EAVE + RB * PITCH;
const WP = (RIDGE - EAVE) / RWG;
export const PF = XP + POVER, PW = PH + POVER, PAPEX = PTOP + PRISE;
const PS = PRISE / PW;

export function mainRoof(x: number, z: number) {
  const d = Math.abs(z - C);
  const bar = PITCH * Math.min(RE - x, x - RW, HALF + OVER - d);
  const wing = x < RX ? Math.min(WP * (RWG - d), PITCH * (x - RT), RIDGE - EAVE) : 0;
  return EAVE + Math.max(0, bar, wing);
}
export const pavRoof = (d: number) => PAPEX - PS * Math.abs(d);
export const roofAt = (x: number, z: number) => (x > RX && x <= PF && Math.abs(z - C) <= PW ? Math.max(mainRoof(x, z), pavRoof(z - C)) : mainRoof(x, z));

export function roofPlan(old: RoofPlan, base: number): RoofPlan {
  const P = (x: number, d: number, h = mainRoof(x, C + d)): P3 => [x, base + h, C + d];
  const E = HALF + OVER, R = E - RB, faces: P3[][] = [];
  faces.push([P(RE, -E, EAVE), P(RE, E, EAVE), P(RX, R, RIDGE), P(RX, -R, RIDGE)]);
  for (const k of [-1, 1]) {
    faces.push([P(RE, k * E, EAVE), P(RW, k * E, EAVE), P(RX, k * R, RIDGE)]);
    faces.push([P(RW, k * E, EAVE), P(RX, k * R, RIDGE), P(RX, 0, RIDGE), P(RW, k * RWG, EAVE)]);
    faces.push([P(RT, k * RWG, EAVE), P(RW, k * RWG, EAVE), P(RX, 0, RIDGE), P(RT + RB, 0, RIDGE)]);
    const back = (d: number) => RE - (pavRoof(d) - EAVE) / PITCH;
    faces.push([P(PF, k * PW, PTOP), P(PF, 0, PAPEX), P(back(0), 0, PAPEX), P(back(PW), k * PW, PTOP)]);
  }
  faces.push([P(RT, -RWG, EAVE), P(RT, RWG, EAVE), P(RT + RB, 0, RIDGE)]);
  return {
    shape: 'hipped', eave: base + EAVE, top: base + RIDGE, faces, walls: [], flat: [], flatY: base + EAVE, ridges: [], eaves: [], box: old.box,
    heightAt: (x, z) => base + roofAt(x, z),
  };
}

export function wound(r: XZ[]): XZ[] {
  let a = 0;
  for (let i = 0; i < r.length; i++) { const [x0, z0] = r[i], [x1, z1] = r[(i + 1) % r.length]; a += x0 * z1 - x1 * z0; }
  return a > 0 ? [...r].reverse() : r;
}
