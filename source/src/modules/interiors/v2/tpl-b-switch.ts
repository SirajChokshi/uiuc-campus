export type Type = 'office' | 'classroom' | 'living' | 'lobby';

export const ON: Record<Type, boolean> = { office: true, classroom: false, living: false, lobby: true };
