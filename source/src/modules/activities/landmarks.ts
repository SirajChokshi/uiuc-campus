export const LANDMARKS: { ids: string[]; match: RegExp; view?: readonly [number, number]; keepOut?: boolean; stadium?: boolean }[] = [
  { ids: ['alma_mater', 'osm:node/634161668'], match: /alma mater/i, view: [-0.64, -0.77] },
  { ids: ['main_quad', 'osm:way/138183447'], match: /^(the )?(main )?quad(rangle)?$/i },
  { ids: ['illini_union', 'osm:way/137475374'], match: /^illini union$/i, view: [0, -1] },
  { ids: ['altgeld', 'osm:way/220347991'], match: /altgeld/i, view: [-0.6, -1] },
  { ids: ['foellinger', 'osm:way/49898803'], match: /foellinger aud/i },
  { ids: ['morrow_plots', 'osm:relation/12906059', 'osm:way/128248683'], keepOut: true, match: /morrow plots/i, view: [0, 1] },
  { ids: ['main_library', 'osm:relation/1860882'], match: /^((the|university of illinois) )?main library$/i, view: [1, 0.1] },
  { ids: ['krannert', 'osm:way/138183445'], match: /krannert center/i, view: [-1, 0.3] },
  { ids: ['mcfarland', 'osm:way/137475345'], match: /mcfarland.*(tower|carillon)/i, view: [0, -1] },
  { ids: ['memorial_stadium', 'osm:relation/1952939'], stadium: true, match: /^(gies )?memorial stadium/i, view: [-1, 0.3] },
  { ids: ['state_farm_center', 'osm:way/899034633'], match: /state farm cent(er|re)|assembly hall/i, view: [-0.85, 0.5] },
  { ids: ['japan-house', 'osm:way/138260130'], match: /japan house/i },
  { ids: ['grainger', 'osm:way/137624140'], match: /grainger engineering library/i, view: [-0.15, 1] },
  { ids: ['beckman', 'osm:way/138520025'], match: /beckman institute/i, view: [0.1, 1] },
  { ids: ['osm:way/138519998'], match: /siebel center for computer science/i },
  { ids: ['john_bardeen_engineering_quadrangle', 'osm:way/138183426'], match: /bardeen (engineering )?quad/i },
  { ids: ['observatory', 'osm:way/137475356'], match: /university of illinois observatory/i, view: [0, -1] },
  { ids: ['harker_hall', 'osm:way/60921443'], match: /^harker hall$/i, view: [0, 1] },
  { ids: ['armory', 'osm:way/138183432'], match: /^(the )?armory$/i, view: [1, 0.2] },
  { ids: ['osm:node/1579076639'], match: /^red grange( statue)?$/i },
  { ids: ['engineering_hall', 'osm:way/137624122'], match: /engineering hall/i, view: [-0.2, 1] },
  { ids: ['siebel-design', 'osm:way/900185291'], match: /siebel center for design/i },
  { ids: ['lincoln_hall', 'osm:relation/11741953'], match: /lincoln hall/i, view: [1, 0.35] },
  { ids: ['osm:way/137490830'], match: /noyes lab/i },
  { ids: ['spurlock', 'osm:way/175637436'], match: /spurlock museum/i },
  { ids: ['south_quad', 'osm:way/138184414'], match: /south quad/i },
  { ids: ['osm:way/139332491'], match: /^(university (of illinois )?)?arboretum$/i },
  { ids: ['osm:way/1112153050'], match: /business instructional facility/i },
  { ids: ['osm:way/559595545'], match: /hallene gateway/i },
  { ids: ['osm:node/368074521'], match: /krannert art museum/i },
  { ids: ['osm:way/643252897'], match: /diana fountain/i },
];

export const recordId = (id: string) => id.replace(/^(node|way|relation)-(\d+)$/, 'osm:$1/$2');
export const LANDMARK_IDS = new Map(LANDMARKS.flatMap((l, i) => l.ids.map((id) => [id, i] as const)));

export const UNSUITABLE = /cemeter|graveyard|burial|eternal flame|infant|yingying|playfield|playing field|practice facility|detention|scoreboard|grandstand|nursery|boys & girls|dog park|fairground|hospital|medical cent|clinic\b|pool\b|book ?shop|^(the )?[\w-]+-[\w]+ house$|retention|basin|ditch|press box|concession|locker room|concourse|bleacher|storage|warehouse|maintenance|waste|laundry|power plant|incinerator|seed house|barn\b|shed\b|vivarium|daycare|child development|elementary|children|preschool|high school|oncology|cancer|chiropract|dentist|hospice|funeral|police|public safety|jail|supportive living|nursing|retirement|\bdr\.\s|m\.d\./i;
export const SOLEMN = /memorial( garden| bench| tree| grove)?$|memorial garden|in memory|remembrance|homage|dakota memories/i;

export const LECTURE = /\bhall\b|instructional|auditorium|siebel center for computer|laborator|sciences|electrical and computer|(english|education|literatures.*|psychology|architecture|music|mechanical engineering.*|civil and environmental engineering) building|college of law/i;
export const ALSO_LECTURE = /^(art and design building|natural history building|natural resources building|materials science (&|and) engineering building|transportation building|siebel center for design)/i;
export const NO_LECTURE = /administrat|admin\b|services|doctoral|research|computing applications|supercomput|petascale|football|basketball|baseball|softball|tennis|golf|training|recreation|gymnasium|fire|hospital|clinic|museum|performing arts|foundation|alumni|faculty|student center|\bunion\b|bookstore|observatory|experimental|survey|farm|annex|policy|radiation|nuclear|biological control|pest|entomolog|flagg hall|evers lab|processing|connector|micro and nano|coordinated science|bioprocess|wood engineering|police|admissions|housing|residence|office|^building \d+$|^i building$|^\d/i;
