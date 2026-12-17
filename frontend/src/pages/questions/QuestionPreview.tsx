import { QUESTION_TYPE_LABELS } from "../../types";
import type { Question } from "../../types";

// Vista de solo lectura de una pregunta (para las que están bloqueadas).
export function QuestionPreview({ question }: { question: Question }) {
  return (
    <div>
      <p className="muted">{QUESTION_TYPE_LABELS[question.type]}</p>
      <p>{question.text}</p>

      {question.choices.length > 0 && (
        <ul className="preview-choices">
          {question.choices.map((choice) => (
            <li key={choice.id} className={choice.is_correct ? "correct" : undefined}>
              {choice.text}
              {choice.is_correct && " ✓"}
            </li>
          ))}
        </ul>
      )}

      {question.accepted_answers.length > 0 && (
        <p>Respuestas aceptadas: {question.accepted_answers.join(", ")}</p>
      )}

      {question.explanation && <p className="muted">Explicación: {question.explanation}</p>}
    </div>
  );
}
