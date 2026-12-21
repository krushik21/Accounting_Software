/**
 * What went wrong when a document, party or setting could not be sent to accounting, in words a
 * person can act on. The server stores a short code and text; neither is shown as it is.
 */
export function plainSyncError(raw: string | null | undefined): string {
  if (!raw) return '';
  const text = raw.replace(/^[A-Z][A-Z0-9_]+:\s*/, '').trim();
  const rules: [RegExp, string][] = [
    [
      /rejected the request|did not accept/i,
      'Accounting did not accept this. Check the details, then press Retry.',
    ],
    [
      /unreachable|did not respond in time|unavailable/i,
      'Accounting could not be reached. It will be tried again; you can also press Retry.',
    ],
    [/worker stopped/i, 'Sending was interrupted. It will be tried again.'],
    [/^unexpected error/i, 'Something unexpected went wrong while sending. Press Retry.'],
    [
      /does not allow the integration user|credentials/i,
      'Accounting refused the connection. Ask your administrator.',
    ],
  ];
  const hit = rules.find(([re]) => re.test(text));
  return (hit ? hit[1] : text)
    .replace(/accounting engine/gi, 'accounting')
    .replace(/\bengine\b/gi, 'accounting');
}
