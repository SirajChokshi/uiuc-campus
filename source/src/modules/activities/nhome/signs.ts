
export const SIGNS = {
  scissors: 'M6.5 4a2.8 2.8 0 100 5.6 2.8 2.8 0 000-5.6zm0 10.4a2.8 2.8 0 100 5.6 2.8 2.8 0 000-5.6zM8.8 8.4L20 18M8.8 15.6L20 6',
  dumbbell: 'M8 12h8M5 7h3v10H5zM16 7h3v10h-3zM2.5 10v4M21.5 10v4',
  basketball: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3v18M5.8 5.5c3 3.5 3 9.5 0 13M18.2 5.5c-3 3.5-3 9.5 0 13',
  goalpost: 'M5 3v9h14V3M12 12v9M8.5 21h7',
  frisbee: 'M12 5c5 0 9 2.2 9 5s-4 5-9 5-9-2.2-9-5 4-5 9-5zM7 10c0-1.2 2.2-2 5-2s5 .8 5 2-2.2 2-5 2-5-.8-5-2zM5 18.5h6M14 20h5',
  volleyball: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 12c0-4 1.5-6.5 3.5-8.3M12 12c3.5 2 6.5 2 8.9 1.2M12 12c-3.5 2-5 4.5-5.6 7',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zM20 16a3 3 0 11-6 0 3 3 0 016 0z',
  compass: 'M12 3a9 9 0 100 18 9 9 0 000-18zm3.5 5.5l-2 5-5 2 2-5z',
  moon: 'M20 14A8.5 8.5 0 0110 4a8.5 8.5 0 1010 10z',
  flame: 'M12 3c1 4 6 6.5 6 11.5a6 6 0 01-12 0c0-2.5 1.2-4.3 2.5-5.5.3 1.8 1 2.8 2 3.3C10 9 10.5 6 12 3z',
  shield: 'M12 3l8 3v6c0 4.5-3.5 7.5-8 9-4.5-1.5-8-4.5-8-9V6z',
  parking: 'M8 20V4h5a4.5 4.5 0 010 9H8',
  wrench: 'M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zm5 12l5 5',
} as const;

export type Sign = keyof typeof SIGNS;
export const SIGN_NAMES = Object.keys(SIGNS) as Sign[];

export const SIGN_COLORS: Partial<Record<Sign, string>> = { scissors: '#d98cc0', dumbbell: '#4cc98a' };

const BY_KIND: Record<string, Sign> = {
  basketball: 'basketball', field_goals: 'goalpost', disc_catch: 'frisbee', volleyball: 'volleyball', drumline: 'music',
  orienteering_challenge: 'compass', lantern_event: 'moon', firefighter: 'flame', pursuit: 'shield',
  precision_parking: 'parking', auto_repair: 'wrench', item_search: 'search',
};
export const signOf = (kind: string): Sign | undefined => (Object.hasOwn(BY_KIND, kind) ? BY_KIND[kind] : undefined);

export function drawSign(g: CanvasRenderingContext2D, s: Sign) {
  g.scale(2.5, 2.5); g.translate(-12, -12); g.lineWidth = 1.9;
  g.stroke(new Path2D(SIGNS[s]));
}
