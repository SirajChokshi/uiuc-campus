import type { Rivalry } from '../../../nstory/duel.ts';
import type { Line } from '../../../packs/story/cast.ts';
import type { Cue, Wayside } from '../../../packs/story/enroute.ts';
import type { Mischief } from '../../../packs/story/mayhem.ts';
import type { CrewId } from '../contract.ts';
import { aboard, chosen, nameOf, secondOf, tierOf, type Known, type Shape, type Tier } from './shape.ts';

type Three<T> = readonly [T, T, T];

interface Road {
  goal: string; title: string; label: string; stall: string; sound: string;
  look: Pick<Wayside, 'prop' | 'icon' | 'hint' | 'yays' | 'cheers'>;
  intro: Partial<Record<Cue, Line>>;
  praise: Partial<Record<Cue, Line[]>>;
  miss: Line;
  open: Three<Line>;
  rival: Pick<Rivalry, 'open' | 'passed' | 'lost' | 'push' | 'won' | 'beaten'>;
  arrive: Line;
  walk: string; set: Line; near: Line;
}

export const ROAD: Record<CrewId, Road> = {
  arlo: {
    goal: 'open the Returns Sale', title: 'Stock run', label: 'Inventory', stall: 'Chip is doing maths', sound: 'coin',
    look: { prop: 'parcel', icon: 'bag', hint: { grab: 'Grab the returns!', smash: 'Pop cardboard Chip!' }, yays: { grab: 'Restocked!', honk: 'Customer!', smash: 'Liquidated!' },
      cheers: ['Do you take coupons?', 'Save me a lamp!', 'I love a bargain!'] },
    intro: { grab: 'Arlo: Unclaimed stock on the road! Swerve by and collect it.', honk: 'Arlo: Potential customer! Honk. Marketing is free that way.', smash: 'Text from Chip: My old cutouts are depreciating! Drive through them!' },
    praise: { grab: ['Arlo: One umbrella, lightly pre-rained-on.', 'Junie: Finders keepers, legally!'], honk: ['Arlo: Excellent. A lead.', 'Junie: They know who we are!'], smash: ['Arlo: I’m writing that off as entertainment.', 'Junie: Best use of Chip’s face yet!'] },
    miss: 'Arlo: That one goes in the shrinkage column.',
    open: ['Arlo: Our stock is thin. Drive as if the margins depend on it.', 'Arlo: The sale opens any minute. I have a schedule. Ignore most of it.', 'Arlo: Fully stocked, ahead of forecast. Let’s make an entrance.'],
    rival: { open: 'Text from Chip: Race you! Loser does the inventory!', passed: 'Arlo: We passed him. Compound interest, Gerald!', lost: 'Arlo: He’s back in front. That SUV has shareholders.',
      push: 'Text from Chip: Sport mode! It’s a deductible expense!', won: 'Text from Chip: You win! What’s your asking price for Gerald?', beaten: 'Text from Chip: First! I saved you a spot. At cost!' },
    arrive: 'Arlo: Everybody out. Mind the merchandise.',
    walk: 'Hurry to open the Returns Sale', set: 'Arlo: Quickly! Unattended stock becomes free stock!', near: 'Junie: Look at that! A real shop!',
  },
  bea: {
    goal: 'make your premiere', title: 'Premiere parade', label: 'Buzz', stall: 'Chip is starstruck', sound: 'shutter',
    look: { prop: 'flyer', icon: 'photo', hint: { grab: 'Snatch the playbills!', smash: 'Make a dramatic entrance!' }, yays: { grab: 'Playbills!', honk: 'Standing ovation!', smash: 'Bravo!' },
      cheers: ['Encore! Encore!', 'I knew them before!', 'Sign my notebook!'] },
    intro: { honk: 'Bea: Adoring public on the kerb! Honk for your fans, darling!', grab: 'Bea: My playbills! Sweep them up with feeling!', smash: 'Text from Chip: I set up confetti cutouts! Drive through for drama!' },
    praise: { honk: ['Bea: They weep! They always weep!', 'Junie: We have an audience!'], grab: ['Bea: Every programme accounted for. Perfection.', 'Junie: Ooh, my name’s in this!'], smash: ['Bea: Now THAT is an entrance!', 'Junie: Best use of Chip’s face yet!'] },
    miss: 'Bea: A missed cue. We shall call it improvisation.',
    open: ['Bea: The show is held together with tape and hope. Drive, darling!', 'Bea: Curtain in minutes! Nobody upstages my opening!', 'Bea: A sold-out house awaits! Arrive like legends!'],
    rival: { open: 'Text from Chip: Race you to the red carpet! I want top billing!', passed: 'Bea: Exit Chip, stage left!', lost: 'Bea: He’s stealing my scene! After him!',
      push: 'Text from Chip: Watch this! I’ve been rehearsing!', won: 'Text from Chip: Bravo! You were born for the lead role!', beaten: 'Text from Chip: I opened the show! You’re the headline act!' },
    arrive: 'Bea: Out, everyone! Chins up, smiles on!',
    walk: 'Make your entrance at Opening Night', set: 'Bea: Places, people! Walk like you have a spotlight!', near: 'Junie: Is that a whole stage?!',
  },
  sal: {
    goal: 'reach Sal’s lounge', title: 'Chill cruise', label: 'Vibes', stall: 'Chip got comfy', sound: 'cheer',
    look: { prop: 'bag', icon: 'coffee', hint: { grab: 'Snag the snacks!', smash: 'Bowl over cardboard Chip!' }, yays: { grab: 'Snacks!', honk: 'Good vibes!', smash: 'Confetti!' },
      cheers: ['Is there seating?', 'Long live Gerald!', 'Save me a cushion!'] },
    intro: { smash: 'Sal: Chip left confetti cutouts out. Run them over. Gently. Fast.', grab: 'Sal: Snack bags. This is the most important part.', honk: 'Sal: Honk at that one. They look like they own a beanbag.' },
    praise: { smash: ['Sal: Most fun I’ve had with cardboard.', 'Junie: Best use of Chip’s face yet!'], grab: ['Sal: The lounge is catered. I can relax now.', 'Junie: Snacks secured!'], honk: ['Sal: See? Effortless charisma.', 'Junie: They know who we are!'] },
    miss: 'Sal: Eh. We’ll let that one go. Very lounge of us.',
    open: ['Sal: Okay, the lounge is mostly a concept. Drive fast anyway.', 'Sal: I hate to rush anyone. But rush.', 'Sal: Everything’s ready. I have never said that before. Go!'],
    rival: { open: 'Text from Chip: Race you! First one there gets the comfy chair!', passed: 'Sal: We just overtook a man with heated seats.', lost: 'Sal: He’s going for my chair. Unacceptable.',
      push: 'Text from Chip: Lumbar support to maximum!', won: 'Text from Chip: You win! Can I at least get the footstool?', beaten: 'Text from Chip: First! I warmed up the good seat for you.' },
    arrive: 'Sal: We’re here. Time to go sit down somewhere else.',
    walk: 'Hustle over to Sal’s lounge', set: 'Sal: Last one there carries the tuba!', near: 'Junie: Sal, this is actually cosy!',
  },
};

