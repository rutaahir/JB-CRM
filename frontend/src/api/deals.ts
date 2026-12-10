import { apiClient } from './client';
import { Deal, PaginatedResponse, BrokeragePayment } from '../types';

export interface BrokerageLedgerResponse {
  total_earned: number;
  total_received: number;
  total_pending: number;
  mill_summary: Array<{
    seller_id: number;
    company_name: string;
    phone: string;
    gstin?: string;
    deals_count: number;
    brokerage_earned: number;
    brokerage_received: number;
    brokerage_pending: number;
  }>;
  recent_payments: Array<{
    id: number;
    deal_number: string;
    amount: number;
    paid_by: string;
    payment_date: string;
    payment_mode: string;
    reference_number: string;
  }>;
}

export const dealsApi = {
  getDeals: async (params?: Record<string, any>) => {
    const response = await apiClient.get<PaginatedResponse<Deal> | Deal[]>('/deals/', { params });
    if (Array.isArray(response.data)) {
      return { count: response.data.length, results: response.data };
    }
    return response.data;
  },

  getStats: async () => {
    const response = await apiClient.get<{
      total_deals: number;
      total_volume: number;
      total_brokerage: number;
      total_brokerage_received: number;
      pending_brokerage: number;
      total_bags: number;
    }>('/deals/stats/');
    return response.data;
  },

  getBrokerageLedger: async () => {
    const response = await apiClient.get<BrokerageLedgerResponse>('/deals/brokerage_ledger/');
    return response.data;
  },

  recordBrokeragePayment: async (dealId: number, data: {
    amount: number;
    paid_by: 'SELLER' | 'BUYER';
    payment_date?: string;
    payment_mode?: string;
    reference_number?: string;
    collected_by?: string;
    notes?: string;
  }) => {
    const response = await apiClient.post<{
      success: boolean;
      message: string;
      brokerage_received: number;
      brokerage_status: string;
      payment: BrokeragePayment;
    }>(`/deals/${dealId}/record_brokerage_payment/`, data);
    return response.data;
  },

  createDeal: async (data: Partial<Deal>) => {
    const response = await apiClient.post<Deal>('/deals/', data);
    return response.data;
  },

  updateDeal: async (id: number, data: Partial<Deal>) => {
    const response = await apiClient.patch<Deal>(`/deals/${id}/`, data);
    return response.data;
  },

  deleteDeal: async (id: number) => {
    await apiClient.delete(`/deals/${id}/`);
  },

  exportExcel: (params?: Record<string, any>) => {
    const query = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '' && v !== 'ALL') {
          query.append(k, String(v));
        }
      });
    }
    const token = localStorage.getItem('access_token');
    // Direct link trigger or fetch with auth header
    const url = `/crm/api/deals/export_excel/?${query.toString()}`;
    window.open(url, '_blank');
  },

  getPartyTargets: async (params?: Record<string, any>) => {
    const res = await apiClient.get<any>('/party-targets/', { params });
    return Array.isArray(res.data) ? res.data : (res.data.results || []);
  },

  savePartyTarget: async (data: {
    buyer_contact: number;
    product: number;
    month_str: string;
    target_quantity: number;
    target_unit?: string;
  }) => {
    const res = await apiClient.post<any>('/party-targets/', data);
    return res.data;
  },

  updatePartyTarget: async (id: number, data: { target_quantity: number; target_unit?: string; month_str?: string }) => {
    const res = await apiClient.patch<any>(`/party-targets/${id}/`, data);
    return res.data;
  },

  bulkSavePartyTargets: async (data: {
    buyer_contact: number;
    month_str: string;
    targets: Array<{ product: number; target_quantity: number; target_unit: string }>;
  }) => {
    const res = await apiClient.post<any>('/party-targets/bulk_save/', data);
    return res.data;
  },

  importExcel: async (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await apiClient.post<any>('/deals/import_excel/', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },

  downloadImportTemplate: async () => {
    const res = await apiClient.get('/deals/import_template/', { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'Sauda_Import_Template.csv');
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },

  getPartyMappings: async (params?: Record<string, any>) => {
    const res = await apiClient.get<any>('/party-mappings/', { params });
    return Array.isArray(res.data) ? res.data : (res.data.results || []);
  },
};
