import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";

import { courseKeys, coursesApi } from "../../api/courses";
import { DEFAULT_FILTERS, questionKeys, questionsApi } from "../../api/questions";
import type { ArchivedFilter, QuestionFilters } from "../../api/questions";
import { NotFoundMessage } from "../../components/NotFoundMessage";
import { Pagination } from "../../components/Pagination";
import { getGeneralMessage } from "../../lib/errors";
import { truncate } from "../../lib/format";
import { useNumericParam } from "../../lib/params";
import { QUESTION_TYPES, QUESTION_TYPE_LABELS } from "../../types";
import type { QuestionType } from "../../types";

// Este componente solo valida la dirección. El trabajo real lo hace QuestionBank, que recibe
// el id ya convertido en número (así TypeScript sabe que nunca es null).
export function QuestionsPage() {
  const courseId = useNumericParam("courseId");
  if (courseId === null) return <NotFoundMessage />;
  return <QuestionBank courseId={courseId} />;
}

function QuestionBank({ courseId }: { courseId: number }) {
  const [filters, setFilters] = useState<QuestionFilters>(DEFAULT_FILTERS);
  const [draftSearch, setDraftSearch] = useState(""); // lo que se escribe, antes de buscar
  const [page, setPage] = useState(1);

  const course = useQuery({
    queryKey: courseKeys.detail(courseId),
    queryFn: () => coursesApi.get(courseId),
  });

  const questions = useQuery({
    queryKey: questionKeys.list(courseId, filters, page),
    queryFn: () => questionsApi.list(courseId, filters, page),
    placeholderData: keepPreviousData,
  });

  // Al cambiar un filtro volvemos a la primera página.
  function changeFilters(changes: Partial<QuestionFilters>) {
    setFilters((previous) => ({ ...previous, ...changes }));
    setPage(1);
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    changeFilters({ search: draftSearch });
  }

  return (
    <>
      <Link to={`/courses/${courseId}`}>← {course.data ? course.data.name : "Volver al curso"}</Link>

      <div className="title-row page-title">
        <h1>Banco de preguntas</h1>
        <Link to={`/courses/${courseId}/questions/new`} className="button inline">
          Nueva pregunta
        </Link>
      </div>

      <section className="card">
        <div className="filters">
          <div className="field">
            <label htmlFor="filter-type">Tipo</label>
            <select
              id="filter-type"
              value={filters.type}
              onChange={(event) => changeFilters({ type: event.target.value as QuestionType | "" })}
            >
              <option value="">Todos los tipos</option>
              {QUESTION_TYPES.map((type) => (
                <option key={type} value={type}>
                  {QUESTION_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="filter-archived">Estado</label>
            <select
              id="filter-archived"
              value={filters.archived}
              onChange={(event) => changeFilters({ archived: event.target.value as ArchivedFilter })}
            >
              <option value="active">Activas</option>
              <option value="archived">Archivadas</option>
              <option value="all">Todas</option>
            </select>
          </div>

          <form className="field search-field" onSubmit={handleSearch}>
            <label htmlFor="filter-search">Buscar en el enunciado</label>
            <div className="search-row">
              <input
                id="filter-search"
                type="search"
                value={draftSearch}
                onChange={(event) => setDraftSearch(event.target.value)}
              />
              <button type="submit" className="button secondary">
                Buscar
              </button>
            </div>
          </form>
        </div>
      </section>

      <section className="card">
        {questions.isPending && <p>Cargando preguntas…</p>}

        {questions.isError && (
          <p className="alert error" role="alert">
            {getGeneralMessage(questions.error)}
          </p>
        )}

        {questions.isSuccess && questions.data.results.length === 0 && (
          <p>No hay preguntas que coincidan. Crea una con «Nueva pregunta».</p>
        )}

        {questions.isSuccess && questions.data.results.length > 0 && (
          <>
            <ul className="question-list" aria-label="Preguntas">
              {questions.data.results.map((question) => (
                <li key={question.id}>
                  <Link
                    to={`/courses/${courseId}/questions/${question.id}/edit`}
                    className="question-link"
                  >
                    <span className="question-text">{truncate(question.text, 140)}</span>
                    <span className="question-meta">
                      <span className="badge neutral">{QUESTION_TYPE_LABELS[question.type]}</span>
                      {question.is_archived && <span className="badge">Archivada</span>}
                      {question.is_locked && (
                        <span className="badge">En evaluación publicada</span>
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <Pagination page={page} total={questions.data.count} onChange={setPage} />
          </>
        )}
      </section>
    </>
  );
}
