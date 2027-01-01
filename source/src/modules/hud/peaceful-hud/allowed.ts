import { allows, peaceful } from '../../../core/peaceful.ts';

export interface MissionLike { id?: string; kind?: string; name?: string; title?: string; description?: string }
type Ask = { allowed?(m: string | (MissionLike & { id: string })): boolean };

const ROUGH_KIND = /fight|brawl|sparring|boxing|thief|theft|steal|heist|carjack|pursuit|police|bounty|escape|smuggl|\braid|\bgang|evade|chase|getaway|takedown|joyrid(e|er)|robbery|melee/i;
const ROUGH_WORDS = /\b(fight(s|ing|er)?|brawl(s|ing)?|punch(es|ing)?|beat (him|her|them|up)|knock(ed)? out|thief|thieves|theft|steal(s|ing)?|stole|stolen|carjack(ing)?|shoplift(ing)?|heist|rob(bed|bery|bing)?|wanted level|wanted stars?|busted|arrest(ed)?|evade|lose the (cops|police)|police chase|chase|getaway|takedown|joyrid(e|er)|bounty|smuggl(e|ing)|gang|break[- ]in|sparring|boxing)\b/i;
const FRIENDLY = /\b(fight song|fighting illini|punch (bowl|card)|steal(ing)? (a )?base|scavenger|treasure|chase (down )?(the )?(runaway )?(flyers|papers|balloons|leaves|bubbles|rover|kite|time|record|ghost|leader))\b/i;

export function roughWords(text: string | null | undefined): boolean {
  return !!text && ROUGH_WORDS.test(text) && !FRIENDLY.test(text);
}

export function missionAllowed(activities: object | null | undefined, m: string | MissionLike | null | undefined): boolean {
  if (!peaceful() || !m) return true;
  const a = activities as Ask | null | undefined;
  if (typeof a?.allowed === 'function') {
    try { return a.allowed(typeof m === 'string' || m.id ? m as string | (MissionLike & { id: string }) : { ...m, id: '', name: m.name ?? m.title }) !== false; } catch (e) { console.warn('[hud] allowed', e); }
  }
  if (typeof m === 'string') return !ROUGH_KIND.test(m);
  return !ROUGH_KIND.test(`${m.kind ?? ''} ${m.id ?? ''}`) && !roughWords(`${m.name ?? m.title ?? ''} ${m.description ?? ''}`);
}

const OWN = /^(vehicles:|garage:|cabby:|transit:|hud:|veo|home)/;
const CHASE = /^police[:.]/;
const CHASE_KIND = /(^|[^a-z])(cops?|police|witness|roadblock|hideout|respray|enemy|foe|fight|thief|thieves|chase|pursuit|bounty|suspect|threat)([^a-z]|$)/i;

export function markerAllowed(m: { id: string; kind?: string; label?: string }): boolean {
  if (allows('police')) return true;
  if (m.kind === 'police_station' || m.id === 'vehicles:starter') return true;
  if (CHASE.test(m.id)) return false;
  if (OWN.test(m.id)) return true;
  if (CHASE_KIND.test(`${m.id} ${m.kind ?? ''}`)) return false;
  return !m.id.startsWith('encounters:') || !roughWords(m.label);
}
