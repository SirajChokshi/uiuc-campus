
const cap = (s: string) => (/^\p{Ll}+\p{Lu}|^\p{L}{2}\./u.test(s) ? s : s.replace(/^\p{Ll}/u, (c) => c.toUpperCase()));
const squash = (s: string) => s.replace(/\s+/g, ' ').replace(/^(?:[\s,;:/&–]|-(?!\d))+|[\s,;:/&–-]+$/g, '').trim();

const folded = new Map<string, string>();
const folding = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/['’.]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export function fold(s: string | undefined) {
  if (!s) return '';
  let f = folded.get(s);
  if (f === undefined) { if (folded.size > 5000) folded.clear(); folded.set(s, (f = folding(s))); }
  return f;
}

function tidy(s: string) {
  const t = s.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > 4 && t === t.toUpperCase() && /[A-Z]{3}/.test(t) && (t.includes(' ') || COMMON.has(t.toLowerCase())) ? t.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : t;
}

const KINDS: Record<string, string> = {
  other: '', room: '', main: '', void: '', space: '', platform_hall: '',
  corridor: '', hall: '', hallway: '', passage: '', circulation: '',
  apartment_unit: 'Apartment', apartment: 'Apartment', reserved: 'Home',
  dorm: 'Dorm room', dorm_room: 'Dorm room', hotel_room: 'Guest room', bedroom: 'Bedroom',
  living: 'Living room', living_room: 'Living room', suite: 'Suite',
  stairs: 'Stairs', stairwell: 'Stairs', stair: 'Stairs', elevator: 'Elevator', lift: 'Elevator',
  restroom: 'Restroom', toilet: 'Restroom', wc: 'Restroom', bathroom: 'Bathroom',
  lab: 'Lab', research_lab: 'Research lab', teaching_lab: 'Teaching lab', high_bay_lab: 'Lab', computer_lab: 'Computer lab',
  lecture: 'Lecture hall', lecture_hall: 'Lecture hall', classroom: 'Classroom', seminar_room: 'Seminar room',
  meeting: 'Meeting room', conference_room: 'Conference room', study_room: 'Study room',
  office: 'Office', open_office: 'Open office', admin_suite: 'Offices', leasing_office: 'Leasing office',
  vestibule: 'Entrance', lobby: 'Lobby', atrium: 'Atrium', waiting_room: 'Waiting room', prefunction: 'Foyer',
  shop: 'Shop', sales_floor: 'Shop', retail: 'Shop', grocery_floor: 'Grocery',
  salon: 'Salon', salon_floor: 'Salon', bank: 'Bank', bank_hall: 'Bank',
  cafe: 'Cafe', restaurant: 'Restaurant', bar: 'Bar', dining: 'Dining hall', dining_hall: 'Dining hall', dining_room: 'Dining room',
  kitchen: 'Kitchen', kitchen_pro: 'Kitchen', home_kitchen: 'Kitchen', commercial_kitchen: 'Kitchen', break_room: 'Break room',
  checkout: 'Checkout', counter: 'Counter', order_counter: 'Order counter', concession: 'Concessions', servery: 'Servery',
  circulation_desk: 'Circulation desk', pharmacy_counter: 'Pharmacy', nurse_station: "Nurses' station",
  clinic: 'Clinic', exam_room: 'Exam room', treatment_room: 'Treatment room', patient_room: 'Patient room',
  gym: 'Gym', gymnasium: 'Gym', court: 'Court', fitness: 'Fitness room', fitness_room: 'Fitness room', locker: 'Locker room', locker_room: 'Locker room',
  arena_floor: 'Arena floor', indoor_field: 'Indoor field', indoor_track: 'Track', stands: 'Seating', seating_bowl: 'Seating', press_box: 'Press box',
  worship: 'Sanctuary', sanctuary: 'Sanctuary', chapel: 'Chapel', gallery: 'Gallery', exhibit: 'Exhibit',
  theater: 'Theater', auditorium: 'Auditorium', ballroom: 'Event hall', event_hall: 'Event hall',
  music: 'Music room', rehearsal_room: 'Rehearsal room', practice_room: 'Practice room', chapter_room: 'Chapter room',
  observatory_dome: 'Observatory', warehouse_floor: 'Warehouse', barn_floor: 'Barn', apparatus_bay: 'Apparatus bay',
  garage: 'Parking', parking_deck: 'Parking', mailroom: 'Mail room', high_bay: 'Workshop',
  storage: '', stockroom: '', mechanical: '', mech: '', closet: '', utility: '', chase: '', server_room: '', janitor: '',
};
const kindKey = (k: string | undefined) => String(k ?? '').toLowerCase().trim().replace(/[\s-]+/g, '_');
const QUIET = /^(storage|stockroom|mech|mechanical|closet|utility|chase|server_room|janitor.*)$/;

function kindName(kind: string | undefined, built?: string): string {
  const k = kindKey(kind), b = kindKey(built);
  if (k === 'dining_room' && (b === 'cafe' || b === 'restaurant' || b === 'dining')) return KINDS[b];
  if (Object.hasOwn(KINDS, k)) return KINDS[k];
  if (b && b !== k) return kindName(b);
  if (/stair/.test(k)) return 'Stairs';
  if (/elevat/.test(k)) return 'Elevator';
  return /^[a-z]+(_[a-z]+){0,3}$/.test(k) ? cap(k.replace(/_/g, ' ')) : '';
}

