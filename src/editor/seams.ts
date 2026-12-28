/**
 * Stitch seam adjustments — choosing where each overlap seam falls.
 *
 * A full-page capture with overlap stores, for every seam, the upper tile's
 * copy of the shared band (src/shared/types.ts's SeamStrip). In the stitched
 * image that band shows the lower tile's copy. Moving a seam within `[0, h]`
 * decides row by row which copy is shown, without changing the image height:
 * `shift = 0` is the original stitch, `shift = h` shows the whole upper copy.
 *
 * Adjustments live in source image pixels alongside cut bands, are never
 * destructive, and take part in the same rendering path for the live canvas,
 * export, copy and PDF.
 */
import { segments, type Band, type Segment } from './bands';
import type { SeamStrip } from '../shared/types';

export interface SeamAdjustment extends SeamStrip {
  /** Distance from the nominal seam (`y`) into the overlap band, 0..h. */
  shift: number;
}

/** The small, serialisable part of a seam adjustment saved in a draft. */
export type SeamShift = Pick<SeamAdjustment, 'y' | 'h' | 'shift'>;

export function seamShifts(seams: readonly SeamAdjustment[]): SeamShift[] {
  return seams.filter((s) => s.shift > 0).map((s) => ({ y: s.y, h: s.h, shift: s.shift }));
}

/** One kept run of source rows, optionally sampled from an upper tile's strip. */
export interface PictureRun extends Segment {
  strip?: number;
  stripSy?: number;
}

/** Pointer tolerance for grabbing a seam handle, in composed pixels. */
export const SEAM_DRAG_HIT_PX = 10;

export function normalizeSeams(
  base: readonly SeamStrip[],
  adjustments: readonly SeamAdjustment[] = [],
  imgH = Number.POSITIVE_INFINITY,
): SeamAdjustment[] {
  return base
    .map((s, i) => {
      if (!Number.isFinite(s.y) || !Number.isFinite(s.h) || s.h <= 0 || s.y >= imgH) return null;
      const h = Math.min(s.h, imgH - s.y);
      const a = adjustments.find((x) => x.y === s.y && x.h === h) ?? adjustments[i];
      const shift = a && Number.isFinite(a.shift) ? Math.max(0, Math.min(h, a.shift)) : 0;
      return { y: s.y, h, shift, upperDataUrl: s.upperDataUrl };
    })
    .filter((s): s is SeamAdjustment => s !== null);
}

export function hasSeamAdjustment(seams: readonly SeamAdjustment[]): boolean {
  return seams.some((s) => s.shift > 0);
}

/** Index of the seam whose draggable position is within `tol` of source row `y`. */
export function seamAtY(seams: readonly SeamAdjustment[], y: number, tol: number): number {
  let best = -1;
  let bestDist = Infinity;
  seams.forEach((s, i) => {
    const d = Math.abs(s.y + s.shift - y);
    if (d <= tol && d < bestDist) {
      best = i;
      bestDist = d;
    }
  });
  return best;
}

/**
 * All source rows that stay in the picture, split at both cut bands and seam
 * windows. Rows of a seam window above `y + shift` carry `strip` and `stripSy`
 * so the painter reads the upper tile's copy instead of the stitched one.
 */
export function seamDrawRuns(
  bands: Band[],
  seams: readonly SeamAdjustment[],
  imgH: number,
): PictureRun[] {
  const windows = seams
    .filter((s) => s.y >= 0 && s.y < imgH && s.h > 0 && s.shift > 0)
    .map((s, index) => ({ ...s, index }))
    .sort((a, b) => a.y - b.y);
  const out: PictureRun[] = [];
  let wi = 0;
  for (const seg of segments(bands, imgH)) {
    const end = seg.sy + seg.h;
    let cursor = seg.sy;
    while (wi > 0 && windows[wi - 1].y + windows[wi - 1].h <= cursor) wi++;
    let i = wi;
    while (cursor < end) {
      const w = i < windows.length ? windows[i] : null;
      if (!w || w.y >= end) {
        out.push({ sy: cursor, h: end - cursor, dy: seg.dy + (cursor - seg.sy) });
        break;
      }
      const wEnd = Math.min(end, w.y + w.h);
      if (cursor < w.y) {
        out.push({ sy: cursor, h: w.y - cursor, dy: seg.dy + (cursor - seg.sy) });
        cursor = w.y;
      }
      const split = Math.min(wEnd, w.y + w.shift);
      if (split > cursor) {
        out.push({
          sy: cursor,
          h: split - cursor,
          dy: seg.dy + (cursor - seg.sy),
          strip: w.index,
          stripSy: cursor - w.y,
        });
        cursor = split;
      }
      if (wEnd > cursor) {
        out.push({ sy: cursor, h: wEnd - cursor, dy: seg.dy + (cursor - seg.sy) });
        cursor = wEnd;
      }
      if (w.y + w.h <= end) i++;
    }
  }
  // Coalesce neighbouring runs from the same source so the painter makes one
  // draw call across a seam window's lower half and the rows after it.
  const merged: PictureRun[] = [];
  for (const run of out) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.strip === undefined &&
      run.strip === undefined &&
      prev.sy + prev.h === run.sy &&
      prev.dy + prev.h === run.dy
    ) {
      prev.h += run.h;
    } else {
      merged.push({ ...run });
    }
  }
  return merged;
}

/** Draw the draggable seam positions in screen space, legible on any content. */
export function drawStitchSeamHandles(
  ctx: CanvasRenderingContext2D,
  seams: readonly SeamAdjustment[],
  projectY: (y: number) => number,
  x0: number,
  x1: number,
): void {
  ctx.save();
  ctx.lineWidth = 1;
  for (const s of seams) {
    const y = projectY(s.y + s.shift);
    ctx.setLineDash([]);
    ctx.strokeStyle = '#000000';
    ctx.beginPath();
    ctx.moveTo(x0, y - 0.5);
    ctx.lineTo(x1, y - 0.5);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(x0, y + 0.5);
    ctx.lineTo(x1, y + 0.5);
    ctx.stroke();
    // A centred grip makes the seam discoverable and draggable.
    const cx = (x0 + x1) / 2;
    ctx.setLineDash([]);
    ctx.fillStyle = '#1967d2';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(cx - 18, y - 8, 36, 16, 8);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.25;
    for (const dy of [-3, 0, 3]) {
      ctx.beginPath();
      ctx.moveTo(cx - 6, y + dy);
      ctx.lineTo(cx + 6, y + dy);
      ctx.stroke();
    }
  }
  ctx.restore();
}
