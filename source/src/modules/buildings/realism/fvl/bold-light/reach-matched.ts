

export interface Pair {
  site: string;
  model: string;
  from?: number;
  beside?: boolean;
}

export const PAIRS: readonly Pair[] = [
  { site: '528-e-green-st', model: 'hero_noodles', from: 11 },
  { site: '528-e-green-st', model: 'hero_chipotle', from: 7 },
];

interface Entry { id: string; extra?: Record<string, unknown> }

const rebuiltFront = (e: Entry) => (typeof e.extra?.showcase === 'string' && /^b_[a-z0-9_]+$/.test(e.extra.showcase)) || e.id.startsWith('sf_show_b_');

export function pairOf(site: string | undefined, e: Entry | undefined, pairs: readonly Pair[] = PAIRS): Pair | undefined {
  if (!site || !e) return undefined;
  return pairs.find((p) => {
    if (p.site !== site || p.model !== e.id) return false;
    if (p.from === undefined) return rebuiltFront(e);
    const rev = e.extra?.revision;
    return typeof rev === 'number' && rev >= p.from;
  });
}


export const RUNS_ON: ReadonlySet<string> = new Set([
  'hero_mia_zas', 'sf_green_600_shawarma_joint', 'hero_legends',
  'sf_show_b_signature_grill_front', 'sf_green_500_moge_tee',
  'sf_show_b_royal_bbq_front',
  'sf_show_b_kajiken_front',
  'sf_show_b_susuru_ramen_front', 'sf_green_600_mid_summer_lounge',
  'hero_noodles', 'hero_chipotle',
  'hero_mcdonalds', 'sf_show_b_campus_mobile_solutions_front',
  'sf_show_awnings_towneplace_canopy', 'sf_green_500_ebisu', 'sf_green_500_caffe_bene',
  'sf_sc_forage_summit_front',
  'sf_show_b_campus_pantry_front', 'sf_show_b_campus_pantry_side', 'sf_green_west_mala_parlor',
  'sf_show_b_jip_bap_north', 'prop_req2_sign_jipbap', 'sf_show_b_paris_super_crepes_front',
  'prop_req2_sign_pho_noodle_station', 'sf_sixth_st_latea', 'prop_req_sign_oozu_ramen',
  'sf_show_b_kung_fu_tea_front', 'sf_show_b_sgd_tofu_and_korean_bbq_front',
  'sf_campustown_evo_cafe', 'sf_sixth_st_red_hair',
]);

const SKINS: ReadonlySet<string> = new Set(['sf_fronts_green_mid_burrito_king']);

export const runsOn = (id: string, spec?: unknown) => RUNS_ON.has(id) || (SKINS.has(id) && !(spec as { wall_cut?: unknown } | undefined)?.wall_cut);
