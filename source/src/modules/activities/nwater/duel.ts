
export const RIVALS = [
  { name: 'Riley', club: 'Kite Club', color: '#2c5e86' },
  { name: 'Casey', club: 'Kite Club', color: '#2c5e86' },
];

export const DUEL = {
  starts: [13, 35],
  span: 17,
  first: 3,
  pitch: 0.9,
  rest: 0.7,
  beat: 50,
  prize: 300,
  run: 4.8,
  reach: 2.2,
  top: 5.6,
};

export const RUSH = { seconds: 10, base: 50, gap: 0.6, crowd: 4, every: 0.5 };

export type Verdict = 'won' | 'lost' | 'draw';

export class Duel {
  mine = 0;
  theirs = 0;
  left = DUEL.span;
  round: number;
  constructor(round: number) { this.round = round; }

  get slack() { return (this.round ? 0.7 : 1.2) - 0.3 * (this.mine - this.theirs); }

  deadline(far: number, away: number) {
    const player = Math.max(0, far - DUEL.reach) / DUEL.run;
    return Math.max(player + this.slack, away / DUEL.top + DUEL.pitch * 0.5, 1.2);
  }

  pace(away: number, left: number) {
    return Math.min(DUEL.top, Math.max(1.4, away / Math.max(0.15, left - DUEL.pitch)));
  }

  score(side: 'mine' | 'theirs') { this[side]++; }

  tick(dt: number): Verdict | null {
    this.left -= dt;
    if (this.mine >= DUEL.first) return 'won';
    if (this.theirs >= DUEL.first) return 'lost';
    if (this.left > 0) return null;
    return this.mine > this.theirs ? 'won' : this.mine < this.theirs ? 'lost' : 'draw';
  }
}

export const duelDue = (t: number, opened: number) => opened < DUEL.starts.length && t >= DUEL.starts[opened];
