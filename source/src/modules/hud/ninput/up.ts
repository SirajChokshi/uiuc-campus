export function upRow(items: readonly { label: string; disabled?: boolean; run?: () => void }[]) {
  return items.findIndex((i) => i.label === 'Back' && !i.disabled && typeof i.run === 'function');
}

export const stepsUp = (pad: { buttons: readonly ({ pressed: boolean } | undefined)[] } | null | undefined) =>
  !!pad?.buttons[1]?.pressed && !pad.buttons[9]?.pressed;
