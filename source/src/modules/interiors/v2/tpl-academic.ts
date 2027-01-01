import type { XZ } from '../../../core/data.ts';
import { makeRng } from '../../../core/load.ts';
import type { InteriorLayout, InteriorRoom } from '../api.ts';
import type { Look } from '../character.ts';
import { partOf } from '../gen/apartments.ts';
import { branded } from '../gen/brands.ts';
import { curated } from '../gen/dining.ts';
import { zoneOf } from '../gen/spacing.ts';
import { rd, rw, type Rect } from '../geom.ts';
import { tenantKind } from '../kinds.ts';
import type { Plan, PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';
import { drawSketches } from './tpl-academic-boards.ts';
import { bookish, captionOf, drawPanels, hangThemed, mark, themeOf, themed, type Panel } from './tpl-academic-character.ts';
import { Fit } from './tpl-academic-fit.ts';
import { foreign, labOf, misfiled, prevailing } from './tpl-academic-fields.ts';
import { drawGear, drawnGear } from './tpl-academic-gear.ts';
import { lab } from './tpl-academic-labs.ts';
import { liveIn, type Habit } from './tpl-academic-lived.ts';
import { CAFE, CHILDREN, labScheme, schemeFor, styleOf, type Scheme } from './tpl-academic-looks.ts';
import { dress, finishOf, toneOf, wear } from './tpl-academic-shell.ts';
import { coffeehouse, computers, lounge, music, reading, stacks, study, throughout } from './tpl-academic-study.ts';
import { children, kidsOf, seminar } from './tpl-academic-teach.ts';
import { grouped } from './adopt.ts';
import { LAYS, useOf } from './tpl-academic-uses.ts';
import { eraOf } from './kits.ts';
import type { Floor, Laid, Pass } from './pass.ts';

export type Template = 'lab' | 'computers' | 'study' | 'lounge' | 'reading' | 'stacks' | 'seminar' | 'children';
const OF: Record<string, [Template, string]> = {
  research_lab: ['lab', 'lab'], teaching_lab: ['lab', 'lab'], lab: ['lab', 'lab'],
  computer_lab: ['computers', 'computer_lab'],
  study_room: ['study', 'meeting'], study_lounge: ['lounge', 'library'],
  reading_room: ['reading', 'library'], library: ['reading', 'library'], stacks: ['stacks', 'library'],
};

const GROUP: Record<Template, string> = { lab: 'lab', computers: 'computers', study: 'study', lounge: 'study', reading: 'library', stacks: 'library', seminar: 'seminar', children: 'children' };
grouped('tpl-academic', (_f, r) => { const hit = Object.hasOwn(OF, r.src.kind) ? OF[r.src.kind] : undefined; return hit && hit[1] === r.kind ? GROUP[hit[0]] : undefined; });

const OWN = /vacant|unassigned|unfinished|shell space|\bmri\b|vivarium|animal (holding|colony|housing)|courtroom|moot|dance|rehears|recording|broadcast|darkroom|kiln|caf[eé]\b|coffee shop|toddler|infant|children's|outdoor|rooftop|terrace/;
const OWN_KIT = /kiln|aquarium|grand_stair|stage_platform|bleachers|tractor|pallet_rack|coffee_bar|bar_counter|service_counter|checkout_counter|music_stand|ping_pong|foosball|^range$|washer|shower/;
const SPECIAL = /^(clean|anatomy|testing|growth|livestock)$/;

const OWN_LIBRARY = /vacant|unassigned|unfinished|children's (area|room|library|section)|outdoor|rooftop|terrace/;
const OWN_LIBRARY_KIT = /grand_stair|stage_platform|bleachers|coffee_bar|bar_counter|music_stand|ping_pong|foosball/;

interface Claim { what: Template; scheme: Scheme; feature?: XZ; mats: Rect[]; panels: Panel[]; src: InteriorRoom; look?: Look }
const claims = new WeakMap<Plan, Map<number, Claim>>();

export const claimedBy = (plan: Plan, r: PRoom) => claims.get(plan)?.get(r.i)?.what;

const fields = new WeakMap<InteriorLayout, string>();
function about(L: InteriorLayout) {
  let s = fields.get(L);
  if (s === undefined) fields.set(L, (s = prevailing((L.floors ?? []).flatMap((f) => f.rooms.filter((r) => OF[r.kind]?.[0] === 'lab').map((r) => `${r.name ?? ''} ${r.use ?? ''}`.toLowerCase().trim())).filter(Boolean))));
  return s;
}

function furnish(f: Floor, r: PRoom, props = true): Laid | undefined {
  let mine = claims.get(f.plan);
  const old = mine?.get(r.i);
  if (old) { r.src = old.src; r.look = old.look; mine!.delete(r.i); }
  const s = r.src;
  if (!f.opts.modelOf) return undefined;
  const sp = s.space, t = `${s.name ?? ''} ${s.use ?? ''}`.toLowerCase();
  const wants = (Array.isArray(s.furnishings) ? s.furnishings : []).map((q) => String(q?.item ?? '').toLowerCase()).filter(Boolean);
  const host = String(f.L.kind || f.b.kind || '').toLowerCase();
  let hit = Object.hasOwn(OF, s.kind) ? OF[s.kind] : undefined;
  const kids = r.area >= 12 && (!hit || hit[0] === 'reading') ? kidsOf(s.kind, t, wants) : undefined;
  if (kids) hit = ['children', r.kind];
  if (!hit && r.kind === 'meeting' && (s.capacity ?? 0) >= 24 && r.area >= 40 && !/trial|advocacy|sensory|reception|for rent/.test(t) && (s.kind === 'seminar_room' || (s.kind === 'conference_room' && /academic|lab|research|school|library/.test(host)))) hit = ['seminar', 'meeting'];
  if (!hit || hit[1] !== r.kind) return undefined;
  const what = hit[0];
  if (r.area < 4.5 || Math.min(rw(r.inner), rd(r.inner)) < 1.7) return undefined;
  if (Array.isArray(s.furniture) || s.unit || s.furnishingSet || r.faces || r.look?.set || branded(r) || partOf(r) || zoneOf(r) || curated(f.plan, r)) return undefined;
  if (sp && !sp.derived && (!sp.shared || sp.features?.length || sp.density === 'sparse')) return undefined;
  const books = what === 'reading' || what === 'stacks';
  if (host === 'retail' || (!kids && (books ? OWN_LIBRARY : OWN).test(t)) || sportOf(s, r.kind) || f.opts.local?.(r).some((w) => w !== 'chair')) return undefined;
  const where = (f.L.name ?? '').toLowerCase();
  if (what === 'lab' && foreign(t, where, wants)) return undefined;
  const odd = what === 'computers' ? misfiled(t) : undefined, bench = what === 'lab' || !!odd;
  const use = props && (what === 'study' || what === 'lounge') ? useOf(t) : undefined;
  const kind = odd ?? (what === 'lab' ? labOf(t, where, wants, about(f.L), Math.floor(makeRng(7, `lab:${f.b.id}:${s.id}`)() * 12)) : 'wet');
  if (!SPECIAL.test(kind) && wants.some((w) => (books ? OWN_LIBRARY_KIT : OWN_KIT).test(w))) return undefined;
  const biz = s.tenant ? f.tenant(s.tenant) : undefined;
  if (biz && /^(restaurant|cafe|bar|shop|salon|bank)$/.test(tenantKind(biz) ?? '')) return undefined;

  const n = Math.floor(makeRng(5, `academic:${f.b.id}`)() * 12);
  const house = /greek/.test(host) || f.use === 'house' || (f.use === 'worship' && eraOf(f) !== 'modern');
  const homely = house || f.use === 'apartments' || f.use === 'dorm' || f.use === 'hotel';
  const style = styleOf(/stadium|arena|recreation/.test(host) ? 'modern' : eraOf(f), house && what !== 'seminar');
  const cafe = (what === 'lounge' || what === 'study' || what === 'reading') && (host === 'cafe' || /espresso|coffee ?house|caf[eé]\b/.test((f.L.name ?? '').toLowerCase()));
  const plain = bench ? labScheme(kind, n) : kids ? CHILDREN[kids] : cafe ? CAFE : schemeFor(style, what === 'study' ? 'study' : what === 'computers' || what === 'seminar' ? 'computers' : 'library', n);
  const place = f.L.name || f.b.name || '';
  const theme = bench || kids || cafe ? undefined : themeOf(t, `${place} ${biz?.name ?? ''}`.toLowerCase(), host);
  const scheme = theme ? themed(plain, theme) : plain;
  const a = new Fit(f, r, scheme.kit);
  a.dado = scheme.dado?.[1] ?? 0;
  const taught = what === 'computers' || what === 'seminar';
  const sign = () => { if (theme && what !== 'stacks') mark(a, theme, captionOf(place), taught || (theme === 'music' && what === 'reading'), props && !use); };
  if (!taught) sign();
  if (cafe) throughout(a, coffeehouse, 0, false);
  else if (odd) lab(a, odd);
  else if (use) throughout(a, LAYS[use], 0, !a.panels.length);
  else switch (what) {
    case 'lab': a.about = about(f.L); lab(a, kind === 'support' && s.kind === 'teaching_lab' ? 'wet' : kind); break;
    case 'computers': throughout(a, (q) => computers(q, homely), 0, !theme); break;
    case 'study': throughout(a, (q) => study(q, homely, props && bookish(theme)), r.area > 14 ? 3 : 0, !a.panels.length); break;
    case 'lounge': throughout(a, (q) => lounge(q, homely), 6, !a.panels.length); break;
    case 'reading': throughout(a, (q) => (theme === 'music' ? music(q) : reading(q, house)), Math.min(30, Math.round(r.area / 3)), !a.panels.length); break;
    case 'seminar': throughout(a, seminar, 0, !theme); break;
    case 'children': throughout(a, (q) => children(q, kids!), 0, false); break;
    case 'stacks': throughout(a, stacks, 12); break;
    default: { const never: never = what; return never; }
  }
  if (taught) sign();
  if (theme && what !== 'stacks') hangThemed(a, theme);
  if (cafe || what === 'study' || what === 'lounge' || what === 'reading') {
    const habit: Habit = cafe ? 'cafe' : /game/.test(t) ? 'games' : theme === 'law' ? 'law' : bookish(theme) || what === 'reading' ? 'quiet' : homely ? 'home' : 'study';
    liveIn(a, habit);
  }
  if (a.cover < (kids ? 0.03 : r.area >= 8 ? 0.08 : 0.04) || a.items.some((i) => !i.model && i.solid && !drawnGear(i)) || !a.items.some((i) => kids || (what === 'lab' ? /bench|table|hood|desk|machine|rig/ : /table|desk|bench|shelf|stacks/).test(i.kind))) return (theme || use) && props ? furnish(f, r, false) : undefined;
  a.items = a.items.filter((i) => i.model || drawnGear(i));

  if (!mine) claims.set(f.plan, (mine = new Map()));
  mine.set(r.i, { what, scheme, feature: a.feature, mats: a.mats, panels: a.panels, src: s, look: r.look });
  r.look = wear(scheme, r);
  return a.laid();
}

export const pass: Pass = {
  room: (f, r) => furnish(f, r),
  owns: (f, r) => !!claimedBy(f.plan, r),
  finish(f, r, fin, finishFor) { const c = claims.get(f.plan)?.get(r.i); return c && finishOf(c.scheme, r, fin, finishFor); },
  light(f, r, tone) { const c = claims.get(f.plan)?.get(r.i); return c && toneOf(c.scheme, r, tone); },
  draw(f, st) {
    const mine = claims.get(f.plan);
    if (!mine) return;
    for (const [i, c] of mine) { dress(st, f.plan.rooms[i], c.scheme, c.feature, c.mats); drawPanels(st, i, c.panels); }
    drawGear(st.M, f.plan.items, mine, !st.low);
    drawSketches(st, f.plan.items, mine);
  },
};
