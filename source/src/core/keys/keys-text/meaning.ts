import type { Act, Context } from '../scheme.ts';
import type { Named } from './lookup.ts';

export const CLASSIC: Record<string, Act> = {
  W: 'forward', A: 'left', S: 'back', D: 'right', Shift: 'sprint', Space: 'jump', Spacebar: 'jump', E: 'interact', F: 'vehicle',
  J: 'attack', G: 'heal', H: 'horn', R: 'radio', C: 'camera', M: 'map', P: 'phone', Tab: 'phone', U: 'unstick', Alt: 'walk',
  L: 'lights', T: 'time', Y: 'weather', Q: 'lookLeft', Z: 'lookRight', B: 'skateboard', X: 'slide', K: 'swap', V: 'talent', N: 'dismiss',
  Esc: 'pause', Escape: 'pause',
};

export const GROUP_NAMES: Record<string, Named> = {
  WASD: 'move', 'W A S D': 'move', 'W/A/S/D': 'move', 'A/D': 'steer', 'A D': 'steer', 'W/S': 'updown', 'W S': 'updown',
  Mouse: 'look', Click: 'attack', LMB: 'attack', 'Right click': 'jump', RMB: 'jump',
};

const PAD_ONLY: Record<string, [foot: Named, drive: Named]> = {
  L3: ['sprint', 'horn'], LS: ['move', 'horn'], R3: ['camera', 'camera'], RS: ['look', 'look'],
  LB: ['activities', 'radio'], RB: ['skateboard', 'jump'], LT: ['heal', 'back'], RT: ['attack', 'forward'],
  'D-pad ↑': ['phone', 'phone'], 'D-pad ↓': ['unstick', 'unstick'], 'D-pad ←': ['weather', 'weather'], 'D-pad →': ['time', 'lights'],
};
const WAYS: Record<string, string> = { up: '↑', down: '↓', left: '←', right: '→' };
export const PAD_KEY = '(?:D-pad(?: |-)?(?:[↑↓←→]|[Uu]p|[Dd]own|[Ll]eft|[Rr]ight)|L3|R3|LS|RS|LB|RB|LT|RT)';
const padName = (k: string) => (k.startsWith('D-pad') ? `D-pad ${k.replace(/^D-pad[ -]?/, '').replace(/[a-z]+/i, (w) => WAYS[w.toLowerCase()])}` : k);
const padOnly = (k: string) => Object.hasOwn(PAD_ONLY, k);

const DRIVE = /\b(?:boost\w*|handbrake|e-?brake|throttl\w*|accelerat\w*|revers\w*|pedal\w*|honk\w*|horn|toot|siren|beep|radio|station|tune|soundtrack|music|headlights?|lights|drift\w*|steer\w*|skid\w*|straights?|nitro|floor it|cruise|flip the vehicle|reset the vehicle|reset vehicle|tow|shore|too deep|to drive|drive forward|gas pedal|while driving|when driving|in a car|in the car|behind the wheel|at the wheel|on a bike|on the straights|wide spray|nozzle|switch target)\b/i;
const FOOT = /\b(?:on foot|run|running|walk|walking|jog|jogger)\b/i;
const SKATE = /\b(?:ollie|kickflip|heelflip|grind\w*|manual|skat\w*|skateboard|grab in the air)\b/i;
const FIGHT = /\b(?:punch\w*|dodge|dodging|block|blocking|counter\w*|guard|jab|shove|brawl|fight\w*|heavy attack)\b/i;
const GAME = /\b(?:leave|quit|walk away|forfeit|give up|exit the game|stop playing)\b/i;

