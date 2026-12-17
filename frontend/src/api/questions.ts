import type { Paginated, Question, QuestionChanges, QuestionPayload, QuestionType } from "../types";
import { api } from "./client";

export type ArchivedFilter = "active" | "archived" | "all";

export interface QuestionFilters {
  type: QuestionType | ""; // "" = todos los tipos
  archived: ArchivedFilter;
  search: string;
}

export const DEFAULT_FILTERS: QuestionFilters = { type: "", archived: "active", search: "" };

export const questionKeys = {
  all: ["questions"] as const,
  // Los filtros forman parte de la clave: cada combinación se guarda en su propia caché.
  list: (courseId: number, filters: QuestionFilters, page: number) =>
    ["questions", "list", courseId, filters, page] as const,
  detail: (id: number) => ["questions", "detail", id] as const,
};

function buildListUrl(courseId: number, filters: QuestionFilters, page: number): string {
  // URLSearchParams arma "?a=1&b=2" y codifica los caracteres especiales (tildes, espacios).
  const params = new URLSearchParams({ course: String(courseId), page: String(page) });
  if (filters.type) params.set("type", filters.type);
  if (filters.archived !== "all") {
    params.set("is_archived", filters.archived === "archived" ? "true" : "false");
  }
  if (filters.search.trim()) params.set("q", filters.search.trim());
  return `/questions/?${params.toString()}`;
}

export const questionsApi = {
  list: (courseId: number, filters: QuestionFilters, page: number) =>
    api<Paginated<Question>>(buildListUrl(courseId, filters, page)),

  get: (id: number) => api<Question>(`/questions/${id}/`),

  create: (payload: QuestionPayload) =>
    api<Question>("/questions/", { method: "POST", body: payload }),

  update: (id: number, changes: QuestionChanges) =>
    api<Question>(`/questions/${id}/`, { method: "PATCH", body: changes }),

  remove: (id: number) => api<void>(`/questions/${id}/`, { method: "DELETE" }),
};
