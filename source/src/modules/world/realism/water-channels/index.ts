
import type { Channel } from '../water-channel-api.ts';
import '../../creek/known.ts';
import nc_east from './nc-east.ts';
import nc_hall from './nc-hall.ts';
import nc_mid from './nc-mid.ts';
import nc_west from './nc-west.ts';
import nc_arch from './nc-arch.ts';
import nc_wright from './nc-wright.ts';
import nc_mseb from './nc-mseb.ts';
import nc_loomis from './nc-loomis.ts';
import nc_goodwin from './nc-goodwin.ts';
import nc_gregory from './nc-gregory.ts';
import nc_lincoln from './nc-lincoln.ts';
import ct_sixth from './ct-sixth.ts';
import ct_third from './ct-third.ts';
import ct_cycle from './ct-cycle.ts';
import ct_stone from './ct-stone.ts';
import ct_basin from './ct-basin.ts';
import ct_white from './ct-white.ts';
import ct_north from './ct-north.ts';
import ub_lincoln from './ub-lincoln.ts';
import ub_busey from './ub-busey.ts';
import ub_coler from './ub-coler.ts';
import ub_mccullough from './ub-mccullough.ts';
import ub_race from './ub-race.ts';
import ub_rail from './ub-rail.ts';
import nb_univ from './nb-univ.ts';
import nb_mid from './nb-mid.ts';
import nb_north from './nb-north.ts';

export type { Channel, ChannelKind, Edge, Station, Step, XZ } from '../water-channel-api.ts';

export const CHANNELS: readonly Channel[] = [
  ...nc_east,
  ...nc_hall,
  ...nc_mid,
  ...nc_west,
  ...nc_arch,
  ...nc_wright,
  ...nc_mseb,
  ...nc_loomis,
  ...nc_goodwin,
  ...nc_gregory,
  ...nc_lincoln,
  ...ct_sixth,
  ...ct_third,
  ...ct_cycle,
  ...ct_stone,
  ...ct_basin,
  ...ct_white,
  ...ct_north,
  ...ub_lincoln,
  ...ub_busey,
  ...ub_coler,
  ...ub_mccullough,
  ...ub_race,
  ...ub_rail,
  ...nb_univ,
  ...nb_mid,
  ...nb_north,
];
