
export const lower = (s: string): string => s.replace(/[A-Za-z0-9]+/g, (w) => (/^[A-Z][A-Z0-9]+s?$/.test(w) ? w : w.toLowerCase()));

export const lowerFirst = (s: string): string => (/^[A-Z][A-Z]/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
