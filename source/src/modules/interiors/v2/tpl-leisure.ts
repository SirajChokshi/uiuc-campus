import { familyOf } from '../arch.ts';
import { branded } from '../gen/brands.ts';
import { rd, rw } from '../geom.ts';
import type { Plan, PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';
import { hold } from './kits-held.ts';
import { tended } from './tpl-light-dusk.ts';
import { lowerCeiling, raiseCeiling } from './tpl-leisure-tpl-ceiling.ts';
import { drawLeisure } from './tpl-leisure-tpl-draw.ts';
import { listed, Missing, words } from './tpl-leisure-tpl-kit.ts';
import { furnish, homely, lightFor, lookFor, type Template } from './tpl-leisure-templates.ts';
import { GROUP, enabled } from './tpl-leisure-tpl-switch.ts';
import type { Floor, Pass } from './pass.ts';
import { grouped, leaves, takes, takesType } from './adopt.ts';

const claimed = new WeakMap<Plan, Map<number, Template>>();
export const templateIn = (plan: Plan, r: PRoom) => claimed.get(plan)?.get(r.i);

const HOMES = /^(apartments|mixed_use|dorm|residence_hall|greek_house)$/;
const WORK = /^(academic|office|lab|civic|hospital|clinic|library)$/;

export function templateOf(f: Floor, r: PRoom): Template | undefined {
  const t = suits(f, r);
  return t && enabled(t) ? t : undefined;
}
grouped('tpl-leisure', (f, r) => { const t = suits(f, r); return t && GROUP[t]; });

function suits(f: Floor, r: PRoom): Template | undefined {
  const s = r.src, raw = String(s.kind ?? '').toLowerCase();
  if (s.unit || r.look?.set || Array.isArray(s.furniture) || (branded(r) && r.kind !== 'fitness') || r.area < 12 || r.area > 2000) return undefined;
  const short = Math.min(rw(r.inner), rd(r.inner));
  if (short < 2.3 || f.opts.local?.(r).length) return undefined;
  const name = String(s.name ?? '').toLowerCase(), text = words(r), has = listed(r), host = String(f.L.kind ?? '');
  const any = (...k: string[]) => k.some((q) => has.has(q));

  if ((r.kind === 'gym' || r.kind === 'fitness') && (any('gymnastics_apparatus') || /gymnastics/.test(name)) && r.area > 300) return 'gymnastics';
  if (r.kind === 'fitness' && /wheelchair|adapted (athletics|sport)|adaptive (athletics|sport)|para.?sport/.test(text) && r.area > 150) return 'adapted';
  if ((raw === 'dance_studio' || ((r.kind === 'fitness' || r.kind === 'studio') && /\b(dance|ballet)\b/.test(name) && !any('treadmill', 'squat_rack'))) && /^(music|fitness|studio)$/.test(r.kind)) {
    const sp = sportOf(s, r.kind);
    return sp === 'yoga' ? 'yoga' : sp === 'cycle' ? 'cycle' : 'dance';
  }
  if (r.kind === 'fitness') {
    const sp = sportOf(s, r.kind);
    if (raw === 'pool' || any('pool_basin', 'hot_tub')) return undefined;
    if (sp === 'yoga' || (raw === 'other' && any('yoga_mat'))) return 'yoga';
    if (sp === 'cycle') return 'cycle';
    if (sp === 'cardio' || /orangetheory|interval/.test(text)) return 'cardio';
    if (sp === 'strength' || /crossfit/.test(name)) return 'weights';
    if (sp === 'therapy' || /therapy|rehab/.test(name)) return 'therapy';
    if (sp === 'mats') return /boxing/.test(name) ? 'gym' : 'dojo';
    if (sp) return undefined;
    return /weight|strength/.test(name) || /strength and conditioning|crew fitness/.test(text) || /fire (station|department)/i.test(`${f.b.name} ${s.tenant ?? ''}`) ? 'weights' : 'gym';
  }
  if (r.kind === 'clinic' && /therapy gym/.test(name) && !any('pool_basin')) return 'therapy';
  if (r.kind === 'studio' && /yoga/.test(name)) return 'yoga';
  if (r.kind === 'theater') {
    if (host === 'civic' || /council|court ?room/.test(name)) return undefined;
    if (raw === 'stage' && r.faces) return any('altar') || /chancel/.test(name) ? 'chancel' : 'boards';
    if (/movie|cinema|screening|film|media/.test(text) || raw === 'other' || (HOMES.test(host) && raw === 'theater')) return 'cinema';
    if (raw === 'auditorium' || any('fixed_lecture_seat', 'lectern') || /lecture|auditorium/.test(name)) return 'auditorium';
    return 'playhouse';
  }
  const named = r.kind === 'lounge' && host !== 'bar' && (/multi.?purpose|community room|event (room|area|space)/.test(name) || (host === 'worship' && any('folding_table'))) && !s.space;
  if (r.kind !== 'ballroom' && !named) return undefined;
  if (sportOf(s, r.kind) || /outdoor|terrace|patio|rooftop/.test(text)) return undefined;
  if (/play ?room|child|kids/.test(text)) return 'kids';
  if (/performance|concert|recital/.test(name) || any('drum_kit')) return 'show';
  if (r.faces && any('mixing_console') && !any('banquet_table', 'bar_counter')) return 'show';
  if (/parlou?r/.test(name)) return 'parlor';
  if (/^(restaurant|bar|cafe)$/.test(host) || /private (party|dining)/.test(text)) return 'party';
  if (/fellowship|parish/.test(text) || host === 'worship' || f.use === 'worship' || /catholic|church(?! st)|newman|jewish|chabad|hillel/i.test(`${f.b.name} ${s.tenant ?? ''}`)) return 'fellowship';
  if (any('sofa') || /team/.test(name) || (named && HOMES.test(host))) return 'clubhouse';
  if (/ballroom|banquet|gala|wedding/.test(name) || raw === 'ballroom') return 'ballroom';
  if (/conference|training|lecture|meeting/.test(name) || /teaching/.test(text) || (/conference|training/.test(text) && WORK.test(host))) return 'conference';
  if (any('banquet_table') || host === 'event_venue' || host === 'hotel' || /event|reception/.test(text)) return short < 6 ? 'party' : 'ballroom';
  if (WORK.test(host)) return name ? 'conference' : 'ballroom';
  if (/^(apartments|mixed_use|dorm)$/.test(host) && !/school|college|institute/i.test(String(s.tenant ?? '')) && !/multi.?purpose/.test(name)) return 'clubhouse';
  return 'community';
}

const seed = (id: string) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);

