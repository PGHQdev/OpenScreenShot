import { expect, it } from 'vitest';
// @ts-expect-error -- plain JS Worker entry, no types of its own
import worker from '../../site-worker.js';

it.each([
  ['/capture', 'https://openscreenshot.app/api'],
  ['/capture/docs?x=1', 'https://openscreenshot.app/api/docs?x=1'],
  ['/capture/v1/screenshot', 'https://api.openscreenshot.app/v1/screenshot'],
  ['/capture/auth.md', 'https://api.openscreenshot.app/auth.md'],
  ['/capture/mcp', 'https://api.openscreenshot.app/mcp'],
])('sends the old address %s to %s', async (from, to) => {
  const res: Response = await worker.fetch(new Request(`https://openscreenshot.app${from}`), {});
  expect([res.status, res.headers.get('location')]).toEqual([308, to]);
});
