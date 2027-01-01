import type { PhoneSound } from '../../hud/phone-os/api.ts';

export type Cue = PhoneSound | 'move' | 'open';

export const GAPS: Record<Cue, number> = {
  tap: 0.06, move: 0.07, back: 0.1, toggle: 0.08,
  notify: 1, receive: 1, send: 0.25,
  shutter: 0.15, unlock: 0.3, lock: 0.3,
  success: 0.4, error: 0.35, pay: 0.5,
  open: 0.25,
};
export const CUES = Object.keys(GAPS) as Cue[];

export const VOLUME = 0.6;

export const soundOf = (c: Cue) => `handset_${c}`;
export const isCue = (n: string): n is Cue => Object.hasOwn(GAPS, n);

const ALSO: Record<string, Cue> = {
  click: 'tap', press: 'tap', key: 'tap', type: 'tap', hover: 'move', tick: 'move', scroll: 'move', slider: 'move',
  cancel: 'back', switch: 'toggle', tab: 'toggle',
  notification: 'notify', alert: 'notify', ping: 'notify', message: 'receive', text: 'receive', sms: 'receive',
  message_sent: 'send', sent: 'send', photo: 'shutter',
  select: 'success', confirm: 'success', done: 'success', denied: 'error', fail: 'error', no_money: 'error',
  cash: 'pay', buy: 'pay', purchase: 'pay', money: 'pay', payment: 'pay',
  phone_open: 'open', phone_close: 'lock',
};
export const cueOf = (n: string): Cue | undefined => (isCue(n) ? n : Object.hasOwn(ALSO, n) ? ALSO[n] : undefined);
