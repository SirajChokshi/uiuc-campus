import type { BuildingType } from './sense-type.ts';
import type { TopicId } from './swap-words.ts';

type Subject = TopicId | 'economics' | 'chemistry' | 'planning' | 'maths';
export interface Place { k: string; type: BuildingType; text: string; name: string; trade: string; tenant: boolean }

const find = <T>(list: [RegExp, T][], s: string): T | undefined => (s.trim() ? list.find(([re]) => re.test(s))?.[1] : undefined);

const CODES: Record<string, Subject> = {
  socw: 'society', ci: 'teaching', epsy: 'teaching', edpsy: 'teaching', eol: 'teaching', sped: 'teaching', hdfs: 'psychology',
  cw: 'letters', engl: 'letters', hist: 'society', ps: 'society', soc: 'society', anth: 'society', phil: 'letters', rel: 'society', gws: 'society', afst: 'society', lls: 'society',
  span: 'language', fr: 'language', ling: 'language', ger: 'language', ital: 'language', chin: 'language', japn: 'language', eil: 'language',
  law: 'law', psyc: 'psychology', shs: 'speech', kin: 'anatomy', chlh: 'anatomy', mcb: 'biology', ib: 'biology', ansc: 'animals', cpsc: 'crops', nres: 'earth',
  cs: 'code', is: 'code', phys: 'physics', astr: 'stars', geol: 'earth', atms: 'earth', geog: 'planning', up: 'planning',
  me: 'engineering', ece: 'engineering', cee: 'engineering', ae: 'engineering', mse: 'engineering', tam: 'engineering', se: 'engineering', abe: 'engineering',
  chem: 'chemistry', chbe: 'chemistry', math: 'maths', stat: 'maths', econ: 'economics', ace: 'economics', badm: 'business', fin: 'business', accy: 'business',
  arch: 'design', la: 'design', art: 'studio', artd: 'studio', arts: 'studio', arte: 'studio', arth: 'letters', faa: 'studio', mus: 'music', musc: 'music', thea: 'stage', danc: 'stage', rst: 'society', adv: 'business', jour: 'letters', cmn: 'society',
};

