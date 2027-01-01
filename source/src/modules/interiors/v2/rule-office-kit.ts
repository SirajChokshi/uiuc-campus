import type { Work } from './rule-office-work.ts';

export type Motif = 'week' | 'bars' | 'curve' | 'code' | 'truss' | 'wave' | 'molecule' | 'helix' | 'strata' | 'river' | 'leaf'
  | 'plots' | 'orbit' | 'bell' | 'vase' | 'swatch' | 'plan' | 'staff' | 'cross' | 'star' | 'rosette' | 'pulse' | 'tooth' | 'eyechart' | 'spine'
  | 'paw' | 'scales' | 'house' | 'map' | 'shield' | 'flame' | 'parcel' | 'court' | 'crest' | 'car' | 'gear' | 'racks' | 'timeline' | 'sun' | 'book' | 'plate' | 'cup';

export type Tool = 'files' | 'steel' | 'shelf' | 'flat' | 'draft' | 'cart' | 'piano' | 'stand' | 'easel' | 'trophy' | 'tools' | 'clinic' | 'plinth'
  | 'toys' | 'cubbies' | 'mixer' | 'printer' | 'boxes' | 'stock' | 'bench';
export type Top = 'papers' | 'binders' | 'meeting' | 'laptop' | 'textbook' | 'pot' | 'phones' | 'scope' | 'glass' | 'oscillo' | 'produce' | 'pantry' | 'games';

export interface Kit {
  face: 'board' | 'chart' | 'pin';
  head: string;
  lines: string[];
  motif: Motif;
  tone: string;
  tools: Tool[];
  tops: Top[];
  plain?: boolean;
}

const k = (face: Kit['face'], head: string, lines: string, motif: Motif, tone: string, tools: string, tops: string, plain = false): Kit => ({
  face, head, motif, tone, plain, lines: lines.split('|'), tools: tools.split(' ') as Tool[], tops: tops.split(' ') as Top[],
});

