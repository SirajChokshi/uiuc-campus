import type { Item } from '../furnish.ts';
import type { PRoom } from '../plan.ts';
import { eraOf } from './kits.ts';
import type { Floor } from './pass.ts';
import { KITS, type Kit } from './rule-office-kit.ts';
import { workOf, type Work } from './rule-office-work.ts';
import { about } from './sense-rooms.ts';
import { senseOf, tenantType, type BuildingType } from './sense-type.ts';
import { showsOn } from './swap-boards.ts';
import { subjectFor } from './swap-subjects.ts';
import type { TopicId } from './swap-words.ts';

export type Manner = 'board' | 'client' | 'campus' | 'seminar' | 'parlor' | 'shared' | 'works';

export interface Style {
  manner: Manner;
  topic: TopicId;
  work: Work;
  chart?: Work;
  board: boolean;
  old: boolean;
  hushed: boolean;
  table: [string, string];
  chair: [string, string];
  shelf: string;
  art: string[];
  tops: string[];
  feature?: [string, string];
  wood: number;
}

const PROBE = (id: string, kind: string, r: PRoom): Item => ({ kind, src: kind, x: 0, z: 0, y: 1, yaw: 0, w: 2, h: 1, d: 0.06, solid: false, tint: 0, room: r.i, model: `furn_${id}|0.00|1` });

const CAMPUS = new Set<string>(['academic', 'research', 'library', 'union', 'arts', 'school']);
const CLIENT = new Set<TopicId>(['finance', 'insurance', 'taxes', 'wealth', 'realty', 'legal', 'counseling', 'giving']);
const WORKS = new Set<TopicId>(['works', 'stockroom', 'postal', 'parking', 'trade', 'kitchen']);
const FAITH = new Set<TopicId>(['church', 'parish', 'jewish', 'muslim', 'faith']);
const STUDY = /study|tutor|homework|think tank|cowork/;

const BY_WORK: Partial<Record<Work, TopicId>> = {
  admin: 'campus', research: 'research', letters: 'letters', social: 'society', business: 'business', compute: 'code', engineer: 'engineering',
  physics: 'physics', bio: 'biology', geology: 'earth', water: 'earth', nature: 'earth', crops: 'crops', livestock: 'animals', astro: 'stars',
  psych: 'psychology', art: 'studio', design: 'design', music: 'music', stage: 'stage', law: 'law', sport: 'sport', speech: 'speech', school: 'school',
};

const CHART: Partial<Record<TopicId, Work>> = {
  church: 'church', parish: 'church', jewish: 'jewish', muslim: 'muslim', faith: 'faith', law: 'law', legal: 'law', civic: 'civic',
  care: 'medical', anatomy: 'medical', dental: 'dental', vet: 'vet', counseling: 'counsel', engineering: 'engineer', project: 'build',
  design: 'design', biology: 'bio', crops: 'crops', garden: 'crops', music: 'music', studio: 'art', community: 'community', kids: 'kids',
  realty: 'realty', chapter: 'greek', hall: 'dorm', earth: 'nature', physics: 'physics', society: 'social', letters: 'letters',
  psychology: 'psych', speech: 'speech', animals: 'livestock', safety: 'police', works: 'works', stockroom: 'warehouse', postal: 'post',
  stage: 'stage', finance: 'finance', wealth: 'finance', business: 'business',
};
const REWORDED: Partial<Record<Work, Partial<Kit>>> = {
  physics: { head: 'Colloquium', lines: ['Wave phenomena', 'Quantum matter', 'Thursday 4 pm'] },
  social: { head: 'Seminar Series', lines: ['Guest lectures', 'Workshops', 'Public talks'] },
  psych: { head: 'Research Poster', lines: ['Hypothesis', 'Participants', 'Findings'] },
  speech: { head: 'Speech & Hearing', lines: ['Sound waves', 'Audiology', 'Language therapy'] },
  livestock: { head: 'Herd Health', lines: ['Nutrition', 'Breeding', 'Welfare'] },
  police: { head: 'Patrol Districts', motif: 'map', lines: ['North district', 'Central', 'Campus'] },
  works: { head: 'Safety First', lines: ['Eye protection', 'Lock out, tag out', 'Report hazards'] },
  warehouse: { head: 'Warehouse Map', lines: ['Receiving', 'Storage aisles', 'Shipping docks'] },
  post: { head: 'Delivery Routes', motif: 'map', lines: ['Morning sort', 'Carrier routes', 'Dispatch'] },
  stage: { head: 'This Season', lines: ['Auditions', 'Rehearsals', 'Opening night'] },
  business: { head: 'Market Trends', lines: ['Revenue', 'Growth', 'Outlook'] },
  law: { head: 'Justice', lines: ['Counsel', 'Advocacy', 'Service'] },
  finance: { head: 'Market Outlook', lines: ['Growth', 'Income', 'Long-term planning'] },
};
const CHARTED = new Set<Work>(['water', 'geology', 'nature', 'fire', 'eyes', 'therapy', 'culture', 'library']);

