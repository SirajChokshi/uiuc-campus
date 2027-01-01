import type { XZ } from '../../../core/data.ts';
import { renameSaved } from '../../activities/cabby-words/saved.ts';

type Flags = Record<string, unknown>;

export function tieName(flags: Flags, at: XZ | null) {
  if (at) renameSaved(flags, 'hud.waypoint');
  const raw = flags['hud.waypoint'];
  if (!at || typeof raw !== 'string' || !raw || raw.startsWith('[')) return;
  flags['hud.waypoint'] = JSON.stringify([Math.round(at[0]), Math.round(at[1]), raw]);
}
