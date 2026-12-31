import { api } from "./client";
import { PaymentInput, PaymentPatch, ProductSale } from "./types";

export const productSalesApi = {
  list: () => api.get<ProductSale[]>("/product-sales"),
  create: (data: {
    customer?: string;
    buyerName?: string;
    items: { productId: string; quantity: number; unitPrice: number }[];
    date: string;
    payments: PaymentInput[];
    note?: string;
  }) => api.post<ProductSale>("/product-sales", data),
  addPayment: (id: string, payments: PaymentInput[]) => api.post(`/product-sales/${id}/payments`, { payments }),
  updatePayment: (id: string, index: number, patch: PaymentPatch) =>
    api.patch(`/product-sales/${id}/payments/${index}`, patch),
  remove: (id: string) => api.delete(`/product-sales/${id}`),
};
