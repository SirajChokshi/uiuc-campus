export type JumpPhase = 'none' | 'windup' | 'air' | 'land';

export interface JumpState {
  phase: JumpPhase;
  id: number;
  fell: boolean;
  push: number;
  t: number;
  windup: number;
  rise: number;
  air: number;
  apex: number;
  vy: number;
  left: number;
  gap: number;
  drop: number;
  v0: number;
  speed: number;
  carry: number;
  steer: number;
  under?: 'idle' | 'walk' | 'run' | 'sprint';
  underPace?: number;
  cut?: boolean;
}

export interface Stride {
  push: number;
  windup: number;
}

export interface Jumper {
  show(s: JumpState): void;
  choose(speed: number): Stride | null;
}