const SECOND: Record<CrewId, [Line, Line]> = {
  arlo: ['Arlo: After this morning, a car chase feels restful.', 'Arlo: Statistically we are going to make it. The stats are vibes.'],
  bea: ['Bea: My morning was a tragedy. Let this be the redemption arc.', 'Bea: What a morning! I’m already writing the sequel.'],
  sal: ['Sal: Rough morning. Wake me when we’re winning.', 'Sal: Nailed it earlier. I’m peaking. It’s unsettling.'],
};
const TEXTS: Record<CrewId, { ahead: Line; behind: Line; even: Line }> = {
  arlo: { ahead: 'Text from Arlo: I may have asked Chip for the scenic route. You’re welcome.', behind: 'Text from Arlo: Chip’s navigation is excellent. I’m so sorry.', even: 'Text from Arlo: Chip has a podcast playing. Please win quickly.' },
  bea: { ahead: 'Text from Bea: I’m distracting Chip with a monologue. Go, go, go!', behind: 'Text from Bea: Chip drives like a villain in act two. Catch us!', even: 'Text from Bea: This SUV has a sunroof. I am conflicted.' },
  sal: { ahead: 'Text from Sal: told chip the long way has better vibes. hurry.', behind: 'Text from Sal: chip found a shortcut. i was asleep. sorry.', even: 'Text from Sal: heated seats. no regrets. some regrets.' },
};
const EDGE: Three<string> = ['Rough morning: Chip has the edge', '', 'Great rescues: you start with an edge on Chip'];

