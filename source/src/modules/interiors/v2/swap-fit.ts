
import type { Item, Npc } from '../furnish.ts';
import type { PRoom } from '../plan.ts';
import { claimedBy } from './claimed.ts';
import type { Floor } from './pass.ts';
import { behind, beside, gapTo, within } from './props-fit.ts';
import { about, listedIn } from './sense-rooms.ts';
import { senseOf, tenantType, type BuildingType } from './sense-type.ts';
import { RACK, TIERS } from './swap-draw.ts';

export interface Bench {
  f: Floor; r: PRoom; items: Item[]; npcs: Npc[]; turn: number; classic: boolean;
  id: (it: Item) => string;
  free: (it: Item) => boolean;
  plain: (it: Item) => boolean;
  size: (id: string, kind?: string) => number[] | undefined;
  swap: (it: Item, id: string, kind: string, o?: { back?: boolean; keep?: number; wide?: number }) => boolean;
  seat: (it: Item, id: string) => boolean;
  aside: (it: Item, host: Item) => boolean;
  put: (id: string, at: Pick<Item, 'x' | 'y' | 'z' | 'yaw'>) => Item | undefined;
  draw: (it: Item, src: string, size: number[], tint: number) => void;
}

const C = (s: string) => `hd_clutter_${s}`;
const set = (s: string) => new Set(s.split(' '));

const DESKS = set('office open_office meeting');
const HOME = set('apartment living dining_room kitchen bedroom dorm');
const DWELLING = set('house apartments mixed_use dorm greek hotel shelter');
const COOKS = set('house dorm greek union dining_hall worship school hospital shelter community hotel');
const IMAGING = /x-?ray|radiolog|radiograph|imaging|ultrasound|sonograph|\bmri\b|\bpet\b|nuclear medicine|mammogra|\bct\b|surgery|surgical|endoscop/;
const COMPUTING = /quantum|coordinated science|siebel|comput|server|\bdata\b|network|\bit\b|software|ncsa|supercomput|cyber|telecom|informatics|information tech|technolog|fabricat|research|survey|science|r&d|lab/;
const EATERY = /restaurant|cafe|café|tavern|\bbar\b|grill|pizz|bistro|brew|tap ?house|diner/;
const ROLLING = /desk_chair|dorm_chair|chair_task|chair_conference|office_chair|gaming_chair/;
const CLASSROOM = /chair_student/;

interface Here extends Bench { k: string; type: BuildingType; text: string; host: string; shop: string; asked: string; live: Item[] }

const find = (H: Here, re: RegExp) => H.live.filter((o) => re.test(H.id(o)));
const glazed = (H: Here, it: Item, w: number) => H.r.windows.some((o) => { const [u, v] = within(it, o.at[0], o.at[1]); return Math.abs(v + it.d / 2) < 0.7 && Math.abs(u) < (w + o.w) / 2; });

function drawnTo(c: Item, tops: Item[]) {
  const [x, z] = beside(c, 0, 0.5);
  let best: Item | undefined, gap = 0.5;
  for (const t of tops) {
    if (gapTo(t, c.x, c.z) > 0.6) continue;
    const g = gapTo(t, x, z);
    if (g < gap) { gap = g; best = t; }
  }
  return best;
}

function dining(H: Here) {
  const wrong = H.live.filter((c) => c.y < 0.1 && (c.kind === 'office_chair' || ROLLING.test(H.id(c)) || CLASSROOM.test(H.id(c))) && H.plain(c));
  if (!wrong.length) return;
  const tops = H.live.filter((t) => t.y < 0.1 && /^(table|cafe_table|desk|student_desk|reading_table|conference_table)$/.test(t.kind));
  const eats = (t: Item) => (t.kind === 'table' || t.kind === 'cafe_table') && t.h > 0.65 && t.h < 0.85 && !/desk|study|folding|coffee/.test(H.id(t))
    && ((H.k !== 'bedroom' && H.k !== 'dorm') || /dining_table/.test(H.id(t)));
  const chairs = wrong.filter((c) => { const t = drawnTo(c, tops); return !!t && eats(t); });
  if (!chairs.length) return;
  const had = find(H, /dining_chair/)[0];
  const pick = had ? H.id(had) : H.classic || H.type === 'house' ? 'hd_var_com_chair_bistro_a' : 'hd_var_home_dining_chair_a';
  for (const c of chairs) H.seat(c, pick) || H.seat(c, 'home_dining_chair');
}

function bath(H: Here) {
  for (const tub of find(H, /home_bathtub_plain/)) {
    if (!H.free(tub) || behind(H.r, tub) > 0.35 || glazed(H, tub, 1.52)) continue;
    const towel = find(H, /towel_rack/).filter((o) => gapTo(tub, o.x, o.z) < 0.35), was = towel.map((o) => [o.x, o.z]);
    const undo = () => towel.forEach((o, i) => { [o.x, o.z] = was[i]; });
    if (!towel.every((o) => H.aside(o, tub)) || !H.swap(tub, 'home_bathtub', 'bathtub', { back: true, wide: 1.12 })) undo();
  }
}

