import { DORIAN, MAJOR, MINOR, MIXO } from './theory.ts';
import type { Drum, Voice } from './voices.ts';

export type Kit = Partial<Record<Drum, string[]>>;
export interface Keys {
  scale: number[];
  a: string[]; b: string[];
}
export type Groove = {
  name: string;
  bpm: [number, number];
  swing?: number; swing8?: boolean;
  keys: Keys[];
  hold?: number;
  form?: 'club' | 'song' | 'jazz' | 'loop';

  chords: Voice[];
  comp: string[]; compB?: string[];
  how?: 'block' | 'strum' | 'pick' | 'power';
  rootless?: boolean;
  gate?: number; strum?: number;
  chordVel?: number;
  pad?: Voice; padB?: boolean;
  arp?: { v: Voice[]; p: string[]; vel?: number };
  counter?: Voice[];
  stabs?: Voice;

  bass: Voice[]; line: string[]; lineB?: string[]; walk?: 'four' | 'two'; bassVel?: number; bassGate?: number;

  lead: Voice[]; leadB?: Voice[];
  feel: ('sparse' | 'mid' | 'busy' | 'sync' | 'swing' | 'long')[];
  hooky?: boolean; leadVel?: number; double?: boolean; range?: [number, number]; lay?: number;

  kit: Kit; kitB?: Kit;
  fill: 'kit' | 'snare' | 'roll' | 'soft' | 'build' | 'hand';
  rolls?: boolean; crackle?: boolean;
  mix: { gain: number; room: number; tone: number; pump?: number; echo?: number; fb?: number; wow?: number; verb?: number };
};

const k = (scale: number[], a: string[], b: string[] = a): Keys => ({ scale, a, b });

