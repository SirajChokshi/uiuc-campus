import type { HOLDS, MOVES } from './table.ts';

export type MoveId = keyof typeof MOVES;
export type HoldId = keyof typeof HOLDS;
export type Id = MoveId | HoldId;

export type Role = 'bin' | 'seat' | 'picnic' | 'lamp' | 'post_lamp' | 'planter' | 'chair' | 'table' | 'aframe' | 'stand' | 'sign' | 'crate' | 'bollard' | 'drum';
export type What = Id | `@${Role}`;

const table = (groups: [What, string][]) => {
  const out = new Map<string, What>();
  for (const [what, names] of groups) for (const n of names.split(' ')) out.set(n, what);
  return out;
};

export const KINDS: ReadonlyMap<string, What> = table([
  ['cone', 'cone traffic_cone road_cone'],
  ['@drum', 'barrel drum'],
  ['traffic_drum', 'construction_barrel traffic_barrel traffic_drum channelizer'],
  ['parasol', 'umbrella parasol patio_umbrella'],
  ['barricade', 'barricade roadblock road_barricade'],
  ['sawhorse', 'sawhorse'],
  ['crowd_barrier', 'crowd_barrier'],
  ['cable_pedestal', 'cable_pedestal telecom_pedestal'],
  ['@post_lamp', 'light_post pedestrian_lamp pathway_lamp garden_light bollard_light pathway_light walkway_lamp'],
  ['sign_post', 'post_sign small_sign yard_sign'],
  ['flex_post', 'delineator flex_post flexpost flexible_post'],

  ['@bin', 'bin trash trash_can trash_bin litter_bin waste_basket waste_bin recycling recycle garbage receptacle ash_urn'],
  ['wheelie_cart', 'cart trash_cart wheelie_bin wheelie garbage_cart tote'],
  ['trash_bags', 'trashbags trash_bags garbage_bags bin_bags'],
  ['cardboard', 'boxes cardboard_boxes cardboard'],
  ['@crate', 'crates crate'],
  ['pallets', 'pallets pallet_stack pallet'],
  ['kegs', 'kegs keg'],
  ['dumpster', 'dumpster waste_disposal skip roll_off'],
  ['dumpster', 'grease grease_bin'],

  ['@chair', 'chair lawn_chair stool adirondack patio_chair folding_chair'],
  ['@table', 'cafe_table patio_set patio_table bistro_set cafe_set bistro table'],
  ['cafe_umbrella', 'patio_set_umbrella umbrella_set'],
  ['@seat', 'bench seat park_bench bus_bench stop_bench'],
  ['@picnic', 'picnic picnic_table'],
  ['patio_heater', 'patio_heater'],
  ['@aframe', 'sandwich_board a_frame aframe sidewalk_sign'],
  ['@stand', 'display_rack display_stand flower_stand produce_stand'],
  ['newsbox', 'newsbox newspaper_box newspaper_boxes news_rack newsrack'],
  ['@planter', 'planter'],
  ['planter_heavy', 'urn'],

  ['sign_post', 'stop_sign yield_sign street_sign speed_sign oneway_sign one_way_sign ped_sign pedestrian_sign crossing_sign bike_sign no_entry_sign bus_stop_sign stop_sign_bus transit_sign signpost'],
  ['sign_post_small', 'no_parking_sign access_sign parking_sign'],
  ['@sign', 'sign'],
  ['sign_panel', 'guide_sign building_sign wayfinding_sign'],
  ['notice_board', 'notice_board info_board information bulletin_board'],
  ['big_sign', 'monument_sign pylon_sign pole_sign billboard'],
  ['parking_meter', 'meter parking_meter'],
  ['pay_station', 'pay_station parking_pay_station'],
  ['mailbox', 'mailbox post_box'],
  ['book_drop', 'book_drop'],
  ['little_library', 'little_library little_free_library'],
  ['give_box', 'give_box'],
  ['grill', 'grill bbq'],
  ['repair_stand', 'bike_repair bike_repair_station bicycle_repair_station bike_fix_station'],
  ['hydrant', 'hydrant fire_hydrant'],
  ['drinking_fountain', 'drinking drinking_fountain drinking_water'],

  ['@lamp', 'lamp street_lamp streetlight street_light light light_pole district_lamp lamp_variant corridor_streetlight lamppost'],
  ['@post_lamp', 'post_lamp path_light lamp_post'],
  ['lamp_low', 'low_lamp garden_light landscape_light bollard_light'],
  ['lamp_street', 'lot_lamp lot_light area_light'],
  ['floodlight', 'floodlight light_mast stadium_light'],
  ['utility_pole', 'utility_pole power_pole telephone_pole pole power_pylon power_line'],
  ['signal_pole', 'signal signal_pole traffic_light traffic_signals pedestrian_signal push_button'],
  ['crossing', 'crossbuck railroad_crossing level_crossing rrfb beacon rail'],
  ['flagpole', 'flagpole siren tower mast clock standard'],

  ['@bollard', 'bollard'],
  ['bike_rack', 'bike_rack bicycle_parking bike_parking bicycle_rack bicycle_rental scooter_rack bike_share'],
  ['fence_steel', 'motorcycle_parking'],
  ['cabinet', 'cabinet street_cabinet utility_box electrical_box signal_cabinet transformer utility'],
  ['charger', 'charger charging_station ev_charger'],
  ['emergency_phone', 'emergency_phone blue_light call_box phone'],
  ['kiosk', 'transit_kiosk transit_display bus_kiosk bus_display vending_machine vending atm'],
  ['wall_service', 'condenser hvac split_ac gas_meter gas_bank electric_meter meter_bank power_box fdc'],

  ['block', 'block barrier jersey jersey_barrier concrete_barrier boulder rock'],
  ['ground', 'manhole tree_grate storm_drain dressing_utility parking_block jet'],
  ['artwork', 'statue sculpture memorial artwork monument art installation mural plaque'],
  ['fountain', 'fountain'],
  ['one_off', 'landmark_prop custom'],
  ['shelter', 'shelter bike_shelter bus_shelter gazebo pavilion pergola'],
  ['gate', 'gate swing_gate lift_gate gate_arm gateway'],
  ['guard_rail', 'guard guardrail guard_rail'],
  ['fence_steel', 'railing handrail patio_rail patio_fence fence_steel'],
  ['wall', 'wall curbwall retaining_wall'],
  ['building', 'building storefront storefront_kit'],
  ['structure', 'pier deck infra construction bridge bridge_wall static'],
  ['court', 'goalpost net'],
  ['tree', 'tree'],
  ['hedge', 'hedge'],
  ['machine', 'vehicle bus truck'],
  ['fixture', 'awning awning_slope awning_round awning_stripe awning_open awning_shed awning_dome awning_striped awning_flat canopy marquee marquee_sign fascia_sign fascia wall_sign blade_sign projecting_sign barber_pole wall_lamp entrance entry portico portal entrance_surround window_bay transom door double_door bulkhead sill blank_bay fascia_band cornice'],
]);

export const DRESSING: ReadonlyMap<string, What> = table([
  ['@seat', 'seat'],
  ['@table', 'table'],
  ['parked_bike', 'bike'],
  ['cask', 'barrel'],
  ['pot_clay', 'potted'],
  ['bike_rack', 'bikes'],
  ['lamp_street', 'post standard festoon lamp_banners'],
]);

export const OWNED: ReadonlyMap<string, What> = table([['cable_pedestal', 'streetlife:pedestal']]);

export const FENCES = new Set(['fence', 'wood', 'chain', 'wall', 'curbwall', 'guard']);
