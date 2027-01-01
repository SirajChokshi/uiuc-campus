import { keymap } from '../../../core/keymap.ts';
import { syncControls } from '../../../core/keys/index.ts';
import { layout } from '../../../core/keys/layout.ts';
import { now } from '../../../core/keys/prompt.ts';
import type { Router } from '../../../core/keys/router.ts';

export function refreshPrompts(R?: Router | null) {
  const before = keymap.version;
  if (R) { R.version++; syncControls(R); }
  if (keymap.version === before) { now.version++; keymap.version++; }
}

interface Keyboard { getLayoutMap?(): Promise<Iterable<[string, string]>> }

export async function learnLayout(kb: Keyboard | undefined) {
  try {
    const map = await kb?.getLayoutMap?.();
    if (!map) return;
    layout.learn(map);
    refreshPrompts();
  } catch {   }
}
