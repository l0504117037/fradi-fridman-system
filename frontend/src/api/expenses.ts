import { api } from "./client";
import { Expense, PaymentInput, PaymentMethod, RecurringExpense } from "./types";

export interface ExpenseInput {
  name: string;
  note?: string;
  payments: PaymentInput[];
}

export interface RecurringInput {
  name: string;
  amount: number;
  everyMonths: number;
  startDate: string;
  method: PaymentMethod;
}

export const expensesApi = {
  list: () => api.get<{ expenses: Expense[]; recurring: RecurringExpense[] }>("/expenses"),
  create: (data: ExpenseInput) => api.post<Expense>("/expenses", data),
  update: (id: string, data: ExpenseInput) => api.put<Expense>(`/expenses/${id}`, data),
  skip: (id: string, skipped: boolean) => api.patch<Expense>(`/expenses/${id}/skip`, { skipped }),
  remove: (id: string) => api.delete(`/expenses/${id}`),

  createRecurring: (data: RecurringInput) => api.post<RecurringExpense>("/expenses/recurring", data),
  updateRecurring: (id: string, data: Pick<RecurringInput, "name" | "amount" | "method">) =>
    api.put<RecurringExpense>(`/expenses/recurring/${id}`, data),
  stopRecurring: (id: string) => api.post<RecurringExpense>(`/expenses/recurring/${id}/stop`),
  removeRecurring: (id: string) => api.delete(`/expenses/recurring/${id}`),
};
