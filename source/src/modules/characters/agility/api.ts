export const AGILE_MOVES = [
  'slide_enter', 'slide_loop', 'slide_exit_run', 'slide_exit_idle', 'slide_jump', 'slide_bonk',
  'rise_back', 'rise_front', 'rise_left', 'rise_right', 'rise_front_run', 'rise_back_run',
  'land_hard', 'land_hard_run', 'land_sprint', 'fall_long', 'leap_sprint_left', 'leap_sprint_right', 'wall_bump',
] as const;
export type AgileMove = (typeof AGILE_MOVES)[number];

export interface AgileOptions {
  seconds?: number;
  fade?: number;
}

export interface AgileSteer {
  speed: number;
  lean: number;
  grade: number;
  vy: number;
}

export interface AgileTiming {
  seconds: number; loop: boolean;
  impact?: number; takeoff?: number; land?: number;
  speedIn?: number; speedOut?: number;
}

export interface AgilePose {
  readonly showing: AgileMove | null;
  has(m: AgileMove): boolean;
  recorded(m: AgileMove): boolean;
  timing?(m: AgileMove): AgileTiming | null;
  play(m: AgileMove, o?: AgileOptions): number;
  steer(s: AgileSteer): void;
  stop(fade?: number): void;
}
