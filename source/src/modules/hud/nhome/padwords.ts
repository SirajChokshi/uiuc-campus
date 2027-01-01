
export const namesButton = (key: string, text: string) => key === 'Y' && !/weather/i.test(text);

export function garageWords(text: string, button: string) {
  if (!button || !text.includes('H on foot')) return text;
  return text.replace(/\b([Pp])ress H on foot\b/g, (_, p) => `${p === 'P' ? 'H' : 'h'}old ${button} on foot`);
}
