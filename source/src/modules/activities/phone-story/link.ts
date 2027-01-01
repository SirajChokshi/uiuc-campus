import type { XZ } from '../../../core/data.ts';
import type { WorldPerson } from '../phone-offers/people.ts';

export interface StoryChapter { id: string; name: string; about: string; at: XZ; reward: number;   place: string }

export interface StoryPort {
  readonly ctx: object;
  readonly chapters: readonly StoryChapter[];
  completions(id: string): number;
  person?(id: string): WorldPerson | null;
  recall(key: string): number;
  nightOwed(): boolean;
  opening(): 'ahead' | 'over' | 'none';
  introduced?(): boolean;
  readonly guided: boolean;
  suggestions(): boolean;
  active(): string;
  enRoute(): boolean;
  blocked(): string;
  busy(): boolean;
  walkable(): number;
  unfinished(): string;
  resumes?(id: string): boolean;
  retryable(id: string): boolean;
  go(id: string): void;
  wayPast(id: string): (() => void) | null;
  hold(secs: number): void;
  chosen(id: string): void;
}

export interface StoryTexter {
  readonly ctx: object;
  invite(i: number): boolean;
}

interface Link { port?: StoryPort; texter?: StoryTexter }
const KEY = Symbol.for('campus.story.texts');
export const link = (): Link => ((globalThis as Record<symbol, unknown>)[KEY] ??= {}) as Link;

export const portFor = (ctx: object) => { const p = link().port; return p?.ctx === ctx ? p : undefined; };
export const texterFor = (ctx: object) => { const t = link().texter; return t?.ctx === ctx ? t : undefined; };
