
import type { SoundDef } from '../catalog.ts';

export type Tuning = Pick<SoundDef, 'level' | 'range' | 'gap' | 'jitter'>;

const MIX: Record<string, Partial<Tuning>> = {
  grunt: { level: 0.075, range: 8, gap: 0.1 },
  scream: { level: 0.05, range: 8, gap: 3 }, police_radio: { level: 0.04, gap: 2.5 },
  chatter: {}, life_talk: { level: 0.048 }, life_laugh: { level: 0.05 }, life_whoop: {},
  cheer: {}, ooh: {}, bowl_roar: {},
  tv_talk: {}, tv_sports: {}, tv_nature: {},
  amb_crowd: {}, amb_throng: {}, amb_group: {}, amb_crowd_group: {},
  amb_dorms: {}, amb_suburb: {}, amb_nightlife: {},
  bird: {}, crow: {}, dove: {}, duck: {}, frog: {},
  owl: { level: 0.07, range: 45 }, dog_bark: { level: 0.08, range: 45 },
  campus_robin: { level: 0.055, range: 16 }, campus_song: { level: 0.05, range: 16 },
  campus_sparrows: { level: 0.06, range: 12 }, campus_blackbird: { level: 0.045, range: 16 },
  campus_geese: { level: 0.085, range: 55 }, campus_pigeon: { level: 0.07, range: 10 }, campus_peepers: {},
};

export const voiced = (name: string) => Object.hasOwn(MIX, name);

export const tuningOf = (d: SoundDef): Tuning => ({ level: d.level, range: d.range, gap: d.gap, jitter: d.loop ? d.jitter : 0.03, ...MIX[d.name] });

export const LAYERED: Record<string, string> = {
  amb_quad: 'campus_robin', amb_highstreet: 'amb_crowd', amb_shop: 'amb_crowd', sport_calls: 'chatter', sport_bat: 'life_whoop',
};

export const EXTRA: Record<string, string> = { life_call: 'chatter', campus_chickadee: 'campus_song', bird_cardinal: 'bird', squirrel: 'bird', bowl_chant: 'bowl_roar' };

export function standIn(name: string, has: (name: string) => boolean): string | null {
  const other = Object.hasOwn(EXTRA, name) ? EXTRA[name] : null;
  return other && !has(name) && has(other) ? (name === 'squirrel' ? 'scuff_soft' : other) : null;
}
