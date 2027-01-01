import type { Saved } from '../packs/story/resume.ts';

const key = (id: string) => `activities.story.cp.${id}`;
let flags: Record<string, unknown> | null = null, save = () => {};

export function keepStory(f: Record<string, unknown>, s: () => void) { flags = f; save = s; }

export function noteStory(k: Saved) {
  if (!flags) return;
  try { flags[key(k.id)] = JSON.stringify(k); } catch {
    flags[key(k.id)] = JSON.stringify({ ...k, data: {} });
  }
  save();
}

export function storyKept(id: string): Saved | null {
  const raw = flags?.[key(id)];
  if (typeof raw !== 'string') return null;
  try {
    const k = JSON.parse(raw) as Saved;
    return k?.id === id && Number.isInteger(k.index) && Number.isInteger(k.total) && Array.isArray(k.marks) && Number.isFinite(k.bonus) && typeof k.note === 'string' && k.data ? k : null;
  } catch { return null; }
}

export function dropStory(id: string) {
  if (!flags || flags[key(id)] === undefined) return;
  delete flags[key(id)];
  save();
}
