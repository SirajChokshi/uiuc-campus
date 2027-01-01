let body: object | null = null;

export const leavingWet = (who: object | null) => { body = who; };

export const wetGround = (a: { hero: boolean }, entering: boolean, y: number) => (body && a.hero && !entering ? y : undefined);
