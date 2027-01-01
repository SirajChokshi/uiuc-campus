import { held, type Fixture, type Fixtures } from '../fixtures.ts';
import type { Frontage } from '../layout.ts';
import { rebuilt } from './rebuilt.ts';

const ON_DRIVE = [
  'sf_green_600_cracked',
  'sf_green_600_mid_summer_lounge',
  'sf_green_600_mia_zas',
  'sf_green_600_mia_zas_blade',
  'sf_green_600_thai_fusion',
  'sf_green_600_teamoji',
  'sf_green_600_teamoji_blade',
  'sf_green_600_shawarma_joint',
  'sf_green_600_shawarma_joint_blade',
  'sf_campustown_subway',
  'sf_green_600_spoon_house',
  'sf_green_600_panda_express_blade',
  'sf_campustown_digiso',
  'sf_campustown_qdoba',
  'sf_sixth_st_sushi_ichiban',
  'sf_campustown_ten_seconds',
  'sf_campustown_jerusalem_awning',
  'sf_campustown_jerusalem_restaurant',
  'sf_green_400_yummy_future',
  'sf_green_400_dim_sum_house',
  'sf_green_400_jurassic_grill',
  'sf_green_400_sticky_rice',
  'sf_green_400_g_and_r_hair',
  'sf_green_400_rkooa',
  'sf_green_400_sakanaya',
  'sf_green_400_walgreens',
  'sf_awnings_seven07',
  'sf_campustown_evo_cafe',
  'sf_sixth_st_red_hair',
  'sf_sixth_st_ting_tea',
  'sf_sixth_st_asian_taste',
  'sf_fronts_kams_row_papa_johns',
  'sf_fronts_kams_row_brothers',
  'sf_fronts_kams_row_brothers_side',
  'sf_fronts_kams_row_red_lion',
  'prop_front_red_lion_shield',
  'sf_campustown_dominos',
  'sf_green_500_jimmy_johns',
  'sf_green_west_cm_chicken',
  'sf_green_west_lelands_barbershop',
];
const BEYOND: ReadonlySet<string> = new Set([
  'sf_fronts_green_east_tasty_tart',
  'sf_fronts_green_east_tasty_tart_pylon',
  'sf_green_west_cost_cutters',
  'sf_chains_jets_pizza',
  'sf_downtown_1_studio_nails',
  'sf_chains_wingstop',
  'sf_fronts_green_mid_green_street_center_pylon',
  'sf_chains_dunkin',
  'sf_neil_first_cvs_letters',
  'sf_green_west_espresso_royale',
  'sf_sign_hardware_auto',
  'sf_midtown_dd_fish',
  'sf_campustown_fannie_may',
  'sf_awnings_roland_realty',
  'sf_campustown_little_caesars',
  'sf_awnings_wolfram_research',
  'sf_green_west_yeah_bbq',
  'sf_green_400_dixon_graphics',
  'sf_green_west_nicks_paints',
  'sf_downtown_3_dixon_graphics',
  'sf_green_500_ittonken',
  'sf_green_500_pnc_bank',
  'sf_midtown_radio_doctors',
]);
const ADDED: ReadonlySet<string> = new Set([...ON_DRIVE, ...BEYOND]);

export const keptNear = (id: string, lod: number) => lod > 0 && BEYOND.has(id);

export function namedAbove(f: Frontage, L: { list: Fixtures; cost: (fx: Fixture, lod: number) => number } | undefined, lod: number) {
  if (!L) return false;
  const on = (fx: Fixture) => ADDED.has(fx.id) && !fx.kit && !rebuilt(fx.entry) && L.cost(fx, lod) > 0;
  return !!L.list.pins.get(f)?.some((p) => on(p.fx) && held(f, p).slots.includes('fascia')) || !!L.list.kin.get(f)?.some((k) => on(k.fx) && k.slots.includes('fascia'));
}
