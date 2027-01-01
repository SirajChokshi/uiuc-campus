import type { Business } from '../../../core/data.ts';
import type { PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';
import { KITS, type Kit } from './rule-office-kit.ts';
import { workOf, type Work } from './rule-office-work.ts';
import { senseOf } from './sense-type.ts';
import { TOPICS, type Notes, type TopicId } from './swap-words.ts';

export type Second = 'diplomas' | 'cork' | 'calendar' | 'safety' | 'keys';
export type Store = 'steel' | 'shelf' | 'tools' | 'files';

export interface Trade {
  id: string;
  work: Work;
  kit: Kit;
  notes: Notes;
  second: Second;
  say: string[];
  tells: boolean;
  store?: Store;
  tool?: [string, string];
}

const low = (s: unknown) => String(s ?? '').toLowerCase().replace(/[’‘]/g, "'").replace(/_/g, ' ');
const notes = (head: string, lines: string, sketch: Notes['sketch'], side: string, more: string): Notes => ({ head, lines: lines.split('|'), sketch, side, more: more.split('|') });
const of = (t: TopicId) => TOPICS[t].notes[0];

interface Spec { second: Second; say: string; topic?: TopicId | Notes; kit?: Partial<Kit> & { text?: string }; tells?: boolean; store?: Store; tool?: [string, string] }
const spec = (second: Second, say: string, topic?: TopicId | Notes, more: Partial<Spec> = {}): Spec => ({ second, say, topic, ...more });

const SHELF: [string, string] = ['shelf', 'util_storage_shelf'], TOOLS: [string, string] = ['custom', 'util_tool_cabinet'], CART: [string, string] = ['custom', 'util_book_cart'];
const CLINIC: [string, string] = ['custom', 'hd_clinic_cart'], FLAT: [string, string] = ['cabinet', 'util_flat_file'];

const BASE: Partial<Record<Work, Spec>> = {
  office: spec('calendar', 'This Month', 'office', { tells: false }),
  admin: spec('diplomas', 'Diploma|Service Award', 'campus', { tells: false }),
  faculty: spec('cork', 'Office Hours|Seminar|Reading Group|Call for Papers', 'campus', { tells: false }),
  research: spec('cork', 'Startup News|Pitch Night|Demo Day|Mentor Hours', notes('Roadmap', 'Customer interviews|Prototype v2|Investor update|Launch in May', 'flow', 'To do', 'Pitch deck|Hiring|Metrics')),
  compute: spec('calendar', 'Release Plan', 'code'),
  engineer: spec('diplomas', 'Professional Engineer|License', 'project', { kit: { head: 'Site Plan', motif: 'plan', text: 'Grading|Drainage|Utilities' }, tool: FLAT }),
  church: spec('cork', 'Parish News|Sunday Worship|Choir Practice|Food Pantry', 'parish', { tool: CART }),
  medical: spec('diplomas', 'Medical License|Board Certified', 'care', { tool: CLINIC }),
  dental: spec('diplomas', 'Dental License|Doctor of Dental Surgery', 'dental', { tool: CLINIC }),
  eyes: spec('diplomas', 'Optometry License|Doctor of Optometry', notes('Patient Schedule', 'Eye exams 9-12|Contact fittings|Frames delivery|Follow-ups 3 pm', 'table', 'To do', 'Order lenses|Recall calls|Update charts')),
  therapy: spec('diplomas', 'License|Certificate', notes('Patient Goals', 'Mobility|Posture|Strength|Home exercises', 'table', 'This week', 'New patients|Re-evals|Staff training'), { tool: ['exam_table', 'com_massage_table'] }),
  vet: spec('diplomas', 'Veterinary License|Doctor of Vet. Medicine', 'vet', { tool: CLINIC }),
  speech: spec('diplomas', 'License|Certificate', 'speech'),
  counsel: spec('diplomas', 'License|Certificate', 'counseling'),
  law: spec('diplomas', 'Juris Doctor|Admission to the Bar', 'legal', { kit: { head: 'Attorneys at Law', text: 'Counsel|Advocacy|Service' } }),
  finance: spec('diplomas', 'Certificate|Award of Excellence', 'finance', { kit: { head: 'Banking Services', text: 'Checking & Savings|Home Loans|Business Banking' } }),
  realty: spec('cork', 'Available Now|1 Bedroom|2 Bedroom|Tours Daily', 'residents', { kit: { head: 'Floor Plans', text: 'One Bedroom|Two Bedroom|Three Bedroom' } }),
  civic: spec('cork', 'Public Notices|Board Meeting|Public Hearing|Budget Summary', 'civic'),
  police: spec('cork', 'Bulletins|Roll Call|Training Notice|Community Watch', 'safety', { store: 'steel' }),
  sport: spec('cork', 'This Season|Practice|Travel|Recruiting', 'sport'),
  fitness: spec('cork', 'Member News|Group Classes|Personal Training|Open Gym', notes('Staff Schedule', 'Front desk shifts|Class coverage|Equipment check|Member sign-ups', 'week', 'To do', 'Towel order|Clean mats|Renewals'), { kit: { motif: 'week' } }),
  community: spec('cork', 'Community Board|Volunteers|Family Night|Food Drive', 'community'),
  kids: spec('cork', 'For Families|Pickup Times|Field Trip|Snack Menu', 'kids', { tool: ['custom', 'util_toy_shelf'] }),
  auto: spec('cork', 'Service Menu|Oil Change|Brakes|Tires', notes('Service Board', 'Bay 1 - brakes|Bay 2 - oil change|Bay 3 - alignment|Parts due 2 pm', 'table', 'Waiting', 'Inspection|Battery|Tires'), { store: 'tools', tool: TOOLS }),
  dealer: spec('keys', 'Key Board', notes('Sales Board', 'Test drive 11 am|Delivery 3 pm|Trade-in appraisal|New arrivals Fri', 'table', 'Follow up', 'Financing|Paperwork|Detailing')),
  works: spec('safety', 'Safety First|Wear Eye Protection|Report Hazards', 'works', { store: 'tools', tool: TOOLS }),
  build: spec('safety', 'Jobsite Safety|Hard Hats Required|Report Hazards', 'project', { store: 'steel', tool: FLAT }),
  warehouse: spec('safety', 'Warehouse Safety|Watch for Forklifts|Lift Safely', 'stockroom', { store: 'shelf', tool: SHELF }),
  retail: spec('cork', 'Staff Notices|Shift Swaps|Weekly Specials|Closing Checklist', 'trade', { store: 'shelf', tool: SHELF }),
  food: spec('cork', 'Kitchen Notices|Health Permit|Staff Schedule|Supplier List', notes('Prep & Orders', 'Produce delivery 8|Staff schedule|Weekly specials|Inventory Sunday', 'week', 'Order', 'Produce|Dairy|Dry goods'), { store: 'shelf', tool: SHELF }),
  coffee: spec('cork', 'Staff Notices|Opening Checklist|Shift Swaps|Seasonal Menu', notes('This Week', 'Bean order Mon|Shift schedule|Seasonal drinks|Deep clean Sunday', 'week', 'Order', 'Milk|Cups|Pastries'), { store: 'shelf', tool: SHELF }),
  hotel: spec('cork', 'Front Office|Group Arrivals|Housekeeping|Event Schedule', notes('Front Desk', 'Arrivals: 42|Group check-in 3 pm|Room 214 repair|Breakfast setup', 'table', 'Housekeeping', 'Floor 2|Floor 3|Laundry'), { kit: { head: 'Front Desk', text: 'Arrivals|Housekeeping|Group Booking' } }),
  farm: spec('cork', 'Farm Notices|Planting Plan|Weather|Equipment Log', notes('Farm Schedule', 'Planting north field|Sprayer service|Soil samples|Harvest prep', 'table', 'To do', 'Fuel|Seed order|Fences'), { store: 'steel' }),
  crops: spec('cork', 'Field Notices|Trial Plots|Soil Samples|Harvest Dates', 'crops', { tool: FLAT }),
  music: spec('cork', 'Releases|Tour Dates|Studio Time|Showcases', 'music', { tool: ['piano', 'acad_piano_upright'] }),
  media: spec('cork', 'On Air|Show Schedule|Interviews|Deadlines', notes('On Air', 'Morning show|Interview 11|Edit by 3 pm|Evening news', 'wave', 'To do', 'Scripts|Promos|Logs')),
  print: spec('cork', 'Production|Proofs|Press Schedule|Shipping', notes('Production', 'Proofs due Tue|Press check|Bind and trim|Ship Friday', 'flow', 'Stock', 'Paper|Ink|Toner')),
  design: spec('cork', 'Studio|Site Visit|Client Review|Materials', 'design', { tool: FLAT }),
};

const NARROW: [RegExp, RegExp, string, Spec][] = [
  [/^admin$/, /philanthrop|foundation|fundraising|alumni/, 'giving', spec('diplomas', 'Certificate|Award', 'giving', { kit: { face: 'chart', head: 'Giving Campaign', motif: 'bars', tone: '#13294b', text: 'Scholarships|Donor Visits|Annual Fund' } })],
  [/^admin$/, /admissions|records|registrar/, 'admissions', spec('cork', 'Admissions|Open House|Deadlines|Transcripts', notes('Admissions', 'Application review|Campus tours 10 am|Decision letters|Open house prep', 'week', 'To do', 'Transcripts|Aid letters|Mailers'))],
  [/^admin$/, /student services|advising/, 'advising', spec('cork', 'For Students|Advising Hours|Registration|Scholarships', notes('Advising', 'Walk-ins 1-3 pm|Registration holds|Degree audits|Orientation prep', 'week', 'To do', 'Callbacks|Forms|Workshop'))],
  [/^admin$/, /research subjects|compliance/, 'compliance', spec('cork', 'Compliance|IRB Deadlines|Training|Templates', notes('Protocol Review', 'Board meeting Thu|Renewals due|Amendments|Consent forms', 'table', 'To do', 'Minutes|Audits|Training'))],
  [/^medical$/, /leadership|quality|headquarters|administration/, 'healthadmin', spec('diplomas', 'Accreditation|Quality Award', notes('Quality Review', 'Patient access|Wait times|Staffing plan|Satisfaction scores', 'chart', 'To do', 'Metrics|Budget|Board update'), { kit: { head: 'Quality of Care', text: 'Patient Access|Outcomes|Safety' } })],
  [/^office$/, /ameren|energy|power|electric|gas company/, 'utility', spec('diplomas', 'Safety Award|Certificate', notes('Operations', 'Outage review|Crew schedule|Substation upgrade|Storm prep', 'network', 'To do', 'Permits|Meters|Reports'), { kit: { face: 'chart', head: 'Service Territory', motif: 'map', tone: '#1f5a4a', text: 'Electric|Natural Gas|Reliability' } })],
  [/^office$/, /marketing|advertis|creative|public relations/, 'agency', spec('cork', 'Campaign|Mood Board|Deadlines|Client Feedback', 'agency', { kit: { face: 'chart', head: 'Campaign', motif: 'swatch', tone: '#6a3a6a', text: 'Audience|Message|Launch' } })],
  [/^finance$/, /insur|state farm|allstate|country financial/, 'insurance', spec('diplomas', 'Insurance License|Agent of the Year', 'insurance', { kit: { head: 'Insurance', motif: 'shield', text: 'Auto|Home|Life' } })],
  [/^finance$/, /account|\btax|cpa\b|bookkeep|jackson hewitt|h&r block/, 'taxes', spec('diplomas', 'Certified Public Accountant|Certificate', 'taxes', { kit: { head: 'Tax & Accounting', text: 'Tax Preparation|Bookkeeping|Payroll' } })],
  [/^finance$/, /invest|wealth|advis|planning|edward jones|retirement|ameriprise/, 'wealth', spec('diplomas', 'Financial Planner|Certificate', 'wealth')],
  [/^finance$/, /loan|lending|mortgage/, 'loans', spec('diplomas', 'License|Certificate', notes('Loan Pipeline', 'Applications in|Credit reviews|Closings Friday|Follow-up calls', 'table', 'To do', 'Appraisals|Documents|Approvals'), { kit: { head: 'Loans', text: 'Personal Loans|Home Loans|Auto Loans' } })],
  [/^realty$/, /real estate|realt|broker|title/, 'broker', spec('cork', 'New Listings|Open House Sun|3 Bed Ranch|Just Listed', 'realty', { kit: { head: 'Floor Plans', text: 'Living Room|Kitchen|Primary Suite' } })],
  [/^medical$/, /plasma|blood|donor/, 'donors', spec('diplomas', 'Certificate|Accreditation', 'donors', { kit: { head: 'Donor Care', text: 'Screening|Donation|Recovery' }, tool: CLINIC })],
  [/^medical$/, /pharmac/, 'pharmacy', spec('diplomas', 'Pharmacy License|Doctor of Pharmacy', notes('Pharmacy', 'Refills due|Vaccine clinic|Wholesaler order|Inventory count', 'table', 'To do', 'Prior auths|Returns|Transfers'), { kit: { head: 'Pharmacy', text: 'Prescriptions|Vaccinations|Consultations' } })],
  [/^print$/, /press|publish/, 'press', spec('cork', 'Editorial|Manuscripts|Catalog|Author Events', notes('Editorial', 'Manuscript review|Copyedits due|Cover proofs|Spring catalog', 'flow', 'To do', 'Contracts|Index|Marketing'), { kit: { face: 'chart', head: 'New Titles', motif: 'book', tone: '#5a2e2a', text: 'Spring Catalog|Forthcoming|Award Winners' }, tool: CART })],
  [/^(fitness|sport)$/, /basketball|ubben/, 'hoops', spec('cork', 'This Season|Practice|Travel|Recruiting', 'hoops', { kit: { ...KITS.sport } })],
];

function tenantOf(f: Floor, r: PRoom): Business | undefined {
  const own = r.src.tenant ? f.tenant(r.src.tenant) : undefined;
  if (own) return own;
  const all = f.tenants ?? [];
  return all.length === 1 && all[0].category !== 'apartments' ? all[0] : undefined;
}

function make(id: string, work: Work, S: Spec): Trade {
  const { text, ...over } = S.kit ?? {};
  const kit: Kit = { ...KITS[work], ...over, ...(text ? { lines: text.split('|') } : {}) };
  const N = typeof S.topic === 'string' ? of(S.topic) : S.topic ?? { head: kit.head, lines: kit.lines, sketch: 'week' as const, side: 'To do', more: ['Calls', 'Orders', 'Schedule'] };
  return { id, work, kit, notes: N, second: S.second, say: S.say.split('|'), tells: S.tells ?? true, store: S.store, tool: S.tool };
}

const made = new Map<string, Trade>();
const once = (id: string, work: Work, S: Spec) => { let t = made.get(id); if (!t) made.set(id, (t = make(id, work, S))); return t; };

export function tradeOf(f: Floor, r: PRoom): Trade {
  let work = workOf(f, r);
  const t = tenantOf(f, r), type = senseOf(f).type, name = low(f.b?.name || f.L.name), room = low(`${r.src.name ?? ''} ${r.src.use ?? ''}`);
  const who = t ? low(`${t.name} ${t.category} ${t.subcategory ?? ''}`) : name;
  if (work === 'office') {
    if (/rectory|parsonage/.test(name)) work = 'church';
    else if (type === 'community' || type === 'shelter' || /shelter|safe house|senior/.test(name)) work = 'community';
    else if (type === 'bank') work = 'finance';
    else if (/university office|advising|student/.test(room)) work = 'admin';
  }
  if ((work === 'farm' || work === 'works') && t && !/farm|barn/.test(name)) work = work === 'farm' ? 'crops' : 'engineer';
  const all = `${who} ${room}`;
  for (const [w, re, id, S] of NARROW) {
    if (!w.test(work) || !re.test(all)) continue;
    if (work === 'finance' && type === 'bank') break;
    return once(id, work, S);
  }
  const S = BASE[work];
  if (S) return once(work, work, S);
  return once(work, work, spec('cork', `Notices|${KITS[work].lines.join('|')}`));
}
