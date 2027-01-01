import { branded } from '../gen/brands.ts';
import type { PRoom } from '../plan.ts';
import type { Site } from './pass.ts';

export type Template =
  | 'church' | 'chapel' | 'children' | 'quiet' | 'mosque' | 'synagogue' | 'seating' | 'columbarium'
  | 'oldmasters' | 'contemporary' | 'photos' | 'museum' | 'history' | 'sports' | 'nature' | 'study' | 'science' | 'instruments' | 'archive' | 'service' | 'salvage'
  | 'painting' | 'classroom' | 'private' | 'sculpture' | 'ceramics' | 'architecture' | 'design' | 'print' | 'textile' | 'photo' | 'darkroom' | 'craft'
  | 'lecture'
  | 'practice' | 'tutor' | 'band' | 'choir' | 'radio' | 'recording' | 'editing' | 'tv';

export function templateOf(s: Site, r: PRoom): Template | null {
  if (r.kind !== 'worship' && r.kind !== 'gallery' && r.kind !== 'studio' && r.kind !== 'lecture' && r.kind !== 'theater' && r.kind !== 'music') return null;
  const src = r.src, raw = String(src.kind ?? '').toLowerCase();
  if (src.home || src.unit || Array.isArray(src.furniture) || (src.space && !src.space.derived) || r.look || r.faces || branded(r) || r.area < (r.kind === 'music' ? 5 : 7) || raw === 'observatory_dome') return null;
  const own = `${src.name ?? ''} ${src.use ?? ''}`.toLowerCase(), host = `${s.L.name ?? ''} ${s.b.name ?? ''}`.toLowerCase();
  const t = src.tenant ? s.tenant(src.tenant) : undefined, trade = t ? `${t.name} ${t.subcategory ?? ''}`.toLowerCase() : '';
  const has = (re: RegExp) => Array.isArray(src.furnishings) && src.furnishings.some((q) => re.test(q?.item ?? ''));
  const all = `${own} ${trade}`;
  if (/crypt|columbari|niches/.test(own)) return 'columbarium';

  if (r.kind === 'lecture' || r.kind === 'theater') {
    if (raw === 'chapter_room' || /courtroom/.test(own) || (s.b.id === 'osm:way/138519998' && s.L.floors.find((q) => q.rooms.includes(src))?.level === 0)) return null;
    if (r.kind === 'lecture') return 'lecture';
    const fixed = has(/fixed_lecture_seat/);
    if (raw !== 'auditorium' || /recital|concert|balcon|theat|council|chamber/.test(String(src.name ?? '').toLowerCase())) return null;
    if (!fixed && has(/^(stage|stage_curtain|grand_piano|organ|piano|theater_seat)$/)) return null;
    return fixed || /^(academic|research|library|medical)$/.test(s.use) ? 'lecture' : null;
  }

  if (r.kind === 'music') {
    if (/dance/.test(raw) || /dance|yoga/.test(own) || has(/carillon|ballet|yoga/)) return null;
    if (r.area < 30) return 'practice';
    if (raw === 'practice_room' && !/activity/.test(own)) return r.area < 45 ? 'practice' : 'tutor';
    return /choir|choral|chorus/.test(own) || s.use === 'worship' ? 'choir' : 'band';
  }

  if (r.kind === 'worship') {
    if (/mosque|islamic|masjid|musalla/.test(own + host) || has(/minbar/)) return 'mosque';
    if (/synagogue|jewish|chabad|hillel/.test(own + host) || has(/torah/)) return 'synagogue';
    const name = String(src.name ?? '').toLowerCase();
    if (/multi-?faith|interfaith|observance/.test(own) || has(/prayer_rug/) || (!/chapel/.test(name) && (/meditation|reflection/.test(own) || s.use === 'medical'))) return 'quiet';
    if (/children|kids/.test(own)) return 'children';
    if (/balcony|under the|rear of/.test(own)) return 'seating';
    return r.area < 90 && (raw === 'chapel' || r.area < 35) ? 'chapel' : 'church';
  }

  if (r.kind === 'gallery') {
    if (/study/.test(own)) return 'study';
    if (s.use === 'gym' || s.use === 'stadium' || s.use === 'arena' || /champions|hall of fame|athletic|football|tennis|golf/.test(all) || /golf|tennis|football/.test(host)) return 'sports';
    if (/pollinat|natural history|nature|insect/.test(own + host)) return 'nature';
    if (/salvage|architectural preservation|preservation museum/.test(all + host)) return 'salvage';
    if (/woese|genom|\bigb\b|microbio|biolog|science|chemistry|physics|astronom|engineer/.test(all + host) && !has(/artwork/)) return 'science';
    if (/instrument collection|musical instrument|sousa|\bband\b|music|orchestra/.test(all + host) && raw === 'exhibit') return 'instruments';
    if (/archiv|special collections/.test(all + host)) return 'archive';
    if (/firefight|fire service|\bfsi\b|police|sheriff|veteran|military/.test(all + host)) return 'service';
    if (/photograph/.test(all) && raw !== 'exhibit') return 'photos';
    if (/ancient|andean|africa|decorative arts|antiquit|archaeolog/.test(own)) return 'museum';
    if (raw === 'exhibit' || (/histor|memorial|archiv|legacy|museum/.test(own) && !has(/artwork/))) return 'history';
    if (/before 19|european|old master/.test(own)) return 'oldmasters';
    return 'contemporary';
  }

  if (/yoga|fitness|tattoo|massage|dance|pilates|martial/.test(all) || has(/yoga|massage/)) return null;
  if (/music|recording|audio|radio|podcast|\bfm\b|on-air|broadcast|television|\btv\b|will-tv|dj|beat|editing|composition|electroacoustic|ambisonic|multimedia|filmmak|media studio|performing arts|voicing|campbell hall|wcia/.test(`${all} ${host}`) || has(/piano|mixing_console|microphone|dj_booth|music_stand/)) {
    if (/voicing/.test(own)) return null;
    if (has(/dj_booth/) && has(/mixing_console/)) return 'recording';
    if (/editing|audio lab|recording lab|multimedia|beatmaking/.test(own)) return 'editing';
    if (/radio|podcast|\bfm\b|on-air/.test(all) || /\bfm\b/.test(host)) return 'radio';
    if (/broadcast|television|\btv\b|filmmak|production studio|media studio/.test(own) || (/campbell hall|wcia/.test(host) && r.area > 50)) return 'tv';
    if (/recording|audio|composition|electroacoustic|ambisonic|dj/.test(own) || has(/mixing_console|microphone|dj_booth/)) return 'recording';
    if (/performing arts/.test(host) || r.area > 70) return 'band';
    return 'tutor';
  }
  const said = `${all} ${/studio #|ceramics|potter|photograph|architecture/.test(host) ? host : ''}`;
  if (/darkroom/.test(said)) return 'darkroom';
  if (/ceramic|potter|throwing|clay|kiln/.test(said) || has(/pottery|kiln/)) return 'ceramics';
  if (/photo|shooting/.test(said)) return r.area < 15 ? null : 'photo';
  if (/printmak|print studio|ink lab|screenprint|lithograph/.test(said) || has(/printing_press/)) return 'print';
  if (/textile|sewing|fashion|fiber/.test(said) || has(/sewing/)) return 'textile';
  if (/architect/.test(said) || has(/drafting/)) return 'architecture';
  if (/sculpt|glass sculpt|foundry/.test(said)) return 'sculpture';
  if (/craft|hobby|florist|flower|poster/.test(said) || /flower|florist/.test(host)) return 'craft';
  if (/design|capstone project|conservation/.test(said)) return 'design';
  const lesson = own.replace(/former classroom/g, '');
  if ((/private/.test(own) && r.area < 80) || r.area < 40) return 'private';
  if (has(/easel/) && !has(/communal_table/)) return 'painting';
  if (/art room|classroom|class|education|introduction|school/.test(lesson) || /elementary|high school|club/.test(host) || has(/communal_table|study_table/)) return 'classroom';
  if (r.area < 60) return 'private';
  return 'painting';
}
