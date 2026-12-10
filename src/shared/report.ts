/** Page address included in an optional capture-error report. Query and fragment never leave. */
export function pageAddressForReport(raw: string): string {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return '';
  }
}

export function captureErrorBody(input: {
  code: string;
  message: string;
  detail: string;
  version: string;
  locale: string;
  url: string;
  title: string;
  includePage: boolean;
}): Record<string, string> {
  return {
    code: input.code,
    message: input.message,
    detail: input.detail,
    version: input.version,
    locale: input.locale,
    url: input.includePage ? pageAddressForReport(input.url) : '',
    title: input.includePage ? input.title : '',
  };
}
