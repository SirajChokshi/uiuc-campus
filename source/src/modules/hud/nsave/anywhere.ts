import type { ActivityInfo } from '../../activities/api.ts';

export const placeless = (a: ActivityInfo) => !!a.dynamic && !!(a as { themed?: boolean }).themed;
