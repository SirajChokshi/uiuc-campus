import { isBrick, isStone, type Surf } from '../../../mesh.ts';
import { MODE, TRIM, type Win } from '../../../style.ts';
import type { TrueDress } from './layout.ts';

const PIECES = 31;

export function chosenBy(want: string): string[] {
  const keys = new Set<string>();
  for (const t of want.split(',')) {
    if (t === 'a') keys.add('windowStyle');
    else keys.add('surround');
    if (t[0] === '-' || t[0] === '+') keys.add('features');
    if (t[0] === 'c') keys.add('trimColor');
    if (t[0] === 's') keys.add('shutterColor');
    if (t[0] === 'p') keys.add('spandrelColor');
  }
  return [...keys];
}

const rgb = (t: string) => parseInt(t.slice(1), 16);

export function redress(w: Win, want: string, wall: Surf): boolean {
  if (w.mode < MODE.punched || w.mode > MODE.pointed || w.frameW < 0 || w.splay || w.slab) return false;
  const D: TrueDress = { mode: w.mode, seed: w.seed, bare: false, head: '', flat: false };
  let any = false;
  for (const t of want.split(',')) {
    const n = (+t.slice(1) || 0) & PIECES;
    switch (t[0]) {
      case '-': if (w.trimBits & n & TRIM.shutters) { w.trimBits &= ~TRIM.shutters; any = true; } break;
      case '+': if (n & ~w.trimBits) { w.trimBits |= n; any = true; } break;
      case 'h': {
        const head = t.slice(1);
        if (w.mode !== MODE.punched || w.trimBits & TRIM.spandrel || !(/[a-z]/.test(head.replace(/[khi]/g, '')) ? isBrick(wall.s) : isBrick(wall.s) || isStone(wall.s))) break;
        D.head = head; D.bare = /[sjgG]/.test(head) || D.bare; any = true;
        if (/[sjg]/.test(head)) w.trimBits &= ~TRIM.lintel;
        break;
      }
      case 'a': {
        const hw = w.w / Math.max(1, w.group) / 2 - (w.group > 1 ? 0.12 : 0);
        if (w.mode === MODE.arched && hw > 0.2) any = D.flat = true;
        break;
      }
      case 'c': if (w.trimBits & (PIECES & ~TRIM.shutters)) { w.trim = rgb(t); any = true; } break;
      case 's': if (w.trimBits & TRIM.shutters) { w.shutter = rgb(t); any = true; } break;
      case 'p': if (w.trimBits & TRIM.spandrel) { w.accent = rgb(t); any = true; } break;
    }
  }
  if (any) w.dressed = D;
  return any;
}
