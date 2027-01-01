export const CALLS = {
  behind: ['I have the tail. You catch up.', 'Taking over. Stay with us.', 'Passing you. I have got them.', 'My turn up front!', 'Relieving you. I am on them.', 'Tag, I am it. Taking the lead.'],
  crashed: ['They are down! I am taking over.', 'Lead car is out. I have got this.', 'I will take it from here. You okay?', 'Picking up the chase. Hang in there!'],
  turned: ['They turned my way! I have them now.', 'Coming right to me. I will take it.', 'Got them on my street. Taking over.'],
  parallel: ['Running parallel on {street}.', 'I will shadow them on {street}.', 'Taking {street}, one block over.', 'Covering the side turns from {street}.'],
  parallelAny: ['Running one block over.', 'I will cover the side streets.', 'Shadowing them from the next street.'],
  split: ['Lost them. Split up!', 'Fan out, everybody take a street.', 'No visual. Each of us checks a way.', 'Spread out and find them!'],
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
