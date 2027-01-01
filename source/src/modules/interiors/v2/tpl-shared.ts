import type { Business } from '../../../core/data.ts';
import { makeRng } from '../../../core/load.ts';
import type { Look } from '../character.ts';
import { partOf } from '../gen/apartments.ts';
import { branded } from '../gen/brands.ts';
import { curated } from '../gen/wares.ts';
import { clamp, rd, rw } from '../geom.ts';
import { tenantKind } from '../kinds.ts';
import type { Space as Described } from '../looks/spec.ts';
import type { Finish, Stage } from '../looks/stage.ts';
import { shade, type Mat } from '../mesher.ts';
import { Face } from '../ornament.ts';
import { HALF, groundFloor, type Plan, type PRoom, type Wall } from '../plan.ts';
import { grouped } from './adopt.ts';
import { tended } from './light-dusk.ts';
import type { Floor, Laid, Pass, Tone } from './pass.ts';
import { topicOf, writeBoards } from './tpl-shared-boards.ts';
import { own } from './tpl-shared-claims.ts';
import { CHAPTERS, drawTrim, keyOf, lettersOf, type Trim } from './tpl-shared-fittings.ts';
import { Models, Room, seatsIn, type Host } from './tpl-shared-rooms.ts';
import { quiet } from './tpl-shared-signs.ts';
import { Space } from './tpl-shared-space.ts';
import { CUES, HALLS, PAINTS, SETS, STYLE, SUBJECT_ART, type Kit, type Shell, type Style, type Theme } from './tpl-shared-styles.ts';

type Kind = 'hall' | 'rest';
const KIND: Partial<Record<string, Kind>> = { corridor: 'hall', lounge: 'rest' };
const LEAST: Record<Kind, number> = { hall: 4, rest: 7 };

const OTHER = /tunnel|service|loading|dock|back ?stage|utilit|mechanic|clean ?room|containment|garage|parking|ramp|catwalk|bridge|skywalk|kennel|animal|green ?house|barn|airlock|sally|court ?yard|patio|terrace|deck|outdoor|open.air|roof|nursery|mother|lactation|nursing|ablution|wudu|silo|control room|simulat|bedroom|kitchen|courtroom|court room|prayer|chapel|sanctuary|meditat|spa\b|sauna|pool|gym|daycare|child|kids|play ?room|toddler|exhibit|museum|gallery|vault|storage|warehouse|\bshop\b|salon|\bbar\b|smoking|cigar|operating|exam|treatment|infusion|dialysis|recovery|holding|interrogat|interview room|recording|broadcast|server|data cent|dispatch|security|ticket|box office|bowling|arcade|game room|music|rehears|practice|dance|yoga|fitness|craft|sewing|floral|\blab\b|laboratory|visitor cent|pavilion|arena|showroom|karaoke|night ?club|\bvip\b|drill|rescue|\bburn\b|pet wash|tea room|tatami|tanning|nap room|chancel|belfry|attic|porch|garden|retail|commercial (unit|space)|vacant|gaming|casino|escape room|maker/i;
const ASIDE = /(?:outside|beside|near|next to|off|by|behind|over|under|above|below|with|and) (?:the |a |an )?(?:sanctuary|chapel|kitchen\w*|gym\w*|pool|gallery|museum|music|child\w*|kids|fitness\w*|game room)|music (?:room|parlou?r)|game room|pavilion|smoking lounge|with kitchen/gi;
const ENTRY_NOT = /gown|porch|canopy|loggia|genkan|trash|restroom|cart|ticket|under the brick arch|loading|garage/i;
function foyer(f: Floor, r: PRoom, text: string) {
  if (/^(house|parking|industrial)$/.test(f.use) || /passage|corridor|hallway|landing|secure/i.test(text)) return false;
  const wide = Math.min(rw(r.inner), rd(r.inner));
  return (wide >= 4.5 && r.area >= 40) || (r.area >= 30 && /narthex|foyer|lobby/i.test(text) && (wide >= 4.5 || /narthex/i.test(text)));
}
const ODD = /hay|pallet|cage|stall|crib|sewing|stage|pew|altar|treadmill|exam|hospital|bed\b|sink|stove|tent|tractor|vehicle|exercise|ticket|teller|mixing|shopping|microphone|booth|hammock|grill|sauna|toy|mannequin|camera|speaker|back_bar|shower|yoga|3d_printer|balcony|student_desk|workstation|service_counter|bar_counter|prep_table|picnic|bike/;
const LOUNGY = /lounge|living|parlou?r|sitting|seating|common|great room|family room|gathering|social|relax|break ?room|waiting|club ?room|green room|den\b|snug|retreat|hearth|fireside|reception room|drawing room/i;
const GRAND = /^(escalator|balcony|mezzanine|pool|stage|tiered_seating|stair|fountain|rotunda|seating_steps|aquarium|scoreboard|reception)$/;
const GREEK = /fraternity|sorority|^(alpha|beta|gamma|delta|epsilon|zeta|theta|kappa|lambda|sigma|phi|chi|psi|omega|acacia|tau|pi)\b(?!.*(apart|apts))/i;

