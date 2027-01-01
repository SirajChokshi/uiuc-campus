import type { Anim, Appearance } from '../../characters/api.ts';

export type Ask = 'cheer' | 'chant' | 'swing' | 'honk';
export interface Fans { outfit: NonNullable<Appearance['outfit']>; shirt: string; occupation?: string; idle: Anim[]; joy: Anim[]; ask: Ask }

const FANS: Record<string, Fans> = {
  'A cappella fan': { outfit: 'casual', shirt: '#7a3fb0', idle: ['dance', 'clap'], joy: ['dance', 'cheer_jump'], ask: 'chant' },
  'Alum': { outfit: 'casual', occupation: 'fan', shirt: '#f26a1b', idle: ['wave', 'clap'], joy: ['cheer_pump', 'clap'], ask: 'honk' },
  'Roboticist': { outfit: 'staff', occupation: 'researcher', shirt: '#3fb3c8', idle: ['hands_on_hips', 'idle'], joy: ['dance', 'cheer'], ask: 'chant' },
  'Proud parent': { outfit: 'casual', occupation: 'visitor', shirt: '#e8c170', idle: ['film', 'wave'], joy: ['film', 'clap'], ask: 'swing' },
  'Napper': { outfit: 'student', shirt: '#8fa8d8', idle: ['sit_ground'], joy: ['cheer', 'wave'], ask: 'honk' },
  'Debater': { outfit: 'staff', occupation: 'professor', shirt: '#1c3f7a', idle: ['talk', 'hands_on_hips'], joy: ['clap', 'cheer'], ask: 'cheer' },
  'Tourist': { outfit: 'casual', occupation: 'visitor', shirt: '#3fb37f', idle: ['film', 'look_up'], joy: ['film', 'cheer_jump'], ask: 'swing' },
  'Intramural champ': { outfit: 'athlete', shirt: '#e2457a', idle: ['cheer_pump', 'hands_on_hips'], joy: ['cheer_jump', 'cheer_pump'], ask: 'chant' },
  'Grad student': { outfit: 'student', occupation: 'grad_student', shirt: '#6b7a4a', idle: ['phone', 'idle'], joy: ['wave', 'cheer'], ask: 'swing' },
};
export const fansOf = (short: string | undefined): Fans => FANS[short ?? ''] ?? FANS.Debater;
export const fanRole = (short: string | undefined) => (short && FANS[short] ? short.toLowerCase() : 'fan');

export function asksFor(crowds: { short?: string; halt: boolean }[]): Ask[] {
  const out: Ask[] = [];
  crowds.forEach((c, i) => {
    let a: Ask = i === 0 || c.halt ? 'cheer' : fansOf(c.short).ask;
    if (i > 0 && !c.halt && (a === out[i - 1] || a === 'cheer')) a = (['chant', 'swing', 'honk'] as Ask[]).filter((x) => x !== out[i - 1])[i % 2];
    out.push(a);
  });
  return out;
}

export const CHANT = 3;
export const swingNeed = (width: number) => Math.max(1.2, Math.min(2.6, width / 2 - 2.2));
