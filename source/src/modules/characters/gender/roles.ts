import type { Gender } from './core.ts';

const ids = (g: Gender, s: string) => Object.fromEntries(s.split(/\s+/).filter(Boolean).map((k) => [k, g])) as Record<string, Gender>;

export const GENDERED_ROLES: Readonly<Record<string, Gender>> = {
  ...ids('female', `wcs wcs_stand swe wie women_in_computing women_in_engineering acm_w girls_rock girls_next_door illini_moms mothers_association
    sorority sorority_member sorority_sister panhellenic womens_team softball field_hockey illini_volleyball illini_soccer
    alpha_chi_omega alpha_delta_pi alpha_epsilon_phi alpha_gamma_delta alpha_kappa_alpha alpha_omicron_pi alpha_omega_epsilon alpha_phi alpha_xi_delta
    chi_omega delta_delta_delta delta_gamma delta_zeta gamma_phi_beta kappa_alpha_theta kappa_delta kappa_kappa_gamma phi_mu phi_sigma_sigma pi_beta_phi
    sigma_delta_tau sigma_kappa theta_phi_alpha zeta_tau_alpha four_h_house presby_hall busey_hall evans_hall busey_evans stratford_house
    bridal_suite convent lactation_room bride bridesmaid maid_of_honor mother mom sister daughter wife girlfriend aunt grandma grandmother niece granddaughter widow
    queen princess duchess lady waitress maid house_mother housemother goddess alumna`),
  ...ids('male', `fraternity fraternity_member fraternity_brother ifc other_guys illini_dads dads_association
    mens_team football baseball illini_wrestling illini_hockey quarterback linebacker
    acacia alpha_delta_phi alpha_epsilon_pi alpha_gamma_rho alpha_sigma_phi alpha_tau_omega beta_sigma_psi beta_theta_pi chi_psi delta_chi delta_kappa_epsilon
    delta_tau_delta delta_upsilon farmhouse farm_house kappa_sigma phi_delta_theta phi_gamma_delta phi_kappa_psi phi_kappa_sigma phi_kappa_tau phi_kappa_theta
    phi_sigma_kappa pi_kappa_alpha pi_kappa_phi psi_upsilon sigma_alpha_epsilon sigma_alpha_mu sigma_chi sigma_nu sigma_phi_epsilon
    tau_kappa_epsilon theta_xi triangle_fraternity zeta_beta_tau zeta_psi nabor_house koinonia koinonia_house
    grooms_room rectory groom groomsman best_man father dad brother son husband boyfriend uncle grandpa grandfather nephew grandson
    king prince baron gentleman weatherman postman`),
};

