export type Stage =
  | 'none'
  | 'earth'
  | 'foundation'
  | 'concrete'
  | 'steel'
  | 'wood'
  | 'finish'
  | 'renew';

export interface Fact {
  stage: Stage;
  title?: string;
  line?: string;
  crew?: string;
  floors?: number;
  storey?: number;
  campus?: boolean;
  screen?: number;
  size?: [number, number];
  toward?: [number, number];
  crane?: 'tower' | 'mobile' | 'none';
  scaffold?: boolean;
  hoarding?: boolean;
  cleared?: boolean;
  topped?: boolean;
  room?: number;
  yard?: [number, number, number, number];
  canopy?: [number, number, number, number];
  corner?: [number, number];
  gate?: [number, number];
  paving?: [number, number];
}

const none = (line: string): Fact => ({ stage: 'none', line });

export const FACTS: Record<string, Fact> = {

  'osm:way/1540774732': { stage: 'concrete', title: 'HUB CHAMPAIGN', line: 'Green Street · Opening 2028', crew: 'Core Spaces · Power Construction', floors: 11, storey: 3.25, crane: 'tower', screen: 0x22262b, toward: [1, -1], hoarding: true, cleared: true, room: 16 },

  'osm:way/1206979600': { stage: 'steel', title: 'THE NEW ILLINI HALL', line: 'Mathematics, Statistics & Data Science · 2027', crew: 'Berglund Construction · Williams Brothers', floors: 6, storey: 5.2, campus: true, crane: 'tower', hoarding: true, toward: [1, -1], cleared: true, room: 11, gate: [-196, -188], canopy: [-157, -236, -150, -194] },
  'osm:way/1266568183': { stage: 'wood', title: 'MOSAIC', line: '401 S Wright Street · Opening August 2027', crew: 'Wells and Wells Construction', floors: 5, storey: 3.15, screen: 0x2a353c, cleared: true, topped: true, room: 6, corner: [1, 1], toward: [1, 1] },
  'osm:way/1416626645': { stage: 'finish', title: 'ILLINOIS EXTENSION CENTER', line: 'Doris Kelley Christopher · Opening 2027', crew: 'Broeren Russo Builders', floors: 1, storey: 5.6, campus: true, size: [84, 50], toward: [1, -0.4], paving: [0.3, 1] },
  'osm:way/1206979601': { stage: 'renew', title: 'ALTGELD HALL RENOVATION', line: 'Interior renovation through 2028', crew: 'Williams Brothers Construction', campus: true, yard: [-134, -212, -112, -172] },
  'osm:way/1206979602': { stage: 'renew', title: 'ARCHIVES & SPECIAL COLLECTIONS', line: 'Under construction · Opening 2028', crew: 'Williams Brothers Construction', campus: true },
  'osm:way/1431224329': { stage: 'renew', title: 'BROMLEY COMMONS', line: 'Opening Fall 2027', crew: 'Broeren Russo Builders', screen: 0x2c4a3a, scaffold: true },
  'osm:way/1557923201': { stage: 'foundation', cleared: true },
  'osm:way/1554262088': { stage: 'earth' },
  'osm:way/1547355272': none('1st & Springfield opened in 2026'),
  'osm:way/1313546302': none('Part of 60 E Green, opened in 2026'),
  'osm:way/720554300': none('Parking lot finished before 2025'),
  'osm:way/614498731': none('Long-idle lot'),
  'osm:way/920890044': none('Long-idle lot'),
};
