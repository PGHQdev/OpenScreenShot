import { describe, expect, it } from 'vitest';
import { captureErrorBody, pageAddressForReport } from '../../src/shared/report';

describe('capture error reports', () => {
  it('drops the query string, fragment, and credentials', () => {
    expect(
      pageAddressForReport('https://user:secret@intranet.example/docs/a?token=abc#section'),
    ).toBe('https://intranet.example/docs/a');
  });

  it('omits the page address and title unless the user includes them', () => {
    const base = {
      code: 'unknown',
      message: 'failed',
      detail: 'more',
      version: '2.5.2',
      locale: 'en',
      url: 'https://example.com/a?token=1',
      title: 'Secret title',
    };
    expect(captureErrorBody({ ...base, includePage: false })).toMatchObject({ url: '', title: '' });
    expect(captureErrorBody({ ...base, includePage: true })).toMatchObject({
      url: 'https://example.com/a',
      title: 'Secret title',
    });
  });

  it('does not turn a browser-internal address into a report field', () => {
    expect(pageAddressForReport('chrome://settings')).toBe('');
    expect(pageAddressForReport('not a url')).toBe('');
  });
});
