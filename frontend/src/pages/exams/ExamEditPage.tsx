import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";

import { examKeys, examsApi } from "../../api/exams";
import { NotFoundMessage } from "../../components/NotFoundMessage";
import { getGeneralMessage } from "../../lib/errors";
import { useNumericParam } from "../../lib/params";
import { ExamForm } from "./ExamForm";

export function ExamEditPage() {
  const courseId = useNumericParam("courseId");
  const examId = useNumericParam("examId");
  if (courseId === null || examId === null) return <NotFoundMessage />;
  return <ExamEditor courseId={courseId} examId={examId} />;
}

function ExamEditor({ courseId, examId }: { courseId: number; examId: number }) {
  const exam = useQuery({ queryKey: examKeys.detail(examId), queryFn: () => examsApi.get(examId) });
  const backLink = <Link to={`/courses/${courseId}/exams/${examId}`}>← Volver a la evaluación</Link>;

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

  return (
    <>
      {backLink}
      <section className="card">
        <h1>Editar evaluación</h1>
        {/* El formulario toma sus valores iniciales de `exam` al montarse (ya cargado aquí). */}
        <ExamForm courseId={courseId} exam={exam.data} />
      </section>
    </>
  );
}
