import type { PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';
import { purposeOf } from './sense-purpose.ts';
import { about, listedIn } from './sense-rooms.ts';
import { senseOf, tenantType } from './sense-type.ts';
import type { TopicId } from './swap-words.ts';

export type Faith = 'church' | 'jewish' | 'muslim' | 'faith';
export type Sort =
  | { is: 'faith'; faith: Faith;   cross: boolean; young: boolean; formal: boolean }
  | { is: 'babies' | 'preschool'; faith?: Faith }
  | { is: 'training' | 'youth'; topic: TopicId; fire?: boolean }
  | { is: 'class' } | { is: 'lecture' };

const low = (s: unknown) => String(s ?? '').toLowerCase().replace(/’/g, "'");
const CAMPUS = /teaching space used by|general assignment|department of|college of|graduate|university course|uni high|discussion section/;
const FAITHFUL = /church|chapel|ministr|parish|synagogue|mosque|masjid|islamic|chabad|hillel|jewish|cathedral|congregation|fellowship hall|newman center|koinonia|christian/;
const LESSON = /sunday school|sabbath school|bible (study|class)|torah|midrash|catechism|religious education|children's ministry|quran|qur'an/;
const YOUNG = /\b(infants?|toddlers?|nursery|pre-?school|pre-?k|pre-?kindergarten|day ?care|child ?care|early learning|montessori|head start)\b/;
const GROWN = /training|seminar|methods|observation|research|graduate|practicum|plant|tree|greenhouse|adult|education wing|primary school|kindergarten wing/;
const ADULT = /training|briefing|professional development|continuing education|orientation|workforce|adult (education|learning)|public education|outreach/;
const YOUTH = /boys (&|and) girls|after.?school|youth (club|center|centre|program)|homework|tutoring/;

export function faithOf(s: string): Faith {
  if (/jewish|synagogue|chabad|hillel|torah|midrash|temple israel/.test(s)) return 'jewish';
  if (/mosque|masjid|islam|muslim|qur'?an/.test(s)) return 'muslim';
  if (/unitarian|channing|hindu|buddh|bah[aá]|sikh|gurdwara|interfaith|multi.?faith|meditation|\bzen\b|scientolog|kingdom hall|jehovah/.test(s)) return 'faith';
  return 'church';
}

export function sortOf(f: Floor, r: PRoom): Sort | undefined {
  const s = r.src, raw = low(s.kind);
  if (r.kind === 'lecture') return raw === 'lecture_hall' || raw === 'lecture' ? { is: 'lecture' } : undefined;
  if (r.kind !== 'classroom') return undefined;
  const text = about(s), wants = listedIn(s), set = s.furnishingSet ?? '';
  const biz = s.tenant ? f.tenant(s.tenant) : undefined, own = biz ? tenantType(biz) : undefined;
  const host = low(`${f.b.name ?? ''} ${f.L.name ?? ''}`), trade = biz ? low(`${biz.name} ${biz.subcategory ?? ''}`) : '';
  const type = own ?? senseOf(f).type, where = biz ? trade : host;
  const faith = !CAMPUS.test(text) && (type === 'worship' || LESSON.test(text) || (!own && (f.use === 'worship' || ((type === 'community' || type === 'event') && FAITHFUL.test(host))))) ? faithOf(`${text} ${where} ${host}`) : undefined;
  const purpose = purposeOf(f, r).id;

  if (set === 'sense_nursery' || set === 'sense_preschool' || (!GROWN.test(text) && !CAMPUS.test(text) && !wants.includes('student_desk') && (YOUNG.test(text) || purpose === 'preschool' || purpose === 'nursery'))) {
    const babies = /infant|toddler|bab(y|ies)/.test(text) || ((set === 'sense_nursery' || /nursery/.test(text)) && !/pre-?school|pre-?k|nursery school|child ?care|day ?care|kindergarten/.test(text));
    return { is: babies ? 'babies' : 'preschool', faith };
  }
  if (faith) {
    const all = `${text} ${where} ${host}`;
    return { is: 'faith', faith, cross: faith === 'church' && !/latter-day|christ scientist|christian science|quaker|friends meeting|(?<!united )church of christ|adventist/.test(all),
      young: /child|kids|youth/.test(text), formal: /institute|seminary|theolog/.test(all) || (wants.includes('student_desk') && !/sunday/.test(text)) };
  }
  if (CAMPUS.test(text) || /stock pavilion|armory|kenney gym/.test(host)) return { is: 'class' };
  if (YOUTH.test(`${text} ${where}`)) return { is: 'youth', topic: 'kids' };
  if (/police|sheriff|fire (station|service|training)|\bfsi\b|public safety/.test(where) || type === 'police' || type === 'fire_station') return { is: 'training', topic: 'safety', fire: /fire|\bfsi\b/.test(where) || type === 'fire_station' };
  if (/garden|horticult|greenhouse/.test(`${text} ${where}`) && ((type === 'greenhouse' || type === 'community' || /garden/.test(where)) && !/research|sciences/.test(where))) return { is: 'training', topic: 'garden' };
  const group = senseOf(f).group;
  const campus = f.use === 'academic' || f.use === 'research' || group === 'academic' || /academic|school|lab|research/.test(low(f.b.kind)) || /school|child/.test(where);
  if (group !== 'academic' && (ADULT.test(text) || (!campus && (purpose === 'training_room' || (!own && (group === 'work' || type === 'community') && !/administration|veterans/.test(host)))))) {
    const topic: TopicId = /animal|wildlife|veterin/.test(`${text} ${where}`) ? 'vet' : /philanthrop|foundation|donor/.test(where) ? 'giving'
      : type === 'clinic' || type === 'hospital' ? 'care' : type === 'community' || type === 'shelter' ? 'community' : group === 'work' && f.use !== 'office' ? 'works' : 'office';
    return { is: 'training', topic };
  }
  return { is: 'class' };
}
