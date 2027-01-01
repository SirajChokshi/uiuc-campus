
import type { Kind } from '../kinds.ts';
import type { Place } from './check-place.ts';

export const DWELLING = new Set<Kind>(['bedroom', 'dorm', 'apartment', 'living', 'kitchen', 'bathroom', 'dining_room']);

const set = <T extends string>(s: string) => new Set(s.split(' ') as T[]);

export type Size = [number, number, number, number];
const ANY = 1e9;
export const ROOMS: Partial<Record<Kind, Size>> = {
  lobby: [4, 300, 8, 0], corridor: [0, ANY, 5, 0], concourse: [0, ANY, 12, 0], hall: [0, ANY, 4, 0],
  classroom: [15, 160, 5, 0.08], lecture: [50, 700, 12, 0.08], lab: [10, 400, 6, 0.06], computer_lab: [12, 250, 5, 0.08],
  office: [5, 60, 5, 0.05], open_office: [15, 600, 5.5, 0.06], meeting: [6, 120, 5, 0.07], library: [12, 1500, 10, 0.06],
  lounge: [8, 220, 6, 0.06], dining: [15, 1200, 8, 0.07], kitchen_pro: [6, 250, 5.5, 0.06], gym: [120, ANY, 30, 0],
  fitness: [12, 1200, 10, 0.05], locker: [8, 300, 5, 0.04], dorm: [8, 26, 3.4, 0.15], restroom: [2, 60, 5, 0.06],
  bathroom: [2, 10, 3.4, 0.12], shop: [8, 2500, 8, 0.06], cafe: [10, 350, 6.5, 0.06], restaurant: [15, 600, 7, 0.07],
  bar: [15, 600, 7, 0.06], bank: [20, 500, 10, 0.04], clinic: [6, 80, 5, 0.05], salon: [10, 250, 5.5, 0.05],
  living: [8, 60, 4.5, 0.1], bedroom: [6, 24, 3.4, 0.15], kitchen: [4, 60, 5, 0.08], laundry: [3, 60, 4.5, 0.06],
  worship: [20, 1500, 25, 0.06], gallery: [15, 1200, 12, 0], theater: [40, 2500, 25, 0.08], studio: [10, 400, 8, 0.03],
  storage: [1, 250, 6, 0.03], workshop: [10, 3000, 14, 0.03], garage: [12, ANY, 8, 0], mechanical: [2, 500, 10, 0.03],
  apartment: [15, 90, 3.6, 0.1], dining_room: [6, 30, 3.6, 0.1], ballroom: [50, 2000, 14, 0.03], game_room: [12, 200, 5, 0.06],
  music: [4, 300, 8, 0.03], mailroom: [3, 80, 4.5, 0], counter: [4, 200, 7, 0.04],
};

export const NAMED: Record<string, Partial<Size>> = {
  admin_suite: [10, 250], nurse_station: [6, 150], high_bay_lab: [20, 2000, 20, 0.02], study_room: [5, 30], break_room: [6, 60],
  waiting_room: [8, 150], vestibule: [2, 60, 6], atrium: [20, 3000, 40], chapter_room: [20, 250, 7], practice_room: [3, 30, 4.5],
  barn_floor: [20, ANY, 14, 0.01], warehouse_floor: [30, ANY, 16, 0.02], greenhouse: [10, ANY, 10, 0.03], service_bay: [15, 800, 10, 0],
  apparatus_bay: [30, 1500, 12, 0], loading_dock: [10, 800, 10, 0], dance_studio: [20, 400, 8, 0], dance_floor: [20, 800, 10, 0],
  stage: [10, 800, 30, 0], servery: [10, 500, 7, 0.05], server_room: [4, 500, 6, 0.05], hotel_room: [10, 50, 3.6, 0.12], pool: [30, ANY, 20, 0],
  suite: [20, 200], makerspace: [15, 600, 8, 0.04], fitting_room: [1.5, 30], grocery_floor: [50, ANY, 10, 0.06], bowling_alley: [100, ANY, 8, 0.1],
};

