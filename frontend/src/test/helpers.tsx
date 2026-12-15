import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";

import { AuthProvider } from "../auth/AuthContext";
import type { User } from "../types";

// Respuesta HTTP falsa con cuerpo JSON.
export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

// Reemplaza `fetch` por una función falsa: así las pruebas no necesitan backend.
// `handler` decide qué responder según la URL.
export function mockFetch(handler: Handler) {
  const fetchMock = vi.fn((url: string, init: RequestInit = {}) =>
    Promise.resolve(handler(url, init)),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

export function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 1,
    email: "ana@example.com",
    first_name: "Ana",
    last_name: "Pérez",
    role: "student",
    date_joined: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

// Dibuja una parte de la app con todos los "providers" que necesita (caché, rutas y sesión).
export function renderApp(routes: ReactElement, route = "/") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]}>
        <AuthProvider>{routes}</AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
