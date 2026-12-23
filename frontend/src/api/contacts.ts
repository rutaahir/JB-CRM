import { apiClient } from './client';
import {
  Contact,
  ContactFollowUpLog,
  CompanyProductMatrixResponse,
  PartyFollowUpStats,
  PartyType,
  ProductFollowUpBoardResponse,
} from '@/types';

export interface ContactsResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: Contact[];
}

export const contactsApi = {
  getContacts: async (params?: {
    search?: string;
    party_type?: PartyType | string;
    city?: string;
    is_active?: boolean;
    page?: number;
    page_size?: number;
  }): Promise<ContactsResponse> => {
    const res = await apiClient.get<ContactsResponse>('/contacts/', { params });
    // Normalize response if direct array or paginated
    if (Array.isArray(res.data)) {
      return {
        count: res.data.length,
        next: null,
        previous: null,
        results: res.data,
      };
    }
    return res.data;
  },

  getAllContactsList: async (): Promise<Contact[]> => {
    const res = await apiClient.get<Contact[]>('/contacts/dropdown/');
    return Array.isArray(res.data) ? res.data : ((res.data as any)?.results || []);
  },

  getDropdownContacts: async (params?: {
    party_type?: PartyType | string;
    search?: string;
  }): Promise<Contact[]> => {
    const res = await apiClient.get<Contact[]>('/contacts/dropdown/', { params });
    return Array.isArray(res.data) ? res.data : ((res.data as any)?.results || []);
  },

  getFollowUpBoard: async (params?: {
    filter_type?: string;
    party_type?: string;
    city?: string;
    search?: string;
    month_str?: string;
    page?: number;
    page_size?: number;
  }): Promise<ContactsResponse> => {
    const res = await apiClient.get<ContactsResponse>('/contacts/followup-board/', { params });
    if (Array.isArray(res.data)) {
      return {
        count: res.data.length,
        next: null,
        previous: null,
        results: res.data,
      };
    }
    return res.data;
  },

  getFollowUpStats: async (): Promise<PartyFollowUpStats> => {
    const res = await apiClient.get<PartyFollowUpStats>('/contacts/followup-stats/');
    return res.data;
  },

  getCompanyProductMatrix: async (
    contactId: number,
    monthStr?: string
  ): Promise<CompanyProductMatrixResponse> => {
    const res = await apiClient.get<CompanyProductMatrixResponse>(`/contacts/${contactId}/product-matrix/`, {
      params: monthStr ? { month_str: monthStr } : undefined,
    });
    return res.data;
  },

  getProductFollowUpBoard: async (params?: {
    product_id?: number | string;
    month_str?: string;
    party_type?: string;
    status_filter?: string;
    city?: string;
    search?: string;
  }): Promise<ProductFollowUpBoardResponse> => {
    const res = await apiClient.get<ProductFollowUpBoardResponse>('/contacts/product-followup-board/', {
      params,
    });
    return res.data;
  },

  logFollowUp: async (
    contactId: number,
    data: {
      outcome: string;
      product_id?: number | null;
      product_ids?: number[];
      product_discussed?: string;
      rate_discussed?: string;
      notes?: string;
      next_followup_date?: string | null;
      clear_next_date?: boolean;
      staff_name?: string;
      target_quantity?: number | string | null;
      target_unit?: string;
      month_str?: string;
    }
  ): Promise<{ success: boolean; message: string; contact: Contact; log: ContactFollowUpLog; logs_count?: number }> => {
    const res = await apiClient.post(`/contacts/${contactId}/log-followup/`, data);
    return res.data;
  },

  getFollowUpHistory: async (contactId: number, productId?: number): Promise<ContactFollowUpLog[]> => {
    const res = await apiClient.get<ContactFollowUpLog[]>(`/contacts/${contactId}/followup-history/`, {
      params: productId ? { product_id: productId } : undefined,
    });
    return Array.isArray(res.data) ? res.data : [];
  },

  getContact: async (id: number): Promise<Contact> => {
    const res = await apiClient.get<Contact>(`/contacts/${id}/`);
    return res.data;
  },

  createContact: async (data: Partial<Contact>): Promise<Contact> => {
    const res = await apiClient.post<Contact>('/contacts/', data);
    return res.data;
  },

  updateContact: async (id: number, data: Partial<Contact>): Promise<Contact> => {
    const res = await apiClient.put<Contact>(`/contacts/${id}/`, data);
    return res.data;
  },

  deleteContact: async (id: number): Promise<void> => {
    await apiClient.delete(`/contacts/${id}/`);
  },

  getNextCode: async (party_type: PartyType = 'BUYER'): Promise<string> => {
    const res = await apiClient.get<{ next_code: string }>('/contacts/next-code/', {
      params: { party_type },
    });
    return res.data.next_code;
  },

  checkMobile: async (
    mobile: string,
    excludeId?: number
  ): Promise<{ is_duplicate: boolean; message?: string; existing_id?: number; existing_name?: string; existing_code?: string }> => {
    const res = await apiClient.get<any>('/contacts/check-mobile/', {
      params: { mobile, exclude_id: excludeId },
    });
    return res.data;
  },

  getNavRecords: async (
    code?: string
  ): Promise<{ first_id: number | null; prev_id: number | null; next_id: number | null; last_id: number | null }> => {
    const res = await apiClient.get<any>('/contacts/nav-records/', {
      params: { code },
    });
    return res.data;
  },
};
