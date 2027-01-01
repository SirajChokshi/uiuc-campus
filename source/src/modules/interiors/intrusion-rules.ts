
import type { Building, Business } from '../../core/data.ts';
import { EVERYTHING, PROPS, VEHICLES } from '../../core/intrusion.ts';
import type { InteriorRoom } from './api.ts';

type Obj = Record<string, unknown>;
export const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const words = (v: unknown) => (typeof v === 'string' ? v.toLowerCase().replace(/[_-]+/g, ' ').trim() : '');

export interface Host { use: string;   motor: boolean }

const MOTOR = /\b(cars?|autos?|automobiles?|automotive|vehicles?|motorcycles?|motors|trucks?|dealership|car dealer)\b/;
const DEALER = /\b(car|auto|automobile|vehicle|truck|motorcycle|rv)s? (dealer|dealership|sales|showroom)|\bdealership\b|\bmotors\b/;

export function hostOf(b: Pick<Building, 'kind' | 'name'>, kind?: string, tenants: readonly Pick<Business, 'name' | 'category' | 'subcategory'>[] = []): Host {
  const use = words(kind) || words(b.kind), name = words(b.name);
  const trade = tenants.map((t) => words(`${t.category ?? ''} ${t.subcategory ?? ''} ${t.name ?? ''}`));
  const motor = /car dealer|dealership/.test(use) || DEALER.test(name) || trade.some((t) => DEALER.test(t));
  const whole = /parking|garage/.test(words(b.kind)) || /parking/.test(use) || /\bparking (garage|deck|structure|ramp)\b|\bcar park\b/.test(name);
  return { use: whole ? 'parking' : /stadium/.test(words(b.kind)) ? 'stadium' : use, motor };
}

const PARKED = /^(garage|parking|parking (deck|garage|lot|level|structure)|car ?park|carport|service bay|repair bay|apparatus bay|loading dock|car wash|vehicle (bay|storage|garage)|bus (bay|garage|depot)|hangar|car showroom|auto showroom|dealership)$/;
const PARKED_NAME = /\b(garages?|parking|car ?park|carport|(vehicle|car|drive|garage) ramp|drive (through|thru) (entrance|passage|lane)|covered drive|(service|repair|apparatus|vehicle|truck|bus) bays?|loading dock|car wash|vehicle storage)\b/;
const INDOOR = /^(office|open office|admin suite|leasing office|restroom|bathroom|locker|locker room|elevator|kitchen|kitchen pro|home kitchen|bedroom|dorm|dorm room|apartment|apartment unit|classroom|lecture|lecture hall|laundry|server room|mailroom|bank|bank hall|treatment room|exam room|patient room)$/;
const BESIDE = /\b(office|offices|desk|elevator|elevators|lift|restrooms?|lobby|vestibule|entrance|entry|foyer|hall|hallway|corridor|gallery|caf[eé]|stage|kitchen|stair|stairs|stairwell|access|hosting|teller|window|counter|carrels?|study|by the|to the|facing|overlooking|view)\b/;

const AIRY = /^(patio|terrace|rooftop|roof|roof (deck|terrace|garden)|courtyard|open air|outdoors?|beer garden|yard|pool deck|sun deck|plaza)$/;
const AIRY_NAME = /\b(open air|outdoors?|roof ?top|roof (deck|terrace|garden)|patio|courtyard|beer garden|(pool|sun|amenity|seating) deck)\b/;
const AIRY_USE = /^(outdoor|open air|uncovered|roofless)\b|\b(outdoor|open air) (seating|dining|terrace|patio|courtyard|deck|space)\b/;
const BOWL = /^(stands|seating bowl|indoor field|field|bleachers)$/;

export function keeps(room: InteriorRoom, kind: string, host: Host): number {
  const raw = words(room.kind), k = words(kind), name = words(room.name).replace(/\([^)]*\)/g, ' ').trim(), use = words(room.use);
  const r = room as InteriorRoom & { openAir?: boolean; outdoor?: boolean };
  const s = room.space, walled = s?.place?.enclosed === 'walls' || s?.place?.enclosed === 'glass';
  const shut = INDOOR.test(raw) || INDOOR.test(k), beside = BESIDE.test(name);

  if (raw === 'void' || r.openAir === true || r.outdoor === true || AIRY.test(raw)) return EVERYTHING;
  if (!walled && !shut && !/^(storage|stockroom|shop|sales floor)$/.test(raw)) {
    if (s?.ceilingShape === 'open_air' || AIRY_USE.test(use)) return EVERYTHING;
    if (!beside && (AIRY_NAME.test(name) || (/\b(terrace|garden)\b/.test(name) && /^(other|lounge)$/.test(raw) && !/indoor/.test(use)))) return EVERYTHING;
  }
  if (host.use === 'stadium' && (BOWL.test(raw) || BOWL.test(k))) return EVERYTHING;

  if (PARKED.test(raw) || k === 'garage') return VEHICLES | PROPS;
  if (!shut && (!beside || /drive (through|thru) entrance/.test(name)) && PARKED_NAME.test(name) && !/garage style/.test(name)) return VEHICLES | PROPS;
  if (host.use === 'parking' && /^(other|concourse|workshop|corridor|ramp)$/.test(raw)) return VEHICLES | PROPS;
  if (!shut && (/\bshowroom\b/.test(`${raw} ${name}`) || /^(shop|sales floor)$/.test(raw) || k === 'shop')) {
    const said = `${raw} ${name} ${use}`;
    if (/\bshowroom\b/.test(said) ? host.motor || MOTOR.test(said) || DEALER.test(said) : host.motor || DEALER.test(said)) return VEHICLES;
  }
  return 0;
}

export function airyLevel(raw: unknown, name: string) {
  const l = obj(raw);
  return l.openAir === true || l.outdoor === true || l.open_air === true || /^(the )?(roof|rooftop|roof (deck|terrace|garden))\b/.test(words(name));
}
