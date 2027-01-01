export const CALLS = {
  behind: ['I have the tail. You catch up.', 'Taking over. Stay with us.', 'Passing you. I have got {him}.', 'My turn up front!', 'Relieving you. I am on {him}.', 'Tag, I am it. Taking the lead.'],
  crashed: ['They are down! I am taking over.', 'Lead car is out. I have got this.', 'I will take it from here. You okay?', 'Picking up the chase. Hang in there!'],
  turned: ['{She} turned my way! I have {him} now.', 'Coming right to me. I will take it.', 'Got {him} on my street. Taking over.'],
  parallel: ['Running parallel on {street}.', 'I will shadow {him} on {street}.', 'Taking {street}, one block over.', 'Covering the side turns from {street}.'],
  parallelAny: ['Running one block over.', 'I will cover the side streets.', 'Shadowing {him} from the next street.'],
  split: ['Lost {him}. Split up!', 'Fan out, everybody take a street.', 'No visual. Each of us checks a way.', 'Spread out and find {him}!'],
  check: ['I will check {street}.', 'Checking {street}.', '{street} is mine.'],
} satisfies Record<string, string[]>;

export type Call = keyof typeof CALLS;

export class Calls {
  private n = new Map<Call, number>();
  private seed: number;
  constructor(seed: number) { this.seed = Math.floor(seed * 7); }
  next(k: Call, street?: string) {
    if (k === 'parallel' && !street) k = 'parallelAny';
    const l: string[] = CALLS[k], i = this.n.get(k) ?? this.seed;
    this.n.set(k, i + 1);
    return l[i % l.length].replace('{street}', street ?? '');
  }
}
