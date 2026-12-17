import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { courseKeys, coursesApi } from "../../api/courses";
import { ConfirmButton } from "../../components/ConfirmButton";
import { getGeneralMessage } from "../../lib/errors";
import { formatDate } from "../../lib/format";

interface RosterProps {
  courseId: number;
  canRemove: boolean; // el administrador solo mira; el profesor dueño también puede quitar
}

// Lista de estudiantes inscritos en el curso.
export function Roster({ courseId, canRemove }: RosterProps) {
  const queryClient = useQueryClient();

  const students = useQuery({
    queryKey: courseKeys.students(courseId),
    queryFn: () => coursesApi.students(courseId),
  });

  const remove = useMutation({
    mutationFn: (studentId: number) => coursesApi.removeStudent(courseId, studentId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: courseKeys.all }),
  });

  return (
    <section className="card">
      <h2>Estudiantes{students.isSuccess ? ` (${students.data.length})` : ""}</h2>

      {students.isPending && <p>Cargando estudiantes…</p>}

      {students.isError && (
        <p className="alert error" role="alert">
          {getGeneralMessage(students.error)}
        </p>
      )}

      {remove.error && (
        <p className="alert error" role="alert">
          {getGeneralMessage(remove.error)}
        </p>
      )}

      {students.isSuccess && students.data.length === 0 && (
        <p>Aún no hay estudiantes inscritos. Comparte el código de invitación del curso.</p>
      )}

      {students.isSuccess && students.data.length > 0 && (
        <div className="table-wrapper">
          <table className="table">
            <thead>
              <tr>
                <th>Apellido</th>
                <th>Nombre</th>
                <th>Correo</th>
                <th>Inscrito el</th>
                {canRemove && <th />}
              </tr>
            </thead>
            <tbody>
              {students.data.map((enrollment) => (
                <tr key={enrollment.id}>
                  <td>{enrollment.student.last_name}</td>
                  <td>{enrollment.student.first_name}</td>
                  <td>{enrollment.student.email}</td>
                  <td>{formatDate(enrollment.enrolled_at)}</td>
                  {canRemove && (
                    <td>
                      <ConfirmButton
                        label="Quitar"
                        disabled={remove.isPending}
                        onConfirm={() => remove.mutate(enrollment.student.id)}
                      />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
