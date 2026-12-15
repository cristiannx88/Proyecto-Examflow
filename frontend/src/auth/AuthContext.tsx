import { useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";

import { authApi } from "../api/auth";
import { refreshAccessToken, setAccessToken, setSessionExpiredHandler } from "../api/client";
import type { RegisterInput, User } from "../types";

// Un "contexto" de React permite que CUALQUIER componente lea el usuario actual
// sin tener que pasarlo de padre a hijo por todas partes (`props drilling`).

// "loading"       = todavía comprobando si hay una sesión (justo al abrir la página)
// "authenticated" = hay un usuario con sesión
// "anonymous"     = no hay sesión
type AuthStatus = "loading" | "authenticated" | "anonymous";

interface AuthContextValue {
  status: AuthStatus;
  user: User | null;
  login: (email: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const queryClient = useQueryClient();

  // Al abrir la página: el token en memoria se perdió, así que intentamos pedir uno nuevo
  // con la cookie del refresh token. Si funciona, la sesión se restaura sola.
  useEffect(() => {
    let cancelled = false; // evita actualizar el estado si el componente ya se desmontó

    async function restoreSession() {
      const token = await refreshAccessToken();
      if (token === null) {
        if (!cancelled) setStatus("anonymous");
        return;
      }
      try {
        const me = await authApi.me();
        if (!cancelled) {
          setUser(me);
          setStatus("authenticated");
        }
      } catch {
        if (!cancelled) setStatus("anonymous");
      }
    }

    void restoreSession();

    // Si en algún momento no se puede renovar el token, cerramos la sesión en la interfaz.
    setSessionExpiredHandler(() => {
      setUser(null);
      setStatus("anonymous");
      queryClient.clear();
    });

    return () => {
      cancelled = true;
      setSessionExpiredHandler(null);
    };
  }, [queryClient]);

  async function login(email: string, password: string) {
    const data = await authApi.login(email, password);
    queryClient.clear(); // descarta datos en caché de una sesión anterior
    setAccessToken(data.access);
    setUser(data.user);
    setStatus("authenticated");
  }

  async function register(input: RegisterInput) {
    await authApi.register(input);
    await login(input.email, input.password); // tras registrarse, inicia sesión directamente
  }

  async function logout() {
    try {
      await authApi.logout(); // el backend invalida el refresh token y borra la cookie
    } finally {
      setAccessToken(null);
      setUser(null);
      setStatus("anonymous");
      queryClient.clear();
    }
  }

  return (
    <AuthContext.Provider value={{ status, user, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

// Hook para usar el contexto: `const { user, logout } = useAuth();`
export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (value === null) {
    throw new Error("useAuth debe usarse dentro de <AuthProvider>");
  }
  return value;
}
