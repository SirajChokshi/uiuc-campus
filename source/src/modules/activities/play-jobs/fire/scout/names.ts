import type { Building, Business } from '../../../../../core/data.ts';
import { SOLEMN, UNSUITABLE } from '../../../landmarks.ts';

const SCHOOLS = /\b(school|schools|academy|pre-?school|kindergarten|montessori|elementary|day ?care|child ?care|nursery|early learning|learning cent(er|re)|special education|head start|unit 4|girls rock|boys (&|and) girls|playground|child(ren)?(['’]s)?)\b/i;
const WORSHIP = /\b(church|chapel|cathedral|parish|rectory|convent|monastery|temple(?! hoyne)|synagogue|mosque|masjid|ministr(y|ies)|fellowship|catholic|christian|methodist|lutheran|baptist|presbyterian|episcopal|mennonite|unitarian|adventist|jewish|islamic|muslim|hindu|buddhist|newman|koinonia|hillel|chabad|ymca|ywca|channing-murray|intervarsity|bible|worship|religion)\b/i;
const HEALTH = /\b(hospital|health|healthcare|medical|medicine|clinic|clinical|carle|osf|urgent care|pediatric\w*|dental|dentist\w*|dialysis|oncology|cancer|therapy|rehab\w*|counsel(l)?ing|crisis|psychiatr\w*|ambulance|hospice|pathology|veterinar\w*|vet ?med|animal|vivarium|wildlife|pollinatarium|hearing|disabilit\w*|life home|planned parenthood|vascular)\b/i;
const CARE = /\b(senior (living|citizens?|cent(er|re)|housing|apartments?|community)|seniors|assisted living|supportive living|independent living|nursing|retirement|elderly|clark-?lindsey|shelter|safe house|salvation army|courage connection|transitional housing|group home|homeless|food (bank|pantry)|pantry|soup kitchen|refugees?|veterans?)\b/i;
const CULTURE = /\b(cultural|culture (house|cent(er|re))|la casa|native american|american indian|african american|black house|asian american|latin[ao]|japan house|gender|women['’]s|lgbt\w*|multicultural|diversity)\b/i;
const GREEK = /fraternit|sororit|panhellenic|\b(acacia|farm ?house|evans scholars|nabor house|4-h house|round table house)\b|^triangle$|\b(alpha|beta|gamma|delta|epsilon|zeta|theta|iota|kappa|lambda|omicron|sigma|upsilon|omega|psi|phi|chi|tau)\b|\b(pi|nu|xi|eta|rho|mu) (pi|nu|xi|eta|rho|mu)\b/i;
const MEMORY = /\b(memorial|monument|shrine|cemeter\w*|graveyard|burial|funeral|mortuary|mausoleum|remembrance|in memory|eternal flame|yingying)\b/i;
const SERVICES = /\b(police|sheriff|public safety|fire ?(station|house|department|dept|service|training)|firehouse|firemanship|firefighter\w*|fsi|burn building|jail|courthouse|prison|rotc)\b|^((the|champaign) )?armory$/i;

export function offLimits(name: string | undefined, eatery = false): boolean {
  if (!name) return false;
  if (SCHOOLS.test(name) || WORSHIP.test(name) || HEALTH.test(name) || CARE.test(name) || MEMORY.test(name) || SOLEMN.test(name) || SERVICES.test(name)) return true;
  return !eatery && (CULTURE.test(name) || GREEK.test(name));
}

const BARRED_KINDS = /^(religious|hospital|medical|school|worship|church|memorial|police|fire_station|shelter)$/;
const BARRED_TENANTS = /preschool|child ?care|day ?care|senior living|assisted living|nursing|funeral|shelter|church|worship|hospital|urgent care|pediatric|cancer|oncology|behavioral|reproductive|blood donor|plasma donation|pet shop|community health|multispecialty|early childhood/i;

export const barredTenant = (s: Business) => BARRED_TENANTS.test(s.subcategory ?? '') || (s.category === 'health' && s.storefront === 'whole_building');

export const barredBuilding = (b: Building) => BARRED_KINDS.test(b.kind ?? '') || offLimits(b.name) || (b.otherNames ?? []).some((n) => offLimits(n));

export const dull = (name: string) => !name || name.length > 38 || UNSUITABLE.test(name) || /connector|\bannex\b|garage|parking|storage|#|realty|propert(y|ies)|management|leasing|development|^building\b/i.test(name);

export const HOME = /^(411 e(ast|\.)? healey|211 e(ast|\.)? john|204 e(ast|\.)? peabody)\b|^weston( hall| parking)/i;

const HALLS = new Set([
  'davenport hall', 'gregory hall', 'mumford hall', 'english building', 'noyes laboratory', 'everitt laboratory', 'talbot laboratory',
  'loomis laboratory of physics', 'newmark civil engineering laboratory', 'david kinley hall', 'wohlers hall', 'turner hall',
  'burrill hall', 'roger adams laboratory', 'digital computer laboratory', 'transportation building', 'architecture building',
  'natural history building', 'natural resources building', 'materials science & engineering building', 'music building',
  'psychology building', 'astronomy building', 'business instructional facility', 'campus instructional facility',
  'siebel center for computer science', 'electrical and computer engineering building', 'civil and environmental engineering building',
  'literatures, cultures & linguistics building', 'sidney lu mechanical engineering building', 'mechanical engineering lab',
  'temple hoyne buell hall', 'steven s. wymer hall', 'university of illinois college of law', 'engineering sciences building',
  'campbell hall', 'harding band building', 'ceramics building', 'international studies building', 'bevier hall',
  'louise freer hall',
]);
export const isHall = (name: string) => HALLS.has(name.toLowerCase());

const SHORT: [RegExp, string][] = [
  [/^University of Illinois College of Law$/i, 'the College of Law'],
  [/^Electrical and Computer Engineering Building$/i, 'the ECE Building'],
  [/^Civil and Environmental Engineering Building$/i, 'the Civil Engineering Building'],
  [/^Literatures, Cultures & Linguistics Building$/i, 'the Literatures Building'],
  [/^Sidney Lu Mechanical Engineering Building$/i, 'Sidney Lu Building'],
  [/^Newmark Civil Engineering Laboratory$/i, 'Newmark Lab'],
  [/^Materials Science & Engineering Building$/i, 'the Materials Science Building'],
  [/^Loomis Laboratory of Physics$/i, 'Loomis Lab'],
  [/^Temple Hoyne Buell Hall$/i, 'Buell Hall'],
  [/^Steven S\. Wymer Hall$/i, 'Wymer Hall'],
  [/^Student-Staff Apartments.*$/i, 'Goodwin-Green Apartments'],
  [/^Hub Champaign Daniel$/i, 'Hub Champaign'],
  [/^Yugo Urbana Illinois$/i, 'Yugo Urbana'],
  [/^CPM Illinois Court$/i, 'Illinois Court'],
  [/^Armory House Main$/i, 'Armory House'],
  [/^Lincoln\/Allen Dining Hall$/i, 'Lincoln-Allen Dining Hall'],
];

export function tidy(name: string) {
  let n = name.replace(/\s*\(.*\)$/, '').replace(/:.*$/, '').replace(/\s+Apts\b/, ' Apartments').trim();
  for (const [re, s] of SHORT) if (re.test(n)) { n = s; break; }
  return n;
}

const ABBR: [RegExp, string][] = [[/\bStreet\b/, 'St'], [/\bAvenue\b/, 'Ave'], [/\bDrive\b/, 'Dr'], [/\bBoulevard\b/, 'Blvd'], [/\bRoad\b/, 'Rd'], [/\bCourt\b/, 'Ct'], [/\bPlace\b/, 'Pl']];
export function shortStreet(name: string) {
  let n = name.replace(/^(North|South|East|West|[NSEW]\.?) (?=\S+ \S)/, '');
  for (const [re, s] of ABBR) n = n.replace(re, s);
  return n;
}

const KNOWN = /mia za|chipotle|noodles & company|burrito king|cracked|maize|shawarma joint|cactus grill|papa del|d\.?p\.? dough|manzella|insomnia|fat sandwich|raising cane|legends|merry ann|black dog|kohinoor|sushi man|panda express|taco bell|mcdonald|starbucks|espresso royale|brewlab|caffe bene|forage kitchen|ye olde donut|jupiter|bread company|golden harbor|bangkok thai|jip bap|potbelly|jimmy john|culver|steak 'n shake|domino|papa john|wingstop|qdoba|panera|pokelab|signature grill|sakura|sticky rice|oozu|crumbl|dave's hot chicken|einstein bros|dining (hall|center)|bromley|illini tower|hendrick|nugent|wassaja|hopkins|bousfield|snyder|scott hall|barton|lundgren|allen hall|busey hall|evans hall|oglesby|trelease|wardall|townsend|daniels hall|sherman hall|taft hall|here champaign|309 green|the tower at third|the dean|burnham|latitude|octave|seven07|hub champaign|yugo|the suites at third|armory house|illini manor|skyline tower|lofts 54|legacy202|the station|^midway|^icon$|^vue$|orchard downs|goodwin-green|siebel|instructional facility|ece building|davenport|gregory hall|english building|noyes|everitt|wohlers|college of law|digital computer|psychology|natural history|lot e14|lot 31/i;
export const known = (name: string) => KNOWN.test(name);