export const LOCAL: Partial<Record<Place, Partial<Record<Kind, [number, number]>>>> = {
  house: { living: [40, 3.5], kitchen: [25, 3.5], bedroom: [22, 3.5], bathroom: [9, 3.5], dining_room: [28, 3.5], laundry: [14, 3.5], lobby: [20, 4], office: [30, 3.5], storage: [40, 3.5] },
  walkup: { living: [40, 3.3], kitchen: [25, 3.3], bedroom: [20, 3.3], bathroom: [9, 3.3], lobby: [30, 3.6], corridor: [ANY, 3.4], laundry: [40, 3.4], apartment: [70, 3.4] },
  flats: { living: [45, 3.6], kitchen: [25, 3.6], bedroom: [20, 3.6], bathroom: [9, 3.6], lobby: [180, 6], corridor: [ANY, 4], lounge: [200, 5], fitness: [260, 5], apartment: [70, 3.6] },
  dorm: { dorm: [26, 3.4], lobby: [200, 5], corridor: [ANY, 4], lounge: [160, 4.5], kitchen: [30, 3.6], restroom: [60, 3.8], laundry: [50, 3.8] },
  greek: { living: [110, 4], dining_room: [130, 4], dining: [130, 4], lounge: [110, 4], bedroom: [30, 3.6], dorm: [32, 3.6], bathroom: [14, 3.6], library: [60, 4], lobby: [60, 4.5], corridor: [ANY, 4], kitchen_pro: [80, 4] },
  hotel: { kitchen: [30, 3.6], bedroom: [45, 3.6], bathroom: [14, 3.6], lobby: [500, 10] },
  sport: { clinic: [400, 6], locker: [800, 6], restroom: [120, 5] },
  venue: { locker: [1500, 8], restroom: [300, 8], lobby: [3000, 20], corridor: [ANY, 12], storage: [1500, 12], lounge: [1500, 12], meeting: [400, 8] },
  works: { storage: [2000, 14], workshop: [ANY, 20], mechanical: [2000, 20] },
  research: { lab: [600, 8], storage: [400, 7] },
  farm: { storage: [2000, 14], workshop: [ANY, 16] },
  union: { lobby: [1500, 14], lounge: [600, 8] },
  library: { library: [4000, 14], lobby: [500, 10] },
};

export const CEILING: Record<Place, number> = {
  house: 3.6, greek: 4.2, walkup: 3.6, flats: 5, dorm: 4.2, hotel: 4.5, school: 5.5, library: 6, union: 6, safety: 5, community: 5.5, studio: 7, farm: 10, research: 6, office: 5, civic: 6, medical: 5,
  shop: 7, food: 6.5, worship: 6, culture: 8, sport: 7, venue: 12, works: 10, parking: 6,
};
export const TALL = set<Kind>('gym fitness worship theater lecture ballroom gallery library workshop garage concourse');

export const CORRIDOR: Partial<Record<Place, [number, number]>> = { house: [2.8, 15], walkup: [3, 25], flats: [3.2, 45], dorm: [3.2, 50], greek: [3, 30] };
export const CORRIDOR_ELSE: [number, number] = [4.5, 90];