const ART = {
  work: ['academic_ink_mountains', 'home_lake_dusk', 'academic_ember_abstract', 'home_cove', 'academic_river_valley', 'home_cranes'],
  campus: ['academic_colonnade', 'academic_river_valley', 'academic_ink_mountains', 'academic_coneflowers', 'home_lake_dusk'],
  warm: ['academic_river_valley', 'cafe_still_life', 'bar_farm_sunset', 'home_cove', 'academic_coneflowers'],
  faith: ['academic_river_valley', 'academic_ink_mountains', 'academic_coneflowers', 'home_lake_dusk'],
  calm: ['home_lake_dusk', 'academic_ink_mountains', 'academic_coneflowers', 'home_cranes'],
  home: ['home_cove', 'home_monstera', 'home_lake_dusk', 'home_blush_abstract', 'home_cranes', 'academic_coneflowers'],
  sky: ['academic_nebula', 'academic_star_chart', 'academic_ink_mountains'],
  farm: ['bar_farm_sunset', 'academic_coneflowers', 'academic_river_valley'],
};

export function topicFor(f: Floor, r: PRoom, work: Work, type: BuildingType): TopicId | null {
  const got = showsOn(f, r, PROBE('acad_chalkboard', 'whiteboard', r)) ?? showsOn(f, r, PROBE('hd_var_acad_whiteboard_b', 'whiteboard', r));
  if (got?.show === 'bare') return null;
  const t = r.src.tenant ? f.tenant(r.src.tenant) : undefined, text = about(r.src), name = (f.b.name || f.L.name || '').toLowerCase();
  let topic = got && 'topic' in got ? got.topic : undefined;
  if (!t && (f.use === 'apartments' || type === 'apartments' || type === 'mixed_use') && (!topic || topic === 'office' || topic === 'neighbors')) {
    const students = (f.tenants ?? []).some((q) => /student/i.test(`${q.subcategory ?? ''}`)) || /student|summit|tower|hub|legacy|octave|here|509|212|station|burnham|latitude/i.test(name);
    return STUDY.test(text) || (students && !/leas|manage|resident|board/.test(text)) ? 'study' : 'neighbors';
  }
  if (!topic) {
    if (CAMPUS.has(type) || CAMPUS.has(f.use)) {
      if (type === 'school') topic = 'school';
      else if (/chem|noyes|roger adams/.test(`${text} ${name}`)) topic = 'research';
      else topic = BY_WORK[work] ?? subjectFor({ k: 'office', type, text, name, trade: '', tenant: false }, undefined, 'acad_chalkboard') ?? 'campus';
    } else topic = BY_WORK[work] ?? 'office';
  }
  if (topic === 'church' && !/sunday school|bible|class|youth|children/.test(text)) topic = 'parish';
  return topic;
}

const FEATURE: Partial<Record<TopicId, [string, string]>> = {
  sport: ['display_case', 'acad_trophy_case'], hoops: ['display_case', 'acad_trophy_case'],
  design: ['cabinet', 'util_flat_file'], project: ['cabinet', 'util_flat_file'], studio: ['easel', 'util_easel'],
};