const GREEK = '(alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|mu|nu|xi|omicron|pi|rho|sigma|tau|upsilon|phi|chi|psi|omega)';
const LETTERS: Record<string, string> = { Α: 'alpha', Β: 'beta', Γ: 'gamma', Δ: 'delta', Ε: 'epsilon', Ζ: 'zeta', Η: 'eta', Θ: 'theta', Ι: 'iota', Κ: 'kappa', Λ: 'lambda', Μ: 'mu', Ν: 'nu', Ξ: 'xi', Ο: 'omicron', Π: 'pi', Ρ: 'rho', Σ: 'sigma', Τ: 'tau', Υ: 'upsilon', Φ: 'phi', Χ: 'chi', Ψ: 'psi', Ω: 'omega' };
const SORORITY = new RegExp(`(?<!\\b${GREEK} )\\b(alpha (chi omega|delta pi|epsilon phi|gamma delta|kappa alpha|kappa delta phi|omicron pi|omega epsilon|phi(?! (alpha|omega|sigma|delta))|sigma alpha|xi delta|delta chi)|chi omega|delta (delta delta|gamma|zeta|sigma theta|phi epsilon|phi omega|phi lambda)|gamma (phi beta|rho lambda)|kappa (alpha theta|delta(?! (rho|pi))|kappa gamma|delta chi|phi lambda)|phi (mu(?! alpha)|sigma sigma|sigma rho)|pi beta phi|sigma (delta tau|kappa|gamma rho|lambda gamma|lambda upsilon|psi zeta)|zeta (tau alpha|phi beta|sigma chi)|theta (phi alpha|nu xi)|sigma alpha iota|lambda theta alpha|omega phi beta|kappa phi(?! ${GREEK})|tri ?delt|4-?h house|presby hall|busey hall|evans hall|evans living room|busey evans|stratford house)\\b`);
const COED = /\b(co-?ed(ucational)?|all[ -]gender|gender[ -](neutral|inclusive)|unisex|alpha chi sigma|sigma phi delta|alpha kappa psi|alpha phi omega|alpha rho chi|delta sigma pi|phi sigma pi|phi alpha delta|phi delta phi|phi delta epsilon|kappa kappa psi|tau beta pi|phi beta kappa|phi kappa phi|eta kappa nu|sigma xi|evans scholars|theta tau|alpha epsilon delta|omega phi alpha|delta sigma theta coed|upsilon pi epsilon|chi epsilon|pi tau sigma|sigma gamma tau|alpha pi mu|phi eta sigma|sigma delta pi|phi alpha theta|psi chi|alpha lambda delta|phi theta kappa|sigma pi sigma|kappa delta pi|phi delta kappa|pi kappa lambda|alpha eta mu beta|omicron delta kappa|rho chi|beta gamma sigma|beta alpha psi|lambda pi eta|sigma tau delta|pi mu epsilon|epsilon pi tau|chi alpha|alpha psi lambda|alpha omega alpha|sigma theta tau|alpha zeta|gender and womens|womens and gender|women and gender|gender womens)\b/;
const FRATERNITY = new RegExp(`(?<!\\b${GREEK} )\\b${GREEK} ${GREEK}\\b(?! chapter)|\\b(acacia|farm ?house|triangle fraternity|nabor house|koinonia|zbt|frat|frats|fraternity|fraternities|fraternity member)\\b`);
const WOMEN_CLUB = /\b(girls rock|girls next door|illini moms|mothers association|illini volleyball|illini soccer|varsity volleyball|varsity soccer|volleyball locker room|volleyball at huff hall|huff volleyball|panhellenic|panhel|sisterhood|sorority|sororities|soror|swe|wie|acm w|girls who code|wics|wimse|techwomen|softball|field hockey)\b/;
const MEN_CLUB = /\b(other guys|illini dads|dads association|illini wrestling|varsity wrestling|wrestling locker room|illini (club )?hockey|fighting illini club hockey|brotherhood|football|baseball|quarterback|linebacker)\b/;
const WOMEN = /\b(women|womens|woman|female|females|girls?|ladies|lady|bride|bridesmaid|bridal suite|convent|mothers?|moms?|mama|sisters?|daughters?|aunt|auntie|grandmas?|grandmother|grandmothers|granddaughter|wife|wives|girlfriend|niece|widow|queen|princess|duchess|goddess|actress|waitress|maid|mrs|ms|miss|madam|maam|madame|nun|bachelorette|alumna|alumnae)\b/;
const MEN = /\b(men|mens|man|male|males|boys?|gentlemen|gentleman|gents|fraternity|fraternities|groom|groomsman|grooms room|rectory|fathers?|dads?|papa|brothers?|sons?|uncles?|grandpa|grandfather|grandson|husbands?|boyfriend|nephew|king|prince|baron|mr|sir|monk|frater|bachelor party|weatherman|postman)\b/;
const NEUTRAL = /\b((burger|burrito|pawn|smoothie|martin luther|march) king|king (park|patent|bed|size|sized|suite)|dairy queen|queen (bed|size|sized|anne)|bed (queen|king)|(queen|king) size|princess (theater|theatre)|papa (dels?|johns?|murphys?)|auntie annes?|mamas kitchen|sushi man|choong man|groom culture|sister (curls|city|station|school)|lady chapel|frat park|dads plaza|fraternity park|(dutch|five|einstein|halal|pour|sooie|mccabe|williams) (bros|guys|brothers)|brothers (bar|kitchen|upper)|kams row brothers|at brothers|sinclaires coffee( presby hall)?|meal plan at stratford house|sorority row( on east armory avenue)?|sister urbana cafe|club seating|moms weekend|dads weekend|ginkgo biloba|flag football|canadian football|american football soccer|football (superfan|superfans|fan|fans|season|seasons|weekend|win|float|jersey)|sand volleyball|comic sans ms|ms (in|degree|program|office)|(boot|per|in) ms|(near|m) miss|miss (chance|rate|count|shot)|vr ar mr|ar mr|grandma vase|alpha epsilon chapter|melee miss|m dad|farmhouse (style|table|sink)|rustic farmhouse|modeled on a farmhouse)\b/g;
const OUTSIDER = /\b(coach|coaches|coachs|visitor|visitors|guest|guests|referee|trainer|trainers|delivery|courier|house ?director|janitor|custodian|fans?|superfans?|spectators?|staff|studies|affairs|sculpture|statue|honoring|honors)\b/;
const WOMEN_VENUES = /\b(eichelberger field|demirjian park)\b/, MEN_VENUES = /\b(illinois field|memorial stadium|zuppke field)\b/;
const isWcs = (raw: string, t: string) => /\bWCS\b/.test(raw) || (/\bwcs\b/.test(t) && !/\bWCs\b/.test(raw) && !/\b(toilets?|restrooms?|bathrooms?|wc)\b/.test(t));

