import { Link } from "react-router-dom";

import { NotFoundMessage } from "../../components/NotFoundMessage";
import { useNumericParam } from "../../lib/params";
import { QuestionForm } from "./QuestionForm";

export function QuestionNewPage() {
  const courseId = useNumericParam("courseId");
  if (courseId === null) return <NotFoundMessage />;

  return (
    <>
      <Link to={`/courses/${courseId}/questions`}>← Banco de preguntas</Link>
      <section className="card">
        <h1>Nueva pregunta</h1>
        <QuestionForm courseId={courseId} />
      </section>
    </>
  );
}
