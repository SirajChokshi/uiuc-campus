import type { WorldManifest } from '../../core/data.ts';
import type { Content, Rect } from './site.ts';
import green from './zones/green/index.ts';
import wrightSixth from './zones/wright-sixth/index.ts';
import downtownChampaign from './zones/downtown-champaign/index.ts';
import neil from './zones/neil/index.ts';
import university from './zones/university/index.ts';
import urbana from './zones/urbana/index.ts';

export const ZONES: { key: string; rects: Rect[]; content: Content; held?: true }[] = [
  { key: 'green', rects: [[-1050, -380, -110, -240]], content: green },
  { key: 'wright-sixth', rects: [[-380, -880, -110, -380], [-380, -240, -110, 250]], content: wrightSixth },
  { key: 'downtown-champaign', rects: [[-1688, -1500, -1050, -880]], content: downtownChampaign, held: true },
  { key: 'neil', rects: [[-1688, -880, -1050, 1150]], content: neil, held: true },
  { key: 'university', rects: [[-1050, -1150, 1050, -880]], content: university, held: true },
  { key: 'urbana', rects: [[1050, -1250, 1636, -380]], content: urbana, held: true },
];

export function onCampus(m: WorldManifest) {
  const o = m.frame?.origin;
  return !m.fixture && !!o && Math.abs(o.lat - 40.1075) < 1e-6 && Math.abs(o.lon + 88.2272) < 1e-6;
}
