import { Role } from "../auth/AuthContext";

const BASE_URL = "/api/auth";

interface LoginResponse {
  token: string;
  username: string;
  role: Role;
}

async function publicRequest<T>(path: string, data: unknown): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `שגיאה בבקשה (${res.status})`);
  return body;
}

export const authApi = {
  login: (username: string, password: string) =>
    publicRequest<LoginResponse>("/login", { username, password }),
  forgotPassword: (email: string) =>
    publicRequest<{ message: string }>("/forgot-password", { email }),
  resetPassword: (email: string, code: string, newPassword: string) =>
    publicRequest<{ message: string; username: string }>("/reset-password", { email, code, newPassword }),
};