interface Held { shell: Shell; head?: Wall;   kept: boolean; trim: Trim; topic: string }
const held = new WeakMap<PRoom, Held>();
const stock = new WeakMap<Plan, { M: Models; host: Host; greek: boolean; chapter: [number, number]; paint: [number, number] }>();

const described = (r: PRoom): Described | undefined => (r.src.space && !r.src.space.derived ? r.src.space : undefined);

const THEMES: [RegExp, Theme][] = [
  [/police|public safety|sheriff|fire (station|dep)/, 'safety'],
  [/architect|design (studio|agency)|art (&|and) design|sign shop|photograph|printing|creative/, 'design'],
  [/publish|university press|book ?(store|shop)|newsroom|newspaper/, 'press'],
  [/jewel|boutique|antique|tobaccon|pipe shop|florist|furniture|bridal|gift shop/, 'shop'],
  [/football|basketball|baseball|athletic|softball|volleyball|soccer|locker room|field ?house|recreation cent|sports/, 'sport'],
  [/contractor|plumb|heating|hvac|construction|auto (repair|body)|autoglass|safelite/, 'trade'],
];
const OF_TRADE: Record<string, Theme> = { store: 'shop', grocery: 'shop', restaurant: 'food', fast_food: 'food', cafe: 'food', dessert: 'food', campus_dining: 'food', bar: 'tavern', auto: 'trade', fitness: 'sport' };
const OF_HOST: Record<string, Theme> = { retail: 'shop', convenience: 'shop', grocery: 'shop', restaurant: 'food', fast_food: 'food', cafe: 'food', bar: 'tavern', auto_shop: 'trade', recreation: 'sport' };
const COUNSEL = /counsel|(?<!physical |occupational |massage )therap|psychotherap|psychiatr|mental health|behavioral health/;
const themeIn = (t: string): Theme | undefined => THEMES.find(([re]) => re.test(t.toLowerCase()))?.[1];

function themeOf(f: Floor, r: PRoom): Theme | undefined {
  if (/^(dorm|house|hotel|worship|library|medical)$/.test(f.use)) return undefined;
  const host = String(f.L.kind ?? '').toLowerCase(), name = f.b.name ?? '';
  const campus = /^(academic|research|union|arts|apartments|civic)$/.test(f.use);
  const lone = !campus && f.tenants.length === 1 ? f.tenants[0] : undefined;
  const t: Business | undefined = (r.src.tenant ? f.tenant(r.src.tenant) : undefined) ?? lone;
  if (t?.category && t.category !== 'apartments') {
    if (COUNSEL.test(`${t.subcategory ?? ''} ${t.name ?? ''}`.toLowerCase())) return 'counsel';
    const own = themeIn(`${t.subcategory ?? ''} ${t.name ?? ''}`) ?? OF_TRADE[t.category];
    if (own) return own;
  }
  if (f.use === 'gym' || f.use === 'arena' || f.use === 'stadium') return 'sport';
  if (f.use === 'arts' && /music|perform/i.test(name)) return 'music';
  if (f.use === 'theater') return 'music';
  if (f.use === 'apartments') return undefined;
  if (COUNSEL.test(`${name} ${r.src.name ?? ''}`.toLowerCase())) return 'counsel';
  if (/player|team lounge|athletes/i.test(r.src.name ?? '')) return 'sport';
  const own = themeIn(name) ?? OF_HOST[host];
  return campus && (own === 'shop' || own === 'food' || own === 'tavern') ? undefined : own;
}

