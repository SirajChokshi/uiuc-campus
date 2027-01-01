import type { IndoorProfile } from '../model.ts';

export const shaftOr = (room: string, p: IndoorProfile): IndoorProfile =>
  p.bed === 'amb_office' && /^(stairs?|stairwell|staircase|stairway|elevator|lift)$/.test(room) ? { ...p, bed: 'amb_room', crowd: 0, reverb: 0.55 } : p;
