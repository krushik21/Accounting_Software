import { AsyncLocalStorage } from 'node:async_hooks';

/** Which ERPNext site a call goes to. */
export interface ErpConnection {
  baseUrl: string;
  siteName: string;
  apiKey: string;
  apiSecret: string;
}

export interface CallContext {
  /** The company this request is for (from the signed service token). */
  tenantId?: string;
  /** A connection being tried before it is saved. */
  override?: ErpConnection;
}

export const callContext = new AsyncLocalStorage<CallContext>();

/** Runs `fn` so that every ERPNext call inside it uses this connection. */
export function withConnection<T>(conn: ErpConnection, fn: () => Promise<T>): Promise<T> {
  return callContext.run({ ...callContext.getStore(), override: conn }, fn);
}
