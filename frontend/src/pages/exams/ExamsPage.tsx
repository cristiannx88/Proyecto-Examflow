import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";

import { courseKeys, coursesApi } from "../../api/courses";
import { examKeys, examsApi } from "../../api/exams";
import { NotFoundMessage } from "../../components/NotFoundMessage";
import { Pagination } from "../../components/Pagination";
import { formatDateTime } from "../../lib/datetime";
import { getGeneralMessage } from "../../lib/errors";
import { useNumericParam } from "../../lib/params";
import { EXAM_STATUS_LABELS } from "../../types";

export function ExamsPage() {
  const courseId = useNumericParam("courseId");
  if (courseId === null) return <NotFoundMessage />;
  return <ExamList courseId={courseId} />;
}

function ExamList({ courseId }: { courseId: number }) {
  const [page, setPage] = useState(1);

  const course = useQuery({
    queryKey: courseKeys.detail(courseId),
    queryFn: () => coursesApi.get(courseId),
  });
  const exams = useQuery({
    queryKey: examKeys.list(courseId, page),
    queryFn: () => examsApi.list(courseId, page),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <Link to={`/courses/${courseId}`}>← {course.data ? course.data.name : "Volver al curso"}</Link>

      <div className="title-row page-title">
        <h1>Evaluaciones</h1>
        <Link to={`/courses/${courseId}/exams/new`} className="button inline">
          Nueva evaluación
        </Link>
      </div>

      <section className="card">
        {exams.isPending && <p>Cargando evaluaciones…</p>}

        {exams.isError && (
          <p className="alert error" role="alert">
            {getGeneralMessage(exams.error)}
          </p>
        )}

        {exams.isSuccess && exams.data.results.length === 0 && (
          <p>Todavía no hay evaluaciones en este curso. Crea la primera con «Nueva evaluación».</p>
        )}

        {exams.isSuccess && exams.data.results.length > 0 && (
          <>
            <ul className="exam-list" aria-label="Evaluaciones">
              {exams.data.results.map((exam) => (
                <li key={exam.id}>
                  <Link to={`/courses/${courseId}/exams/${exam.id}`} className="exam-link">
                    <span className="exam-title">
                      <span className="course-name">{exam.title}</span>
                      <span className={`badge status-${exam.status}`}>
                        {EXAM_STATUS_LABELS[exam.status]}
                      </span>
                    </span>
                    <span className="muted">
                      {formatDateTime(exam.opens_at)} → {formatDateTime(exam.closes_at)}
                    </span>
                    <span className="muted">
                      {exam.questions_count} pregunta{exam.questions_count === 1 ? "" : "s"} ·{" "}
                      {exam.total_points} pts · {exam.duration_minutes} min
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <Pagination page={page} total={exams.data.count} onChange={setPage} />
          </>
        )}
      </section>
    </>
  );
}
