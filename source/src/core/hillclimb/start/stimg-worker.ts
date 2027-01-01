
const scope = self as unknown as Worker;
scope.onmessage = async ({ data: { id, blob, o } }: MessageEvent<{ id: number; blob: Blob; o: ImageBitmapOptions }>) => {
  try {
    const img = await createImageBitmap(blob, o);
    scope.postMessage({ id, img }, [img]);
  } catch { scope.postMessage({ id }); }
};
