
export type Lab = 'wet' | 'support' | 'dry' | 'human' | 'field' | 'motion' | 'clinical' | 'imaging' | 'clean' | 'anatomy' | 'testing' | 'growth' | 'livestock'
  | 'farm' | 'food' | 'sensory' | 'animals' | 'scope' | 'optics' | 'materials' | 'heavy' | 'robots' | 'hearing' | 'compute' | 'design';

const RULES: [RegExp, Lab][] = [
  [/wind tunnel|blowdown|anechoic/, 'testing'],
  [/clean ?room/, 'clean'],
  [/growth chamber|controlled.environment/, 'growth'],
  [/sensory|taste panel/, 'sensory'],
  [/firefighter/, 'motion'],
  [/audiolog|auditory|\bvoice\b|speech|hearing|phonetic|acoustic/, 'hearing'],
  [/food (preparation|processing|product development)|dry processing|instructional kitchen|teaching kitchen|cooking|quantity foods|meat (science|quality)|animal evaluation|precision fermentation|pilot plant/, 'food'],
  [/insectary|vivarium|animal colony|animal holding|aquatic|fish room/, 'animals'],
  [/seed (lab|house|testing|processing)|field (research|lab)|headhouse|sample processing|crop sample|horticultur|agronomy (south )?farm|research farm|round barns/, 'farm'],
  [/anatomy|dissection|necropsy/, 'anatomy'],
  [/exercise|kinesiolog|biomechan|motor control|gait|sport science|physical therapy|human performance|used by hk\b/, 'motion'],
  [/psych|percept|cognit|observation|interview|(social|opinion|telephone) survey|survey research|human factors|usability|education|learning research|child|family|hdfs|virtual reality|\bvr\b|homexr|immersive|space for researchers/, 'human'],
  [/remote sensing|geospatial|\bgis\b|visuali[sz]ation|software|cyber|data scien|supercomput|computer science|mathemat|actuarial|statistic|econom|observatory|astronom/, 'compute'],
  [/laser|optic(?!al lithograph)|photon|quantum/, 'optics'],
  [/electron microscop|\b(tem|stem|sem|nmr|epr|sims|xps)\b|cryo-em|ion beam|tomograph|atom probe|x-ray|cytometry|confocal|microscopy|scanning probe|spatial imaging|core facilities imaging|spectromet|spectroscop/, 'scope'],
  [/water resources engineering|geotech|asphalt|concrete|cement/, 'heavy'],
  [/geochem|chem|synthesis|formulation|titration|battery|electrochem/, 'wet'],
  [/geolog|geoscien|geophysic|earth (science|materials)|petrolog|mineralog|sediment|rock core|core and sample|\bisgs\b|paleo|anthropolog|archaeolog|osteolog|collections|specimen preparation/, 'field'],
  [/robot|autonom|mechatron/, 'robots'],
  [/microstructure|metallurg|metallograph|materials|ceramic|deposition|sputter|evaporation|ion milling|plasma|accelerator|ion implant|furnace|cutting, grinding/, 'materials'],
  [/mechanic|civil|structur|aerodynam|aerospace|fluid|refrigeration|air conditioning|manufactur|wood|nuclear|transportation|indoor climate|product testing|prototype|engineering light/, 'heavy'],
  [/design research|product design|fine and applied arts/, 'design'],
  [/electr|circuit|physic|instrument|signal|network|superconduct|nanotech|device|design|fabricat|current/, 'dry'],
  [/comput/, 'compute'],
  [/behavio/, 'human'],
  [/bio|molecul|genom|genetic|microb|\bcell|\bwet\b|dna|medic|clinic|veterin|food|soil|soybean|seed|plant|crop|animal|entomol|ecolog|pest|pharm|pathol|water|physiolog|neuroscien|histolog|photosynth|environment|sustainab|autoclave|science lab/, 'wet'],
];
const FIRST: [RegExp, Lab][] = [
  [/water survey/, 'wet'],
  [/unit operations/, 'heavy'],
  [/cutting, grinding|specimen coating/, 'materials'],
  [/fluorescence microscopy|confocal/, 'scope'],
  [/signal integrity/, 'dry'],
  [/plant and sample lab/, 'farm'],
  [/animal behavior|biological physics|psychophysiology|non-surgical|natural products|synthetic.biology|biosafety/, 'wet'],
  [/behavioral neuroscience|cognitive neuroscience/, 'human'],
  [/computing and electronics|device characterization|physical properties|thermal cycling|optical imaging|fiber optics/, 'dry'],
  [/3d laser lithography/, 'materials'],
  [/mechanical design|electronics design|senior design|circuit design|instrument.building/, 'dry'],
  [/agricultural engineering|agricultural and biological/, 'heavy'],
  [/biological control|medical entomology|insect infection/, 'wet'],
  [/meat and muscle biology/, 'wet'],
  [/shared (instrument|equipment)|instrument (room|and)/, 'wet'],
];
const HOSTS: [RegExp, Lab][] = [
  [/christopher hall|children's research|mckechnie/, 'human'],
  [/freer hall|huff hall|recreation center|\bfsi\b/, 'motion'],
  [/forbes natural history/, 'wet'],
  [/davenport|natural history building|natural resource studies|nuclear physics laboratory$/, 'field'],
  [/nuclear physics lab$/, 'dry'],
  [/madigan|morrill|burrill|evers|enterpriseworks|advanced tech|natural resources building|soybean research center|bioprocess/, 'wet'],
  [/technology development/, 'dry'],
  [/ceramics/, 'materials'],
  [/superconductivity|holonyak/, 'dry'],
  [/swine research/, 'animals'],
];
const SUPPORT = /instrument (room|and)|shared (instrument|equipment)|support|service lab|prep(aration)? room|core facilit|autoclave/;

const clean = (s: string) => s.toLowerCase().replace(/\((mrl|listed|scheduled|labeled)[^)]*\)?/g, ' ').replace(/(beside|adjoining|across|east of|west of|north of|south of)[^;,.]*/g, ' ');

