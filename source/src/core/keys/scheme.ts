


export type Context = 'foot' | 'fight' | 'skate' | 'drive' | 'ride' | 'game';
export const CONTEXTS: readonly Context[] = ['foot', 'fight', 'skate', 'drive', 'ride', 'game'];

export const EXTRA = {
  lookBack: ['Act:lookBack'],
  wheel: ['Act:wheel'],
  radioWheel: ['Act:radioWheel'],
  heavy: ['Act:heavy'],
  vehicleFire: ['KeyJ', 'Mouse0'],
  activities: ['KeyR'],
  leave: ['KeyR'],
  swap: ['KeyK'],
  talent: ['KeyV'],
  dismiss: ['KeyN'],
} as const;

export type Classic =
  | 'forward' | 'back' | 'left' | 'right' | 'sprint' | 'jump' | 'interact' | 'vehicle' | 'attack' | 'heal' | 'horn'
  | 'radio' | 'camera' | 'map' | 'phone' | 'unstick' | 'walk' | 'pause' | 'lights' | 'time' | 'weather'
  | 'lookLeft' | 'lookRight' | 'skateboard' | 'slide';
export type Act = Classic | keyof typeof EXTRA;
export const ACT = Object.fromEntries(Object.keys(EXTRA).map((k) => [k, k])) as unknown as Record<keyof typeof EXTRA, Classic>;

export type Does = Act | 'more' | 'tuner';

export interface Use {
  does: Does;
  idle?: Act;
  label: string;
}

export interface Slot {
  id: string;
  name: string;
  keys: readonly string[];
  fixed?: boolean;
  use: Partial<Record<Context | 'all', Use>>;
}

const u = (does: Does, label: string): Use => ({ does, label });
const more = (label: string, idle?: Act): Use => ({ does: 'more', idle, label });

