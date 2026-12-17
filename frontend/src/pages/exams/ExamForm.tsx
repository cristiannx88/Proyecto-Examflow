import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";

import { examKeys, examsApi } from "../../api/exams";
import { FormField, TextAreaField } from "../../components/FormField";
import { getFieldErrors, getGeneralMessage } from "../../lib/errors";
import type { Exam } from "../../types";
import { QuestionPicker } from "./QuestionPicker";
import {
  MAX_ATTEMPTS_LIMIT,
  MAX_DURATION_MINUTES,
  buildExamPayload,
  emptyExamValues,
  validateExamValues,
  valuesFromExam,
} from "./examFormLogic";
import type { ExamFormValues } from "./examFormLogic";

interface ExamFormProps {
  courseId: number;
  exam?: Exam; // si se pasa, el formulario EDITA esa evaluación; si no, crea una nueva
}

export function ExamForm({ courseId, exam }: ExamFormProps) {
  const isEditing = exam !== undefined;
  // Una evaluación publicada solo admite cambiar título, descripción y fechas.
  const published = exam?.is_published ?? false;
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [values, setValues] = useState<ExamFormValues>(() =>
    exam ? valuesFromExam(exam) : emptyExamValues(),
  );
  const [localError, setLocalError] = useState<string | null>(null);

  function update(changes: Partial<ExamFormValues>) {
    setValues((previous) => ({ ...previous, ...changes }));
  }

  const mutation = useMutation({
    mutationFn: () => {
      const payload = buildExamPayload(values, {
        courseId: isEditing ? null : courseId,
        published,
      });
      return exam ? examsApi.update(exam.id, payload) : examsApi.create(payload);
    },
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: examKeys.all });
      navigate(`/courses/${courseId}/exams/${saved.id}`);
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = validateExamValues(values, published);
    if (problem !== null) {
      setLocalError(problem);
      return;
    }
    setLocalError(null);
    mutation.mutate();
  }

  const fieldErrors = getFieldErrors(mutation.error);
  const message = localError ?? (mutation.error ? getGeneralMessage(mutation.error) : null);

  return (
    <form onSubmit={handleSubmit}>
      {published && (
        <p className="alert warning">
          Esta evaluación está publicada: solo puedes cambiar el título, la descripción y las fechas.
          La duración, los intentos y las preguntas quedan fijos para que sea justa con todos.
        </p>
      )}

      {message && (
        <p className="alert error" role="alert">
          {message}
        </p>
      )}

      <FormField
        label="Título"
        required
        maxLength={200}
        value={values.title}
        onChange={(event) => update({ title: event.target.value })}
        errors={fieldErrors.title}
      />
      <TextAreaField
        label="Descripción (opcional)"
        value={values.description}
        onChange={(event) => update({ description: event.target.value })}
        errors={fieldErrors.description}
      />

      <div className="form-grid">
        <FormField
          label="Apertura"
          type="datetime-local"
          required
          value={values.opensAt}
          onChange={(event) => update({ opensAt: event.target.value })}
          errors={fieldErrors.opens_at}
        />
        <FormField
          label="Cierre"
          type="datetime-local"
          required
          value={values.closesAt}
          onChange={(event) => update({ closesAt: event.target.value })}
          errors={fieldErrors.closes_at}
        />
        <FormField
          label="Duración (minutos)"
          type="number"
          min={1}
          max={MAX_DURATION_MINUTES}
          disabled={published}
          value={values.durationMinutes}
          onChange={(event) => update({ durationMinutes: event.target.value })}
          errors={fieldErrors.duration_minutes}
        />
        <FormField
          label="Intentos máximos"
          type="number"
          min={1}
          max={MAX_ATTEMPTS_LIMIT}
          disabled={published}
          value={values.maxAttempts}
          onChange={(event) => update({ maxAttempts: event.target.value })}
          errors={fieldErrors.max_attempts}
        />
      </div>
      <p className="hint">
        El estudiante tiene la duración indicada desde que empieza, pero nunca más allá de la fecha de
        cierre.
      </p>

      <QuestionPicker
        courseId={courseId}
        selected={values.questions}
        onChange={(questions) => update({ questions })}
        readOnly={published}
        errors={fieldErrors.questions}
      />

      <div className="actions">
        <button type="submit" className="button inline" disabled={mutation.isPending}>
          {mutation.isPending ? "Guardando…" : isEditing ? "Guardar cambios" : "Crear evaluación"}
        </button>
        <button
          type="button"
          className="button secondary"
          onClick={() =>
            navigate(exam ? `/courses/${courseId}/exams/${exam.id}` : `/courses/${courseId}/exams`)
          }
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
