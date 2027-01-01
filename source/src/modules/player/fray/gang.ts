import { Formation } from '../entry-tactics/formation.ts';
import type { MakePart } from './api.ts';

export const gang: MakePart = (field) => new Formation(field);