export const KEYS: readonly Slot[] = [
  { id: 'forward', name: 'Move forward', keys: ['KeyW'], use: { all: u('forward', 'Move forward'), skate: u('forward', 'Push'), drive: u('forward', 'Accelerate') } },
  { id: 'left', name: 'Move left', keys: ['KeyA'], use: { all: u('left', 'Move left'), skate: u('left', 'Steer left'), drive: u('left', 'Steer left') } },
  { id: 'back', name: 'Move back', keys: ['KeyS'], use: { all: u('back', 'Move back'), skate: u('back', 'Brake'), drive: u('back', 'Brake / reverse') } },
  { id: 'right', name: 'Move right', keys: ['KeyD'], use: { all: u('right', 'Move right'), skate: u('right', 'Steer right'), drive: u('right', 'Steer right') } },
  { id: 'sprint', name: 'Sprint', keys: ['ShiftLeft', 'ShiftRight'], use: { all: u('sprint', 'Sprint'), skate: u('sprint', 'Push harder / grab in the air'), drive: u('sprint', 'Boost') } },
  { id: 'jump', name: 'Jump', keys: ['Space'], use: { all: u('jump', 'Jump'), fight: u('jump', 'Dodge (hold to block)'), skate: u('jump', 'Ollie (hold for height)'), drive: u('jump', 'Handbrake / hop') } },
  { id: 'interact', name: 'Interact', keys: ['KeyE'], use: { all: u('interact', 'Interact'), skate: u('interact', 'Trick (hold to manual)'), drive: u('interact', 'Interact / skid on a bike') } },
  { id: 'vehicle', name: 'Enter or exit vehicle', keys: ['KeyF'], use: { all: u('vehicle', 'Enter vehicle'), skate: u('vehicle', 'Get off'), drive: u('vehicle', 'Exit vehicle'), ride: u('vehicle', 'Get off') } },
  { id: 'attack', name: 'Attack', keys: ['Mouse0'], fixed: true, use: { all: u('attack', 'Punch'), skate: u('interact', 'Trick'), drive: u('vehicleFire', 'Vehicle action') } },
  { id: 'guard', name: 'Guard', keys: ['Mouse2'], fixed: true, use: { fight: u('jump', 'Dodge (hold to block)'), skate: u('sprint', 'Grab in the air') } },
  { id: 'quick', name: 'Quick action', keys: ['KeyQ'], use: { foot: u('skateboard', 'Skateboard'), fight: u('heavy', 'Heavy punch'), skate: u('skateboard', 'Get off'), drive: u('tuner', 'Radio (hold for stations)') } },
  { id: 'more', name: 'More', keys: ['KeyR'], use: { foot: more('Activities / answer offer', 'activities'), fight: more('Punch', 'attack'), skate: more('Activities / answer offer', 'activities'), drive: more('Headlights / reset when stuck', 'lights'), ride: more('Answer offer'), game: u('leave', 'Leave (hold)') } },
  { id: 'heal', name: 'Quick heal', keys: ['KeyG'], use: { all: u('heal', 'Quick heal') } },
  { id: 'slide', name: 'Slide', keys: ['KeyX'], use: { foot: u('slide', 'Slide'), fight: u('slide', 'Slide'), skate: u('walk', 'Manual (hold)') } },
  { id: 'horn', name: 'Horn', keys: ['KeyH'], use: { drive: u('horn', 'Horn / siren / bell') } },
  { id: 'dismiss', name: 'Dismiss offer', keys: ['Backspace'], use: { all: u('dismiss', 'Dismiss offer') } },
  { id: 'wheel', name: 'Action wheel', keys: ['Tab'], use: { all: u('wheel', 'Action wheel (hold)') } },
  { id: 'camera', name: 'Change camera', keys: ['KeyV'], use: { all: u('camera', 'Change camera') } },
  { id: 'lookBack', name: 'Look behind', keys: ['KeyC'], use: { all: u('lookBack', 'Look behind (hold)') } },
  { id: 'lookLeft', name: 'Look left', keys: ['ArrowLeft'], use: { all: u('lookLeft', 'Look left') } },
  { id: 'lookRight', name: 'Look right', keys: ['ArrowRight'], use: { all: u('lookRight', 'Look right') } },
  { id: 'phone', name: 'Phone', keys: ['ArrowUp'], use: { all: u('phone', 'Phone') } },
  { id: 'map', name: 'Map', keys: ['KeyM'], use: { all: u('map', 'Map') } },
  { id: 'pause', name: 'Pause', keys: ['Escape'], fixed: true, use: { all: u('pause', 'Pause') } },
  { id: 'attackKey', name: 'Attack key', keys: [], use: { all: u('attack', 'Punch'), drive: u('vehicleFire', 'Vehicle action') } },
  { id: 'walk', name: 'Walk', keys: [], use: { foot: u('walk', 'Walk'), fight: u('walk', 'Walk') } },
  { id: 'unstick', name: 'Get unstuck', keys: [], use: { all: u('unstick', 'Get unstuck'), drive: u('unstick', 'Reset vehicle') } },
  { id: 'garage', name: 'My garage', keys: [], use: { foot: u('horn', 'My garage') } },
  { id: 'lights', name: 'Headlights', keys: [], use: { drive: u('lights', 'Headlights') } },
  { id: 'time', name: 'Skip time', keys: [], use: { all: u('time', 'Skip time') } },
  { id: 'weather', name: 'Change weather', keys: [], use: { all: u('weather', 'Change weather') } },
  { id: 'radio', name: 'Radio', keys: [], use: { drive: u('tuner', 'Radio (hold for stations)') } },
  { id: 'activities', name: 'Activities', keys: [], use: { foot: u('activities', 'Activities'), skate: u('activities', 'Activities'), game: u('leave', 'Leave (hold)') } },
  { id: 'board', name: 'Skateboard', keys: [], use: { foot: u('skateboard', 'Skateboard'), skate: u('skateboard', 'Get off') } },
];

