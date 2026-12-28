/**
 * Conservative vertical alignment of consecutive overlapping tiles.
 *
 * Full-page tiles are placed from the actual `scrollY`, which is exact for
 * static pages. Scrolling a dynamic page can still shift content slightly
 * between captures (lazy layout, async fonts, virtualised rows). This module
 * estimates a small vertical correction from the shared overlap band and
 * refuses to apply it unless the match is clearly better than no correction
 * and the content has enough contrast to be trustworthy.
 *
 * Repetitive text — such as Splunk log rows — deliberately fails the contrast
 * and improvement gates, so `scrollY` stays authoritative there instead of
 * letting correlation lock onto the wrong row.
 */

/** Largest correction in device pixels (±8 ≈ 4 CSS px at 2× DPR). */
export const ALIGN_MAX_CORRECTION_PX = 8;
/** Best error must beat the zero-correction error by at least this fraction. */
export const ALIGN_MIN_IMPROVEMENT = 0.35;
/** Minimum absolute gain in mean luminance error before correcting. */
export const ALIGN_MIN_GAIN = 0.5;
/** Minimum row-to-row contrast (0..255 luminance) for a reliable match. */
export const ALIGN_MIN_CONTRAST = 6;
/** Best mean error must stay below this fraction of the reference contrast. */
export const ALIGN_MAX_ERROR_RATIO = 0.25;
/** Fewest comparable rows needed to judge the overlap. */
export const ALIGN_MIN_COMPARE_ROWS = 8;

/**
 * One mean brightness value per row, sampled over `columns` evenly spaced
 * columns. Uses the max RGB channel so coloured bars (red, blue, green) all
 * register as bright against dark content, regardless of hue. Cheap to compute
 * from an `ImageData` buffer and robust to small horizontal differences.
 */
export function rowSignature(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  columns = 32,
): number[] {
  const cols = Math.max(1, Math.min(columns, width));
  const xs: number[] = [];
  for (let i = 0; i < cols; i++)
    xs.push(Math.min(width - 1, Math.floor(((i + 0.5) * width) / cols)));
  const out = new Array<number>(height);
  for (let y = 0; y < height; y++) {
    const row = y * width * 4;
    let sum = 0;
    for (const x of xs) {
      const i = row + x * 4;
      sum += Math.max(pixels[i], pixels[i + 1], pixels[i + 2]);
    }
    out[y] = sum / cols;
  }
  return out;
}

export interface AlignmentResult {
  /** Device-pixel adjustment to add to the lower tile's `y` (0 = keep scrollY). */
  offset: number;
  /** 0..1, for diagnostics/tests; 0 when the correction was rejected. */
  confidence: number;
}

/**
 * Find the vertical offset that best aligns `lower`'s top rows with `upper`'s
 * bottom rows, given `overlap` shared device pixels.
 *
 * Returns 0 unless the best candidate is clearly better than offset 0 and the
 * compared rows are textured enough to trust.
 */
export function bestSeamOffset(
  upper: readonly number[],
  lower: readonly number[],
  overlap: number,
  maxCorrection = ALIGN_MAX_CORRECTION_PX,
): AlignmentResult {
  const zero: AlignmentResult = { offset: 0, confidence: 0 };
  const margin = Math.max(0, Math.min(maxCorrection, Math.floor(overlap / 3)));
  const compare = overlap - 2 * margin;
  if (compare < ALIGN_MIN_COMPARE_ROWS || upper.length < overlap || lower.length < overlap)
    return zero;

  const base = upper.length - overlap;
  let sum = 0;
  let sumSq = 0;
  for (let r = margin; r < overlap - margin; r++) {
    const v = upper[base + r];
    sum += v;
    sumSq += v * v;
  }
  const n = compare;
  const mean = sum / n;
  const contrast = Math.sqrt(Math.max(0, sumSq / n - mean * mean));
  if (contrast < ALIGN_MIN_CONTRAST) return zero;

  const errorAt = (offset: number): number => {
    let err = 0;
    for (let r = margin; r < overlap - margin; r++) {
      err += Math.abs(lower[r] - upper[base + r + offset]);
    }
    return err / n;
  };
  const zeroError = errorAt(0);
  let bestOffset = 0;
  let bestError = zeroError;
  for (let offset = -margin; offset <= margin; offset++) {
    const err = errorAt(offset);
    if (err < bestError - 1e-6) {
      bestError = err;
      bestOffset = offset;
    }
  }
  if (
    bestOffset === 0 ||
    zeroError - bestError < ALIGN_MIN_GAIN ||
    bestError > zeroError * (1 - ALIGN_MIN_IMPROVEMENT) ||
    bestError > contrast * ALIGN_MAX_ERROR_RATIO
  )
    return zero;
  return { offset: bestOffset, confidence: Math.max(0, Math.min(1, 1 - bestError / contrast)) };
}
