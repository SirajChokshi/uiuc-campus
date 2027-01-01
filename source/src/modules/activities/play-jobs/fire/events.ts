import type { FireState } from './api.ts';

export type { FireEvents, FireState, Threat, ThreatKind, Kind, Form, Setting } from './api.ts';

let source: (() => FireState | null) | null = null;
export const fireState = (): FireState | null => source?.() ?? null;
export function publish(f: (() => FireState | null) | null, only?: () => FireState | null) { if (!only || source === only) source = f; }
