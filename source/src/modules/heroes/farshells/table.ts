
import type { ShellEntry } from './format.ts';

export type Listed = Omit<ShellEntry, 'license'> & {   texels?: number };

export function listed(): Listed[] {
  try { return Object.values(import.meta.glob<ShellEntry>('./baked/*.json', { eager: true, import: 'default' })); } catch { return []; }
}
