interface V3 { x: number; y: number; z: number }

export type BrawlClip = 'guard' | 'block'
  | 'jab' | 'cross' | 'hook_left' | 'hook_right' | 'body' | 'uppercut' | 'overhand' | 'haymaker'
  | 'jab_right' | 'body_right' | 'hook_heavy'
  | 'enemy_jab' | 'enemy_hook' | 'enemy_hook_left' | 'enemy_body' | 'enemy_uppercut'
  | 'hit_back' | 'hit_left' | 'hit_right' | 'hit_forward' | 'hit_body' | 'block_hit' | 'block_hit_left' | 'block_hit_right'
  | 'stagger' | 'stagger_left' | 'stagger_right' | 'stagger_forward'
  | 'dodge_left' | 'dodge_right' | 'dodge_back'
  | 'knockdown_back' | 'knockdown_forward' | 'getup_back' | 'getup_forward'
  | 'knockdown_left' | 'knockdown_right' | 'getup_left' | 'getup_right'
  | 'taunt';

export interface BrawlClipInfo {
  hand: 0 | 1;
  reach: number;
  recorded: boolean;
  aimed?: boolean;
  timing?: BrawlTiming;
  travel?: number;
  way?: readonly [number, number];
}

export interface BrawlTiming { seconds: number; windup: number; impact: number; chain?: number; recover?: number; stand?: number }

export interface BrawlMove {
  clip: BrawlClip;
  take?: string;
  seconds: number;
  impact?: number;
  windup?: number;
  aim?: V3 | null;
  upper?: boolean;
  hold?: boolean;
  weight?: number;
  reel?: readonly [number, number];
}

export interface BrawlPose {
  stance: 'none' | 'guard' | 'block';
  t: number;
  look: V3 | null;
  weary?: number;
  play(move: BrawlMove | null): void;
  gone(t: number): number;
  readonly clip: BrawlClip | null;
  point(where: 'head' | 'body' | 'fistL' | 'fistR', out: V3): V3;
  readonly scale: number;
  has?(take: string): boolean;
  info(clip: BrawlClip): BrawlClipInfo;
  readonly contact?: { clip: BrawlClip; fist: V3; aim: V3; n: number } | null;
  drop(): void;
}
