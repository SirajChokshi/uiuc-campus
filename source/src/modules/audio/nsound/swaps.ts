export function unfail(e: { success?: boolean; cause?: string }, queue: { def: { name: string } }[]) {
  if (e.success || e.cause !== 'swapped') return;
  for (let i = queue.length - 1; i >= 0; i--) if (queue[i].def.name === 'activity_fail') queue.splice(i, 1);
}