function plantRoom(H: Here) {
  const files = find(H, /filing_cabinet/).filter(H.free);
  let panels = find(H, /electrical_panel/).length;
  const tool = (it: Item) => H.swap(it, 'util_tool_cabinet', 'custom');
  const steel = (it: Item) => H.swap(it, 'util_storage_cabinet', 'cabinet') || H.swap(it, 'acad_storage_cabinet', 'cabinet');
  const panel = (it: Item) => {
    if (panels >= 3 || behind(H.r, it) >= 0.4 || H.r.h <= 2.55 || glazed(H, it, 1) || !H.swap(it, 'util_electrical_panel', 'custom', { back: true })) return false;
    panels++;
    return true;
  };
  files.forEach((it, i) => {
    const order = [[tool, steel], [panel, steel, tool], [steel, tool], [panel, tool, steel]][i % 4];
    order.some((go) => go(it));
  });
}

const STOCK = [['shop_produce', 'shop_produce'], ['kitchen_pantry', 'kitchen_dishes'], ['kitchen_dishes', 'kitchen_pantry']];

function kitchen(H: Here) {
  if (!COOKS.has(H.type) || EATERY.test(H.text)) return;
  const dishes = /dish/.test(H.text);
  find(H, /util_storage_shelf/).filter(H.free).forEach((it, i) => {
    if (i >= 3) { H.swap(it, 'util_storage_cabinet', 'cabinet'); return; }
    const w = Math.min(1.22, it.w), d = Math.max(0.46, it.d);
    H.draw(it, RACK, [w, 1.85, d], H.turn + i);
    STOCK.forEach((_, t) => STOCK[(t + i) % 3].forEach((what, j) => {
      const g = dishes ? 'kitchen_dishes' : what, s = H.size(C(g));
      if (!s || s[0] > w / 2) return;
      const [x, z] = beside(it, (j ? 1 : -1) * w * 0.245, 0.02);
      H.put(C(g), { x, y: it.y + TIERS[t + 1], z, yaw: it.yaw + ((i + t + j) % 3 - 1) * 0.05 });
    }));
  });
}

function clinic(H: Here) {
  if (!IMAGING.test(H.text) || /massage|chiro|rehab|physical therapy|spa\b/.test(`${H.text} ${H.shop} ${H.host}`)) return;
  for (const t of find(H, /^com_massage_table$/)) if (H.free(t) && !H.npcs.some((n) => n.role === 'sit' && gapTo(t, n.x, n.z) < 0.2)) H.swap(t, 'com_exam_table', 'exam_table', { back: false });
}

function offices(H: Here) {
  const all = `${H.text} ${H.shop} ${H.host}`;
  for (const it of find(H, /acad_server_rack/)) {
    if (!H.free(it) || COMPUTING.test(all) || /server/.test(H.asked)) continue;
    H.swap(it, 'acad_bookshelf_office', 'bookshelf') || H.swap(it, 'acad_filing_cabinet_lateral', 'cabinet');
  }
  if (/nurse|treatment|exam|triage|first aid|infusion|clinician/.test(H.text) || ((H.type === 'clinic' || H.type === 'hospital') && !/business|admin|billing|registration|relations/.test(H.text))) return;
  for (const it of find(H, /hd_clinic_cart/)) if (H.free(it)) H.swap(it, 'acad_filing_cabinet_lateral', 'cabinet', { back: true }) || H.swap(it, 'acad_bookshelf_office', 'bookshelf', { back: true });
}

function labs(H: Here) {
  if (/food|culinary|cook|kitchen|nutrition|dietet|bakery|workshop|machine shop|maker/.test(`${H.text} ${H.host}`)) return;
  for (const it of find(H, /com_chest_freezer/)) if (H.free(it)) H.swap(it, 'home_fridge', 'fridge', { back: true }) || H.swap(it, 'acad_storage_cabinet', 'cabinet', { back: true });
  for (const it of find(H, /com_prep_table/)) if (H.free(it)) H.swap(it, 'hd_var_acad_desk_office_a', 'desk', { keep: 0.745 });
}

export const refits = (k: string) => HOME.has(k) || DESKS.has(k) || /^(bathroom|mechanical|kitchen_pro|clinic|lab|lobby)$/.test(k);

export function refit(B: Bench) {
  const { f, r } = B, k = r.kind;
  const t = r.src.tenant ? f.tenant(r.src.tenant) : undefined;
  const type = (t && tenantType(t)) || senseOf(f).type;
  if (/^(restaurant|cafe|bar)$/.test(type) || (/^(workshop|auto)$/.test(type) && k !== 'mechanical') || /workshop/.test(String(r.src.kind))) return;
  const H: Here = { ...B, k, type, text: about(r.src), host: `${f.b?.name ?? ''} ${f.L.name ?? ''}`.toLowerCase(),
    shop: t ? `${t.name} ${t.subcategory ?? ''}`.toLowerCase() : '', asked: listedIn(r.src).join(' '), live: B.items.slice() };
  if (HOME.has(k)) { if (k !== 'kitchen' || DWELLING.has(type)) dining(H); }
  else if (k === 'bathroom') bath(H);
  else if (k === 'mechanical') plantRoom(H);
  else if (k === 'kitchen_pro') kitchen(H);
  else if (k === 'clinic') clinic(H);
  else if (DESKS.has(k)) { if (!H.live.some((o) => o.src?.startsWith('ruleoffice:'))) offices(H); }
  else if (k === 'lab') { if (claimedBy(f.plan, r.i) !== 'tpl-academic') labs(H); }
  else if (k === 'lobby' && type !== 'dining_hall' && !/cafe|café|coffee|food|snack|concession/.test(H.text)) {
    for (const o of find(H, /com_counter_service/)) if (H.free(o)) H.swap(o, 'acad_reception_desk', 'reception');
  }
}
