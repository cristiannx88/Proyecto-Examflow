import { useQuery } from "@tanstack/react-query";

import { api } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { getGeneralMessage } from "../lib/errors";
import type { Course, Paginated } from "../types";

const EMPTY_MESSAGES = {
  student: "Todavía no estás inscrito en ningún curso.",
  teacher: "Todavía no has creado ningún curso.",
  admin: "Todavía no hay cursos.",
};

export function DashboardPage() {
  const { user } = useAuth();

  // useQuery = leer datos del servidor. TanStack Query se encarga de mostrar "cargando",
  // guardar el resultado en caché y reintentar. `queryKey` identifica estos datos en la caché.
  const courses = useQuery({
    queryKey: ["courses"],
    queryFn: () => api<Paginated<Course>>("/courses/"),
  });

  if (user === null) return null; // no ocurre (la ruta está protegida), pero TypeScript lo exige

  return (
    <>
      <h1>Hola, {user.first_name}</h1>

      <section className="card">
        <h2>Mis cursos</h2>

        {courses.isPending && <p>Cargando cursos…</p>}

        {courses.isError && (
          <p className="alert error" role="alert">
            {getGeneralMessage(courses.error)}
          </p>
        )}

        {courses.isSuccess && courses.data.results.length === 0 && (
          <p>{EMPTY_MESSAGES[user.role]}</p>
        )}

        {courses.isSuccess && courses.data.results.length > 0 && (
          <ul className="list">
            {courses.data.results.map((course) => (
              <li key={course.id}>
                <strong>{course.name}</strong>
                <span className="muted"> · {course.teacher.name}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="muted">
        Próximamente: crear cursos, inscribirse con un código, rendir evaluaciones y ver reportes.
      </p>
    </>
  );
}
