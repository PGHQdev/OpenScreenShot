import type { CaptureErrorCode } from './types';

/** Thrown when the user leaves the tab that a capture started on. */
export const SOURCE_TAB_INACTIVE = 'The source tab is no longer active';

/**
 * Browsers report a refused page only as an English error string. Each pattern
 * is one that users' reports contained, mapped to a message they can act on.
 */
const FAILURES: ReadonlyArray<[RegExp, CaptureErrorCode, string]> = [
  // Chrome's whole error when the user turned extensions off for the site.
  [/^Blocked$/, 'site-blocked', 'errSiteBlocked'],
  [/ExtensionsSettings policy/i, 'policy-blocked', 'errPolicyBlocked'],
  [/extensions gallery cannot be scripted/i, 'protected-page', 'errProtectedPage'],
  [
    /'activeTab' permission is required|^Cannot access contents of |^Missing host permission|^Frame with ID \d+ was removed|^No tab with id/i,
    'access-lost',
    'errAccessLost',
  ],
  [new RegExp(`^${SOURCE_TAB_INACTIVE}$`), 'access-lost', 'errAccessLost'],
];

export function classifyCaptureFailure(detail: string): {
  code: CaptureErrorCode;
  messageKey: string;
} {
  const match = FAILURES.find(([pattern]) => pattern.test(detail));
  return match
    ? { code: match[1], messageKey: match[2] }
    : { code: 'unknown', messageKey: 'errUnknown' };
}
