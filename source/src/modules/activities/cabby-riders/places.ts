import { isTeam, roleAt } from '../cabby-core/gender.ts';
import { SOLEMN } from '../landmarks.ts';

export type Place = 'library' | 'stadium' | 'dorm' | 'bar' | 'station';

const KINDS: [Place, RegExp][] = [
  ['station', /illinois terminal|amtrak|^champaign[-–]urbana( station)?$|\b(train|rail|railway|railroad|bus|transit|union|central) (station|terminal|depot)\b|greyhound|^station$/i],
  ['bar', /^(?!.*(coffee|juice|salad|sushi|ramen|smoothie|tea bar|nail|brow|oyster|milk|snack|bar-b|bar b)).*\b(bar|pub|brewpub|tavern|brewery|taproom|tap house|saloon|nightclub|ale house|public house|wine library|enoteca)\b|^legends\b|^kam'?s$|red lion|^joe'?s$|^murphy'?s$|illini inn|brass rail|shack (&|and) rail|seven saints|barrelhouse|hound'?s (court|rest)|dandy hound|high horse|yellow rabbit|sipyard|collective pour|esquire lounge|vip lounge|libby'?s lounge|irish inn|^amy'?s place$|^dotty'?s$|green street caf|jupiter'?s/i],
  ['library', /^(?!.*(former|facility|caf|school of)).*\blibrary\b/i],
  ['dorm', /^(?!.*(parking|garage|dining|office|leasing)).*(\b(dorm|dorms|dormitory|residence halls?|residences|apartments?|apts|lofts|flats|student living)\b|^(weston|scott|snyder|hopkins|shelden|van doren|lundgren|taft|barton|daniels|allen|leonard|saunders|carr|babcock|blaisdell|busey|evans|oglesby|trelease|bromley|bousfield|nugent|sherman|wassaja|townsend|wardall) hall$|bromley commons|hendrick house|illini tower|armory house|armory towers|sutton house|stratford house|here champaign|tower at third|suites at third|^the station$|^the dean$|illini manor|skyline tower|seven07|hub champaign|legacy202|^309 green$|burnham 310|^octave$|yugo |^icon$|^vue$|gregory towers|daniel tower|green street towers|park place tower|campus circle|the rive|the foundry|pacifica on green|^latitude( west)?$)/i],
  ['stadium', /^(?!.*(practice|training|indoor|golf|administration|press box|concession|locker|playing|equine|lameness)).*(stadium|\barena\b|ballpark|state farm cent|assembly hall|^huff hall$|demirjian park|^illinois field$|^eichelberger field$)/i],
];

const HUSHED = /church(?! st)|chapel|catholic|jewish|hillel|chabad|christian|newman|lutheran|methodist|presbyterian|baptist|episcopal|wesley|mosque|islam|muslim|temple(?! hoyt)|hindu|buddhis|ministr|parish|religio|channing|mckinley|koinonia|counsel|health|hospital|clinic|cancer|oncology|hospice|funeral|mortuar|cemeter|graveyard|burial|eternal flame|yingying|in memory|remembrance|soup kitchen|crisis|supportive living|nursing|elementary|preschool|daycare|child/i;

const tidy = (name: string) => name.replace(/[’‘]/g, "'").trim();

export const hushed = (name: string) => HUSHED.test(name) || SOLEMN.test(name);

export function placeOf(name: string): Place | undefined {
  const n = tidy(name);
  if (!n || hushed(n)) return undefined;
  const role = roleAt(n);
  if (isTeam(role)) return 'stadium';
  return KINDS.find(([, re]) => re.test(n))?.[0] ?? (role ? 'dorm' : undefined);
}

export function spoken(name: string): string {
  let n = name.trim().replace(/\s*\([^)]*\)\s*$/, '').replace(/^University of Illinois (at Urbana[-–]Champaign )?/i, '');
  if (n.length > 32) n = n.split(/\s+[-–]\s+|,\s|:\s|\s\/\s/)[0];
  if (n.length > 32) n = n.replace(/ Laborator(y|ies)\b/, ' Lab').replace(/ Building$/, '').replace(/ and /g, ' & ');
  return n;
}