export const KITS: Record<Work, Kit> = {
  office: k('board', 'This Week', 'Client calls|Budget review|Quarterly report', 'week', '#2c4a6e', 'files printer', 'meeting papers'),
  admin: k('board', 'Deadlines', 'Budget requests|Committee agenda|Annual report', 'week', '#2c3e5c', 'files boxes', 'binders meeting'),
  faculty: k('board', 'Office Hours', 'Tue 2-4 pm|Grading|Seminar prep', 'week', '#2c4a6e', 'cart', 'textbook laptop'),
  research: k('board', 'Research Plan', 'Collect data|Run analysis|Draft paper', 'curve', '#2c5a8a', 'cart', 'laptop textbook'),
  letters: k('pin', 'Reading List', 'Week 6 essays|Close reading|Thesis drafts', 'book', '#6a3a2e', 'cart', 'textbook laptop'),
  social: k('board', 'Research Notes', 'Interviews|Literature review|Conference paper', 'timeline', '#6a4a2a', 'cart', 'textbook laptop'),
  business: k('board', 'Case Study', 'Market analysis|Cost model|Group projects', 'bars', '#1f3a5a', 'files', 'laptop meeting'),
  math: k('board', 'Problem Set', 'Proof of lemma 2|Eigenvalues|Office hours 3 pm', 'curve', '#2c3e6e', 'cart', 'textbook laptop'),
  compute: k('board', 'Sprint Plan', 'Code review|Fix build|Release Friday', 'code', '#23405e', 'files', 'laptop meeting'),
  engineer: k('chart', 'Load Analysis', 'Prototype test|Design review|Stress limits', 'truss', '#1f4a78', 'bench draft', 'oscillo laptop'),
  physics: k('board', 'Experiment', 'Calibrate detector|Data run|Group meeting', 'wave', '#2a3a6a', 'bench', 'oscillo laptop'),
  chem: k('board', 'Synthesis', 'Purify sample|NMR at 2 pm|Lab meeting', 'molecule', '#2c5a7a', 'bench', 'glass textbook'),
  bio: k('chart', 'Research Poster', 'Methods|Results|Conclusions', 'helix', '#2a6a5a', 'bench', 'scope glass'),
  geology: k('chart', 'Geologic Map', 'Core samples|Field survey|Stratigraphy', 'strata', '#7a4a2a', 'flat bench', 'scope meeting'),
  water: k('chart', 'Watershed Survey', 'Stream gauges|Rainfall totals|Water samples', 'river', '#2a5a80', 'flat bench', 'glass laptop'),
  nature: k('chart', 'Field Survey', 'Species counts|Habitat plots|Field season', 'leaf', '#3e6a3a', 'flat bench', 'scope textbook'),
  crops: k('chart', 'Field Trials', 'Planting dates|Soil samples|Harvest yields', 'plots', '#4e6a2a', 'flat bench', 'produce meeting'),
  livestock: k('board', 'Herd Records', 'Feed trials|Health checks|Breeding season', 'bars', '#6a4a2a', 'files', 'binders meeting'),
  farm: k('board', 'Farm Schedule', 'Planting|Equipment service|Harvest', 'plots', '#5a6a2a', 'files steel', 'binders meeting', true),
  astro: k('board', 'Observing Run', 'Telescope time|Reduce data|Colloquium', 'orbit', '#1e2a50', 'cart', 'laptop textbook'),
  psych: k('board', 'Study Design', 'Recruit participants|Run sessions|Analyze results', 'bell', '#4a4a7a', 'cart', 'laptop textbook'),

  art: k('pin', 'Studio Critique', 'Sketches|Color studies|Exhibition prep', 'swatch', '#a8482e', 'easel flat', 'meeting pot'),
  ceramics: k('board', 'Kiln Schedule', 'Bisque firing|Glaze tests|Load kiln Friday', 'vase', '#8a4a2a', 'bench flat', 'meeting pot'),
  design: k('chart', 'Floor Plan', 'Site review|Elevations|Model due Friday', 'plan', '#24486e', 'draft flat', 'meeting laptop'),
  music: k('chart', 'Rehearsal', 'Sectionals Tue|Recital prep|Concert Friday', 'staff', '#5a2a22', 'piano stand', 'meeting textbook'),
  stage: k('board', 'Rehearsal Schedule', 'Blocking|Tech week|Opening night', 'timeline', '#6a2a4a', 'files', 'meeting laptop'),
  media: k('board', 'On Air', 'Morning show|Interviews|Edit by 3 pm', 'wave', '#7a2a2a', 'mixer', 'phones meeting'),
  print: k('board', 'Production', 'Proofs due|Press check|Bind and ship', 'swatch', '#2a4a5a', 'flat printer', 'papers meeting'),

  church: k('chart', 'Be Still', 'and know that|I am God|Psalm 46:10', 'cross', '#6a2e34', 'cart', 'textbook meeting'),
  jewish: k('chart', 'Shabbat Shalom', 'Friday services|Torah study|Community dinner', 'star', '#23407a', 'cart', 'textbook meeting'),
  muslim: k('chart', 'Prayer Times', 'Fajr|Dhuhr|Asr', 'rosette', '#1f5a52', 'cart', 'textbook meeting'),
  faith: k('pin', 'Gatherings', 'Sunday service|Community meal|Service day', 'sun', '#3d5a5a', 'cart', 'textbook meeting'),

  medical: k('chart', 'Patient Care', 'Follow-up visits|Lab results|Referrals', 'pulse', '#1f6a78', 'clinic files', 'papers meeting'),
  dental: k('chart', 'Dental Health', 'Brush twice daily|Floss every day|Checkup at 6 months', 'tooth', '#2a6a8a', 'clinic files', 'papers meeting'),
  eyes: k('chart', 'Eye Chart', 'E|F P|T O Z', 'eyechart', '#2a3a4a', 'files', 'papers meeting'),
  therapy: k('chart', 'The Spine', 'Posture|Mobility|Recovery plan', 'spine', '#2a6a6a', 'plinth files', 'meeting papers'),
  vet: k('chart', 'Animal Care', 'Vaccinations|Wellness exams|Surgery prep', 'paw', '#2a5a6a', 'clinic files', 'papers meeting'),
  speech: k('board', 'Therapy Goals', 'Articulation|Hearing screening|Parent meeting', 'wave', '#3a5a7a', 'cart', 'textbook meeting'),
  counsel: k('pin', 'Resources', 'Appointments|Support groups|Workshops', 'sun', '#4a6a5a', 'files', 'meeting pot'),

  law: k('chart', 'Law Office', 'Hearings|Briefs due|Client meetings', 'scales', '#5c2a2a', 'files boxes', 'binders meeting'),
  finance: k('chart', 'Market Outlook', 'Portfolio review|Quarterly returns|Client reviews', 'bars', '#1e4a3c', 'files printer', 'papers meeting'),
  realty: k('chart', 'Floor Plans', 'Showings|Lease renewals|Maintenance', 'plan', '#2e5a5a', 'files', 'meeting papers'),
  civic: k('chart', 'District Map', 'Public hearing|Budget review|Permits', 'map', '#263a5a', 'files flat', 'binders meeting'),
  police: k('board', 'Shift Briefing', 'Roll call 0700|Patrol assignments|Reports due', 'shield', '#1f2f50', 'steel files', 'binders meeting', true),
  fire: k('chart', 'Fire Safety', 'Training drills|Apparatus checks|Inspections', 'flame', '#8a2420', 'steel files', 'binders meeting', true),
  post: k('board', 'Route Schedule', 'Morning sort|Dispatch 3 pm|Parcel pickup', 'parcel', '#2a3a6a', 'shelf stock', 'papers meeting', true),

  sport: k('board', 'Game Plan', 'Film review|Practice 3:30|Scouting report', 'court', '#13294b', 'trophy', 'meeting laptop'),
  fitness: k('board', 'Class Schedule', 'Morning classes|Staff shifts|Equipment check', 'court', '#1f4a6a', 'trophy steel', 'meeting laptop'),
  greek: k('chart', 'Chapter', 'Philanthropy week|Chapter meeting|Homecoming', 'crest', '#5a2430', 'trophy', 'meeting laptop'),
  dorm: k('pin', 'Residence Life', 'Floor meetings|Move-in|Duty schedule', 'house', '#2e4a6a', 'cubbies files', 'meeting laptop'),
  culture: k('pin', 'Events', 'Heritage month|Student welcome|Community dinner', 'sun', '#a8482e', 'cart', 'meeting laptop'),
  community: k('pin', 'Programs', 'Volunteers|Family night|Food drive', 'sun', '#3a6a5a', 'files', 'meeting papers'),
  kids: k('pin', 'Our Week', 'Story time|Art projects|Family picnic', 'sun', '#c06a3a', 'toys', 'games meeting'),
  school: k('board', 'This Week', 'Staff meeting|Parent conferences|Report cards', 'week', '#2f5a48', 'cart files', 'textbook meeting'),
  library: k('pin', 'Collections', 'New acquisitions|Cataloging|Exhibits', 'book', '#4a3a2a', 'cart', 'textbook laptop'),

  auto: k('board', 'Service Board', 'Bay 1 - brakes|Bay 2 - oil change|Parts order', 'car', '#8a3a20', 'tools steel', 'binders meeting', true),
  dealer: k('board', 'Sales Board', 'Test drives|New inventory|Deliveries', 'car', '#2a3a5a', 'files', 'meeting papers'),
  works: k('board', 'Work Orders', 'Repairs due|Parts order|Safety check', 'gear', '#8a5a1a', 'tools steel', 'binders meeting', true),
  build: k('chart', 'Project Schedule', 'Site prep|Framing|Inspection', 'timeline', '#2a4a6a', 'flat draft', 'meeting binders', true),
  warehouse: k('board', 'Shipping', 'Receiving 8 am|Inventory count|Outbound trucks', 'racks', '#7a5a1a', 'shelf stock', 'binders meeting', true),
  retail: k('board', 'Staff Schedule', 'Inventory count|New shipment|Weekend hours', 'week', '#5a3a5a', 'shelf stock', 'papers meeting', true),
  food: k('board', 'Prep & Orders', 'Produce delivery|Staff schedule|Weekly specials', 'plate', '#7a3a22', 'shelf', 'pantry meeting', true),
  coffee: k('board', 'This Week', 'Bean order|Shift schedule|Seasonal drinks', 'cup', '#6a4a2a', 'shelf', 'meeting papers', true),
  hotel: k('board', 'Front Desk', 'Arrivals|Housekeeping|Group booking', 'week', '#3a4a5a', 'files printer', 'papers meeting'),
};
