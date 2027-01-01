import { keep, keeps, kept } from '../move-popin/kept.ts';

interface Save { flags: Record<string, number | string | boolean>; save(): void }
const OFF = 'activities.noSuggestions';

export const suggestionsOn = (s: Save) => !kept(s, OFF, () => !!s.flags[OFF]);
export function setSuggestions(s: Save, on: boolean) {
  if (keeps(s)) { keep(s, OFF, !on); return; }
  if (on) delete s.flags[OFF]; else s.flags[OFF] = 1;
  s.save();
}
