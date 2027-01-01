import type { Edge } from '../nav.ts';

export const retraces = (from: Edge, e: Edge, came: Edge | undefined) => (came ?? from) === e;
