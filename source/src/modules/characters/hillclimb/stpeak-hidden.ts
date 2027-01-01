

interface Budget<M> { entry(m: M): unknown }

export const mayFetchAlone = <M>(shown: boolean, budget: Budget<M> | null | undefined, m: M) => shown || !budget?.entry(m);
