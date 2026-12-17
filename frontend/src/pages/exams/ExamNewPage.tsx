import { Link } from "react-router-dom";

import { NotFoundMessage } from "../../components/NotFoundMessage";
import { useNumericParam } from "../../lib/params";
import { ExamForm } from "./ExamForm";

export function ExamNewPage() {
  const courseId = useNumericParam("courseId");
  if (courseId === null) return <NotFoundMessage />;

  return (
    <>
      <Link to={`/courses/${courseId}/exams`}>← Evaluaciones</Link>
      <section className="card">
        <h1>Nueva evaluación</h1>
        <ExamForm courseId={courseId} />
      </section>
    </>
  );
}
