import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";

import { courseKeys, coursesApi } from "../../api/courses";
import { useAuth } from "../../auth/AuthContext";
import { ConfirmButton } from "../../components/ConfirmButton";
import { getGeneralMessage } from "../../lib/errors";
import { formatDate } from "../../lib/format";
import { EditCourseForm } from "./EditCourseForm";
import { InviteCodeCard } from "./InviteCodeCard";
import { Roster } from "./Roster";

export function CourseDetailPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);

  // El id viene de la URL (/courses/3) y llega como texto: lo convertimos a número.
  const { courseId } = useParams<{ courseId: string }>();
  const id = Number(courseId);
  const validId = Number.isInteger(id);

  const course = useQuery({
    queryKey: courseKeys.detail(id),
    queryFn: () => coursesApi.get(id),
    enabled: validId, // no consultes si la URL no tiene un número válido
  });

  const archive = useMutation({
    mutationFn: (isArchived: boolean) => coursesApi.update(id, { is_archived: isArchived }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: courseKeys.all }),
  });

  if (user === null) return null;

  const backLink = <Link to="/courses">← Volver a mis cursos</Link>;

  if (!validId) {
    return (
      <>
        <p className="alert error">Curso no encontrado.</p>
        {backLink}
      </>
    );
  }
  if (course.isPending) return <p>Cargando curso…</p>;
  if (course.isError) {
    return (
      <>
        <p className="alert error" role="alert">
          {getGeneralMessage(course.error)}
        </p>
        {backLink}
      </>
    );
  }

  const data = course.data;
  const isOwner = user.role === "teacher"; // el backend solo devuelve cursos propios a un profesor
  const canSeeRoster = user.role === "teacher" || user.role === "admin";

  return (
    <>
      {backLink}

      <section className="card">
        <div className="title-row">
          <h1>{data.name}</h1>
          {data.is_archived && <span className="badge">Archivado</span>}
        </div>
        <p className="muted">
          Profesor: {data.teacher.name} · Creado el {formatDate(data.created_at)}
        </p>

        {editing ? (
          <EditCourseForm course={data} onDone={() => setEditing(false)} />
        ) : (
          <>
            <p>{data.description || <span className="muted">Sin descripción.</span>}</p>
            {isOwner && (
              <div className="actions">
                <button type="button" className="button secondary" onClick={() => setEditing(true)}>
                  Editar
                </button>
                {data.is_archived ? (
                  <button
                    type="button"
                    className="button secondary"
                    disabled={archive.isPending}
                    onClick={() => archive.mutate(false)}
                  >
                    Reactivar curso
                  </button>
                ) : (
                  <ConfirmButton
                    label="Archivar curso"
                    confirmLabel="Sí, archivar"
                    disabled={archive.isPending}
                    onConfirm={() => archive.mutate(true)}
                  />
                )}
              </div>
            )}
            {archive.error && (
              <p className="alert error" role="alert">
                {getGeneralMessage(archive.error)}
              </p>
            )}
          </>
        )}
      </section>

      {isOwner && (
        <section className="card">
          <h2>Evaluaciones</h2>
          <p className="muted">Arma evaluaciones con preguntas del banco y publícalas para tus estudiantes.</p>
          <Link to={`/courses/${id}/exams`} className="button inline">
            Ir a las evaluaciones
          </Link>
        </section>
      )}
      {isOwner && (
        <section className="card">
          <h2>Banco de preguntas</h2>
          <p className="muted">Crea y organiza las preguntas que usarás en tus evaluaciones.</p>
          <Link to={`/courses/${id}/questions`} className="button inline">
            Ir al banco de preguntas
          </Link>
        </section>
      )}
      {isOwner && <InviteCodeCard course={data} />}
      {canSeeRoster && <Roster courseId={id} canRemove={isOwner} />}

      {user.role === "student" && (
        <p className="muted">Próximamente: aquí verás las evaluaciones de este curso.</p>
      )}
    </>
  );
}
