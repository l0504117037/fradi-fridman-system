import { api } from "./client";
import { ReturnLineInput } from "./suppliers";
import { Hairdresser, HairdresserDetail, HairdresserSale, PaymentInput, PaymentPatch } from "./types";

export const hairdressersApi = {
  list: (params?: { search?: string }) => {
    const qs = params?.search ? `?search=${encodeURIComponent(params.search)}` : "";
    return api.get<Hairdresser[]>(`/hairdressers${qs}`);
  },
  get: (id: string) => api.get<Hairdresser>(`/hairdressers/${id}`),
  detail: (id: string) => api.get<HairdresserDetail>(`/hairdressers/${id}/detail`),
  create: (data: Omit<Hairdresser, "_id">) => api.post<Hairdresser>("/hairdressers", data),
  update: (id: string, data: Partial<Omit<Hairdresser, "_id">>) =>
    api.put<Hairdresser>(`/hairdressers/${id}`, data),
  remove: (id: string) => api.delete(`/hairdressers/${id}`),

  addSale: (
    id: string,
    data: { items: (ReturnLineInput & { loanId?: string })[]; date: string; payments?: PaymentInput[]; note?: string }
  ) => api.post<HairdresserSale>(`/hairdressers/${id}/sales`, data),

  addPayment: (id: string, saleId: string, payments: PaymentInput[]) =>
    api.post(`/hairdressers/${id}/sales/${saleId}/payments`, { payments }),

  updatePayment: (id: string, saleId: string, index: number, patch: PaymentPatch) =>
    api.patch(`/hairdressers/${id}/sales/${saleId}/payments/${index}`, patch),

  addLoans: (id: string, data: { items: { wigId: string; price: number }[]; date: string }) =>
    api.post(`/hairdressers/${id}/loans`, data),
  returnLoan: (id: string, loanId: string, date: string) =>
    api.post(`/hairdressers/${id}/loans/${loanId}/return`, { date }),

  deleteSale: (id: string, saleId: string) =>
    api.delete(`/hairdressers/${id}/sales/${saleId}`),
};
