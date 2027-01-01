export type EyeView = 'off' | 'foot' | 'seat' | 'drive' | 'ride';

export interface CameraBob {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly phase: number;
  readonly amount: number;
}
