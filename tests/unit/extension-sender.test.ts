import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isExtensionPage,
  isExtensionSender,
  isOffscreenDocument,
} from '../../src/background/sender';

afterEach(() => {
  vi.unstubAllGlobals();
});

function chrome(id = 'ext') {
  vi.stubGlobal('chrome', {
    runtime: {
      id,
      getURL: (path: string) => `chrome-extension://${id}/${path}`,
    },
  });
}

describe('extension message senders', () => {
  it('accepts only this extension', () => {
    chrome();
    expect(isExtensionSender({ id: 'ext' })).toBe(true);
    expect(isExtensionSender({ id: 'other' })).toBe(false);
    expect(isExtensionSender(undefined)).toBe(false);
  });

  it('accepts recorder controls only from extension pages', () => {
    chrome();
    expect(
      isExtensionPage({ id: 'ext', url: 'chrome-extension://ext/src/control/index.html' }),
    ).toBe(true);
    expect(isExtensionPage({ id: 'ext', url: 'https://example.com/' })).toBe(false);
    expect(isExtensionPage({ id: 'ext' })).toBe(false);
  });

  it('accepts engine messages only from the offscreen document', () => {
    chrome();
    expect(
      isOffscreenDocument({ id: 'ext', url: 'chrome-extension://ext/src/offscreen/index.html' }),
    ).toBe(true);
    expect(
      isOffscreenDocument({ id: 'ext', url: 'chrome-extension://ext/src/popup/index.html' }),
    ).toBe(false);
  });
});
