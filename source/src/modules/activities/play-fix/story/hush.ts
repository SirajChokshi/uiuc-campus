export const AFTER_LOSS = 20;
export const hushAfter = (e: { success: boolean }) => (e.success ? 0 : AFTER_LOSS);
