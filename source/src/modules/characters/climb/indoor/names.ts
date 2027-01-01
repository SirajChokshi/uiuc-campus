export type IndoorSeat = 'sit_eat' | 'sit_drink' | 'sit_type' | 'sit_read' | 'sit_talk' | IndoorPose;
export type IndoorPose = 'sit_table' | 'sit_work' | 'sit_low';
export type IndoorWork = 'work_scoop' | 'work_stir';
export type IndoorAnim = IndoorSeat | IndoorWork;

export const POSES: readonly IndoorPose[] = ['sit_table', 'sit_work', 'sit_low'];
export const SEATED: readonly IndoorSeat[] = ['sit_eat', 'sit_drink', 'sit_type', 'sit_read', 'sit_talk', ...POSES];
export const WORKING: readonly IndoorWork[] = ['work_scoop', 'work_stir'];
export const INDOOR: readonly IndoorAnim[] = [...SEATED, ...WORKING];

const seated = new Set<string>(SEATED), all = new Set<string>(INDOOR);
export const isSeatActivity = (a: string): a is IndoorSeat => seated.has(a);
export const isSeated = (a: string) => a === 'sit' || seated.has(a);
export const isIndoor = (a: string): a is IndoorAnim => all.has(a);
