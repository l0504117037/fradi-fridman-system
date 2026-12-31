import { api } from "./client";
import { Consignment, LineKind, PaymentInput, PaymentPatch, Supplier } from "./types";

export interface PurchaseLineInput {
  kind: LineKind;
  quantity: number;
  unitPrice: number;
  description?: string;
  wig?: {
    code?: string;
    name: string;
    color?: string;
    size?: string;
    category: "boutique" | "standard";
    price: number;
    warrantyTime: number;
  };
  productId?: string;
  product?: { type: string; price: number; warrantyTime: number };
  noStock?: boolean;
}

export interface ReturnLineInput {
  kind: LineKind;
  quantity: number;
  unitPrice: number;
  description?: string;
  wigId?: string;
  productId?: string;
  noStock?: boolean;
}

export type SupplierTransactionInput = { date: string; note?: string } & (
  | { type: "purchase"; items: PurchaseLineInput[]; payments: PaymentInput[] }
  | { type: "return"; items: ReturnLineInput[] }
  | { type: "payment"; payments: PaymentInput[] }
);

export const suppliersApi = {
  list: (params?: { search?: string }) => {
    const qs = params?.search ? `?search=${encodeURIComponent(params.search)}` : "";
    return api.get<Supplier[]>(`/suppliers${qs}`);
  },
  get: (id: string) => api.get<Supplier>(`/suppliers/${id}`),
  create: (data: { name: string; phone?: string; email?: string; address?: string; notes?: string }) =>
    api.post<Supplier>("/suppliers", data),
  update: (id: string, data: Partial<Omit<Supplier, "_id" | "transactions">>) =>
    api.put<Supplier>(`/suppliers/${id}`, data),
  remove: (id: string) => api.delete<{ message: string }>(`/suppliers/${id}`),

  addTransaction: (id: string, data: SupplierTransactionInput) =>
    api.post<Supplier>(`/suppliers/${id}/transactions`, data),
  addPayment: (id: string, transactionId: string, payments: PaymentInput[]) =>
    api.post<Supplier>(`/suppliers/${id}/transactions/${transactionId}/payments`, { payments }),
  updatePayment: (id: string, transactionId: string, index: number, patch: PaymentPatch) =>
    api.patch<Supplier>(`/suppliers/${id}/transactions/${transactionId}/payments/${index}`, patch),
  deletePurchase: (id: string, transactionId: string) =>
    api.delete<Supplier>(`/suppliers/${id}/transactions/${transactionId}`),

  consignments: (id: string) => api.get<Consignment[]>(`/suppliers/${id}/consignments`),
  addConsignments: (id: string, data: { date: string; items: Pick<Consignment, "description" | "grams" | "price" | "per">[] }) =>
    api.post<Consignment[]>(`/suppliers/${id}/consignments`, data),
  settleConsignments: (
    id: string,
    data: { date: string; items: { id: string; returnedGrams: number }[]; payments: PaymentInput[]; note?: string }
  ) => api.post<{ amount: number }>(`/suppliers/${id}/consignments/settle`, data),
  reopenConsignment: (id: string, consignmentId: string) =>
    api.post<Consignment>(`/suppliers/${id}/consignments/${consignmentId}/reopen`),
  deleteConsignment: (id: string, consignmentId: string) =>
    api.delete(`/suppliers/${id}/consignments/${consignmentId}`),
};