const COMMON = new Set(('room rooms office offices lobby hall hallway lounge area entry entrance storage study classroom classrooms lab labs laboratory studio studios suite suites kitchen kitchenette '
  + 'restroom restrooms bathroom bathrooms toilet toilets showers shower vestibule foyer atrium corridor passage gallery galleries library reading stacks desk north south east '
  + 'west northeast northwest southeast southwest central center main upper lower middle front back rear side end inner outer corner core wing conference meeting seminar lecture '
  + 'multi multi-purpose multipurpose multiuse group team quiet private public shared common commons collaboration collaborative active learning open small large grand flexible '
  + 'instructional teaching research computer training testing review activity game games recreation fitness weight gym gymnasium court courts pool track bed bedroom bedrooms apartment '
  + 'apartments dorm resident residents guest hotel single double triple living dining sitting family green break waiting exam examination treatment patient procedure prep preparation '
  + 'laundry mail package dressing locker lockers changing coat receiving supply stock stockroom trash mechanical utility janitor service loading dock shipping sales check-in checkout '
  + 'check counter order ticket information help reception circulation reference concessions servery cafe café snack bar patio terrace courtyard balcony mezzanine concourse walkway '
  + 'bridge stairs stair staircase stairwell steps elevator elevators lift ramp escalator exit exits door doors gate portal accessible emergency freight access connection seating '
  + 'space work workspace workroom workshop shop store storefront retail commercial warehouse barn garage parking garden roof rooftop deck plaza porch basement attic ground floor '
  + 'level music practice rehearsal band choir dance stage backstage theater theatre auditorium booth viewing observation media print printing copy intake staff faculty graduate '
  + 'student employee men\'s women\'s all-gender and of the to by in on at for with from landing nook alcove social craft control exhibit display washing clean cleanroom community '
  + 'event events party club').split(' '));
const common = (s: string) => s.toLowerCase().split(/[\s/,]+/).every((w) => !w || COMMON.has(w));
const cased = (s: string) => cap(common(s) && !/^The [A-Z]/.test(s) ? s.toLowerCase() : s);
export const generic = (s: string) => common(s) || /^[A-Z][a-z'-]*(?: [a-z'-]+)+$/.test(s);
export const inline = (s: string) => (common(s) || /^(?:covered|flex|simulated)\b/i.test(s) ? s.toLowerCase() : s);

const SIDE = '(?:north|south)[\\s-]?(?:east|west)|north|south|east|west|central|center|centre';
const side = (s: string) => { const t = s.toLowerCase().replace(/[\s-]/g, ''); return t.startsWith('cent') ? 'central' : t; };
const ANY_SIDE = new RegExp(`\\b(${SIDE})\\b`, 'i');
export const compassIn = (s: string) => { const m = ANY_SIDE.exec(s); return m ? side(m[1]) : ''; };
const SIDES = new RegExp(`^(?:the )?(${SIDE}|middle)(?: (side|end|half|corner|wing|rows))?$`, 'i');
const SHORT_SIDES: Record<string, string> = { NE: 'Northeast', NW: 'Northwest', SE: 'Southeast', SW: 'Southwest' };
const normSides = (s: string) => s.replace(/\b(north|south)[\s-](east|west)\b/gi, (_, a: string, b: string) => a + b.toLowerCase()).replace(/^(NE|NW|SE|SW)\b/, (m) => SHORT_SIDES[m]);
function sided(s: string, d: string, part = '') {
  const dir = d.toLowerCase() === 'middle' ? 'Middle' : cap(side(d));
  return `${dir}${/wing/i.test(part) ? ' wing' : ''} ${inline(s)}`.trim();
}

const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
const WORD = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const NTH = `(?:\\d{1,2}(?:st|nd|rd|th)|${ORD.slice(1).join('|')}|ground)`;
const FLOORWORD = `${NTH}[\\s-]floor`;

const ONE = '#?[A-Z]{0,3}-?\\d{1,5}(?:[A-Za-z]{1,2}\\d?[a-z]?)?';
const MANY = `${ONE}(?:\\s*(?:[-–/,&]|and|to|or)\\s*(?:${ONE}|[A-Z](?![\\w-])))*`;
const TRAIL = new RegExp(`(?:^|[\\s,:]+)(${MANY})$`, 'i');
const LEAD = new RegExp(`^(?:(rooms?|suites?)\\s+)?(${MANY})(?![-–\\w])\\s*[:,–-]?\\s+(?=[^\\d\\s])`, 'i');
const STREET = '(?:St|Street|Ave|Avenue|Dr|Drive|Rd|Road|Pl|Place|Ct|Court|Blvd)\\.?';
const ADDRESS = `\\d{1,5}[A-Z]?(?: 1/2)? (?:[NSEW]\\.? |(?:North|South|East|West) )?[A-Z][\\w']*(?: ${STREET})?`;
const HOMELY = '(?:apartments?|apt|loft|suite|storefront|residence|unit|retail unit|office lobby|office|flex room|workshop|warehouse|garage|hallway|entr(?:y|ance)|stairs?|door)';
const AT_HOME = new RegExp(`^${ADDRESS},?\\s+(?:apt\\.?|apartment|unit|suite)\\s*#?([\\w-]+)$`, 'i');
const ADDRESSED = new RegExp(`^${ADDRESS}(?=,|\\s|$)`);
const HOME_AFTER = new RegExp(`^\\d+(?: 1/2)? [A-Z]\\w+ (?:${HOMELY})\\b`);

const KEEP = [
  /\b(?:fire station|detachment|before|since)\s+\d+\w*/gi,
  /\b(?:stage|club) \d{1,2}\b|\b\d{1,3} Club\b/gi,
  /(?<![\w-])-?\d+(?:\.\d+)?°[FC]?|\b3-D\b|\b3D\b|\b\d+(?:\.\d)?T(?= MRI)/gi,
  /\b\d+-?\s?(?:hours?|hr|yard|seat|person|degrees)\b|\b24\/7\b|\b\d{1,3}%|\b[1-9]00 level\b/gi,
  /\b\d+(?:st|nd|rd|th)\b(?![\s-](?:floor|level))/gi,
];

