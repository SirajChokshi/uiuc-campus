import { cut, type Lane } from './api.ts';
import { surfStats } from './spksurf.ts';

export const lane: Lane = { start() { cut.notes.spksurf = surfStats; } };
