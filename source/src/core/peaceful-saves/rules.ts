import { allows, type Rough } from '../peaceful.ts';
import { plain, type Rec } from './mode.ts';

export type Flag = number | string | boolean;

const names = (list: string) => list.split(' ');
const TEMP = new Map<string, Rough>();
const add = (what: Rough, list: string) => { for (const n of names(list)) TEMP.set(n, what); };
add('police', 'wanted wantedlevel wantedstars wantedheat stars heat police policelevel policeheat chase chasing chased inchase pursuit pursued pursuing ' +
  'evade evading evasion escaping escape getaway manhunt search searching searcharea lastknown spotted suspect suspectlevel ' +
  'arrest arresting arrested busted busting bust jail jailed injail jailtime jailleft sentence custody incustody cuffed handcuffed detained ' +
  'lockup lockedup booking bail fine fines fineowed warrant warrants crime crimes offence offense trespass trespassing siren sirens roadblock roadblocks cop cops');
add('fight', 'fight fighting infight brawl brawling combat incombat melee scuffle scuffling grudge grudges hostile aggressor attacker attackers target');
add('harm', 'knocked knockeddown knockedout knockdown knockout ko koed dead down downed dying died stunned stun staggered stagger ragdoll ragdolled ' +
  'injured injury injuries hurt wounded bleeding bleed bruised wasted wipedout wipeout blackout blackedout recovering recovery revive respawn respawning ' +
  'health stamina hp damage invulnerable invulnerablefor');
add('theft', 'stolen stolenride stolencar stolenvehicle stolenby theft stealing loot looted jacked carjack carjacked carjacking hot hotcar alarm alarmed ' +
  'breakin brokenin impound impounded lockpick');

const POLICE_ONLY = names('level state active units officers cooldown timer time left at');
const SCOPES = new Set(['police', 'player', 'vehicles', 'vehicle', 'pedestrians', 'peds', 'traffic', 'combat', 'fight', 'melee', 'sparring', 'hud', 'game', 'state', 'session', 'temp', 'tmp', 'world', 'ride', 'carry']);

const PROGRESS = new Map<string, Rough>([
  ['hud.wanted', 'police'], ['hud.busted', 'police'], ['police.busts', 'police'],
  ['controls.fight', 'fight'], ['sparring.rung', 'fight'],
]);
const PROGRESS_SCOPES = new Map<string, Rough>([['police', 'police'], ['sparring', 'fight'], ['fight', 'fight'], ['combat', 'fight'], ['melee', 'fight']]);

export type SaveRule = (key: string, value: Flag) => Rough | null | undefined;

const tempRules = new Set<SaveRule>(), parkRules = new Set<SaveRule>();

const ask = (rules: Set<SaveRule>, key: string, value: Flag) => {
  for (const r of rules) { const what = r(key, value); if (what) return what; }
  return null;
};

export function clearWhen(r: SaveRule) { tempRules.add(r); return () => { tempRules.delete(r); }; }
export function addParkRule(r: SaveRule) { parkRules.add(r); return () => { parkRules.delete(r); }; }

export function isTempName(name: string) {
  const what = TEMP.get(plain(name));
  return !!what && !allows(what);
}

export function isTempFlag(key: string, value: Flag) {
  if (PROGRESS.has(key)) return false;
  const own = ask(tempRules, key, value);
  if (own) return !allows(own);
  if (ask(parkRules, key, value)) return false;
  const parts = key.split('.');
  if (parts.length === 1) return isTempName(key);
  const scope = plain(parts[0]);
  if (!SCOPES.has(scope)) return false;
  const first = plain(parts[1]);
  if (scope === 'police' && POLICE_ONLY.includes(first)) return !allows('police');
  return isTempName(first);
}

export function isParkedFlag(key: string, value: Flag) {
  const what = PROGRESS.get(key) ?? ask(parkRules, key, value) ?? PROGRESS_SCOPES.get(plain(key.split('.')[0]));
  return !!what && !allows(what);
}

export function clearTemp<T>(o: T, keep: readonly string[] = [], depth = 0): T {
  if (!o || typeof o !== 'object' || depth > 12) return o;
  if (Array.isArray(o)) { for (const v of o) clearTemp(v, keep, depth + 1); return o; }
  const r = o as Rec;
  for (const k of Object.keys(r)) {
    if (keep.includes(k)) continue;
    if (isTempName(k)) delete r[k];
    else clearTemp(r[k], keep, depth + 1);
  }
  return o;
}