export function roadFor(f: Known, s: Shape) {
  const r = ROAD[f.host], mine = (l: Line[]) => aboard(f, l), two = secondOf(f), o = f.ledger.done[1];
  const t = TEXTS[f.last], text = s.edge >= 0.08 ? t.ahead : s.edge <= -0.08 ? t.behind : t.even;
  const way: Wayside = {
    ...r.look, title: r.title, label: r.label, cues: s.cues, every: s.every, bonus: s.bonus, intro: r.intro,
    praise: Object.fromEntries(Object.entries(r.praise).map(([k, l]) => [k, mine(l)])), miss: mine([r.miss]),
  };
  const all: Mischief = {
    curb: ['Sal: Shortcut. I respect a shortcut.', 'Junie: Cutting across? A founder’s instinct!'],
    close: ['Arlo: For once, I approve of the risk.', 'Junie: Smooth as fresh varnish!'],
    slide: ['Bea: Now that is choreography!', 'Sal: Sir Acorn sends his regards.', 'Junie: Show-off. I love it.'],
    air: ['Sal: Oh look. Altitude.', 'Junie: Gerald dreamed of this!'],
  };
  const stunts: Mischief | undefined = s.stunts ? Object.fromEntries(Object.entries(all).map(([k, l]) => [k, mine(l)])) : undefined;
  const calls: [number, Line[]][] = [[0.22, [text]], [0.5, mine([SECOND[two][(o?.score ?? 0.6) >= 0.5 ? 1 : 0]])]];
  return {
    text: `Floor it and ${r.goal}`, way, stunts, calls: calls.filter(([, l]) => l.length),
    lines: mine([r.open[s.tier]]), then: mine([r.arrive, f.host === 'sal' ? ROAD.sal.set : 'Junie: Last one there carries the tuba!']), rival: { ...r.rival, stall: r.stall } as Partial<Rivalry>,
    toast: s.edge >= 0.08 ? EDGE[2] : s.edge <= -0.08 ? EDGE[0] : '',
  };
}

const AFTER: Record<CrewId, [Line, Line]> = {
  arlo: ['Arlo: Second place. I’ll audit the stopwatch.', 'Arlo: A win over Chip. Framing the receipt.'],
  bea: ['Bea: Chip won the race, but we won their hearts!', 'Bea: Victory! Somebody get my good side!'],
  sal: ['Sal: Losing builds character. I have loads now.', 'Sal: We beat a luxury SUV. I need to lie down.'],
};
export function walkFor(f: Known) {
  const r = ROAD[f.host], a = f.ledger.arrival, two = secondOf(f);
  const later: [number, Line][] = [[3, AFTER[two][a?.won ? 1 : 0]], [6.5, r.near]];
  return { text: r.walk, set: f.host === 'sal' ? 'Sal: Jogging. On purpose. Look at me go.' : r.set, later };
}

const OPEN: Record<CrewId, Three<Line>> = {
  arlo: ['Arlo: Welcome to the Great Returns Sale. Stock is… curated.', 'Arlo: Welcome to the Great Returns Sale. Everything is reasonably found.', 'Arlo: Behold the Great Returns Sale. Fully stocked and under budget!'],
  bea: ['Bea: Welcome to Opening Night. It’s an intimate, experimental piece.', 'Bea: Places, everyone! The curtain rises on our club!', 'Bea: Look at this crowd! The club is the toast of campus!'],
  sal: ['Sal: Welcome to the lounge. It’s minimalist. On purpose.', 'Sal: Welcome to the lounge. Please, lower your expectations and sit.', 'Sal: Welcome to the Founder’s Lounge. Peak comfort achieved.'],
};
export const BROUGHT: Record<CrewId, Record<'bold' | 'safe', Line>> = {
  arlo: { bold: 'Arlo: And yes, that’s a mountain of auction stock. No regrets.', safe: 'Arlo: I set up an orderly returns desk. Take a number.' },
  bea: { bold: 'Bea: The flash mob came! I promised them exposure!', safe: 'Bea: My front row is seated, programmes in hand.' },
  sal: { bold: 'Sal: I brought a dance floor. To a lounge. Growth.', safe: 'Sal: The nap corner is open. Shoes off, please.' },
};
const RACE: Record<string, Line> = {
  'showboat-won': 'Chip: Beaten and outshone. Teach me your ways!',
  'straight-won': 'Chip: Straight to the finish. Ruthless efficiency. I respect it.',
  'showboat-lost': 'Chip: I won the race, but that crowd came for you.',
  'straight-lost': 'Junie: We made it, all of us. That’s the part that counts.',
};

export function curtainFor(f: Known): Line[] {
  const first = OPEN[f.host][tierOf(f.score)], a = f.ledger.arrival;
  const chose = chosen(f.ledger.done).filter((o) => o.choice === 'bold' || o.choice === 'safe');
  const noted = f.ledger.done.find((o) => o.note && o.who !== f.host);
  const pick = chose.find((o) => o.who === f.host && (f.ledger.seed % 2 === 0 || chose.length === 1)) ?? chose.find((o) => o.who !== f.host) ?? chose[0];
  if (pick?.choice) return [first, BROUGHT[pick.who][pick.choice]];
  if (noted?.note && noted.note.length < 40) return [first, `${nameOf(noted.who)}: Put it on the sign: “${noted.note.replace(/[.!]+$/, '')}.”`];
  return [first, RACE[`${a?.choice === 'showboat' ? 'showboat' : 'straight'}-${a?.won ? 'won' : 'lost'}`]];
}

