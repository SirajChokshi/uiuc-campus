import { isGender, nameFor, personaOf, soleGender, type Gender } from '../../characters/api.ts';


const PAIRS: [string, string][] = [['👩', '👨'], ['👧', '👦'], ['👵', '👴'], ['👸', '🤴'], ['💃', '🕺'], ['🤶', '🎅'], ['♀', '♂']];
const FEMALE = new Set(PAIRS.map((p) => p[0])), MALE = new Set(PAIRS.map((p) => p[1]));
const SWAP = new Map<string, string>(PAIRS.flatMap(([f, m]) => [[f, m], [m, f]] as [string, string][]));
const ONLY_FEMALE = new Set(['🧕', '👰', '🤰', '🤱', '💃']), ONLY_MALE = new Set(['🧔', '🫃']);

export function emojiGender(e: string | undefined): Gender | null {
  if (!e) return null;
  let f = false, m = false;
  for (const c of e) {
    if (FEMALE.has(c) || ONLY_FEMALE.has(c)) f = true;
    else if (MALE.has(c) || ONLY_MALE.has(c)) m = true;
  }
  return soleGender(f, m);
}

export function emojiOf(e: string | undefined, gender: Gender): string | undefined {
  const was = emojiGender(e);
  if (!e || !was || was === gender) return e;
  const out = [...e].map((c) => SWAP.get(c) ?? c).join('');
  return emojiGender(out) === gender ? out : undefined;
}


export function faceOf(o: { name: string; emoji?: string; gender?: Gender }): { name: string; emoji?: string; gender?: Gender } {
  if (!isGender(o.gender)) return { name: o.name, emoji: o.emoji };
  return { name: nameFor(o.gender, o.name, o.name), emoji: emojiOf(o.emoji, o.gender), gender: o.gender };
}

export function strangerOf(id: string) {
  const name = id.replace(/^.*\./, '').replace(/^./, (s) => s.toUpperCase());
  const p = personaOf({ name, seed: id });
  return { id, name: p.name, gender: p.gender, voice: p.voice, pronouns: p.pronouns };
}
