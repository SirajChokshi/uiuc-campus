const WEAR: Record<string, number> = { 'osm:way/620963240': 0.22 };
export const storeWear = (id: string): number | undefined => WEAR[id];