const GARAGE = /\b(?:garage|on foot|call (?:your|it|a car|your own)|own car|auto shop|recover\w*|when no car is near)\b/i;
const MENU = /\b(?:menu|activit\w*|reputation|gear|talent\w*|progress|jobs|shows the way)\b/i;
const RADIO = /\b(?:radio|station|tune|tuning|music|song|soundtrack|jazz|rock|folk|dreamy|tunes|track)\b/i;
const BACK = /\b(?:look(?:ing)? (?:behind|back)|behind you|rear|check behind)\b/i;
const BOARD = /\b(?:skat\w*|board|hop on|get off|step off|dismount)\b/i;
const SLIDE = /\b(?:slid\w*|slide)\b/i;
const WEATHER = /\bweather\b/i;
const TIME = /\b(?:skip(?:ping)? (?:time|ahead)|time of day|advance time|pass time|change (?:the )?time|fast[- ]forward)\b/i;
const RESET = /\b(?:unstuck|unstick|stuck|reset|flip|recover|tow|shore)\b/i;
const LIGHTS = /\b(?:head)?lights?\b/i;
const HEAL = /\b(?:heal\w*|eat|snack|drink|backpack|bandage|health)\b/i;
const HORN = /\b(?:honk\w*|horn|bell|ring|siren|toot|beep|switch|target)\b/i;
const FIRE = /\b(?:spray|hose|fire|cannon|confetti|shoot|launch)\b/i;
const CAMERA = /\b(?:camera|view)\b/i;

export interface Meaning { n: Named; c: Context;   back?: boolean }

export function situation(a: Named, near: string, c: Context): Context {
  switch (a) {
    case 'horn': return GARAGE.test(near) ? 'foot' : 'drive';
    case 'lights': case 'vehicleFire': case 'radioWheel': case 'pedals': return 'drive';
    case 'heavy': return 'fight';
    case 'leave': return 'game';
    case 'activities': return c === 'drive' || c === 'game' || c === 'ride' ? 'foot' : c;
    case 'radio':
      if (RADIO.test(near)) return 'drive';
      if (GAME.test(near)) return 'game';
      if (MENU.test(near)) return c === 'drive' || c === 'game' ? 'foot' : c;
      return c;
    case 'walk': return c === 'skate' || /\bmanual\b/i.test(near) ? 'skate' : c === 'fight' ? c : 'foot';
    case 'skateboard': return c === 'skate' ? c : 'foot';
    case 'slide': return 'foot';
    default: break;
  }
  if (c === 'game') return c;
  if (a === 'jump' || a === 'sprint' || a === 'forward' || a === 'back' || a === 'left' || a === 'right' || a === 'steer' || a === 'updown' || a === 'move' || a === 'interact' || a === 'unstick' || a === 'attack') {
    if (SKATE.test(near) && !DRIVE.test(near)) return 'skate';
    if (DRIVE.test(near)) return /\bon foot\b/i.test(near) ? c : 'drive';
    if (a === 'attack') return FIRE.test(near) ? 'drive' : FIGHT.test(near) ? 'fight' : c;
    if (FIGHT.test(near) && c !== 'drive') return 'fight';
    if (FOOT.test(near) && c === 'drive') return 'foot';
    if ((a === 'forward' || a === 'back') && /\b(?:brake|slow down|slow)\b/i.test(near)) return 'drive';
  }
  return c;
}

export const listSituation = (t: string, c: Context): Context => (c !== 'game' && /\b(?:handbrake|boost|horn|honk|siren|bell|beep|lights|skid|accelerate|reverse|steer|radio)\b/i.test(t) ? 'drive' : c);

function written(k: string, near: string, whole: string, strong: boolean): boolean {
  switch (k) {
    case 'A': return strong && !/\b(?:left|strafe|steer left|turn left)\b/i.test(near);
    case 'B': return !BOARD.test(near) && !/\bskat/i.test(whole);
    case 'X': return !SLIDE.test(near) || /\bsteer/i.test(near);
    case 'Y': return !WEATHER.test(whole);
    default: return false;
  }
}