function styleOf(f: Floor, r: PRoom, greek: boolean): Style | null {
  const host = String(f.L.kind ?? '').toLowerCase();
  let base = greek ? 'greek' : STYLE[f.use] ?? null;
  if (!base && /fire station/i.test(r.src.name ?? '')) base = 'office';
  if (base && host === 'school') base = 'campus';
  if (base && /power plant|physical plant|motor pool/i.test(f.b.name ?? '')) base = 'works';
  if (base === 'care' && host === 'academic') base = 'campus';
  if (base && described(r)?.look?.classic && !greek) base = 'classic';
  const t = r.src.tenant ? f.tenant(r.src.tenant) : undefined;
  if (!base || !t) return base;
  const k = tenantKind(t), c = `${t.category ?? ''} ${t.name ?? ''}`.toLowerCase();
  if (k === 'clinic' || /dental|medical|clinic|health|doctor/.test(c)) return 'care';
  if (/law|attorney|legal|funeral|insur|bank|financ|wealth|realty/.test(`${c} ${t.subcategory ?? ''}`.toLowerCase())) return 'classic';
  if (r.src.kind === 'study_lounge') return base === 'office' ? 'campus' : base;
  return k ? 'office' : base;
}

function kindOf(f: Floor, r: PRoom): Kind | null {
  const s = r.src, raw = String(s.kind ?? '').toLowerCase(), sp = described(r);
  const entry = r.kind === 'lobby' && raw === 'vestibule', study = r.kind === 'library' && raw === 'study_lounge' && /game|rec(reation)?\b/i.test(`${s.name ?? ''} ${s.use ?? ''}`);
  const k: Kind | undefined = entry ? 'hall' : study ? 'rest' : KIND[r.kind];
  if (!k || r.area < LEAST[k] || r.h < 2.3 || r.faces) return null;
  if (r.look && (!r.src.space || r.look.set)) return null;
  if (Array.isArray(s.furniture) || s.unit || s.home || s.furnishingSet || partOf(r) || branded(r) || curated(f.plan, r)) return null;
  if (f.opts.local?.(r).length) return null;
  if (sp && (sp.stair || sp.features?.some((q) => GRAND.test(q.feature)) || sp.furniture?.some((q) => /^(stacks|stove|vanity|bed|counter)$/.test(q.kind)))) return null;
  if (sp && k === 'rest' && sp.furniture?.some((q) => q.kind === 'conference_table')) return null;
  const text = `${s.name ?? ''} ${s.use ?? ''}`;
  if (entry) return r.area > 150 || foyer(f, r, text) || ENTRY_NOT.test(text) || (Array.isArray(s.furnishings) && s.furnishings.some((q) => ODD.test(String(q?.item ?? '')))) ? null : k;
  if (OTHER.test(`${raw.replace(/_/g, ' ')} ${k === 'rest' ? text.replace(ASIDE, ' ') : text}`)) return null;
  if (k === 'hall') return r.area > 3000 ? null : k;
  if (Math.min(rw(r.inner), rd(r.inner)) < 1.5 || r.area > (sp || /apartments|dorm/.test(f.use) ? 800 : 400)) return null;
  if (raw === 'other' && !LOUNGY.test(text)) return null;
  if (Array.isArray(s.furnishings) && s.furnishings.some((q) => ODD.test(String(q?.item ?? '')))) return null;
  return k;
}

