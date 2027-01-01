import { Team } from '../entry-tactics/team.ts';
import type { MakePart } from './api.ts';

export const pack: MakePart = (field) => new Team(field);
