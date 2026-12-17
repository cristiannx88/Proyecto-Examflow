import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";

import { questionKeys, questionsApi } from "../../api/questions";
import { FieldErrors, TextAreaField } from "../../components/FormField";
import { getFieldErrors, getGeneralMessage } from "../../lib/errors";
import { QUESTION_TYPES, QUESTION_TYPE_LABELS } from "../../types";
import type { Question, QuestionType } from "../../types";
import {
  MAX_CHOICES,
  MIN_CHOICES,
  buildPayload,
  emptyValues,
  validateValues,
  valuesFromQuestion,
} from "./questionFormLogic";
import type { QuestionFormValues } from "./questionFormLogic";

interface QuestionFormProps {
  courseId: number;
  question?: Question; 
}

export function QuestionForm({ courseId, question }: QuestionFormProps) {
  const isEditing = question !== undefined;
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  // `useState(() => ...)` calcula el valor inicial una sola vez (al montar el formulario).
  const [values, setValues] = useState<QuestionFormValues>(() =>
    question ? valuesFromQuestion(question) : emptyValues(),
  );
  const [localError, setLocalError] = useState<string | null>(null);

  // Actualiza solo los campos indicados y conserva el resto.
  function update(changes: Partial<QuestionFormValues>) {
    setValues((previous) => ({ ...previous, ...changes }));
  }

  const mutation = useMutation({
    mutationFn: () => {
      const payload = buildPayload(values, isEditing ? null : courseId);
      return question ? questionsApi.update(question.id, payload) : questionsApi.create(payload);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: questionKeys.all });
      navigate(`/courses/${courseId}/questions`);
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = validateValues(values);
    if (problem !== null) {
      setLocalError(problem);
      return;
    }
    setLocalError(null);
    mutation.mutate();
  }

  // ----- alternativas de opción múltiple -----
  function changeChoice(index: number, text: string) {
    update({ choices: values.choices.map((choice, i) => (i === index ? text : choice)) });
  }

  function addChoice() {
    update({ choices: [...values.choices, ""] });
  }

  function removeChoice(index: number) {
    let correctIndex = values.correctIndex;
    if (index < correctIndex) correctIndex -= 1; // las de abajo suben una posición
    else if (index === correctIndex) correctIndex = 0; // se quitó la correcta: vuelve a la primera
    update({ choices: values.choices.filter((_, i) => i !== index), correctIndex });
  }

  const fieldErrors = getFieldErrors(mutation.error);
  const message = localError ?? (mutation.error ? getGeneralMessage(mutation.error) : null);

  return (
    <form onSubmit={handleSubmit}>
      {message && (
        <p className="alert error" role="alert">
          {message}
        </p>
      )}

      <div className="field">
        <label htmlFor="question-type">Tipo de pregunta</label>
        <select
          id="question-type"
          value={values.type}
          disabled={isEditing} // el tipo no se puede cambiar después de crear la pregunta
          onChange={(event) => update({ type: event.target.value as QuestionType })}
        >
          {QUESTION_TYPES.map((type) => (
            <option key={type} value={type}>
              {QUESTION_TYPE_LABELS[type]}
            </option>
          ))}
        </select>
      </div>

      <TextAreaField
        label="Enunciado"
        required
        value={values.text}
        onChange={(event) => update({ text: event.target.value })}
        errors={fieldErrors.text}
      />

      {values.type === "multiple_choice" && (
        <fieldset className="field">
          <legend>Alternativas (marca la correcta)</legend>
          {values.choices.map((choice, index) => (
            // La clave es la posición porque las alternativas no tienen id hasta guardarse.
            <div className="choice-row" key={index}>
              <input
                type="radio"
                name="correct-choice"
                aria-label={`Alternativa ${index + 1} es la correcta`}
                checked={values.correctIndex === index}
                onChange={() => update({ correctIndex: index })}
              />
              <input
                type="text"
                aria-label={`Alternativa ${index + 1}`}
                placeholder={`Alternativa ${index + 1}`}
                value={choice}
                onChange={(event) => changeChoice(index, event.target.value)}
              />
              <button
                type="button"
                className="button secondary small"
                disabled={values.choices.length <= MIN_CHOICES}
                aria-label={`Quitar alternativa ${index + 1}`}
                onClick={() => removeChoice(index)}
              >
                Quitar
              </button>
            </div>
          ))}
          <button
            type="button"
            className="button secondary small"
            disabled={values.choices.length >= MAX_CHOICES}
            onClick={addChoice}
          >
            Agregar alternativa
          </button>
          <FieldErrors errors={fieldErrors.choices} />
        </fieldset>
      )}

      {values.type === "true_false" && (
        <fieldset className="field">
          <legend>Respuesta correcta</legend>
          <label className="radio-row">
            <input
              type="radio"
              name="true-false"
              checked={values.trueFalseAnswer}
              onChange={() => update({ trueFalseAnswer: true })}
            />
            Verdadero
          </label>
          <label className="radio-row">
            <input
              type="radio"
              name="true-false"
              checked={!values.trueFalseAnswer}
              onChange={() => update({ trueFalseAnswer: false })}
            />
            Falso
          </label>
          <FieldErrors errors={fieldErrors.true_false_answer} />
        </fieldset>
      )}

      {values.type === "short_answer" && (
        <>
          <TextAreaField
            label="Respuestas aceptadas (una por línea)"
            value={values.acceptedAnswers}
            onChange={(event) => update({ acceptedAnswers: event.target.value })}
            errors={fieldErrors.accepted_answers}
          />
          <p className="hint">
            Al calificar se ignoran mayúsculas, tildes y espacios sobrantes: «Fotosíntesis» y
            «fotosintesis» cuentan como la misma respuesta.
          </p>
        </>
      )}

      <TextAreaField
        label="Explicación (opcional)"
        value={values.explanation}
        onChange={(event) => update({ explanation: event.target.value })}
        errors={fieldErrors.explanation}
      />
      <p className="hint">
        Los estudiantes la ven al revisar su intento, cuando la evaluación ya cerró.
      </p>

      <div className="actions">
        <button type="submit" className="button inline" disabled={mutation.isPending}>
          {mutation.isPending ? "Guardando…" : isEditing ? "Guardar cambios" : "Crear pregunta"}
        </button>
        <button
          type="button"
          className="button secondary"
          onClick={() => navigate(`/courses/${courseId}/questions`)}
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
