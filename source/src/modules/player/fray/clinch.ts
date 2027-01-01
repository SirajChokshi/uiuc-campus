import { Close } from '../entry-strain/clinch.ts';
import type { MakePart } from './api.ts';

export const clinch: MakePart = (field) => new Close(field);
