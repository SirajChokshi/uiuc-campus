import type { BalconySpec, FacadePanel } from '../../../core/data.ts';
import type { Fix } from './blocks-fix.ts';

const each = <T>(at: number[], f: (along: number, i: number) => T): T[] => at.map(f);
const joined = (n: number, w: number, h: number, sill: number, rows = 1) => ({ windowStyle: 'punched', windowWidth: w, windowHeight: h, sillHeight: sill, groupSize: 1, widthIsGroup: true, muntins: [n, rows] as [number, number] });
const one = (w: number, h: number, sill: number, muntins: [number, number] = [1, 2]) => ({ windowStyle: 'punched', windowWidth: w, windowHeight: h, sillHeight: sill, muntins });

const healey: BalconySpec = { side: 'S', kind: 'loggia', rail: 'solid', railColor: '#7a5450', storeys: [1, 3], depth: 1.6 };

export const BLOCK_FIXES: Record<string, Fix> = {
  'osm:relation/7963484': {
    was: { 'roof.shape': 'gabled', 'roof.variant': 'cross_gabled', parapets: null },
    roof: { shape: 'hipped', height: 3.4 },
    parapets: each([0.2, 0.8], (along) => ({ side: 'S', kind: 'gable', along, width: 12.6, rise: 3, trimColor: '#eeeeea', window: true })),
  },
  'osm:way/1318801410': {
    was: { balconies: 1, panels: null, 'facade.accent.color': '#3d3f41' },
    facade: { accent: null },
    sides: { E: { accent: null, windowStyle: 'paired', groupSize: 2 } },
    panels: [
      { at: [926.5, -575.95], width: 6, material: 'composite_panel', color: '#3d3f41', windowStyle: 'none' },
      { at: [931.25, -571.5], width: 2.6, material: 'composite_panel', color: '#3d3f41' },
    ],
    balconies: [{ at: [926.5, -575.95], kind: 'loggia', width: 4.6, storeys: [1, 3], depth: 1.8, rail: 'bars', railColor: '#2a2c2e', color: '#4a4c4e' }],
  },
  'osm:way/620963184': {
    was: { gables: 1, balconies: 3, parapets: null, 'roof.yaw': -1.571 },
    roof: { shape: 'gabled', height: 3.1, yaw: -1.571, variant: null },
    parapets: each([0.17, 0.5, 0.83], (along) => ({ side: 'N', kind: 'gable', along, width: 4.4, rise: 2.3, trimColor: '#ecebe6' })),
    gables: [{ side: 'N', windowStyle: 'pointed', windowWidth: 1.2, windowHeight: 1.4, sillHeight: -0.3, muntins: [2, 2] }],
    balconies: each([0.17, 0.5, 0.83], (along): BalconySpec => ({ side: 'N', along, width: 4, depth: 1.7, material: 'wood', color: '#a8825a', rail: 'bars', railColor: '#2f6f72' })),
  },
  'osm:way/513186963': {
    was: { balconies: 1 },
    balconies: each([-397.7, -390.25, -382.9, -375.55, -368, -360.15, -352.95, -340.35, -333, -324.95, -317.85, -310.55, -302.75, -295.3], (x): BalconySpec => ({
      at: [x, -589], side: 'S', width: 3.6, depth: 1.2, rail: 'bars', railColor: '#3c3f42', material: 'siding', color: '#d3c8b6' })),
  },
  'osm:way/245375013': {
    was: { 'facade.bays': null, 'facade.windowStyle': 'vertical', panels: null },
    sides: { S: { ...one(1.1, 1.8, 0.8), bays: 1, bayWidth: 6, surround: [] } },
    panels: [{ side: 'S', storeys: [2, 4], along: 0.5, width: 3, ...one(1.1, 1.8, 0.6), bays: 1, surround: [] }],
  },
  'osm:way/595606569': {
    was: { balconies: 1, panels: null, 'facade.bays': 7 },
    facade: { accent: null, spandrelColor: '#7a5450', bayWidth: 4 },
    panels: [{ side: 'S', windowStyle: 'none' },
      ...each([0.3, 0.44, 0.65], (along): FacadePanel => ({ side: 'S', along, width: 1.3, material: 'siding', color: '#7a5450', ...one(0.8, 1.5, 0.9, [1, 1]), bays: 1 }))],
    balconies: [{ ...healey, along: 0.16, width: 5.6 }, { ...healey, along: 0.545, width: 3 }, { ...healey, along: 0.8, width: 5.6 }],
  },
  'osm:way/245487821': {
    was: { balconies: 1, panels: null },
    panels: [{ side: 'E', span: [0.36, 0.64], storeys: [2, 3], ...joined(2, 1.8, 2, 0.1), bays: 2 }],
    balconies: each([0.43, 0.57], (along): BalconySpec => ({ side: 'E', along, width: 3.2, rail: 'bars', railColor: '#3a3633', color: '#b2b4ba' })),
  },
  'osm:way/620963249': {
    was: { panels: 1, balconies: 1, 'facade.windowStyle': 'ribbon' },
    facade: { windowStyle: 'grouped', groupSize: 5, features: ['balconies'], bays: null },
    sides: { S: { ...joined(5, 4.4, 1.5, 0.9), bayWidth: 6, ground: { material: 'brick_charcoal', color: '#55585a', windowStyle: 'none', floors: 1 } } },
    panels: [
      { side: 'S', windowStyle: 'none', storeys: [2, 5] },
      { side: 'S', windowStyle: 'none', storeys: [1, 1], material: 'brick_charcoal', color: '#55585a' },
      { side: 'S', along: 0.16, width: 5.2, ...joined(5, 4.4, 1.6, 0.9, 2), bays: 1, storeys: [2, 5] },
      { side: 'S', along: 0.16, width: 5.2, storeys: [1, 1], material: 'brick_charcoal', color: '#55585a', ...joined(5, 4.4, 1.3, 1, 2), bays: 1 },
      { side: 'S', span: [0.48, 0.8], material: 'composite_panel', color: '#3b3f45', windowStyle: 'none' },
      { side: 'S', span: [0.8, 1], storeys: [2, 5], material: 'composite_panel', color: '#d9dcdf', windowStyle: 'none' },
      { side: 'S', along: 0.755, width: 1.2, storeys: [2, 5], material: 'composite_panel', color: '#3b3f45', ...one(0.8, 0.8, 1.1, [1, 1]), bays: 1 },
    ],
    balconies: [{ side: 'S', kind: 'loggia', along: 0.605, width: 4.4, depth: 1.6, rail: 'bars', railColor: '#8c9196', material: 'concrete', color: '#e8e8e4' }],
  },
  'osm:way/286198548': {
    was: { panels: null, 'facade.material': 'brick_red' },
    facade: { material: 'siding', color: '#d3c6ad', accent: null },
    panels: [{ side: 'S', span: [0, 0.66], heights: [0, 2.6], material: 'brick_brown', color: '#9a7358', windowStyle: 'none' }],
    slope: [6.4, 2.6],
  },
  'osm:way/651220091': {
    was: { balconies: null, parapets: null, panels: null, dormers: null, 'facade.bays': 2 },
    facade: { features: ['window_ac'] },
    parapets: each([0.12, 0.88], (along) => ({ side: 'N', kind: 'gable', along, width: 8.4, rise: 2.6, trimColor: '#f2f0ea' })),
    dormers: [{ side: 'N', along: 0.66, width: 3, windowStyle: 'none' }],
    panels: [{ side: 'N', span: [0.27, 0.73], storeys: [2, 3], ...one(1.4, 1.3, 0.9, [2, 1]), bays: 4 },
      ...each([0.17, 0.83], (along): FacadePanel => ({ side: 'N', along, width: 3, storeys: [2, 3], ...one(1.8, 1.2, 0.9, [2, 1]), bays: 1 }))],
    balconies: [{ side: 'N', kind: 'gallery', span: [0.25, 0.75], storeys: [2, 3], depth: 1.5, rail: 'light', railColor: '#f2f0ea', color: '#f2f0ea' }],
  },
  'osm:relation/20277700': {
    was: { balconies: 3, parts: 6 },
    facade: { accent: null, windowStyle: 'punched', bayWidth: 5.5 },
    balconies: [{ side: 'N', kind: 'loggia', every: 1, width: 4.6, rail: 'bars', railColor: '#86888a' },
      { side: 'W', every: 2, baysWide: 1, span: [0.7, 1] },
      { side: 'E', kind: 'loggia', rail: 'bars', railColor: '#86888a', every: 2, baysWide: 1, width: 3.2 }],
  },
  'osm:way/556865776': { was: { gables: null }, gables: [{ side: 'W', material: 'siding', color: '#dcdedd' }] },
  'osm:way/618856538': {
    was: { panels: null, 'facade.sides.E.windowWidth': 1.3, 'roof.shape': 'flat' },
    roof: { eaves: { depth: 1.2, thickness: 0.3, material: 'paint', color: '#e6e2d8' } },
    panels: [{ side: 'E', along: 0.5, width: 7.4, material: 'limestone', color: '#d8d3c6', windowStyle: 'grouped', groupSize: 4, widthIsGroup: true, windowWidth: 6.6, windowHeight: 1, sillHeight: 1.1, muntins: [1, 1], bays: 1, recessDepth: 0.3 }],
  },
  'osm:way/617012525': { was: { 'roof.shape': 'flat', 'roof.eaves.depth': null }, roof: { eaves: { depth: 0.6, thickness: 0.35, material: 'paint', color: '#efede7' } } },
  'osm:way/245375056': {
    was: { panels: null, 'facade.bays': 4 },
    facade: { ...one(1, 1.45, 0.7), bays: 2, bayWidth: 10 },
    panels: [{ side: 'E', along: 0.5, width: 4.2, storeys: [2, 3], windowStyle: 'paired', windowWidth: 2.6, windowHeight: 1.4, sillHeight: 0.7, groupSize: 2, widthIsGroup: true, muntins: [1, 1], bays: 1, depth: 0.3 }],
  },

  'osm:way/556865779': { was: { 'roof.shape': 'flat', parts: null }, roof: { shape: 'hipped', height: 1.5, overhang: 0.4 } },
  'osm:way/618856534': { was: { 'roof.shape': 'flat', parts: null }, roof: { shape: 'gabled', variant: 'cross_gabled', height: 1.6 } },
  'osm:way/618856550': { was: { 'roof.shape': 'flat', parts: null }, roof: { shape: 'gabled', height: 1.5, yaw: 0 } },
  'osm:way/618856551': { was: { 'roof.shape': 'flat', parts: null }, roof: { shape: 'gabled', variant: 'cross_gabled', height: 1.8 } },
  'osm:way/620401489': { was: { 'roof.shape': 'flat', parts: null }, roof: { shape: 'gabled', height: 1.3, yaw: 1.571, overhang: 0.4 } },
  'osm:way/620401490': { was: { 'roof.shape': 'flat', parts: null }, roof: { shape: 'gabled', height: 1.2, yaw: 1.571, overhang: 0.4 } },
};
