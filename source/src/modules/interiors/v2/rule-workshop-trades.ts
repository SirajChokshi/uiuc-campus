import type { Business } from '../../../core/data.ts';
import { branded } from '../gen/brands.ts';
import { zoneOf } from '../gen/spacing.ts';
import { curated } from '../gen/wares.ts';
import { rd, rw } from '../geom.ts';
import type { Plan, PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';
import type { Site } from './pass.ts';
import { craftOf } from './shops-craft.ts';

export type Trade = 'jewel' | 'farm' | 'grounds' | 'potting' | 'prep' | 'cores' | 'machine' | 'wood' | 'maker' | 'project' | 'general'
  | 'contractor' | 'ceramics' | 'roast' | 'meat' | 'darkroom' | 'signs' | 'music' | 'packing' | 'craft';
export interface Calling { trade: Trade;   text: string;   said: string; firm?: Business }

const NAMED: [Trade, RegExp][] = [
  ['jewel', /jewel|goldsmith|silversmith|watch ?(mak|repair)|clock repair|gem ?(cut|set)/],
  ['roast', /roast(ery|ing|er)/],
  ['meat', /\bmeats?\b|butcher|smokehouse|abattoir|slaughter|harvest floor/],
  ['darkroom', /dark ?room|film process/],
  ['ceramics', /ceramic|potter|\bkiln|\bglaze\b|\bclay\b/],
  ['music', /music|guitar|luthier|violin|piano|\borgan\b|band instrument/],
  ['signs', /\bsigns?\b.*(shop|fabric|mak|company)|\bsign (shop|fabric)|signage|signarama/],
  ['cores', /rock (sample|core|saw)|core (prep|cutting|sample)|geolog|slabbing/],
  ['potting', /potting|headhouse|propagat|greenhouse|green house|growth (facility|chamber)|garden shed|arboretum/],
  ['grounds', /\bturf\b|groundskeep|grounds (shop|maint|equip)|landscap|small engine|mower|lawn/],
  ['prep', /sample (prep|process)|seed (clean|process|lab)|crop process|grain (dry|process)/],
  ['contractor', /plumb|hvac|heating|air condition|electric(al)? contractor|electrician|roofing|mechanical contractor|sheet metal (shop|contractor|fabric)/],
  ['wood', /\bwood (engineer|tech|science|product)|woodwork|wood ?shop|carpent|joiner|cabinet ?(mak|shop)|millwork|furniture (mak|restor|repair)|scene shop|scenery|sculpt|lumber/],
  ['packing', /packing|packaging|shipping/],
  ['craft', /candle|soap ?mak|craft (studio|room|workshop)|framing|frame shop/],
  ['project', /senior design|capstone|formula|baja|solar car|rocket|student (project|team)|project (bay|shop|garage)/],
  ['maker', /maker|prototyp|3d print|fab ?lab|digital fabric|robotic|electronic/],
  ['machine', /machin(e|ing|ist) (shop|work)|machining|precision machin|tool (and|&) die|weld|metal ?(work|shop|fabric)|blacksmith|instrument shop|foundry/],
];
const FARM = /\bfarms?\b|\bbarns?\b|dairy|ranch|implement|machine(ry)? shed|agricultur|agronom|agri\b|crop|livestock|swine|beef|poultry|equine|horse|tractor|farm equipment|usda|orchard|stable/;
const GROW = /horticult|plant (scien|bio|path)|soybean|botan|garden|nursery/;
const TECH = /engineer|physic|mechanic|aerospace|aerodynam|materials|fabricat|technology|nuclear|research|laborator|institute/;
const LEFT = /letterpress|printmak|book ?arts|bookbind|hand ?press|stained glass|art glass|glass (studio|blow|art|work|sculpt|fabric|and glaz|co\b)|glassblow|hot shop|glazing|brew(ery|house|ing|pub)|distill|winery/;
const IDLE = /milking|\b(vacant|vacated|disused|abandoned|unfurnished|unfinished|empty|decommissioned|for lease|leasable|unconfirmed)\b|self.?storage|kennel|prisoner|sally ?port|showroom|dealership|car wash|steril|soiled|morgue|autopsy|clean ?room|vivarium|animal (holding|housing|care)|\bpens?\b|stalls?\b|attic|cold storage|walk-in/;
const IDLE_HOST = /substation|electric(al)? distribution|burn building|rescue prop|waste|landfill|recycl|pesticide|chemical storage|police|fire station|isolation unit|self.?storage/;
const ODD_KIT = /^(car_lift|parking_stall|animal_stall|animal_cage|fire_engine|wind_tunnel|stage_platform|imaging_scanner|exam_table|dental_chair|bleachers)$/;
const KEPT = new Set(['osm:way/138519998', 'osm:way/207257553', 'osm:way/742693636', 'osm:way/556871071', 'osm:way/742693634', 'osm:way/265508785', 'osm:way/265508791']);
const SERVED = /^(sewing|apparel|tech|bikes|print|floral|shoes|locks|reading)$/;

function named(t: string): Trade | undefined {
  if (!t.trim()) return undefined;
  if (/plastic|acrylic/.test(t)) return 'maker';
  if (/assembly|testing/.test(t) && /shipping/.test(t)) return 'maker';
  return NAMED.find(([, re]) => re.test(t))?.[0];
}
const firmWords = (t: Business) => `${t.subcategory ?? ''} ${t.name ?? ''}`.toLowerCase();

function firmOf(s: Site, p: Plan, r: PRoom): Business | undefined {
  const of = (q: PRoom) => (q.src.tenant ? s.tenant(q.src.tenant) ?? s.tenants.find((t) => t.id === q.src.tenant || t.name === q.src.tenant) : undefined);
  if (r.src.tenant) return of(r);
  const near = [...new Set(r.doors.map((d) => p.rooms[d.a === r.i ? d.b : d.a]).filter((q): q is PRoom => !!q).map(of).filter((t): t is Business => !!t))];
  if (near.length === 1) return near[0];
  return s.tenants.length === 1 && s.tenants[0].category !== 'apartments' ? s.tenants[0] : undefined;
}

export function callingOf(s: Site, p: Plan, r: PRoom): Calling | undefined {
  if (r.kind !== 'workshop') return undefined;
  const src = r.src, raw = String(src.kind ?? '').toLowerCase();
  if ((raw !== 'workshop' && raw !== 'makerspace') || (src.furnishingSet && src.furnishingSet !== src.kind)) return undefined;
  if (r.area < 8 || r.area > 900 || Math.min(rw(r.inner), rd(r.inner)) < 2 || r.h < 2.4 || KEPT.has(s.b.id)) return undefined;
  if (Array.isArray(src.furniture) || src.unit || src.home || r.look?.set || r.faces || branded(r) || zoneOf(r) || curated(p, r) || sportOf(src, r.kind)) return undefined;
  if (src.space && (!src.space.derived || src.space.features?.length || src.space.furniture?.length || src.space.layout)) return undefined;
  const kit = (Array.isArray(src.furnishings) ? src.furnishings : []).map((f) => String(f?.item ?? '').toLowerCase());
  if (kit.some((k) => ODD_KIT.test(k))) return undefined;

  const said = `${src.name ?? ''} ${src.use ?? ''}`.toLowerCase().trim(), host = `${s.b.name || s.L.name || ''}`.toLowerCase(), kind = String(s.L.kind || s.b.kind || '').toLowerCase();
  if (IDLE.test(said) || IDLE_HOST.test(host) || s.use === 'medical') return undefined;
  const firm = firmOf(s, p, r), biz = firm ? firmWords(firm) : '';
  if ((firm && (firm.category === 'auto' || firm.category === 'health')) || /auto_shop/.test(kind) || /\bauto(motive| body| repair)?\b|collision|tire|transmission/.test(`${said} ${biz}`)) return undefined;
  const text = `${said} | ${biz} | ${host}`, is = (trade: Trade): Calling => ({ trade, text, said, firm });
  if (LEFT.test(text)) return undefined;

  const own = named(said), theirs = named(String(firm?.subcategory ?? '').toLowerCase()) ?? named(biz), around = named(host);
  const craft = craftOf(said), theirsCraft = firm ? craftOf(String(firm.subcategory ?? '')) : undefined;
  const served = (c: string | undefined) => !!c && SERVED.test(c) && !!firm && /^(service|store)$/.test(firm.category);
  if (raw === 'makerspace') return is(own === 'wood' || own === 'project' ? own : 'maker');
  if (own) return own === 'maker' && (served(craft) || served(theirsCraft)) ? undefined : is(own);
  if (served(craft) || served(theirsCraft) || kit.includes('printing_press')) return undefined;
  if (!firm && [craft, craftOf(host)].some((c) => c && SERVED.test(c))) return undefined;
  if (kit.includes('grow_bench')) return is('potting');
  if (kit.includes('kiln') && !theirs && !around) return is('ceramics');
  if (theirs && !(theirs === 'packing' && /maint|repair/.test(said))) return is(theirs);
  if (kit.includes('tractor')) return is('farm');
  if (around && !(around === 'machine' && /shed/.test(host))) return is(around);
  if (kind === 'greenhouse') return is('potting');
  if (GROW.test(`${said} ${host}`)) return is(/prep/.test(said) ? 'prep' : 'potting');
  if (/engineer/.test(`${said} ${host}`) && !/\bfarm|barn|shed/.test(`${said} ${host}`)) return is('machine');
  if (kind === 'barn' || FARM.test(`${said} ${host} ${biz}`)) return is(/preparation/.test(said) ? 'prep' : 'farm');
  if (/preparation/.test(said) && /research|academic/.test(s.use)) return is('prep');
  if (/studio/.test(kind) || s.use === 'arts' || s.use === 'theater') return is('wood');
  if (/plastic|acrylic|fabricat/.test(text)) return is(/plastic|acrylic/.test(text) ? 'maker' : 'machine');
  if ((s.use === 'research' || s.use === 'academic') && TECH.test(`${said} ${host}`)) return is('machine');
  return is('general');
}
