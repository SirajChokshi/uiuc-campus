import type { Segment } from './types.ts';
import { segment as nc_east } from './seg/nc-east.ts';
import { segment as nc_hall } from './seg/nc-hall.ts';
import { segment as nc_mid } from './seg/nc-mid.ts';
import { segment as nc_west } from './seg/nc-west.ts';
import { segment as nc_arch } from './seg/nc-arch.ts';
import { segment as nc_wright } from './seg/nc-wright.ts';
import { segment as nc_mseb } from './seg/nc-mseb.ts';
import { segment as nc_loomis } from './seg/nc-loomis.ts';
import { segment as nc_goodwin } from './seg/nc-goodwin.ts';
import { segment as nc_gregory } from './seg/nc-gregory.ts';
import { segment as nc_lincoln } from './seg/nc-lincoln.ts';
import { segment as ct_sixth } from './seg/ct-sixth.ts';
import { segment as ct_third } from './seg/ct-third.ts';
import { segment as ct_cycle } from './seg/ct-cycle.ts';
import { segment as ct_stone } from './seg/ct-stone.ts';
import { segment as ct_basin } from './seg/ct-basin.ts';
import { segment as ct_white } from './seg/ct-white.ts';
import { segment as ct_north } from './seg/ct-north.ts';
import { segment as ub_lincoln } from './seg/ub-lincoln.ts';
import { segment as ub_busey } from './seg/ub-busey.ts';
import { segment as ub_coler } from './seg/ub-coler.ts';
import { segment as ub_mccullough } from './seg/ub-mccullough.ts';
import { segment as ub_race } from './seg/ub-race.ts';
import { segment as ub_rail } from './seg/ub-rail.ts';
import { segment as nb_univ } from './seg/nb-univ.ts';
import { segment as nb_mid } from './seg/nb-mid.ts';
import { segment as nb_north } from './seg/nb-north.ts';

export const REGISTRY: Record<string, Segment> = {
  'nc-east': nc_east,
  'nc-hall': nc_hall,
  'nc-mid': nc_mid,
  'nc-west': nc_west,
  'nc-arch': nc_arch,
  'nc-wright': nc_wright,
  'nc-mseb': nc_mseb,
  'nc-loomis': nc_loomis,
  'nc-goodwin': nc_goodwin,
  'nc-gregory': nc_gregory,
  'nc-lincoln': nc_lincoln,
  'ct-sixth': ct_sixth,
  'ct-third': ct_third,
  'ct-cycle': ct_cycle,
  'ct-stone': ct_stone,
  'ct-basin': ct_basin,
  'ct-white': ct_white,
  'ct-north': ct_north,
  'ub-lincoln': ub_lincoln,
  'ub-busey': ub_busey,
  'ub-coler': ub_coler,
  'ub-mccullough': ub_mccullough,
  'ub-race': ub_race,
  'ub-rail': ub_rail,
  'nb-univ': nb_univ,
  'nb-mid': nb_mid,
  'nb-north': nb_north,
};
