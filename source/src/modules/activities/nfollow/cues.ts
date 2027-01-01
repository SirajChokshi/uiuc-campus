import type { Anim } from '../../characters/api.ts';

export type Tone = 'chatter' | 'greet' | 'annoyed' | 'panic' | 'laugh';
export interface Cue {
  act: Anim;
  back: Anim;
  tone: Tone;
  late?: boolean;
  reply?: boolean;
}

const cue = (act: Anim, back: Anim, tone: Tone = 'chatter', late = false): Cue => ({ act, back, tone, late });
const reply = (c: Cue): Cue => ({ ...c, reply: true });
const JOY = cue('cheer_pump', 'clap', 'greet'), WARM = cue('nod', 'nod', 'greet'), HELLO = cue('wave', 'wave', 'greet');
const SHRUG = cue('shrug', 'nod'), DRY = cue('shrug', 'laugh', 'chatter', true), NO = cue('shake_head', 'nod');
const SHOCK = cue('gasp', 'startle', 'panic'), OOPS = cue('apologize', 'nod'), URGE = cue('point', 'nod', 'greet');
const EASY = cue('calm_down', 'nod'), FUN = cue('laugh', 'laugh', 'laugh', true), SMUG = cue('hands_on_hips', 'shake_head', 'greet');
const WONDER = cue('shrug', 'shrug'), CLAP = cue('clap', 'cheer_pump', 'greet'), SORRY = cue('shake_head', 'shrug');

const DIRECTED: [string, Cue][] = [
  ['needs five members', cue('hands_on_hips', 'nod', 'greet')], ['Nobody noticed', SORRY], ['Love the commitment', CLAP],
  ['Wonderful.', cue('cheer_pump', 'nod', 'greet')], ['One granola bar', DRY], ['Today we found you', cue('point', 'laugh', 'greet', true)],
  ['The sign-up forms', SHOCK], ['You’re a natural', JOY], ['most this club has ever done', FUN], ['After it!', URGE], ['actual members', URGE],
  ['Meet Gerald', URGE], ['Was forty', SORRY], ['cavalry arrives', CLAP], ['dramatic monologue', cue('hands_on_hips', 'laugh', 'greet')],
  ['Vice President of Enthusiasm', WARM], ['there is no food', NO], ['Today you find out', WARM],
  ['Returns day!', JOY], ['Fewer speeches', WARM], ['Behind my ear', DRY], ['Don’t ask how', cue('calm_down', 'shrug', 'chatter', true)],
  ['Handle with reverence', EASY], ['He waves again', cue('wave', 'laugh', 'greet', true)], ['Squirrels!', cue('startle', 'laugh', 'panic')],
  ['My guitar!', JOY], ['Bea wants balloons', WONDER], ['Sensible.', WARM], ['So many balloons', SORRY], ['Fourth time this year', cue('shake_head', 'laugh', 'chatter', true)],
  ['fifth rescue', DRY], ['We made it. Mostly', DRY], ['Run!', URGE], ['Nobody breathe', EASY], ['Not a scratch', JOY], ['that’s character', cue('shrug', 'laugh', 'greet')],
  ['before thinking', DRY], ['more synergy', WARM], ['learn how', WARM], ['Ours is… pink', DRY],
  ['You kept up!', CLAP], ['My whole brand', SHOCK], ['took my cards. Again', SORRY], ['Oh. Thanks', cue('apologize', 'nod', 'greet')], ['I networked', SMUG],
  ['cards are embossed', URGE], ['Humble.', cue('shake_head', 'laugh', 'chatter', true)], ['Handshake Officer', FUN], ['headshot', DRY], ['trying to network', FUN],
  ['only came for the muffins', cue('shrug', 'gasp')], ['they all came back', reply(cue('nod', 'nod', 'greet', true))], ['could recruit me', FUN], ['actual brunch', cue('shrug', 'nod', 'greet')],
  ['I lasted an hour', cue('stretch', 'laugh')], ['Is it finals', cue('stretch', 'shake_head')], ['Five more minutes', cue('stretch', 'shake_head')],
  ['I founded this. I think', DRY], ['Need coffee', cue('shake_head', 'nod')], ['Coffee first', WARM], ['still in bed', EASY], ['It’s science', cue('nod', 'laugh', 'greet', true)],
  ['Still don’t have them', DRY], ['Oh! My roommate', cue('gasp', 'nod', 'greet')], ['shut the tailgate', WONDER],
  ['minimalist club', DRY], ['gap year', reply(DRY)], ['And Sal, upright', JOY], ['I’m growing', reply(cue('hands_on_hips', 'laugh', 'greet'))],
  ['I learned', WARM], ['return the favor', HELLO], ['missed the bus', SORRY], ['before it starts', URGE], ['same optimism', WARM], ['brought the muffins', JOY],
  ['buckled in', WARM], ['as shocked as you', DRY], ['carries the tuba', URGE],
  ['tuba’s mine', cue('shrug', 'laugh')], ['invoicing', cue('shake_head', 'laugh')], ['stop suggesting', cue('shrug', 'laugh')], ['carry the tuba', cue('cheer_pump', 'laugh', 'greet')],
  ['Behold the arch', JOY], ['takes a bow', CLAP], ['Can I join instead', cue('shrug', 'laugh', 'greet')], ['sixth member', reply(CLAP)],
  ['was each other', cue('nod', 'nod', 'greet')], ['Too cheesy', reply(cue('shrug', 'laugh'))], ['on the banner', reply(cue('nod', 'laugh', 'greet'))],
];

const HABIT: Record<string, Anim[]> = {
  Junie: ['nod', 'point', 'cheer_pump'], Arlo: ['nod', 'check_watch', 'shrug'], Bea: ['hands_on_hips', 'shrug', 'point'],
  Sal: ['shrug', 'nod', 'shake_head'], Chip: ['hands_on_hips', 'point', 'nod'],
};

export function cueFor(who: string, text: string, n = 0): Cue {
  for (const [k, c] of DIRECTED) if (text.includes(k)) return c;
  if (/^(hi|hey|hello|morning|good morning|welcome)\b/i.test(text)) return HELLO;
  if (/\b(sorry|oops|my fault)\b/i.test(text)) return OOPS;
  if (/\b(oh no|whoa|what\?!|help)\b|\?!/i.test(text)) return SHOCK;
  if (/\b(hurry|run|quick|go, go|look|over there|this way|after)\b/i.test(text)) return URGE;
  if (/\b(careful|gently|easy|calm|slow down|relax)\b/i.test(text)) return EASY;
  if (/\b(thanks|thank you|glad|agree|deal|sure)\b/i.test(text)) return WARM;
  if (/\b(haha|ha!)\b/i.test(text)) return FUN;
  if (/^(no|nope|never)\b|\b(can’t|won’t|don’t|never)\b/i.test(text)) return NO;
  if (/!\s*$/.test(text)) return JOY;
  if (/\?\s*$/.test(text)) return WONDER;
  const h = HABIT[who] ?? ['nod', 'shrug'];
  return cue(h[n % h.length], 'nod', 'chatter', n % 2 === 1);
}
