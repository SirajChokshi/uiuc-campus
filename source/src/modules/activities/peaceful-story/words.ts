import { about } from '../play-story/people.ts';
import type { Cue, Wayside } from '../packs/story/enroute.ts';
import type { PropKind } from '../packs/story/props.ts';
import { partAllowed, partOr, peacefulStory } from './gate.ts';

const SAID: Record<string, string> = {
  [about('Chip', 'Chip’s grabbing our table for {his} Networking Network!')]: about('Chip', 'Chip wants that table for {his} Networking Network. {He} says first one there gets it!'),
  'Out of my way! That table is synergy-critical.': 'Race you there! That table is synergy-critical.',
  'Chip got there first. Good thing Bea’s still talking.': about('Chip', 'Chip got there first. Good thing {he} said we could share.'),
  [about('Chip', '{His} club has 200 members. We’re here to learn how.')]: about('Chip', '{His} club has 200 members. {He} invited us to learn how.'),
  'Operation Brunch begins. Stay close, but not eager. Gerald has dignity.': about('Chip', 'Operation Brunch begins. Follow {his} tour, but not too eagerly. Gerald has dignity.'),
  [about('Chip', '{He}’s stealing my scene! After {him}!')]: about('Chip', '{He}’s upstaging me! Let’s catch up!'),
  'After this morning, a car chase feels restful.': 'After this morning, a friendly race feels restful.',
  'Chip drives like a villain in act two. Catch us!': 'Chip drives like a hero in act two. Catch us!',
  'Unattended stock becomes free stock!': 'Our customers are waiting!',
  'Quickly! Unattended stock becomes free stock!': 'Quickly! Our customers are waiting!',
  'Finders keepers, legally!': 'Another happy return!',
  [about('Sal', 'Sal chases shiny things. Wave a pennant and keep {him} close!')]: about('Sal', 'Sal loves shiny things. Wave a pennant and keep {him} close!'),
  [about('Bea', '{She}’s monologuing again! Join in, or bribe the crowd with muffins.')]: about('Bea', '{She}’s monologuing again! Join in, or treat the crowd to muffins.'),
  'Exeunt, pursued by a hatchback.': 'Exeunt, in a very pink hatchback.',
  'The wind took my flyers. Chip’s members think they’re napkins!': 'The wind took my flyers. Chip’s members are here to help!',
  'My flyers are touring without me. Hungry people are following.': 'My flyers are touring without me. Chip’s members are following.',
  'Half my print run is wiping muffin crumbs. Save the rest!': 'Half my print run is on tour. Bring it home!',
  'Next year we advertise by skywriting. No napkins.': 'Next year we advertise by skywriting. No wind.',
  'I’ll keep Chip’s crew talking. Go grab those flyers.': 'I’ll cheer Chip’s crew on. Go grab those flyers.',
  'Save my flyers! They are not napkins!': 'Save my flyers! Ask Chip’s members to help!',
  'Crumbs on my kerning. We’ll make do.': 'A few are on tour. We’ll make do.',
  'Run down that suitcase!': 'Catch up with that suitcase!',
  'Run it down': 'Catch up with it',
  'Run it down before it gets away': 'Catch up with it',
  'Snatch the playbills!': 'Catch the playbills!',
  'Snag Chip’s swag!': 'Catch Chip’s swag!',
  'Snag the snacks!': 'Pick up the snacks!',
  'Snag Bea’s runaway flyers!': 'Catch Bea’s runaway flyers!',
  'Snag the goodie bags!': 'Pick up the goodie bags!',
  'Flyers taken for napkins': 'Flyers on the wind',
  'Is this a napkin?': 'What a poster!',
  'Fans bribed with muffins': 'Fans treated to muffins',
  'Stole the show from Chip': 'Outshone Chip',
  'Chip took your table': 'Chip got there first',
  'Haul': 'Found',
  'Chaos': 'Support',
  'Chase Arlo’s runaway ledger': 'Catch Arlo’s runaway ledger',
};

export const friendly = (text: string) => (peacefulStory() && Object.hasOwn(SAID, text) ? SAID[text] : text);

const drop = <T>(o: Partial<Record<Cue, T>> | undefined) => { const { smash: _, ...rest } = o ?? {}; return rest; };

const WAYS: Record<string, Partial<Wayside>> = {
  'Buying time': {
    label: 'Support', prop: 'bag', icon: 'bag', yays: { grab: 'Welcome kit!', honk: 'Signed up!' },
    hint: { grab: 'Pick up the welcome kits!' },
    intro: { grab: 'Junie: Our welcome kits! Pick them up on the way!', honk: 'Text from Bea: My drama friends are out there. Honk and they’ll sign up!' },
    praise: { grab: ['Arlo: I itemized that as community service.', 'Text from Chip: Excellent kit. Network responsibly.'], honk: ['Junie: Go do a monologue for us!'] },
    cheers: ['Save me a seat!', 'On my way to overact!', 'Count me in!'],
  },
  'Confetti run': {
    prop: 'bag', icon: 'bag', yays: { grab: 'Confetti!', honk: 'Crowd goes wild!' },
    hint: { grab: 'Pick up the confetti bags!' },
    intro: { grab: 'Text from Chip: Confetti bags! Pick them up for the fair!' },
    praise: { grab: ['Sal: Confetti in my ears. Worth it.', 'Junie: Best idea Chip’s had yet!'] },
  },
};

export function friendlyWay(w: Wayside): Wayside {
  if (!peacefulStory()) return w;
  const cues = w.cues.map((c) => partOr<Cue>('cue', c, 'grab'));
  const out: Wayside = { ...w, label: friendly(w.label), cues, hint: drop(w.hint), yays: drop(w.yays), intro: drop(w.intro), praise: drop(w.praise) };
  if (out.hint?.grab) out.hint.grab = friendly(out.hint.grab);
  if (out.cheers) out.cheers = out.cheers.map(friendly);
  if (w.cues.every((c) => partAllowed(`cue:${c}`))) return out;
  const own = WAYS[w.title];
  if (own) return { ...out, ...own, hint: { ...out.hint, ...own.hint }, yays: { ...out.yays, ...own.yays }, intro: { ...out.intro, ...own.intro }, praise: { ...out.praise, ...own.praise } };
  return out;
}

export const FRIENDLY_TRAILS: Record<string, { prop: PropKind; size: number; name: string; cheer: string }> = {
  'Buying time': { prop: 'bag', size: 2.8, name: 'Full welcome', cheer: 'Arlo: That was a statistically perfect amount of welcome kits.' },
  'Confetti run': { prop: 'bag', size: 2.8, name: 'Party run', cheer: 'Sal: Confetti in my ears. Worth it.' },
};
