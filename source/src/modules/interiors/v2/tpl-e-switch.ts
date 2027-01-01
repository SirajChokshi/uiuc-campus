
export const SWITCHES = {
  trade_kitchen: true,
  studio_apartment: true,
  commercial_kitchen: true,
  break_room: true,
  laundry_room: true,
  laundromat: true,
  shared_kitchen: true,
  communal_dining: true,
  home_dining: true,
  locker_room: true,
  game_room: true,
  home_study: true,
  practice_room: true,
};
export type TplEType = keyof typeof SWITCHES;

export const switchedOn = (id: string): id is TplEType => Object.hasOwn(SWITCHES, id) && SWITCHES[id as TplEType];