const fold = (s: string) => s.replace(/[Α-Ω]{2,3}/g, (g) => ` ${[...g].map((c) => LETTERS[c] ?? '').join(' ')} `).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[’']s\b/g, 's').replace(/[’']/g, '').replace(/\b4-h\b/g, '4h').replace(/[_/;-]+/g, ' ').replace(/\b4h\b/g, '4-h').replace(/\s+/g, ' ').trim();
const both = (t: string) => (/\b(men|mens)\b/.test(t) && /\b(women|womens)\b/.test(t)) || (/\b(fraternit(y|ies)|frat)\b/.test(t) && /\b(sorority|sororities)\b/.test(t))
  || (/\bboys?\b/.test(t) && /\bgirls?\b/.test(t)) || (/\bladies\b/.test(t) && /\bgentlemen\b/.test(t)) || (/\bvolleyball\b/.test(t) && /\bwrestling\b/.test(t));
const idOf = (s: string) => s.trim().toLowerCase().replace(/[\s-]+/g, '_');
const bare = (s: string) => /^(ms|miss|mr)$/i.test(s.trim()) || (/\b(ms|miss)\b/i.test(s) && !/\b(Ms|Miss)\.? [A-Z]/.test(s));

export function roleGender(role: string | null | undefined): Gender | null {
  if (!role) return null;
  const id = idOf(role);
  if (Object.hasOwn(GENDERED_ROLES, id)) return GENDERED_ROLES[id];
  if (bare(role)) return null;
  const t = fold(role).replace(NEUTRAL, ' ').replace(/\s+/g, ' ').trim();
  if (/\bhouse ?mother\b/.test(t)) return 'female';
  if (/\buncle type\b/.test(t)) return 'male';
  if (OUTSIDER.test(t) || /^brothers$/.test(t)) return null;
  if (isWcs(role, t)) return 'female';
  if (both(t)) return null;
  if (SORORITY.test(t)) return 'female';
  if (COED.test(t)) return null;
  if (/\b(women|womens|female)\b/.test(t) && !/\b(men|mens|male)\b/.test(t)) return 'female';
  if (/\b(men|mens|male)\b/.test(t) && !/\b(women|womens|female)\b/.test(t)) return 'male';
  const f = WOMEN.test(t) || WOMEN_CLUB.test(t), m = MEN.test(t) || MEN_CLUB.test(t) || FRATERNITY.test(t);
  if (!f && !m) return WOMEN_VENUES.test(t) ? 'female' : MEN_VENUES.test(t) ? 'male' : null;
  return f === m ? null : f ? 'female' : 'male';
}

