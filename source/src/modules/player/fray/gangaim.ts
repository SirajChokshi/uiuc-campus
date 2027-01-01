import { gangFighting } from '../entry-feel/gang.ts';
import type { MakePart } from './api.ts';

export const gangAim: MakePart = (field) => gangFighting(field);
