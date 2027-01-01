import type { Baked, Clip } from '../anims.ts';

export type Kind = 'start' | 'stop' | 'pivot' | 'cut';
export type Pace = 'walk' | 'run' | 'sprint';
export interface Transition {
  kind: Kind;
  pace: Pace;
  side: number; angle: number;
  extra: boolean;
}

export interface Course {
  enter?: number; speedIn?: number; speedOut?: number;
  plants?: [number, number][][];
  path?: [number, number, number][];
}
export interface Move extends Clip { turn?: number; course?: Course }
export interface Recorded extends Baked { clip: Move }

const NAME = /^(?:(start|stop)_(walk|run|sprint)(?:_(90|180)_(left|right))?|(pivot|cut)(?:_(walk|sprint))?_(left|right))(_b)?$/;

export function transition(name: string): Transition | null {
  const m = NAME.exec(name);
  if (!m) return null;
  const [, go, pace, deg, way, swing, other, to, tag] = m;
  const kind = (go ?? swing) as Kind, d = way ?? to, side = d === 'left' ? 1 : d ? -1 : 0;
  return { kind, pace: (pace ?? other ?? 'run') as Pace, side, angle: side * (kind === 'cut' || deg === '90' ? Math.PI / 2 : Math.PI), extra: !!tag };
}

export function used(name: string) {
  const t = transition(name);
  return !!t && !(t.side && (t.kind === 'stop' || (t.kind === 'start' && t.pace === 'sprint')));
}

export interface Offer {
  baked: Recorded; about: Transition;
  mirrored: boolean;
  turn: number; enter?: number; speedIn: number; speedOut: number;
}

const half = (p: number | undefined, flip: boolean) => (p !== undefined && flip ? (p + 0.5) % 1 : p);

export function offers(clips: ReadonlyMap<string, Recorded>): Offer[] {
  const out: Offer[] = [];
  for (const [name, baked] of clips) {
    const about = used(name) ? transition(name) : null, c = baked.clip;
    if (!about || c.loop) continue;
    const twin = about.side ? name.replace(/left|right/, about.side > 0 ? 'right' : 'left') : '';
    for (const mirrored of clips.has(twin) ? [false] : [false, true]) {
      out.push({
        baked, mirrored, about: mirrored ? { ...about, side: -about.side || 0, angle: -about.angle || 0 } : about,
        turn: (mirrored ? -(c.turn ?? 0) || 0 : c.turn ?? 0), enter: half(c.course?.enter, mirrored),
        speedIn: c.course?.speedIn ?? 0, speedOut: c.course?.speedOut ?? 0,
      });
    }
  }
  return out;
}
