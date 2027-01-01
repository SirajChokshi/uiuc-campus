let ask: (id: string) => boolean = () => false;

export const owned = (id: string): boolean => ask(id);

export function answerOwned(f: (id: string) => boolean) { ask = f; }
