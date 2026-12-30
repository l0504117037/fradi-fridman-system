import { api } from "./client";
import { AttendanceEntry, AttendanceInput, AttendanceMonth, ClockStatus, EmployeeMonthly, PaymentInput, PaymentPatch, PunchInput } from "./types";

const hoursFilename = (name: string, from: string, to: string) => `שעות ${name} ${from} עד ${to}.xlsx`;

export const attendanceApi = {
  status: (code: string, month?: string) => api.post<ClockStatus>("/attendance/clock/status", { code, month }),
  clockIn: (code: string) => api.post<ClockStatus>("/attendance/clock/in", { code }),
  clockOut: (code: string) => api.post<ClockStatus>("/attendance/clock/out", { code }),
  emailHours: (code: string, from: string, to: string) =>
    api.post<{ email: string }>("/attendance/clock/email", { code, from, to }),
  requestHours: (code: string, input: { date: string; hours: number; note: string }) =>
    api.post<{ name: string }>("/attendance/clock/hours", { code, ...input }),
  requestPunch: (code: string, input: PunchInput) =>
    api.post<{ name: string }>("/attendance/clock/punch", { code, ...input }),
  exportOwnHours: (code: string, name: string, from: string, to: string) =>
    api.download("/attendance/clock/export", hoursFilename(name, from, to), { code, from, to }),

  countRequests: () => api.get<{ count: number }>("/attendance/requests/count"),
  approveRequest: (id: string) => api.post<void>(`/attendance/requests/${id}/approve`),
  rejectRequest: (id: string) => api.delete(`/attendance/requests/${id}`),
  approvePunch: (id: string) => api.post<void>(`/attendance/punch-requests/${id}/approve`),
  rejectPunch: (id: string) => api.delete(`/attendance/punch-requests/${id}`),
  list: (month: string) => api.get<AttendanceMonth>(`/attendance?month=${month}`),
  create: (data: AttendanceInput) => api.post<AttendanceEntry>("/attendance", data),
  update: (id: string, data: AttendanceInput) => api.put<AttendanceEntry>(`/attendance/${id}`, data),
  remove: (id: string) => api.delete(`/attendance/${id}`),
  pay: (employee: string, month: string, payments: PaymentInput[], fromCard = false) =>
    api.post<EmployeeMonthly>("/attendance/pay", { employee, month, payments, fromCard }),
  addToMonth: (employee: string, month: string, studioHours: number, handworkHours: number) =>
    api.post<void>("/attendance/add-to-month", { employee, month, studioHours, handworkHours }),
  updatePayment: (monthlyId: string, index: number, patch: PaymentPatch) =>
    api.patch<EmployeeMonthly>(`/attendance/pay/${monthlyId}/payments/${index}`, patch),
  exportHours: (employee: string, name: string, from: string, to: string) =>
    api.download(`/attendance/export?employee=${employee}&from=${from}&to=${to}`, hoursFilename(name, from, to)),
};