const GATE: Record<string, RegExp> = {
  Tab: /\b(?:phone|journal|backpack)\b/i,
  Alt: /\b(?:walk\w*|slow\w*|sneak|stroll|manual|gently|careful\w*|steady)\b/i,
  T: /\b(?:time|skip|ahead|night|morning)\b/i,
  L: /\b(?:(?:head)?lights?|lamps?|beams?|headlamps?)\b/i,
  Q: /\b(?:look|turn|camera|rotate|pan)\b/i, Z: /\b(?:look|turn|camera|rotate|pan)\b/i,
  K: /\b(?:swap|switch|another|something else|reroll|next job)\b/i,
  V: /\b(?:talent|perk|upgrade)\w*/i,
  N: /\b(?:dismiss|not now|decline|ignore|hide|refuse|wave)\w*/i,
  G: /\b(?:heal\w*|eat|snack|drink|backpack|bandage|health|item|use)\b/i,
};

const FACE: Record<string, Act> = { A: 'jump', B: 'sprint', X: 'interact', Y: 'vehicle' };

export function meaning(k: string, near: string, whole: string, c: Context, strong = true, held = false, sure = false): Meaning | null {
  if (Object.hasOwn(GROUP_NAMES, k)) {
    const n = GROUP_NAMES[k];
    if (n === 'jump') return { n: /grab/i.test(near) ? 'sprint' : 'jump', c: /grab/i.test(near) ? 'skate' : 'fight' };
    return { n, c: situation(n, near, c) };
  }
  const p = padName(k);
  if (padOnly(p)) return fromPad(p, near, whole, c, held);
  if (!Object.hasOwn(CLASSIC, k)) return null;
  if (FACE[k] && written(k, near, whole, strong)) {
    if (k === 'Y' && GARAGE.test(near) && held) return { n: 'horn', c: 'foot' };
    const a = FACE[k];
    return { n: a, c: situation(a, near, c) };
  }
  let a = CLASSIC[k];
  if (a === 'pause' && /\b(?:cancel\w*|close\w*|back|dismiss|exit|leave)\b/i.test(near) && !/\bpause\b/i.test(near)) return { n: 'pause', c, back: true };
  if (a === 'camera' && BACK.test(near)) a = 'lookBack';
  const gate = GATE[k];
  if (gate && !gate.test(whole) && !(sure && k !== 'Tab' && k !== 'Alt')) return null;
  return { n: a, c: situation(a, near, c) };
}

function fromPad(p: string, near: string, whole: string, c: Context, held: boolean): Meaning | null {
  const at = (n: Named, where = situation(n, near, c)): Meaning => ({ n, c: where });
  const [foot, drive] = PAD_ONLY[p];
  switch (p) {
    case 'L3': case 'LS':
      if (HORN.test(near) || (HORN.test(whole) && !/\bsprint|run\b/i.test(near))) return at('horn', 'drive');
      if (p === 'LS') return /\bsteer/i.test(near) ? at('steer') : at('move');
      return /\bsprint|run\b/i.test(near) ? at('sprint', 'foot') : at('horn', 'drive');
    case 'R3': case 'RS':
      if (BACK.test(near)) return at('lookBack');
      if (CAMERA.test(near) || (p === 'R3' && !/\blook\b/i.test(near))) return at('camera');
      return at('look');
    case 'LB':
      if (RADIO.test(whole)) return at('radio', 'drive');
      if (GAME.test(near) || (held && c === 'game')) return at('leave', 'game');
      if (MENU.test(whole) || c !== 'drive') return c === 'game' ? at('leave', 'game') : at('activities');
      return at('radio', 'drive');
    case 'RB': return c === 'drive' || DRIVE.test(near) ? at(FIRE.test(near) ? 'vehicleFire' : 'jump', 'drive') : at('skateboard');
    case 'LT': return HEAL.test(near) && !DRIVE.test(near) ? at('heal') : at('back', 'drive');
    case 'RT': return FIGHT.test(near) || (c !== 'drive' && /\b(?:attack|hit|strike|swing)\b/i.test(near)) ? at('attack', 'fight') : at('forward', 'drive');
    case 'D-pad ↓': return RESET.test(whole) ? at('unstick') : null;
    case 'D-pad ←': return WEATHER.test(whole) ? at('weather') : null;
    case 'D-pad →': return LIGHTS.test(whole) ? at('lights', 'drive') : TIME.test(whole) ? at('time') : null;
    default: return at(c === 'drive' ? drive : foot);
  }
}
