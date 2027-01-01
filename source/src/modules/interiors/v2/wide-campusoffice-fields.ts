import type { PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';
import { workOf, type Work } from './rule-office-work.ts';
import { about } from './sense-rooms.ts';
import { senseOf } from './sense-type.ts';

export type Figure = 'curve' | 'bars' | 'bell' | 'network' | 'circuit' | 'truss' | 'wave' | 'molecule' | 'helix' | 'cells' | 'strata' | 'river'
  | 'leaf' | 'plots' | 'orbit' | 'paw' | 'pulse' | 'audio' | 'map' | 'timeline' | 'book' | 'scales' | 'plan' | 'staff' | 'stage' | 'swatch'
  | 'court' | 'shield' | 'flame' | 'calendar' | 'flow' | 'sun' | 'mic' | 'math';

export type Gear = 'scope' | 'oscillo' | 'cart' | 'flat' | 'draft' | 'piano' | 'stand' | 'easel' | 'trophy' | 'cubbies' | 'vitrine';

export interface Field {
  dept: string;
  fig: Figure;
  tone: string; accent: string;
  sort: 'study' | 'serve' | 'arts';
  title: string; heads: string[];
  board: string; notes: string[];
  gear: Gear[];
  art: string[];
  books?: boolean;
}

const F = (sort: Field['sort'], dept: string, fig: Figure, tone: string, accent: string, title: string, heads: string, board: string, notes: string, gear = '', art = 'academic_river_valley home_lake_dusk', books = false): Field =>
  ({ sort, dept, fig, tone, accent, title, heads: heads.split('|'), board, notes: notes.split('|'), gear: gear ? (gear.split(' ') as Gear[]) : [], art: art.split(' '), books });

const GREEN = 'academic_coneflowers academic_river_valley home_monstera', FARM = 'bar_farm_sunset academic_coneflowers', SKY = 'academic_nebula academic_star_chart';
const OLD = 'academic_river_valley cafe_still_life bar_tall_ships', CALM = 'home_lake_dusk academic_ink_mountains academic_coneflowers', BOLD = 'academic_ember_abstract home_blush_abstract academic_ink_mountains';

export const FIELDS = {
  faculty: F('study', 'Faculty Research', 'curve', '#13294b', '#e84a27', 'Faculty Research Colloquium', 'Background|Methods|Findings', 'Office Hours', 'Tue 2-4 pm|Grade midterms|Seminar prep', 'cart', 'academic_lecture academic_river_valley', true),
  research: F('study', 'Research Group', 'curve', '#1f4e79', '#e07a2f', 'Measuring Outcomes Across Sites', 'Motivation|Methods|Results', 'Group Meeting', 'Collect data|Run analysis|Draft paper', '', 'academic_river_valley academic_coneflowers'),
  math: F('study', 'Mathematics', 'math', '#2a3558', '#c8963c', 'Spectral Methods for Graphs', 'Theorem|Proof sketch|Open problems', 'Problem Set 6', 'Prove lemma 2|Eigenvalues|Office hrs 3 pm', 'cart', OLD, true),
  compute: F('study', 'Computer Science', 'network', '#1c355e', '#3aa0c8', 'Scalable Learning on Graphs', 'Problem|Approach|Evaluation', 'Project Plan', 'Fix parser|Run benchmarks|Paper deadline', '', 'academic_ember_abstract home_lake_dusk'),
  engineer: F('study', 'Engineering', 'truss', '#1d4a78', '#e08a2e', 'Fatigue in Lightweight Structures', 'Design|Testing|Results', 'Design Review', 'Build prototype|Load test Thu|Revise model', 'oscillo draft', 'academic_colonnade home_lake_dusk'),
  electric: F('study', 'Electrical Engineering', 'circuit', '#173f5f', '#f0a030', 'Low-Power Integrated Circuits', 'Architecture|Fabrication|Measurements', 'Lab Meeting', 'Tape-out Friday|Probe wafer 4|Debug firmware', 'oscillo', 'academic_ember_abstract home_lake_dusk'),
  aero: F('study', 'Aerospace Engineering', 'wave', '#1b3558', '#e0642e', 'Flow Separation on Swept Wings', 'Setup|Wind tunnel|Results', 'Test Plan', 'Calibrate tunnel|Run sweep|Compare CFD', 'oscillo draft', SKY),
  materials: F('study', 'Materials Science', 'cells', '#3a3f6a', '#d8803a', 'Grain Growth in Thin Films', 'Synthesis|Microscopy|Results', 'Experiments', 'Anneal samples|SEM at 2 pm|Fit XRD data', 'oscillo', 'academic_ember_abstract home_canyon'),
  physics: F('study', 'Physics', 'wave', '#232f5c', '#d8a030', 'Transport in Quantum Materials', 'Theory|Experiment|Results', 'Group Meeting', 'Cool cryostat|Take data|Colloquium 4 pm', 'oscillo', SKY),
  nuclear: F('study', 'Nuclear Engineering', 'orbit', '#1e3a5c', '#e07a2a', 'Neutron Transport in Reactor Cores', 'Model|Simulation|Validation', 'Simulations', 'Refine mesh|Run transport|Check benchmark', 'oscillo', 'academic_nebula home_lake_dusk'),
  chem: F('study', 'Chemistry', 'molecule', '#1f5a6e', '#d86a3a', 'Catalytic Routes to Complex Rings', 'Synthesis|Spectra|Yields', 'Synthesis', 'Purify product|NMR at 2 pm|Group meeting', '', 'academic_coneflowers home_lake_dusk'),
  bio: F('study', 'Biology', 'helix', '#1f6a5c', '#e0a040', 'Gene Regulation in Living Cells', 'Background|Methods|Results', 'Lab Meeting', 'Sequence samples|Analyze reads|Grant due Fri', 'scope', GREEN),
  medicine: F('study', 'Medical Sciences', 'pulse', '#1d5c70', '#c84848', 'Early Markers of Heart Disease', 'Cohort|Methods|Outcomes', 'Study Plan', 'IRB renewal|Enroll cohort|Journal club', 'scope', CALM),
  motion: F('study', 'Kinesiology & Health', 'pulse', '#8a3a24', '#e8a040', 'Physical Activity and Healthy Aging', 'Participants|Protocol|Results', 'Study Visits', 'Recruit cohort|Treadmill tests|Code the data', '', 'academic_river_valley home_lake_dusk'),
  vet: F('study', 'Veterinary Medicine', 'paw', '#1f5a6a', '#d8903a', 'Immune Response in Companion Animals', 'Background|Methods|Findings', 'Clinic & Lab', 'Rounds 8 am|Run assays|Case review', 'scope', 'academic_river_valley bar_farm_sunset'),
  animals: F('study', 'Animal Sciences', 'bars', '#6a3e24', '#c8a040', 'Nutrition and Growth in Livestock', 'Herd|Feed trials|Results', 'Farm Schedule', 'Weigh calves|Collect samples|Feed trial data', 'scope', FARM),
  crops: F('study', 'Crop Sciences', 'plots', '#4a6428', '#d0a030', 'Yield and Drought Tolerance', 'Field plots|Soil samples|Harvest', 'Field Season', 'Plant plots|Soil sampling|Score disease', 'scope', FARM),
  food: F('study', 'Food Science & Nutrition', 'bars', '#7a4a22', '#8aa040', 'Diet Quality and Gut Health', 'Study design|Assays|Findings', 'This Week', 'Sensory panel|Run assays|Advise students', 'scope', 'academic_coneflowers cafe_still_life'),
  nature: F('study', 'Natural Resources', 'leaf', '#2f5e38', '#c8963a', 'Biodiversity of Prairie Habitats', 'Sites|Survey|Findings', 'Field Work', 'Check transects|Enter counts|Map habitats', 'scope flat', GREEN),
  insects: F('study', 'Entomology', 'leaf', '#3e5a2a', '#d08a30', 'Pollinators in Farm Landscapes', 'Sampling|Identification|Results', 'Lab Notes', 'Empty traps|Pin specimens|Rear colony', 'scope', GREEN),
  geology: F('study', 'Geology', 'strata', '#6e4428', '#4a7a8a', 'Stratigraphy of the Illinois Basin', 'Cores|Mapping|Interpretation', 'Core Lab', 'Log core 12|Thin sections|Field trip Sat', 'flat scope', 'home_canyon academic_river_valley'),
  water: F('study', 'Water & Climate', 'river', '#1f5478', '#d8a040', 'Rainfall and River Flow in Illinois', 'Gauges|Model|Forecast', 'Monitoring', 'Check gauges|Water samples|Update forecast', 'flat', 'academic_river_valley home_lake_dusk'),
  astro: F('study', 'Astronomy', 'orbit', '#141c3a', '#e8b850', 'Mapping Galaxies in Deep Surveys', 'Observations|Reduction|Results', 'Observing Run', 'Telescope time|Reduce images|Colloquium Thu', '', SKY),
  psych: F('study', 'Psychology', 'bell', '#4a3e72', '#e0a040', 'Attention and Learning Over Time', 'Hypothesis|Experiment|Results', 'Study Design', 'Recruit subjects|Run sessions|Analyze data', '', CALM),
  speech: F('study', 'Speech & Hearing Science', 'audio', '#2e5478', '#e08a50', 'Speech Perception in Noise', 'Listeners|Audiograms|Results', 'Clinic Week', 'Hearing screens|Therapy plans|Parent meeting', '', CALM),
  education: F('study', 'Education', 'flow', '#2f5a4a', '#e0a040', 'How Students Learn Together', 'Classrooms|Observations|Findings', 'Course Planning', 'Lesson study|Observe class|Review portfolios', 'cart', 'academic_lecture academic_coneflowers', true),
  letters: F('study', 'Literature & Humanities', 'book', '#6a2e2a', '#c8a050', 'Reading the Modern Novel', 'Texts|Context|Discussion', 'Seminar', 'Close reading|Essay drafts|Archive visit', 'cart', OLD, true),
  language: F('study', 'Languages & Linguistics', 'audio', '#7a3a2a', '#d8b050', 'Sound and Meaning Across Languages', 'Corpus|Analysis|Findings', 'Seminar', 'Record speakers|Transcribe|Oral exams', 'cart', 'academic_river_valley cafe_sidewalk', true),
  social: F('study', 'Social Sciences', 'timeline', '#5a3a2e', '#c89040', 'Communities and Social Change', 'Question|Interviews|Findings', 'Research Notes', 'Interviews|Lit review|Conference paper', 'cart', OLD, true),
  geography: F('study', 'Geography & Planning', 'map', '#2a5a5a', '#d8903a', 'Land Use and Urban Growth', 'Data|Mapping|Policy', 'Field Project', 'Clean GIS layers|Site visit|Draft maps', 'flat', 'academic_river_valley home_canyon'),
  business: F('study', 'Business', 'bars', '#1c3454', '#e8742a', 'Markets, Firms and Decisions', 'Question|Data|Implications', 'Case Discussion', 'Market sizing|Cost model|Team pitches', '', 'academic_river_valley home_lake_dusk'),
  law: F('study', 'Law', 'scales', '#5a2424', '#c8a050', 'Symposium on Law and Society', 'Doctrine|Cases|Reform', 'Seminar', 'Brief cases|Moot court|Law review edits', 'cart', OLD, true),
  design: F('arts', 'Architecture & Design', 'plan', '#24486e', '#e0703a', 'Studio Review: Urban Housing', 'Site|Program|Sections', 'Studio Review', 'Site model|Pin-up Friday|Revise sections', 'draft flat', 'academic_colonnade academic_ember_abstract'),
  art: F('arts', 'Art & Design', 'swatch', '#2a2a2e', '#d8502e', 'Faculty Exhibition', 'Painting|Sculpture|Printmaking', 'Critiques', 'Sketches|Color studies|Install show', 'easel flat', BOLD),
  music: F('arts', 'School of Music', 'staff', '#4e2222', '#d0a850', 'Faculty Recital Series', 'Chamber music|Orchestra|Choir', 'Rehearsals', 'Juries Monday|Sectionals|Concert Friday', 'piano stand', 'academic_river_valley cafe_still_life'),
  stage: F('arts', 'Theatre & Dance', 'stage', '#3e1e3a', '#e0a040', 'Mainstage Season', 'New works|Repertory|Showcase', 'Rehearsal Week', 'Blocking|Tech rehearsal|Opening night', '', BOLD),
  media: F('study', 'Media & Journalism', 'mic', '#6a2226', '#e0b050', 'Reporting in the Digital Age', 'Reporting|Editing|Audience', 'Story Budget', 'Interviews|Edit package|Deadline 5 pm', '', 'cafe_sidewalk academic_river_valley'),
  library: F('serve', 'University Library', 'book', '#4a2e24', '#c8a050', 'From the Collections', 'New acquisitions|Exhibits|Research help', 'Collections', 'Catalog backlog|Plan exhibit|Reference desk', 'cart', OLD, true),
  admin: F('serve', 'Student Services', 'calendar', '#13294b', '#e84a27', 'Academic Calendar', 'Advising|Registration|Deadlines', 'This Week', 'Advising appts|Committee mtg|Budget due', '', 'academic_lecture academic_river_valley'),
  counsel: F('serve', 'Student Support', 'sun', '#2e5e58', '#e0a848', 'Here to Help', 'Appointments|Workshops|Resources', 'Appointments', 'Intake 10 am|Workshop prep|Follow-ups', '', CALM),
  culture: F('serve', 'Cultural Programs', 'sun', '#8a3a26', '#e0b050', 'Heritage Month Events', 'Welcome night|Speakers|Community dinner', 'Programs', 'Book speakers|Order supplies|Student board', 'cart', 'academic_ember_abstract home_blush_abstract', true),
  community: F('serve', 'Community Programs', 'sun', '#2e5a4a', '#e0a848', 'Programs This Season', 'Volunteers|Family night|Workshops', 'This Week', 'Volunteers|Room bookings|Newsletter', '', CALM),
  union: F('serve', 'Student Life', 'calendar', '#13294b', '#e84a27', 'Get Involved on Campus', 'Organizations|Events|Leadership', 'Events', 'Org fair|Reserve rooms|Print flyers', 'cubbies', 'academic_lecture academic_river_valley'),
  dorm: F('serve', 'University Housing', 'calendar', '#13294b', '#e84a27', 'Residence Hall Life', 'Floor meetings|Duty schedule|Hall events', 'Hall Staff', 'Floor meeting|Duty roster|Move-in prep', 'cubbies', 'home_lake_dusk academic_river_valley'),
  school: F('serve', 'School Office', 'calendar', '#2c5444', '#e0b040', 'School News', 'Conferences|Assemblies|Activities', 'This Week', 'Staff meeting|Conferences|Report cards', 'cart', 'academic_coneflowers home_lake_dusk'),
  kids: F('serve', 'Early Childhood', 'sun', '#b0562a', '#3a8a8a', 'Learning Through Play', 'Story time|Art studio|Outdoor play', 'Our Week', 'Story time|Art projects|Family picnic', '', 'academic_coneflowers home_bouquet'),
  police: F('serve', 'Police Training', 'shield', '#1a2a4a', '#c8a040', 'Academy Training Schedule', 'Classroom|Scenarios|Report writing', 'Training Week', 'Briefing 0800|Scenario drills|Grade reports', 'trophy', 'academic_river_valley home_lake_dusk'),
  fire: F('serve', 'Fire Service Training', 'flame', '#7a221e', '#e0a040', 'Firefighter Training Courses', 'Live fire|Rescue|Command', 'Course Week', 'Burn props|Check gear|Instructor mtg', 'trophy', 'academic_river_valley home_lake_dusk'),
  safety: F('serve', 'Research Safety', 'shield', '#2a4a3a', '#e0b030', 'Laboratory Safety Program', 'Inspections|Training|Waste pickup', 'Inspections', 'Lab audits|Safety training|Waste pickup', '', CALM),
  sport: F('serve', 'Athletics', 'court', '#13294b', '#e84a27', 'Season Schedule', 'Practice|Travel|Home games', 'Game Plan', 'Film review|Practice 3:30|Scouting', 'trophy', 'academic_river_valley'),
} satisfies Record<string, Field>;

export type FieldId = keyof typeof FIELDS;

const NAMED: [RegExp, FieldId][] = [
  [/environmental health|health and safety|research safety/, 'safety'],
  [/\bi?fsi\b|fire service/, 'fire'],
  [/police training/, 'police'],
  [/hearing/, 'speech'],
  [/child development lab|nursery|preschool|child care/, 'kids'],
  [/children's research|christopher hall|psycholog/, 'psych'],
  [/child development|education building|college of education/, 'education'],
  [/freer hall|huff hall|kinesiolog|applied health|khan annex/, 'motion'],
  [/clinical skills|medical sciences|college of medicine|nursing/, 'medicine'],
  [/aerodynam|aerospace|talbot/, 'aero'],
  [/nuclear/, 'nuclear'],
  [/ceramics building|materials (science|research)|seitz|\bmrl\b/, 'materials'],
  [/everitt|electrical|micro and nanotech|holonyak|microelectronics/, 'electric'],
  [/coordinated science|siebel|computing applications|\bncsa\b/, 'compute'],
  [/newmark|building research|warm air|civil engineering/, 'engineer'],
  [/loomis|superconduct|hydrogen liquefier/, 'physics'],
  [/noyes|roger adams|chemical/, 'chem'],
  [/entomolog|pollinat|noble hall/, 'insects'],
  [/\bigb\b/, 'bio'],
  [/burrill|morrill|beckman|biotech/, 'bio'],
  [/bevier|food science/, 'food'],
  [/mumford/, 'business'],
  [/madigan|turner hall|growth chamber|\busda\b/, 'crops'],
  [/\bisgs\b|core lab|geological survey/, 'geology'],
  [/sustainable technology/, 'water'],
  [/altgeld/, 'math'],
  [/wohlers|gies college|business instructional/, 'business'],
  [/davenport|lincoln hall|david kinley|international studies/, 'social'],
  [/urban planning|temple hoyne|geograph/, 'geography'],
  [/temple buell|architecture building/, 'design'],
  [/literatures|foreign language|linguist/, 'language'],
  [/gregory hall/, 'media'],
  [/english building/, 'letters'],
  [/smith memorial|harding band|krannert center/, 'music'],
  [/irwin doctoral|honors program/, 'faculty'],
  [/irwin academic/, 'admin'],
  [/flagg hall/, 'dorm'],
  [/swanlund|henry administration|student services/, 'admin'],
];

const FROM: Partial<Record<Work, FieldId>> = {
  office: 'admin', admin: 'admin', faculty: 'faculty', research: 'research', letters: 'letters', social: 'social', business: 'business', finance: 'business',
  math: 'math', compute: 'compute', engineer: 'engineer', build: 'engineer', physics: 'physics', chem: 'chem', bio: 'bio', geology: 'geology', water: 'water',
  nature: 'nature', crops: 'crops', farm: 'crops', livestock: 'animals', astro: 'astro', psych: 'psych', art: 'art', ceramics: 'art', design: 'design',
  music: 'music', stage: 'stage', media: 'media', print: 'letters', medical: 'medicine', dental: 'medicine', eyes: 'medicine', therapy: 'motion', vet: 'vet',
  speech: 'speech', counsel: 'counsel', law: 'law', civic: 'social', police: 'police', fire: 'fire', sport: 'sport', fitness: 'motion', greek: 'dorm',
  dorm: 'dorm', culture: 'culture', community: 'community', faith: 'community', church: 'community', jewish: 'community', muslim: 'community',
  kids: 'kids', school: 'school', library: 'library', works: 'safety',
};

const STAFF = /(?<!doctoral |graduate )advising|admissions|registrar|business office|human resources|main office|front office|department(al)? office|records office/;

export function fieldOf(f: Floor, r: PRoom): FieldId {
  const host = `${f.b?.name || f.L.name || ''}`.toLowerCase().replace(/’/g, "'"), room = about(r.src);
  const w = workOf(f, r), type = senseOf(f).type;
  if (f.use === 'dorm') return 'dorm';
  if (/\bi?fsi\b/.test(host)) return 'fire';
  if (f.use === 'library' || w === 'library') return 'library';
  if (r.src.tenant && f.tenant(r.src.tenant)) return FROM[w] ?? 'research';
  if (type === 'school') return w === 'kids' ? 'kids' : 'school';
  if (f.use === 'union') return 'union';
  if (/counsel/.test(room)) return 'counsel';
  if (STAFF.test(room) && !/faculty|research/.test(room)) return 'admin';
  const named = NAMED.find(([re]) => re.test(host))?.[1];
  if (named) return named;
  if (/education/.test(host) && w !== 'counsel') return 'education';
  if (/student organization|\brso\b/.test(room)) return 'union';
  const got = FROM[w];
  if (got) return got;
  return f.use === 'research' ? 'research' : f.use === 'arts' ? 'art' : 'faculty';
}

export function captionOf(f: Floor): string {
  const s = String(f.b?.name || f.L.name || '').replace(/\s*\(.*\)/, '').replace(/^University of Illinois (at Urbana-Champaign )?/, '').replace(/^Department of /, '').replace(/^FSI - /, 'Fire Service Institute ').trim();
  return s.length > 44 ? '' : s;
}
