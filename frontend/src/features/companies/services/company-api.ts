import { API_ENDPOINTS } from '@/services/api/api-endpoints';
import { ApiClientError } from '@/services/api/api-error';
import {
  browserApiClient,
  unwrapApiResponse,
} from '@/services/api/client/browser-api-client';
import type {
  Company,
  CreateCompanyInput,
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

  retrySync(): Promise<Company> {
    return unwrapApiResponse<Company>(
      browserApiClient.post(API_ENDPOINTS.COMPANIES.RETRY_SYNC),
    );
  },
};
