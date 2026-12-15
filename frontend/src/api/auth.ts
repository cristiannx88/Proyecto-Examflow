import type { LoginResponse, RegisterInput, User } from "../types";
import { api } from "./client";

// Una función por cada endpoint de autenticación del backend.
// `auth: false` = estas llamadas no llevan token (todavía no hay sesión).
export const authApi = {
  login: (email: string, password: string) =>
    api<LoginResponse>("/auth/login/", { method: "POST", body: { email, password }, auth: false }),

  register: (input: RegisterInput) =>
    api<User>("/auth/register/", { method: "POST", body: input, auth: false }),

  me: () => api<User>("/auth/me/"),

  logout: () => api<void>("/auth/logout/", { method: "POST", auth: false }),
};
