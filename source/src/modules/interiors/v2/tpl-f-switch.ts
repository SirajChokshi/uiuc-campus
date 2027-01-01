
import type { Template } from './tpl-f-kinds.ts';

export type Group = 'worship' | 'gallery' | 'museum' | 'studio' | 'music' | 'broadcast' | 'lecture';

export const ENABLED: Record<Group, boolean> = {
  worship: true,
  gallery: false,
  museum: true,
  studio: true,
  music: true,
  broadcast: true,
  lecture: true,
};
export const GROUPS = Object.keys(ENABLED) as Group[];

export function groupOf(t: Template): Group {
  switch (t) {
    case 'church': case 'chapel': case 'children': case 'quiet': case 'mosque': case 'synagogue': case 'seating': case 'columbarium': return 'worship';
    case 'oldmasters': case 'contemporary': case 'photos': return 'gallery';
    case 'museum': case 'history': case 'sports': case 'nature': case 'study': case 'science': case 'instruments': case 'archive': case 'service': case 'salvage': return 'museum';
    case 'painting': case 'classroom': case 'private': case 'sculpture': case 'ceramics': case 'architecture': case 'design': case 'print': case 'textile': case 'photo': case 'darkroom': case 'craft': return 'studio';
    case 'practice': case 'tutor': case 'band': case 'choir': return 'music';
    case 'radio': case 'recording': case 'editing': case 'tv': return 'broadcast';
    case 'lecture': return 'lecture';
    default: { const never: never = t; return never; }
  }
}
