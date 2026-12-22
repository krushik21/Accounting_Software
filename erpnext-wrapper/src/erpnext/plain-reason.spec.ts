import { describe, expect, it } from 'vitest';
import { mapErpNextError, plainErpNextReason } from './erpnext.client.js';

const body = (msg: string) =>
  JSON.stringify({
    exc_type: 'ValidationError',
    _server_messages: JSON.stringify([JSON.stringify({ message: msg })]),
  });

describe('plain reasons for ERPNext rejections', () => {
  it('says what a bank payment without a reference needs, in plain words', () => {
    const err = mapErpNextError(
      417,
      body('Reference No and Reference Date is mandatory for Bank transaction'),
    );
    expect(err.message).toBe(
      'A bank, cheque or UPI payment needs a reference number and its date.',
    );
  });

  it('never passes ERPNext text or the word "engine" through for an unknown reason', () => {
    const msg = plainErpNextReason(body('Row 3: some internal ERPNext detail'));
    expect(msg).toBe('The accounting side did not accept this document.');
    expect(msg).not.toMatch(/ERPNext|engine/i);
  });
});
