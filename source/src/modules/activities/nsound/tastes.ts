export function tasteOf(id: string, drinks: RegExp): string | null {
  if (id === 'firstaid' || id === 'bandage') return 'cloth';
  if (id === 'checkup' || id === 'workout' || id === 'trim') return null;
  return id === 'study' || drinks.test(id) ? 'drink' : 'eat';
}
