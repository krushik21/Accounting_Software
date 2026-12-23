import { API_ENDPOINTS } from '@/services/api/api-endpoints';
import { browserApiClient, unwrapApiResponse } from '@/services/api/client/browser-api-client';
import type {
  CompanySettings,
  CreateListEntryInput,
  CreatePaymentTermsInput,
  ImportDefaultsResult,
  MasterListEntry,
  MasterListType,
  PaymentTerms,
  ReadinessStatus,
  UpdateCompanySettingsInput,
  UpdateListEntryInput,
  UpdatePaymentTermsInput,
} from '../types/masters.types';

export const mastersApi = {
  getReadiness(): Promise<ReadinessStatus> {
    return unwrapApiResponse<ReadinessStatus>(
      browserApiClient.get(API_ENDPOINTS.MASTERS.READINESS),
    );
  },

  listPaymentTerms(): Promise<PaymentTerms[]> {
    return unwrapApiResponse<PaymentTerms[]>(
      browserApiClient.get(API_ENDPOINTS.MASTERS.PAYMENT_TERMS),
    );
  },

  createPaymentTerms(input: CreatePaymentTermsInput): Promise<PaymentTerms> {
    return unwrapApiResponse<PaymentTerms>(
      browserApiClient.post(API_ENDPOINTS.MASTERS.PAYMENT_TERMS, input),
    );
  },

  updatePaymentTerms(id: string, input: UpdatePaymentTermsInput): Promise<PaymentTerms> {
    return unwrapApiResponse<PaymentTerms>(
      browserApiClient.patch(API_ENDPOINTS.MASTERS.PAYMENT_TERMS_BY_ID(id), input),
    );
  },

  retryPaymentTermsSync(id: string): Promise<PaymentTerms> {
    return unwrapApiResponse<PaymentTerms>(
      browserApiClient.post(API_ENDPOINTS.MASTERS.PAYMENT_TERMS_RETRY_SYNC(id)),
    );
  },

  getSettings(): Promise<CompanySettings> {
    return unwrapApiResponse<CompanySettings>(browserApiClient.get(API_ENDPOINTS.MASTERS.SETTINGS));
  },

  updateSettings(input: UpdateCompanySettingsInput): Promise<CompanySettings> {
    return unwrapApiResponse<CompanySettings>(
      browserApiClient.put(API_ENDPOINTS.MASTERS.SETTINGS, input),
    );
  },

  uploadPrintImage(kind: 'logo' | 'signature', file: File): Promise<CompanySettings> {
    const formData = new FormData();
    formData.append('file', file);
    return unwrapApiResponse<CompanySettings>(
      browserApiClient.post(API_ENDPOINTS.MASTERS.SETTINGS_PRINT_IMAGE(kind), formData, {
        headers: { 'Content-Type': undefined },
      }),
    );
  },

  retrySettingsSync(): Promise<CompanySettings> {
    return unwrapApiResponse<CompanySettings>(
      browserApiClient.post(API_ENDPOINTS.MASTERS.SETTINGS_RETRY_SYNC),
    );
  },

  importDefaultLists(): Promise<ImportDefaultsResult> {
    return unwrapApiResponse<ImportDefaultsResult>(
      browserApiClient.post(API_ENDPOINTS.MASTERS.IMPORT_DEFAULTS),
    );
  },

  listEntries(type: MasterListType): Promise<MasterListEntry[]> {
    return unwrapApiResponse<MasterListEntry[]>(
      browserApiClient.get(API_ENDPOINTS.MASTERS.LISTS(type)),
    );
  },

  createEntry(type: MasterListType, input: CreateListEntryInput): Promise<MasterListEntry> {
    return unwrapApiResponse<MasterListEntry>(
      browserApiClient.post(API_ENDPOINTS.MASTERS.LISTS(type), input),
    );
  },

  updateEntry(
    type: MasterListType,
    id: string,
    input: UpdateListEntryInput,
  ): Promise<MasterListEntry> {
    return unwrapApiResponse<MasterListEntry>(
      browserApiClient.patch(API_ENDPOINTS.MASTERS.LIST_ENTRY_BY_ID(type, id), input),
    );
  },

  deleteEntry(type: MasterListType, id: string): Promise<{ id: string }> {
    return unwrapApiResponse<{ id: string }>(
      browserApiClient.delete(API_ENDPOINTS.MASTERS.LIST_ENTRY_BY_ID(type, id)),
    );
  },

  retryEntrySync(type: MasterListType, id: string): Promise<MasterListEntry> {
    return unwrapApiResponse<MasterListEntry>(
      browserApiClient.post(API_ENDPOINTS.MASTERS.LIST_ENTRY_RETRY_SYNC(type, id)),
    );
  },
};