const SUBJECTS: [RegExp, Subject][] = [
  [/anthropolog|archaeolog/, 'society'],
  [/chemistry|biochem/, 'chemistry'],
  [/earth science|geolog/, 'earth'],
  [/astronom|astrophys|observator|planetar/, 'stars'],
  [/veterinar|\bvet med|pathobiolog|clinical skills learning/, 'vet'],
  [/speech (and|&) hearing|speech.language|audiolog|hearing (science|opportunit|aid|clinic)/, 'speech'],
  [/psycholog|child development|child and family|\bhdfs\b|christopher hall|behavioral (science|research)|neuroscien/, 'psychology'],
  [/\blaw\b|legal studies|moot/, 'law'],
  [/kinesiolog|anatomy|physiolog|medical sciences|college of medicine|nursing|applied health|huff hall|freer hall/, 'anatomy'],
  [/animal|livestock|equine|dairy|meat science|stock pavilion|beef|swine|poultry/, 'animals'],
  [/physics|loomis|nuclear|plasma|fusion/, 'physics'],
  [/engineer|aerodynamic|mechanical|electrical|civil |aerospace|materials|ceramics building|nanotech|superconduct|fabricat|talbot|everitt|newmark|transportation|building research|warm air|littelfuse/, 'engineering'],
  [/comput|siebel|software|informatic|information scien|data science|coordinated science|ncsa|machine learning|cyber|\bxr\b|virtual reality/, 'code'],
    [/chemi|noyes|roger adams/, 'chemistry'],
  [/crop|agronom|agricult|soybean|horticult|plant (scien|biolog|patholog)|madigan|turner hall|mumford hall|fruit research|pest management|growth chamber|food science|bioprocess|bevier|funk library/, 'crops'],
  [/biolog|burrill|morrill|genom|biotech|entomolog|vivarium|microb|molecular|life scien|pollinat|natural history/, 'biology'],
  [/geolog|isgs|rock core|water survey|natural resource|atmospher|climate|sustainab|environmental|ecolog/, 'earth'],
  [/mathemat|\bmath\b|altgeld|statist/, 'maths'],
  [/econom/, 'economics'],
  [/business|commerce|wohlers|accountan|gies college/, 'business'],
  [/urban|city planning|regional planning|geograph|noble hall/, 'planning'],
  [/architect|temple buell|landscape|design research/, 'design'],
  [/linguist|language|literatures, cultures|spanish|french|german|esl\b/, 'language'],
  [/english|literat|creative writing|writing (center|workshop|studio)|poetry|philosoph|humanit|journalism|rhetoric/, 'letters'],
  [/education|children's research|teacher prep|curriculum/, 'teaching'],
  [/histor|sociolog|anthropolog|political|social work|labor &|labor and|employment relations|\w+ studies|public affairs|government and|davenport|lincoln hall|david kinley|communication (studies|department)|media studies|gregory hall/, 'society'],
  [/music|orchestra|choir|band building/, 'music'],
  [/theat(re|er) (department|studies)|used by theat|\bdance\b|performing arts/, 'stage'],
  [/\bart (room|studio|class)|fine arts|painting|sculpture|photograph|calligraphy|art and design/, 'studio'],
];

const TRADES: [RegExp, TopicId][] = [
  [/environmental health|health and safety|occupational safety/, 'ehs'],
  [/title (insurance|company)|title & |closings|realty|realtors?\b|real estate|property management/, 'realty'],
  [/software|digital product|digitalab|designlab|\bai\b|data engineering|\bit services|cloud|nvidia|yahoo|wolfram|computing applications|administrative information|web (design|develop)|cyber|app develop|semiconductor/, 'code'],
  [/insur|state farm|allstate|country financial|farmers agent|nationwide/, 'insurance'],
  [/accounting|accountant|\btax|cpa\b|bookkeep|jackson hewitt|h&r block/, 'taxes'],
  [/investment|investor|wealth|financ\w* (advis|plan|consult|concept|service)|financial advis|edward jones|retirement|ameriprise/, 'wealth'],
  [/\blaw\b|attorney|lawyer|legal|public defender|prosecutor|state's attorney/, 'legal'],
  [/architect|interior design|landscape design/, 'design'],
  [/marketing|advertis|creative (agency|workspace)|public relations|branding/, 'agency'],
  [/philanthrop|fundraising|advancement|development office|alumni/, 'giving'],
  [/engineer|construction|contractor|paving|pavement/, 'project'],
  [/crop science|agricultural science/, 'crops'],
];

const CLINICS: [RegExp, TopicId][] = [
  [/dentist|dental|dentistry|orthodont|oral surg/, 'dental'],
  [/counsel|psycholog|psychiatr|behavioral|mental health|therap(y|ist) (practice|group)|addiction|recovery center/, 'counseling'],
  [/speech|audiolog|hearing (science|opportunit|aid|clinic)/, 'speech'],
  [/plasma|blood|donor|impactlife/, 'donors'],
];

const CAMPUS_ROOM = /teaching space used by|general assignment|department of|college of|graduate|faculty|university course|lecture/;
const DESK = new Set(['office', 'open_office']), CLASS = new Set(['classroom', 'lecture']);
const CAMPUS = new Set<BuildingType>(['academic', 'research', 'arts', 'library', 'union', 'school']);
const FLATS = new Set<BuildingType>(['apartments', 'mixed_use', 'house']);
const STUDY = /study|tutor|homework|academic support|learning (resource|center|commons)|english class/;
const ADMIN = /advising|admissions|registrar|records|student services|administration|administrative|department(al)? (main )?office|main office|front office|business office|human resources|personnel|staff office|staff work areas?|general manager|\bdean|career|reception/;
const YOUNG = /elementary|middle school|primary|nursery|pre-?school|montessori/;
const TEAM = /basketball|football|baseball|softball|volleyball|soccer|tennis|golf|wrestling|track|athlet|coach|varsity|ubben|irwin|bielfeldt|huff|armory|stadium|arena|field house/;

const STOCK: Partial<Record<Subject, string>> = { economics: 'acad_whiteboard', chemistry: 'hd_var_acad_whiteboard_a', planning: 'hd_var_acad_whiteboard_b', maths: 'acad_chalkboard' };
const NEAR: Record<'economics' | 'chemistry' | 'planning' | 'maths', TopicId | undefined> = { economics: 'business', chemistry: undefined, planning: 'society', maths: 'physics' };

function subjectOf(s: string): Subject | undefined {
  const code = /used by ([a-z]{2,5})\b/.exec(s)?.[1];
  if (code) return CODES[code] ?? find(SUBJECTS, s.replace(/histor\w*/g, ''));
  return find(SUBJECTS, s);
}

function sportOf(P: Place): TopicId {
  const all = `${P.text} ${P.trade} ${P.name}`;
  if (/basketball|volleyball/.test(all)) return 'hoops';
  if (P.type === 'arena' || P.type === 'stadium' || TEAM.test(all)) return 'sport';
  return P.k === 'fitness' || /crossfit|fitness|gym|training|yoga|anytime|planet|weights|strength|conditioning/.test(all) ? 'fitness' : 'sport';
}

const WEAK = /language|histor|education|business|communication|environment|materials|music/;

function onCampus(P: Place): Subject | undefined {
  const { k, type, text, name } = P;
  if (type === 'school' || /uni high|high school|elementary/.test(text)) {
    if (/art room|fine arts/.test(text)) return 'studio';
    if (/music|band room|choir/.test(text)) return 'music';
    if (DESK.has(k) || ADMIN.test(text)) return 'school';
    if (YOUNG.test(name)) return CLASS.has(k) || /instruction|tutor|reading|group/.test(text) ? 'lesson' : 'school';
    return /special education|young adult/.test(name) ? 'teaching' : undefined;
  }
  if (/athlet/.test(`${text} ${name}`)) return 'sport';
  if (/facilit/.test(name)) return 'works';
  if (/admissions|administration|student services|personnel services/.test(name) && !CLASS.has(k)) return 'campus';
  if (/residential life|area office|housing/.test(text)) return 'campus';
  if (type === 'union' && /resident/.test(text)) return 'hall';
  if (/incubator|coworking|tenant (office|r&d)|enterpriseworks/.test(`${text} ${name}`)) return 'office';
  const own = subjectOf(text), home = subjectOf(name);
  if (ADMIN.test(text) && !CLASS.has(k) && k !== 'lab' && !(type === 'research' && /staff office|main office/.test(text))) return 'campus';
  const sub = own && home && WEAK.test(text) && !/used by/.test(text) ? home : own ?? home;
  if (sub) return sub;
  if (/general assignment/.test(text)) return undefined;
  if (STUDY.test(text) || k === 'library' || k === 'lounge') return 'study';
  if (type === 'research' && !CLASS.has(k)) return 'research';
  if (DESK.has(k)) return 'campus';
  return undefined;
}

export function subjectFor(P: Place, was: TopicId | undefined, model: string): TopicId | undefined {
  const got = choose(P, was);
  if (got === undefined || !Object.hasOwn(NEAR, got)) return got as TopicId | undefined;
  return STOCK[got] === model ? undefined : NEAR[got as keyof typeof NEAR];
}

function choose(P: Place, was: TopicId | undefined): Subject | undefined {
  const { k, type, text, name, trade } = P, who = P.tenant ? `${trade} ${name}` : name, all = `${text} ${who}`;
  const firm = find(TRADES, text) ?? find(TRADES, who);

  if (/lifelong|senior (living|citizen|center)|retirement (community|living)|assisted living|supportive living|adult (education|learning)/.test(all) && !DESK.has(k) && k !== 'fitness' && k !== 'computer_lab') return 'community';
  if (k === 'fitness' || k === 'gym' || k === 'locker') return sportOf(P);
  if (k === 'computer_lab' || /computer (lab|center|centre|room|lounge|area)/.test(text)) {
    if (was === 'safety' || was === 'kids' || was === 'studio') return was;
    const own = subjectOf(text.replace(/computer/g, '')), sub = own ?? (CAMPUS.has(type) ? subjectOf(name) : undefined);
    if (own && /research|science|work/.test(text) && own !== 'code') return own;
    return sub === 'code' || sub === 'engineering' || sub === 'studio' ? sub : 'computers';
  }
  if (k === 'music') return 'music';

  if (was === undefined) {
    if (/parking/.test(text)) return 'parking';
    if (type === 'dorm' || type === 'greek') {
      if (DESK.has(k)) return 'campus';
      if (STUDY.test(text) || CLASS.has(k) || k === 'library' || /discussion section/.test(text)) return 'study';
      return type === 'greek' ? 'chapter' : 'hall';
    }
    if (FLATS.has(type) || type === 'community') {
      if (/used by|graduate college|college of|department/.test(text)) return subjectOf(text) ?? (DESK.has(k) ? 'campus' : undefined);
      return STUDY.test(text) || k === 'library' ? 'study' : 'neighbors';
    }
    if (type === 'gym' || type === 'arena') return subjectOf(text) ?? subjectOf(name);
    if (type === 'office' || type === 'research') {
      if (/facilit/.test(name)) return 'works';
      if (/athlet/.test(name)) return 'sport';
      if (/fruit research|farm/.test(name)) return 'crops';
    }
    if (type === 'office' && !CAMPUS_ROOM.test(text)) return 'campus';
    if (type === 'arts' && !subjectOf(all) && !ADMIN.test(text)) return /journalism|media/.test(name) ? 'letters' : /art|design|studio|craft|potter/.test(all) ? 'studio' : DESK.has(k) ? 'campus' : undefined;
    return onCampus(P);
  }

  switch (was) {
    case 'church': return DESK.has(k) || /council|board meeting|staff/.test(text) ? 'parish' : was;
    case 'sport': return /lounge|laptop|cowork/.test(text) || k === 'lounge' ? 'study' : sportOf(P);
    case 'residents':
      if (STUDY.test(text)) return 'study';
      if (/leas|manag|resident(ial)? services|property|back office/.test(text)) return was;
      if (type === 'mixed_use' && DESK.has(k)) return firm ?? 'office';
      if (CLASS.has(k)) return 'study';
      return DESK.has(k) ? was : 'neighbors';
    case 'finance':
      if (/\bbank|lending|credit union/.test(text)) return was;
      if (firm && firm !== 'project' && firm !== 'giving') return firm;
      if (/city of|county|planning and (development|building)/.test(text)) return 'civic';
      return /human resources/.test(text) ? 'office' : was;
    case 'care': {
      if (firm === 'ehs' || firm === 'project') return firm;
      if (/advocacy|nonprofit|consumers|quality|leadership|billing/.test(all)) return 'office';
      return find(CLINICS, text) ?? find(CLINICS, who) ?? was;
    }
    case 'community':
      if (/athlet/.test(text)) return 'sport';
      if (/disability resources|advising/.test(all)) return 'campus';
      return /garden/.test(name) ? 'garden' : was;
    case 'garden': return /plant scien|research|horticultural techniques/.test(all) ? 'crops' : was;
    case 'works':
      if (type === 'post_office') return 'postal';
      if (type === 'parking') return 'parking';
      if (/comput/.test(name)) return 'code';
      if (type === 'barn') return 'animals';
      return type === 'warehouse' && /warehouse|receiving|stores|distribution|logistic|storage|supply/.test(all) && !/waste|chemical|recycl/.test(all) ? 'stockroom' : was;
    case 'office': {
      if (/housing/.test(text)) return 'campus';
      if (/sponsored programs|research subjects|academic programs|dean's|advising|global exchange|university office/.test(all)) return 'campus';
      if (/public affairs|international studies|asian.*studies|mathemat/.test(all)) return subjectOf(all) ?? 'campus';
      if (firm) return firm;
      if (/rentable|for rent|unidentified|unknown|commercial space|retail|for lease/.test(text)) return was;
      if (type === 'apartments' && !P.tenant && !/headquarters|commercial/.test(text)) return STUDY.test(text) || /think tank/.test(text) ? 'study' : DESK.has(k) ? 'residents' : 'neighbors';
      return was;
    }
    default: return was;
  }
}
