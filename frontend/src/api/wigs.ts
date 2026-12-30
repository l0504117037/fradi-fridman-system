import { api } from "./client";
import { Wig, WigInput } from "./types";

export const wigsApi = {
  list: (params?: { search?: string }) => {
    const qs = params?.search ? `?search=${encodeURIComponent(params.search)}` : "";
    return api.get<Wig[]>(`/wigs${qs}`);
  },
  get: (id: string) => api.get<Wig>(`/wigs/${id}`),
  create: (data: WigInput & { count: number }) => api.post<Wig[]>("/wigs", data),
  update: (id: string, data: WigInput) =>
    api.put<Wig>(`/wigs/${id}`, data),
  remove: (id: string) => api.delete<{ message: string }>(`/wigs/${id}`),
};
