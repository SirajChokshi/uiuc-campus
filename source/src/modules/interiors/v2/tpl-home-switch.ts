

export type RoomType = 'restroom' | 'bathroom' | 'kitchen' | 'bedroom' | 'hotel' | 'locker' | 'shower' | 'study' | 'dining';

export const ENABLED: Record<RoomType, boolean> = {
  restroom: true,
  bathroom: true,
  kitchen: true,
  bedroom: true,
  hotel: true,
  locker: true,
  shower: true,
  study: true,
  dining: true,
};
