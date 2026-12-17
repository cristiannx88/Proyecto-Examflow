import type { Exam, ExamChanges, ExamPayload, Paginated } from "../types";
import { api } from "./client";

export const examKeys = {
  all: ["exams"] as const,
  list: (courseId: number, page: number) => ["exams", "list", courseId, page] as const,
  detail: (id: number) => ["exams", "detail", id] as const,
};

export const examsApi = {
  list: (courseId: number, page: number) =>
    api<Paginated<Exam>>(`/exams/?course=${courseId}&page=${page}`),

  get: (id: number) => api<Exam>(`/exams/${id}/`),

  create: (payload: ExamPayload) => api<Exam>("/exams/", { method: "POST", body: payload }),

  update: (id: number, changes: ExamChanges) =>
    api<Exam>(`/exams/${id}/`, { method: "PATCH", body: changes }),

  remove: (id: number) => api<void>(`/exams/${id}/`, { method: "DELETE" }),

  publish: (id: number) => api<Exam>(`/exams/${id}/publish/`, { method: "POST" }),

  unpublish: (id: number) => api<Exam>(`/exams/${id}/unpublish/`, { method: "POST" }),
};
