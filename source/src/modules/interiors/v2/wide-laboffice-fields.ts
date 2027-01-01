
import type { PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';
import { workOf, type Work } from './rule-office-work.ts';
import { about } from './sense-rooms.ts';

export type Figure = 'curve' | 'bars' | 'bell' | 'network' | 'circuit' | 'truss' | 'wave' | 'molecule' | 'helix' | 'cells' | 'strata' | 'river'
  | 'leaf' | 'plots' | 'orbit' | 'paw' | 'pulse' | 'audio' | 'map' | 'timeline' | 'book' | 'plan' | 'staff' | 'stage' | 'swatch'
  | 'shield' | 'flame' | 'calendar' | 'flow' | 'sun';

export type Gear = 'scope' | 'oscillo' | 'spin' | 'cart' | 'flat' | 'draft' | 'piano' | 'stand' | 'easel' | 'trophy' | 'cubbies' | 'vitrine' | 'toys';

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
const TECH = 'academic_colonnade home_lake_dusk academic_ember_abstract';

export const FIELDS = {
  research: F('study', 'Research Group', 'curve', '#1f4e79', '#e07a2f', 'Measuring Outcomes Across Sites', 'Motivation|Methods|Results', 'Group Meeting', 'Collect data|Run analysis|Draft paper', 'cart', 'academic_river_valley academic_coneflowers'),
  compute: F('study', 'Computer Science', 'network', '#1c355e', '#3aa0c8', 'Scalable Learning on Graphs', 'Problem|Approach|Evaluation', 'Project Plan', 'Fix parser|Run benchmarks|Paper deadline', '', 'academic_ember_abstract home_lake_dusk'),
  engineer: F('study', 'Engineering Research', 'truss', '#1d4a78', '#e08a2e', 'Fatigue in Lightweight Structures', 'Design|Testing|Results', 'Design Review', 'Build prototype|Load test Thu|Revise model', 'oscillo draft', TECH),
  mech: F('study', 'Mechanical Engineering', 'truss', '#1b3a5e', '#e0702e', 'Thermal Control in Heat Exchangers', 'Design|Test rig|Results', 'Design Review', 'FEA mesh check|Rig test Wed|Revise CAD', 'oscillo draft', TECH),
  civil: F('study', 'Building Research', 'plan', '#2a4a66', '#d8903a', 'Energy Use in Home Retrofits', 'Site survey|Sensors|Savings', 'Project Plan', 'Site visit Tue|Install sensors|Report draft', 'draft flat', TECH),
  electric: F('study', 'Electrical Engineering', 'circuit', '#173f5f', '#f0a030', 'Low-Power Integrated Circuits', 'Architecture|Fabrication|Measurements', 'Lab Meeting', 'Tape-out Friday|Probe wafer 4|Debug firmware', 'oscillo', 'academic_ember_abstract home_lake_dusk'),
  aero: F('study', 'Aerospace Engineering', 'wave', '#1b3558', '#e0642e', 'Flow Separation on Swept Wings', 'Setup|Wind tunnel|Results', 'Tunnel Tests', 'Calibrate probes|Run sweep|Compare CFD', 'oscillo draft', SKY),
  materials: F('study', 'Materials Science', 'cells', '#3a3f6a', '#d8803a', 'Grain Growth in Thin Films', 'Synthesis|Microscopy|Results', 'Experiments', 'Anneal samples|SEM at 2 pm|Fit XRD data', 'oscillo', 'academic_ember_abstract home_canyon'),
  physics: F('study', 'Physics', 'wave', '#232f5c', '#d8a030', 'Transport in Quantum Materials', 'Theory|Experiment|Results', 'Group Meeting', 'Cool cryostat|Take data|Colloquium 4 pm', 'oscillo', SKY),
  nuclear: F('study', 'Nuclear Engineering', 'orbit', '#1e3a5c', '#e07a2a', 'Neutron Transport in Reactor Cores', 'Model|Simulation|Validation', 'Simulations', 'Refine mesh|Run transport|Check benchmark', 'oscillo', 'academic_nebula home_lake_dusk'),
  chem: F('study', 'Chemistry', 'molecule', '#1f5a6e', '#d86a3a', 'Catalytic Routes to Complex Rings', 'Synthesis|Spectra|Yields', 'Synthesis', 'Purify product|NMR at 2 pm|Group meeting', 'spin', 'academic_coneflowers home_lake_dusk'),
  bio: F('study', 'Biology', 'helix', '#1f6a5c', '#e0a040', 'Gene Regulation in Living Cells', 'Background|Methods|Results', 'Lab Meeting', 'Sequence samples|Analyze reads|Grant due Fri', 'scope spin', GREEN),
  medicine: F('study', 'Medical Sciences', 'pulse', '#1d5c70', '#c84848', 'Early Markers of Heart Disease', 'Cohort|Methods|Outcomes', 'Study Plan', 'IRB renewal|Enroll cohort|Journal club', 'scope', CALM),
  vet: F('study', 'Veterinary Medicine', 'paw', '#1f5a6a', '#d8903a', 'Immune Response in Companion Animals', 'Background|Methods|Findings', 'Clinic & Lab', 'Rounds 8 am|Run assays|Case review', 'scope spin', 'academic_river_valley bar_farm_sunset'),
  animals: F('study', 'Animal Sciences', 'bars', '#6a3e24', '#c8a040', 'Nutrition and Growth in Livestock', 'Herd|Feed trials|Results', 'Farm Schedule', 'Weigh calves|Collect samples|Feed trial data', 'scope', FARM),
  crops: F('study', 'Crop Sciences', 'plots', '#4a6428', '#d0a030', 'Yield and Drought Tolerance', 'Field plots|Soil samples|Harvest', 'Field Season', 'Plant plots|Soil sampling|Score disease', 'scope flat', FARM),
  food: F('study', 'Food Science', 'bars', '#7a4a22', '#8aa040', 'Shelf Life of Plant Proteins', 'Formulation|Assays|Findings', 'Pilot Runs', 'Sensory panel|Moisture tests|Safety audit', 'spin scope', 'academic_coneflowers cafe_still_life'),
  bioprocess: F('study', 'Bioprocessing', 'flow', '#3e5a2a', '#d8a030', 'Fermentation of Crop Residues', 'Feedstock|Fermentation|Recovery', 'Pilot Runs', 'Batch 12 Tue|Check yields|Clean fermenter', 'spin', FARM),
  nature: F('study', 'Natural History Survey', 'leaf', '#2f5e38', '#c8963a', 'Biodiversity of Prairie Habitats', 'Sites|Survey|Findings', 'Field Work', 'Check transects|Enter counts|Map habitats', 'scope flat', GREEN),
  insects: F('study', 'Entomology', 'leaf', '#3e5a2a', '#d08a30', 'Pollinators in Farm Landscapes', 'Sampling|Identification|Results', 'Lab Notes', 'Empty traps|Pin specimens|Rear colony', 'scope', GREEN),
  geology: F('study', 'Geological Survey', 'strata', '#6e4428', '#4a7a8a', 'Stratigraphy of the Illinois Basin', 'Cores|Mapping|Interpretation', 'Core Lab', 'Log core 12|Thin sections|Field trip Fri', 'flat scope', 'home_canyon academic_river_valley'),
  water: F('study', 'Water Survey', 'river', '#1f5478', '#d8a040', 'Rainfall and River Flow in Illinois', 'Gauges|Model|Forecast', 'Monitoring', 'Check gauges|Water samples|Update forecast', 'flat', 'academic_river_valley home_lake_dusk'),
  astro: F('study', 'Astronomy', 'orbit', '#141c3a', '#e8b850', 'Mapping Galaxies in Deep Surveys', 'Observations|Reduction|Results', 'Observing Run', 'Telescope time|Reduce images|Colloquium Thu', '', SKY),
  psych: F('study', 'Psychology', 'bell', '#4a3e72', '#e0a040', 'Attention and Learning Over Time', 'Hypothesis|Experiment|Results', 'Study Design', 'Recruit subjects|Run sessions|Analyze data', 'cart', CALM),
  children: F('study', 'Child Development', 'bell', '#4a4a86', '#e0a040', 'How Children Learn Language', 'Families|Play sessions|Findings', 'Study Sessions', 'Recruit families|Code videos|IRB amendment', 'toys cart', CALM),
  speech: F('study', 'Speech & Hearing Science', 'audio', '#2e5478', '#e08a50', 'Speech Perception in Noise', 'Listeners|Audiograms|Results', 'Clinic Week', 'Hearing screens|Therapy plans|Parent meeting', 'cart', CALM),
  social: F('study', 'Public Policy Research', 'bars', '#34466a', '#c89040', 'Local Budgets and Public Trust', 'Question|Survey data|Implications', 'Briefing', 'Survey weights|Policy brief|Panel Thu', 'cart', OLD, true),
  design: F('arts', 'Architecture & Design', 'plan', '#24486e', '#e0703a', 'Studio Review: Urban Housing', 'Site|Program|Sections', 'Studio Review', 'Site model|Pin-up Friday|Revise sections', 'draft flat', 'academic_colonnade academic_ember_abstract'),
  art: F('arts', 'Art & Design', 'swatch', '#2a2a2e', '#d8502e', 'Graduate Exhibition', 'Painting|Sculpture|Printmaking', 'Critiques', 'Sketches|Color studies|Install show', 'easel flat', BOLD),
  music: F('arts', 'School of Music', 'staff', '#4e2222', '#d0a850', 'Faculty Recital Series', 'Chamber music|Orchestra|Choir', 'Rehearsals', 'Juries Monday|Sectionals|Concert Friday', 'piano stand', 'academic_river_valley cafe_still_life'),
  stage: F('arts', 'Performing Arts', 'stage', '#3e1e3a', '#e0a040', 'Mainstage Season', 'New works|Repertory|Showcase', 'Rehearsal Week', 'Blocking|Tech rehearsal|Opening night', '', BOLD),
  dance: F('arts', 'Dance', 'stage', '#4a2450', '#e0a060', 'New Works Showcase', 'Choreography|Repertory|Concert', 'Rehearsal Week', 'Studio B 4 pm|Costume fitting|Tech run Thu', '', BOLD),
  library: F('serve', 'University Library', 'book', '#4a2e24', '#c8a050', 'From the Collections', 'New acquisitions|Exhibits|Research help', 'Collections', 'Catalog backlog|Plan exhibit|Reference desk', 'cart', OLD, true),
  publiclib: F('serve', 'Public Library', 'book', '#2e4a5a', '#d8a050', 'This Month at the Library', 'Story time|Book clubs|Author talks', 'Programs', 'Order new titles|Story hour|Volunteer shifts', 'cart', OLD, true),
  admin: F('serve', 'Research Office', 'calendar', '#13294b', '#e84a27', 'Grant Deadlines', 'Proposals|Budgets|Reporting', 'This Week', 'Grant budget|Travel forms|Staff meeting', '', 'academic_lecture academic_river_valley'),
  counsel: F('serve', 'Student Support', 'sun', '#2e5e58', '#e0a848', 'Here to Help', 'Appointments|Workshops|Resources', 'Appointments', 'Intake 10 am|Workshop prep|Follow-ups', '', CALM),
  union: F('serve', 'Student Life', 'calendar', '#13294b', '#e84a27', 'Get Involved on Campus', 'Organizations|Events|Leadership', 'Events', 'Org fair|Reserve rooms|Print flyers', 'cubbies', 'academic_lecture academic_river_valley'),
  dorm: F('serve', 'University Housing', 'calendar', '#13294b', '#e84a27', 'Residence Hall Life', 'Floor meetings|Duty schedule|Hall events', 'Hall Staff', 'Floor meeting|Duty roster|Move-in prep', 'cubbies', 'home_lake_dusk academic_river_valley'),
  fire: F('serve', 'Fire Service Training', 'flame', '#7a221e', '#e0a040', 'Firefighter Training Courses', 'Live fire|Rescue|Command', 'Course Week', 'Burn props|Check gear|Instructor mtg', 'trophy', 'academic_river_valley home_lake_dusk'),
  safety: F('serve', 'Research Safety', 'shield', '#2a4a3a', '#e0b030', 'Laboratory Safety Program', 'Inspections|Training|Waste pickup', 'Inspections', 'Lab audits|Safety training|Waste pickup', '', CALM),
} satisfies Record<string, Field>;

export type FieldId = keyof typeof FIELDS;

const NAMED: [RegExp, FieldId][] = [
  [/environmental health|health and safety|research safety/, 'safety'],
  [/hearing/, 'speech'],
  [/children's research/, 'children'],
  [/clinical skills|medical sciences|physiolog/, 'medicine'],
  [/aerodynam|aerospace/, 'aero'],
  [/nuclear/, 'nuclear'],
  [/materials research/, 'materials'],
  [/electrical|nanotech|holonyak|littelfuse/, 'electric'],
  [/coordinated science|computer lab/, 'compute'],
  [/building research|warm air|wood engineering|civil/, 'civil'],
  [/mechanical/, 'mech'],
  [/physics/, 'physics'],
  [/roger adams|chemical/, 'chem'],
  [/entomolog|biological control|evers/, 'insects'],
  [/natural history/, 'nature'],
  [/\bigb\b|genomic/, 'bio'],
  [/bioprocess/, 'bioprocess'],
  [/food science/, 'food'],
  [/agricultural engineering/, 'engineer'],
  [/madigan|soybean|agronom|horticult|pest management/, 'crops'],
  [/round barns|animal science|meat science/, 'animals'],
  [/veterinar/, 'vet'],
  [/\bisgs\b|core lab|geological survey/, 'geology'],
  [/water survey/, 'water'],
  [/government and public affairs/, 'social'],
  [/design research|architect/, 'design'],
  [/\bdance/, 'dance'],
  [/performing arts/, 'stage'],
  [/music|harding band/, 'music'],
];

const FROM: Partial<Record<Work, FieldId>> = {
  office: 'admin', admin: 'admin', research: 'research', letters: 'social', social: 'social', business: 'social', finance: 'social', law: 'social', civic: 'social',
  math: 'compute', compute: 'compute', engineer: 'engineer', build: 'civil', physics: 'physics', chem: 'chem', bio: 'bio', geology: 'geology', water: 'water',
  nature: 'nature', crops: 'crops', farm: 'crops', livestock: 'animals', astro: 'astro', psych: 'psych', art: 'art', ceramics: 'art', design: 'design',
  music: 'music', stage: 'stage', medical: 'medicine', dental: 'medicine', eyes: 'medicine', therapy: 'medicine', vet: 'vet',
  speech: 'speech', counsel: 'counsel', fire: 'fire', library: 'library', works: 'safety',
};

const STAFF = /business office|human resources|main office|front office|department(al)? office|records office/;

export function fieldOf(f: Floor, r: PRoom): FieldId {
  const host = `${f.b?.name || f.L.name || ''}`.toLowerCase().replace(/’/g, "'"), room = about(r.src);
  if (f.use === 'dorm') return 'dorm';
  if (f.use === 'union') return 'union';
  if (/\bi?fsi\b|fire service/.test(host)) return 'fire';
  if (f.use === 'library') return /horticult/.test(host) ? 'crops' : /free library|public library/.test(host) ? 'publiclib' : 'library';
  const w = workOf(f, r);
  if (r.src.tenant && f.tenant(r.src.tenant)) return FROM[w] ?? 'research';
  if (/counsel/.test(room)) return 'counsel';
  if (STAFF.test(room) && !/faculty|research/.test(room)) return 'admin';
  const got = NAMED.find(([re]) => re.test(host))?.[1] ?? FROM[w];
  if (f.use === 'arts') return got && /^(music|stage|dance|art|design)$/.test(got) ? got : 'art';
  return got ?? 'research';
}

export function captionOf(f: Floor): string {
  const s = String(f.b?.name || f.L.name || '').replace(/\s*\(.*\)/, '').replace(/^University of Illinois (at Urbana-Champaign )?/, '').replace(/^Department of /, '').replace(/^FSI - /, 'Fire Service Institute ').trim();
  return s.length > 44 ? '' : s;
}
