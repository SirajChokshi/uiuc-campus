
import { partOf } from '../gen/apartments.ts';
import { branded } from '../gen/brands.ts';
import { curated } from '../gen/dining.ts';
import { zoneOf } from '../gen/spacing.ts';
import { rd, rw } from '../geom.ts';
import type { Plan, PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';
import type { Floor, Laid, Pass } from './pass.ts';
import { hold } from './kits-held.ts';
import { tended } from './tpl-light-dusk.ts';
import { held, wearOf } from './tpl-b-held.ts';
import { settleVisitors } from './tpl-civic-visitors.ts';
import { ON } from './tpl-b-switch.ts';
import { purposeOf } from './sense-purpose.ts';
import { typeOf as houseOf } from './sense-type.ts';
import { Room, Shelf, type Sign } from './tpl-b-room.ts';
import { fit, fitClass, fitFlat } from './tpl-b-rooms.ts';
import { styleOf, type Style, type Type } from './tpl-b-style.ts';

const SKIP = new Set(['osm:way/138519998', 'osm:way/207257553', 'osm:way/742693636', 'osm:way/556871071', 'osm:way/742693634', 'osm:way/265508785', 'osm:way/265508791']);
const OTHER = /elevator|\bstair|vestibule|^corridor|\bcorridor$|passage|outdoor|courtyard|patio|terrace|rooftop|deck\b|garden|vacant|for lease|recording|server|storage|moot|courtroom|\b(music|band|choir|orchestra|dance) (room|studio|rehearsal|space)|kiln|kitchen|simulat|interview|interrogat|holding|ticket|box office|concession|drive.?thr|mail workroom|mail ?room|sorting|burn |smoke ?house/i;

const ODD = /burn (building|tower|prop)|drill tower|firemanship|training prop|greenhouse$|\b(horse|cattle|dairy|swine|sheep|beef|poultry|livestock|calf|bull) barn\b|silo|grain elevator|parking/i;

const shelves = new WeakMap<Plan, Shelf>();
const owned = new WeakMap<PRoom, Style & { sign?: Sign }>();
const ELSEWHERE = /^(workshop|stable|warehouse|storeroom|stockroom|mail_sorting|mailroom|holding_cell|vault|greenhouse|drill_room|terrace|mechanical_room|exam_room|vet_exam_room|practice_room|recording_studio|darkroom|dance_studio|chamber)$/;

export function typeOf(f: Floor, r: PRoom): Type | null {
  const raw = String(r.src.furnishingSet || r.src.kind || '').toLowerCase();
  switch (r.kind) {
    case 'office': return 'office';
    case 'classroom': return 'classroom';
    case 'living': return 'living';
    case 'lounge': return /living room|parlou?r|formal/i.test(r.src.name ?? '') && houseOf(f) === 'greek' ? 'living' : null;
    case 'apartment': { const p = partOf(r); return p?.use === 'shared' && p.made[0] > 0 ? 'living' : null; }
    case 'lobby': return raw === 'vestibule' ? null : 'lobby';
    default: return null;
  }
}

function claim(f: Floor, r: PRoom): Laid | undefined {
  owned.delete(r); held.delete(r);
  const s = r.src, sp = s.space, type = typeOf(f, r), flat = r.kind === 'apartment';
  if (!type || !ON[type] || SKIP.has(f.b.id) || !f.opts.modelOf) return undefined;
  if (s.home || Array.isArray(s.furniture) || r.look?.set || r.faces || branded(r) || zoneOf(r) || curated(f.plan, r)) return undefined;
  if (sp && ((!sp.shared && !sp.derived) || sp.features?.length || sp.layout === 'open')) return undefined;
  const short = Math.min(rw(r.inner), rd(r.inner));
  if (r.area < 6 || r.area > 800 || short < 1.8 || (short < 2.6 && r.area / short > 10)) return undefined;
  if ((!flat && (ODD.test(f.b.name ?? '') || OTHER.test(`${s.name ?? ''} ${s.use ?? ''}`))) || sportOf(s, r.kind)) return undefined;
  if (f.opts.local?.(r).some((w) => !/chair|desk|table/.test(w))) return undefined;
  let S = shelves.get(f.plan);
  if (!S) shelves.set(f.plan, (S = new Shelf(f)));
  if (!flat && ELSEWHERE.test(purposeOf(f, r).id)) return undefined;
  const st = styleOf(f, r, type);
  const take = (R: Room): Laid => { owned.set(r, { ...st, sign: R.sign }); tended.add(r); held.set(r, wearOf(st.line)); settleVisitors(r.src, 'seated'); for (const i of R.items) if (i.model) hold(f.plan, r.i, i.model); return { items: R.items, npcs: R.npcs }; };
  if (type === 'classroom') {
    const want = Math.min(60, Number(s.capacity) || r.area / 3) * 0.7;
    let best: Room | undefined, most = 0;
    for (const [pick, tight] of [[0, false], [1, false], [0, true]] as const) {
      const R = new Room(f, r, tight), n = fitClass(R, S, st, pick);
      if (n > most * 1.15) { best = R; most = n; }
      if (most >= want) break;
    }
    return best && take(best);
  }
  for (const n of flat ? [0, 1, 2] : [0, 1]) {
    const R = new Room(f, r, n > 0);
    if (flat ? fitFlat(R, S, st, n) >= 2 : fit(R, S, st, type)) return take(R);
  }
  return undefined;
}

export const pass: Pass = {
  room: claim,
  owns: (_f, r) => owned.has(r),
  finish(_f, r, fin, finishFor) {
    const st = owned.get(r);
    if (!st || fin.ceil === 'sky' || fin.ceil === 'dome') return;
    if (r.kind === 'apartment' && r.src.space && !r.src.space.derived) return;
    const next = finishFor(r, { ...st.look });
    return fin.floor.startsWith('lib:own:') ? { ...next, floor: fin.floor, fc: fin.fc } : next;
  },
  draw(f, stage) {
    for (const r of f.plan.rooms) {
      const st = owned.get(r), s = st?.sign;
      if (!st || !s) continue;
      const col = (v: string | undefined, or: number) => (v && /^#[0-9a-f]{6}$/i.test(v) ? parseInt(v.slice(1), 16) : or);
      const bg = col(st.work.tenant?.sign?.background, st.look.trim && st.look.trim < 0x808080 ? 0x3a2c24 : 0x24344a), fg = col(st.work.tenant?.sign?.color, 0xf4efe6);
      stage.sign(stage.atlas.label(s.text, bg, fg, Math.round((s.w / s.h) * 2) / 2), s.x, s.y, s.z, s.f[0], s.f[1], s.w, s.h, 0.03);
    }
  },
};
