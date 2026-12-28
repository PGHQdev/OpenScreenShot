import { describe, expect, it } from 'vitest';
import {
  cropTile,
  stitchTiles,
  stitchTilesWithSeams,
  type BitmapLike,
  type ComposeDeps,
} from '../../src/shared/compose-capture';

function fakeDeps(draws: unknown[][]): ComposeDeps {
  const bitmap = (width: number, height: number): BitmapLike => ({
    width,
    height,
    close() {},
  });
  return {
    async decode(dataUrl: string) {
      const [width, height] = dataUrl.split('x').map(Number);
      return bitmap(width, height);
    },
    createSurface() {
      return {
        getContext() {
          return {
            drawImage(_image: BitmapLike, ...args: number[]) {
              draws.push(args);
            },
          };
        },
        async convertToBlob() {
          return new Blob(['png'], { type: 'image/png' });
        },
      };
    },
  };
}

describe('extension-side compositing', () => {
  it('crops a tile to the selected rectangle', async () => {
    const draws: unknown[][] = [];
    const url = await cropTile('20x10', 4, 5, 6, 7, fakeDeps(draws));
    expect(url.startsWith('data:image/png;base64,')).toBe(true);
    expect(draws).toEqual([[4, 5, 6, 7, 0, 0, 6, 7]]);
  });

  it('places full-page tiles at their vertical offset and crops the gutter', async () => {
    const draws: unknown[][] = [];
    await stitchTiles(
      [
        { dataUrl: '100x80', y: 0 },
        { dataUrl: '100x80', y: 70 },
      ],
      90,
      150,
      { x: 2, y: 0, w: 90, h: 80 },
      fakeDeps(draws),
    );
    expect(draws).toEqual([
      [2, 0, 90, 80, 0, 0, 90, 80],
      [2, 0, 90, 80, 0, 70, 90, 80],
    ]);
  });

  it('exports the upper tile copy of each overlapping seam', async () => {
    const draws: unknown[][] = [];
    const result = await stitchTilesWithSeams(
      [
        { dataUrl: '100x80', y: 0 },
        { dataUrl: '100x80', y: 60 },
      ],
      100,
      140,
      { x: 0, y: 0, w: 100, h: 80 },
      60,
      fakeDeps(draws),
    );
    expect(draws[0]).toEqual([0, 0, 100, 80, 0, 0, 100, 80]);
    expect(draws[1]).toEqual([0, 0, 100, 80, 0, 60, 100, 80]);
    expect(draws[2]).toEqual([0, 60, 100, 20, 0, 0, 100, 20]);
    expect(result.seams).toHaveLength(1);
    expect(result.seams[0]).toMatchObject({ y: 60, h: 20 });
    expect(result.seams[0].upperDataUrl.startsWith('data:image/png;base64,')).toBe(true);
    expect(result.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
  });
});
