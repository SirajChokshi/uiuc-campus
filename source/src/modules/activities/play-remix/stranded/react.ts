
export type Temper = 0 | 1 | 2;
export const temper = (strain: number): Temper => (strain < 1.5 ? 0 : strain < 3 ? 1 : 2);

export const slipStrain = (off: number) => (off < 0.08 ? 0.6 : off < 0.25 ? 1 : 1.4);
export const bumpStrain = (force: number) => (force < 6 ? 0 : Math.min(2, 0.5 + (force - 6) / 8));

export class Strain {
  now = 0;
  total = 0;
  add(n: number): Temper { this.now += n; this.total += n; return temper(this.now); }
  ease(n = 0.5) { this.now = Math.max(0, this.now - n); }
}

type Lines = [string[], string[], string[]];

const SLIPS: Record<string, Lines> = {
  overheat: [['Easy, Gerald’s sensitive.', 'Close! Gerald flinched.'], ['That noise was new!', 'Is it supposed to hiss?'], ['Gerald, look away!', 'I’m calling his mother!']],
  flat: [['Nearly. Wiggle it.', 'Other way. I think.'], ['That was my good hubcap.', 'Tires have feelings too!'], ['Is the wheel supposed to be optional?!', 'I’m filing a complaint with rubber!']],
  nervous: [['Um, was that me?', 'Sorry, say that slower?'], ['Too much! Too much!', 'Which pedal?!'], ['I’m panicking loudly now!', 'This is why I take the bus!']],
  battery: [['Ooh, a little tingle.', 'Almost had it.'], ['Sparks! Why sparks?', 'Other way round!'], ['My hair’s standing up!', 'I can taste electricity!']],
};
const ANY: Lines = [['Almost!', 'So close.'], ['Careful!', 'That didn’t sound right.'], ['Maybe let me try? No, don’t.', 'I need a minute!']];

export const slipLine = (id: string, t: Temper, n: number) => { const l = (SLIPS[id] ?? ANY)[t]; return l[n % l.length]; };
export const RELIEF = ['Okay. That’s more like it.', 'Phew. Better.', 'See? We’re learning.'];
export const SLIP_POSE = ['shrug', 'flinch', 'startle'] as const;

export const BUMPS: Lines = [['Oof. Speed bump?', 'Bit bumpy, huh?'], ['Easy! I only just survived one car!', 'My teeth are applauding!'], ['I could’ve walked! I should’ve walked!', 'This is how my car died!']];
export const bumpWord = (strain: number) => (strain <= 0 ? 'Keep it smooth' : ['A little bumpy', 'Rough ride', 'White-knuckle ride'][temper(strain)]);

export const HURRY: Lines = [['Coming?', 'This way!'], ['Keep up, will you?', 'I’m not getting younger!'], ['Do I have to carry you too?', 'Anytime this semester!']];

export const GRUDGING: Record<string, string> = {
  overheat: 'Well, Gerald runs. He’ll need therapy, but he runs.',
  flat: 'It rolls. Crookedly. Thanks, I think.',
  nervous: 'I did it. I need a nap and a new instructor.',
  dead: 'Made it. Eventually. Thanks for the scenic route.',
  lockout: 'Finally! I was about to adopt a bus.',
  battery: 'We got there. My nerves are still back at the curb.',
  fuel: 'Thanks. I aged a year, but thanks.',
};
