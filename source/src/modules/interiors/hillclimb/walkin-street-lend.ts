

export interface Answers { draws(v: object): boolean; shows(a: object): boolean; walks(a: object): number; bodies(a: object): boolean; readonly coarse: boolean }
type Owner = Answers & { stop?(): void; choose?(): void; watch?(all: readonly object[]): void };

export function answerFor(o: Owner, mine: Answers): (again?: boolean) => void {
  const undo: (() => void)[] = [];
  const put = (k: string, d: PropertyDescriptor) => {
    const was = Object.getOwnPropertyDescriptor(o, k);
    Object.defineProperty(o, k, { configurable: true, ...d });
    undo.push(() => { if (was) Object.defineProperty(o, k, was); else delete (o as unknown as Record<string, unknown>)[k]; });
  };
  o.stop?.();
  for (const k of ['draws', 'shows', 'walks', 'bodies'] as const) put(k, { value: mine[k], writable: true });
  put('coarse', { get: () => mine.coarse });
  put('choose', { value: () => {}, writable: true });
  put('watch', { value: () => {}, writable: true });
  return (again = false) => {
    for (const u of undo.reverse()) u();
    undo.length = 0;
    if (again) o.choose?.();
  };
}
