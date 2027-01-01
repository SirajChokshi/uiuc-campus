import { fillPronouns, type Gender } from '../../characters/api.ts';
import { deskOf } from './persona.ts';

const UNKNOWN: Record<string, string> = { she: 'they', he: 'they', him: 'them', her: 'them', his: 'their', herself: 'themself', himself: 'themself', person: 'person', address: 'friend' };
const PLURAL: Record<string, string> = { is: 'are', was: 'were', has: 'have', does: 'do', keeps: 'keep', thinks: 'think', needs: 'need', knows: 'know', comes: 'come', turns: 'turn' };
const TOKEN = /\{(she|he|him|her|his|herself|himself|person|address)\}/gi;


export function pronouns(t: string, g: Gender | null | undefined) {
  if (!t.includes('{')) return t;
  t = t.replace('{sergeant}', deskOf('Sergeant').pronouns.possessive);
  if (g) return t.replace(TOKEN, (k) => fillPronouns(k, g));
  return t.replace(/\{(she|he)\} (\w+)/gi, (_, k: string, v: string) => `${k[0] === 'S' || k[0] === 'H' ? 'They' : 'they'} ${PLURAL[v] ?? v}`)
    .replace(TOKEN, (_, k: string) => { const w = UNKNOWN[k.toLowerCase()]; return k[0] === k[0].toUpperCase() ? w[0].toUpperCase() + w.slice(1) : w; });
}
