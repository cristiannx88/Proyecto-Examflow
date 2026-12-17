import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";

import { AuthProvider } from "../auth/AuthContext";
import type { Course, Enrollment, Exam, Paginated, Question, User } from "../types";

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

type RouteHandler = (init: RequestInit) => Response;

// Backend falso con rutas: la clave es "MÉTODO /ruta" (sin la query string).
//   mockBackend({ "GET /api/courses/": () => jsonResponse(page([])) })
// Una ruta que no se simuló responde 404 con un mensaje que dice cuál faltó.
export function mockBackend(routes: Record<string, RouteHandler>) {
  return mockFetch((url, init) => {
    const key = `${init.method ?? "GET"} ${url.split("?")[0]}`;
    const handler = routes[key];
    if (!handler) return jsonResponse({ detail: `Ruta no simulada: ${key}` }, 404);
    return handler(init);
  });
}

// Rutas que hacen falta para que la sesión se restaure con este usuario.
export function sessionRoutes(user: User): Record<string, RouteHandler> {
  return {
    "POST /api/auth/refresh/": () => jsonResponse({ access: "token" }),
    "GET /api/auth/me/": () => jsonResponse(user),
  };
}

export function page<T>(results: T[]): Paginated<T> {
  return { count: results.length, next: null, previous: null, results };
}

export function makeCourse(overrides: Partial<Course> = {}): Course {
  return {
    id: 1,
    name: "Algoritmos",
    description: "Introducción a la programación",
    teacher: { id: 10, name: "Pablo Soto" },
    invite_code: "ABCD2345",
    students_count: 0,
    is_archived: false,
    created_at: "2026-03-01T12:00:00Z",
    ...overrides,
  };
}

export function makeEnrollment(overrides: Partial<Enrollment> = {}): Enrollment {
  return {
    id: 1,
    student: { id: 5, email: "beto@example.com", first_name: "Beto", last_name: "Araya" },
    enrolled_at: "2026-03-02T12:00:00Z",
    ...overrides,
  };
}

export function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: 1,
    course: 1,
    type: "multiple_choice",
    text: "¿Cuál es la capital de Chile?",
    explanation: "",
    choices: [
      { id: 11, text: "Santiago", is_correct: true },
      { id: 12, text: "Lima", is_correct: false },
    ],
    accepted_answers: [],
    is_archived: false,
    is_locked: false,
    created_at: "2026-03-01T12:00:00Z",
    ...overrides,
  };
}

export function makeExam(overrides: Partial<Exam> = {}): Exam {
  return {
    id: 1,
    course: 1,
    title: "Parcial 1",
    description: "Unidades 1 y 2",
    opens_at: "2026-03-05T12:00:00Z",
    closes_at: "2026-03-06T12:00:00Z",
    duration_minutes: 60,
    max_attempts: 1,
    is_published: false,
    status: "draft",
    questions_count: 1,
    total_points: "2.00",
    questions: [
      {
        question: { id: 1, type: "multiple_choice", text: "¿Capital de Chile?" },
        points: "2.00",
        position: 1,
      },
    ],
    created_at: "2026-03-01T12:00:00Z",
    ...overrides,
  };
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