export const NEEDS: Partial<Record<Kind, RegExp>> = {
  bedroom: /bed|bunk|futon|crib/, dorm: /bed|bunk|futon/, living: /sofa|couch|sectional|armchair|lounge/,
  bathroom: /toilet|wc|shower|tub/, restroom: /toilet|stall|urinal|wc/, kitchen: /counter|stove|range|fridge|kitchen|sink|island/,
  kitchen_pro: /counter|stove|range|prep|table|fridge|cooler|oven|grill|kitchen|fryer|hood/, laundry: /wash|dry/,
  office: /desk|table|workstation|cubicle|counter/, open_office: /desk|table|workstation|cubicle/, meeting: /table|desk/,
  classroom: /desk|table|chair|seat/, computer_lab: /desk|table|computer|workstation/, lecture: /seat|chair|desk/,
  lab: /bench|table|hood|desk|machine|rig/, library: /shelf|shelves|stack|book|table|case/, lounge: /sofa|couch|chair|seat|bench|sectional|booth/,
  dining: /table|booth|counter/, dining_room: /table/, restaurant: /table|booth|counter/, cafe: /table|counter|bar/,
  bar: /bar|counter|table/, clinic: /exam|table|bed|chair|couch|desk|counter/, salon: /chair|station|table|bed/,
  fitness: /treadmill|bike|weight|rack|machine|bench|mat|bar|elliptical|row|pool|lounger/, worship: /pew|chair|altar|seat|prayer|bench|stage|lectern/,
  shop: /shelf|shelves|gondola|rack|display|counter|cooler|table|case|stand/, locker: /locker|bench/,
};

export const SCALE: Record<string, [number, number, number, number]> = {
  chair: [0.6, 1.3, 0.35, 1], office_chair: [0.7, 1.5, 0.45, 0.95], stool: [0.35, 1.3, 0.28, 0.7], armchair: [0.55, 1.4, 0.6, 1.4],
  sofa: [0.55, 1.3, 1.2, 4.5], bench: [0.35, 1.2, 0.8, 6], desk: [0.6, 1.7, 0.7, 3.2], student_desk: [0.55, 1.1, 0.5, 1.8],
  table: [0.6, 1.2, 0.6, 6], cafe_table: [0.6, 1.15, 0.45, 1.8], high_table: [0.9, 1.25, 0.45, 3.5], round_table: [0.6, 1.15, 0.7, 2.6],
  conference_table: [0.65, 1.1, 1.5, 9], reading_table: [0.65, 1.5, 1.2, 6], coffee_table: [0.25, 0.8, 0.4, 2],
  bed: [0.4, 2.4, 1.8, 2.6], twin_bed: [0.4, 2.4, 1.7, 2.4], nightstand: [0.35, 0.9, 0.3, 0.9], dresser: [0.6, 1.6, 0.7, 2.4],
  wardrobe: [1.5, 2.6, 0.6, 3], toilet: [0.35, 1.2, 0.5, 0.9], stall: [1.4, 2.5, 1.1, 2.6], fridge: [0.7, 2.3, 0.45, 1.6],
  stove: [0.8, 1.7, 0.5, 2.6], washer: [0.7, 2.1, 0.55, 1.2], vending: [1.5, 2.3, 0.7, 1.8], treadmill: [0.9, 1.9, 1.3, 2.4],
  exercise_bike: [0.5, 1.9, 0.9, 2.6], pool_table: [0.7, 1.1, 1.2, 3.2], piano: [0.9, 2, 1.2, 3], exam_table: [0.6, 2.1, 1.4, 2.4],
  hospital_bed: [0.6, 1.6, 1.8, 2.5], salon_chair: [0.7, 1.5, 0.5, 1.8], parked_car: [1.1, 2.2, 3.2, 6], counter: [0.7, 2.5, 0.8, 15],
  reception: [0.7, 1.6, 1, 10], prep_table: [0.75, 1.8, 0.8, 5], fume_hood: [1.8, 3, 0.9, 3.2], lectern: [0.9, 1.6, 0.4, 1.2],
  arcade: [1.4, 2.4, 0.55, 1.8], trash: [0.25, 1.3, 0.2, 1],
};

export const CRUDE = set('parked_car engine_truck statue piano machine treadmill exercise_bike squat_rack weights toilet bathtub shower sink exam_table hospital_bed salon_chair arcade vending atm printer computer fireplace hot_tub lifeguard_chair server_rack fume_hood washer fridge stove bed twin_bed plant chandelier pool_table clothes_rack');