export const GENRES: Record<string, Groove[]> = {
  lofi: [
    { name: 'lofi', bpm: [72, 84], swing: 0.3, form: 'loop',
      keys: [k(MAJOR, ['5M9 4m7 2m9 0M9', '2m9 7:13 0M9 9m9', '0M9 9m7 4m7 5M9', '5M9 3M9 0M9 7sus']), k(DORIAN, ['0m9 5:9 0m9 10M9', '0m9 3M9 8M9 10:13']), k(MINOR, ['0m9 8M9 3M9 10add9', '0m9 5m9 10:9 7b9'])],
      chords: ['rhodes', 'wurli', 'felt'], comp: ['x......x........', 'x.........x.....', 'x.....x.....x...'], compB: ['x.....x...x.....'], strum: 0.03, rootless: true,
      counter: ['flute', 'nylon', 'celesta'], bass: ['sub', 'upright'], line: ['0......0..5.....', '0.........0..a..'],
      lead: ['jazzgtr', 'vibes', 'kalimba'], leadB: ['vibes', 'flute', 'nylon'], feel: ['sparse', 'mid', 'sync'], lay: 0.02, leadVel: 0.55,
      kit: { kickac: ['x......x..x.....', 'x.......x.x.....', 'x......x.x....o.'], snaresoft: ['....x.......x...', '....x.......x..g'], hatsoft: ['x.o.x.o.x.ogx.o.', 'x.xgxo.gx.x.x.og'] }, kitB: { rim: ['.......g......g.'], shaker: ['..o...o...o...o.'] },
      fill: 'soft', crackle: true, mix: { gain: 0.70, room: 0.45, tone: 5500, pump: 0.3, echo: 0.2, wow: 1 } },
    { name: 'chill', bpm: [88, 98], swing: 0.12, form: 'loop',
      keys: [k(MAJOR, ['5M7 7:6 4m7 9m9', '0add9 7 9m7 5M7']), k(MINOR, ['0m9 8M9 3 10add9', '0madd9 10add9 8M7 7m7'])],
      chords: ['glasspad'], chordVel: 0.8, comp: ['x...............'], pad: 'pad', arp: { v: ['pluck', 'kalimba'], p: ['0.1.2.3.1.2.3.2.', '0..2..1.3..2..1.'], vel: 0.6 },
      bass: ['sub'], line: ['0......0..0.....', '0.....0...0.....'], lead: ['whistle', 'celesta', 'fmbell'], feel: ['sparse', 'sync'], hooky: true,
      kit: { kick: ['x......x..x.....'], rim: ['....x.......x...'], snap: ['....o.......x...'], shaker: ['goxogoxogoxogoxo'] }, kitB: { hat: ['..o...o...o...oo'] },
      fill: 'soft', mix: { gain: 0.58, room: 0.7, tone: 8000, pump: 0.45, echo: 0.35, fb: 0.4 } },
    { name: 'jazzhop', bpm: [80, 90], swing: 0.35, form: 'loop',
      keys: [k(MAJOR, ['2m9 7:13 0M9 9:9', '4m7 9:7 2m9 7:13', '5M9 5m6 4m7 9b9']), k(MINOR, ['0m9 5m9 2m7b5 7b9', '0m9 10:9 8M9 7b9'])],
      chords: ['piano', 'rhodes'], comp: ['x..x......x.....', 'x.....x.......x.'], rootless: true, strum: 0.012, gate: 0.8,
      bass: ['upright'], line: ['0.....5.0...3.a.', '0..0...50.....a.'], bassGate: 3,
      lead: ['sax', 'muted', 'vibes'], feel: ['mid', 'swing'], leadVel: 0.55,
      kit: { kickac: ['X.....x...x.....', 'X..x......x...o.'], snare: ['....x..g....x...'], ride: ['x.o.x.o.x.o.x.o.'] }, kitB: { pedal: ['....x.......x...'] },
      fill: 'kit', crackle: true, mix: { gain: 0.74, room: 0.4, tone: 6500, pump: 0.15, echo: 0.1, wow: 0.5 } },
  ],
  synth: [
    { name: 'outrun', bpm: [96, 110], form: 'song',
      keys: [k(MINOR, ['0m 8 3 10', '0m 10 8 10', '0m 8 10 0m', '0m 3 10 5m'], ['8 10 0m 3', '8 10 7m 0m', '5m 8 10 10']), k(MAJOR, ['9m 5 0 7', '5 7 4m 9m'], ['5 7 0 9m'])],
      chords: ['supersaw'], comp: [], compB: ['x.....x...x.....'], chordVel: 0.5, pad: 'pad', arp: { v: ['pluck', 'blip'], p: ['0123210301232103', '0213021302130231', '0.120.120.120.23'], vel: 0.42 },
      bass: ['synthbass'], line: ['0.0.0.0.0.0.0.8.', '0000000080808080', '0.80.80.80.80.80'], bassGate: 1.8,
      lead: ['lead', 'sax'], leadB: ['lead', 'square'], feel: ['mid', 'sparse', 'sync'], double: true,
      kit: { kick: ['x...x...x...x...', 'x.......x.x.....'], snaregated: ['....x.......x...'], hat: ['x.x.x.x.x.x.x.x.', 'xgxgxgxgxgxgxgxg'] }, kitB: { clap: ['....x.......x...'], open: ['..o...o...o...o.'] },
      fill: 'kit', mix: { gain: 0.57, room: 0.8, tone: 10000, pump: 0.3, echo: 0.35, fb: 0.4, verb: 0.3 } },
    { name: 'darksynth', bpm: [108, 122], form: 'club',
      keys: [k(MINOR, ['0m 0m 8 10', '0m 0m 1 0m', '0m 8 0m 7m'], ['8 10 0m 3', '0m 8 5m 7'])],
      chords: ['stab'], comp: ['x.....x.........', 'x..x......x.....'], pad: 'darkpad', padB: false, arp: { v: ['blip'], p: ['0010200100102030', '0201030102010304'], vel: 0.38 },
      bass: ['acid', 'reese'], line: ['0000000080000080', '0.000.000.000.80'], bassGate: 0.9,
      lead: ['square', 'leadgtr'], feel: ['sync', 'long'], hooky: true,
      kit: { kickdeep: ['x...x...x...x...'], snare: ['....x.......x...'], hat: ['..x...x...x..xx.'] }, kitB: { clap: ['....x.......x..o'], open: ['..o...o...o...o.'] },
      fill: 'build', mix: { gain: 0.61, room: 0.6, tone: 10000, pump: 0.45, echo: 0.3 } },
    { name: 'dreamwave', bpm: [84, 96], form: 'song',
      keys: [k(MAJOR, ['0M7 5M7 9m7 7', '5M7 7 4m7 9m7', '0add9 4m7 5M7 7sus']), k(MINOR, ['0m7 8M7 3 10', '0m7 5m7 8M7 10'])],
      chords: ['rhodes', 'fmbell'], comp: ['x.......x.x.....', 'x..x..x...x.....'], pad: 'glasspad',
      bass: ['synthbass', 'sub'], line: ['0...0.0.0...0...', '0.....0.5.......'], lead: ['whistle', 'celesta', 'lead'], feel: ['sparse', 'mid'],
      kit: { kick: ['x......xx.......', 'x.......x.......'], snaregated: ['....x.......x...'], hatsoft: ['x.o.x.o.x.o.x.o.'] }, kitB: { tamb: ['..o...o...o...o.'] },
      fill: 'kit', mix: { gain: 0.61, room: 1, tone: 9000, pump: 0.2, echo: 0.4, fb: 0.45, wow: 0.4 } },
  ],
  house: [
    { name: 'deep', bpm: [118, 124], swing: 0.15, form: 'club',
      keys: [k(DORIAN, ['0m9 0m9 10M9 8M9', '0m9 5:9 0m9 3M9', '2m7 5M9 0m9 0m9']), k(MAJOR, ['2m9 7:9 4m7 9m9', '5M9 4m7 2m9 0M9'])],
      chords: ['stab', 'rhodes'], comp: ['..x..x....x..x..', 'x..x..x...x.....', '...x..x...x...x.'], rootless: true, gate: 1.5, pad: 'pad', padB: true,
      bass: ['organbass', 'sub'], line: ['..0..0....0..80.', '..0...0...0.5...', '0..0..0...0...7.'], bassGate: 2,
      lead: ['marimba', 'whistle', 'pluck'], feel: ['sync', 'sparse'], hooky: true,
      kit: { kick: ['x...x...x...x...'], clap: ['....x.......x...'], open: ['..x...x...x...x.'], shaker: ['goxogoxogoxogoxo'], rim: ['...o......o....g', '..g.....o..o....'] }, kitB: { conga: ['.o....o......o..'], congalo: ['.......o.o.....o'] },
      fill: 'build', mix: { gain: 0.67, room: 0.6, tone: 10000, pump: 0.55, echo: 0.35, fb: 0.4 } },
    { name: 'piano', bpm: [122, 126], swing: 0.08, form: 'club',
      keys: [k(MINOR, ['0m7 8 3 10', '0m 3 10 5'], ['8 10 0m 7m']), k(MAJOR, ['9m7 5 0 7', '5 0 7 9m'])],
      chords: ['piano', 'organ'], comp: ['x..x..x...x..x..', 'x..x..x.x..x..x.'], compB: ['x.xx..x.x..x.x..'], gate: 2, chordVel: 0.65,
      bass: ['organbass', 'synthbass'], line: ['..0...0...0...8.', '..0..00...0..8..'], bassGate: 1.6,
      lead: ['pluck', 'stab'], feel: ['busy', 'sync'], hooky: true, counter: ['strings'],
      kit: { kick: ['X...x...X...x...'], clap: ['....x.......x...'], open: ['..x...x...x...x.'], hat: ['xo.oxo.oxo.oxo.o'] }, kitB: { tamb: ['....x.......x.x.'], ride: ['x.x.x.x.x.x.x.x.'] },
      fill: 'build', mix: { gain: 0.59, room: 0.5, tone: 10000, pump: 0.5, echo: 0.2 } },
    { name: 'disco', bpm: [112, 120], form: 'club',
      keys: [k(MINOR, ['0m7 5m7 10:7 3M7', '8M7 7m7 5m7 7:7']), k(DORIAN, ['0m7 5:9 0m7 5:9'])],
      chords: ['clean'], how: 'strum', comp: ['x.x.x.xxx.x.x.xx', 'x..xx.x.x..xx.xx'], gate: 0.8, chordVel: 0.5, pad: 'strings', padB: true,
      bass: ['bass'], line: ['0.8.0.8.0.8.5.8.', '0..80..80..85.8a'], bassGate: 1.5,
      lead: ['lead', 'brass', 'strings'], feel: ['mid', 'sync'], hooky: true, stabs: 'brass',
      kit: { kick: ['x...x...x...x...'], snare: ['....x.......x...'], open: ['..x...x...x...x.'], hat: ['xo.oxo.oxo.oxo.o'] }, kitB: { tamb: ['o.x.o.x.o.x.o.x.'], conga: ['......x.......xx'] },
      fill: 'kit', mix: { gain: 0.62, room: 0.45, tone: 10000, pump: 0.3, echo: 0.2 } },
  ],
  jazz: [
    { name: 'swing', bpm: [118, 150], swing: 0.65, swing8: true, form: 'jazz',
      keys: [k(MAJOR, ['0M7 9m7 2m7 7:7 4m7 9:7 2m7 7:13', '2m9 7:13 0M9 0:6 5M7 5m6 4m7 9b9', '0:6 0:7 5:7 5:7 0:7 9b9 2m7 7:7'], ['4:7 4:7 9:7 9:7 2:7 2:7 7:7 7:13', '5M7 10:7 0M7 9:7 2m7 7:7 0M7 7:7']),
        k(MINOR, ['0m7 0m7 5m7 5m7 2m7b5 7b9 0m6 7b9', '0m9 5m7 10:9 3M7 8M7 7b9 0m7 7b9'], ['5m7 10:7 3M7 8M7 2m7b5 7b9 0m7 7b9'])],
      chords: ['piano', 'jazzgtr'], comp: ['x.....x.........', '..x.......x.....', '......x.......x.', 'x.........x.....'], rootless: true, gate: 3, chordVel: 0.6,
      bass: ['upright'], line: [], walk: 'four',
      lead: ['sax', 'vibes', 'muted'], leadB: ['piano', 'vibes', 'sax'], feel: ['swing', 'mid'],
      kit: { ride: ['x...x.o.x...x.o.'], pedal: ['....x.......x...'], kicksoft: ['g...g...g...g...'], snaresoft: ['......g.......g.', '..........g.....'] },
      fill: 'kit', mix: { gain: 0.75, room: 0.4, tone: 8000, verb: 0.18 } },
    { name: 'bossa', bpm: [124, 138], form: 'jazz',
      keys: [k(MAJOR, ['0M9 0M9 2:13 2:13 2m7 1:7 0M7 1:7', '0M7 9m7 2m9 7:13 4m7 9:7 2m7 7b9']), k(MINOR, ['0m9 0m9 5m7 5m7 2m7b5 7b9 0m9 7b9', '0m9 5:13 0m9 5:13 8M7 7b9 0m7 7b9'])],
      chords: ['nylon'], comp: ['x..x..x...x..x..', 'x..x..x...x.x...'], strum: 0.012, gate: 2.5, rootless: true, chordVel: 0.8,
      bass: ['upright'], line: ['0.....550.....55', '0.....5.0.....5.'], bassGate: 6,
      lead: ['flute', 'sax', 'muted'], leadB: ['vibes', 'flute'], feel: ['mid', 'sync', 'sparse'],
      kit: { rim: ['x..x..x...x..x..', 'x..x..x...x.x...'], shaker: ['xoooxoooxoooxooo'], kicksoft: ['x..ox..ox..ox..o'] },
      fill: 'soft', mix: { gain: 0.53, room: 0.4, tone: 8500, verb: 0.18 } },
    { name: 'ballad', bpm: [66, 78], swing: 0.6, swing8: true, form: 'jazz',
      keys: [k(MAJOR, ['0M9 9m9 2m9 7:13', '5M9 4m7 9b9 2m9', '4m7 9:7 2m9 7:13']), k(MINOR, ['0m9 5m9 2m7b5 7b9', '0m9 8M9 7b9 0m6'])],
      chords: ['piano', 'rhodes'], comp: ['x.......x.......', 'x...........x...'], strum: 0.05, rootless: true,
      bass: ['upright'], line: [], walk: 'two', lead: ['sax', 'muted'], leadB: ['vibes', 'piano'], feel: ['sparse', 'swing'], leadVel: 0.55,
      kit: { swish: ['....x.......x...'], brush: ['x.......x.......'], pedal: ['....x.......x...'] },
      fill: 'soft', mix: { gain: 0.87, room: 0.65, tone: 7000, verb: 0.25 } },
  ],
  folk: [
    { name: 'strum', bpm: [96, 116], form: 'song',
      keys: [k(MAJOR, ['0 5 0 7', '0 7 9m 5', '9m 5 0 7', '0 4m 5 0'], ['5 0 7 9m', '5 7 0 0', '2m 7 0 9m']), k(MINOR, ['0m 10 8 7'], ['3 10 0m 7'])],
      chords: ['guitar'], how: 'strum', comp: ['x...x.x...x.x.x.', 'x.x.x...x.x.x.x.'], compB: ['x.x.x.x.x.xx.xx.'], strum: 0.012,
      counter: ['accordion', 'strings'], bass: ['upright'], line: ['0.......5.......', '0.......0.5...a.'],
      lead: ['fiddle', 'flute', 'whistle'], feel: ['mid', 'busy'], double: true,
      kit: { kicksoft: ['x.......x.o.....'], brush: ['....x.......x...'], shaker: ['o.x.o.x.o.x.o.x.'] }, kitB: { tamb: ['....x.......x...'], clap: ['....o.......o...'], kickac: ['x.......x.o.....'] },
      fill: 'hand', mix: { gain: 0.69, room: 0.4, tone: 9500 } },
    { name: 'picked', bpm: [76, 92], form: 'song',
      keys: [k(MAJOR, ['0add9 9m7 5add9 7sus', '0 4m 5add9 0', '5add9 0 7 9m7']), k(MINOR, ['0madd9 8add9 3 10add9'])],
      chords: ['guitar', 'nylon'], how: 'pick', comp: ['0.3.2.4.1.3.2.4.', '0.2.4.2.1.3.4.3.'], counter: ['strings'], pad: 'strings', padB: true,
      bass: ['upright'], line: ['0...............', '0.........5.....'], lead: ['whistle', 'fiddle', 'piano'], feel: ['sparse', 'mid'], leadVel: 0.5,
      kit: { shaker: ['..o...o...o...o.'], kicksoft: ['o.......o.......'] }, kitB: { brush: ['....x.......x...'], kicksoft: ['x.......x.o.....'] },
      fill: 'soft', mix: { gain: 0.86, room: 0.6, tone: 9000, verb: 0.25 } },
    { name: 'americana', bpm: [104, 124], swing: 0.25, swing8: true, form: 'song',
      keys: [k(MAJOR, ['0 0 5 0 0 0 7 7', '0 5 7 0'], ['5 5 0 0', '9m 5 0 7']), k(MIXO, ['0 10 5 0', '0 0 10 5'])],
      chords: ['guitar', 'wurli'], how: 'strum', comp: ['x...x.x.x...x.x.'], strum: 0.01, counter: ['organ', 'accordion'], arp: { v: ['clean'], p: ['..1...2...1...3.'], vel: 0.35 },
      bass: ['bass'], line: ['0.......5.....a.', '0...5...0...5.a.'], lead: ['fiddle', 'clean', 'accordion'], feel: ['busy', 'mid'],
      kit: { kickac: ['x.......x.......'], brush: ['o.o.x.o.o.o.x.o.'] }, kitB: { snaresoft: ['....x.......x.g.'], tamb: ['x.o.x.o.x.o.x.o.'] },
      fill: 'hand', mix: { gain: 0.62, room: 0.35, tone: 9500, verb: 0.12 } },
  ],
  hiphop: [
    { name: 'boombap', bpm: [86, 96], swing: 0.28, form: 'loop',
      keys: [k(MINOR, ['0m7 8M7 5m7 7:7', '0m9 0m9 8M7 7:7', '0m7 10 8M7 7m7']), k(MAJOR, ['5M9 4m7 2m9 0M9'])],
      chords: ['piano', 'wurli'], comp: ['x.........x.....', 'x......x..x.....'], gate: 5, stabs: 'brass', counter: ['strings'],
      bass: ['bass', 'upright'], line: ['0......0..0....a', '0.0.......0..5..'], bassGate: 4,
      lead: ['vibes', 'flute', 'sax', 'jazzgtr'], feel: ['sync', 'sparse', 'mid'], hooky: true, leadVel: 0.55,
      kit: { kickac: ['X......X..x.....', 'X.x.......x..x..', 'X......xo.X....x'], snare: ['....X.......X...', '....X..g....X..g'], hat: ['x.o.x.o.x.o.x.o.', 'x.xgx.x.x.xgx.x.'] }, kitB: { open: ['..............o.'], shaker: ['go.ogo.ogo.ogo.o'] },
      fill: 'snare', crackle: true, mix: { gain: 0.65, room: 0.3, tone: 9000, pump: 0.2, verb: 0.1 } },
    { name: 'trap', bpm: [136, 148], hold: 2, form: 'loop',
      keys: [k(MINOR, ['0madd9 8 5m 7', '0m 0m 1 0m', '8 7 0m 0m'])],
      chords: ['darkpad', 'choir'], comp: ['x...............'], chordVel: 0.75, arp: { v: ['fmbell', 'harp', 'stacc'], p: ['0..1..2...1..3..', '0.2.1.2.0.3.1.2.', '3..2..1.0..1....'], vel: 0.65 },
      bass: ['b808'], line: ['0.........0.....', '0......0.....8..', '..........0..0.0', '0.............7.'], bassVel: 1,
      lead: ['flute', 'celesta', 'whistle'], feel: ['sparse', 'sync'], hooky: true, range: [72, 84],
      kit: { kickdeep: ['x.........x.....', 'x......x........'], snaretrap: ['........X.......'], clap: ['........o.......'], hat: ['x.x.x.x.x.x.x.x.', 'x.xxx.x.x.x.xxx.'] }, kitB: { open: ['......o.........'], rim: ['...o..........o.'] },
      fill: 'roll', rolls: true, mix: { gain: 0.53, room: 0.6, tone: 10000, echo: 0.3, fb: 0.35 } },
    { name: 'westside', bpm: [94, 102], swing: 0.2, form: 'loop',
      keys: [k(DORIAN, ['0m9 0m9 5:9 5:9', '0m7 5:9']), k(MINOR, ['0m7 3M7 5m7 7m7', '8M7 10 0m7 0m7'])],
      chords: ['rhodes', 'wurli'], comp: ['x..x......x.....', '..x..x....x..x..'], gate: 2, pad: 'strings', padB: true, arp: { v: ['clean'], p: ['..1..1....1..2.1'], vel: 0.35 },
      bass: ['synthbass', 'sub'], line: ['0..0..80..0..75.', '0......08.0...a.'], bassGate: 3,
      lead: ['whistle', 'square'], feel: ['sparse', 'long', 'mid'], hooky: true, range: [76, 88], leadVel: 0.5,
      kit: { kick: ['X......x..x.....', 'X..x....o.X.....'], clap: ['....X.......X...'], snare: ['....o.......o...'], hat: ['xoxoxoxoxoxoxoxo'] }, kitB: { cowbell: ['..........o.....'], open: ['.......o........'] },
      fill: 'snare', mix: { gain: 0.65, room: 0.35, tone: 9500, echo: 0.2, verb: 0.12 } },
  ],
  rock: [
    { name: 'garage', bpm: [124, 146], form: 'song',
      keys: [k(MIXO, ['0 10 5 0', '0 0 10 5'], ['5 7 0 10', '10 5 0 7']), k(MINOR, ['0m 8 10 0m', '0m 3 10 5m'], ['8 10 0m 0m', '3 10 8 10'])],
      chords: ['crunch'], how: 'power', comp: ['c.cc.c.cc.cc.c.c', 'x.....c.c.c.c...'], compB: ['x.x.x.x.x.x.x.x.', 'x..x..x.x.x.x...'],
      bass: ['bass'], line: ['0.0.0.0.0.0.0.0.'], lineB: ['0.0.0.0.0.0.5.8.'],
      lead: ['leadgtr', 'organ'], feel: ['mid', 'busy', 'sync'], hooky: true,
      kit: { kickac: ['X.....x.x.......', 'X.......x.x.....'], snare: ['....X.......X...'], hat: ['x.x.x.x.x.x.x.x.'] }, kitB: { ride: ['x.x.x.x.x.x.x.x.'], tamb: ['x...x...x...x...'] },
      fill: 'kit', mix: { gain: 0.60, room: 0.3, tone: 10000, echo: 0.1, verb: 0.1 } },
    { name: 'indie', bpm: [108, 126], form: 'song',
      keys: [k(MAJOR, ['0add9 9m7 5add9 7sus', '4m7 5add9 0add9 7', '5M7 0 7 9m7'], ['5add9 7 9m7 0', '0 7 5add9 5add9'])],
      chords: ['clean'], how: 'strum', comp: ['x..x..x...x.x...', 'x.x...x.x.x...x.'], compB: ['x.x.x.x.x.x.x.x.'], strum: 0.008, gate: 2.5,
      arp: { v: ['clean', 'pluck'], p: ['0.2.1.3.0.2.1.3.', '3.2.3.1.3.2.3.0.'], vel: 0.4 }, pad: 'organ', padB: true,
      bass: ['bass'], line: ['0...0.0.0...5...', '0.0...00..0.3.a.'], lead: ['leadgtr', 'whistle', 'clean'], leadB: ['leadgtr', 'square'], feel: ['mid', 'sync'],
      kit: { kickac: ['x.....x.x.x.....', 'x..x....x.x.....'], snare: ['....x.......x..g'], hat: ['xoxoxoxoxoxoxoxo'] }, kitB: { open: ['x.x.x.x.x.x.x.x.'] },
      fill: 'kit', mix: { gain: 0.56, room: 0.5, tone: 9000, echo: 0.3, fb: 0.35, verb: 0.2 } },
    { name: 'anthem', bpm: [112, 124], form: 'song',
      keys: [k(MAJOR, ['0 7 9m 5', '9m 5 0 7'], ['5 0 7 9m', '5 7 9m 0']), k(MINOR, ['0m 10 8 10'], ['8 3 10 0m'])],
      chords: ['piano'], comp: ['x...x...x.x.x...', 'x.x.x.x.x.x.x.x.'], compB: ['x..x..x.x...x.x.'], counter: ['glock'], stabs: 'crunch', pad: 'strings', padB: true,
      bass: ['bass'], line: ['0...0...0...0...'], lineB: ['0.0.0.0.0.0.0.0.'], lead: ['sax', 'brass', 'leadgtr'], feel: ['mid', 'sparse'], double: true,
      kit: { kickac: ['x.......x.x.....'], snaregated: ['....x.......x...'], hat: ['x.o.x.o.x.o.x.o.'] }, kitB: { tamb: ['o.x.o.x.o.x.o.x.'] },
      fill: 'kit', mix: { gain: 0.52, room: 0.7, tone: 9000, echo: 0.15, verb: 0.25 } },
  ],
};
