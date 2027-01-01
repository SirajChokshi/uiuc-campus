
import type { Fix } from './walkin-dh-fix.ts';

export const fixes: Record<string, Fix> = {
  int_scratching_post: { shift: -0.54, exits: {
    x0: { outY: 4.17, inY: 4.17 },
  } },
  int_wassaja: { shift: -0.16, exits: {
    x0: { outY: 4.61, inY: 4.6 },
    x1: { outY: 4.58, inY: 4.6 },
  } },
  int_loomis: { shift: -0.21, exits: {
    x0: { side: 'out', outY: -0.84, inY: -0.66 },
    x1: { side: 'out', outY: -1.22, inY: -0.66, landing: 1.0 },
    x2: { outY: -0.66, inY: -0.66 },
    x3: { outY: -0.66, inY: -0.66 },
  } },
  int_orpheum: { shift: -0.52 },
  int_transportation: { shift: -0.215 },
  int_yeh: { shift: 0.19 },
  int_red_lion: { shift: 0.1, exits: {
    x0: { inY: 0.4, outY: 0.4 },
  } },
  int_ncsa: { shift: -1.07 },
  int_pour_bros: { shift: -0.69, exits: {
    x0: { inY: 5.22, outY: 5.22 },
    x1: { side: 'in', inY: 5.22, outY: 5.49, landing: 1.1 },
  } },
  int_here: { shift: -0.22 },
  int_crce: { shift: 0.12 },
  int_art_design: { shift: -0.32 },
  int_gslis: { shift: 0.12, exits: {
    x1: { outY: 5.5, inY: 5.52 },
    x2: { outY: 5.54, inY: 5.52 },
  } },
  int_engineering_hall: { shift: 0.045, exits: {
    x_north: { side: 'in', outY: -0.5, inY: -0.595 },
  } },
  int_architecture: { shift: 0, exits: {
    main: { outY: 8.44, inY: 8.44 },
  } },
  int_movoc_china_malatang: { shift: 0, exits: {
    x0: { outY: -0.66, inY: -0.66 },
  } },
  int_ike_dining: { shift: 0, exits: {
    x0: { outY: 5.24, inY: 5.24 },
    x1: { outY: 5.24, inY: 5.24 },
    x2: { outY: 5.24, inY: 5.24 },
    x3: { outY: 5.24, inY: 5.24 },
    x4: { outY: 5.24, inY: 5.24 },
    x5: { outY: 5.24, inY: 5.24 },
  } },
  int_buell: { shift: 0, exits: {
    x0: { outY: 8.53, inY: 8.6 },
    x1: { side: 'out', outY: 8.46, inY: 8.6, landing: 1.0 },
    x2: { side: 'in', outY: 8.92, inY: 8.6, landing: 1.0 },
  } },
  int_mse: { shift: 0, exits: {
    x0: { inY: -0.14 },
    x3: { side: 'out', inY: -0.14, landing: 0.3 },
  } },
  int_natural_history: { shift: 0, exits: {
    west: { inY: 1.24, outY: 1.24 },
    north: { inY: 1.67, outY: 1.67 },
    southwest: { inY: 1.07, outY: 1.07 },
    southeast: { inY: 1.07, outY: 1.07 },
    east_accessible: { inY: -0.13, outY: -0.13 },
  } },
  int_gregory_hall: { shift: 0 },
  int_jimmy_johns: { shift: 0, exits: {
    x0: { side: 'out', outY: 0.23, inY: 0.37, landing: 0.4 },
  } },
  int_siebel_design: { shift: 0, exits: {
    x2: { side: 'out', inY: 6.68, outY: 6.55, landing: 1.0 },
  } },
  int_hub: { shift: 0 },
  int_cpl: { shift: 0 },
  int_sc_629_e_green_st: { shift: 0, exits: {
    stair_door: { side: 'out', inY: 0.45, outY: 0.3, landing: 0.62 },
  } },
  int_sc_605_south_fifth_st: { shift: 0, exits: {
    main: { inY: -1.05, outY: -1.03 },
  } },
  int_talbot: { shift: 0, exits: {
    x0: { outY: -1.1, inY: -1.1 },
    entry_bardeen: { outY: -0.2, inY: -0.2 },
    entry_access: { outY: -0.2, inY: -0.2 },
    entry_wright: { side: 'in', outY: -0.104, inY: -0.2 },
  } },
  int_ceeb: { shift: 0, exits: {
    x0: { side: 'in', outY: 1.74, inY: 1.4, landing: 1.2 },
  } },
  int_everitt: { shift: 0, exits: {
    x_west: { outY: 0.4, inY: 0.4 },
    x_east: { outY: 0.4, inY: 0.4 },
  } },
  int_eceb: { shift: 0, exits: {
    southeast: { outY: 3.3, inY: 3.3 },
  } },
  int_newmark: { shift: 0.33, exits: {
    x0: { outY: 2.63, inY: 2.63 },
    x2: { side: 'in', outY: 2.3, inY: 2.63, landing: 1.0 },
  } },
  int_dcl: { shift: 0, exits: {
    east: { side: 'in', outY: 1.647, inY: 1.4, landing: 1 },
  } },
  int_huff: { shift: 0, exits: {
    x3: { side: 'out', outY: 7.48, inY: 7.6, landing: 0.3 },
  } },
  int_terminal: { shift: 0, exits: {
    x0: { inY: 3.4, outY: 3.29, side: 'out' },
    x1: { inY: 3.4, outY: 3.2, side: 'out', landing: 0.4 },
    x2: { inY: 3.4, outY: 3.48 },
    x3: { inY: 3.4, outY: 3.38 },
    x4: { inY: 3.4, outY: 3.46 },
    x5: { inY: 3.48, outY: 3.56 },
  } },
  int_ihotel: { shift: 0, exits: {
    x0: { inY: 13.3, outY: 13.34 },
    x1: { side: 'in', inY: 13.3, outY: 13.43, landing: 0.4 },
    x2: { inY: 13.3, outY: 13.36 },
    x3: { inY: 13.3, outY: 13.4 },
    x4: { side: 'out', inY: 13.3, outY: 13.1, landing: 1.4 },
  } },
  int_wymer: { shift: 0, exits: {
    x0: { inY: 6.72, outY: 6.72 },
    x1: { inY: 6.72, outY: 6.72 },
    x2: { inY: 6.72, outY: 6.72 },
    x3: { inY: 6.72, outY: 6.72 },
  } },
  int_par_dining: { shift: 0, exits: {
    x0: { inY: 9.86, outY: 9.86 },
  } },
  int_newman: { shift: 0, exits: {
    chalmers: { side: 'in', outY: 3.73, inY: 4.08, landing: 0.6 },
    sixth: { side: 'in', outY: 3.66, inY: 4.08, landing: 0.3 },
  } },
  int_bif: { shift: 0, exits: {
    x1: { side: 'in', outY: 6.49, inY: 6.61, landing: 0.3 },
  } },
  int_turner: { shift: 0.895, exits: {
    x0: { outY: 7.345, inY: 7.345 },
    x1: { side: 'out', landing: 1.0 },
  } },
  int_nugent: { shift: 0, exits: {
    x0: { outY: 4.263, inY: 4.35 },
    x1: { outY: 4.251, inY: 4.35 },
    x3: { side: 'out', landing: 0.6 },
    x4: { side: 'out', outY: 4.218, inY: 4.35, landing: 0.7 },
  } },
  int_sc_asian_american_cultural_center: { shift: 0, exits: {
    back: { side: 'out' },
  } },
  int_sc_the_rive_champaign: { shift: 0, exits: {
    lobby: { outY: -0.1, inY: -0.1 },
  } },
};

export const spared: readonly string[] = ['int_gslis:x0', 'int_cpl:x0', 'int_mse:x1', 'int_mse:x2'];
export const sparedPrefix = 'int_sc_';
