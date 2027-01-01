import { overdrawn } from './claimed.ts';
import type { Business } from '../../../core/data.ts';
import { makeRng } from '../../../core/load.ts';
import { addOwn } from '../blur/texelfit-signs.ts';
import type { Item } from '../furnish.ts';
import type { Stage } from '../looks/stage.ts';
import type { UV } from '../mesher.ts';
import type { PRoom } from '../plan.ts';
import { claimedBy } from './claimed.ts';
import type { Floor } from './pass.ts';
import { teaches } from './rule-boards.ts';
import { forChildren } from './sense-boards.ts';
import { about, listedIn } from './sense-rooms.ts';
import { senseOf, tenantType, type BuildingType } from './sense-type.ts';
import { paintMenu, paintNotes, paintService, paintSlide, paintSpecials, paintVitals } from './swap-paint.ts';
import { subjectFor } from './swap-subjects.ts';
import { TOPICS, type MenuId, type Slide, type TopicId } from './swap-words.ts';

type Face = 'board' | 'screen' | 'menu';
interface Shape { face: Face; w: number; y0: number; y1: number; out: number; panels?: number }
const WHITE: Shape = { face: 'board', w: 3.66 / 3.688, y0: 0.02 / 1.254, y1: 1.24 / 1.254, out: 0.014 / 0.077 };
const SHAPES: Record<string, Shape> = {
  acad_whiteboard: WHITE, hd_var_acad_whiteboard_a: WHITE, hd_var_acad_whiteboard_b: WHITE,
  acad_chalkboard: { face: 'board', w: 3.66 / 3.694, y0: 0.02 / 1.308, y1: 1.24 / 1.308, out: 0.014 / 0.077 },
  acad_wall_display: { face: 'screen', w: 1.676 / 1.68, y0: 0.002 / 0.97, y1: 0.968 / 0.97, out: 1 },
  hd_var_acad_wall_display_a: { face: 'screen', w: 1.62 / 1.68, y0: 0.11 / 0.97, y1: 0.945 / 0.97, out: 0.05 / 0.064 },
  hd_var_acad_wall_display_b: { face: 'screen', w: 1.676 / 1.68, y0: 0.112 / 0.97, y1: 0.968 / 0.97, out: 0.06 / 0.064 },
  home_tv_wall: { face: 'screen', w: 1.364 / 1.38, y0: 0.03 / 0.802, y1: 0.794 / 0.802, out: 0.066 / 0.068 },
  acad_projection_screen: { face: 'screen', w: 2.7 / 3.062, y0: 0.25 / 2.14, y1: 1.77 / 2.14, out: 0.061 / 0.123 },
  com_menu_board: { face: 'menu', w: 0.52 / 1.94, y0: 0.05 / 0.82, y1: 0.77 / 0.82, out: 0.022 / 0.083, panels: 3 },
};

const idOf = (it: Item) => (it.model?.endsWith('|0.00|1') ? it.model.slice(5, it.model.indexOf('|')) : '');

export type Shows =
  | { show: 'bare' }
  | { show: 'notes' | 'slide' | 'lobby' | 'service'; topic: TopicId }
  | { show: 'menu'; menu: MenuId }
  | { show: 'vitals' };

const CAMPUS = /teaching space used by|general assignment|department of|college of|graduate|faculty|university course|lecture/;
const STUDY = /study|tutor|homework|academic support/;
const FAITH = /church|chapel|ministr|parish|synagogue|temple|mosque|masjid|islamic|chabad|hillel|jewish|cathedral|congregation|fellowship hall|sunday school|sabbath school|bible|beit midrash|torah/;
const BY_TYPE: Partial<Record<BuildingType, TopicId>> = {
  government: 'civic', transit: 'civic', post_office: 'works', police: 'safety', fire_station: 'safety', community: 'community', shelter: 'community',
  apartments: 'residents', mixed_use: 'residents', house: 'office', hotel: 'hotel',
  shop: 'trade', grocery: 'trade', pharmacy: 'trade', strip: 'office', laundry: 'trade', salon: 'trade', restaurant: 'kitchen', cafe: 'kitchen', bar: 'kitchen', dining_hall: 'kitchen',
  museum: 'studio', theater: 'event', event: 'event', gym: 'sport', arena: 'sport', stadium: 'sport',
  office: 'office', bank: 'finance', clinic: 'care', hospital: 'care', veterinary: 'vet',
  auto: 'works', workshop: 'works', warehouse: 'works', utility: 'works', parking: 'works', barn: 'works', drill: 'works', greenhouse: 'garden',
};

