import type { XZ } from '../../../../core/data.ts';
import type { Form } from './stones.ts';

export interface Round { at: XZ; r: number; inner: number; aisles?: number[] }
export interface Askew { at: XZ; r: number; dir: XZ }

export interface Survey {
  row: number; plot: number;
  fill: number;
  forms: [Form, number][];
  rounds?: Round[];
  askew?: Askew[];
  bare?: XZ[][];
  thin?: { z: number; k: number }[];
}

const VICTORIAN: [Form, number][] = [['tablet', 24], ['gable', 10], ['upright', 20], ['companion', 9], ['slant', 12], ['marker', 15], ['obelisk', 3.4], ['pedestal', 3], ['column', 2]];
export const PLAIN: Survey = { row: 4, plot: 1.9, fill: 0.45, forms: VICTORIAN };
const box = (x0: number, z0: number, x1: number, z1: number): XZ[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

export const KNOWN: Record<string, Survey> = {
  'osm:way/24986058': {
    row: 3.9, plot: 1.9, fill: 0.5, forms: VICTORIAN,
    rounds: [{ at: [146.4, 960.3], r: 61, inner: 16 }, { at: [144, 841.5], r: 61, inner: 13, aisles: [225, 315] }],
    bare: [box(-285, 789, -152, 849), [[215, 765], [325, 765], [325, 830], [312, 812], [290, 798], [250, 798], [215, 782]], box(-330, 1024, 325, 1040), [[24, 765], [112, 765], [90, 830], [86, 846], [24, 846]]],
  },
  'osm:way/138038569': {
    row: 4, plot: 1.9, fill: 0.48, forms: VICTORIAN,
    askew: [{ at: [-412, 938.8], r: 37, dir: [57.5, 51.5] }],
    bare: [[[-525, 830], [-320, 830], [-320, 852], [-400, 862], [-455, 898], [-520, 845]]],
  },
  'osm:way/34053110': {
    row: 4, plot: 1.8, fill: 0.55,
    forms: [['tablet', 12], ['gable', 6], ['upright', 30], ['companion', 16], ['slant', 13], ['marker', 18], ['obelisk', 1.2], ['pedestal', 1.6], ['column', 0.8], ['cross', 2]],
    bare: [box(-1530, 1847, -1360, 1920), box(-1430, 1820, -1360, 1850)],
    thin: [{ z: 1790, k: 0.5 }],
  },
};
