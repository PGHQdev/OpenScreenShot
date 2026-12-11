import type { TileSpec } from './types';

/**
 * Stitch and crop captured tiles in the extension's own process.
 *
 * The pixels from captureVisibleTab can include cross-origin frames the page
 * is not allowed to read. Compositing them with OffscreenCanvas keeps those
 * pixels out of the page renderer. Clipboard writes stay in the page, because
 * that is the only place the browser will accept them.
 */
export interface BitmapLike {
  width: number;
  height: number;
  close(): void;
}

export interface DrawContext {
  drawImage(
    image: BitmapLike,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
}

export interface ComposeSurface {
  getContext(kind: '2d'): DrawContext | null;
  convertToBlob(options: { type: string }): Promise<Blob>;
}

export interface ComposeDeps {
  decode(dataUrl: string): Promise<BitmapLike>;
  createSurface(width: number, height: number): ComposeSurface;
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const size = 0x8000;
  for (let i = 0; i < bytes.length; i += size) {
    binary += String.fromCharCode(...bytes.subarray(i, i + size));
  }
  return `data:${blob.type || 'image/png'};base64,${btoa(binary)}`;
}

const browserDeps: ComposeDeps = {
  async decode(dataUrl) {
    const blob = await (await fetch(dataUrl)).blob();
    return createImageBitmap(blob);
  },
  createSurface(width, height) {
    return new OffscreenCanvas(width, height);
  },
};

export async function stitchTiles(
  tiles: TileSpec[],
  width: number,
  height: number,
  crop: { x: number; y: number; w: number; h: number } | null,
  deps: ComposeDeps = browserDeps,
): Promise<string> {
  const surface = deps.createSurface(
    Math.max(1, Math.round(width)),
    Math.max(1, Math.round(height)),
  );
  const ctx = surface.getContext('2d');
  if (!ctx) throw new Error('canvas 2d context unavailable');
  for (const tile of tiles) {
    const img = await deps.decode(tile.dataUrl);
    try {
      if (crop) ctx.drawImage(img, crop.x, crop.y, crop.w, crop.h, 0, tile.y, crop.w, crop.h);
      else ctx.drawImage(img, 0, 0, img.width, img.height, 0, tile.y, img.width, img.height);
    } finally {
      img.close();
    }
  }
  return blobToDataUrl(await surface.convertToBlob({ type: 'image/png' }));
}

export async function cropTile(
  dataUrl: string,
  x: number,
  y: number,
  w: number,
  h: number,
  deps: ComposeDeps = browserDeps,
): Promise<string> {
  const canvasWidth = Math.max(1, Math.round(w));
  const canvasHeight = Math.max(1, Math.round(h));
  const img = await deps.decode(dataUrl);
  try {
    const surface = deps.createSurface(canvasWidth, canvasHeight);
    const ctx = surface.getContext('2d');
    if (!ctx) throw new Error('canvas 2d context unavailable');
    ctx.drawImage(img, x, y, w, h, 0, 0, canvasWidth, canvasHeight);
    return blobToDataUrl(await surface.convertToBlob({ type: 'image/png' }));
  } finally {
    img.close();
  }
}
