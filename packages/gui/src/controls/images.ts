const load = (source: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('That picture could not be opened'));
    image.src = source;
  });

function draw(image: HTMLImageElement, longest: number): HTMLCanvasElement {
  const scale = Math.min(1, longest / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function readPixels(source: string): Promise<Uint8ClampedArray> {
  const canvas = draw(await load(source), 200);
  return canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
}

/** Shrinks a picture to at most 4K so that it can be kept inside the project. */
export async function readPicture(file: File): Promise<string> {
  const address = URL.createObjectURL(file);
  try {
    return draw(await load(address), 3840).toDataURL('image/jpeg', 0.9);
  } finally {
    URL.revokeObjectURL(address);
  }
}
