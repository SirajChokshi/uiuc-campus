




import { CLASSIC_PAD, codeOf, PAD_BINDINGS, type Input } from '../input.ts';
import { keymap } from '../keymap.ts';
import { allowedKeys, attackLent, mayFight, sentUse } from './peaceful-controls/index.ts';
import { menuCode, navigates } from './keys-world/menu.ts';
import { layout } from './layout.ts';
import { legacyCap, legacyText } from './legacy.ts';
import { now } from './prompt.ts';
import { Router } from './router.ts';
import { BUTTONS, KEYS, useIn, type Act, type Context } from './scheme.ts';

export * from './scheme.ts';
export * from './prompt.ts';
export { layout, canBind } from './layout.ts';
export { legacyCap, legacyText, CLASSIC } from './legacy.ts';
export { addSlices, slicesFor, type Slice, type Page, type Source } from './wheel.ts';
export type { Router } from './router.ts';
export { actionAllowed, allowedButtons, allowedContext, allowedContexts, allowedKeys, allowedUse, contextAllowed, offerAllowed } from './peaceful-controls/index.ts';

const slotFor = (a: Act, c: Context) =>
  allowedKeys().find((s) => layout.keyOf(s.id) && useIn(s, c)?.does === a) ?? allowedKeys().find((s) => layout.keyOf(s.id) && Object.values(s.use).some((u) => u.does === a));

const TOGGLES: Record<string, true> = { KeyM: true, KeyP: true };

function mirror(R: Router) {
  for (const [l, c] of [['foot', R.context === 'drive' ? 'foot' : R.context], ['drive', 'drive']] as const) {
    const t: Record<number, string> = {};
    for (const b of BUTTONS) {
      const use = sentUse(b, c);
      const a = use?.does === 'more' ? use.idle : use?.does === 'tuner' ? 'radio' : use?.does;
      if (a) t[b.b] = codeOf(a);
    }
    PAD_BINDINGS[l] = t;
  }
}

export function startControls(input: Input, persist: boolean): Router {
  if ((globalThis as { __classicKeys?: boolean }).__classicKeys) return new Router({ blocked: false, press() {}, release() {} }, codeOf);
  layout.load(persist);
  const R = input.attach();
  now.live = true;
  const code = (k: string) => {
    const m = menuCode(k);
    if (m !== k || navigates(k)) return m;
    for (const s of KEYS) if (layout.keysOf(s.id).includes(k)) {
      const a = R.resolve(sentUse(s, R.context));
      if (a) return codeOf(a);
    }
    return k in TOGGLES ? `~${k}` : k;
  };
  keymap.live = {
    code,
    moved: (k) => code(k) !== k && !navigates(k) && code(k)[0] !== '~',
    label: (k) => legacyCap(k, now.context, false),
    words: (t) => legacyText(t, now.context, false),
    keyOf: (a) => { const s = slotFor(a as Act, R.context); return s ? layout.keyOf(s.id) : ''; },
  };
  mirror(R);
  let seen = -1, peace = '';
  const sync = () => {
    now.pad = input.usingPad; now.context = R.context; now.offered = R.offered;
    const p = mayFight() ? '' : attackLent() ? 'l' : 'p';
    if (seen !== R.version || peace !== p) { seen = R.version; peace = p; now.version++; keymap.version++; mirror(R); }
  };
  sync();
  syncers.set(R, sync);
  return R;
}

const syncers = new WeakMap<Router, () => void>();
export const syncControls = (R: Router) => syncers.get(R)?.();

export function stopControls(input: Input) {
  input.controls = null; input.before = null; keymap.live = null; now.live = false;
  Object.assign(PAD_BINDINGS, { foot: { ...CLASSIC_PAD.foot }, drive: { ...CLASSIC_PAD.drive } });
}
