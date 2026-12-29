import { describe, expect, it } from 'vitest';
import { classifyCaptureFailure } from '../../src/shared/capture-error';

describe('classifyCaptureFailure', () => {
  // Every string is one a browser returned in a user's report.
  it.each([
    ['Blocked', 'site-blocked'],
    ['This page cannot be scripted due to an ExtensionsSettings policy.', 'policy-blocked'],
    ['The extensions gallery cannot be scripted.', 'protected-page'],
    ["Either the '<all_urls>' or 'activeTab' permission is required.", 'access-lost'],
    [
      'Cannot access contents of the page. Extension manifest must request permission to access the respective host.',
      'access-lost',
    ],
    ['Missing host permission for the tab', 'access-lost'],
    ['Frame with ID 0 was removed.', 'access-lost'],
    ['No tab with id: 1341385358', 'access-lost'],
    ['The source tab is no longer active', 'access-lost'],
    ['Failed to capture tab: image readback failed', 'unknown'],
    ['Blocked by something else', 'unknown'],
  ])('%s -> %s', (detail, code) => {
    expect(classifyCaptureFailure(detail).code).toBe(code);
  });
});
