import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";

import { questionKeys, questionsApi } from "../../api/questions";
import { ConfirmButton } from "../../components/ConfirmButton";
import { NotFoundMessage } from "../../components/NotFoundMessage";
import { getGeneralMessage } from "../../lib/errors";
import { useNumericParam } from "../../lib/params";
import { QuestionForm } from "./QuestionForm";
import { QuestionPreview } from "./QuestionPreview";

export function QuestionEditPage() {
  const courseId = useNumericParam("courseId");
  const questionId = useNumericParam("questionId");
  if (courseId === null || questionId === null) return <NotFoundMessage />;
  return <QuestionEditor courseId={courseId} questionId={questionId} />;
}

function QuestionEditor({ courseId, questionId }: { courseId: number; questionId: number }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const listPath = `/courses/${courseId}/questions`;

  const question = useQuery({
    queryKey: questionKeys.detail(questionId),
    queryFn: () => questionsApi.get(questionId),
  });

  const archive = useMutation({
    mutationFn: (isArchived: boolean) =>
      questionsApi.update(questionId, { is_archived: isArchived }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: questionKeys.all }),
  });

  const remove = useMutation({
    mutationFn: () => questionsApi.remove(questionId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: questionKeys.all });
      navigate(listPath);
    },
  });

  const backLink = <Link to={listPath}>← Banco de preguntas</Link>;

  if (question.isPending) return <p>Cargando pregunta…</p>;
  if (question.isError) {
    return (
      <>
        <p className="alert error" role="alert">
          {getGeneralMessage(question.error)}
        </p>
        {backLink}
      </>
    );
  }

  const data = question.data;

  return (
    <>
      {backLink}

      <section className="card">
        <div className="title-row">
          <h1>Editar pregunta</h1>
          {data.is_archived && <span className="badge">Archivada</span>}
        </div>

        {data.is_locked ? (
          <>
            <p className="alert warning">
              Esta pregunta forma parte de una evaluación publicada, así que no se puede modificar:
              solo archivar. Así las notas de los estudiantes no cambian.
            </p>
            <QuestionPreview question={data} />
          </>
        ) : (
          <QuestionForm courseId={courseId} question={data} />
        )}
      </section>

      <section className="card">
        <h2>Más acciones</h2>

        {(archive.error || remove.error) && (
          <p className="alert error" role="alert">
            {getGeneralMessage(archive.error ?? remove.error)}
          </p>
        )}

        <div className="actions">
          {data.is_archived ? (
            <button
              type="button"
              className="button secondary"
              disabled={archive.isPending}
              onClick={() => archive.mutate(false)}
            >
              Reactivar pregunta
            </button>
          ) : (
            <ConfirmButton
              label="Archivar pregunta"
              confirmLabel="Sí, archivar"
              disabled={archive.isPending}
              onConfirm={() => archive.mutate(true)}
            />
          )}
          {!data.is_locked && (
            <ConfirmButton
              label="Eliminar pregunta"
              confirmLabel="Sí, eliminar"
              disabled={remove.isPending}
              onConfirm={() => remove.mutate()}
            />
          )}
        </div>
        <p className="hint">
          Archivar la oculta del banco sin borrarla. Una pregunta usada en una evaluación no se puede
          eliminar, solo archivar.
        </p>
      </section>
    </>
  );
}