function kitFor(K: Kit, sp: Described | undefined, M: Models): Kit {
  if (!sp?.furniture?.length) return K;
  const out = { ...K };
  const pick = (slot: 'sofa' | 'chair' | 'low' | 'rug' | 'stool' | 'table' | 'round' | 'screen', kinds: string[], as: string, ok: (w: number, h: number) => boolean = () => true) => {
    for (const q of sp.furniture!) {
      if (!q.asset?.startsWith('furn_') || !kinds.includes(q.kind)) continue;
      const id = q.asset.slice(5), p = M.get(id, as);
      if (p && ok(p.w, p.h)) { out[slot] = id; return; }
    }
  };
  pick('sofa', ['sofa'], 'sofa', (w) => w > 1.4 && w < 3);
  pick('chair', ['armchair'], 'armchair', (w) => w > 0.6 && w < 1.1);
  pick('low', ['coffee_table'], 'coffee_table', (w, h) => w > 0.7 && w < 1.5 && h < 0.6);
  pick('rug', ['rug'], 'rug');
  pick('stool', ['chair', 'office_chair'], 'chair', (w) => w < 0.7);
  pick('table', ['table'], 'table', (w, h) => w >= 1.2 && w < 3 && h < 0.9);
  pick('round', ['cafe_table', 'table'], 'cafe_table', (w, h) => w < 1.2 && w > 0.6 && h < 0.9);
  pick('screen', ['wall_tv'], 'wall_tv');
  return out;
}

const seated = (l: Laid['items']) => l.reduce((n, i) => n + seatsIn(i), 0);

function room(f: Floor, r: PRoom, usual: () => Laid): Laid | undefined {
  const k = kindOf(f, r);
  if (!k) return undefined;
  let F = stock.get(f.plan);
  if (!F) {
    const host = String(f.L.kind ?? '').toLowerCase(), name = f.b.name ?? f.L.name ?? '';
    const greek = host === 'greek_house' || ((f.use === 'dorm' || f.use === 'house') && GREEK.test(name));
    stock.set(f.plan, (F = {
      M: new Models(f), greek, chapter: CHAPTERS[Math.floor(makeRng(3, f.b.id)() * CHAPTERS.length)], paint: PAINTS[Math.floor(makeRng(8, f.b.id)() * PAINTS.length)],
      host: {
        church: f.use === 'worship' && /church|chapel|cathedral|lutheran|methodist|catholic|baptist|presbyterian|newman|ministr|christian|episcopal|wesley|mckinley/i.test(name),
        house: greek || f.use === 'house' || host === 'house', school: host === 'school' || /high school|middle school/i.test(name),
        sport: f.use === 'gym' || f.use === 'arena' || f.use === 'stadium' || host === 'recreation', entry: f.plan.floor === groundFloor(f.L),
        mailroom: f.plan.rooms.some((q) => q.kind === 'mailroom' || (q.kind === 'lobby' && q.src.kind !== 'vestibule' && q.area > 20)),
      },
    }));
  }
  const base = styleOf(f, r, F.greek), M = F.M;
  if (!base || !M.get('home_plant', 'plant')) return undefined;
  const sp = described(r), kept = !!sp, trade = F.greek ? undefined : themeOf(f, r);
  if (trade && /^(shop|food|tavern|trade)$/.test(trade) && !(k === 'hall' && f.use === 'apartments')) return undefined;
  if (k !== 'hall' && (f.use === 'commercial' || f.use === 'dining') && !trade && !r.src.tenant && f.tenants.length !== 1) return undefined;
  const theme = trade === 'counsel' ? trade : base === 'care' || r.src.kind === 'study_lounge' || sp?.look?.classic ? undefined : trade, cue = theme && CUES[theme];
  const style = cue && k !== 'hall' ? cue.style : base;
  const t = r.src.tenant ? f.tenant(r.src.tenant) : undefined, about = `${r.src.name ?? ''} ${r.src.use ?? ''} ${t ? `${t.name ?? ''} ${t.subcategory ?? ''}` : `${f.b.name ?? ''} ${f.L.name ?? ''}`}`;
  let topic = topicOf(about, style, theme, f.use === 'civic');
  const art = !cue && (style === 'campus' || style === 'lab') ? SUBJECT_ART[topic] : undefined;
  if (/study/.test(`${r.src.kind} ${r.src.name ?? ''}`) && /^(campus|business|civic)$/.test(topic)) topic = 'study';
  const R = makeRng(17, `tpl:${f.b.id}:${r.src.id}`), K = kitFor(cue ? { ...SETS[style], ...(k === 'hall' ? { art: cue.kit.art ?? SETS[style].art } : cue.kit) } : art ? { ...SETS[style], art } : SETS[style], sp, M);
  const S = new Space(f, r, [], [], Math.floor(R() * 97), k === 'hall'), T = new Room(S, M, K, style, R, (f.opts.density ?? 1) < 1, F.host, theme);
  if (!(k === 'hall' ? T.corridor() : T.lounge())) return undefined;
  if (k === 'hall' ? S.added.length < 3 : seated(S.added) < seated(usual().items) * 0.8) return undefined;
  const seats = S.added.filter((i) => i.seat && (i.kind === 'chair' || i.kind === 'office_chair'));
  if (k !== 'hall' && seats.length >= 6) {
    const door = r.doors[0]?.at ?? r.spot, far = (i: (typeof seats)[number]) => Math.hypot(i.x - door[0], i.z - door[1]);
    const a = seats.slice().sort((p, q) => far(q) - far(p))[Math.floor(R() * Math.min(4, seats.length))];
    const b = seats.length >= 10 ? seats.find((i) => i !== a && Math.hypot(i.x - a.x, i.z - a.z) < 1.8 && Math.abs(Math.sin(i.yaw - a.yaw)) + (1 - Math.cos(i.yaw - a.yaw)) > 0.5) : undefined;
    for (const q of b ? [a, b] : [a]) S.people.push({ x: q.x, z: q.z, yaw: q.yaw, role: 'sit', room: r.i });
  }
  if (k === 'hall' && !kept && (style === 'flats' || style === 'hotel')) quiet.add(r);
  const H = HALLS[style], [c, c2] = style === 'greek' ? F.chapter : theme === 'sport' ? [0x13294b, 0xe8602c] : [H.c, H.c2];
  const shell = k === 'hall' && style === 'flats' ? { ...K.hall, look: { ...K.hall.look, wc: F.paint[0] } } : K[k];
  const bay = style === 'flats' ? F.paint[1] : { hotel: 0x8a7462, dorm: 0x7c8ca4, office: 0x8c948a, lab: 0x8498a8 }[style as string] ?? 0x8c948a;
  held.set(r, { shell, head: T.head, kept, topic, trim: { fitted: S.fitted, runners: T.runners, bays: T.bays, beams: T.beams, mats: T.mats, bay, c, c2, wood: H.wood, letters: lettersOf(f.b.name ?? ''), modern: style === 'flats' } });
  own(f.plan, r);
  return { items: S.added, npcs: S.people };
}