const OWN_ROOM = /\b(restrooms?|bathrooms?|toilets?|washrooms?|lavatory|lavatories|wcs?|locker rooms?|lockers|showers?|changing rooms?|dressing rooms?|fitting rooms?|sauna|steam room|prayer (area|room|hall)|ablution|wudu|musalla)\b/;
const WASH_KIND = /^(restrooms?|bathrooms?|toilets?|washrooms?)$/;
const WOMEN_ROOM = /\b(women|womens|female|females|girls?|ladies)\b/, MEN_ROOM = /\b(men|mens|male|males|boys?|gentlemen|gents)\b/;
const WOMEN_PLACE = /\b(lactation|breastfeeding|mamava|mothers room|nursing room|nursing mothers|bridal suite|brides (room|suite)|bridesmaids? room|convent|house ?mothers? (room|suite|apartment))\b/;
const MEN_PLACE = /\b(grooms (room|suite)|groomsmen room|rectory|monastery)\b/;
const ANY_ROOM = /\b(family|single user|single|individual use|individual|childrens|kids|companion) (restrooms?|bathrooms?|toilets?|washrooms?|changing rooms?)\b|\b(restrooms?|bathrooms?|toilets?) for all\b|\bpowder room\b/;
const OPEN_ROOM = /\b(coach|coaches|coachs|coaching|staff|office of|advising|affairs|studies|department|management|operations|clinic|health|clothing|menswear|womenswear|store|shop|statue|sculpture|honoring|honors|museum|history|exhibits?|visitors?|guests?|referees?|officials|trainers?|janitor|janitorial|custodian|custodial|delivery|courier|house ?director|house ?directors|house ?parents?|resident director|resident directors|director|directors|cook|cooks|chef|chefs|bank|church|memorial|formerly|former|open to|open above|fans?|superfans?|spectators?|resources? center|resource center|womens center|hall of fame|displays?|chase|loading dock|stockroom|commercial kitchen|servery|(?<!chapter )(?<!house )offices?|coffee|cafe|concessions?|press box|grandstand|parking|garage|mechanical|boiler|utility|electrical|bar|trash|recycling|building service|maintenance|server room|network rack room|foundation|mckinley foundation|lincoln green|realty|leasing|front desk|area desk|lap swimming|public skating|open recreation|classes|hk \d+|marathon|recruiting|hosting|athletic training|sports medicine|treatment room|barber|barbershop|equipment|groundskeeping|catering kitchen|first aid|broadcast|media|lost and found|fice|rotc)\b/;
const VACATED = /^(delta kappa epsilon fraternity house|alpha xi delta sorority house|tau kappa epsilon senior house|sigma kappa|305 e(ast)? john st(reet)?)$/;
const CLUB_OFFICE = /\b(swe|wie|acm w|wics|wimse|techwomen|girls who code|society of women|womens (club|society|association|network|organization|group)|women (of|who|for|and))\b/;
const SHOWN_KIND = /^(sales floor|retail|grocery floor|checkout|stockroom|salon floor|shop|store|exhibit|exhibition|museum)$/;
const SHOWN = /\b(womens|mens|ladies|girls|boys|football|baseball|softball|sorority|fraternity|greek) (section|aisle|aisles|apparel|wear|shoes|footwear|accessories|grooming|jerseys|merchandise|gear|fashions?)\b|\b(apparel|merchandise|hall of fame|displays?|exhibits?|exhibition|table football|foosball)\b/;
const EXHIBIT_KIND = /^(exhibit|exhibition|gallery|museum)$/;
const SPORT = /\b(basketball|football|baseball|softball|volleyball|wrestling|soccer|hockey|swimming|diving|track|tennis|golf|gymnastics|lacrosse|rugby|athletics)\b/;
const TEAM_ROOM = /\b(locker rooms?|team (room|rooms|lounge|meeting|corridor|passage|tunnel|elevator)|players?|position group|dugouts?|bullpen|batting cages?|infield|field|weight room|weight training|strength|cardio|recovery|showers|practice|warm ?up)\b/;
const VENUE_PUBLIC = /\b(colonnades?|concourse|stands?|bleachers|seating|suites?|restrooms?|washrooms?|tickets?|ticket|tailgate|tailgating|lot|gate|gates|track)\b/;
const WATCHING_KIND = /^(stands|bleachers|seating bowl|concourse|concession|press box)$/;
const WATCHING = /\b(stands|bleachers|seating|concourse|lobby|tailgate|tailgating|tickets?)\b/;
const KIND = /^(stadium|sports?|recreation|academic|arena|gym|gymnasium|building|residential|house|dorm|greek house|apartments|fitness room|multi)$/;
const PEOPLE_IDS = /^(bride|bridesmaid|maid_of_honor|mother|mom|sister|daughter|wife|girlfriend|aunt|grandma|grandmother|niece|granddaughter|widow|queen|princess|duchess|lady|waitress|maid|house_mother|housemother|goddess|alumna|groom|groomsman|best_man|father|dad|brother|son|husband|boyfriend|uncle|grandpa|grandfather|nephew|grandson|king|prince|baron|gentleman|weatherman|postman|quarterback|linebacker)$/;

const venueOf = (t: string): Gender | null => {
  if (/\bhouse\b/.test(t)) return null;
  const f = WOMEN_VENUES.test(t) || /\b(softball|field hockey|illini volleyball|illini soccer|varsity volleyball|varsity soccer)\b/.test(t);
  const m = MEN_VENUES.test(t) || /\b(football|baseball|illini wrestling|illini (club )?hockey|fighting illini club hockey|varsity wrestling)\b/.test(t);
  return f === m ? null : f ? 'female' : 'male';
};
const venueText = (t: string) => t.replace(/\beichelberger field and press box\b/g, 'eichelberger field').replace(/;? ?also hosts the illinois marathon finish/, '');

