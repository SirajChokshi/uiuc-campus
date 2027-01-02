import { BAND_TOWER_PROPS, type PinnedProp } from './band-tower-approach.ts';
import { addKnown } from './known/_found.ts';
import type { Prop, XZ } from '../../core/data.ts';
import type { Known } from './grounds.ts';
import { CAGE_GROUNDS } from './realism/trails-cages-known.ts';
import { NCSA_FENCES, NCSA_GROUND } from './ncsa-grounds.ts';

export const KNOWN_GROUNDS: Known[] = [
  { building: 'osm:way/559791915', at: [-1294.5, 568.5], ground: [{ surface: 'concrete', border: 0, polygon: [[-1299.3, 570.7], [-1290.55, 570.6], [-1290.55, 565.6], [-1295, 565.6], [-1298.8, 568.4]] }] },
  ...NCSA_GROUND,
  { building: 'osm:way/513186963', at: [-360.15, -587], door: [-361.5, -588.7], ground: [{ surface: 'concrete', border: 0, polygon: [[-363.2, -589.6], [-357.1, -589.6], [-357.1, -584.5], [-363.2, -584.5]] }] },
  { prop: 'osm:node/1579076639', at: [-859.5, 912.6], ground: [{ surface: 'brick', border: 0.6, polygon: [[-863.8, 907.9], [-855.9, 907.9], [-855.9, 916.2], [-863.8, 916.2]] }] },
  { prop: 'osm:node/8355855651', at: [-539.2, 809.3], ground: [{ surface: 'concrete', border: 0.6, polygon: [[-542.4, 805.4], [-535.2, 805.4], [-535.2, 813.2], [-542.4, 813.2]] }] },
  { building: 'osm:way/139208788', at: [-1581.4, -393], ground: [{ surface: 'concrete', border: 0, polygon: [[-1592.5, -396.6], [-1577.8, -396.6], [-1577.8, -389.6], [-1592.5, -389.6]] }] },
  ...CAGE_GROUNDS,
  { building: 'osm:way/137475383', at: [10.1, 740], ground: [
    { surface: 'concrete', path: [[2.1, 737.6], [2.1, 740.15], [8.6, 740.15]], width: 1.6 },
    { surface: 'gravel', border: 0.2, polygon: [[10, 737.3], [12.8, 740.1], [10, 742.9], [7.2, 740.1]] },
  ] },
  { building: 'osm:way/220347990', at: [-86, -119], ground: [{ surface: 'concrete', polygon: [[-91.8, -114.5], [-91.8, -113.2], [-83.6, -113.4], [-83.6, -116.4], [-77.8, -116.5], [-77.8, -121.3], [-75.3, -121.5], [-75.4, -123], [-93.3, -122.8], [-93.2, -114.5]] }] },
  { building: 'osm:way/49898797', at: [-135.6, 246.7], ground: [{ surface: 'sidewalk', border: 0, polygon: [[-141, 239.5], [-130, 239.5], [-130, 244], [-133.2, 245.6], [-133.2, 254], [-138.05, 254], [-138.05, 245.6], [-141, 244.5]] }] },
  { building: 'osm:way/138383849', at: [-829, 1491], ground: [
    { surface: 'concrete', border: 0, polygon: [[-832.4, 1495.6], [-825.9, 1495.6], [-825.9, 1486.6], [-828.5, 1487.3], [-830.2, 1483.2], [-832.4, 1483.5]] },
    { surface: 'concrete', border: 0, felled: true, polygon: [[-788.4, 1541.17], [-797.07, 1543.58], [-798.39, 1538.86], [-789.67, 1536.64]] },
  ] },
  { building: 'osm:way/138484201', at: [-152, 208.3], ground: [{ surface: 'sidewalk', border: 0, polygon: [[-155.7, 205.1], [-147, 205.1], [-147, 220.4], [-154.9, 220.4], [-154.9, 210.9], [-155.7, 210.9]] }] },
  { building: 'osm:way/906203231', at: [-879.5, -288], ground: [{ surface: 'sidewalk', border: 0, polygon: [[-892.3, -282.4], [-875.2, -282.4], [-875.2, -294.5], [-892.3, -294.5]] }] },
  { building: 'osm:way/899342476', at: [-392.5, -234.5], ground: [{ surface: 'concrete', border: 0.25, polygon: [[-401.5, -260.6], [-392, -260.8], [-392, -240.5], [-380.8, -241], [-380.8, -229.5], [-401.3, -229.5]] }] },
  { building: 'osm:way/104433868', at: [-328.5, 646.7], ground: [{ surface: 'sidewalk', border: 0, polygon: [[-335, 643.4], [-327.4, 643.4], [-327.4, 639.5], [-322.9, 640.8], [-322.9, 651.4], [-335, 651.4]] }] },
  { building: 'osm:way/560596798', at: [-900, 337.8], ground: [
    { surface: 'asphalt', border: 0, polygon: [[-903.3, 333], [-898, 333], [-898, 342.6], [-903.3, 342.6]] },
    { surface: 'asphalt', border: 0, polygon: [[-902.7, 304.4], [-897, 304.4], [-897, 314], [-902.7, 314]] },
  ] },
  { building: 'osm:way/906203232', at: [-970, -341.8], ground: [{ surface: 'concrete', border: 0, polygon: [[-968.3, -353.3], [-968.2, -338.1], [-971.99, -338.1], [-972.53, -353.3]] }] },
  { building: 'osm:way/1212926933', at: [-167, -376.5], beneath: true, ground: [{ surface: 'concrete', border: 0, polygon: [[-177.5, -375], [-156, -375.2], [-156, -378.4], [-177.5, -378]] }] },
  { building: 'osm:way/1521954309', at: [-152.5, 52.5], ground: [{ surface: 'sidewalk', border: 0, polygon: [[-155.1, 46.2], [-149.6, 46.2], [-149.6, 63.5], [-155.1, 63.5]] }] },

  { building: 'osm:way/556585156', at: [-526, -341.7], ground: [{ surface: 'concrete', border: 0, polygon: [[-531.5, -340.15], [-529.8, -340.15], [-529.6, -340.1], [-522.3, -340.1], [-522.3, -338.6], [-519.9, -338.6], [-519.9, -342.3], [-511.9, -342.2], [-511.9, -344.8], [-520.6, -344.9], [-520.6, -343.3], [-531.5, -343.3]] }] },
  { building: 'osm:way/175621702', at: [223.3, 72], yields: true, ground: [{ surface: 'concrete', path: [[223.4, 77.6], [223.2, 65.7]], width: 1.8 }] },
  { building: 'osm:way/175621722', at: [243.7, 156], yields: true, ground: [{ surface: 'concrete', border: 0, polygon: [[242.8, 149.6], [244.7, 149.6], [244.7, 152.2], [247.1, 152.2], [247.1, 154.1], [245.3, 154.1], [245.3, 161.2], [246, 161.8], [246, 163], [242.3, 163], [242.3, 161.9], [243, 161.3], [243, 154.5], [242.8, 154.2]] }] },
  { area: 'osm:way/245340130', at: [-1006.2, -1078.2], ground: [{ surface: 'grass', polygon: [[-1014, -1076], [-1011.3, -1085.4], [-1008.8, -1086.1], [-997, -1075.4], [-997, -1070], [-1014, -1070]] }] },
  { building: 'osm:way/910047733', at: [-525.6, -355.5], ground: [{ surface: 'concrete', border: 0, polygon: [[-524.7, -358.1], [-524.7, -353.75], [-532, -353.75], [-532, -355.0], [-526.8, -355.0], [-526.8, -358.1]] }] },
];

