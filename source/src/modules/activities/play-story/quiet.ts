let running: () => boolean = () => false;

export const watchStory = (fn: () => boolean) => { running = fn; };
export const storyRunning = () => running();