function finish(_f: Floor, r: PRoom, fin: Finish, finishFor: Stage['finishFor']): Finish | void {
  const h = held.get(r);
  if (!h || h.kept || fin.ceil === 'sky' || fin.ceil === 'dome') return;
  const look: Look = { ...h.shell.look };
  if ((look.lamp === 'chandelier' || look.lamp === 'pendant') && r.h < 2.8) look.lamp = 'recessed';
  const src = { ...r.src, floorMaterial: undefined, wallMaterial: undefined, wallColor: undefined, ceilingMaterial: undefined, finish: undefined };
  if (r.kind === 'lobby' && look.wc !== undefined) look.accent = shade(look.wc, 0.93);
  return finishFor({ ...r, src } as PRoom, look);
}

function light(_f: Floor, r: PRoom, tone: Tone): Tone | void {
  const h = held.get(r);
  if (!h) return;
  tended.add(r);
  if (h.kept) return { col: tone.col, power: Math.max(tone.power, 1.05) };
  const w = h.shell.warm, g = 0.93 - w * 0.12, b = 0.86 - w * 0.3, k = 0.9 / (0.2126 + 0.7152 * g + 0.0722 * b);
  return { col: tone.col.clone().setRGB(k, g * k, b * k), power: h.shell.power };
}