interface Where { k: string; type: BuildingType; text: string; name: string; trade: string; t?: Business }

function where(f: Floor, r: PRoom): Where {
  const t = r.src.tenant ? f.tenant(r.src.tenant) : undefined;
  const own = t ? tenantType(t) : undefined;
  return { k: r.kind, t, type: own ?? senseOf(f).type, text: `${about(r.src)} ${String(r.src.kind).toLowerCase()}`,
    name: (own ? t!.name : `${f.b?.name ?? ''} ${f.L.name ?? ''}`).toLowerCase(), trade: t ? `${t.name} ${t.category} ${t.subcategory ?? ''}`.toLowerCase() : '' };
}

function faithOf(s: string): TopicId {
  if (/jewish|synagogue|chabad|hillel|torah|midrash|temple israel/.test(s)) return 'jewish';
  if (/mosque|masjid|islam|muslim/.test(s)) return 'muslim';
  if (/unitarian|hindu|buddh|bah[aá]|sikh|gurdwara|interfaith|multi.?faith|meditation|zen /.test(s)) return 'faith';
  return 'church';
}

function topicOf(W: Where): TopicId | undefined {
  const { k, type, text, name, trade } = W, all = `${text} ${name}`;
  if (CAMPUS.test(text) || /stock pavilion/.test(name)) return undefined;
  if (type === 'worship' || /sunday school|sabbath school|bible|midrash|torah|children's ministry/.test(text) || ((type === 'community' || type === 'event') && FAITH.test(name))) return faithOf(all);
  if (/police|fire (station|service|training)|fsi - (learning|training)|public safety|ambulance|sheriff/.test(name)) return 'safety';
  if (type === 'arts' || type === 'academic' || type === 'research' || type === 'school' || type === 'library' || type === 'union' || type === 'dorm' || type === 'greek') {
    if (/music|band building|orchestra|choir|choral|smith memorial/.test(all) && type === 'arts') return 'music';
    return type === 'arts' && /art|design|architect|craft|pottery|dance|theat/.test(all) ? 'studio' : undefined;
  }
  if (/garden|horticult|greenhouse/.test(text)) return 'garden';
  if (type === 'veterinary') return 'vet';
  if (/administration|student services|admissions/.test(name)) return undefined;
  if (/nurse|nursing|dialysis|emergency dep|patient/.test(text)) return 'care';
  if (/boys & girls|after.?school|youth|kids/.test(all)) return 'kids';
  if (/recreation/.test(name)) return 'community';
  if (/library/.test(name)) return 'office';
  if (STUDY.test(text) && (type === 'apartments' || type === 'mixed_use' || type === 'community' || type === 'house')) return undefined;
  if (/bank|financ|insur|account|\btax|loan|invest|wealth|credit union|state farm|jackson hewitt/.test(`${trade} ${text}`)) return 'finance';
  if (type !== 'event' && /clinic|medical|health|carle|dental|osf /.test(`${name} ${text}`)) return 'care';
  if (/engineer|research|software|technology/.test(`${trade} ${text}`) && type !== 'gym') return 'office';
  if ((type === 'apartments' || type === 'mixed_use') && (k === 'meeting' || k === 'open_office') && !/leas|manage|resident/.test(text)) return 'office';
  if (/rentable|for rent|unidentified|unknown|commercial space/.test(text)) return 'office';
  if ((type === 'gym' || type === 'arena') && (k === 'classroom' || k === 'lecture')) return undefined;
  return BY_TYPE[type] ?? 'office';
}

const CUISINES: [RegExp, MenuId][] = [
  [/meat & egg|butcher|meats and eggs/, 'butcher'],
  [/wine (bar|library)/, 'wine'],
  [/ice cream|frozen yogurt|gelato|dippin|creamery|custard/, 'sweets'],
  [/boba|bubble tea|milk tea/, 'boba'],
  [/smoothie|nutrition|juice|shakes/, 'smoothie'],
  [/korea|kimbap|bibimbap|\bbap\b|bab plus|bonchon/, 'korean'],
  [/chinese|sichuan|szechuan|cantonese|peking|wok|dim sum|dumpling|hunan/, 'chinese'],
  [/thai|\blao|vietnam|\bpho\b/, 'thai'],
  [/sushi|japan|ramen|hibachi|teriyaki|asian/, 'japanese'],
  [/indian|chaat|curry|pakistan|nepal|tandoor/, 'indian'],
  [/mexic|taco|taqueria|burrito|latin|tex-mex|peruvian/, 'mexican'],
  [/mediterran|middle east|shawarma|gyro|falafel|greek (restaurant|food|taverna)|leban|halal|kebab|jerusalem|dubai|kosher/, 'mediterranean'],
  [/pizza|pizzeria|pasta|trattoria/, 'italian'],
  [/deli\b|delicatessen|sandwich|sub shop|grinder/, 'deli'],
  [/chicken|wings/, 'chicken'],
  [/bbq|barbecue|barbeque|smokehouse|soul food|southern/, 'bbq'],
  [/caribbean|afro|african|zambia|ethiopia|nigeria|ghana/, 'global'],
  [/burger|chicago-style|hot dog|fast food/, 'burger'],
  [/salad|bowl|poke|vegan|greens/, 'bowls'],
  [/diner|short-order/, 'diner'],
  [/italian|sicilian/, 'italian'],
];
const COFFEE = /coffee|espresso|roast|bakery|bake|patisserie|donut|doughnut|pastry|cafe|café|caffe|tea\b|crepe|bread|tart/;

function menuOf(f: Floor, r: PRoom, W: Where): MenuId | null | undefined {
  const host = `${f.b?.name ?? ''}`.toLowerCase();
  const near = W.t ?? (f.tenants?.length === 1 || W.type === 'restaurant' ? f.tenants?.find((t) => /restaurant|cafe/.test(tenantType(t) ?? '')) : undefined);
  const kind = near ? `${near.subcategory ?? ''}`.toLowerCase() : '', said = `${W.text} ${near?.name ?? ''} ${W.t ? '' : host}`;
  const find = (s: string) => CUISINES.find(([re]) => re.test(s))?.[1];
  const hall = /dining_hall|cafeteria|dining hall|servery|commons|hot lunch|all-you-care/.test(W.text) || W.type === 'dining_hall' || W.type === 'school' || W.type === 'greek';
  if (/concession|stadium/.test(`${W.text} ${kind}`) || W.type === 'stadium') return find(`${kind} ${W.text}`) ?? 'concession';
  if (/contractor|supply company/.test(said) || (!near && /^(warehouse|workshop|auto|utility)$/.test(W.type))) return null;
  if (/post-donation|donor/.test(W.text)) return null;
  const named = `${near?.name ?? ''} ${!W.t && (W.type === 'restaurant' || W.type === 'cafe') ? host : ''}`.toLowerCase();
  if (/bakery|patisserie|crepe/.test(`${kind} ${named}`)) return undefined;
  if (hall && !near && !/coffee|cafe|café/.test(W.text)) return 'cafeteria';
  if (/breakfast area|breakfast room|continental/.test(W.text)) return 'breakfast';
  if (/grill/.test(kind) && !find(kind)) return 'grill';
  const own = find(kind) ?? (/coffee|espresso|donut/.test(kind) ? undefined : /cafe|café/.test(kind) ? 'deli' : find(W.text) ?? find(named));
  if (own) return own;
  if (hall && !/coffee|cafe|café/.test(W.text)) return 'cafeteria';
  if (/snack bar/.test(W.text)) return 'burger';
  if (COFFEE.test(`${kind} ${said}`) || W.type === 'cafe' || (W.k === 'cafe' && !near)) return undefined;
  return 'grill';
}

const EATS = new Set(['cafe', 'restaurant', 'dining', 'bar', 'dining_room']);
const WORK = new Set(['office', 'open_office', 'meeting', 'classroom', 'lecture', 'computer_lab', 'lab', 'workshop', 'studio', 'music']);
const HOMELY = new Set(['bedroom', 'bathroom', 'apartment', 'dorm', 'living', 'restroom']);
const HUSHED = /columbari|mausoleum|crypt|interview room|interrogat|arrangement room|viewing room/;
const VACANT = /no confirmed tenant|vacant|under conversion|occupant unknown/;
const FINE = /wine|cocktail|steak|chophouse|fine dining|jazz|art bar|sushi|\btea\b|indian|live music/;

export function showsOn(f: Floor, r: PRoom, it: Item, rough = false): Shows | undefined {
  const id = idOf(it), S = SHAPES[id];
  if (!S || r.src.home || r.kind === 'reserved' || Array.isArray(r.src.furniture)) return undefined;
  let got = decide(f, r, id, S);
  if (got?.show === 'bare' && (r.src.verified || (r.src.space && !r.src.space.derived) || f.L.provenance?.status === 'verified')) {
    const topic = topicOf(where(f, r));
    got = !topic ? undefined : S.face === 'board' ? { show: 'notes', topic } : S.face === 'screen' && !id.includes('tv_wall') ? { show: 'slide', topic } : undefined;
  }
  return rough ? got : narrow(f, r, id, S, got);
}

const LEFT = /^(restaurant|cafe|bar|workshop|auto)$/;

function narrow(f: Floor, r: PRoom, id: string, S: Shape, got: Shows | undefined): Shows | undefined {
  const board = S.face === 'board';
  if (got ? got.show !== 'notes' && got.show !== 'slide' && got.show !== 'lobby' : !board) return got;
  if (r.kind === 'workshop' || r.kind === 'kitchen_pro' || EATS.has(r.kind) || (!got && forChildren(f, r))) return got;
  if (board && claimedBy(f.plan, r.i) === 'tpl-shared') return got;
  const W = where(f, r);
  if (LEFT.test(W.type) || /workshop/.test(String(r.src.kind))) return got;
  const was = got && 'topic' in got ? got.topic : undefined;
  if (was === 'kitchen') return got;
  const topic = subjectFor({ ...W, tenant: !!W.t }, was, id);
  if (!topic) return got;
  return { show: got && 'topic' in got ? got.show : 'notes', topic };
}

function decide(f: Floor, r: PRoom, id: string, S: Shape): Shows | undefined {
  const W = where(f, r), k = W.k, asked = listedIn(r.src).join(' ');
  const bare: Shows = { show: 'bare' };
  switch (S.face) {
    case 'menu': {
      const m = menuOf(f, r, W);
      return m === null ? bare : m ? { show: 'menu', menu: m } : undefined;
    }
    case 'board': {
      if (forChildren(f, r)) return undefined;
      if (EATS.has(k) || k === 'kitchen_pro' || (k === 'counter' && (W.type === 'restaurant' || W.type === 'cafe'))) {
        if (id === 'acad_chalkboard') return { show: 'menu', menu: menuOf(f, r, W) || 'grill' };
        return k === 'kitchen_pro' ? { show: 'notes', topic: 'kitchen' } : bare;
      }
      const keep = teaches(r);
      if (!keep && (W.type === 'funeral' || HOMELY.has(k) || k === 'worship' || k === 'shop' || k === 'salon' || k === 'gallery' || HUSHED.test(W.text) || VACANT.test(W.text))) return bare;
      if (!keep && k === 'office' && /leasing/.test(W.text) && !/management/.test(W.text)) return bare;
      if (!keep && (k === 'lounge' || k === 'lobby' || k === 'library' || k === 'game_room') && !/study|class|teach|train|meeting|seminar|work/.test(W.text) && !/white_?board|chalk/.test(asked)) return bare;
      if (k === 'fitness' || k === 'gym' || k === 'locker') return { show: 'notes', topic: 'sport' };
      const topic = topicOf(W);
      return topic ? { show: 'notes', topic } : undefined;
    }
    case 'screen': {
      const tv = id === 'home_tv_wall', proj = id === 'acad_projection_screen', topic = topicOf(W);
      if (HUSHED.test(W.text)) return bare;
      if (W.type === 'funeral') return bare;
      if (k === 'worship') return topic ? { show: 'service', topic } : undefined;
      if (proj) return undefined;
      if (k === 'storage' || k === 'kitchen_pro' || (k === 'ballroom' && /parlou?r/.test(W.text) && !/tv|screen|display|televis/.test(asked))) return bare;
      if (/operating|surgery|surgical/.test(W.text) && k === 'clinic') return { show: 'vitals' };
      if (k === 'bar' || k === 'restaurant') {
        return !tv && FINE.test(`${W.trade} ${W.text} ${W.name}`) ? bare : undefined;
      }
      if (k === 'counter' && (W.type === 'restaurant' || W.type === 'cafe')) return { show: 'menu', menu: menuOf(f, r, W) || 'deli' };
      if (k === 'lobby' || k === 'bank') {
        if (/conference|meeting/.test(W.text)) return topic ? { show: 'slide', topic } : undefined;
        if (tv && !topic) return undefined;
        return { show: 'lobby', topic: topic ?? 'office' };
      }
      if (!topic) return undefined;
      if (WORK.has(k) || (k === 'ballroom' && /meeting|conference|train|present/.test(W.text))) {
        if (k === 'ballroom' && topic === 'sport') return undefined;
        return { show: 'slide', topic };
      }
      if (!tv && (k === 'counter' || k === 'ballroom' || k === 'concourse')) return { show: 'lobby', topic };
      return undefined;
    }
    default: { const never: never = S.face; return never; }
  }
}

const SERVICE: Partial<Record<TopicId, string[]>> = {
  church: ['This is the day', 'the Lord has made;', 'let us rejoice.'], jewish: ['Shabbat shalom'], muslim: ['Peace be upon you'], faith: ['Welcome, everyone'],
};
const LOBBY: Partial<Record<TopicId, [string, string]>> = {
  care: ['Welcome', 'Please check in at the front desk|9:00=Check-in|9:15=Now serving A12|9:30=Pharmacy open|All day=Guest Wi-Fi'],
  vet: ['Welcome', 'Please check in with reception|Today=Check in here|Today=Quiet waiting area|Today=Pharmacy pickup|Today=Guest Wi-Fi'],
  civic: ['Now Serving', 'Please take a number|A104=Window 2|A105=Window 5|B221=Window 1|B222=Window 3'],
  safety: ['Welcome', 'Please check in at the front desk|Lobby=Records|Lobby=Visitor badges|Lobby=Lost property|Lobby=Non-emergency help'],
  dental: ['Welcome', 'Please check in at the front desk|Today=Check-in|Today=Cleanings|Today=New patients|Today=Guest Wi-Fi'],
  counseling: ['Welcome', 'Please have a seat|Today=Check in here|Today=Quiet waiting|Today=Appointments|Today=Guest Wi-Fi'],
  insurance: ['Welcome', 'How can we help today?|Open=Auto|Open=Home|Open=Life|Open=Claims'],
  finance: ['Welcome', 'How can we help today?|Open=Checking & savings|Open=Home loans|Open=Small business|Open=Online banking'],
};
function lobbySlide(t: TopicId): Slide {
  const L = LOBBY[t];
  if (!L) return { ...TOPICS[t].slide, title: 'Welcome', sub: TOPICS[t].slide.title === 'Welcome' ? TOPICS[t].slide.sub : 'Please check in at reception' };
  const [sub, ...rows] = L[1].split('|');
  return { title: L[0], sub, tone: TOPICS[t].slide.tone, rows: rows.map((q) => q.split('=') as [string, string]) };
}

const BUDGET = 1_100_000;

export function drawBoards(f: Floor, stage: Stage) {
  const { M, atlas } = stage, k = stage.low ? 0.5 : 1, seed = Math.floor(makeRng(17, f.b.id)() * 1000);
  const made = new Map<string, UV | null>();
  let spent = 0;
  const slot = (key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
    let uv = made.get(key);
    if (uv !== undefined) return uv;
    const W = Math.round(w * k), H = Math.round(h * k);
    uv = null;
    if (spent + W * H <= BUDGET * k * k) {
      uv = addOwn(atlas, `swap|${key}`, W, H, (g) => { g.scale(W / w, H / h); draw(g); });
      if (uv) spent += W * H;
    }
    made.set(key, uv);
    return uv;
  };
  const faces: { it: Item; id: string; S: Shape; r: PRoom; what: Exclude<Shows, { show: 'bare' }>; late: boolean }[] = [];
  for (const it of f.plan.items) {
    const id = idOf(it), S = SHAPES[id], r = S && f.plan.rooms[it.room];
    if (!r) continue;
    const what = showsOn(f, r, it);
    if (!what || what.show === 'bare') continue;
    faces.push({ it, id, S, r, what, late: what.show === 'notes' && !showsOn(f, r, it, true) });
  }
  faces.sort((a, b) => +a.late - +b.late);
  for (const { it, id, S, r, what, late } of faces) {
    const w = it.w * S.w, h = it.h * (S.y1 - S.y0), y = it.h * S.y0, z = it.d / 2 - it.d * S.out - 0.006;
    const span = w / h > 2.4 ? 720 : 480, v = (seed + r.i) % 2;
    let uv: UV | null;
    switch (what.show) {
      case 'notes': {
        const list = TOPICS[what.topic].notes, i = v % list.length, chalk = id === 'acad_chalkboard', key = `n|${what.topic}|${i}|${chalk}|${span}`;
        const twin = () => { for (const [q, u] of made) if (u && q.startsWith(`n|${what.topic}|`) && q.includes(`|${chalk}|`)) return u; return null; };
        uv = (late && !made.has(key) && spent > (BUDGET / 2) * k * k ? twin() : null) ?? slot(key, span, 240, (g) => paintNotes(g, span, 240, list[i], chalk, key)) ?? twin();
        break;
      }
      case 'slide': uv = slot(`s|${what.topic}`, 480, 270, (g) => paintSlide(g, 480, 270, TOPICS[what.topic].slide)); break;
      case 'lobby': uv = slot(`l|${what.topic}`, 480, 270, (g) => paintSlide(g, 480, 270, lobbySlide(what.topic))); break;
      case 'service': uv = slot(`v|${what.topic}`, 480, 270, (g) => paintService(g, 480, 270, SERVICE[what.topic] ?? SERVICE.faith!)); break;
      case 'vitals': uv = slot('vitals', 480, 270, (g) => paintVitals(g, 480, 270)); break;
      case 'menu': uv = S.panels ? slot(`m|${what.menu}`, 720, 330, (g) => paintMenu(g, what.menu)) : slot(`p|${what.menu}|${span}`, span, 240, (g) => paintSpecials(g, span, 240, what.menu)); break;
      default: { const never: never = what; return never; }
    }
    if (!uv) continue;
    M.place(it.x, it.y, it.z, it.yaw); overdrawn.add(it);
    if (S.panels) {
      const step = (it.w * 0.66) / 1.94, du = (uv[2] - uv[0]) / 3;
      for (let i = 0; i < 3; i++) M.quad('sign', 0xffffff, [(1 - i) * step + w / 2, y, z], [-w, 0, 0], [0, h, 0], [uv[0] + i * du, uv[1], uv[0] + (i + 1) * du, uv[3]]);
    } else M.quad('sign', 0xffffff, [w / 2, y, z], [-w, 0, 0], [0, h, 0], uv);
  }
  M.place();
}
