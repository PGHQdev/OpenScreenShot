import { bestSeamOffset, rowSignature } from './align-tiles';
import type { SeamStrip, TileSpec } from './types';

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
  /** Optional; when present, enables conservative overlap alignment. */
  getImageData?(sx: number, sy: number, sw: number, sh: number): { data: Uint8ClampedArray };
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

export type CropRect = { x: number; y: number; w: number; h: number };

export interface StitchOptions {
  /** Expected vertical step between consecutive tiles, in device pixels. */
  expectedStepPx?: number;
  /** Also export the upper tile's copy of each overlapping seam. */
  withSeams?: boolean;
}

export interface StitchResult {
  dataUrl: string;
  seams: SeamStrip[];
}

export function stitchTiles(
  tiles: TileSpec[],
  width: number,
  height: number,
  crop: CropRect | null,
  deps?: ComposeDeps,
): Promise<string>;
export function stitchTiles(
  tiles: TileSpec[],
  width: number,
  height: number,
  crop: CropRect | null,
  deps: ComposeDeps | undefined,
  options: StitchOptions & { withSeams: true },
): Promise<StitchResult>;
/**
 * Stitch tiles in order (later tiles overwrite earlier ones in any overlap).
 * With `expectedStepPx`, a conservative row-signature comparison may apply a
 * small correction to the lower tile's `y`; low-contrast or repetitive overlaps
 * keep the exact `scrollY` placement. With `withSeams`, the upper tile's copy
 * of each overlap band is exported so the editor can move seams non-destructively.
 */
export async function stitchTiles(
  tiles: TileSpec[],
  width: number,
  height: number,
  crop: CropRect | null,
  deps: ComposeDeps = browserDeps,
  options: StitchOptions = {},
): Promise<string | StitchResult> {
  const surface = deps.createSurface(
    Math.max(1, Math.round(width)),
    Math.max(1, Math.round(height)),
  );
  const ctx = surface.getContext('2d');
  if (!ctx) throw new Error('canvas 2d context unavailable');

  const decoded: Array<{ img: BitmapLike; y: number; sig: number[] | null }> = [];
  try {
    for (const tile of tiles) {
      const img = await deps.decode(tile.dataUrl);
      decoded.push({
        img,
        y: tile.y,
        sig:
          crop && options.expectedStepPx && options.expectedStepPx > 0
            ? signatureOf(img, crop.x, crop.y, crop.w, crop.h, deps)
            : null,
      });
    }
    for (let i = 1; i < decoded.length; i++) {
      const prev = decoded[i - 1];
      const cur = decoded[i];
      if (!prev.sig || !cur.sig || !crop) continue;
      const overlap = crop.h - (cur.y - prev.y);
      if (overlap <= 0) continue;
      const { offset } = bestSeamOffset(prev.sig, cur.sig, overlap);
      if (offset !== 0) cur.y = Math.max(prev.y + 1, Math.min(prev.y + crop.h - 2, cur.y + offset));
    }
    for (const { img, y } of decoded) {
      if (crop) ctx.drawImage(img, crop.x, crop.y, crop.w, crop.h, 0, y, crop.w, crop.h);
      else ctx.drawImage(img, 0, 0, img.width, img.height, 0, y, img.width, img.height);
    }
  } finally {
    for (const { img } of decoded) img.close();
  }

  const dataUrl = await blobToDataUrl(await surface.convertToBlob({ type: 'image/png' }));
  if (!options.withSeams || !crop || crop.h <= 0) return dataUrl;

  const seams: SeamStrip[] = [];
  for (let i = 1; i < decoded.length; i++) {
    const topInCrop = decoded[i].y - decoded[i - 1].y;
    const h = crop.h - topInCrop;
    if (topInCrop <= 0 || h <= 0) continue;
    seams.push({
      y: decoded[i].y,
      h,
      upperDataUrl: await cropTile(
        tiles[i - 1].dataUrl,
        crop.x,
        crop.y + topInCrop,
        crop.w,
        h,
        deps,
      ),
    });
  }
  return { dataUrl, seams };
}

/**
 * Convenience wrapper for overlapping captures: align tiles and export seam
 * strips alongside the stitched image.
 */
export async function stitchTilesWithSeams(
  tiles: TileSpec[],
  width: number,
  height: number,
  crop: CropRect | null,
  expectedStepPx: number,
  deps: ComposeDeps = browserDeps,
): Promise<StitchResult> {
  return stitchTiles(tiles, width, height, crop, deps, {
    expectedStepPx,
    withSeams: true,
  });
}

function signatureOf(
  img: BitmapLike,
  cx: number,
  cy: number,
  cw: number,
  ch: number,
  deps: ComposeDeps,
): number[] | null {
  const surface = deps.createSurface(cw, ch);
  const ctx = surface.getContext('2d');
  if (!ctx?.getImageData) return null;
  ctx.drawImage(img, cx, cy, cw, ch, 0, 0, cw, ch);
  return rowSignature(ctx.getImageData(0, 0, cw, ch).data, cw, ch);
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
