import { api } from "./client";
import { AttendanceEntry, AttendanceInput, AttendanceMonth, ClockStatus, EmployeeMonthly } from "./types";

export const attendanceApi = {
  status: (code: string) => api.post<ClockStatus>("/attendance/clock/status", { code }),
  clockIn: (code: string) => api.post<ClockStatus>("/attendance/clock/in", { code }),
  clockOut: (code: string) => api.post<ClockStatus>("/attendance/clock/out", { code }),

  list: (month: string) => api.get<AttendanceMonth>(`/attendance?month=${month}`),
  create: (data: AttendanceInput) => api.post<AttendanceEntry>("/attendance", data),
  update: (id: string, data: AttendanceInput) => api.put<AttendanceEntry>(`/attendance/${id}`, data),
  remove: (id: string) => api.delete(`/attendance/${id}`),
  applyToMonthly: (employee: string, month: string) =>
    api.post<EmployeeMonthly>("/attendance/apply-to-monthly", { employee, month }),
};
