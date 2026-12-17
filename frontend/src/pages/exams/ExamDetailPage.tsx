import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";

import { examKeys, examsApi } from "../../api/exams";
import { ConfirmButton } from "../../components/ConfirmButton";
import { NotFoundMessage } from "../../components/NotFoundMessage";
import { formatDateTime } from "../../lib/datetime";
import { getGeneralMessage } from "../../lib/errors";
import { truncate } from "../../lib/format";
import { useNumericParam } from "../../lib/params";
import { EXAM_STATUS_LABELS, QUESTION_TYPE_LABELS } from "../../types";

export function ExamDetailPage() {
  const courseId = useNumericParam("courseId");
  const examId = useNumericParam("examId");
  if (courseId === null || examId === null) return <NotFoundMessage />;
  return <ExamDetail courseId={courseId} examId={examId} />;
}

function ExamDetail({ courseId, examId }: { courseId: number; examId: number }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const listPath = `/courses/${courseId}/exams`;

  const exam = useQuery({ queryKey: examKeys.detail(examId), queryFn: () => examsApi.get(examId) });

  const refresh = () => queryClient.invalidateQueries({ queryKey: examKeys.all });
  const publish = useMutation({ mutationFn: () => examsApi.publish(examId), onSuccess: refresh });
  const unpublish = useMutation({ mutationFn: () => examsApi.unpublish(examId), onSuccess: refresh });
  const remove = useMutation({
    mutationFn: () => examsApi.remove(examId),
    onSuccess: () => {
      void refresh();
      navigate(listPath);
    },
  });

  const backLink = <Link to={listPath}>← Evaluaciones</Link>;

  if (exam.isPending) return <p>Cargando evaluación…</p>;
  if (exam.isError) {
    return (
      <>
        <p className="alert error" role="alert">
          {getGeneralMessage(exam.error)}
        </p>
        {backLink}
      </>
    );
  }

  const data = exam.data;
  const actionError = publish.error ?? unpublish.error ?? remove.error;
  const busy = publish.isPending || unpublish.isPending || remove.isPending;

  return (
    <>
      {backLink}

      <section className="card">
        <div className="title-row">
          <h1>{data.title}</h1>
          <span className={`badge status-${data.status}`}>{EXAM_STATUS_LABELS[data.status]}</span>
        </div>
        {data.description && <p>{data.description}</p>}

        <dl className="info-grid">
          <div>
            <dt>Apertura</dt>
            <dd>{formatDateTime(data.opens_at)}</dd>
          </div>
          <div>
            <dt>Cierre</dt>
            <dd>{formatDateTime(data.closes_at)}</dd>
          </div>
          <div>
            <dt>Duración</dt>
            <dd>{data.duration_minutes} min</dd>
          </div>
          <div>
            <dt>Intentos máximos</dt>
            <dd>{data.max_attempts}</dd>
          </div>
          <div>
            <dt>Preguntas</dt>
            <dd>{data.questions_count}</dd>
          </div>
          <div>
            <dt>Puntaje total</dt>
            <dd>{data.total_points} pts</dd>
          </div>
        </dl>

        {actionError && (
          <p className="alert error" role="alert">
            {getGeneralMessage(actionError)}
          </p>
        )}

        <div className="actions">
          <Link to={`${listPath}/${examId}/edit`} className="button secondary">
            Editar
          </Link>

          {data.is_published ? (
            <ConfirmButton
              label="Despublicar"
              confirmLabel="Sí, despublicar"
              disabled={busy}
              onConfirm={() => unpublish.mutate()}
            />
          ) : (
            <>
              <ConfirmButton
                label="Publicar"
                confirmLabel="Sí, publicar"
                disabled={busy}
                onConfirm={() => publish.mutate()}
              />
              <ConfirmButton
                label="Eliminar evaluación"
                confirmLabel="Sí, eliminar"
                disabled={busy}
                onConfirm={() => remove.mutate()}
              />
            </>
          )}
        </div>

        {data.is_published ? (
          <p className="hint">
            Publicada: los estudiantes inscritos pueden rendirla entre la apertura y el cierre. Solo se
            pueden cambiar el título, la descripción y las fechas, y no se puede despublicar si ya
            hay intentos.
          </p>
        ) : (
          <p className="hint">
            Borrador: los estudiantes todavía no la ven. Al publicarla, las preguntas, la duración y los
            intentos quedan fijos.
          </p>
        )}
      </section>

      <section className="card">
        <h2>Preguntas</h2>
        {data.questions.length === 0 ? (
          <p className="muted">Esta evaluación todavía no tiene preguntas.</p>
        ) : (
          <ol className="selected-questions" aria-label="Preguntas de la evaluación">
            {data.questions.map((item) => (
              <li key={item.question.id}>
                <div className="selected-main">
                  <span className="badge neutral">{QUESTION_TYPE_LABELS[item.question.type]}</span>
                  <span>{truncate(item.question.text, 160)}</span>
                </div>
                <span className="muted">{item.points} pts</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