function dress(f: Floor, r: PRoom, t: Template) {
  const look = lookFor(t, r, seed(f.b.id)), s = r.src, rec = (s.finish && f.L.finishes?.[s.finish]) || {};
  const wall = String(s.wallMaterial || rec.wall || '').toLowerCase(), ceil = String(s.ceilingMaterial || rec.ceiling || '').toLowerCase();
  const c = parseInt(String(s.wallColor || rec.wallColor || '').replace('#', ''), 16), ch = [c >> 16, (c >> 8) & 255, c & 255];
  const bold = Number.isFinite(c) && (Math.max(...ch) < 0x80 || Math.max(...ch) - Math.min(...ch) > 0x60);
  if (/brick|wood|stone|marble|slat/.test(wall) || (bold && !/glass/.test(wall))) {
    delete look.wall; delete look.wc; delete look.accent; delete look.rail;
    look.wainscot = 0;
    if (look.classic) look.classic = false;
  }
  if (/beam|slat|tin_|vault|dome|wood/.test(ceil)) { delete look.ceiling; delete look.cc; }
  else if (r.kind === 'ballroom' && /community|conference|parlor|ballroom/.test(t) && !(t === 'ballroom' && homely(r)) && (familyOf(f.b) === 'historic' || (/coffer/.test(ceil) && t !== 'community' && r.area > 100))) {
    if (look.ceiling !== 'deep_coffer') { look.ceiling = 'coffered_plaster'; delete look.cc; }
    if (look.wall && r.h > 3) look.classic = true;
    if (look.lamp === 'recessed') look.lamp = 'drum';
  }
  r.look = { ...r.look, ...look };
}

export const pass: Pass = {
  plan(_s, plan) {
    for (const r of plan.rooms) {
      if (r.kind !== 'lounge' || r.src.kind !== 'other' || r.src.space || r.look?.set) continue;
      const has = listed(r);
      if (/auditorium/i.test(String(r.src.name ?? '')) && has.has('projection_screen')) { if (enabled('cinema') && takesType('tpl-leisure', 'theater') && !leaves('tpl-leisure', 'group:cinema')) r.kind = 'theater'; }
      else if (has.has('yoga_mat') && enabled('yoga') && takesType('tpl-leisure', 'fitness')) r.kind = 'fitness';
    }
  },
  choose(f) {
    if (!f.opts.modelOf) return;
    for (const r of f.plan.rooms) {
      if (!r.reached || r.src.home || (r.h < 4 && r.area < 150) || !takes('tpl-leisure', f, r)) continue;
      const t = templateOf(f, r);
      if (t === 'adapted') raiseCeiling(f, f.plan, r, 6);
      if (t === 'cinema' && r.area > 200) raiseCeiling(f, f.plan, r, 7);
      if (r.h < 4 || !t || /adapted|auditorium|playhouse|boards|chancel|show|gymnastics/.test(t) || (t === 'cinema' && r.area > 150)) continue;
      lowerCeiling(f.plan, r, t === 'ballroom');
    }
  },
  room(f, r) {
    const t = templateOf(f, r);
    if (!t) return undefined;
    let R;
    try { R = furnish(f, r, t); } catch (e) { if (e instanceof Missing) return undefined; throw e; }
    if (R.items.filter((i) => i.y < 0.1 && (i.solid || i.seat)).length < 2 && t !== 'yoga' && t !== 'dojo' && t !== 'dance') return undefined;
    let m = claimed.get(f.plan);
    if (!m) claimed.set(f.plan, (m = new Map()));
    m.set(r.i, t);
    for (const i of R.items) if (i.model && i.kind === 'art') i.src = i.model.split('|')[0]; else if (i.model) hold(f.plan, r.i, i.model);
    if ((!r.src.space?.look?.floor || r.src.space.derived || r.src.space.features?.some((q) => q.feature === 'pool')) && !branded(r)) dress(f, r, t);
    return R.done();
  },
  owns: (f, r) => !!templateIn(f.plan, r),
  light(f, r, tone) {
    const t = templateIn(f.plan, r);
    if (!t) return undefined;
    tended.add(r);
    const [w, power] = lightFor(t, r), g = 0.93 - w * 0.12, b = 0.86 - w * 0.3, k = 0.9 / (0.2126 + 0.7152 * g + 0.0722 * b);
    return { col: tone.col.clone().setRGB(k, g * k, b * k), power: Math.max(power, Math.min(tone.power, 1.3)) };
  },
  draw(f, stage) {
    const m = claimed.get(f.plan);
    if (!m) return;
    for (const [i, t] of m) for (const l of stage.lamps) if (l.room === i) l.power = Math.max(l.power, 2 * lightFor(t, f.plan.rooms[i])[1]);
    drawLeisure(stage);
  },
};
