import * as M from './machines.ts';
import type { Mdl } from './model.ts';
import * as Y from './yard.ts';

export interface Thing {
  w: number; d: number; h: number; cz?: number;
  solid?: [number, number];
  build: (m: Mdl) => void;
  tall?: boolean;
}

export const THINGS: Record<string, Thing> = {
  digger: { w: 3.6, d: 8, h: 3.2, build: (m) => M.excavator(m) },
  digger2: { w: 5.4, d: 9, h: 3.2, cz: -0.5, solid: [1.2, 4.6], build: (m) => M.excavator(m, 0xe8821a, 1) },
  skid: { w: 1.9, d: 3.4, h: 2, cz: 0.2, build: (m) => M.skidSteer(m) },
  skid2: { w: 1.9, d: 3.4, h: 2, cz: 0.2, build: (m) => M.skidSteer(m, 0xe0a21c, 0x3a3c3e) },
  tele: { w: 2.6, d: 8.6, h: 2.6, solid: [1.6, 5.4], build: M.telehandler },
  boom: { w: 2.5, d: 8, h: 2, cz: -0.2, solid: [2.2, 3.6], build: (m) => M.boomLift(m, 0.7), tall: true },
  scissor: { w: 1.3, d: 3, h: 2, build: (m) => M.scissorLift(m, 4) },
  crane: { w: 7.6, d: 11.2, h: 3, cz: -0.6, solid: [-0.6, 11], build: M.mobileCrane, tall: true },
  trailer: { w: 12.8, d: 5.9, h: 3.5, cz: -1.0, solid: [0, 3.6], build: (m) => Y.trailer(m) },
  trailer2: { w: 12.8, d: 5.9, h: 6.3, cz: -1.0, solid: [0, 3.6], build: (m) => Y.trailer(m, 2), tall: true },
  wc2: { w: 2.5, d: 1.4, h: 2.3, build: (m) => Y.toilets(m, 2) },
  wc3: { w: 3.8, d: 1.4, h: 2.3, build: (m) => Y.toilets(m, 3) },
  bin: { w: 2.7, d: 6.8, h: 2, build: (m) => Y.rolloff(m) },
  bin2: { w: 2.7, d: 6.8, h: 2, build: (m) => Y.rolloff(m, 0x2a4c86) },
  bin3: { w: 2.7, d: 6.8, h: 2, build: (m) => Y.rolloff(m, 0x9a3424) },
  box: { w: 6.2, d: 2.5, h: 2.6, build: (m) => Y.container(m) },
  lumber: { w: 5.4, d: 2.5, h: 1.8, build: (m) => Y.lumber(m, 0) },
  lumber2: { w: 5.4, d: 2.5, h: 1.8, build: (m) => Y.lumber(m, 1) },
  rebar: { w: 6.6, d: 1.8, h: 0.5, build: Y.rebar },
  beams: { w: 7.3, d: 2.2, h: 1.2, build: Y.beams },
  pipes: { w: 2.6, d: 3.8, h: 2, build: Y.pipes },
  forms: { w: 2.8, d: 1.4, h: 0.9, build: Y.forms },
  pal0: { w: 5.6, d: 2.4, h: 1.2, build: (m) => Y.palletGroup(m, 0) },
  pal1: { w: 5.6, d: 2.4, h: 1.2, build: (m) => Y.palletGroup(m, 1) },
  pal2: { w: 5.6, d: 2.4, h: 1.2, build: (m) => Y.palletGroup(m, 2) },
  pal3: { w: 5.6, d: 2.4, h: 1.2, build: (m) => Y.palletGroup(m, 3) },
  tool: { w: 1.6, d: 0.9, h: 0.9, build: Y.jobBox },
  spool: { w: 0.9, d: 1.5, h: 1.5, build: Y.spool },
  light: { w: 2.4, d: 3.2, h: 1.6, build: Y.lightTower },
  mess0: { w: 2.4, d: 2.2, h: 0, build: (m) => Y.clutter(m, 0) },
  mess1: { w: 2.4, d: 2.2, h: 0, build: (m) => Y.clutter(m, 1) },
  mess2: { w: 2.4, d: 2.2, h: 0, build: (m) => Y.clutter(m, 2) },
};
