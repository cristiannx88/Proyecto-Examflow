import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";

import { courseKeys, coursesApi } from "../../api/courses";
import { useAuth } from "../../auth/AuthContext";
import { Pagination } from "../../components/Pagination";
import { getGeneralMessage } from "../../lib/errors";
import { CreateCourseForm } from "./CreateCourseForm";
import { JoinCourseForm } from "./JoinCourseForm";

const EMPTY_MESSAGES = {
  student: "Todavía no estás inscrito en ningún curso. Pide el código de invitación a tu profesor.",
  teacher: "Todavía no has creado ningún curso.",
  admin: "Todavía no hay cursos.",
};

export function CoursesPage() {
  const { user } = useAuth();
  const [page, setPage] = useState(1);

  // `keepPreviousData` mantiene a la vista la página anterior mientras llega la siguiente,
  // así la lista no parpadea al cambiar de página.
  const courses = useQuery({
    queryKey: courseKeys.list(page),
    queryFn: () => coursesApi.list(page),
    placeholderData: keepPreviousData,
  });

  if (user === null) return null;

  return (
    <>
      <h1>{user.role === "admin" ? "Todos los cursos" : "Mis cursos"}</h1>

      {user.role === "teacher" && <CreateCourseForm />}
      {user.role === "student" && <JoinCourseForm />}

      <section className="card">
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
          <>
            <ul className="course-list">
              {courses.data.results.map((course) => (
                <li key={course.id}>
                  <Link to={`/courses/${course.id}`} className="course-link">
                    <span className="course-name">{course.name}</span>
                    {course.is_archived && <span className="badge">Archivado</span>}
                    <span className="muted">
                      {course.teacher.name}
                      {course.students_count !== undefined &&
                        ` · ${course.students_count} estudiante${course.students_count === 1 ? "" : "s"}`}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <Pagination page={page} total={courses.data.count} onChange={setPage} />
          </>
        )}
      </section>
    </>
  );
}
