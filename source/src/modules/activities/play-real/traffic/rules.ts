export const MET = 4;
export const RARE_GAP = 90, RARE_ODDS = 0.15, RARE_FROM = 7;

const LOW = new Set(['down', 'sit', 'sit_ground', 'kneel', 'drive', 'ride', 'ride_stand']);

export const rooted = (anim: string) => LOW.has(anim);

export const forceOf = (speed: number, light: boolean) => Math.max(0.05, Math.min(1, (speed * (light ? 0.6 : 1)) / 20));