function guarded(s: string, keep: readonly string[], fn: (t: string) => string): string {
  const held: string[] = [], mark = (m: string) => `\u0001${String.fromCharCode(0xe000 + held.push(m) - 1)}\u0002`;
  let t = s;
  for (const k of keep) if (k && /[\d_]/.test(k)) {
    const i = t.toLowerCase().indexOf(k.toLowerCase());
    if (i >= 0) t = t.slice(0, i) + mark(t.slice(i, i + k.length)) + t.slice(i + k.length);
  }
  for (const re of KEEP) t = t.replace(re, mark);
  return fn(t).replace(/\u0001(.)\u0002/g, (_, c: string) => held[c.charCodeAt(0) - 0xe000]);
}

const GENERICROOM = /^(?:rooms?|rm|spaces?|units?|area|apartments?)$/i;
const NOTED = new RegExp(`^(?:(?:part of|rooms?|suite) )?(${MANY})$`, 'i');

function unpack(s: string, out: { num: string }): string {
  let t = s.replace(/\s*\[[^\]]*\]/g, '');
  for (let i = 0; i < 6; i++) {
    const m = /\s+\(([^()]*)\)/.exec(t);
    if (!m) break;
    const inner = m[1].trim(), head = t.slice(0, m.index), tail = t.slice(m.index + m[0].length);
    const n = NOTED.exec(inner), sd = SIDES.exec(inner), occ = /^(?:corner )?(single|double|triple|quad)$/i.exec(inner)?.[1];
    let next = head;
    if (n) out.num ||= n[1];
    else if (sd) next = compassIn(head) ? `${head}, ${side(sd[1])}` : sided(head, sd[1], sd[2]);
    else if (occ && /^room\b/i.test(head)) next = `${occ} ${head}`;
    else if (/^(?:by|beside|near) /i.test(inner)) next = `${head} ${inner}`;
    else if (/^department office$/i.test(head) && !/\d/.test(inner)) next = `${inner} office`;
    else if (/\b(?:street|st|avenue|ave|drive|dr)\.?$/i.test(inner) && /(?:entrance|door|exit)$/i.test(head)) next = `Exit to ${inner}`;
    else if (/\b(?:entrance|door|lobby)$/i.test(inner) && !/^former/i.test(inner) && inner.length < 24) next = compassIn(head) && !compassIn(inner) ? sided(inner, compassIn(head)) : inner;
    t = next + tail;
  }
  return squash(t);
}

const SURVEYOR = /^(?:typical|generic|unnamed|unspecified|unlabel+ed|undocumented|assumed|inferred|surveyed|approximate)\s+/i;
const OFFERED = /^(?:vacant|leasable|available|excess)\s+/i;

interface Cleaned { name: string; num: string }

