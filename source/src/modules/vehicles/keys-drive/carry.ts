import { layout } from '../../../core/keys/layout.ts';
import type { Router } from '../../../core/keys/router.ts';
import { BUTTONS, EXTRA, KEYS } from '../../../core/keys/scheme.ts';

interface Keys {
  controls?: Router | null;
  keyDown(c: string): boolean;
  keyPressed(c: string): boolean;
  release(c: string): void;
  forget(a: 'attack'): void;
}

const CODES: readonly string[] = EXTRA.vehicleFire;

export function dropCarry(i: Keys) {
  const R = i.controls;
  if (!R || !CODES.some((c) => i.keyDown(c) || i.keyPressed(c))) return;
  const empty = (id: string | number) => {
    const held = R.codes(id);
    if (held) for (let n = held.length - 1; n >= 0; n--) if (CODES.includes(held[n])) held.splice(n, 1);
  };
  for (const s of KEYS) for (const k of layout.keysOf(s.id)) empty(k);
  for (const b of BUTTONS) empty(b.b);
  i.forget('attack');
  for (const c of CODES) i.release(c);
}
