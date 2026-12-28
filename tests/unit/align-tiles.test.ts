import { describe, expect, it } from 'vitest';
import {
  ALIGN_MAX_CORRECTION_PX,
  bestSeamOffset,
  rowSignature,
} from '../../src/shared/align-tiles';

function constantSig(rows: number, value: number): number[] {
  return new Array<number>(rows).fill(value);
}

describe('rowSignature', () => {
  it('averages luminance per row over sampled columns', () => {
    const pixels = new Uint8ClampedArray([
      255,
      0,
      0,
      255,
      0,
      0,
      255,
      255, // row 0: red, white
      0,
      0,
      0,
      255,
      0,
      0,
      0,
      255, // row 1: black, black
    ]);
    const sig = rowSignature(pixels, 2, 2, 2);
    expect(sig[0]).toBeCloseTo((255 + 255) / 2, 1);
    expect(sig[1]).toBe(0);
  });
});

describe('bestSeamOffset', () => {
  const height = 100;
  const overlap = 30;
  // A textured pattern whose rows are distinct, so correlations are unambiguous.
  const pattern = (rows: number) => Array.from({ length: rows }, (_, i) => (i * 37) % 120);

  it('returns 0 when the two tiles already agree', () => {
    const upper = pattern(height);
    const base = height - overlap;
    const lower = Array.from({ length: height }, (_, r) => (r < overlap ? upper[base + r] : 0));
    expect(bestSeamOffset(upper, lower, overlap)).toEqual({ offset: 0, confidence: 0 });
  });

  it('recovers a small vertical correction when the lower tile landed late', () => {
    const upper = pattern(height);
    const offset = 4;
    // lower[r] should match upper[base + r + offset]
    const base = height - overlap;
    const lower = Array.from({ length: height }, (_, r) =>
      r < overlap ? upper[base + r + offset] : 0,
    );
    const result = bestSeamOffset(upper, lower, overlap);
    expect(result.offset).toBe(offset);
    expect(result.confidence).toBeGreaterThan(0);
  });

  it('refuses to correct uniform or repetitive overlaps', () => {
    expect(bestSeamOffset(constantSig(height, 128), constantSig(height, 128), overlap).offset).toBe(
      0,
    );
    // Repeating log-like rows: every shift looks equally plausible.
    const repeating = Array.from({ length: height }, (_, i) => (i % 5) * 20);
    expect(bestSeamOffset(repeating, repeating, overlap).offset).toBe(0);
  });

  it('does not correct shifts beyond the search window', () => {
    const upper = pattern(height);
    const base = height - overlap;
    const lower = Array.from({ length: height }, (_, r) =>
      r < overlap ? upper[base + r + ALIGN_MAX_CORRECTION_PX + 6] : 0,
    );
    // Far outside the search window: no candidate wins cleanly, so keep scrollY.
    expect(bestSeamOffset(upper, lower, overlap).offset).toBe(0);
  });

  it('needs enough comparable rows to judge', () => {
    const sig = pattern(height);
    expect(bestSeamOffset(sig, sig, 4).offset).toBe(0);
  });
});