export function clean(raw: string | undefined, keep: readonly string[] = []): Cleaned {
  const out = { num: '' };
  let s = String(raw ?? '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s || keep.some((k) => k && fold(k) === fold(s))) return { name: s, num: '' };
  if (/^(?:osm:|way-\d|[a-z0-9]+[:.][a-z0-9._:-]*\d[a-z0-9._:-]*$)/.test(s) || /^[a-z]+(?:-[a-z0-9]+){2,}$/.test(s) || /^[a-z]+-\d+$/.test(s)) return { name: '', num: '' };
  s = s.replace(/[‘’]/g, "'").replace(/"(?=\w)|(?<=\w)"/g, '');
  const res = guarded(s, keep, (t0) => {
    let t = unpack(t0, out).replace(SURVEYOR, '').replace(/^former(?:ly)? /i, '').replace(OFFERED, '').replace(/^section [A-Z0-9]{1,2}:\s*/i, '');
    if (/^(?:open (?:to|above)\b|roof (?:over|of)\b|building at \d)/i.test(t)) return '';
    const home = AT_HOME.exec(t);
    if (home) { out.num ||= home[1]; return 'Apartment'; }
    const addr = ADDRESSED.exec(t);
    if (addr && (/^\S+(?: 1\/2)? [NSEW]\.? /.test(t) || new RegExp(` ${STREET}$`).test(addr[0]) || HOME_AFTER.test(t.replace(/ (?:North|South|East|West) /, ' ')))) {
      t = squash(t.slice(addr[0].length));
      if (!t) return '';
    }
    t = squash(t.replace(new RegExp(`\\s(?:at|in|on)\\s+(?:(?:East|West|North|South)\\s+\\d{2,5}|${ADDRESS})$`), '')).replace(/,\s*\d+(?: 1\/2)? [A-Z].*$/, '').replace(new RegExp(`,\\s*[NSEW]\\.? [A-Z]\\w+ ${STREET}$`), '');
    const tagged = /^([A-Z][A-Za-z]{1,7})\s+([A-Z]?\d{3,4}[A-Z]?(?:-\d+[A-Z]?)?)\s+(?=[A-Za-z])/.exec(t);
    if (tagged && !/^(?:rooms?|suites?|club|bar|stage|gates?|lift|units?)$/i.test(tagged[1]) && (/^[A-Z]{2,6}$/.test(tagged[1]) || (tagged[2].length >= 4 && common(t.slice(tagged[0].length))))) { out.num ||= tagged[2]; t = t.slice(tagged[0].length); }
    t = t.replace(new RegExp(`^rooms?\\s+${MANY}(?![-–\\w])\\s+(?:and|&)\\s+`, 'i'), '');
    const lead = LEAD.exec(t);
    if (lead && (lead[1] || !/^[A-Z]\d$/.test(lead[2]))) { out.num ||= lead[2]; t = t.slice(lead[0].length); }
    t = squash(t.replace(/,?\s*\b(?:on )?(?:floor|level) \d{1,2}\b(?! and)/gi, ' '));
    const bare = squash(t.replace(new RegExp(`^${FLOORWORD}\\s+(?=\\S)`, 'i'), '').replace(new RegExp(`(?:,\\s*|\\s(?:on )?(?:the )?)${NTH}[\\s-](?:floor|level)$`, 'i'), (m) => (m.startsWith(',') || /floor$/i.test(m) ? '' : m)).replace(new RegExp(`\\s${FLOORWORD}(?= )`, 'i'), ''));
    t = SIDES.test(bare) && bare !== t ? `${bare} side` : bare;
    t = t.replace(/^([^:,]+?),\s*[A-Z]\s+floor$/i, '$1');
    t = t.replace(new RegExp(`\\s+(?:by|beside|near|to|north of|south of|east of|west of)\\s+(?:rooms?\s+)?${MANY}$`, 'i'), '');
    t = t.replace(new RegExp(`,\\s*rooms?\\s+${MANY}$`), (m) => { out.num ||= /\S*\d.*$/.exec(m)![0]; return ''; });
    t = t.replace(new RegExp(`[\\s,]*(?:and|&)\\s+rooms?\\s+${MANY}$`, 'i'), '');
    t = squash(t).replace(new RegExp(`^((?:lower|upper|ground) level)\\s+${ONE}\\s+`, 'i'), '$1 ');
    const m = TRAIL.exec(t);
    if (m) { out.num ||= m[1]; t = squash(t.slice(0, m.index)); }
    t = t.replace(new RegExp(`\\b(stairs?|elevators?|lifts?|classrooms?|labs?|studios?|offices?|suites?|units?|lofts?|gyms?|rooms?|stacks|hall|ward|townhome|exits?|doors?|entrances?|gates?|levels?)\\s+${MANY}(?=[\\s,:]|$)`, 'gi'), '$1');
    t = t.replace(/\b(west|east|north|south) \d (?=[a-z])/i, '$1 ');
    t = squash(t).replace(/^(?:upper|lower|top) (?:level|floor|volume) of (?:unit|townhome|room)$/i, '').replace(/ (?:of|to|by|in|at|and|&|the|for)$/i, '');
    t = t.replace(/\s(?:to|at|by) (?:unit|room|suite) [A-Z]$/, '').replace(/ (?:layout|plan|type) [A-Z]\b/i, '');
    t = t.replace(/^(?:(.*\s)?(study room|lecture room|meeting room|conference room|studio|instructional lab|storage|suite|unit|stairs?|elevator|chamber|booth))\s[A-Z]$/i, (_, a = '', b: string) => a + b).replace(/^([a-z ]+) [A-Z]$/, '$1');
    t = squash(normSides(t).replace(/\bapt\.?(?=\s|$)/gi, 'apartment').replace(/,\s*(?:upper|lower|entry|ground) level$/i, ''));
    const after = new RegExp(`^([^,]+),\\s*(${SIDE})(?: (side|end|wing))?$`, 'i').exec(t);
    return after && !compassIn(after[1]) ? sided(after[1], after[2], after[3]) : t;
  });
  return { name: cased(tidy(squash(res))), num: out.num.trim() };
}


function beds(s: string): string {
  const m = /(?:^|[\s,(])(\d|one|two|three|four|five|six|seven|eight)[\s-]*(?:bed(?:room)?s?|br|bd)\b/i.exec(s);
  if (!m) return '';
  const n = /\d/.test(m[1]) ? Number(m[1]) : WORD.findIndex((w) => w.toLowerCase() === m[1].toLowerCase());
  return n > 0 ? `${WORD[n]}-bedroom ${/\bloft\b/.test(s) ? 'loft' : /suite/.test(s) ? 'suite' : 'apartment'}` : '';
}

function dwelling(raw: string, k: string): string | null {
  const s = raw.toLowerCase().trim(), flat = /apart/.test(k) || /apartment|townho|\d\s*(?:br|ba|bed)\b/.test(s);
  if (flat && !/stair/.test(s)) {
    if (/penthouse/.test(s)) return /studio/.test(s) ? 'Penthouse studio' : 'Penthouse apartment';
    if (/director.*apartment/.test(s) && !/of the/.test(s)) return "Director's apartment";
    if (/townho(?:use|me)/.test(s)) return 'Townhouse';
    if (/\b(?:or|to)\b|\dx\d/.test(s)) return /bed|apartment|studio|x/.test(s) ? 'Apartment' : null;
    if (/\bstudio\b/.test(s)) return 'Studio apartment';
    const b = beds(s);
    if (b) return b;
    if (/^(?:bi-level|two-level|two-stor\w+|furnished|remodeled|renovated|small|large|upstairs|upper|top-floor|ground-floor|typical|layout|dwelling)\b/.test(s)) return 'Apartment';
  }
  if (/dorm|bed|hotel/.test(k)) {
    if (/guest room|hotel room/.test(s) || /hotel/.test(k) && /\b(?:single|double|triple|quad|king|queen)\b/.test(s)) return 'Guest room';
    if (/\bor\b/.test(s)) return '';
    const m = /\b(single|double|triple|quad)\b(?:\s+(room|bedroom|suite))?/.exec(s);
    if (m && !/door|stair/.test(s)) return cap(`${m[1]} ${m[2] === 'suite' ? 'suite' : 'room'}`);
    if (/^(?:accessible |shared )?(?:resident|dorm|two-person) room$/.test(s)) return 'Dorm room';
  }
  return null;
}


export type Climb = 'stairs' | 'elevator' | 'ramp';
const CLIMB: Record<Climb, string> = { stairs: 'Stairs', elevator: 'Elevator', ramp: 'Ramp' };
const NOUNS: Record<Climb, string> = { stairs: '(?:staircases?|stairwells?|stairs?|steps)', elevator: '(?:elevators?|lifts?|elevette)', ramp: 'ramps?' };
const CLIMB_WORDS = new Set('tower arena lower-level upper-level left right high-rise low-rise vehicle glass spiral annex pavilion ballroom clinic residential crossover'.split(' '));
const climbCase = (q: string) => (q.toLowerCase().split(' ').every((w) => COMMON.has(w) || CLIMB_WORDS.has(w)) ? q.toLowerCase() : q.replace(/\b(?:North|South|East|West|Northeast|Northwest|Southeast|Southwest|Central|Main)\b(?= [a-z])/g, (w) => w.toLowerCase()));

export function climbName(kind: Climb, raw: string | undefined): string {
  const base = CLIMB[kind];
  let s = String(raw ?? '').replace(/_/g, ' ').trim();
  if (!s || /^\d/.test(s)) return base;
  const aside = /\(([^)]*)\)/.exec(s)?.[1] ?? '';
  if (kind === 'elevator' && /freight/i.test(aside)) s = 'Freight elevator';
  s = clean(s.replace(/^(STAIR|ELEV)[A-Z]*[\s-]?\d+\w*/i, (_, w: string) => (/e/i.test(w) ? 'Elevator' : 'Stairs')).replace(/\s+(?:to|at|from|inside units)\s+\d.*$/i, '').replace(/,\s*\w+ block$/i, '')).name;
  let t = s.replace(new RegExp(`^stairs? on the (${SIDE}) side$`, 'i'), '$1 stairs');
  t = kind === 'elevator'
    ? t.replace(/\b(?:kone|otis|dover|thyssen ?krupp|schindler|fairhall|hydraulic|traction|modernized|public|passenger(?: and freight)?|through|second)\b/gi, ' ').replace(/\belevator tower\b/i, 'elevator')
    : t.replace(/\b(?:egress|exit|fire|emergency|core|open|common|secondary|tertiary|primary|painted|wooden|oak|terrazzo|marble|restored|recreated|curved|interior)\b|\bspine (?=stair)|\bwall (?=stair)/gi, ' ').replace(/^\s*second (?=stair)/i, '')
      .replace(/\bstair(?:case| hall|well)? (?:tower|hall)\b/i, 'stairs').replace(/\brear\b/i, 'back');
  t = squash(t).replace(new RegExp(`\\b(${NOUNS[kind]}) (?:north|south|east|west) of\\b.*$|\\b(${NOUNS[kind]}) (?:on|in|at|between|linking|inside|from|down|up)\\b.*$`, 'i'), '$1$2');
  t = t.replace(new RegExp(`\\b(${SIDE}) (?:end|side|corner|center|middle|central|link)\\b(?= \\w+$)`, 'i'), '$1');
  const tail = new RegExp(`^(.*?)\\b(${NOUNS[kind]}),? (${SIDE})$`, 'i').exec(t);
  if (tail) t = squash(`${side(tail[3])} ${tail[1].replace(new RegExp(`\\b(?:${SIDE})\\b (?=[a-z])`, 'i'), '')}${tail[2]}`);
  const qualify = (q: string) => {
    q = squash(q).replace(/^(?:and|the|upper|wing|link|access|stair)$/i, '').replace(/ access$/i, '').replace(/^(?:east|west) (north|south)$/i, '$1').replace(/^central (north|south|east|west)$/i, 'central').replace(/^cent(?:er|re)$/i, 'central');
    return q ? cap(`${climbCase(q)} ${base.toLowerCase()}`) : base;
  };
  const end = new RegExp(`^(.*?)\\s*\\b${NOUNS[kind]}$`, 'i').exec(t);
  if (end) return qualify(end[1]);
  const to = new RegExp(`^(.*?)\\b${NOUNS[kind]} (to|by|beside|near) (.+)$`, 'i').exec(t);
  if (to) {
    const where = to[3].replace(/^the /i, ''), lead = qualify(to[1]);
    if (/\d|floors?$|levels?$|^basement$|^roof$|^attic$|^mezzanine$|^apartments$|stairs$|townhouses$/i.test(where) || where.length > 26) return lead;
    return `${lead} ${/^to$/i.test(to[2]) ? 'to' : 'by'} ${the(where)}`;
  }
  return base;
}

export function the(where: string): string {
  const w = where.replace(/^the\s+/i, '');
  if (/^the\s/i.test(where)) return `the ${w}`;
  if (common(w)) return `the ${w.toLowerCase()}`;
  return /^[A-Z][a-z'-]* [a-z'-]+(?: [a-z'-]+)*$/.test(w) && !/^[A-Z]\w+'s/.test(w) ? `the ${w[0].toLowerCase()}${w.slice(1)}` : w;
}


const NOUN = /(?:rooms?|labs?|laboratory|laboratories|offices?|nook|commons|lounge|studios?|classrooms?|kitchen|kitchenette|suite|stacks|library|parlor|parlour|workstations|workspaces?|stalls|court|gym|cleanroom|chapel|workshop)$/i;
const VAGUE = /\b(?:former|formerly|disused|vacant|unknown|undocumented|unspecified|cluster|general|general-purpose|department|departmental|building|support|tenants?|leasable|leased|rental|shell|typical|misc|miscellaneous|various|other|small|large|long|narrow|tall|wide|private|shared|reservable|flex|flexible|floor|basement|upstairs|downstairs|upper|lower|ground|campus|staff|flat|bookable|retail|center|unlabel+ed|headquarters|modern|attic|technical|unfurnished|generic|teaching|for|or|in|on|of|by|near|beside|behind|with|used)\b|\d/i;
const RESTROOMS: [RegExp, string][] = [
  [/\bwomen'?s (?:restroom|bathroom|toilet)/i, "Women's restroom"], [/\bmen'?s (?:restroom|bathroom|toilet)/i, "Men's restroom"],
  [/\b(?:all-gender|gender[- ](?:neutral|inclusive)|unisex) (?:single-user )?(?:restroom|bathroom|toilet)/i, 'All-gender restroom'], [/\bfamily restroom/i, 'Family restroom'],
];

function useName(use: string | undefined, k = ''): string {
  const s = String(use ?? '').trim();
  if (!s) return '';
  if (/restroom|bath/.test(k)) return /restroom/.test(k) ? RESTROOMS.find(([re]) => re.test(s))?.[1] ?? '' : '';
  if (/apart|dorm|bed|hotel/.test(k)) return dwelling(s, k) ?? '';
  if (/stair|elev|corridor|hall$|void/.test(k)) return '';
  const t = s.replace(/\s*\([^)]*\)/g, '').split(/[:;]/)[0].replace(/,\s.*$/, '').replace(/\s+(?:with|for|used|also|in|on|beside|behind|near|by|along|under|above|off|from)\s.*$/i, '').trim();
  if (/^(?:study|seating|reading) nook$|^(?:study commons|waiting lounge|faculty offices?|teaching lab)$/i.test(t)) return cap(t.toLowerCase());
  if (/restroom|bath/i.test(t) || t.length > 30 || t.split(' ').length > 4 || !NOUN.test(t)) return '';
  if (/^(?:commons|guest|floor|reception|student|open|entrance|entry) lounge$/i.test(t)) return 'Lounge';
  const bare = t.replace(/ teaching (?=lab|studio|room)/i, ' ');
  if (VAGUE.test(bare) || /^(?:open|quiet|office|meeting|conference|practice|storage|break|study|seminar|lecture|service|equipment|work|group|multi\S*|team)\s+(?:rooms?|offices?|suite)$/i.test(t)) return '';
  if (/^[A-Z]{2,5}s? /.test(t) || !t.includes(' ')) return '';
  return cased(t.replace(/^active-learning/i, 'active learning').replace(/laboratory$/i, 'lab'));
}

export interface RoomFacts { name?: string; kind: string; number?: string | number; use?: string;   tenant?: string }
interface Label { name: string;   num: string;   own: boolean;   tenant: string }

const PLACEHOLDER = /^(?:suites?|office suite|commercial (?:unit|space|suite)|tenant (?:space|suite)|podium space|infill|unnamed|unknown|other|misc|n\/a|tbd|none|placeholder|filler|empty|unused|unfurnished .*)$/i;
const PLAIN = /^(?:lounge|restroom|office|classroom|meeting room|conference room|lab|research lab|bedroom|apartment|guest room|exam room)$/i;
const EVERYDAY = /^(?:offices?|storage(?: room)?|restrooms?|bathroom|closet|bedroom|dorm room|kitchen|back room|corridor|hallway|entrance|stockroom|mechanical room|(?:wo)?men's (?:restroom|bathroom)s?|all-gender restroom|showers)$/i;
const SAME: Record<string, string> = { service: 'Service room', trash: 'Trash room', 'lab room': 'Lab', entry: 'Entrance', entryway: 'Entrance', vestibule: 'Entrance', gymnasium: 'Gym', laboratory: 'Lab' };

function onlyBuilding(name: string, bld: string) {
  if (!name || !/^[A-Z]/.test(name) || common(name)) return false;
  if (/^[A-Z]{2,7}$/.test(name) || /\s(?:Hall|Annex|Barn|Arena|Building|Tower)$/.test(name)) return true;
  return !name.includes(' ') && !!bld && ` ${fold(bld)} `.includes(` ${fold(name)} `);
}

export function roomName(r: RoomFacts, built?: string, keep: readonly string[] = [], bld = ''): Label {
  const k = kindKey(r.kind), b = kindKey(built || r.kind), raw = String(r.name ?? '').trim(), given = String(r.number ?? '').trim();
  const quiet = QUIET.test(k) || QUIET.test(b) && !Object.hasOwn(KINDS, k), what = quiet ? '' : kindName(k, built);
  const way = /corr|^hall$|hallway|passage|circulation$/.test(k);
  const tenant = r.tenant && !quiet && !way && !/restroom|bath|stair|elev|kitchen|apart|dorm|bed|living/.test(`${k} ${b}`) ? r.tenant : '';
  let num = /^[A-Z]{0,2}-?\d{2,5}[A-Z]{0,2}\d?$/i.test(given) ? given : '';
  const done = (name: string, own: boolean): Label => ({ name, num: name && !way && /^[A-Z]{0,2}-?\d{2,5}[A-Z]{0,2}\d?$/i.test(num) ? num.toUpperCase() : '', own, tenant });
  if (k === 'void') return done('', false);
  if (/stair/.test(k) || b === 'stairs' || /^(?:elevat|lift)/.test(k) || b === 'elevator') {
    const name = climbName(/elev|lift/.test(`${k} ${b}`) ? 'elevator' : /\bramps?\b/i.test(raw) ? 'ramp' : 'stairs', raw);
    return { name, num: '', own: false, tenant: '' };
  }
  if (k === 'reserved' || b === 'reserved') return { name: raw || 'Home', num: '', own: true, tenant: '' };
  const known = keep;
  if (raw && (known.some((n) => fold(n) === fold(raw)) || r.tenant && fold(r.tenant) === fold(raw) && !/\s[A-Z]?\d{2,5}[A-Z]?$/.test(raw))) return done(raw, true);
  const owner = tenant && (known.includes(tenant) ? tenant : clean(tenant, known).name);

  const kin = /apart|dorm|bed|hotel|suite|living/.test(k) ? k : b, living = /apart|dorm|bed|hotel/.test(kin);
  const c = clean(raw, known);
  num ||= c.num;
  const fallback = () => {
    if (owner && !/vestib|lobby/.test(k)) return done(owner, true);
    const u = quiet || way ? '' : useName(r.use, kin);
    return done(u || what, false);
  };
  const home = raw && /apart|dorm|bed|hotel|suite|other/.test(kin) ? dwelling(raw, kin) : null;
  if (home !== null) return home ? done(home, false) : fallback();

  let name = /^(?:former(?:ly)? |vacant \w+ floor$)/i.test(raw) ? '' : c.name;
  if (c.num && onlyBuilding(name, bld)) name = '';
  const low = name.toLowerCase();
  if (Object.hasOwn(SAME, low)) name = SAME[low];
  else if (/^(?:retail (?:unit|space|floor)|storefront|sales floor)$/.test(low)) name = owner || what || 'Shop';
  else if (/^multi-?(?:purpose|use) (?:room|space)$/.test(low)) name = 'Multipurpose room';
  else if (/^multi-?purpose rooms$/.test(low)) name = 'Multipurpose rooms';
  else if (/^(?:(?:wo)?men's and (?:wo)?men's) (?:restrooms|bathrooms)$/.test(low)) name = 'Restrooms';
  else if (/^gender[- ]neutral restroom$/.test(low)) name = 'All-gender restroom';
  if (way && /^hallway$|^corridor$|^circulation$/.test(low)) return done('', false);
  if (quiet && /^(?:storage(?: room)?|stock ?room|mechanical(?: room)?|janitor.*|utility(?: room)?|chase|closet)$/.test(low)) return done('', false);
  if (!name || (GENERICROOM.test(name) && (what || tenant || quiet || way || !/apartment/i.test(name))) || (PLACEHOLDER.test(name) && (what || tenant || quiet || way))) return fallback();
  if (GENERICROOM.test(name)) return done('Apartment', false);
  if (/^(?:unit|suites?|commercial (?:unit|space))$/i.test(name)) return done(/unit|commercial/.test(low) ? 'Commercial space' : 'Suite', false);
  if (PLACEHOLDER.test(name)) return done('', false);
  if (living && /^(?:ground|top|upper)[- ]floor/.test(low)) return fallback();
  if (PLAIN.test(name)) {
    const u = useName(r.use, kin);
    return done(u || name, false);
  }
  if (what && fold(name) === fold(what)) return done(what, false);
  return done(name, !EVERYDAY.test(name));
}


const OUTWARD = /\b(?:exits?|entrances?|entry|entryway|doors?|doorway|gates?|gateway|portal|portico|arch|arches|passage|tunnel|skybridge|breezeway|dock|loading|ramp|access|connection|steps|stairs|windows?)\b|\b(?:lobby|foyer|vestibule|garage|drive|opening|bays?|return)$/i;
const ON_STREET = /^(?:[A-Z][a-z]+ ){1,2}(?:Street|St|Avenue|Ave|Drive|Dr|Road|Rd)\.?$/;
const VAGUE_EXIT = /^(?:(?:side|secondary|second|other|unit|customer|public|commercial) )?(?:exits?|entrances?|entry|doors?|doorway|access|gate)$|^(?:rooms?|suites?|units?|apartments?|commercial (?:units?|space))$|\bor\b/i;
const BARE_EXIT = /^(.*?)\s+(?:(?:side|end|corner) )?(?:exits?|entrances?|entry|doors?|portal)$/i;
const COMPASS_LETTER: Record<string, string> = { N: 'North', S: 'South', E: 'East', W: 'West' };
const street = (s: string) => s.replace(/ St\.?$/, ' Street').replace(/ Ave\.?$/, ' Avenue').replace(/ Dr\.?$/, ' Drive').replace(/ Rd\.?$/, ' Road');
const exitOf = (s: string) => cap(OUTWARD.test(s) && !/ (?:lobby|foyer|vestibule|garage)$|^(?:lobby|foyer|garage)$/i.test(s) ? cased(s) : `${common(s) ? s.toLowerCase() : s} exit`);
const named = (s: string, keep: readonly string[]) => {
  const f = fold(s);
  return f.length > 2 ? keep.find((n) => n && (fold(n) === f || f.length > 5 && `${fold(n)} `.startsWith(`${f} `))) : undefined;
};

export function exitLabel(raw: string | undefined, titles: readonly string[] = [], keep: readonly string[] = [], main = false): string {
  const base = main ? 'Main exit' : 'Exit';
  let s = String(raw ?? '').replace(/\s+/g, ' ').replace(/,[^,]*(?:probabl|assum|possibl).*$/i, '').trim();
  if (!s || /^(?:surveyed|possible)\b|per \d{4}|access to \w\d|addition$|^building$/i.test(s)) return base;
  for (const title of titles) {
    if (!title) continue;
    if (fold(s) === fold(title)) return base;
    const rest = s.toLowerCase().startsWith(title.toLowerCase()) && s[title.length]?.match(/[\s,(]/) ? squash(s.slice(title.length).replace(/^\s*\((.*)\)$/, '$1')) : '';
    if (!rest) continue;
    const sd = SIDES.exec(rest);
    if (sd) return sided('exit', sd[1], sd[2]);
    if (/^(?:main )?(?:entrance|entry|doors?|exit)$/i.test(rest)) return base;
    return ON_STREET.test(rest) ? `Exit to ${street(rest)}` : exitLabel(rest, [], keep, main);
  }
  const biz = named(s, keep);
  if (biz) return titles.some((n) => fold(n) === fold(biz)) ? base : biz;
  const note = /^(.+?)(?:,\s*(.+)|\s+\((.+)\))$/.exec(s);
  if (note) {
    const head = note[1], aside = (note[2] ?? note[3]).trim(), d = /^(north|south|east|west|center|middle)\b/i.exec(aside)?.[1];
    if (ON_STREET.test(aside)) return /(?:entrance|door|exit)$/i.test(head) ? `Exit to ${street(aside)}` : `${clean(head, keep).name || 'Exit'} · ${street(aside)}`;
    if (note[2]) s = d ? sided(head.replace(ANY_SIDE, '').trim() || 'exit', d) : /(?:door|exit|entrance)$/i.test(aside) ? aside : head;
    else if (!OUTWARD.test(head) && /(?:door|entrance|exit|lobby)$/i.test(aside)) s = aside;
  }
  s = s.replace(/ of the main (?:block|building)$/i, '');
  let t = clean(s.replace(/^([NSEW]) (?=(?:doors?|entrance|exit)$)/, (_, c: string) => `${COMPASS_LETTER[c]} `).replace(/ ?\b(?:wheelchair[- ])?accessible\b ?/i, (m) => (/^(?:wheelchair[- ])?accessible (?:side |main )?(?:doors?|entrance|entry|exit)$/i.test(s) ? m : ' ')), keep).name;
  if (!t || VAGUE_EXIT.test(t) || titles.some((n) => fold(n) === fold(t))) return base;
  if (/^(?:wheelchair[- ])?accessible (?:side |main )?(?:doors?|entrance|entry|exit)$/i.test(t)) return main ? base : 'Accessible exit';
  if (/^main (?:exit|entrance|entry|doors?)$/i.test(t)) return 'Main exit';
  if (/^(?:rear|back) (?:exit|entrance|doors?)$/i.test(t)) return 'Back exit';
  if (/^front doors?$/i.test(t)) return 'Front door';
  if (ON_STREET.test(t)) return `Exit to ${street(t)}`;
  t = t.replace(new RegExp(`^(.*?) (?:exits?|entrances?|doors?),? (${SIDE}|middle)$`, 'i'), (_, a: string, d: string) => { const r = squash(a.replace(ANY_SIDE, '')); return /middle/i.test(d) ? `${cap(a)} middle exit` : SIDES.test(a) || !r ? `${cap(side(d))} ${inline(a)} exit` : sided(`${r} exit`, d); });
  const to = /^(?:(.*?) )?(?:exits?|entrances?|entry|doors?) (?:to|via) (?:the )?(.+)$/i.exec(t);
  if (to && !/side of/.test(to[2])) return VAGUE_EXIT.test(to[2]) || GENERICROOM.test(to[2]) ? base : `Exit to ${the(to[2])}`;
  const m = BARE_EXIT.exec(t);
  if (m) {
    const sd = SIDES.exec(m[1]), where = m[1].replace(/^main ((?:north|south|east|west)\w*)$/i, '$1 main');
    if (sd) return sided('exit', sd[1], sd[2]);
    if (ON_STREET.test(where)) return `Exit to ${street(where)}`;
    return cap(`${common(where) ? where.toLowerCase() : where} exit`);
  }
  if (/^loading$/i.test(t)) return 'Loading dock';
  return OUTWARD.test(t) || SIDES.test(t) ? exitOf(t) : t;
}

const LEADS = /^(?:(?:go|walk|head|continue) )?(?:(?:take )?(?:the )?(?:(?:elevator|lift|stairs?|ramp) )?(?:(?:up|down|upstairs|downstairs) )?)?(?:on )?(?:to|into|through to) /i;
const NEXT_FLOOR = new RegExp(`^(?:the )?((?:${FLOORWORD})|(?:floor|level) \\d{1,2}|(?:main|upper|lower) (?:floor|level)|G floor)$`, 'i');

export function passageLabel(raw: string | undefined, keep: readonly string[] = [], fallback = 'Passage'): string {
  let s = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!s || /^(?:elevators?|stairs?|ramps?)(?: (?:up|down))?$/i.test(s)) return fallback;
  const known = (q: string) => keep.find((n) => n && fold(n) === fold(q));
  const own = known(s);
  if (own) return own;
  s = s.replace(LEADS, '').replace(/^(?:elevators?|stairs?)\s*:\s*/i, '').replace(/^\d{1,2} · /, '');
  const fl = NEXT_FLOOR.exec(s)?.[1];
  if (fl) return /^g /i.test(fl) ? 'Floor G' : floorTitle(fl, 0);
  const there = known(s);
  if (there) return there;
  const c = clean(s.replace(/^the /, ''), keep);
  if (/^rooms$/i.test(c.name)) return 'More rooms';
  if (/^stairs?$/i.test(c.name)) return 'Stairs';
  if (c.num && /^(?:elevators?|lifts?)$/i.test(c.name)) return 'Elevator';
  if (/^multi-?purpose room$/i.test(c.name)) return 'Multipurpose room';
  return !c.name || GENERICROOM.test(c.name) ? fallback : c.name;
}


export function floorTitle(name: string | undefined, level: number): string {
  let s = String(name ?? '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return level < 0 ? 'Basement' : `Floor ${level + 1}`;
  if (/mezzanine\)$/i.test(s)) return 'Mezzanine';
  s = s.replace(/ \(main\)/i, '');
  const aside = /^(.+?)\s*\(([^)]*)\)$/.exec(s);
  if (aside) {
    const fl = /^(?:floor|level) (\d+)$/i.exec(aside[2])?.[1];
    s = fl ? `Floor ${fl} · ${aside[1]}` : aside[1];
  }
  const split = /^(?:floor|level) (\w{1,2})\s*:\s*(.+)$/i.exec(s);
  if (split) s = `Floor ${split[1]} · ${split[2]}`;
  if (s.includes('·')) return s;
  const n = /^(\d{1,2})(?:st|nd|rd|th)?[ -](?:floor|level)$/i.exec(s)?.[1] ?? /^(?:floor|level) (\d{1,2})$/i.exec(s)?.[1];
  if (n !== undefined) return ORD[Number(n)] && /(?:st|nd|rd|th)/i.test(s) ? `${cap(ORD[Number(n)])} floor` : `Floor ${Number(n)}`;
  const w = /^(\S+)(?:[ -](floor|level))?$/i.exec(s)?.[1].toLowerCase() ?? '';
  if (ORD.includes(w) && w || /^(?:main|upper|lower|ground|\w+(?:teenth|tieth))$/.test(w)) return `${cap(w)} ${/level$/i.test(s) && /^(?:upper|lower)$/.test(w) ? 'level' : 'floor'}`;
  if (/^sub-?basement$/i.test(s)) return 'Sub-basement';
  if (/^(?:floor|level|basement|parking) \S{1,2}$/i.test(s)) return cap(s.toLowerCase().replace(/^level/, 'floor').replace(/ (\w)$/, (_, c: string) => ` ${c.toUpperCase()}`));
  return common(s) || /^\S+ (?:floor|level)$/i.test(s) ? cap(s.toLowerCase()) : cap(s);
}
