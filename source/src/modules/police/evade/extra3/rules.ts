import { clamp } from '../../nav.ts';

export type Move = 'cut' | 'gap' | 'stairs' | 'slip' | 'feint' | 'trick';

export const MOVES: Record<Move, { name: string; share: number; rest: number }> = {
  cut: { name: 'Left the cruisers behind', share: 0.12, rest: 20 },
  gap: { name: 'Squeezed through', share: 0.12, rest: 15 },
  stairs: { name: 'Took the stairs', share: 0.15, rest: 15 },
  slip: { name: 'Slipped past', share: 0.12, rest: 10 },
  feint: { name: 'Dodged the cutoff', share: 0.12, rest: 15 },
  trick: { name: 'Showed off', share: 0.1, rest: 15 },
};

export const TUNE = {
  worth: [0, 0.8, 0.8, 1, 1, 1],
  between: [0, 10, 10, 6, 6, 6],
  into: 14,
  near: 70,
  wobble: 1, balk: 0.8,
  loosen: 0.08,
  cool: 1.15,

  react: 1, every: [99, 30, 14, 9, 8, 7],
  feet: [0, 0, 1, 2, 2, 3], cars: [0, 0, 1, 2, 2, 2],
  lead: 4,
  hold: 22, sure: 5,
  wind: 1, reach: 3.5,
  grab: 0.7, loss: 0.3,
  tired: [0, 0.5, 0.5, 0.9, 0.9, 0.9],
};

export class Ledger {
  private last = new Map<Move, number>();
  private any = -99;
  reset() { this.last.clear(); this.any = -99; }
  take(m: Move, level: number, now: number) {
    const M = MOVES[m];
    if ((now - this.any < TUNE.between[level] && m !== 'slip' && m !== 'feint') || now - (this.last.get(m) ?? -99) < M.rest) return 0;
    this.last.set(m, now); this.any = now;
    return clamp(M.share * TUNE.worth[level], 0.1, 0.3);
  }
}

export class Stretch {
  t = 0; run = 0;
  private back = 0;
  private left = 99;
  private fromRoad = false;
  private entered = false;

  reset() { this.t = this.run = this.back = 0; this.left = 99; this.fromRoad = this.entered = false; }
  get on() { return this.t > 0; }

  step(dt: number, cut: boolean, road: boolean, speed: number): Move | null {
    this.left = road ? 0 : this.left + dt;
    if (!cut) {
      this.back += road ? dt : dt * 0.5;
      if (this.on && this.back > 1.5) { this.t = this.run = 0; this.entered = this.fromRoad = false; }
      return null;
    }
    if (!this.on) this.fromRoad = this.left < 8;
    this.back = 0;
    this.t += dt; this.run += speed * dt;
    if (!this.entered && this.run >= TUNE.into) {
      this.entered = true;
      return this.fromRoad ? 'cut' : null;
    }
    return null;
  }
}