export function placeGender(...labels: readonly (string | null | undefined)[]): Gender | null {
  let team = false, other = false, wash = false, named = false;
  const kinds = labels.map((l) => (l ? fold(l) : ''));
  for (let i = 0; i < labels.length; i++) {
    const label = labels[i];
    if (!label) continue;
    const t = venueText(kinds[i].replace(NEUTRAL, ' ').replace(/\s+/g, ' ').trim());
    if (!t) continue;
    if (named && /^(office|servery|lounge|conference room|game room|fitness room|indoor field|locker room|corridor|restroom|bathroom|treatment room)$/.test(t)) continue;
    named = true;
    if (both(t) || COED.test(t) || /^brothers$/.test(t) || (VACATED.test(t) && label !== 'sigma_kappa')) return null;
    const f = WOMEN_ROOM.test(t), m = MEN_ROOM.test(t);
    if (f && m) return null;
    if (/\b(women|womens|men|mens) and (accessible|unisex|family)\b/.test(t)) return null;
    if (ANY_ROOM.test(t) && !f && !m) return null;
    const later = kinds.slice(i + 1), washroom = later.some((k) => WASH_KIND.test(k));
    if ((OWN_ROOM.test(t) || washroom) && (f || m) && !/\b(coach|coaches|coachs|officials|referees?)\b/.test(t)) return f ? 'female' : 'male';
    if (WOMEN_PLACE.test(t)) return 'female';
    if (MEN_PLACE.test(t)) return 'male';
    if (SHOWN_KIND.test(t) || SHOWN.test(t) || later.some((k) => SHOWN_KIND.test(k) && k !== 'retail')) return null;
    if (later.some((k) => EXHIBIT_KIND.test(k) || k === 'retail') && (f || m || isWcs(label, t) || venueOf(t) || SORORITY.test(t) || FRATERNITY.test(t) || WOMEN_CLUB.test(t) || MEN_CLUB.test(t))) return null;
    if (isWcs(label, t) && !washroom) return 'female';
    if (washroom && /\bwcs\b/.test(t)) return null;
    const id = idOf(label);
    if (Object.hasOwn(GENDERED_ROLES, id) && !PEOPLE_IDS.test(id) && !venueOf(t) && label.trim() !== 'farmhouse') return GENDERED_ROLES[id];
    const open = t.replace(/\bmemorial stadium\b/g, '').replace(/\bin the former \w+( \w+)?/g, '').replace(/\b(visiting|visitor|visitors|guest) team\b/g, 'team');
    const club = SORORITY.test(t) || FRATERNITY.test(t) || CLUB_OFFICE.test(t) || /\b(executive|officers)\b/.test(t);
    if (OPEN_ROOM.test(club ? open.replace(/\boffices?\b/g, '') : open) && !/\b(women|girls) in\b/.test(t)) return null;
    if (SORORITY.test(t)) return 'female';
    const watching = later.some((k) => WATCHING_KIND.test(k));
    if (f || m) return SPORT.test(t) && (watching || WATCHING.test(t)) ? null : f ? 'female' : 'male';
    const venue = venueOf(t);
    if (venue) {
      if (watching || VENUE_PUBLIC.test(t.replace(/\b(eichelberger field|demirjian park( stadium)?|illinois field|memorial stadium|zuppke field)\b/g, ''))) return null;
      if (other && !team) return null;
      if (wash && !team && !/\blocker room\b/.test(t)) return null;
      return venue;
    }
    const wf = WOMEN_CLUB.test(t), wm = MEN_CLUB.test(t) || (FRATERNITY.test(t) && label.trim() !== 'farmhouse');
    if (wf || wm) return wf === wm ? null : wf ? 'female' : 'male';
    if (/\b(stairs?|stairwell|storage|elevator)\b/.test(t)) other = true;
    else if (TEAM_ROOM.test(t)) team = true;
    else if (/\b(restrooms?|washrooms?|bathrooms?|toilets?)\b/.test(t)) wash = true;
    else if (!KIND.test(t)) other = true;
  }
  return null;
}

export const isTeamVenue = (label: string) => { const t = fold(label); return WOMEN_VENUES.test(t) || MEN_VENUES.test(t); };
