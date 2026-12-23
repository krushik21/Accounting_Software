import { API_ENDPOINTS } from '@/services/api/api-endpoints';
import { ApiClientError } from '@/services/api/api-error';
import { browserApiClient, unwrapApiResponse } from '@/services/api/client/browser-api-client';
import type {
  Company,
  CompanyBankAccount,
  CreateBankAccountInput,
  ConnectionTestResult,
  CreateCompanyInput,
  ErpConnectionInput,
  SiteStatus,
  UpdateBankAccountInput,
  UpdateCompanyContactInput,
} from '../types/company.types';

function cleanOptionalFields<T extends UpdateCompanyContactInput>(input: T): T {
  return {
    ...input,
    addressLine2: input.addressLine2?.trim() || undefined,
    phone: input.phone?.trim() || undefined,
    email: input.email?.trim() || undefined,
  };
}

export const companyApi = {
  async getCurrent(): Promise<Company | null> {
    try {
      return await unwrapApiResponse<Company>(
        browserApiClient.get(API_ENDPOINTS.COMPANIES.CURRENT),
      );
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 404) {
        return null;
      }
      throw error;
    }
  },

  list(): Promise<Company[]> {
    return unwrapApiResponse<Company[]>(browserApiClient.get(API_ENDPOINTS.COMPANIES.BASE));
  },

  /** The company this browser works in, or null before one is chosen. */
  async selectedId(): Promise<string | null> {
    const res = await unwrapApiResponse<{ companyId: string | null }>(
      browserApiClient.get(API_ENDPOINTS.COMPANIES.SELECTED),
    );
    return res.companyId;
  },

  /** Work in this company from now on: later calls carry it to the backend. */
  async select(companyId: string): Promise<void> {
    await unwrapApiResponse(browserApiClient.post(API_ENDPOINTS.COMPANIES.SELECTED, { companyId }));
  },

  /** Forget the chosen company in this browser (after it was deleted). */
  async forgetSelected(): Promise<void> {
    await unwrapApiResponse(browserApiClient.delete(API_ENDPOINTS.COMPANIES.SELECTED));
  },

  /** Delete the chosen company. Refused while anything is saved in it; the name is typed to confirm. */
  deleteCurrent(confirmName: string): Promise<{ deleted: true; name: string }> {
    return unwrapApiResponse<{ deleted: true; name: string }>(
      browserApiClient.delete(API_ENDPOINTS.COMPANIES.CURRENT, { data: { confirmName } }),
    );
  },

  create(input: CreateCompanyInput): Promise<Company> {
    return unwrapApiResponse<Company>(
      browserApiClient.post(API_ENDPOINTS.COMPANIES.BASE, cleanOptionalFields(input)),
    );
  },

  updateContact(input: UpdateCompanyContactInput): Promise<Company> {
    return unwrapApiResponse<Company>(
      browserApiClient.patch(API_ENDPOINTS.COMPANIES.CURRENT, cleanOptionalFields(input)),
    );
  },

  testConnection(input: ErpConnectionInput): Promise<ConnectionTestResult> {
    return unwrapApiResponse<ConnectionTestResult>(
      browserApiClient.post(API_ENDPOINTS.COMPANIES.CONNECTION_TEST, input),
    );
  },

  /**
   * Saves the company's ERPNext address and key. The first time (a company that was saved without
   * them) this also starts its setup in accounting; later it only replaces the key.
   */
  saveConnection(input: ErpConnectionInput): Promise<Company> {
    return unwrapApiResponse<Company>(
      browserApiClient.put(API_ENDPOINTS.COMPANIES.CONNECTION, input),
    );
  },

  siteStatus(): Promise<SiteStatus> {
    return unwrapApiResponse<SiteStatus>(browserApiClient.get(API_ENDPOINTS.COMPANIES.SITE));
  },

  /**
   * Creates the company's ERPNext site; called again once it is ready, which saves its key and starts
   * setup. The key stays on the server.
   */
  createSite(): Promise<SiteStatus> {
    return unwrapApiResponse<SiteStatus>(
      // Making and checking the key takes longer than an ordinary request.
      browserApiClient.post(API_ENDPOINTS.COMPANIES.SITE, undefined, { timeout: 190_000 }),
    );
  },

  retrySync(): Promise<Company> {
    return unwrapApiResponse<Company>(browserApiClient.post(API_ENDPOINTS.COMPANIES.RETRY_SYNC));
  },

  listBankAccounts(): Promise<CompanyBankAccount[]> {
    return unwrapApiResponse<CompanyBankAccount[]>(
      browserApiClient.get(API_ENDPOINTS.MASTERS.BANK_ACCOUNTS),
    );
  },

  createBankAccount(input: CreateBankAccountInput): Promise<CompanyBankAccount> {
    return unwrapApiResponse<CompanyBankAccount>(
      browserApiClient.post(API_ENDPOINTS.MASTERS.BANK_ACCOUNTS, {
        ...input,
        branch: input.branch?.trim() || undefined,
      }),
    );
  },

  updateBankAccount(id: string, input: UpdateBankAccountInput): Promise<CompanyBankAccount> {
    return unwrapApiResponse<CompanyBankAccount>(
      browserApiClient.patch(API_ENDPOINTS.MASTERS.BANK_ACCOUNT_BY_ID(id), {
        ...input,
        branch: input.branch?.trim() || undefined,
      }),
    );
  },

  retryBankAccountSync(id: string): Promise<CompanyBankAccount> {
    return unwrapApiResponse<CompanyBankAccount>(
      browserApiClient.post(API_ENDPOINTS.MASTERS.BANK_ACCOUNT_RETRY_SYNC(id)),
    );
  },
};
