import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { questionKeys, questionsApi } from "../../api/questions";
import type { QuestionFilters } from "../../api/questions";
import { FieldErrors } from "../../components/FormField";
import { Pagination } from "../../components/Pagination";
import { getGeneralMessage } from "../../lib/errors";
import { truncate } from "../../lib/format";
import { QUESTION_TYPE_LABELS } from "../../types";
import type { Question } from "../../types";
import { addQuestion, moveQuestion, removeQuestion, setPoints, totalPoints } from "./examFormLogic";
import type { SelectedQuestion } from "./examFormLogic";

interface QuestionPickerProps {
  courseId: number;
  selected: SelectedQuestion[];
  onChange: (next: SelectedQuestion[]) => void;
  readOnly?: boolean; // evaluación publicada: se ven las preguntas, pero no se pueden cambiar
  errors?: string[];
}

// Dos listas: las preguntas YA elegidas (ordenables y con puntaje) y el banco del curso,
// de donde se agregan más. Este componente no guarda estado de la evaluación: recibe la lista
// elegida y avisa con `onChange` cada vez que cambia.
export function QuestionPicker({
  courseId,
  selected,
  onChange,
  readOnly = false,
  errors,
}: QuestionPickerProps) {
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const filters: QuestionFilters = { type: "", archived: "active", search };
  const bank = useQuery({
    queryKey: questionKeys.list(courseId, filters, page),
    queryFn: () => questionsApi.list(courseId, filters, page),
    placeholderData: keepPreviousData,
    enabled: !readOnly,
  });

  function applySearch() {
    setSearch(draftSearch);
    setPage(1);
  }

  function pick(question: Question) {
    onChange(addQuestion(selected, { id: question.id, type: question.type, text: question.text }));
  }

  const selectedIds = new Set(selected.map((item) => item.question.id));
  const available = bank.data?.results.filter((question) => !selectedIds.has(question.id)) ?? [];

  return (
    <div className="picker">
      <h3>
        Preguntas de la evaluación ({selected.length}) · Puntaje total: {totalPoints(selected).toFixed(2)}
      </h3>

      {selected.length === 0 && (
        <p className="muted">Todavía no has agregado preguntas. Elige algunas del banco.</p>
      )}

      {selected.length > 0 && (
        <ol className="selected-questions" aria-label="Preguntas elegidas">
          {selected.map((item, index) => (
            <li key={item.question.id}>
              <div className="selected-main">
                <span className="badge neutral">{QUESTION_TYPE_LABELS[item.question.type]}</span>
                <span>{truncate(item.question.text, 120)}</span>
              </div>

              {readOnly ? (
                <span className="muted">{item.points} pts</span>
              ) : (
                <div className="selected-controls">
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    className="points-input"
                    aria-label={`Puntaje de la pregunta ${index + 1}`}
                    value={item.points}
                    onChange={(event) => onChange(setPoints(selected, index, event.target.value))}
                  />
                  <span className="muted">pts</span>
                  <button
                    type="button"
                    className="button secondary small"
                    disabled={index === 0}
                    aria-label={`Subir pregunta ${index + 1}`}
                    onClick={() => onChange(moveQuestion(selected, index, -1))}
                  >
                    Subir
                  </button>
                  <button
                    type="button"
                    className="button secondary small"
                    disabled={index === selected.length - 1}
                    aria-label={`Bajar pregunta ${index + 1}`}
                    onClick={() => onChange(moveQuestion(selected, index, 1))}
                  >
                    Bajar
                  </button>
                  <button
                    type="button"
                    className="button secondary small"
                    aria-label={`Quitar pregunta ${index + 1}`}
                    onClick={() => onChange(removeQuestion(selected, index))}
                  >
                    Quitar
                  </button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      <FieldErrors errors={errors} />

      {!readOnly && (
        <div className="bank">
          <h3>Banco de preguntas</h3>

          {/* Esto va dentro del formulario de la evaluación: no puede ser otro <form> anidado,
              así que la búsqueda se aplica con un botón (y con Enter). */}
          <div className="search-row">
            <input
              type="search"
              aria-label="Buscar en el banco"
              value={draftSearch}
              onChange={(event) => setDraftSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault(); // evita que Enter envíe el formulario de la evaluación
                  applySearch();
                }
              }}
            />
            <button type="button" className="button secondary" onClick={applySearch}>
              Buscar
            </button>
          </div>

          {bank.isPending && <p>Cargando preguntas…</p>}
          {bank.isError && (
            <p className="alert error" role="alert">
              {getGeneralMessage(bank.error)}
            </p>
          )}
          {bank.isSuccess && available.length === 0 && (
            <p className="muted">No hay más preguntas disponibles con este filtro.</p>
          )}

          {available.length > 0 && (
            <ul className="bank-list" aria-label="Preguntas disponibles">
              {available.map((question) => (
                <li key={question.id}>
                  <div className="selected-main">
                    <span className="badge neutral">{QUESTION_TYPE_LABELS[question.type]}</span>
                    <span>{truncate(question.text, 120)}</span>
                  </div>
                  <button
                    type="button"
                    className="button secondary small"
                    aria-label={`Agregar: ${truncate(question.text, 60)}`}
                    onClick={() => pick(question)}
                  >
                    Agregar
                  </button>
                </li>
              ))}
            </ul>
          )}

          {bank.isSuccess && <Pagination page={page} total={bank.data.count} onChange={setPage} />}
        </div>
      )}
    </div>
  );
}
