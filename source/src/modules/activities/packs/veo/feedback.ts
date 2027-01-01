import type { Ctx } from '../../../../core/types.ts';

const CUES = {
  unlock: { sounds: [['scooter_on', 0.7, 1]], rumble: [0.25, 90] },
  lock: { sounds: [['scooter_on', 0.6, 0.8]], rumble: [0.2, 80] },
  home: { sounds: [['scooter_on', 0.6, 0.8], ['collect', 0.45, 1]], rumble: [0.35, 140] },
  warn: { sounds: [['error', 0.5, 0.9]], rumble: [0.3, 180] },
  streak: { sounds: [['collect', 0.6, 1.1]], rumble: [0.35, 120] },
  gate: { sounds: [['checkpoint', 0.8, 1]], rumble: [0.2, 80] },
  parked: { sounds: [['scooter_on', 0.6, 0.8], ['checkpoint', 0.8, 1]], rumble: [0.4, 160] },
} as const;

export function cue(ctx: Ctx, what: keyof typeof CUES, pitch = 1) {
  const c = CUES[what];
  for (const [n, volume, p] of c.sounds) ctx.services.audio?.play(n, { volume, pitch: p * pitch });
  if (ctx.input.usingPad) ctx.input.rumble?.(c.rumble[0], c.rumble[1]);
}
