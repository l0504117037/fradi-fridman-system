import { Role } from "../auth/AuthContext";
import { api } from "./client";

export interface SystemUser {
  _id: string;
  username: string;
  email: string;
  role: Role;
}

export const usersApi = {
  list: () => api.get<SystemUser[]>("/auth/users"),
  create: (data: { username: string; email: string; password: string; role: Role }) =>
    api.post<SystemUser>("/auth/users", data),
  changePassword: (id: string, password: string) => api.put<SystemUser>(`/auth/users/${id}`, { password }),
};
