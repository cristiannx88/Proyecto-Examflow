import type { Course, CourseChanges, CourseInput, Enrollment, Paginated } from "../types";
import { api } from "./client";

// Las "claves de consulta" identifican cada dato en la caché de TanStack Query.
// Si empiezan igual, se pueden invalidar juntas: invalidar `courseKeys.all` marca como
// "desactualizados" TODOS los datos de cursos, y la pantalla los vuelve a pedir sola.
// (`as const` le dice a TypeScript que estos arreglos no cambian.)
export const courseKeys = {
  all: ["courses"] as const,
  list: (page: number) => ["courses", "list", page] as const,
  detail: (id: number) => ["courses", "detail", id] as const,
  students: (id: number) => ["courses", "detail", id, "students"] as const,
};

export const coursesApi = {
  list: (page: number) => api<Paginated<Course>>(`/courses/?page=${page}`),

  get: (id: number) => api<Course>(`/courses/${id}/`),

  create: (input: CourseInput) => api<Course>("/courses/", { method: "POST", body: input }),

  update: (id: number, changes: CourseChanges) =>
    api<Course>(`/courses/${id}/`, { method: "PATCH", body: changes }),

  regenerateCode: (id: number) =>
    api<Course>(`/courses/${id}/regenerate-code/`, { method: "POST" }),

  students: (id: number) => api<Enrollment[]>(`/courses/${id}/students/`),

  removeStudent: (courseId: number, studentId: number) =>
    api<void>(`/courses/${courseId}/students/${studentId}/`, { method: "DELETE" }),

  // Inscripción del estudiante con el código de invitación.
  join: (code: string) => api<Course>("/enrollments/join/", { method: "POST", body: { code } }),
};