export const PAD = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, View: 8, Menu: 9, L3: 10, R3: 11, Up: 12, Down: 13, Left: 14, Right: 15 } as const;
export const PAD_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', 'D-pad ↑', 'D-pad ↓', 'D-pad ←', 'D-pad →'];

export interface Button { b: number; use: Partial<Record<Context | 'all', Use>> }

const feet = (x: Use): Button['use'] => ({ foot: x, fight: x, skate: x, ride: x, game: x });

export const BUTTONS: readonly Button[] = [
  { b: PAD.A, use: { all: u('jump', 'Jump'), fight: u('jump', 'Dodge (hold to block)'), skate: u('jump', 'Ollie (hold for height)'), drive: u('jump', 'Handbrake / hop') } },
  { b: PAD.B, use: { all: u('sprint', 'Sprint (again to slide)'), fight: u('sprint', 'Sprint'), skate: u('sprint', 'Push harder / grab in the air'), drive: u('sprint', 'Boost'), game: u('sprint', 'Sprint') } },
  { b: PAD.X, use: { all: u('interact', 'Interact'), skate: u('interact', 'Trick (hold to manual)'), drive: u('interact', 'Interact / skid on a bike') } },
  { b: PAD.Y, use: { all: u('vehicle', 'Enter vehicle'), skate: u('vehicle', 'Get off'), drive: u('vehicle', 'Exit vehicle'), ride: u('vehicle', 'Get off') } },
  { b: PAD.LB, use: { all: u('wheel', 'Action wheel (hold)'), drive: u('tuner', 'Radio (hold for stations)'), game: u('leave', 'Leave (hold)') } },
  { b: PAD.RB, use: { foot: u('skateboard', 'Skateboard'), fight: u('heavy', 'Heavy punch'), skate: u('skateboard', 'Get off'), drive: u('vehicleFire', 'Vehicle action') } },
  { b: PAD.RT, use: { ...feet(u('attack', 'Punch')), skate: u('interact', 'Trick') } },
  { b: PAD.LT, use: { fight: u('jump', 'Dodge (hold to block)'), skate: u('walk', 'Manual (hold)') } },
  { b: PAD.L3, use: { ...feet(u('sprint', 'Sprint')), drive: u('horn', 'Horn / siren / bell') } },
  { b: PAD.R3, use: { all: u('lookBack', 'Look behind (hold)') } },
  { b: PAD.Up, use: { all: u('phone', 'Phone') } },
  { b: PAD.Down, use: { all: u('heal', 'Quick heal') } },
  { b: PAD.Left, use: { all: u('camera', 'Change camera') } },
  { b: PAD.Right, use: { foot: more('Activities / answer offer', 'activities'), fight: more('Punch', 'attack'), skate: more('Activities / answer offer', 'activities'), drive: more('Headlights / reset when stuck', 'lights'), ride: more('Answer offer') } },
  { b: PAD.View, use: { all: u('map', 'Map') } },
  { b: PAD.Menu, use: { all: u('pause', 'Pause') } },
];

export const GAME_ARROWS: Record<string, Use> = { ArrowUp: u('forward', 'Up'), ArrowDown: u('back', 'Down'), ArrowLeft: u('left', 'Left'), ArrowRight: u('right', 'Right') };

export const MENU_PAD: Record<number, string> = { 0: 'Enter', 1: 'Escape', 2: 'KeyE', 3: 'KeyF', 8: 'KeyM', 9: 'Escape', 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight' };

export const OFFERS: Partial<Record<Act, number>> = { unstick: 30, swap: 20, talent: 10 };

export const ON_WHEEL: readonly Act[] = ['skateboard', 'heal', 'activities', 'horn', 'radio', 'lights', 'unstick', 'walk', 'camera', 'map', 'phone', 'talent', 'swap', 'leave'];
export const IN_SETTINGS: readonly Act[] = ['time', 'weather'];

export const HOLD_FOR_WHEEL = 0.22;

export const useIn = (c: { use: Partial<Record<Context | 'all', Use>> }, ctx: Context): Use | undefined => c.use[ctx] ?? c.use.all;