export const KNOWN_PROPS: (Prop & { building: string })[] = [
  { building: 'osm:way/260125649', id: 'known:flagpole:st-johns', kind: 'flagpole', at: [-251.8, 213.2], yaw: 0, height: 6.5 },
  ...NCSA_FENCES,
];

export const MOVED_PROPS: ({ building: string; id: string; at: XZ; to: XZ } & Partial<PinnedProp>)[] = [
  { building: 'osm:way/175621702', id: 'uiuc-lamp:223.7_78.4', at: [223.7, 78.4], to: [225.6, 74.6] },
  ...BAND_TOWER_PROPS,
];

export const KNOWN_TAGS: Record<string, Record<string, string>> = {
  'osm:way/618106814': { fence_type: 'weathered_wood' },
  'uiuc-lamp:657.3_-151.3': { lamp_mount: 'globe', material: 'concrete', asset: 'prop_lamp_campus_globe' },
  'uiuc-lamp:650.1_-158.2': { lamp_mount: 'globe', material: 'concrete', asset: 'prop_lamp_campus_globe' },
};

export const KNOWN_DRIVES: Record<string, number> = {
  'osm:way/559791931': 4.5,
  'osm:way/559791933': 4.5,
};

export const KNOWN_SURFACES: { way: string; at: XZ; surface: string }[] = [
  { way: 'osm:way/1431617285', at: [603.8, -147.8], surface: 'brick' },
];
addKnown(KNOWN_GROUNDS, KNOWN_PROPS, KNOWN_TAGS, KNOWN_SURFACES);
