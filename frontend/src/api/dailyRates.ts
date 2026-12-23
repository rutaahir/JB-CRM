import { apiClient } from './client';
import { DailyRateSheet } from '@/types';

export const dailyRatesApi = {
  getSheets: async (params?: { rate_date?: string; company_contact?: string | number; search?: string }): Promise<DailyRateSheet[]> => {
    const res = await apiClient.get<DailyRateSheet[]>('/daily-rates/', { params });
    return Array.isArray(res.data) ? res.data : ((res.data as any)?.results || []);
  },

  createSheet: async (data: Partial<DailyRateSheet>): Promise<DailyRateSheet> => {
    const res = await apiClient.post<DailyRateSheet>('/daily-rates/', data);
    return res.data;
  },

  updateSheet: async (id: number, data: Partial<DailyRateSheet>): Promise<DailyRateSheet> => {
    const res = await apiClient.put<DailyRateSheet>(`/daily-rates/${id}/`, data);
    return res.data;
  },

  deleteSheet: async (id: number): Promise<void> => {
    await apiClient.delete(`/daily-rates/${id}/`);
  },

  cloneToToday: async (id: number, rateDate?: string): Promise<DailyRateSheet> => {
    const res = await apiClient.post<DailyRateSheet>(`/daily-rates/${id}/clone-to-today/`, {
      rate_date: rateDate,
    });
    return res.data;
  },
};
