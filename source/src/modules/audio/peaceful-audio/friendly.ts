
export interface Mission { id: string; kind?: string; name?: string; description?: string }
export type Friendly = 'rescue' | 'sport' | 'parade' | 'friendly';
interface Activities {
  readonly active?: Mission | null;
  readonly list?: readonly Mission[];
  readonly objective?: { text?: string } | null;
  allowed?(m: Mission | string): boolean;
}
interface Host { time?: number; services: { activities?: Activities; vehicles?: { all?: readonly { kind: string; siren?: boolean; position: { x: number; z: number } }[] } } }

const ROUGH = /(^|[-_: ])(fight|fights|fighting|brawl|spar|sparring|bout|boxing|boxer|scuffle|duel|melee|punch|theft|thief|steal|stolen|heist|carjack|joyride|joyrider|repo|shoplift|chase|pursuit\w*|patrol|stakeout|sting|takedown|prankster|getaway|escape|evade|fugitive|raid|raiders|ambush|assault|mayhem|rampage|demolition|vandal|bounty|manhunt|police|cop|cops|vigilante|garage-pickup)([-_: ]|$)/i;
const ROUGH_STEP = /\b(fight|fighting|brawl|spar|sparring|punch|knock (him|her|them|out)|beat (him|her|them) up|scuffle|steal|stealing|thief|thieves|stolen|carjack|heist|loot|joyrider|repo|chase|chasing|pursue|pursuit|takedown|take (him|her|them) down|stakeout|suspect|roadblock|getaway|lose the (police|cops)|shake off|outrun the (police|cops)|raid|raiders|ambush|ramming|sabotage)\b/i;
const HARMLESS_STEP = /\b((chase|chasing) (down )?(the )?(runaway )?(flyers|papers|balloons|leaves|bubbles|rover|kite|time|record|ghost|leader)\w*|fight(ing)? (the |a |this )?(big )?(fire|fires|blaze|flames)\w*|(snowball|pillow|water|food|water balloon) fight\w*|punch(ed|ing)? (the |this |a |your )?(flag|card|ticket|control)\w*)\b/gi;

const RESCUE = /(^|[-_: ])(rescue|rescuing|medic|paramedic|ambulance|firefighter|fire|fires|firefighting|lifeguard|lifeguarding|care|first[-_ ]aid|emt)([-_: ]|$)/i;
const SPORT = /(^|[-_: ])(sports?|ball|basketball|soccer|football|frisbee|disc|golf|hoops|baseball|tennis|volley|volleyball|kickball|kicks|skate|skating|pastimes|tag|race|racing|sprint|relay|orienteering|orient|stunt|stunts|time[-_ ]trial)([-_: ]|$)/i;
const PARADE = /(^|[-_: ])(parade|drumline|marching)([-_: ]|$)/i;
const FRIENDLY = /(^|[-_: ])(intro|story|delivery|errands?|explore|quadlife|roadtrips?|veo|tour|collectibles|collect|taxi|cabby|gigs?|dash|photo|discovery|moving|furniture|mail|courier|parcel|favor|treasure|lantern|riddle|scenic|stranded|parking|exam|fair|wake|show|cross|rover|repair|ride|lift|study|talents|daylight|search|challenge|pastimes|host|hosts|indoors|roll|guide|finale)([-_: ]|$)/i;

const AFTER = 8;
const MOST = 400;

let host: Host | null = null;
let ended: Mission | null = null, endedAt = -Infinity;
const kept = new Map<string, Set<string>>();

export const plainLine = (t: string) => t.replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();

export function watchMissions(ctx: Host & { events?: { on(k: never, f: never): unknown } }) {
  host = ctx;
  ended = null;
  ctx.events?.on('activity:end' as never, ((e: { activity?: Mission }) => { ended = e?.activity ?? null; endedAt = ctx.time ?? 0; }) as never);
}

const words = (m: Mission) => `${m.id} ${m.kind ?? ''}`.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
const roughStep = (t: string) => ROUGH_STEP.test(t.replace(HARMLESS_STEP, ' '));

function flavor(m: Mission): Friendly | null {
  const w = words(m);
  if (RESCUE.test(w) || /\b(lifeguard|paramedic|firefighter)\b/i.test(m.name ?? '')) return 'rescue';
  if (PARADE.test(w)) return 'parade';
  if (SPORT.test(w)) return 'sport';
  return FRIENDLY.test(w) ? 'friendly' : null;
}

export function friendlyOf(m: Mission, acts = host?.services.activities): Friendly | null {
  if (!m || typeof m.id !== 'string' || !m.id) return null;
  const w = words(m).replace(/(rover|kite|balloon)[-_ ]chase|chase[-_ ](rover|kite|balloon)/g, 'rover');
  const judged = typeof acts?.allowed === 'function' && /^garage-pickup(?:$|[-_: ])/.test(w) ? w.slice('garage-pickup'.length) : w;
  if (ROUGH.test(judged)) return null;
  if (typeof acts?.allowed === 'function') {
    try { if (acts.allowed(m) !== true) return null; } catch { return null; }
    return flavor(m) ?? 'friendly';
  }
  if (!/^(story|intro)/.test(m.id) && roughStep(`${m.name ?? ''} ${m.description ?? ''}`)) return null;
  return flavor(m);
}

function running(): Mission | null {
  const a = host?.services.activities;
  if (a?.active) return roughStep(a.objective?.text ?? '') ? null : a.active;
  return ended && (host?.time ?? 0) - endedAt < AFTER ? ended : null;
}

let seenActs: Activities | undefined;
let seen: Mission | null = null, seenKind: Friendly | null = null;
export function friendlyNow(): Friendly | null {
  const m = running();
  if (!m) return null;
  if (m !== seen || seenActs !== host?.services.activities) { seen = m; seenActs = host?.services.activities; seenKind = friendlyOf(m); }
  return seenKind;
}

export function keepLines(mission: string | Mission, lines: string | readonly string[]): boolean {
  const acts = host?.services.activities, id = typeof mission === 'string' ? mission : mission?.id;
  if (!id) return false;
  const real = acts?.active?.id === id ? acts.active : acts?.list?.find((m) => m.id === id);
  if (real && !friendlyOf(real)) return false;
  if (!friendlyOf(typeof mission === 'string' ? real ?? { id } : mission)) return false;
  let l = kept.get(id);
  if (!l) kept.set(id, (l = new Set()));
  for (const t of typeof lines === 'string' ? [lines] : lines) if (typeof t === 'string' && l.size < MOST) l.add(plainLine(t));
  return true;
}

export function keptLine(text: string) {
  if (!kept.size) return false;
  const m = running();
  return !!m && !!friendlyNow() && !!kept.get(m.id)?.has(plainLine(text));
}

export function rescueNear(at?: { x: number; z: number } | null) {
  const all = host?.services.vehicles?.all;
  if (!all) return false;
  let police = false, rescue = false;
  for (let i = 0; i < all.length; i++) {
    const v = all[i];
    if (!v.siren) continue;
    const d = at ? Math.hypot(v.position.x - at.x, v.position.z - at.z) : 0;
    if (d > 6) continue;
    if (v.kind === 'ambulance' || v.kind === 'firetruck') rescue = true;
    else police = true;
  }
  return rescue && (!police || !!at);
}

export function policeNear(at?: { x: number; z: number } | null) {
  const all = host?.services.vehicles?.all;
  if (!all || !at) return false;
  for (let i = 0; i < all.length; i++) if (all[i].siren && all[i].kind === 'police' && Math.hypot(all[i].position.x - at.x, all[i].position.z - at.z) < 3) return true;
  return false;
}
