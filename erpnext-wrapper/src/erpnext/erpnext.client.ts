import { ConflictException, HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import type { Env } from '../config/env.schema.js';
import { callContext, type ErpConnection } from '../connections/connection.context.js';
import { ConnectionStore } from '../connections/connection.store.js';

/**
 * The ONLY place that knows ERPNext URLs and the ERPNext auth header (ADR-001).
 * Feature modules call this client; they never use fetch directly.
 */
@Injectable()
export class ErpNextClient {
  private readonly logger = new Logger(ErpNextClient.name);

  constructor(
    private readonly config: ConfigService<Env, true>,
    @Optional() private readonly connections?: ConnectionStore,
  ) {}

  /**
   * The site this call goes to: a connection being tried, else the company's own site, else (only for
   * companies registered before own sites existed, and for calls with no company) the default site.
   */
  private async connection(): Promise<ErpConnection> {
    const ctx = callContext.getStore();
    if (ctx?.override) return ctx.override;
    if (ctx?.tenantId && this.connections) {
      const own = await this.connections.forTenant(ctx.tenantId);
      if (own) return own;
      if (!(await this.connections.usesSharedDefault(ctx.tenantId)))
        throw new WrapperError(
          ErrorCode.ENGINE_UNAVAILABLE,
          'This company has no accounting connection yet. Add its ERPNext address and key first.',
          HttpStatus.SERVICE_UNAVAILABLE,
        );
    }
    return {
      baseUrl: this.config.get('ERPNEXT_BASE_URL', { infer: true }).replace(/\/+$/, ''),
      siteName: this.config.get('ERPNEXT_SITE_NAME', { infer: true }),
      apiKey: this.config.get('ERPNEXT_API_KEY', { infer: true }),
      apiSecret: this.config.get('ERPNEXT_API_SECRET', { infer: true }),
    };
  }

  /** Unauthenticated liveness check: GET /api/method/ping → { message: "pong" }. */
  async ping(): Promise<boolean> {
    const body = await this.request<{ message?: string }>('GET', '/api/method/ping', {
      auth: false,
    });
    return body.message === 'pong';
  }

  /** Authenticated read: which ERPNext user the API key belongs to. Proves the credentials work. */
  async getLoggedUser(): Promise<string> {
    const body = await this.request<{ message: string }>(
      'GET',
      '/api/method/frappe.auth.get_logged_user',
    );
    return body.message;
  }

  /** One document by name, or null if it does not exist. */
  async getDoc<T>(doctype: string, name: string): Promise<T | null> {
    try {
      const body = await this.request<{ data: T }>(
        'GET',
        `/api/resource/${enc(doctype)}/${enc(name)}`,
      );
      return body.data;
    } catch (e) {
      if (e instanceof WrapperError && e.code === ErrorCode.NOT_FOUND) return null;
      throw e;
    }
  }

  async listDocs<T>(
    doctype: string,
    opts: {
      filters?: unknown[];
      fields?: string[];
      limit?: number;
      start?: number;
      orderBy?: string;
    } = {},
  ): Promise<T[]> {
    const q = new URLSearchParams();
    if (opts.filters) q.set('filters', JSON.stringify(opts.filters));
    q.set('fields', JSON.stringify(opts.fields ?? ['name']));
    q.set('limit_page_length', String(opts.limit ?? 20));
    if (opts.start) q.set('limit_start', String(opts.start));
    if (opts.orderBy) q.set('order_by', opts.orderBy);
    const body = await this.request<{ data: T[] }>(
      'GET',
      `/api/resource/${enc(doctype)}?${q.toString()}`,
    );
    return body.data;
  }

  async insertDoc<T>(doctype: string, doc: Record<string, unknown>): Promise<T> {
    const body = await this.request<{ data: T }>('POST', `/api/resource/${enc(doctype)}`, {
      body: doc,
    });
    return body.data;
  }

  async updateDoc<T>(doctype: string, name: string, patch: Record<string, unknown>): Promise<T> {
    const body = await this.request<{ data: T }>(
      'PUT',
      `/api/resource/${enc(doctype)}/${enc(name)}`,
      { body: patch },
    );
    return body.data;
  }

  /**
   * Removes a draft for good. Already gone counts as done. A document that was posted is refused:
   * posted documents are cancelled, never deleted.
   */
  async deleteDraft(doctype: string, name: string): Promise<void> {
    const cur = await this.getDoc<{ name: string; docstatus?: 0 | 1 | 2 }>(doctype, name);
    if (!cur) return;
    if ((cur.docstatus ?? 0) !== 0) {
      throw new ConflictException(`${doctype} ${name} is already posted in accounting, so it cannot be deleted`);
    }
    await this.deleteDoc(doctype, name);
  }

  /** Deletes a draft document (docstatus 0). Submitted documents are cancelled, never deleted. */
  async deleteDoc(doctype: string, name: string): Promise<void> {
    await this.request('DELETE', `/api/resource/${enc(doctype)}/${enc(name)}`);
  }

  /**
   * True once ERPNext's first-time setup (the "setup wizard") has run for the erpnext app.
   * Until then ERPNext has no basic masters (warehouse types, UOMs, groups) and no Company can be made.
   */
  async isSetupComplete(): Promise<boolean> {
    // "Installed Application" is a child table (not listable over REST); read its parent single doc.
    const doc = await this.getDoc<{
      installed_applications?: { app_name: string; is_setup_complete: number }[];
    }>('Installed Applications', 'Installed Applications');
    return (
      doc?.installed_applications?.find((a) => a.app_name === 'erpnext')?.is_setup_complete === 1
    );
  }

  /**
   * Runs ERPNext's first-time setup once (frappe setup_complete): basic masters, System Settings,
   * Fiscal Year, the Company with its chart of accounts, defaults, and India Compliance's setup
   * (GST tax templates, audit trail). ERPNext returns ok without doing anything if setup already ran,
   * and rolls everything back if a step fails.
   */
  async completeSetupWizard(args: Record<string, unknown>): Promise<void> {
    await this.request(
      'POST',
      '/api/method/frappe.desk.page.setup_wizard.setup_wizard.setup_complete',
      {
        body: { args },
        timeoutMs: this.config.get('ERPNEXT_SETUP_TIMEOUT_MS', { infer: true }),
      },
    );
  }

  /**
   * Renames a ledger the way ERPNext's own "Update Account Name / Number" does (keeps the " - ABBR"
   * suffix and every entry pointing at it). Returns the new ledger name.
   */
  async renameAccount(name: string, accountName: string): Promise<string> {
    const body = await this.request<{ message: string }>(
      'POST',
      '/api/method/erpnext.accounts.doctype.account.account.update_account_number',
      { body: { name, account_name: accountName } },
    );
    return body.message;
  }

  /** Runs a whitelisted method of one document, e.g. an account's "convert to group". */
  async runDocMethod(doctype: string, name: string, method: string): Promise<void> {
    await this.request(
      'POST',
      `/api/resource/${enc(doctype)}/${enc(name)}?run_method=${enc(method)}`,
    );
  }

  /**
   * Runs a method of a document that is not saved, such as ERPNext's "Payment Reconciliation" tool,
   * and returns the document as the method left it.
   */
  async runOnUnsavedDoc<T>(doc: object, method: string, args?: object): Promise<T> {
    const body = await this.request<{ docs: T[] }>('POST', '/api/method/run_doc_method', {
      body: { docs: JSON.stringify(doc), method, ...(args ? { args: JSON.stringify(args) } : {}) },
    });
    return body.docs[0]!;
  }

  /** Frappe rename: every link to the old name is updated to the new one. */
  async renameDoc(doctype: string, oldName: string, newName: string): Promise<string> {
    const body = await this.request<{ message: string }>(
      'POST',
      '/api/method/frappe.client.rename_doc',
      { body: { doctype, old_name: oldName, new_name: newName, merge: 0 } },
    );
    return body.message;
  }

  /** Uploads a public file to Frappe's File store (REQ-MST-008) and returns its `/files/...` URL. */
  async uploadFile(opts: {
    fileName: string;
    mimeType: string;
    contentBase64: string;
    doctype?: string;
    docname?: string;
  }): Promise<string> {
    const conn = await this.connection();
    const base = conn.baseUrl.replace(/\/+$/, '');
    const key = conn.apiKey;
    const secret = conn.apiSecret;
    if (!key || !secret) {
      throw new WrapperError(
        ErrorCode.ENGINE_UNAVAILABLE,
        'ERPNext credentials are not configured',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    const bytes = Buffer.from(opts.contentBase64, 'base64');
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: opts.mimeType }), opts.fileName);
    form.append('is_private', '0');
    if (opts.doctype) form.append('doctype', opts.doctype);
    if (opts.docname) form.append('docname', opts.docname);

    const started = Date.now();
    let res: Response;
    try {
      res = await fetch(`${base}/api/method/upload_file`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'X-Frappe-Site-Name': conn.siteName,
          Authorization: `token ${key}:${secret}`,
        },
        redirect: 'manual',
        body: form,
        signal: AbortSignal.timeout(this.config.get('ERPNEXT_TIMEOUT_MS', { infer: true })),
      });
    } catch (err) {
      const timedOut = (err as Error).name === 'TimeoutError';
      this.logger.warn(`ERPNext POST /api/method/upload_file failed: ${(err as Error).name}`);
      throw new WrapperError(
        timedOut ? ErrorCode.TIMEOUT : ErrorCode.ENGINE_UNAVAILABLE,
        timedOut ? 'ERPNext did not respond in time' : 'ERPNext is unreachable',
        timedOut ? HttpStatus.GATEWAY_TIMEOUT : HttpStatus.BAD_GATEWAY,
        true,
      );
    }
    this.logger.log(`ERPNext POST /api/method/upload_file -> ${res.status} in ${Date.now() - started}ms`);
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      this.logger.warn(`ERPNext upload_file error ${res.status}: ${summariseErpNextError(detail)}`);
      throw mapErpNextError(res.status, detail);
    }
    const body = (await res.json()) as { message?: { file_url?: string } };
    if (!body.message?.file_url) throw new Error('ERPNext upload_file returned no file_url');
    return body.message.file_url;
  }

  async runReport(
    reportName: string,
    filters: Record<string, unknown>,
  ): Promise<{ columns: unknown[]; result: unknown[] }> {
    const res = await this.request<{
      message?: { columns?: unknown[]; result?: unknown[] };
    }>('POST', '/api/method/frappe.desk.query_report.run', {
      body: { report_name: reportName, filters, ignore_prepared_report: 1 },
    });
    return {
      columns: res.message?.columns ?? [],
      result: res.message?.result ?? [],
    };
  }

  /** A document as ERPNext prints it (its print format and letter head). */
  async downloadPdf(
    doctype: string,
    name: string,
    format: string,
    letterhead?: string,
  ): Promise<Buffer> {
    const conn = await this.connection();
    const { apiKey: key, apiSecret: secret } = conn;
    if (!key || !secret) {
      throw new WrapperError(
        ErrorCode.ENGINE_UNAVAILABLE,
        'ERPNext credentials are not configured',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    const query = new URLSearchParams({ doctype, name, format, ...(letterhead ? { letterhead } : {}) });
    const path = '/api/method/frappe.utils.print_format.download_pdf';
    let res: Response;
    try {
      res = await fetch(`${conn.baseUrl.replace(/\/+$/, '')}${path}?${query.toString()}`, {
        headers: {
          'X-Frappe-Site-Name': conn.siteName,
          Authorization: `token ${key}:${secret}`,
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(this.config.get('ERPNEXT_TIMEOUT_MS', { infer: true })),
      });
    } catch (err) {
      const timedOut = (err as Error).name === 'TimeoutError';
      this.logger.warn(`ERPNext GET ${path} failed: ${(err as Error).name}`);
      throw new WrapperError(
        timedOut ? ErrorCode.TIMEOUT : ErrorCode.ENGINE_UNAVAILABLE,
        timedOut ? 'ERPNext did not respond in time' : 'ERPNext is unreachable',
        timedOut ? HttpStatus.GATEWAY_TIMEOUT : HttpStatus.BAD_GATEWAY,
        true,
      );
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      this.logger.warn(`ERPNext ${path} error ${res.status}: ${summariseErpNextError(detail)}`);
      throw mapErpNextError(res.status, detail);
    }
    return Buffer.from(await res.arrayBuffer());
  }

  async request<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    opts: { auth?: boolean; body?: unknown; timeoutMs?: number } = {},
  ): Promise<T> {
    const conn = await this.connection();
    const base = conn.baseUrl.replace(/\/+$/, '');
    const headers: Record<string, string> = {
      Accept: 'application/json',
      // Frappe picks the site from this header when several sites share one server.
      'X-Frappe-Site-Name': conn.siteName,
    };
    if (opts.auth !== false) {
      const key = conn.apiKey;
      const secret = conn.apiSecret;
      if (!key || !secret) {
        throw new WrapperError(
          ErrorCode.ENGINE_UNAVAILABLE,
          'ERPNext credentials are not configured',
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
      headers.Authorization = `token ${key}:${secret}`;
    }
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';

    const started = Date.now();
    let res: Response;
    try {
      res = await fetch(`${base}${path}`, {
        method,
        headers,
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
        redirect: 'manual',
        signal: AbortSignal.timeout(
          opts.timeoutMs ?? this.config.get('ERPNEXT_TIMEOUT_MS', { infer: true }),
        ),
      });
    } catch (err) {
      const timedOut = (err as Error).name === 'TimeoutError';
      this.logger.warn(`ERPNext ${method} ${path} failed: ${(err as Error).name}`);
      throw new WrapperError(
        timedOut ? ErrorCode.TIMEOUT : ErrorCode.ENGINE_UNAVAILABLE,
        timedOut ? 'ERPNext did not respond in time' : 'ERPNext is unreachable',
        timedOut ? HttpStatus.GATEWAY_TIMEOUT : HttpStatus.BAD_GATEWAY,
        true,
      );
    }
    this.logger.log(`ERPNext ${method} ${path} -> ${res.status} in ${Date.now() - started}ms`);

    if (!res.ok) {
      // ERPNext's message is logged here for operators but never returned to callers.
      const detail = await res.text().catch(() => '');
      this.logger.warn(
        `ERPNext ${method} ${path} error ${res.status}: ${summariseErpNextError(detail)}`,
      );
      throw mapErpNextError(res.status, detail);
    }
    return (await res.json()) as T;
  }
}

function enc(part: string): string {
  return encodeURIComponent(part);
}

/** Short, single-line summary of an ERPNext error body (exception type + first message), for logs only. */
export function summariseErpNextError(body: string): string {
  try {
    const j = JSON.parse(body) as {
      exc_type?: string;
      _server_messages?: string;
      message?: string;
    };
    let msg = '';
    if (j._server_messages) {
      const list = JSON.parse(j._server_messages) as string[];
      const first = list[0] ? (JSON.parse(list[0]) as { message?: string }).message : '';
      msg = first ?? '';
    }
    return `${j.exc_type ?? 'error'}: ${(msg || j.message || '')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .slice(0, 300)}`;
  } catch {
    return body.replace(/\s+/g, ' ').slice(0, 200);
  }
}

/**
 * Reasons ERPNext gives that a person can act on, in plain words. ERPNext's own text is never
 * passed through: only these fixed sentences, or a general one.
 */
const KNOWN_REASONS: [RegExp, string][] = [
  [
    /Reference No and Reference Date is mandatory/i,
    'A bank, cheque or UPI payment needs a reference number and its date.',
  ],
  [
    /(postal code|pin ?code)/i,
    'The PIN code does not belong to the state chosen in the address. Correct the PIN code or the state.',
  ],
  [/GSTIN/i, 'The GSTIN was not accepted. Check it against the registration certificate and the state.'],
  [/\bPAN\b/, 'The PAN was not accepted. Check it against the PAN card.'],
];

export function plainErpNextReason(detail: string): string {
  const text = summariseErpNextError(detail);
  return (
    KNOWN_REASONS.find(([re]) => re.test(text))?.[1] ??
    'The accounting side did not accept this document.'
  );
}

/** ERPNext does not let a customer and a customer group share a name. */
function conflictReason(detail: string): string {
  return /exists with the same name/i.test(summariseErpNextError(detail))
    ? 'A customer and a customer group cannot have the same name. Use a different name.'
    : 'Accounting engine reported a conflict';
}

/** Maps ERPNext HTTP failures to our codes. ERPNext's own message body is never passed through. */
export function mapErpNextError(status: number, detail = ''): WrapperError {
  if (status === 401) {
    return new WrapperError(
      ErrorCode.ENGINE_UNAVAILABLE,
      'ERPNext rejected the integration credentials',
      HttpStatus.BAD_GATEWAY,
    );
  }
  if (status === 403) {
    // Credentials are fine, but the integration user may not do this: retrying won't help.
    return new WrapperError(
      ErrorCode.ENGINE_PERMISSION_DENIED,
      'ERPNext does not allow the integration user to do this',
      HttpStatus.BAD_GATEWAY,
    );
  }
  if (status === 404)
    return new WrapperError(
      ErrorCode.NOT_FOUND,
      'Not found in accounting engine',
      HttpStatus.NOT_FOUND,
    );
  if (status === 409)
    return new WrapperError(
      ErrorCode.CONFLICT_STATE,
      conflictReason(detail),
      HttpStatus.CONFLICT,
    );
  if (status === 417 || status === 400 || status === 422) {
    return new WrapperError(
      ErrorCode.ENGINE_VALIDATION_ERROR,
      plainErpNextReason(detail),
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }
  const retryable = status === 502 || status === 503 || status === 504;
  return new WrapperError(
    ErrorCode.ENGINE_UNAVAILABLE,
    'Accounting engine error',
    HttpStatus.BAD_GATEWAY,
    retryable,
  );
}
