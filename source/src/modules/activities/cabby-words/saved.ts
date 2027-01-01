const OLD = 'Taxi shift', NOW = 'Cabby';

export function renamed<T>(raw: T): T | string {
  if (typeof raw !== 'string' || !raw.includes(OLD)) return raw;
  if (raw === OLD) return NOW;
  return raw.startsWith('[') || raw.startsWith('{') ? raw.replaceAll(`"${OLD}"`, `"${NOW}"`) : raw;
}

export function renameSaved(flags: Record<string, unknown> | undefined, key: string) {
  const was = flags?.[key];
  if (typeof was !== 'string') return;
  const now = renamed(was);
  if (now !== was) flags![key] = now;
}