export function fieldOf(s: string): Lab | undefined {
  const t = clean(s);
  if (!t.trim()) return undefined;
  const k = (FIRST.find(([re]) => re.test(t)) ?? RULES.find(([re]) => re.test(t)))?.[1];
  if (k === 'anatomy' && /neuro|physiolog/.test(t)) return 'wet';
  return k;
}
const hostOf = (s: string) => HOSTS.find(([re]) => re.test(s))?.[1] ?? fieldOf(s);

export const misfiled = (room: string): Lab | undefined => (/electron microscop|scanning probe|focused ion beam/.test(room) ? 'scope' : /sensory evaluation/.test(room) ? 'sensory' : undefined);

export const foreign = (room: string, host: string, wants: string[]) => /\bmusc\b|piano lab|crime.scene|tactical|first aid|\bcpr\b|escape room/.test(room) || /music building|police training/.test(host) || wants.includes('piano');

export function labOf(room: string, host: string, wants: string[], about = '', n = 0): Lab {
  const asks = (re: RegExp) => wants.some((w) => re.test(w));
  if (/kedplasma/.test(host)) return 'wet';
  if (/clean ?room/.test(room) || (asks(/cleanroom/) && !asks(/^lab_bench$/))) return 'clean';
  if (/growth chamber/.test(room) || asks(/grow_bench/)) return 'growth';
  if (asks(/animal_stall/) || /large animal|equine/.test(room)) return 'livestock';
  if (asks(/wind_tunnel/) || /wind tunnel|anechoic/.test(room)) return 'testing';
  if (asks(/test_rig/) && (asks(/electrical_panel|hvac/) || /test(ing)? (lab|bay|cell|shed)|high.power|raindrop|rain drop/.test(room))) return 'testing';
  if (asks(/imaging_scanner/) && /\bmri\b|magnetic resonance|clinic|patient|medical|radiolog/.test(room) && !/nmr/.test(room)) return 'imaging';
  const own = fieldOf(room);
  if (asks(/exam_table/)) return own === 'motion' || own === 'anatomy' ? own : 'clinical';
  if (asks(/treadmill|exercise_bike/)) return 'motion';
  if (asks(/animal_cage/)) return 'animals';
  if (asks(/prep_table/)) return 'food';
  const hood = asks(/fume_hood/);
  let k = own;
  if (hood && k !== 'human' && k !== 'compute' && !(k === 'scope' && /cryo-em/.test(room))) k = 'wet';
  else if (!k && asks(/imaging_scanner/)) k = 'scope';
  else if (asks(/workbench|tool_cabinet/) && (!k || k === 'wet' || k === 'compute')) k = 'dry';
  if (!k) {
    k = hostOf(host) ?? fieldOf(about);
    if (asks(/test_rig/) && (!k || k === 'wet')) k = 'dry';
    k ??= 'wet';
    if (k === 'testing' || k === 'clean' || k === 'anatomy' || k === 'scope' || k === 'sensory' || k === 'growth') k = k === 'testing' ? 'heavy' : k === 'clean' || k === 'scope' ? 'dry' : k === 'growth' ? 'farm' : 'wet';
    if (/bevier/.test(host)) k = n % 3 === 0 ? 'food' : 'wet';
    else if (k === 'motion' && n % 3 === 2) k = 'human';
    else if (k === 'heavy' && /mechanical/.test(host) && n % 4 === 3) k = 'robots';
    else if (k === 'dry' && /superconduct|holonyak/.test(host) && n % 3 === 1) k = 'optics';
    else if (k === 'materials' && n % 4 === 3 && !/ceramic/.test(host)) k = 'wet';
  }
  if (k === 'wet' && /farm|seed house/.test(host) && !hood && !/chem|molecul|microb/.test(room)) k = 'farm';
  return k === 'wet' && SUPPORT.test(room) ? 'support' : k;
}

export function prevailing(rooms: string[]): string {
  const n = new Map<Lab, [number, string]>();
  for (const s of rooms) {
    if (/former/.test(s)) continue;
    const k = fieldOf(s);
    if (k) n.set(k, [(n.get(k)?.[0] ?? 0) + 1, s]);
  }
  return [...n.values()].sort((p, q) => q[0] - p[0])[0]?.[1] ?? '';
}
