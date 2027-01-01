import type { Stuff } from '../action/model.ts';

const KNOWN: Record<string, Stuff> = {
  street_sign: 'pole',
  fuel_pump: 'hollow', fuel_ice: 'hollow', fuel_propane: 'hollow',
  condenser: 'hollow', transformer: 'hollow', newsbox: 'hollow', grease: 'hollow',
  pallets: 'wood', lawn_chair: 'wood', cafe_table: 'fence',
};

const SCENERY: [RegExp, Stuff][] = [
  [/wall|planter|brick|stone|granite|concrete|gateway|(^|_)(piers?|statue|sign)(_|$)/, 'wall'],
  [/(^|_)(picnic|bench|benches|little_free_library|give_box)(_|$)/, 'wood'],
  [/(^|_)(rail|railing|fence|chain|bikes|bike_hoops|bike_rack|cafe_table)(_|$)/, 'fence'],
  [/(^|_)(kiosk|book_drop|dumpster|pay_station|bike_shelter)(_|$)/, 'hollow'],
  [/(^|_)(bollards?|flagpole|light_pole)(_|$)/, 'pole'],
  [/(^|_)(evergreens|hedge|shrubs?)(_|$)/, 'hedge'],
];

export function struckStuff(stuffOf: (kind: string | undefined) => Stuff, kind: string | undefined, id?: unknown): Stuff {
  if (kind && Object.hasOwn(KNOWN, kind)) return KNOWN[kind];
  if ((kind === 'prop' || kind === 'asset') && typeof id === 'string' && id) {
    const parts = id.split(':'), name = (kind === 'prop' && parts.length === 3 ? parts[1] : id).toLowerCase().replace(/-/g, '_').replace(/#\d+$/, '');
    for (const [re, s] of SCENERY) if (re.test(name)) return s;
  }
  return stuffOf(kind);
}
