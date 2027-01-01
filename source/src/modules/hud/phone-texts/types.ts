import type { ActivityInfo } from '../../activities/api.ts';
import type { Contact } from '../phone-os/api.ts';

export type Lines = readonly string[];

export interface Answer { say: string; back?: Lines;   react?: string }

export interface Pitch {
  from: string;
  by?: string;
  open: Lines;
  art?: string;
  pin?: boolean;
  accept: readonly Answer[];
  later: Answer;
  decline?: Answer;
  ask?: Answer;
  won?: readonly Lines[];
  lost?: readonly Lines[];
  nudge?: Lines;
}

export interface Book {
  contacts: readonly Contact[];
  byId?: Record<string, readonly Pitch[]>;
  byKind?: Record<string, readonly Pitch[]>;
  chat?: Record<string, readonly Answer[]>;
}

export const ART = ['quad', 'union', 'library', 'stadium', 'greenstreet', 'party', 'pizza', 'coffee', 'couch', 'bike', 'car', 'skate', 'books', 'flyer', 'sunset', 'rain', 'squirrel', 'trophy', 'map', 'boxes', 'band', 'lostfound'] as const;

export type Offered = Pick<ActivityInfo, 'id' | 'name' | 'kind' | 'description' | 'at' | 'reward' | 'done' | 'dynamic'>;
