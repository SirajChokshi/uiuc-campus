

export const SLAT_KIND = 5;

export const SLAT_PITCH = 0.1;

export const SLAT = { gap: 0.24, dark: 0.82, lip: 0.4, lipDark: 0.16, spread: 0.16, grain: 0.3, tilt: 0.4, rough: 0.62 };
export const SLAT_LOSS = SLAT.gap * SLAT.dark + SLAT.lip * SLAT.lipDark - SLAT.gap * SLAT.dark * SLAT.lipDark;