export function styleOf(f: Floor, r: PRoom, seed: number): Style {
  const t = r.src.tenant ? f.tenant(r.src.tenant) : undefined, type = (t && tenantType(t)) || senseOf(f).type;
  const work = workOf(f, r), era = eraOf(f), old = era === 'classic', said = topicFor(f, r, work, type), topic = said ?? 'office';
  const hushed = said === null, text = about(r.src);
  const seminar = r.src.kind === 'seminar_room' || /seminar|discussion section|colloquium/.test(text);
  const campus = !t && (CAMPUS.has(type) || (CAMPUS.has(f.use) && type !== 'worship'));
  let manner: Manner;
  if (hushed || FAITH.has(topic) || topic === 'chapter' || (!t && f.use === 'house')) manner = 'parlor';
  else if (seminar && campus) manner = 'seminar';
  else if (topic === 'hall' || topic === 'neighbors' || (topic === 'study' && !campus)) manner = 'shared';
  else if (CLIENT.has(topic)) manner = 'client';
  else if (WORKS.has(topic)) manner = 'works';
  else if (campus) manner = 'campus';
  else manner = 'board';

  const care = /^(care|dental|vet|counseling|donors)$/.test(topic);
  const chart = hushed ? undefined : CHARTED.has(work) && manner !== 'shared' ? work : CHART[topic];
  const pool = topic === 'stars' || topic === 'physics' ? ART.sky : topic === 'crops' || topic === 'animals' || topic === 'garden' ? ART.farm : FAITH.has(topic) || hushed ? ART.faith : care ? ART.calm
    : manner === 'parlor' || (old && manner !== 'works') ? ART.warm : manner === 'shared' ? ART.home : campus ? ART.campus : ART.work;
  const art = pool.map((_, i) => `hd_art_${pool[(seed + i) % pool.length]}`);

  const wood = manner === 'parlor' || old;
  const table: [string, string] = manner === 'parlor' ? ['table', 'sc_era1920_dining_table_long'] : ['conference_table', 'acad_table_conference'];
  const chair: [string, string] = manner === 'parlor' ? ['chair', 'sc_era1920_dining_chair_mission']
    : manner === 'seminar' || manner === 'works' ? ['chair', old ? 'hd_var_acad_chair_library_a' : 'hd_var_acad_chair_student_b']
    : manner === 'shared' ? ['chair', 'hd_var_acad_chair_library_b'] : ['office_chair', 'hd_var_acad_chair_conference_b'];
  const tops = hushed ? ['office_meeting'] : manner === 'parlor' ? ['office_meeting', 'study_textbook']
    : topic === 'study' || manner === 'seminar' || manner === 'campus' ? ['study_laptop', 'study_textbook', 'office_meeting']
    : manner === 'shared' ? ['study_laptop', 'office_meeting'] : ['office_meeting', 'study_laptop', 'office_paperwork'];
  const feature = topic === 'chapter' ? (['display_case', 'acad_trophy_case'] as [string, string]) : hushed ? undefined : FEATURE[topic];
  return {
    manner, topic, work, chart, old, hushed, table, chair, art, tops, feature,
    board: !hushed && manner !== 'client' && manner !== 'parlor',
    shelf: wood ? 'home_bookshelf' : 'acad_bookshelf_office',
    wood: manner === 'parlor' || old ? 0x5e3c26 : manner === 'works' ? 0x8a7a68 : seed % 2 ? 0x6e4a32 : 0xa07a54,
  };
}

export function chartKit(w: Work): Kit | undefined {
  const K = KITS[w];
  return K && { ...K, face: K.face === 'board' ? 'chart' : K.face, ...REWORDED[w] };
}

export function wider(f: Floor, r: PRoom, st: Style, taught: boolean): Style {
  let out = st;
  if (st.topic === 'office' && !st.hushed && !r.src.tenant && (f.use === 'research' || f.use === 'academic')) {
    const topic = BY_WORK[st.work] ?? (f.use === 'research' ? 'research' : 'campus');
    out = { ...out, topic, manner: 'campus', board: true, chart: CHARTED.has(st.work) ? st.work : CHART[topic], tops: ['study_laptop', 'study_textbook'] };
  }
  return taught && !st.hushed ? { ...out, board: true, manner: out.manner === 'parlor' ? 'campus' : out.manner === 'client' ? 'board' : out.manner } : out;
}