function draw(_f: Floor, st: Stage) {
  const { M, plan } = st;
  let live: Set<string> | undefined, boards: Map<number, typeof plan.items> | undefined;
  for (const r of plan.rooms) {
    const h = held.get(r);
    if (!h) continue;
    if (r.kind !== 'corridor') {
      if (!boards) { boards = new Map(); for (const i of plan.items) if (i.kind === 'whiteboard') (boards.get(i.room) ?? boards.set(i.room, []).get(i.room)!).push(i); }
      const mine = boards.get(r.i);
      if (mine) writeBoards(st, mine, h.topic, r.i);
    }
    if (h.trim.fitted.length || h.trim.runners.length || h.trim.bays.length || h.trim.beams.length || h.trim.mats.length) drawTrim(st, r, h.trim, (live ??= new Set(plan.items.filter((i) => !i.model).map(keyOf))));
    const { accent, dado, warm, power } = h.shell;
    const enc = Math.round(255 * (0.95 - warm * 0.15)), col = (255 << 16) | (Math.round(255 * (0.97 - warm * 0.06)) << 8) | enc;
    let lamps = 0;
    for (const l of st.lamps) if (l.room === r.i) { l.color = col; l.power = Math.max(l.power, 2 * power); lamps++; }
    if (r.area > 40 && st.lamps.length < 260) {
      const G = plan.grid, here = st.lamps.filter((l) => l.room === r.i).map((l) => plan.frame.toLocal(l.x, l.z));
      for (let x = r.box.x0 + 1; x < r.box.x1 && lamps < 12; x += 2) for (let z = r.box.z0 + 1; z < r.box.z1 && lamps < 12; z += 2) {
        const q = G.idx(x, z);
        if (q < 0 || plan.cellRoom[q] !== r.i || here.some((p) => Math.hypot(p[0] - x, p[1] - z) < 10)) continue;
        here.push([x, z]); lamps++;
        st.lamps.push({ ...st.W(x, Math.max(2.2, Math.min(r.h - 0.7, 6)), z), color: col, power: 2 * power, range: clamp(r.h * 2.6, 7, 20), room: r.i });
      }
    }
    if (h.kept || (!accent && dado === undefined)) continue;
    let skin: { mat: Mat; c: number } | null = null;
    if (accent && h.head) {
      if (accent.mat === 'wall_paint') skin = { mat: 'wall_paint', c: accent.c };
      else { const s = st.surf.surface(accent.mat); skin = s ? { mat: s.mat, c: 0xffffff } : { mat: 'wood', c: 0x8a6444 }; }
    }
    for (const w of r.walls) {
      const feat = skin && w === h.head;
      if (!feat && dado === undefined) continue;
      const ext = w.left < 0 || w.right < 0, sg = w.left === r.i ? 1 : -1, F = new Face(M, ext ? 0 : sg * HALF, sg);
      M.place(w.a[0], 0, w.a[1], Math.atan2(-w.dz, w.dx));
      const cuts = w.cuts.slice().sort((p, q) => p.t0 - q.t0), spans: [number, number, number, number][] = [];
      let t = 0;
      for (const c of cuts) {
        const t0 = Math.max(c.t0, t);
        if (c.t1 <= t0) continue;
        if (t0 > t) spans.push([t, t0, 0, r.h]);
        if (c.y0 > 0) spans.push([t0, c.t1, 0, c.y0]);
        if (c.y1 < r.h - 0.01) spans.push([t0, c.t1, c.y1, r.h]);
        t = c.t1;
      }
      if (w.len > t) spans.push([t, w.len, 0, r.h]);
      for (const [a, b, y0, y1] of spans) {
        if (feat) F.flat(skin!.mat, skin!.c, a, b, y0, y1, 0.006, y0 < 0.01 ? 0.8 : 1, 0.95);
        else if (dado !== undefined && y0 < 0.01) F.flat('wall_paint', dado, a, b, 0, Math.min(y1, 0.95), 0.006, 0.8, 1);
      }
    }
    M.place();
  }
}

grouped('tpl-shared', (f, r) => { const k = kindOf(f, r); return k === 'hall' ? 'corridor' : k === 'rest' ? 'lounge' : undefined; });

export const pass: Pass = { room, owns: (_f, r) => held.has(r), finish, light, draw };
