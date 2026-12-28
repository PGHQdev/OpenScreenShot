import { describe, expect, it } from 'vitest';
import {
  hasSeamAdjustment,
  normalizeSeams,
  seamAtY,
  seamDrawRuns,
  seamShifts,
  type SeamAdjustment,
} from '../../src/editor/seams';
import type { SeamStrip } from '../../src/shared/types';

const strip: SeamStrip = { y: 100, h: 40, upperDataUrl: 'data:image/png;base64,upper' };

function seam(shift: number): SeamAdjustment {
  return { ...strip, shift };
}

describe('normalizeSeams', () => {
  it('clamps shifts into the overlap band and drops out-of-image seams', () => {
    expect(normalizeSeams([strip], [{ ...strip, shift: 999 }], 200)[0].shift).toBe(40);
    expect(normalizeSeams([strip], [{ ...strip, shift: -5 }], 200)[0].shift).toBe(0);
    expect(normalizeSeams([{ ...strip, y: 250 }], [], 200)).toEqual([]);
  });
});

describe('seamAtY', () => {
  it('hits the moved seam position, not the nominal one', () => {
    const seams = [seam(20)];
    expect(seamAtY(seams, 120, 6)).toBe(0);
    expect(seamAtY(seams, 100, 6)).toBe(-1);
  });
});

describe('seamDrawRuns', () => {
  it('keeps the unshifted stitch intact', () => {
    expect(seamDrawRuns([], [seam(0)], 200)).toEqual([{ sy: 0, h: 200, dy: 0 }]);
  });

  it('reads rows above the shifted seam from the upper strip', () => {
    expect(seamDrawRuns([], [seam(15)], 200)).toEqual([
      { sy: 0, h: 100, dy: 0 },
      { sy: 100, h: 15, dy: 100, strip: 0, stripSy: 0 },
      { sy: 115, h: 85, dy: 115 },
    ]);
  });

  it('composes with cut bands, keeping the composed height unchanged', () => {
    const runs = seamDrawRuns([{ y: 50, h: 20 }], [seam(15)], 200);
    expect(runs.reduce((sum, r) => sum + r.h, 0)).toBe(180);
    expect(runs.find((r) => r.strip === 0)).toMatchObject({ sy: 100, h: 15, dy: 80 });
  });
});

describe('seamShifts / hasSeamAdjustment', () => {
  it('serialises only moved seams without their data URLs', () => {
    expect(seamShifts([seam(0), seam(12)] as SeamAdjustment[])).toEqual([
      { y: 100, h: 40, shift: 12 },
    ]);
    expect(hasSeamAdjustment([seam(0)])).toBe(false);
    expect(hasSeamAdjustment([seam(12)])).toBe(true);
  });
});
